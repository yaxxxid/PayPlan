import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  ItemLink,
  LargeStatus,
  ListMemberInfo,
  ListRole,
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

function parseLinks(raw: unknown): ItemLink[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (entry): entry is Record<string, unknown> =>
        typeof entry === 'object' && entry !== null && typeof (entry as Record<string, unknown>).url === 'string'
    )
    .map((entry, idx) => ({
      id: typeof entry.id === 'string' && entry.id ? entry.id : `link-${idx}`,
      label: typeof entry.label === 'string' ? entry.label : '',
      url: String(entry.url),
    }));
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
}> {
  const [listsRes, itemsRes, membersRes] = await Promise.all([
    client
      .from('lists')
      .select('*')
      .order('created_at', { ascending: false }),
    client
      .from('items')
      .select('*')
      .order('created_at', { ascending: false }),
    client.from('list_members').select('list_id, user_id, role'),
  ]);

  if (listsRes.error) throw listsRes.error;
  if (itemsRes.error) throw itemsRes.error;
  if (membersRes.error) throw membersRes.error;

  const rolesByListId: Record<string, ListRole> = {};
  const memberCountsByListId: Record<string, number> = {};

  for (const row of (membersRes.data ?? []) as {
    list_id: string;
    user_id: string;
    role: string;
  }[]) {
    memberCountsByListId[row.list_id] =
      (memberCountsByListId[row.list_id] ?? 0) + 1;
    if (row.user_id === userId) {
      if (row.role === 'owner' || row.role === 'editor' || row.role === 'viewer') {
        rolesByListId[row.list_id] = row.role;
      }
    }
  }

  return {
    lists: ((listsRes.data ?? []) as DbListRow[]).map(mapListRow),
    items: ((itemsRes.data ?? []) as DbItemRow[]).map(mapItemRow),
    rolesByListId,
    memberCountsByListId,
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
  const { data: row, error } = await client
    .from('lists')
    .insert({
      title: data.title,
      color: data.color,
      icon: data.icon,
      is_pinned: data.isPinned,
      is_archived: false,
      owner_id: userId,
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
  const dbPatch: Record<string, unknown> = {};
  if (patch.title !== undefined) dbPatch.title = patch.title;
  if (patch.color !== undefined) dbPatch.color = patch.color;
  if (patch.icon !== undefined) dbPatch.icon = patch.icon;
  if (patch.isPinned !== undefined) dbPatch.is_pinned = patch.isPinned;
  if (patch.isArchived !== undefined) dbPatch.is_archived = patch.isArchived;

  const { data: row, error } = await client
    .from('lists')
    .update(dbPatch)
    .eq('id', listId)
    .select()
    .single();

  if (error) throw error;
  return mapListRow(row as DbListRow);
}

export async function deleteListInDb(
  client: SupabaseClient,
  listId: string
): Promise<void> {
  const { error } = await client.from('lists').delete().eq('id', listId);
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
  const { data: row, error } = await client
    .from('items')
    .insert({
      list_id: listId,
      title: data.title,
      level: 'quick',
      priority: data.priority,
      status: data.status ?? null,
      price: data.price ?? null,
      links: data.links,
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
  const dbPatch: Record<string, unknown> = {};
  if (patch.title !== undefined) dbPatch.title = patch.title;
  if (patch.priority !== undefined) dbPatch.priority = patch.priority;
  if (patch.status !== undefined) dbPatch.status = patch.status;
  if (patch.price !== undefined) dbPatch.price = patch.price;
  if (patch.links !== undefined) dbPatch.links = patch.links;
  if (patch.note !== undefined) dbPatch.note = patch.note;
  if (patch.isBought !== undefined) dbPatch.is_bought = patch.isBought;

  const { data: row, error } = await client
    .from('items')
    .update(dbPatch)
    .eq('id', itemId)
    .select()
    .single();

  if (error) throw error;
  return mapItemRow(row as DbItemRow);
}

export async function deleteItemInDb(
  client: SupabaseClient,
  itemId: string
): Promise<void> {
  const { error } = await client.from('items').delete().eq('id', itemId);
  if (error) throw error;
}

export async function clearBoughtItemsInDb(
  client: SupabaseClient,
  listId: string
): Promise<void> {
  const { error } = await client
    .from('items')
    .delete()
    .eq('list_id', listId)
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
  const membersPromise = client.rpc('get_list_members_with_email', {
    target_list_id: listId,
  });

  const linkPromise = isOwner
    ? client
        .from('share_links')
        .select('*')
        .eq('list_id', listId)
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
  if (mode === 'closed') {
    const { error } = await client
      .from('share_links')
      .update({ is_active: false })
      .eq('list_id', listId)
      .eq('is_active', true);

    if (error) throw error;
    return null;
  }

  const { data: existing, error: findErr } = await client
    .from('share_links')
    .select('*')
    .eq('list_id', listId)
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
      list_id: listId,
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
  const { error: deactErr } = await client
    .from('share_links')
    .update({ is_active: false })
    .eq('list_id', listId)
    .eq('is_active', true);

  if (deactErr) throw deactErr;

  const { data: created, error: insErr } = await client
    .from('share_links')
    .insert({
      list_id: listId,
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
  const { error } = await client
    .from('list_members')
    .update({ role })
    .eq('list_id', listId)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function removeMemberInDb(
  client: SupabaseClient,
  listId: string,
  userId: string
): Promise<void> {
  const { error } = await client
    .from('list_members')
    .delete()
    .eq('list_id', listId)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function acceptInviteInDb(
  client: SupabaseClient,
  inviteToken: string
): Promise<string> {
  const { data, error } = await client.rpc('accept_invite', {
    invite_token: inviteToken,
  });

  if (error) throw error;
  if (typeof data !== 'string' || !data) {
    throw new Error('Invite link is invalid or inactive');
  }
  return data;
}
