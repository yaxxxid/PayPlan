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
