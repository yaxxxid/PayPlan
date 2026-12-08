import {
  buildPushPayload,
  type PushMessage,
  type PushSubscription as WebPushSubscription,
  type VapidKeys,
} from '@block65/webcrypto-web-push';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { parseWishlistUrls } from '../src/utils/wishlist';

export interface Env {
  ASSETS: Fetcher;
  SUPABASE_URL?: string;
  VITE_SUPABASE_URL?: string;
  SUPABASE_SERVICE_ROLE_KEY: string;
  VAPID_PUBLIC_KEY?: string;
  VITE_VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT?: string;
}

interface PushSubscriptionRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_id: string;
}

interface SendPushRequest {
  userIds: string[];
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

interface NotificationQueueRow {
  id: string;
  list_id: string;
  author_id: string;
  item_title?: string | null;
  title?: string | null;
  send_after: string;
}

interface NotificationSettingsRow {
  user_id: string;
  digest_enabled: boolean;
  digest_days: (number | string)[] | null;
  digest_time: string | null;
  timezone: string | null;
  list_ids: string[] | null;
  in_store_until?: string | null;
  last_digest_date?: string | null;
}

function jsonResponse(
  data: unknown,
  status = 200,
  extraHeaders?: Record<string, string>
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

export const NO_STORE_CACHE_CONTROL =
  'no-store, no-cache, must-revalidate, max-age=0';

async function fetchAssetWithNoStore(
  env: Env,
  request: Request
): Promise<Response> {
  const assetRes = await env.ASSETS.fetch(request);
  const headers = new Headers(assetRes.headers);
  headers.set('Cache-Control', NO_STORE_CACHE_CONTROL);
  headers.set('Pragma', 'no-cache');
  headers.set('Expires', '0');
  return new Response(assetRes.body, {
    status: assetRes.status,
    statusText: assetRes.statusText,
    headers,
  });
}

const SAFE_SHARE_TOKEN_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;
const WISHLIST_PRIORITY_ORDER: Record<string, number> = {
  really_want: 0,
  want: 1,
  nice_to_have: 2,
};

function parseSafeToken(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return SAFE_SHARE_TOKEN_REGEX.test(trimmed) ? trimmed : null;
}

function decodePathSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment).trim();
  } catch {
    return null;
  }
}

function createAdminSupabase(env: Env): SupabaseClient {
  const url = (env.SUPABASE_URL ?? env.VITE_SUPABASE_URL ?? '').trim();
  const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();

  if (!url || !serviceKey) {
    throw new Error(
      'Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in Worker environment'
    );
  }

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

function getVapidKeys(env: Env): VapidKeys {
  const publicKey = (env.VAPID_PUBLIC_KEY ?? env.VITE_VAPID_PUBLIC_KEY ?? '').trim();
  const privateKey = (env.VAPID_PRIVATE_KEY ?? '').trim();
  const subject = (env.VAPID_SUBJECT ?? 'mailto:admin@payplan.app').trim();

  if (!publicKey || !privateKey) {
    throw new Error(
      'Missing VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY in Worker environment'
    );
  }

  return {
    subject,
    publicKey,
    privateKey,
  };
}

function pluralizeRu(
  count: number,
  one: string,
  few: string,
  many: string
): string {
  const mod100 = Math.abs(count) % 100;
  const mod10 = mod100 % 10;
  if (mod100 > 10 && mod100 < 20) return many;
  if (mod10 > 1 && mod10 < 5) return few;
  if (mod10 === 1) return one;
  return many;
}

function extractErrorInfo(err: unknown): { message: string; details: string } {
  if (err instanceof Error) {
    return {
      message: err.message || 'Unknown error',
      details: err.stack || String(err),
    };
  }
  if (err && typeof err === 'object') {
    const obj = err as Record<string, unknown>;
    const msg =
      typeof obj.message === 'string' && obj.message.trim()
        ? obj.message.trim()
        : 'Unknown error';
    let serialized = '';
    try {
      serialized = JSON.stringify(obj);
    } catch {
      serialized = String(err);
    }
    return {
      message: msg,
      details: serialized,
    };
  }
  return {
    message: String(err),
    details: String(err),
  };
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAFE_TAG_REGEX = /^[a-zA-Z0-9._-]{1,64}$/;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function sanitizePushUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string') return '/';
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return '/';
  }
  return trimmed.slice(0, 256);
}

async function authenticateCaller(
  request: Request,
  supabase: SupabaseClient
): Promise<{ id: string } | null> {
  const authHeader = request.headers.get('Authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  if (!token) return null;

  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user?.id || !isUuid(data.user.id)) {
    return null;
  }
  return { id: data.user.id };
}

async function resolvePublicOwnerName(
  supabase: SupabaseClient,
  userId?: string | null
): Promise<string | undefined> {
  if (!userId || !isUuid(userId)) return undefined;
  try {
    const { data, error } = await supabase.auth.admin.getUserById(userId);
    if (error || !data?.user) return undefined;
    const meta = data.user.user_metadata as Record<string, unknown> | undefined;
    const displayName =
      typeof meta?.display_name === 'string' ? meta.display_name.trim() : '';
    const username =
      typeof meta?.username === 'string' ? meta.username.trim() : '';
    return displayName || username || undefined;
  } catch {
    return undefined;
  }
}

async function getAuthorizedCoMemberIds(
  supabase: SupabaseClient,
  callerId: string
): Promise<Set<string>> {
  const { data: callerLists, error: clErr } = await supabase
    .from('list_members')
    .select('list_id')
    .eq('user_id', callerId);

  if (clErr) throw clErr;

  const listIds = ((callerLists ?? []) as { list_id: string }[])
    .map((r) => r.list_id)
    .filter((id) => isUuid(id));

  const allowed = new Set<string>([callerId]);
  if (listIds.length === 0) return allowed;

  const { data: coMembers, error: cmErr } = await supabase
    .from('list_members')
    .select('user_id')
    .in('list_id', listIds);

  if (cmErr) throw cmErr;

  for (const row of (coMembers ?? []) as { user_id: string }[]) {
    if (isUuid(row.user_id)) {
      allowed.add(row.user_id.toLowerCase());
    }
  }
  return allowed;
}

async function sendWebPushToUsers(
  supabase: SupabaseClient,
  vapid: VapidKeys,
  params: SendPushRequest
): Promise<{ sent: number; removed: number; failed: number; errors: string[] }> {
  const uniqueUserIds = Array.from(
    new Set(
      params.userIds
        .map((id) => (typeof id === 'string' ? id.trim() : ''))
        .filter((id) => isUuid(id))
    )
  );

  if (uniqueUserIds.length === 0) {
    return { sent: 0, removed: 0, failed: 0, errors: [] };
  }

  const { data: rows, error } = await supabase
    .from('push_subscriptions')
    .select('endpoint, p256dh, auth, user_id')
    .in('user_id', uniqueUserIds);

  if (error) {
    console.error('[PayPlan Worker] push_subscriptions select error:', error);
    throw error;
  }

  const subscriptions = (rows ?? []) as PushSubscriptionRow[];
  if (subscriptions.length === 0) {
    return { sent: 0, removed: 0, failed: 0, errors: [] };
  }

  const message: PushMessage = {
    data: {
      title: params.title,
      body: params.body,
      url: params.url ?? '/',
      ...(params.tag ? { tag: params.tag } : {}),
    },
    options: {
      ttl: 3600,
      urgency: 'normal',
      ...(params.tag ? { topic: params.tag.slice(0, 32) } : {}),
    },
  };

  let sent = 0;
  let removed = 0;
  let failed = 0;
  const errors: string[] = [];
  const staleEndpoints: string[] = [];

  await Promise.all(
    subscriptions.map(async (row) => {
      const subscription: WebPushSubscription = {
        endpoint: row.endpoint,
        expirationTime: null,
        keys: {
          p256dh: row.p256dh,
          auth: row.auth,
        },
      };

      try {
        const payload = await buildPushPayload(message, subscription, vapid);
        const res = await fetch(subscription.endpoint, payload);

        if (res.status === 410 || res.status === 404) {
          staleEndpoints.push(row.endpoint);
          removed += 1;
        } else if (res.ok) {
          sent += 1;
        } else {
          failed += 1;
          const bodyText = await res.text().catch(() => '');
          const errMsg = `HTTP ${res.status}${bodyText ? `: ${bodyText}` : ''}`;
          errors.push(errMsg);
          console.error('[PayPlan Worker] Push service error:', errMsg);
        }
      } catch (err) {
        failed += 1;
        const info = extractErrorInfo(err);
        errors.push(info.message);
        console.error('[PayPlan Worker] Push send failed:', err);
      }
    })
  );

  if (staleEndpoints.length > 0) {
    const { error: delErr } = await supabase
      .from('push_subscriptions')
      .delete()
      .in('endpoint', staleEndpoints);

    if (delErr) {
      console.error(
        '[PayPlan Worker] Failed deleting stale subscriptions:',
        delErr
      );
    }
  }

  return { sent, removed, failed, errors };
}

async function processNotificationQueue(
  supabase: SupabaseClient,
  vapid: VapidKeys
): Promise<void> {
  const nowIso = new Date().toISOString();

  const { data: queueRows, error: queueErr } = await supabase
    .from('notification_queue')
    .select('*')
    .lte('send_after', nowIso)
    .order('created_at', { ascending: true })
    .limit(200);

  if (queueErr) {
    console.error('[PayPlan Cron] notification_queue query error:', queueErr);
    return;
  }

  const rows = (queueRows ?? []) as NotificationQueueRow[];
  if (rows.length === 0) return;

  const groupedByList = new Map<string, NotificationQueueRow[]>();
  for (const row of rows) {
    const bucket = groupedByList.get(row.list_id) ?? [];
    bucket.push(row);
    groupedByList.set(row.list_id, bucket);
  }

  const listIds = Array.from(groupedByList.keys());

  const [listsRes, membersRes] = await Promise.all([
    supabase.from('lists').select('id, title').in('id', listIds),
    supabase.from('list_members').select('list_id, user_id').in('list_id', listIds),
  ]);

  if (listsRes.error) {
    console.error('[PayPlan Cron] lists query error:', listsRes.error);
    return;
  }
  if (membersRes.error) {
    console.error('[PayPlan Cron] list_members query error:', membersRes.error);
    return;
  }

  const listTitleById = new Map<string, string>();
  for (const l of (listsRes.data ?? []) as { id: string; title: string }[]) {
    listTitleById.set(l.id, l.title);
  }

  const membersByList = new Map<string, string[]>();
  for (const m of (membersRes.data ?? []) as {
    list_id: string;
    user_id: string;
  }[]) {
    const arr = membersByList.get(m.list_id) ?? [];
    arr.push(m.user_id);
    membersByList.set(m.list_id, arr);
  }

  for (const [listId, listRows] of groupedByList.entries()) {
    const listTitle = listTitleById.get(listId) ?? 'Незабудь';
    const memberIds = membersByList.get(listId) ?? [];

    for (const recipientId of memberIds) {
      const itemsForRecipient = listRows.filter(
        (r) => r.author_id !== recipientId
      );
      if (itemsForRecipient.length === 0) continue;

      const titles = itemsForRecipient
        .map((r) => (r.item_title ?? r.title ?? '').trim())
        .filter(Boolean);

      const previewList = titles.slice(0, 3).join(', ');
      const suffix = titles.length > 3 ? '…' : '';
      const count = itemsForRecipient.length;
      const word = pluralizeRu(count, 'позиция', 'позиции', 'позиций');

      const body = previewList
        ? `Добавлено ${count} ${word}: ${previewList}${suffix}`
        : `Добавлено ${count} ${word}`;

      try {
        await sendWebPushToUsers(supabase, vapid, {
          userIds: [recipientId],
          title: listTitle,
          body,
          url: '/',
          tag: `queue-${listId}`,
        });
      } catch (pushErr) {
        console.error(
          `[PayPlan Cron] Queue push failed for recipient ${recipientId}:`,
          pushErr
        );
      }
    }
  }

  const processedIds = rows.map((r) => r.id);
  const { error: deleteErr } = await supabase
    .from('notification_queue')
    .delete()
    .in('id', processedIds);

  if (deleteErr) {
    console.error('[PayPlan Cron] Failed clearing notification_queue:', deleteErr);
  }
}

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
};

function getZonedNow(
  timeZone: string,
  now: Date
): { date: string; hhmm: string; dayOfWeek: number } | null {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });

    const parts = formatter.formatToParts(now);
    const get = (type: Intl.DateTimeFormatPartTypes) =>
      parts.find((p) => p.type === type)?.value ?? '';

    const year = get('year');
    const month = get('month');
    const day = get('day');
    let hour = get('hour');
    const minute = get('minute');
    if (hour === '24') hour = '00';

    const weekdayKey = get('weekday').toLowerCase().slice(0, 3);
    const dayOfWeek = WEEKDAY_MAP[weekdayKey];
    if (dayOfWeek === undefined || !year || !month || !day || !hour || !minute) {
      return null;
    }

    return {
      date: `${year}-${month}-${day}`,
      hhmm: `${hour.padStart(2, '0')}:${minute.padStart(2, '0')}`,
      dayOfWeek,
    };
  } catch {
    return null;
  }
}

function normalizeTimeHHMM(raw: string | null): string | null {
  if (!raw) return null;
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

function toMinutesOfDay(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function matchesDigestDay(
  days: (number | string)[] | null,
  dayOfWeek: number
): boolean {
  if (!Array.isArray(days) || days.length === 0) return false;
  const shortKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const isoDay = dayOfWeek === 0 ? 7 : dayOfWeek;

  return days.some((d) => {
    if (typeof d === 'number') {
      return d === dayOfWeek || (dayOfWeek === 0 && d === 7);
    }
    const lower = String(d).trim().toLowerCase();
    return (
      lower === String(dayOfWeek) ||
      lower === String(isoDay) ||
      lower.startsWith(shortKeys[dayOfWeek])
    );
  });
}

async function processEveningDigests(
  supabase: SupabaseClient,
  vapid: VapidKeys
): Promise<void> {
  const now = new Date();
  const nowMs = now.getTime();

  const { data: settingsRows, error: settingsErr } = await supabase
    .from('notification_settings')
    .select('*')
    .eq('digest_enabled', true);

  if (settingsErr) {
    console.error('[PayPlan Cron] notification_settings query error:', settingsErr);
    return;
  }

  const settings = (settingsRows ?? []) as NotificationSettingsRow[];
  if (settings.length === 0) return;

  for (const setting of settings) {
    const tz = setting.timezone?.trim() || 'UTC';
    const zoned = getZonedNow(tz, now);
    if (!zoned) continue;

    if (setting.last_digest_date === zoned.date) continue;

    const targetTime = normalizeTimeHHMM(setting.digest_time);
    if (!targetTime) continue;
    const diffMinutes = toMinutesOfDay(zoned.hhmm) - toMinutesOfDay(targetTime);
    if (diffMinutes < 0 || diffMinutes > 4) continue;

    if (!matchesDigestDay(setting.digest_days, zoned.dayOfWeek)) continue;

    // Resolve target lists (selected list_ids or all lists user belongs to)
    let targetListIds = (setting.list_ids ?? []).filter(Boolean);
    if (targetListIds.length === 0) {
      const { data: userLists, error: ulErr } = await supabase
        .from('list_members')
        .select('list_id')
        .eq('user_id', setting.user_id);

      if (ulErr) {
        console.error('[PayPlan Cron] digest list_members query error:', ulErr);
        continue;
      }
      targetListIds = ((userLists ?? []) as { list_id: string }[]).map(
        (r) => r.list_id
      );
    }

    if (targetListIds.length === 0) continue;

    // Check whether ANY member of the selected lists is currently in "Я в магазине" mode
    const { data: listMembersRows, error: lmErr } = await supabase
      .from('list_members')
      .select('user_id, in_store_until')
      .in('list_id', targetListIds);

    if (lmErr) {
      console.error('[PayPlan Cron] digest in-store check error:', lmErr);
      continue;
    }

    const members = (listMembersRows ?? []) as {
      user_id: string;
      in_store_until?: string | null;
    }[];

    const anyMemberInStoreOnList = members.some(
      (m) => m.in_store_until && new Date(m.in_store_until).getTime() > nowMs
    );
    if (anyMemberInStoreOnList) continue;

    const memberUserIds = Array.from(new Set(members.map((m) => m.user_id)));
    if (memberUserIds.length > 0) {
      const { data: memberSettings } = await supabase
        .from('notification_settings')
        .select('user_id, in_store_until')
        .in('user_id', memberUserIds);

      const anySettingInStore = (
        (memberSettings ?? []) as {
          user_id: string;
          in_store_until?: string | null;
        }[]
      ).some(
        (s) => s.in_store_until && new Date(s.in_store_until).getTime() > nowMs
      );
      if (anySettingInStore) continue;
    }

    // Count unbought items in selected lists
    const { data: unboughtItems, error: itemsErr } = await supabase
      .from('items')
      .select('priority')
      .in('list_id', targetListIds)
      .eq('is_bought', false)
      .in('priority', ['today', 'planned']);

    if (itemsErr) continue;

    let todayCount = 0;
    let plannedCount = 0;
    for (const item of (unboughtItems ?? []) as { priority: string }[]) {
      if (item.priority === 'today') todayCount += 1;
      else if (item.priority === 'planned') plannedCount += 1;
    }

    if (todayCount === 0) continue;

    const todayWord = pluralizeRu(todayCount, 'покупка', 'покупки', 'покупок');
    const tail =
      plannedCount > 0 ? ` · Ещё ${plannedCount} в разделе «В планах»` : '';

    await sendWebPushToUsers(supabase, vapid, {
      userIds: [setting.user_id],
      title: 'Незабудь — покупки на сегодня',
      body: `Сегодня: ${todayCount} ${todayWord}${tail}`,
      url: '/',
      tag: `digest-${zoned.date}`,
    });

    await supabase
      .from('notification_settings')
      .update({ last_digest_date: zoned.date })
      .eq('user_id', setting.user_id);
  }
}

const EMAIL_CHECK_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

async function verifyRecoveryLoginAndEmail(
  supabase: SupabaseClient,
  cleanLogin: string,
  cleanEmail: string
): Promise<boolean> {
  if (!cleanLogin || !cleanEmail || cleanEmail.endsWith('@payplan.app')) {
    return false;
  }

  const { data: rpcMatched, error: rpcErr } = await supabase.rpc(
    'verify_recovery_identity',
    {
      p_login: cleanLogin,
      p_email: cleanEmail,
    }
  );

  if (!rpcErr) {
    return Boolean(rpcMatched);
  }

  const code =
    typeof (rpcErr as { code?: unknown }).code === 'string'
      ? (rpcErr as { code: string }).code
      : '';
  if (code !== 'PGRST202' && code !== '42883') {
    throw rpcErr;
  }

  // Fallback via Supabase Auth Admin API if verify_recovery_identity RPC isn't installed yet
  const perPage = 100;
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({
      page,
      perPage,
    });
    if (error) throw error;

    const users = data?.users ?? [];
    for (const user of users) {
      const userEmail = (user.email ?? '').trim().toLowerCase();
      const metaUsername =
        typeof user.user_metadata?.username === 'string'
          ? user.user_metadata.username.trim().toLowerCase()
          : '';
      const metaDisplayName =
        typeof user.user_metadata?.display_name === 'string'
          ? user.user_metadata.display_name.trim().toLowerCase()
          : '';
      const metaRecoveryEmail =
        typeof user.user_metadata?.recovery_email === 'string'
          ? user.user_metadata.recovery_email.trim().toLowerCase()
          : '';

      const loginMatches =
        metaUsername === cleanLogin ||
        metaDisplayName === cleanLogin ||
        userEmail === cleanLogin ||
        userEmail === `${cleanLogin}@payplan.app`;

      if (!loginMatches) continue;

      const savedProfileEmail =
        userEmail && !userEmail.endsWith('@payplan.app')
          ? userEmail
          : metaRecoveryEmail;

      if (
        savedProfileEmail &&
        !savedProfileEmail.endsWith('@payplan.app') &&
        savedProfileEmail === cleanEmail
      ) {
        return true;
      }
    }

    if (users.length < perPage) break;
  }

  return false;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (
      url.pathname === '/api/auth/request-password-reset' &&
      request.method === 'POST'
    ) {
      try {
        const body = (await request.json().catch(() => null)) as {
          login?: unknown;
          email?: unknown;
          redirectTo?: unknown;
        } | null;

        const cleanLogin =
          typeof body?.login === 'string'
            ? body.login.trim().toLowerCase()
            : '';
        const cleanEmail =
          typeof body?.email === 'string'
            ? body.email.trim().toLowerCase()
            : '';

        if (!cleanLogin || cleanLogin.length < 3 || cleanLogin.length > 64 || /\s/.test(cleanLogin)) {
          return jsonResponse(
            { ok: false, error: 'Введите корректный логин' },
            400
          );
        }

        if (
          !cleanEmail ||
          cleanEmail.length > 254 ||
          cleanEmail.includes('..') ||
          !EMAIL_CHECK_REGEX.test(cleanEmail)
        ) {
          return jsonResponse(
            { ok: false, error: 'Введите корректный Email' },
            400
          );
        }

        let safeRedirectTo = url.origin;
        if (typeof body?.redirectTo === 'string' && body.redirectTo.trim()) {
          try {
            const parsedRedirect = new URL(body.redirectTo.trim());
            if (parsedRedirect.origin === url.origin) {
              safeRedirectTo = parsedRedirect.origin;
            }
          } catch {
            // Keep default url.origin
          }
        }

        const supabase = createAdminSupabase(env);
        const matches = await verifyRecoveryLoginAndEmail(
          supabase,
          cleanLogin,
          cleanEmail
        );

        if (!matches) {
          return jsonResponse(
            {
              ok: false,
              error:
                'Указанный Email не совпадает с почтой, сохранённой в профиле этого пользователя.',
            },
            400
          );
        }

        const { error: resetErr } = await supabase.auth.resetPasswordForEmail(
          cleanEmail,
          { redirectTo: safeRedirectTo }
        );
        if (resetErr) {
          return jsonResponse(
            { ok: false, error: resetErr.message },
            400
          );
        }

        return jsonResponse({ ok: true });
      } catch (err) {
        console.error('[PayPlan Worker] /api/auth/request-password-reset error:', err);
        const info = extractErrorInfo(err);
        return jsonResponse(
          { ok: false, error: info.message },
          500
        );
      }
    }

    if (url.pathname === '/api/push/send' && request.method === 'POST') {
      try {
        const supabase = createAdminSupabase(env);
        const caller = await authenticateCaller(request, supabase);
        if (!caller) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }

        const body = (await request.json().catch(() => null)) as
          | Partial<SendPushRequest>
          | null;
        if (
          !body ||
          !Array.isArray(body.userIds) ||
          typeof body.title !== 'string' ||
          typeof body.body !== 'string'
        ) {
          return jsonResponse(
            { error: 'Expected { userIds, title, body, url?, tag? }' },
            400
          );
        }

        const rawUserIds = body.userIds;
        if (rawUserIds.length === 0 || rawUserIds.length > 100) {
          return jsonResponse(
            { error: 'userIds must contain between 1 and 100 UUIDs' },
            400
          );
        }

        const normalizedUserIds: string[] = [];
        for (const id of rawUserIds) {
          if (!isUuid(id)) {
            return jsonResponse(
              { error: 'Invalid userIds: expected UUID array' },
              400
            );
          }
          normalizedUserIds.push(id.trim().toLowerCase());
        }

        const allowedRecipients = await getAuthorizedCoMemberIds(
          supabase,
          caller.id.toLowerCase()
        );
        const unauthorizedTarget = normalizedUserIds.some(
          (id) => !allowedRecipients.has(id)
        );
        if (unauthorizedTarget) {
          return jsonResponse(
            { error: 'Forbidden: recipient does not share a list with caller' },
            403
          );
        }

        const safeTitle = body.title.trim().slice(0, 120);
        const safeBody = body.body.trim().slice(0, 500);
        if (!safeTitle || !safeBody) {
          return jsonResponse(
            { error: 'title and body must be non-empty' },
            400
          );
        }

        const safeTag =
          typeof body.tag === 'string' && SAFE_TAG_REGEX.test(body.tag.trim())
            ? body.tag.trim()
            : undefined;

        const vapid = getVapidKeys(env);
        const result = await sendWebPushToUsers(supabase, vapid, {
          userIds: normalizedUserIds,
          title: safeTitle,
          body: safeBody,
          url: sanitizePushUrl(body.url),
          tag: safeTag,
        });

        return jsonResponse({ ok: true, ...result });
      } catch (err) {
        console.error('[PayPlan Worker] /api/push/send error:', err);
        const info = extractErrorInfo(err);
        return jsonResponse(
          { ok: false, error: info.message, details: info.details },
          500
        );
      }
    }

    if (url.pathname === '/api/push/test' && request.method === 'POST') {
      try {
        const supabase = createAdminSupabase(env);
        const caller = await authenticateCaller(request, supabase);
        if (!caller) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }

        const body = (await request.json().catch(() => null)) as
          | { userId?: unknown }
          | null;
        if (!body || !isUuid(body.userId)) {
          return jsonResponse({ error: 'Expected valid UUID { userId }' }, 400);
        }
        const userId = body.userId.trim().toLowerCase();

        if (caller.id.toLowerCase() !== userId) {
          return jsonResponse(
            { error: 'Forbidden: can only send test push to yourself' },
            403
          );
        }

        const vapid = getVapidKeys(env);
        const result = await sendWebPushToUsers(supabase, vapid, {
          userIds: [userId],
          title: 'Незабудь',
          body: 'Уведомления работают!',
          url: '/',
          tag: 'payplan-test',
        });

        return jsonResponse({ ok: true, ...result });
      } catch (err) {
        console.error('[PayPlan Worker] /api/push/test error:', err);
        const info = extractErrorInfo(err);
        return jsonResponse(
          { ok: false, error: info.message, details: info.details },
          500
        );
      }
    }

    if (url.pathname === '/api/wishlists/owners' && request.method === 'POST') {
      try {
        const supabase = createAdminSupabase(env);
        const caller = await authenticateCaller(request, supabase);
        if (!caller) {
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }

        const body = (await request.json().catch(() => null)) as {
          wishlistIds?: unknown;
        } | null;
        const rawIds = Array.isArray(body?.wishlistIds) ? body.wishlistIds : [];
        const safeIds: string[] = [];
        for (const id of rawIds.slice(0, 50)) {
          if (isUuid(id)) {
            safeIds.push(id.trim().toLowerCase());
          }
        }
        if (safeIds.length === 0) {
          return jsonResponse({ owners: {} });
        }

        const { data: savedRows, error: savedErr } = await supabase
          .from('saved_wishlists')
          .select('wishlist_id')
          .eq('user_id', caller.id)
          .in('wishlist_id', safeIds);

        if (savedErr) throw savedErr;
        const allowedWishlistIds = Array.from(
          new Set(
            ((savedRows ?? []) as { wishlist_id: string }[]).map(
              (r) => r.wishlist_id
            )
          )
        );
        if (allowedWishlistIds.length === 0) {
          return jsonResponse({ owners: {} });
        }

        const { data: wlRows, error: wlErr } = await supabase
          .from('wishlists')
          .select('id, user_id')
          .in('id', allowedWishlistIds);

        if (wlErr) throw wlErr;

        const nameByUserId = new Map<string, string | undefined>();
        const owners: Record<string, string> = {};
        for (const row of (wlRows ?? []) as { id: string; user_id: string }[]) {
          if (!row.user_id) continue;
          if (!nameByUserId.has(row.user_id)) {
            nameByUserId.set(
              row.user_id,
              await resolvePublicOwnerName(supabase, row.user_id)
            );
          }
          const resolved = nameByUserId.get(row.user_id);
          if (resolved) {
            owners[row.id] = resolved;
          }
        }

        return jsonResponse({ owners });
      } catch (err) {
        console.error('[PayPlan Worker] /api/wishlists/owners error:', err);
        return jsonResponse({ owners: {} });
      }
    }

    const wishlistActionMatch = url.pathname.match(
      /^\/api\/wishlist\/([^/]+)\/(book|unbook)$/
    );
    if (wishlistActionMatch && request.method === 'POST') {
      try {
        const shareToken = parseSafeToken(
          decodePathSegment(wishlistActionMatch[1])
        );
        const action = wishlistActionMatch[2];
        if (!shareToken) {
          return jsonResponse({ error: 'Invalid share token' }, 400);
        }

        const body = (await request.json().catch(() => null)) as {
          itemId?: unknown;
          guestName?: unknown;
          guestToken?: unknown;
        } | null;

        if (!body || !isUuid(body.itemId)) {
          return jsonResponse({ error: 'Expected valid UUID { itemId }' }, 400);
        }
        const itemId = body.itemId.trim().toLowerCase();

        const supabase = createAdminSupabase(env);
        const caller = await authenticateCaller(request, supabase);
        const authBookingToken = caller
          ? `user:${caller.id.toLowerCase()}`
          : null;
        const guestToken = parseSafeToken(body.guestToken);
        const bookingToken = authBookingToken ?? guestToken;

        if (!bookingToken) {
          return jsonResponse({ error: 'Expected valid guestToken' }, 400);
        }

        const { data: wishlist, error: wlErr } = await supabase
          .from('wishlists')
          .select('id')
          .eq('share_token', shareToken)
          .maybeSingle();

        if (wlErr) throw wlErr;
        if (!wishlist) {
          return jsonResponse({ error: 'Вишлист не найден' }, 404);
        }
        const wishlistId = (wishlist as { id: string }).id;

        if (action === 'book') {
          let guestName =
            typeof body.guestName === 'string'
              ? body.guestName.trim().slice(0, 80)
              : '';
          if (!guestName && caller) {
            guestName =
              (await resolvePublicOwnerName(supabase, caller.id)) ||
              'Пользователь';
          }
          if (!guestName) {
            return jsonResponse({ error: 'Укажите, как вас подписать' }, 400);
          }

          const { data: existing, error: itemErr } = await supabase
            .from('wishlist_items')
            .select('id, is_received, booked_by_token')
            .eq('id', itemId)
            .eq('wishlist_id', wishlistId)
            .maybeSingle();

          if (itemErr) throw itemErr;
          if (!existing) {
            return jsonResponse({ error: 'Подарок не найден' }, 404);
          }
          const existingRow = existing as {
            id: string;
            is_received: boolean;
            booked_by_token: string | null;
          };
          if (existingRow.is_received) {
            return jsonResponse(
              { error: 'Подарок уже отмечен как полученный' },
              409
            );
          }
          if (existingRow.booked_by_token) {
            return jsonResponse(
              { error: 'Этот подарок уже забронирован' },
              409
            );
          }

          const bookedAt = new Date().toISOString();
          const { data: updated, error: updErr } = await supabase
            .from('wishlist_items')
            .update({
              booked_by_name: guestName,
              booked_by_token: bookingToken,
              booked_at: bookedAt,
            })
            .eq('id', itemId)
            .eq('wishlist_id', wishlistId)
            .eq('is_received', false)
            .is('booked_by_token', null)
            .select('id, booked_by_name, booked_at')
            .maybeSingle();

          if (updErr) throw updErr;
          if (!updated) {
            return jsonResponse(
              { error: 'Этот подарок уже забронирован' },
              409
            );
          }

          const updatedRow = updated as {
            id: string;
            booked_by_name: string | null;
            booked_at: string | null;
          };
          return jsonResponse(
            {
              ok: true,
              item: {
                id: updatedRow.id,
                isBooked: true,
                bookedByName: updatedRow.booked_by_name ?? guestName,
                isBookedByMe: true,
                bookedAt: updatedRow.booked_at ?? bookedAt,
              },
            },
            200,
            { 'Cache-Control': 'no-store' }
          );
        }

        // action === 'unbook'
        const { data: existing, error: itemErr } = await supabase
          .from('wishlist_items')
          .select('id, booked_by_token')
          .eq('id', itemId)
          .eq('wishlist_id', wishlistId)
          .maybeSingle();

        if (itemErr) throw itemErr;
        if (!existing) {
          return jsonResponse({ error: 'Подарок не найден' }, 404);
        }
        const existingRow = existing as {
          id: string;
          booked_by_token: string | null;
        };

        if (!existingRow.booked_by_token) {
          return jsonResponse(
            {
              ok: true,
              item: {
                id: existingRow.id,
                isBooked: false,
                bookedByName: null,
                isBookedByMe: false,
                bookedAt: null,
              },
            },
            200,
            { 'Cache-Control': 'no-store' }
          );
        }

        const matchesCaller =
          (authBookingToken && existingRow.booked_by_token === authBookingToken) ||
          (guestToken && existingRow.booked_by_token === guestToken);

        if (!matchesCaller) {
          return jsonResponse(
            { error: 'Можно снять только свою бронь' },
            403
          );
        }

        const matchedToken = existingRow.booked_by_token;
        const { data: updated, error: updErr } = await supabase
          .from('wishlist_items')
          .update({
            booked_by_name: null,
            booked_by_token: null,
            booked_at: null,
          })
          .eq('id', itemId)
          .eq('wishlist_id', wishlistId)
          .eq('booked_by_token', matchedToken)
          .select('id')
          .maybeSingle();

        if (updErr) throw updErr;
        if (!updated) {
          return jsonResponse(
            { error: 'Не удалось снять бронь' },
            409
          );
        }

        return jsonResponse(
          {
            ok: true,
            item: {
              id: itemId,
              isBooked: false,
              bookedByName: null,
              isBookedByMe: false,
              bookedAt: null,
            },
          },
          200,
          { 'Cache-Control': 'no-store' }
        );
      } catch (err) {
        console.error('[PayPlan Worker] /api/wishlist action error:', err);
        const info = extractErrorInfo(err);
        return jsonResponse(
          { error: info.message, details: info.details },
          500
        );
      }
    }

    const wishlistGetMatch = url.pathname.match(/^\/api\/wishlist\/([^/]+)$/);
    if (wishlistGetMatch && request.method === 'GET') {
      try {
        const shareToken = parseSafeToken(
          decodePathSegment(wishlistGetMatch[1])
        );
        if (!shareToken) {
          return jsonResponse({ error: 'Invalid share token' }, 400);
        }

        const guestToken = parseSafeToken(
          request.headers.get('X-Guest-Token') ??
            url.searchParams.get('guestToken')
        );

        const supabase = createAdminSupabase(env);
        const caller = await authenticateCaller(request, supabase);
        const authBookingToken = caller
          ? `user:${caller.id.toLowerCase()}`
          : null;

        const { data: wishlist, error: wlErr } = await supabase
          .from('wishlists')
          .select('id, user_id, title, description')
          .eq('share_token', shareToken)
          .maybeSingle();

        if (wlErr) throw wlErr;
        if (!wishlist) {
          return jsonResponse({ error: 'Вишлист не найден' }, 404);
        }
        const wlRow = wishlist as {
          id: string;
          user_id?: string | null;
          title: string;
          description: string | null;
        };
        const ownerId = wlRow.user_id?.trim() || undefined;
        const isOwner = Boolean(
          caller && ownerId && caller.id.toLowerCase() === ownerId.toLowerCase()
        );

        let isSaved = false;
        if (caller && !isOwner) {
          const { data: savedRow } = await supabase
            .from('saved_wishlists')
            .select('id')
            .eq('user_id', caller.id)
            .eq('wishlist_id', wlRow.id)
            .maybeSingle();
          isSaved = Boolean(savedRow);
        }
        const ownerName = await resolvePublicOwnerName(supabase, ownerId);

        const { data: rawItems, error: itemsErr } = await supabase
          .from('wishlist_items')
          .select(
            'id, title, url, price, comment, priority, is_received, booked_by_name, booked_by_token, booked_at, created_at'
          )
          .eq('wishlist_id', wlRow.id)
          .eq('is_received', false)
          .order('created_at', { ascending: false });

        if (itemsErr) throw itemsErr;

        const items = ((rawItems ?? []) as {
          id: string;
          title: string;
          url: string | null;
          price: string | null;
          comment: string | null;
          priority: string;
          is_received: boolean;
          booked_by_name: string | null;
          booked_by_token: string | null;
          booked_at: string | null;
          created_at: string;
        }[])
          .map((row) => {
            const isBooked = Boolean(row.booked_by_token);
            const isBookedByMe = Boolean(
              row.booked_by_token &&
                ((authBookingToken && row.booked_by_token === authBookingToken) ||
                  (guestToken && row.booked_by_token === guestToken))
            );
            const priority =
              row.priority === 'really_want' ||
              row.priority === 'want' ||
              row.priority === 'nice_to_have'
                ? row.priority
                : 'want';

            const urls = parseWishlistUrls(row.url);

            return {
              id: row.id,
              title: row.title,
              url: urls[0] ?? undefined,
              urls,
              price: row.price?.trim() || undefined,
              comment: row.comment?.trim() || undefined,
              priority,
              isReceived: Boolean(row.is_received),
              isBooked,
              bookedByName: isBooked
                ? row.booked_by_name?.trim() || 'Гость'
                : undefined,
              isBookedByMe,
              bookedAt: isBooked ? (row.booked_at ?? undefined) : undefined,
              createdAt: row.created_at,
            };
          })
          .sort((a, b) => {
            const pa = WISHLIST_PRIORITY_ORDER[a.priority] ?? 1;
            const pb = WISHLIST_PRIORITY_ORDER[b.priority] ?? 1;
            if (pa !== pb) return pa - pb;
            return (
              new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
            );
          });

        return jsonResponse(
          {
            wishlist: {
              id: wlRow.id,
              userId: ownerId,
              user_id: ownerId,
              title: wlRow.title,
              description: wlRow.description?.trim() || undefined,
              ownerName,
              isOwner,
              isSaved,
            },
            items,
          },
          200,
          { 'Cache-Control': 'no-store' }
        );
      } catch (err) {
        console.error('[PayPlan Worker] GET /api/wishlist error:', err);
        const info = extractErrorInfo(err);
        return jsonResponse(
          { error: info.message, details: info.details },
          500
        );
      }
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Not found' }, 404);
    }

    if (
      url.pathname === '/version.json' ||
      url.pathname === '/sw.js' ||
      url.pathname === '/registerSW.js' ||
      url.pathname === '/manifest.webmanifest' ||
      url.pathname === '/index.html' ||
      url.pathname === '/' ||
      !/\.[a-zA-Z0-9]+$/.test(url.pathname)
    ) {
      return fetchAssetWithNoStore(env, request);
    }

    return env.ASSETS.fetch(request);
  },

  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext
  ): Promise<void> {
    ctx.waitUntil(
      (async () => {
        try {
          const supabase = createAdminSupabase(env);
          const vapid = getVapidKeys(env);
          await Promise.all([
            processNotificationQueue(supabase, vapid),
            processEveningDigests(supabase, vapid),
          ]);
        } catch (err) {
          console.error('[PayPlan Cron] Scheduled run failed:', err);
        }
      })()
    );
  },
} satisfies ExportedHandler<Env>;
