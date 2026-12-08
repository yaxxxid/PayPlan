import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { createServer } from 'vite';

const ROOT = process.cwd();
const VALID_UUID_1 = '11111111-1111-4111-8111-111111111111';
const VALID_UUID_2 = '22222222-2222-4222-8222-222222222222';
const VALID_UUID_3 = '33333333-3333-4333-8333-333333333333';

const SQLI_PAYLOADS = [
  "' OR '1'='1",
  "'; DROP TABLE items; --",
  '1 UNION SELECT id, email FROM auth.users--',
  `${VALID_UUID_1}' OR '1'='1`,
  `${VALID_UUID_1}),or(user_id.eq.${VALID_UUID_2}`,
  'admin\u0000--',
  '../../etc/passwd',
];

let vite;
let authMod;
let apiMod;
let workerMod;
let wishlistUtilsMod;
let wishlistApiMod;
let appUpdateMod;

before(async () => {
  vite = await createServer({
    root: ROOT,
    logLevel: 'silent',
    server: { middlewareMode: true },
    appType: 'custom',
  });
  authMod = await vite.ssrLoadModule('/src/utils/auth.ts');
  apiMod = await vite.ssrLoadModule('/src/lib/payplanApi.ts');
  workerMod = await vite.ssrLoadModule('/worker/index.ts');
  wishlistUtilsMod = await vite.ssrLoadModule('/src/utils/wishlist.ts');
  wishlistApiMod = await vite.ssrLoadModule('/src/lib/wishlistApi.ts');
  appUpdateMod = await vite.ssrLoadModule('/src/utils/appUpdate.ts');
});

after(async () => {
  await vite?.close();
});

async function collectFiles(dir, exts) {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...(await collectFiles(fullPath, exts)));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('Static SQL Injection & RLS Hardening Audit', () => {
  test('TypeScript sources never use unsafe PostgREST raw filter builders or raw SQL', async () => {
    const files = [
      ...(await collectFiles(path.join(ROOT, 'src'), ['.ts', '.tsx'])),
      ...(await collectFiles(path.join(ROOT, 'worker'), ['.ts'])),
    ];

    for (const file of files) {
      const text = await fs.readFile(file, 'utf8');
      assert.equal(
        /\.(or|not|textSearch)\s*\(|(\.filter\s*\(\s*['"`])/.test(text),
        false,
        `Unsafe PostgREST filter string method found in ${file}`
      );
      assert.equal(
        /\bEXECUTE\s+['"`$]/i.test(text),
        false,
        `Raw SQL EXECUTE pattern found in ${file}`
      );
    }
  });

  test('All SECURITY DEFINER SQL functions lock search_path and revoke PUBLIC/anon execute', async () => {
    const sqlFiles = [
      'supabase_schema.sql',
      'supabase_stage4.sql',
      'supabase_notifications.sql',
      'supabase_push.sql',
      'supabase_auth_recovery.sql',
    ];

    for (const fileName of sqlFiles) {
      const sql = await fs.readFile(path.join(ROOT, fileName), 'utf8');
      assert.equal(
        /\bexecute\s+(immediate|['"`$])/i.test(sql),
        false,
        `Dynamic PL/pgSQL EXECUTE found in ${fileName}`
      );

      const fnRegex =
        /create\s+or\s+replace\s+function\s+public\.([a-zA-Z0-9_]+)\s*\(([\s\S]*?)\)\s*returns[\s\S]*?\$\$/gi;
      let match;
      while ((match = fnRegex.exec(sql)) !== null) {
        const fnName = match[1];
        const header = match[0];
        if (/security\s+definer/i.test(header)) {
          assert.match(
            header,
            /set\s+search_path\s*=\s*''/i,
            `${fileName}: function ${fnName} must set search_path = ''`
          );

          if (fnName !== 'handle_new_list') {
            assert.match(
              sql,
              new RegExp(
                `revoke\\s+all\\s+on\\s+function\\s+public\\.${fnName}\\b[\\s\\S]*from\\s+public,\\s*anon`,
                'i'
              ),
              `${fileName}: function ${fnName} must revoke execute from public, anon`
            );
          }
        }
      }
    }
  });
});

describe('Auth Input Validation (SQLi payloads rejected)', () => {
  test('validateLogin blocks SQL injection and special-character payloads', () => {
    for (const payload of SQLI_PAYLOADS) {
      const err = authMod.validateLogin(payload);
      assert.notEqual(err, null, `Expected validateLogin to reject: ${payload}`);
    }
    assert.equal(authMod.validateLogin('alex_home'), null);
    assert.equal(authMod.validateLogin('alex@example.com'), null);
  });

  test('validateEmail enforces valid non-cyrillic email format', () => {
    assert.equal(authMod.validateEmail('user@example.com'), null);
    assert.equal(authMod.validateEmail('name.tag+1@sub.domain.ru'), null);
    assert.notEqual(authMod.validateEmail(''), null);
    assert.notEqual(authMod.validateEmail('not-an-email'), null);
    assert.notEqual(authMod.validateEmail('user@domain'), null);
    assert.notEqual(authMod.validateEmail('пользователь@mail.ru'), null);
    assert.notEqual(authMod.validateEmail('a..b@mail.ru'), null);
  });

  test('validateStrictUsername enforces 3-20 chars, no spaces, no repeated-char spam', () => {
    assert.equal(authMod.validateStrictUsername('alex_home'), null);
    assert.equal(authMod.validateStrictUsername('Данил'), null);
    assert.notEqual(authMod.validateStrictUsername('ab'), null);
    assert.notEqual(authMod.validateStrictUsername('a'.repeat(21)), null);
    assert.notEqual(authMod.validateStrictUsername('alex home'), null);
    assert.notEqual(authMod.validateStrictUsername('hhh'), null);
    assert.notEqual(authMod.validateStrictUsername('aaa'), null);
    assert.notEqual(authMod.validateStrictUsername('111'), null);
    assert.notEqual(authMod.validateStrictUsername('test111'), null);
  });

  test('validateStrongPassword enforces >=8 chars, letters+digits, and bans primitive passwords', () => {
    assert.notEqual(authMod.validateStrongPassword('Abc1234'), null);
    assert.notEqual(authMod.validateStrongPassword('abcdefgh'), null);
    assert.notEqual(authMod.validateStrongPassword('123456789'), null);
    assert.notEqual(authMod.validateStrongPassword('12345678'), null);
    assert.notEqual(authMod.validateStrongPassword('qwerty123'), null);
    assert.notEqual(authMod.validateStrongPassword('Password123'), null);
    assert.notEqual(authMod.validateStrongPassword('password'), null);
    assert.notEqual(authMod.validateStrongPassword('aaaaa111'), null);
    assert.equal(authMod.validateStrongPassword('Summer94Buy'), null);
    assert.equal(authMod.validateStrongPassword('MyPlan#2026'), null);
  });

  test('extractProfileEmail and doesEmailMatchProfile enforce real profile email matching', () => {
    const legacySyntheticUser = {
      email: 'alexey@payplan.app',
      user_metadata: { username: 'alexey' },
    };
    assert.equal(authMod.isSyntheticEmail('alexey@payplan.app'), true);
    assert.equal(authMod.isSyntheticEmail('alexey@example.com'), false);
    assert.equal(authMod.extractProfileEmail(legacySyntheticUser), '');
    assert.equal(
      authMod.doesEmailMatchProfile(legacySyntheticUser, 'alexey@payplan.app'),
      false
    );

    const realEmailUser = {
      email: 'Alexey@Example.com',
      user_metadata: { username: 'alexey', recovery_email: 'alexey@example.com' },
    };
    assert.equal(authMod.extractProfileEmail(realEmailUser), 'alexey@example.com');
    assert.equal(
      authMod.doesEmailMatchProfile(realEmailUser, 'ALEXEY@example.com '),
      true
    );
    assert.equal(
      authMod.doesEmailMatchProfile(realEmailUser, 'attacker@evil.com'),
      false
    );
  });
});

describe('payplanApi Input Validation & Query Safety', () => {
  test('assertUuid & sanitizeInviteToken reject all SQLi payloads before DB calls', async () => {
    let dbCalls = 0;
    const mockClient = {
      from() {
        dbCalls += 1;
        return this;
      },
      rpc() {
        dbCalls += 1;
        return Promise.resolve({ data: null, error: null });
      },
    };

    for (const payload of SQLI_PAYLOADS) {
      assert.throws(() => apiMod.assertUuid(payload, 'listId'), /Invalid listId/);
      await assert.rejects(
        () => apiMod.deleteItemInDb(mockClient, payload),
        /Invalid itemId/
      );
      await assert.rejects(
        () => apiMod.deleteListInDb(mockClient, payload),
        /Invalid listId/
      );
      await assert.rejects(
        () => apiMod.acceptInviteInDb(mockClient, payload),
        /Invite link is invalid/
      );
    }
    assert.equal(dbCalls, 0, 'Mock Supabase client must never be called for invalid IDs/tokens');
  });

  test('sanitizeLinks blocks javascript:/data: schemes and preserves https links', () => {
    const cleaned = apiMod.sanitizeLinks([
      { id: '1', label: 'XSS', url: 'javascript:alert(1)' },
      { id: '2', label: 'Data', url: 'data:text/html,<script>alert(1)</script>' },
      { id: '3', label: 'Shop', url: 'https://ozon.ru/product/123' },
    ]);
    assert.equal(cleaned.length, 1);
    assert.equal(cleaned[0].url, 'https://ozon.ru/product/123');
  });

  test('SQLi text in item title passes strictly as JSON column data and sanitizes links', async () => {
    let insertedPayload = null;
    const mockClient = {
      from(table) {
        assert.equal(table, 'items');
        return {
          insert(payload) {
            insertedPayload = payload;
            return {
              select() {
                return {
                  single: async () => ({
                    data: {
                      id: VALID_UUID_2,
                      list_id: payload.list_id,
                      title: payload.title,
                      level: 'quick',
                      priority: payload.priority,
                      status: null,
                      price: null,
                      links: payload.links,
                      note: payload.note,
                      category: null,
                      is_bought: false,
                      created_at: new Date().toISOString(),
                    },
                    error: null,
                  }),
                };
              },
            };
          },
        };
      },
    };

    const sqliTitle = "Молоко'; DROP TABLE items; --";
    const created = await apiMod.createItemInDb(mockClient, VALID_UUID_1, {
      title: sqliTitle,
      priority: 'today',
      links: [{ id: '1', label: 'Bad', url: 'javascript:alert(1)' }],
    });

    assert.equal(insertedPayload.title, sqliTitle);
    assert.deepEqual(insertedPayload.links, []);
    assert.equal(created.title, sqliTitle);
  });
});

describe('Worker /api/push/* Auth, IDOR & SQLi Protection', () => {
  const testEnv = {
    ASSETS: { fetch: async () => new Response('ok') },
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key',
    VAPID_PUBLIC_KEY: 'test-public',
    VAPID_PRIVATE_KEY: 'test-private',
  };

  async function withMockFetch(handler, fn) {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = handler;
    try {
      await fn();
    } finally {
      globalThis.fetch = originalFetch;
    }
  }

  test('Rejects unauthenticated /api/push/send and /api/push/test with 401', async () => {
    let dbQueried = false;
    await withMockFetch(async () => {
      dbQueried = true;
      return new Response('{}', { status: 200 });
    }, async () => {
      const resSend = await workerMod.default.fetch(
        new Request('https://app.test/api/push/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userIds: ["' OR 1=1 --"],
            title: 'Test',
            body: 'Body',
          }),
        }),
        testEnv
      );
      assert.equal(resSend.status, 401);

      const resTest = await workerMod.default.fetch(
        new Request('https://app.test/api/push/test', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: "' OR 1=1 --" }),
        }),
        testEnv
      );
      assert.equal(resTest.status, 401);
    });

    assert.equal(dbQueried, false);
  });

  test('Rejects SQLi / non-UUID userIds with 400 before querying push_subscriptions', async () => {
    let subscriptionQueries = 0;
    await withMockFetch(async (input) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: VALID_UUID_1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('push_subscriptions')) {
        subscriptionQueries += 1;
      }
      return new Response('[]', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }, async () => {
      for (const payload of SQLI_PAYLOADS) {
        const resSend = await workerMod.default.fetch(
          new Request('https://app.test/api/push/send', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: 'Bearer valid-jwt-token',
            },
            body: JSON.stringify({
              userIds: [payload],
              title: 'Незабудь',
              body: 'Тест',
            }),
          }),
          testEnv
        );
        assert.equal(resSend.status, 400, `Expected 400 for payload: ${payload}`);

        const resTest = await workerMod.default.fetch(
          new Request('https://app.test/api/push/test', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: 'Bearer valid-jwt-token',
            },
            body: JSON.stringify({ userId: payload }),
          }),
          testEnv
        );
        assert.equal(resTest.status, 400, `Expected 400 for /test payload: ${payload}`);
      }
    });

    assert.equal(subscriptionQueries, 0);
  });

  test('Blocks cross-user push targeting (IDOR) with 403 Forbidden', async () => {
    await withMockFetch(async (input) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: VALID_UUID_1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/rest/v1/list_members')) {
        // Caller only belongs to a list containing VALID_UUID_1 and VALID_UUID_2
        if (url.includes(`user_id=eq.${VALID_UUID_1}`)) {
          return new Response(JSON.stringify([{ list_id: VALID_UUID_3 }]), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(
          JSON.stringify([{ user_id: VALID_UUID_1 }, { user_id: VALID_UUID_2 }]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('[]', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }, async () => {
      // VALID_UUID_3 is not a member of any shared list -> 403
      const resIdor = await workerMod.default.fetch(
        new Request('https://app.test/api/push/send', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer valid-jwt-token',
          },
          body: JSON.stringify({
            userIds: [VALID_UUID_3],
            title: 'Незабудь',
            body: 'Spam',
          }),
        }),
        testEnv
      );
      assert.equal(resIdor.status, 403);

      // Trying to test-push another user -> 403
      const resTestOther = await workerMod.default.fetch(
        new Request('https://app.test/api/push/test', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer valid-jwt-token',
          },
          body: JSON.stringify({ userId: VALID_UUID_2 }),
        }),
        testEnv
      );
      assert.equal(resTestOther.status, 403);
    });
  });

  test('sanitizePushUrl rejects external phishing and javascript URLs', () => {
    assert.equal(workerMod.sanitizePushUrl('https://evil.example/phish'), '/');
    assert.equal(workerMod.sanitizePushUrl('//evil.example/phish'), '/');
    assert.equal(workerMod.sanitizePushUrl('javascript:alert(1)'), '/');
    assert.equal(workerMod.sanitizePushUrl('/invite/abc123'), '/invite/abc123');
  });
});

describe('Worker /api/wishlist/* Guest Access, Privacy, Priority Sort & Booking Protection', () => {
  const testEnv = {
    ASSETS: { fetch: async () => new Response('ok') },
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key',
    VAPID_PUBLIC_KEY: 'test-public',
    VAPID_PRIVATE_KEY: 'test-private',
  };

  async function withMockFetch(handler, fn) {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = handler;
    try {
      await fn();
    } finally {
      globalThis.fetch = originalFetch;
    }
  }

  test('GET /api/wishlist/:shareToken hides booked_by_token, marks isBookedByMe, and sorts by priority', async () => {
    const shareToken = 'abcd1234efgh5678';
    const myGuestToken = 'guest-token-mine-123';

    await withMockFetch(async (input) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/rest/v1/wishlists')) {
        return new Response(
          JSON.stringify({
            id: VALID_UUID_1,
            title: 'День рождения',
            description: 'Буду рад любому подарку',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/rest/v1/wishlist_items')) {
        return new Response(
          JSON.stringify([
            {
              id: VALID_UUID_2,
              title: 'Кружка',
              url: 'javascript:alert(1)',
              price: '500 ₽',
              comment: null,
              priority: 'nice_to_have',
              is_received: false,
              booked_by_name: 'Оля',
              booked_by_token: 'other-guest-token-999',
              booked_at: '2026-12-01T10:00:00Z',
              created_at: '2026-12-01T09:00:00Z',
            },
            {
              id: VALID_UUID_3,
              title: 'Наушники',
              url: 'https://ozon.ru/item/1',
              price: '12000 ₽',
              comment: 'Чёрные',
              priority: 'really_want',
              is_received: false,
              booked_by_name: 'Дима',
              booked_by_token: myGuestToken,
              booked_at: '2026-12-01T11:00:00Z',
              created_at: '2026-12-01T08:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('[]', { status: 200 });
    }, async () => {
      const res = await workerMod.default.fetch(
        new Request(`https://app.test/api/wishlist/${shareToken}`, {
          method: 'GET',
          headers: { 'X-Guest-Token': myGuestToken },
        }),
        testEnv
      );

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.wishlist.title, 'День рождения');
      assert.equal(data.items.length, 2);
      // Sorted: really_want first, nice_to_have second
      assert.equal(data.items[0].priority, 'really_want');
      assert.equal(data.items[0].isBooked, true);
      assert.equal(data.items[0].isBookedByMe, true);
      assert.equal(data.items[0].bookedByName, 'Дима');
      assert.equal(data.items[0].url, 'https://ozon.ru/item/1');

      assert.equal(data.items[1].priority, 'nice_to_have');
      assert.equal(data.items[1].isBooked, true);
      assert.equal(data.items[1].isBookedByMe, false);
      assert.equal(data.items[1].bookedByName, 'Оля');
      // Unsafe javascript: url stripped
      assert.equal(data.items[1].url, undefined);
      // Secret booked_by_token never exposed
      assert.equal('booked_by_token' in data.items[0], false);
      assert.equal('booked_by_token' in data.items[1], false);
    });
  });

  test('POST /book returns 409 if already booked and /unbook returns 403 for foreign guestToken', async () => {
    const shareToken = 'abcd1234efgh5678';

    await withMockFetch(async (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/rest/v1/wishlists')) {
        return new Response(JSON.stringify({ id: VALID_UUID_1 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/rest/v1/wishlist_items') && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            id: VALID_UUID_2,
            is_received: false,
            booked_by_token: 'someone-elses-token-123',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('null', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }, async () => {
      const resBookConflict = await workerMod.default.fetch(
        new Request(`https://app.test/api/wishlist/${shareToken}/book`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemId: VALID_UUID_2,
            guestName: 'Иван',
            guestToken: 'my-guest-token-456',
          }),
        }),
        testEnv
      );
      assert.equal(resBookConflict.status, 409);

      const resUnbookForeign = await workerMod.default.fetch(
        new Request(`https://app.test/api/wishlist/${shareToken}/unbook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemId: VALID_UUID_2,
            guestToken: 'my-guest-token-456',
          }),
        }),
        testEnv
      );
      assert.equal(resUnbookForeign.status, 403);
    });
  });

  test('GET /api/wishlist/:shareToken parses multi-URL JSON array with XSS filtering and wishlist utils handle numeric price', async () => {
    assert.equal(wishlistUtilsMod.sanitizeWishlistPriceInput('5 000 ₽ abc!'), '5000');
    assert.equal(wishlistUtilsMod.normalizeWishlistPrice('003500 руб'), '3500');
    assert.equal(wishlistUtilsMod.normalizeWishlistPrice('000'), null);
    assert.equal(wishlistUtilsMod.formatWishlistPrice('5000'), '5\u00a0000 ₽');
    assert.equal(wishlistUtilsMod.formatWishlistPrice('12000 ₽'), '12\u00a0000 ₽');

    const serialized = wishlistUtilsMod.serializeWishlistUrls([
      'ozon.ru/item/1',
      'https://wildberries.ru/catalog/2',
      'ozon.ru/item/1',
    ]);
    assert.deepEqual(wishlistUtilsMod.parseWishlistUrls(serialized), [
      'https://ozon.ru/item/1',
      'https://wildberries.ru/catalog/2',
    ]);
    assert.equal(wishlistUtilsMod.normalizeWishlistUrlCandidate('javascript:alert(1)'), null);
    assert.equal(
      wishlistUtilsMod.formatWishlistLinkLabel('https://ozon.ru/1', 0, [
        'https://ozon.ru/1',
        'https://ozon.ru/2',
      ]),
      'ozon.ru (1)'
    );

    const shareToken = 'abcd1234efgh5678';
    await withMockFetch(async (input) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/rest/v1/wishlists')) {
        return new Response(
          JSON.stringify({
            id: VALID_UUID_1,
            title: 'Праздник',
            description: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/rest/v1/wishlist_items')) {
        return new Response(
          JSON.stringify([
            {
              id: VALID_UUID_2,
              title: 'Колонка',
              url: JSON.stringify([
                'javascript:alert(1)',
                'https://ozon.ru/product/1',
                'https://wildberries.ru/catalog/2',
              ]),
              price: '5000',
              comment: null,
              priority: 'want',
              is_received: false,
              booked_by_name: null,
              booked_by_token: null,
              booked_at: null,
              created_at: '2026-12-01T09:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('[]', { status: 200 });
    }, async () => {
      const res = await workerMod.default.fetch(
        new Request(`https://app.test/api/wishlist/${shareToken}`, { method: 'GET' }),
        testEnv
      );
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.deepEqual(data.items[0].urls, [
        'https://ozon.ru/product/1',
        'https://wildberries.ru/catalog/2',
      ]);
      assert.equal(data.items[0].url, 'https://ozon.ru/product/1');
      assert.equal(data.items[0].price, '5000');
    });
  });

  test('Authenticated wishlist view exposes user_id/isOwner/isSaved, binds bookings to user:<id>, and blocks guest spoofing of user: tokens', async () => {
    const shareToken = 'abcd1234efgh5678';
    const ownerId = VALID_UUID_3;
    const callerId = VALID_UUID_1;
    let bookPatchBody = null;

    await withMockFetch(async (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: callerId }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/auth/v1/admin/users/')) {
        return new Response(
          JSON.stringify({
            user: {
              id: ownerId,
              email: 'private@example.com',
              user_metadata: { display_name: 'Мария' },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/rest/v1/wishlists')) {
        return new Response(
          JSON.stringify({
            id: VALID_UUID_1,
            user_id: ownerId,
            title: 'Юбилей',
            description: 'Подарки',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/rest/v1/saved_wishlists')) {
        return new Response(JSON.stringify({ id: VALID_UUID_2 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/rest/v1/wishlist_items')) {
        const method = init?.method ?? input?.method ?? 'GET';
        if (method === 'PATCH') {
          const raw =
            typeof init?.body === 'string'
              ? init.body
              : typeof input?.text === 'function'
              ? await input.clone().text()
              : '{}';
          bookPatchBody = JSON.parse(raw);
          return new Response(
            JSON.stringify({
              id: VALID_UUID_2,
              booked_by_name: 'Артём',
              booked_at: '2026-12-07T12:00:00Z',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.includes(`id=eq.${VALID_UUID_3}`)) {
          return new Response(
            JSON.stringify({
              id: VALID_UUID_3,
              is_received: false,
              booked_by_token: null,
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify([
            {
              id: VALID_UUID_2,
              title: 'Кофемашина',
              url: null,
              price: '25000',
              comment: null,
              priority: 'really_want',
              is_received: false,
              booked_by_name: 'Артём',
              booked_by_token: `user:${callerId}`,
              booked_at: '2026-12-07T11:00:00Z',
              created_at: '2026-12-07T10:00:00Z',
            },
            {
              id: VALID_UUID_3,
              title: 'Книга',
              url: null,
              price: null,
              comment: null,
              priority: 'want',
              is_received: false,
              booked_by_name: null,
              booked_by_token: null,
              booked_at: null,
              created_at: '2026-12-07T09:00:00Z',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response('[]', { status: 200 });
    }, async () => {
      // Unauthenticated user cannot spoof `user:<uuid>` as guestToken
      const resSpoof = await workerMod.default.fetch(
        new Request(`https://app.test/api/wishlist/${shareToken}/unbook`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemId: VALID_UUID_2,
            guestToken: `user:${callerId}`,
          }),
        }),
        testEnv
      );
      assert.equal(resSpoof.status, 400);

      // Authenticated view resolves user_id, ownerName (without email), isOwner, isSaved, and user:<id> booking match
      const resAuthGet = await workerMod.default.fetch(
        new Request(`https://app.test/api/wishlist/${shareToken}`, {
          method: 'GET',
          headers: { Authorization: 'Bearer valid-jwt-token' },
        }),
        testEnv
      );
      assert.equal(resAuthGet.status, 200);
      const getData = await resAuthGet.json();
      assert.equal(getData.wishlist.id, VALID_UUID_1);
      assert.equal(getData.wishlist.user_id, ownerId);
      assert.equal(getData.wishlist.userId, ownerId);
      assert.equal(getData.wishlist.ownerName, 'Мария');
      assert.equal(getData.wishlist.isOwner, false);
      assert.equal(getData.wishlist.isSaved, true);
      assert.equal(getData.items[0].isBookedByMe, true);

      // Authenticated book stores booked_by_token = user:<callerId>
      const resAuthBook = await workerMod.default.fetch(
        new Request(`https://app.test/api/wishlist/${shareToken}/book`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer valid-jwt-token',
          },
          body: JSON.stringify({
            itemId: VALID_UUID_3,
            guestName: 'Артём',
          }),
        }),
        testEnv
      );
      assert.equal(resAuthBook.status, 200);
      assert.equal(bookPatchBody?.booked_by_token, `user:${callerId}`);
    });

    // removeSavedWishlistInDb only deletes from saved_wishlists (never wishlists)
    const deletedTables = [];
    const mockSavedClient = {
      from(table) {
        deletedTables.push(table);
        return {
          delete() {
            return {
              eq() {
                return {
                  eq: async () => ({ error: null }),
                };
              },
            };
          },
        };
      },
    };
    await wishlistApiMod.removeSavedWishlistInDb(
      mockSavedClient,
      callerId,
      VALID_UUID_1
    );
    assert.deepEqual(deletedTables, ['saved_wishlists']);
  });
});

describe('Digest Time Parsing & Push Token Refresh Regressions', () => {
  test('normalizeDigestTime handles HH:MM, HH:MM:SS, and single-digit hours without resetting to 18:00', () => {
    assert.equal(apiMod.normalizeDigestTime('19:45:00'), '19:45');
    assert.equal(apiMod.normalizeDigestTime('19:45:00.123'), '19:45');
    assert.equal(apiMod.normalizeDigestTime('9:05:00'), '09:05');
    assert.equal(apiMod.normalizeDigestTime('07:30'), '07:30');
    assert.equal(apiMod.normalizeDigestTime('invalid'), '18:00');
    assert.equal(apiMod.normalizeDigestTime(null), '18:00');
  });

  test('fetchNotificationSettings preserves saved Postgres time value like 19:45:00', async () => {
    const mockClient = {
      from(table) {
        assert.equal(table, 'notification_settings');
        return {
          select() {
            return {
              eq() {
                return {
                  maybeSingle: async () => ({
                    data: {
                      digest_enabled: true,
                      digest_days: [1, 2, 3, 4, 5],
                      digest_time: '19:45:00',
                      timezone: 'Asia/Krasnoyarsk',
                      list_ids: [VALID_UUID_1],
                    },
                    error: null,
                  }),
                };
              },
            };
          },
        };
      },
    };

    const settings = await apiMod.fetchNotificationSettings(
      mockClient,
      VALID_UUID_2
    );
    assert.equal(settings.digestEnabled, true);
    assert.equal(settings.digestTime, '19:45');
    assert.deepEqual(settings.listIds, [VALID_UUID_1]);
  });

  test('sendPushNotification refreshes session and retries once on 401', async () => {
    const originalFetch = globalThis.fetch;
    const seenAuthHeaders = [];
    let attempt = 0;

    globalThis.fetch = async (_url, init) => {
      attempt += 1;
      seenAuthHeaders.push(init.headers.Authorization);
      if (attempt === 1) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401,
        });
      }
      return new Response(JSON.stringify({ ok: true, sent: 1 }), {
        status: 200,
      });
    };

    try {
      const mockClient = {
        auth: {
          getSession: async () => ({
            data: { session: { access_token: 'stale-jwt' } },
          }),
          refreshSession: async () => ({
            data: { session: { access_token: 'fresh-jwt' } },
          }),
        },
      };

      const res = await apiMod.sendPushNotification({
        userIds: [VALID_UUID_1],
        title: 'Незабудь',
        body: 'Тест',
        client: mockClient,
      });

      assert.equal(res.ok, true);
      assert.deepEqual(seenAuthHeaders, [
        'Bearer stale-jwt',
        'Bearer fresh-jwt',
      ]);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe('Invite Preview & Leaving Shared List', () => {
  test('fetchInvitePreviewInDb rejects invalid tokens and returns graceful fallback on PGRST202', async () => {
    await assert.rejects(
      () => apiMod.fetchInvitePreviewInDb({ rpc: async () => ({}) }, "' OR 1=1"),
      /Invite link is invalid/
    );

    const preview = await apiMod.fetchInvitePreviewInDb(
      {
        rpc: async () => ({
          data: null,
          error: { code: 'PGRST202', message: 'not found' },
        }),
      },
      'abcd1234efgh5678'
    );
    assert.equal(preview.token, 'abcd1234efgh5678');
    assert.equal(preview.listTitle, 'Общий список покупок');
    assert.equal(preview.alreadyMember, false);
  });

  test('leaveListInDb deletes non-owner membership row and throws when 0 rows removed', async () => {
    const calls = [];
    const okClient = {
      from(table) {
        assert.equal(table, 'list_members');
        return {
          delete() {
            return {
              eq(col, val) {
                calls.push([col, val]);
                return this;
              },
              neq(col, val) {
                calls.push([col, val]);
                return this;
              },
              select: async () => ({ data: [{ list_id: VALID_UUID_1 }], error: null }),
            };
          },
        };
      },
    };

    await apiMod.leaveListInDb(okClient, VALID_UUID_1, VALID_UUID_2);
    assert.deepEqual(calls, [
      ['list_id', VALID_UUID_1],
      ['user_id', VALID_UUID_2],
      ['role', 'owner'],
    ]);

    const blockedClient = {
      from() {
        return {
          delete() {
            return {
              eq() { return this; },
              neq() { return this; },
              select: async () => ({ data: [], error: null }),
            };
          },
        };
      },
    };

    await assert.rejects(
      () => apiMod.leaveListInDb(blockedClient, VALID_UUID_1, VALID_UUID_2),
      /list_members_delete_self/
    );
  });
});

describe('Worker /api/auth/request-password-reset Profile Email Match', () => {
  const testEnv = {
    ASSETS: { fetch: async () => new Response('ok') },
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key',
    VAPID_PUBLIC_KEY: 'test-public',
    VAPID_PRIVATE_KEY: 'test-private',
  };

  async function withMockFetch(handler, fn) {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = handler;
    try {
      await fn();
    } finally {
      globalThis.fetch = originalFetch;
    }
  }

  test('Rejects password reset when email does not match profile email (RPC or listUsers fallback)', async () => {
    let recoverCalls = 0;

    await withMockFetch(async (input) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/rest/v1/rpc/verify_recovery_identity')) {
        return new Response(JSON.stringify(false), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/auth/v1/recover')) {
        recoverCalls += 1;
        return new Response(JSON.stringify({}), { status: 200 });
      }
      return new Response('[]', { status: 200 });
    }, async () => {
      const resWrongEmail = await workerMod.default.fetch(
        new Request('https://app.test/api/auth/request-password-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            login: 'victim_login',
            email: 'attacker@example.com',
            redirectTo: 'https://app.test',
          }),
        }),
        testEnv
      );
      assert.equal(resWrongEmail.status, 400);

      const resSynthetic = await workerMod.default.fetch(
        new Request('https://app.test/api/auth/request-password-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            login: 'victim_login',
            email: 'victim_login@payplan.app',
            redirectTo: 'https://app.test',
          }),
        }),
        testEnv
      );
      assert.equal(resSynthetic.status, 400);
    });

    assert.equal(recoverCalls, 0);
  });

  test('Allows password reset only when login and saved profile email match (listUsers fallback)', async () => {
    let recoverPayload = null;

    await withMockFetch(async (input, init) => {
      const url = typeof input === 'string' ? input : input.url;
      if (url.includes('/rest/v1/rpc/verify_recovery_identity')) {
        return new Response(
          JSON.stringify({ code: 'PGRST202', message: 'Function not found' }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/auth/v1/admin/users')) {
        return new Response(
          JSON.stringify({
            users: [
              {
                id: VALID_UUID_1,
                email: 'alexey@example.com',
                user_metadata: { username: 'alexey_user', display_name: 'Алексей' },
              },
              {
                id: VALID_UUID_2,
                email: 'legacy@payplan.app',
                user_metadata: { username: 'legacy_user' },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.includes('/auth/v1/recover')) {
        const bodyText =
          typeof init?.body === 'string'
            ? init.body
            : typeof input?.text === 'function'
            ? await input.clone().text()
            : '';
        recoverPayload = bodyText ? JSON.parse(bodyText) : {};
        return new Response(JSON.stringify({}), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('[]', { status: 200 });
    }, async () => {
      const resLegacy = await workerMod.default.fetch(
        new Request('https://app.test/api/auth/request-password-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            login: 'legacy_user',
            email: 'someone@example.com',
            redirectTo: 'https://app.test',
          }),
        }),
        testEnv
      );
      assert.equal(resLegacy.status, 400);
      assert.equal(recoverPayload, null);

      const resMismatch = await workerMod.default.fetch(
        new Request('https://app.test/api/auth/request-password-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            login: 'alexey_user',
            email: 'wrong@example.com',
            redirectTo: 'https://app.test',
          }),
        }),
        testEnv
      );
      assert.equal(resMismatch.status, 400);
      assert.equal(recoverPayload, null);

      const resMatched = await workerMod.default.fetch(
        new Request('https://app.test/api/auth/request-password-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            login: 'Alexey_User',
            email: 'ALEXEY@example.com',
            redirectTo: 'https://app.test',
          }),
        }),
        testEnv
      );
      assert.equal(resMatched.status, 200);
      const data = await resMatched.json();
      assert.equal(data.ok, true);
      assert.equal(recoverPayload?.email, 'alexey@example.com');
    });
  });
});

describe('PWA Update Mechanism & iOS Cache-Control Headers', () => {
  const testEnv = {
    ASSETS: {
      fetch: async (req) =>
        new Response('ok', {
          status: 200,
          headers: {
            'Cache-Control': req.url.includes('/assets/')
              ? 'public, max-age=31536000, immutable'
              : 'public, max-age=3600',
          },
        }),
    },
    SUPABASE_URL: 'https://example.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-test-key',
    VAPID_PUBLIC_KEY: 'test-public',
    VAPID_PRIVATE_KEY: 'test-private',
  };

  test('appUpdate helpers enforce 30s throttle and detect server version changes', () => {
    assert.equal(appUpdateMod.UPDATE_CHECK_THROTTLE_MS, 30_000);
    assert.equal(
      appUpdateMod.extractServerVersion({ version: '1765200000000' }),
      '1765200000000'
    );
    assert.equal(
      appUpdateMod.isNewVersionAvailable('1765200000000', '1765200000000'),
      false
    );
    assert.equal(
      appUpdateMod.isNewVersionAvailable('1765200000001', '1765200000000'),
      true
    );
    assert.equal(
      appUpdateMod.isNewVersionAvailable('', '1765200000000'),
      false
    );
  });

  test('Worker sends strict no-store Cache-Control on /version.json, /sw.js, /index.html, and SPA shell routes', async () => {
    const paths = ['/version.json', '/sw.js', '/index.html', '/', '/w/demo1234'];
    for (const reqPath of paths) {
      const res = await workerMod.default.fetch(
        new Request(`https://app.test${reqPath}`),
        testEnv
      );
      assert.equal(res.status, 200);
      assert.equal(
        res.headers.get('Cache-Control'),
        'no-store, no-cache, must-revalidate, max-age=0',
        `Expected strict no-store Cache-Control on ${reqPath}`
      );
      assert.equal(res.headers.get('Pragma'), 'no-cache');
      assert.equal(res.headers.get('Expires'), '0');
    }

    const staticBundleRes = await workerMod.default.fetch(
      new Request('https://app.test/assets/index-abc123.js'),
      testEnv
    );
    assert.equal(
      staticBundleRes.headers.get('Cache-Control'),
      'public, max-age=31536000, immutable'
    );
  });
});

describe('Non-Auth Input Autofill Suppression Audit', () => {
  test('Non-auth components suppress password/email autofill triggers while AuthScreen keeps credential autofill', async () => {
    const nonAuthFiles = [
      'src/components/PlanDetailScreen.tsx',
      'src/components/CreatePlanSheet.tsx',
      'src/components/ItemFormSheet.tsx',
      'src/components/CreateWishlistSheet.tsx',
      'src/components/WishlistItemFormSheet.tsx',
      'src/components/GuestWishlistScreen.tsx',
      'src/components/ProfileSheet.tsx',
    ];

    for (const relPath of nonAuthFiles) {
      const content = await fs.readFile(path.join(ROOT, relPath), 'utf8');
      assert.equal(
        /NO_AUTOFILL_/.test(content),
        true,
        `${relPath} should use NO_AUTOFILL_* constants`
      );
      assert.equal(
        /type="text"|type="email"|autoComplete="(?:email|username|current-password|new-password)"/.test(
          content
        ),
        false,
        `${relPath} must not contain autofill-triggering input type or autoComplete`
      );
      assert.equal(
        /id="(?:profile-login|profile-email|profile-new-password|profile-confirm-password|plan-title|wishlist-title|item-title)"/.test(
          content
        ),
        false,
        `${relPath} must not expose credential-triggering input IDs`
      );
    }

    const authContent = await fs.readFile(
      path.join(ROOT, 'src/components/AuthScreen.tsx'),
      'utf8'
    );
    assert.equal(/autoComplete="username"/.test(authContent), true);
    assert.equal(/'current-password'/.test(authContent), true);
    assert.equal(/'new-password'/.test(authContent), true);
  });
});
