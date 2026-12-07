import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  InvitePreview,
  ItemLink,
  LargeStatus,
  ListMemberInfo,
  ListMemberState,
  ListRole,
  NotificationSettings,
  PlanColor,
  PlanIcon,
  Priority,
  ShareLink,
  ShareRole,
  ShoppingItem,
  ShoppingList,
} from '../types';

export interface DbListRow {
  id: string;
  title: string;
  color: string;
  icon: string;
  is_pinned: boolean;
  is_archived: boolean;
  owner_id: string;
  created_at: string;
}

export interface DbItemRow {
  id: string;
  list_id: string;
  title: string;
  level: string | null;
  priority: string;
  status: string | null;
  price: number | string | null;
  links: unknown;
  note: string | null;
  category: string | null;
  is_bought: boolean;
  created_at: string;
}

const VALID_COLORS = new Set<PlanColor>([
  'blue',
  'emerald',
  'amber',
  'rose',
  'violet',
  'slate',
]);

const VALID_ICONS = new Set<PlanIcon>([
  'home',
  'party',
  'cart',
  'plane',
  'gift',
  'wrench',
  'heart',
  'sparkles',
]);

const VALID_PRIORITIES = new Set<Priority>(['today', 'planned', 'low']);
const VALID_STATUSES = new Set<LargeStatus>(['research', 'saving', 'ready']);
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INVITE_TOKEN_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;
const TIME_PREFIX_REGEX = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/;

export function normalizeDigestTime(raw?: string | null): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  const match = trimmed.match(TIME_PREFIX_REGEX);
  if (!match) return '18:00';
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function assertUuid(value: string, fieldName = 'id'): string {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (!UUID_REGEX.test(trimmed)) {
    throw new Error(`Invalid ${fieldName} format`);
  }
  return trimmed;
}

export function sanitizeInviteToken(rawToken: string): string {
  const trimmed = typeof rawToken === 'string' ? rawToken.trim() : '';
  if (!INVITE_TOKEN_REGEX.test(trimmed)) {
    throw new Error('Invite link is invalid or inactive');
  }
  return trimmed;
}

export function sanitizeHttpUrl(rawUrl: string): string | null {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export function sanitizeLinks(links: ItemLink[]): ItemLink[] {
  if (!Array.isArray(links)) return [];
  const safe: ItemLink[] = [];
  for (let i = 0; i < links.length && safe.length < 20; i += 1) {
    const entry = links[i];
    if (!entry || typeof entry !== 'object') continue;
    const safeUrl = sanitizeHttpUrl(String(entry.url ?? ''));
    if (!safeUrl) continue;
    const label =
      typeof entry.label === 'string' ? entry.label.trim().slice(0, 120) : '';
    const id =
      typeof entry.id === 'string' && entry.id.trim()
        ? entry.id.trim().slice(0, 64)
        : `link-${safe.length}`;
    safe.push({ id, label, url: safeUrl });
  }
  return safe;
}

function parseLinks(raw: unknown): ItemLink[] {
  if (!Array.isArray(raw)) return [];
  return sanitizeLinks(
    raw.filter(
      (entry): entry is ItemLink =>
        typeof entry === 'object' &&
        entry !== null &&
        typeof (entry as Record<string, unknown>).url === 'string'
    )
  );
}

export function mapListRow(row: DbListRow): ShoppingList {
  const color = VALID_COLORS.has(row.color as PlanColor)
    ? (row.color as PlanColor)
    : 'blue';
  const icon = VALID_ICONS.has(row.icon as PlanIcon)
    ? (row.icon as PlanIcon)
    : 'cart';

  return {
    id: row.id,
    title: row.title,
    color,
    icon,
    isPinned: Boolean(row.is_pinned),
    isArchived: Boolean(row.is_archived),
    createdAt: row.created_at,
  };
}

export function mapItemRow(row: DbItemRow): ShoppingItem {
  const priority = VALID_PRIORITIES.has(row.priority as Priority)
    ? (row.priority as Priority)
    : 'planned';
  const status =
    row.status && VALID_STATUSES.has(row.status as LargeStatus)
      ? (row.status as LargeStatus)
      : undefined;
  const parsedPrice =
    row.price !== null && row.price !== undefined && row.price !== ''
      ? Number(row.price)
      : undefined;

  return {
    id: row.id,
    listId: row.list_id,
    title: row.title,
    priority,
    status,
    price:
      parsedPrice !== undefined && Number.isFinite(parsedPrice) && parsedPrice > 0
        ? parsedPrice
        : undefined,
    links: parseLinks(row.links),
    note: row.note ?? undefined,
    isBought: Boolean(row.is_bought),
    createdAt: row.created_at,
  };
}

export async function fetchWorkspaceData(
  client: SupabaseClient,
  userId: string
): Promise<{
  lists: ShoppingList[];
  items: ShoppingItem[];
  rolesByListId: Record<string, ListRole>;
  memberCountsByListId: Record<string, number>;
  membersByListId: Record<string, ListMemberState[]>;
}> {
  const safeUserId = assertUuid(userId, 'userId');
  const [listsRes, itemsRes, initialMembersRes] = await Promise.all([
    client
      .from('lists')
      .select('*')
      .order('created_at', { ascending: false }),
    client
      .from('items')
      .select('*')
      .order('created_at', { ascending: false }),
    client.from('list_members').select('list_id, user_id, role, in_store_until'),
  ]);

  if (listsRes.error) throw listsRes.error;
  if (itemsRes.error) throw itemsRes.error;

  let membersData = initialMembersRes.data as
    | {
        list_id: string;
        user_id: string;
        role: string;
        in_store_until?: string | null;
      }[]
    | null;

  if (initialMembersRes.error) {
    // Graceful fallback if in_store_until column hasn't been added yet
    const fallbackRes = await client
      .from('list_members')
      .select('list_id, user_id, role');
    if (fallbackRes.error) throw fallbackRes.error;
    membersData = fallbackRes.data as {
      list_id: string;
      user_id: string;
      role: string;
    }[];
  }

  const rolesByListId: Record<string, ListRole> = {};
  const memberCountsByListId: Record<string, number> = {};
  const membersByListId: Record<string, ListMemberState[]> = {};

  for (const row of membersData ?? []) {
    memberCountsByListId[row.list_id] =
      (memberCountsByListId[row.list_id] ?? 0) + 1;

    const validRole: ListRole =
      row.role === 'owner' || row.role === 'editor' || row.role === 'viewer'
        ? row.role
        : 'viewer';

    if (!membersByListId[row.list_id]) {
      membersByListId[row.list_id] = [];
    }
    membersByListId[row.list_id].push({
      userId: row.user_id,
      role: validRole,
      inStoreUntil: row.in_store_until ?? null,
    });

    if (row.user_id === safeUserId) {
      rolesByListId[row.list_id] = validRole;
    }
  }

  return {
    lists: ((listsRes.data ?? []) as DbListRow[]).map(mapListRow),
    items: ((itemsRes.data ?? []) as DbItemRow[]).map(mapItemRow),
    rolesByListId,
    memberCountsByListId,
    membersByListId,
  };
}

export async function createListInDb(
  client: SupabaseClient,
  userId: string,
  data: {
    title: string;
    color: PlanColor;
    icon: PlanIcon;
    isPinned: boolean;
  }
): Promise<ShoppingList> {
  const safeUserId = assertUuid(userId, 'userId');
  const { data: row, error } = await client
    .from('lists')
    .insert({
      title: data.title,
      color: data.color,
      icon: data.icon,
      is_pinned: data.isPinned,
      is_archived: false,
      owner_id: safeUserId,
    })
    .select()
    .single();

  if (error) throw error;
  return mapListRow(row as DbListRow);
}

export async function updateListInDb(
  client: SupabaseClient,
  listId: string,
  patch: Partial<{
    title: string;
    color: PlanColor;
    icon: PlanIcon;
    isPinned: boolean;
    isArchived: boolean;
  }>
): Promise<ShoppingList> {
  const safeListId = assertUuid(listId, 'listId');
  const dbPatch: Record<string, unknown> = {};
  if (patch.title !== undefined) dbPatch.title = patch.title;
  if (patch.color !== undefined) dbPatch.color = patch.color;
  if (patch.icon !== undefined) dbPatch.icon = patch.icon;
  if (patch.isPinned !== undefined) dbPatch.is_pinned = patch.isPinned;
  if (patch.isArchived !== undefined) dbPatch.is_archived = patch.isArchived;

  const { data: row, error } = await client
    .from('lists')
    .update(dbPatch)
    .eq('id', safeListId)
    .select()
    .single();

  if (error) throw error;
  return mapListRow(row as DbListRow);
}

export async function deleteListInDb(
  client: SupabaseClient,
  listId: string
): Promise<void> {
  const safeListId = assertUuid(listId, 'listId');
  const { error } = await client.from('lists').delete().eq('id', safeListId);
  if (error) throw error;
}

export async function createItemInDb(
  client: SupabaseClient,
  listId: string,
  data: {
    title: string;
    priority: Priority;
    status?: LargeStatus;
    price?: number;
    links: ItemLink[];
    note?: string;
  }
): Promise<ShoppingItem> {
  const safeListId = assertUuid(listId, 'listId');
  const safeLinks = sanitizeLinks(data.links);
  const { data: row, error } = await client
    .from('items')
    .insert({
      list_id: safeListId,
      title: data.title,
      level: 'quick',
      priority: data.priority,
      status: data.status ?? null,
      price: data.price ?? null,
      links: safeLinks,
      note: data.note ?? null,
      is_bought: false,
    })
    .select()
    .single();

  if (error) throw error;
  return mapItemRow(row as DbItemRow);
}

export async function updateItemInDb(
  client: SupabaseClient,
  itemId: string,
  patch: Partial<{
    title: string;
    priority: Priority;
    status: LargeStatus | null;
    price: number | null;
    links: ItemLink[];
    note: string | null;
    isBought: boolean;
  }>
): Promise<ShoppingItem> {
  const safeItemId = assertUuid(itemId, 'itemId');
  const dbPatch: Record<string, unknown> = {};
  if (patch.title !== undefined) dbPatch.title = patch.title;
  if (patch.priority !== undefined) dbPatch.priority = patch.priority;
  if (patch.status !== undefined) dbPatch.status = patch.status;
  if (patch.price !== undefined) dbPatch.price = patch.price;
  if (patch.links !== undefined) dbPatch.links = sanitizeLinks(patch.links);
  if (patch.note !== undefined) dbPatch.note = patch.note;
  if (patch.isBought !== undefined) dbPatch.is_bought = patch.isBought;

  const { data: row, error } = await client
    .from('items')
    .update(dbPatch)
    .eq('id', safeItemId)
    .select()
    .single();

  if (error) throw error;
  return mapItemRow(row as DbItemRow);
}

export async function deleteItemInDb(
  client: SupabaseClient,
  itemId: string
): Promise<void> {
  const safeItemId = assertUuid(itemId, 'itemId');
  const { error } = await client.from('items').delete().eq('id', safeItemId);
  if (error) throw error;
}

export async function clearBoughtItemsInDb(
  client: SupabaseClient,
  listId: string
): Promise<void> {
  const safeListId = assertUuid(listId, 'listId');
  const { error } = await client
    .from('items')
    .delete()
    .eq('list_id', safeListId)
    .eq('is_bought', true);

  if (error) throw error;
}

interface DbShareLinkRow {
  id: string;
  list_id: string;
  token: string;
  role: string;
  is_active: boolean;
  created_at: string;
}

function mapShareLinkRow(row: DbShareLinkRow): ShareLink {
  return {
    id: row.id,
    listId: row.list_id,
    token: row.token,
    role: row.role === 'editor' ? 'editor' : 'viewer',
    isActive: Boolean(row.is_active),
    createdAt: row.created_at,
  };
}

function generateInviteToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '');
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

export async function fetchShareDetails(
  client: SupabaseClient,
  listId: string,
  isOwner: boolean
): Promise<{
  members: ListMemberInfo[];
  activeLink: ShareLink | null;
}> {
  const safeListId = assertUuid(listId, 'listId');
  const membersPromise = client.rpc('get_list_members_with_email', {
    target_list_id: safeListId,
  });

  const linkPromise = isOwner
    ? client
        .from('share_links')
        .select('*')
        .eq('list_id', safeListId)
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
    : Promise.resolve({ data: null, error: null });

  const [membersRes, linkRes] = await Promise.all([membersPromise, linkPromise]);

  if (membersRes.error) throw membersRes.error;
  if (linkRes.error) throw linkRes.error;

  const members: ListMemberInfo[] = ((membersRes.data ?? []) as {
    user_id: string;
    email: string | null;
    username: string | null;
    role: string;
    created_at: string;
  }[]).map((row) => ({
    userId: row.user_id,
    email: row.email ?? '',
    username: row.username ?? undefined,
    role:
      row.role === 'owner' || row.role === 'editor' || row.role === 'viewer'
        ? row.role
        : 'viewer',
    createdAt: row.created_at,
  }));

  const activeLink = linkRes.data
    ? mapShareLinkRow(linkRes.data as DbShareLinkRow)
    : null;

  return { members, activeLink };
}

export async function setShareAccessModeInDb(
  client: SupabaseClient,
  listId: string,
  mode: 'closed' | ShareRole
): Promise<ShareLink | null> {
  const safeListId = assertUuid(listId, 'listId');
  if (mode === 'closed') {
    const { error } = await client
      .from('share_links')
      .update({ is_active: false })
      .eq('list_id', safeListId)
      .eq('is_active', true);

    if (error) throw error;
    return null;
  }

  const { data: existing, error: findErr } = await client
    .from('share_links')
    .select('*')
    .eq('list_id', safeListId)
    .eq('is_active', true)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (findErr) throw findErr;

  if (existing) {
    const { data: updated, error: updErr } = await client
      .from('share_links')
      .update({ role: mode })
      .eq('id', (existing as DbShareLinkRow).id)
      .select()
      .single();

    if (updErr) throw updErr;
    return mapShareLinkRow(updated as DbShareLinkRow);
  }

  const { data: created, error: insErr } = await client
    .from('share_links')
    .insert({
      list_id: safeListId,
      token: generateInviteToken(),
      role: mode,
      is_active: true,
    })
    .select()
    .single();

  if (insErr) throw insErr;
  return mapShareLinkRow(created as DbShareLinkRow);
}

export async function regenerateShareLinkInDb(
  client: SupabaseClient,
  listId: string,
  role: ShareRole
): Promise<ShareLink> {
  const safeListId = assertUuid(listId, 'listId');
  const { error: deactErr } = await client
    .from('share_links')
    .update({ is_active: false })
    .eq('list_id', safeListId)
    .eq('is_active', true);

  if (deactErr) throw deactErr;

  const { data: created, error: insErr } = await client
    .from('share_links')
    .insert({
      list_id: safeListId,
      token: generateInviteToken(),
      role,
      is_active: true,
    })
    .select()
    .single();

  if (insErr) throw insErr;
  return mapShareLinkRow(created as DbShareLinkRow);
}

export async function updateMemberRoleInDb(
  client: SupabaseClient,
  listId: string,
  userId: string,
  role: ShareRole
): Promise<void> {
  const safeListId = assertUuid(listId, 'listId');
  const safeUserId = assertUuid(userId, 'userId');
  const { error } = await client
    .from('list_members')
    .update({ role })
    .eq('list_id', safeListId)
    .eq('user_id', safeUserId);

  if (error) throw error;
}

export async function removeMemberInDb(
  client: SupabaseClient,
  listId: string,
  userId: string
): Promise<void> {
  const safeListId = assertUuid(listId, 'listId');
  const safeUserId = assertUuid(userId, 'userId');
  const { error } = await client
    .from('list_members')
    .delete()
    .eq('list_id', safeListId)
    .eq('user_id', safeUserId);

  if (error) throw error;
}

export async function leaveListInDb(
  client: SupabaseClient,
  listId: string,
  userId: string
): Promise<void> {
  const safeListId = assertUuid(listId, 'listId');
  const safeUserId = assertUuid(userId, 'userId');
  const { data, error } = await client
    .from('list_members')
    .delete()
    .eq('list_id', safeListId)
    .eq('user_id', safeUserId)
    .neq('role', 'owner')
    .select('list_id');

  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error(
      'Не удалось выйти из списка. Проверьте права или RLS-политику list_members_delete_self в Supabase.'
    );
  }
}

export async function fetchInvitePreviewInDb(
  client: SupabaseClient,
  inviteToken: string
): Promise<InvitePreview> {
  const safeToken = sanitizeInviteToken(inviteToken);
  const { data, error } = await client.rpc('get_invite_preview', {
    invite_token: safeToken,
  });

  if (error) {
    const code =
      typeof (error as { code?: unknown }).code === 'string'
        ? (error as { code: string }).code
        : '';
    if (code === 'PGRST202' || code === '42883') {
      // Fallback if get_invite_preview RPC hasn't been deployed yet
      return {
        token: safeToken,
        listId: null,
        listTitle: 'Общий список покупок',
        role: 'editor',
        inviterName: undefined,
        alreadyMember: false,
      };
    }
    throw error;
  }

  const row = Array.isArray(data)
    ? (data[0] as
        | {
            list_id?: string;
            list_title?: string;
            role?: string;
            inviter_name?: string | null;
            already_member?: boolean;
          }
        | undefined)
    : undefined;

  if (!row || !row.list_id) {
    throw new Error('Invite link is invalid or inactive');
  }

  return {
    token: safeToken,
    listId: row.list_id,
    listTitle: row.list_title?.trim() || 'Общий список покупок',
    role: row.role === 'viewer' ? 'viewer' : 'editor',
    inviterName: row.inviter_name?.trim() || undefined,
    alreadyMember: Boolean(row.already_member),
  };
}

export async function acceptInviteInDb(
  client: SupabaseClient,
  inviteToken: string
): Promise<string> {
  const safeToken = sanitizeInviteToken(inviteToken);
  const { data, error } = await client.rpc('accept_invite', {
    invite_token: safeToken,
  });

  if (error) throw error;
  if (typeof data !== 'string' || !data) {
    throw new Error('Invite link is invalid or inactive');
  }
  return data;
}

export async function setInStoreModeInDb(
  client: SupabaseClient,
  listId: string,
  userId: string,
  active: boolean
): Promise<string | null> {
  const safeListId = assertUuid(listId, 'listId');
  const safeUserId = assertUuid(userId, 'userId');
  const { data, error } = await client.rpc('set_in_store_mode', {
    target_list_id: safeListId,
    is_active: active,
  });

  if (!error) {
    return typeof data === 'string' ? data : null;
  }

  // Fallback for direct update if RPC isn't installed yet (works for list owner)
  const until = active ? new Date(Date.now() + 60 * 60 * 1000).toISOString() : null;
  const { error: updErr } = await client
    .from('list_members')
    .update({ in_store_until: until })
    .eq('list_id', safeListId)
    .eq('user_id', safeUserId);

  if (updErr) throw updErr;
  return until;
}

export async function fetchListDetailsInDb(
  client: SupabaseClient,
  listId: string
): Promise<{
  items: ShoppingItem[];
  members: ListMemberState[];
}> {
  const safeListId = assertUuid(listId, 'listId');
  const [itemsRes, initialMembersRes] = await Promise.all([
    client
      .from('items')
      .select('*')
      .eq('list_id', safeListId)
      .order('created_at', { ascending: false }),
    client
      .from('list_members')
      .select('list_id, user_id, role, in_store_until')
      .eq('list_id', safeListId),
  ]);

  if (itemsRes.error) throw itemsRes.error;

  let membersData = initialMembersRes.data as
    | {
        list_id: string;
        user_id: string;
        role: string;
        in_store_until?: string | null;
      }[]
    | null;

  if (initialMembersRes.error) {
    const fallbackRes = await client
      .from('list_members')
      .select('list_id, user_id, role')
      .eq('list_id', safeListId);
    if (fallbackRes.error) throw fallbackRes.error;
    membersData = fallbackRes.data as {
      list_id: string;
      user_id: string;
      role: string;
    }[];
  }

  const members: ListMemberState[] = (membersData ?? []).map((row) => ({
    userId: row.user_id,
    role:
      row.role === 'owner' || row.role === 'editor' || row.role === 'viewer'
        ? row.role
        : 'viewer',
    inStoreUntil: row.in_store_until ?? null,
  }));

  return {
    items: ((itemsRes.data ?? []) as DbItemRow[]).map(mapItemRow),
    members,
  };
}

export async function sendPushNotification(params: {
  userIds: string[];
  title: string;
  body: string;
  url?: string;
  tag?: string;
  accessToken?: string;
  client?: SupabaseClient;
}): Promise<{ ok: boolean; error?: string }> {
  const safeUserIds = Array.from(
    new Set(params.userIds.map((id) => id.trim()).filter((id) => isUuid(id)))
  );
  if (safeUserIds.length === 0) return { ok: true };

  let token = params.accessToken?.trim() ?? '';
  if (params.client) {
    try {
      const { data } = await params.client.auth.getSession();
      if (data.session?.access_token) {
        token = data.session.access_token;
      }
    } catch {
      // Keep provided accessToken fallback
    }
  }

  const payloadBody = JSON.stringify({
    userIds: safeUserIds,
    title: params.title,
    body: params.body,
    url: params.url,
    tag: params.tag,
  });

  const postWithToken = async (bearerToken: string) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (bearerToken) {
      headers.Authorization = `Bearer ${bearerToken}`;
    }
    return fetch('/api/push/send', {
      method: 'POST',
      headers,
      body: payloadBody,
    });
  };

  try {
    let res = await postWithToken(token);

    if (res.status === 401 && params.client) {
      const { data: refreshed } = await params.client.auth.refreshSession();
      if (refreshed.session?.access_token) {
        res = await postWithToken(refreshed.session.access_token);
      }
    }

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.warn('[PayPlan Push] /api/push/send non-OK:', res.status, text);
      return { ok: false, error: text || `HTTP ${res.status}` };
    }

    return { ok: true };
  } catch (err) {
    console.warn('[PayPlan Push] /api/push/send request skipped:', err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function enqueueItemNotificationInDb(
  client: SupabaseClient,
  listId: string,
  userId: string,
  itemTitle: string
): Promise<void> {
  const safeListId = assertUuid(listId, 'listId');
  const safeUserId = assertUuid(userId, 'userId');
  const safeTitle = itemTitle.trim().slice(0, 500);
  if (!safeTitle) return;

  const { error: rpcErr } = await client.rpc('enqueue_item_notification', {
    target_list_id: safeListId,
    p_item_title: safeTitle,
  });
  if (!rpcErr) return;

  // Fallback if the enqueue_item_notification RPC is not yet deployed in DB
  const sendAfter = new Date(Date.now() + 3 * 60 * 1000).toISOString();

  const { error: updErr } = await client
    .from('notification_queue')
    .update({ send_after: sendAfter })
    .eq('list_id', safeListId);

  if (updErr) {
    console.warn('[PayPlan Queue] update send_after failed:', updErr);
  }

  const { error: insErr } = await client.from('notification_queue').insert({
    list_id: safeListId,
    author_id: safeUserId,
    item_title: safeTitle,
    send_after: sendAfter,
  });

  if (insErr) throw insErr;
}

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export async function fetchNotificationSettings(
  client: SupabaseClient,
  userId: string
): Promise<NotificationSettings> {
  const safeUserId = assertUuid(userId, 'userId');
  const { data, error } = await client
    .from('notification_settings')
    .select('digest_enabled, digest_days, digest_time, timezone, list_ids')
    .eq('user_id', safeUserId)
    .maybeSingle();

  if (error) throw error;

  const browserTz = getBrowserTimezone();
  if (!data) {
    return {
      digestEnabled: false,
      digestDays: [1, 2, 3, 4, 5, 6, 0],
      digestTime: '18:00',
      timezone: browserTz,
      listIds: [],
    };
  }

  const row = data as {
    digest_enabled?: boolean;
    digest_days?: number[] | null;
    digest_time?: string | null;
    timezone?: string | null;
    list_ids?: string[] | null;
  };

  return {
    digestEnabled: Boolean(row.digest_enabled),
    digestDays:
      Array.isArray(row.digest_days) && row.digest_days.length > 0
        ? row.digest_days.filter(
            (d) => Number.isInteger(d) && d >= 0 && d <= 6
          )
        : [1, 2, 3, 4, 5, 6, 0],
    digestTime: normalizeDigestTime(row.digest_time),
    timezone: browserTz,
    listIds: Array.isArray(row.list_ids)
      ? row.list_ids.filter((id) => isUuid(id))
      : [],
  };
}

export async function saveNotificationSettings(
  client: SupabaseClient,
  userId: string,
  settings: NotificationSettings
): Promise<void> {
  const safeUserId = assertUuid(userId, 'userId');
  const browserTz = getBrowserTimezone();
  const safeDays = Array.from(
    new Set(
      (settings.digestDays ?? []).filter(
        (d) => Number.isInteger(d) && d >= 0 && d <= 6
      )
    )
  );
  const safeTime = normalizeDigestTime(settings.digestTime);
  const safeListIds = Array.from(
    new Set((settings.listIds ?? []).filter((id) => isUuid(id)))
  );

  const { error } = await client.from('notification_settings').upsert(
    {
      user_id: safeUserId,
      digest_enabled: Boolean(settings.digestEnabled),
      digest_days: safeDays,
      digest_time: safeTime,
      timezone: browserTz,
      list_ids: safeListIds,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );

  if (error) throw error;
}
