import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  ItemLink,
  LargeStatus,
  PlanColor,
  PlanIcon,
  Priority,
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

export async function fetchWorkspaceData(client: SupabaseClient): Promise<{
  lists: ShoppingList[];
  items: ShoppingItem[];
}> {
  const [listsRes, itemsRes] = await Promise.all([
    client
      .from('lists')
      .select('*')
      .order('created_at', { ascending: false }),
    client
      .from('items')
      .select('*')
      .order('created_at', { ascending: false }),
  ]);

  if (listsRes.error) throw listsRes.error;
  if (itemsRes.error) throw itemsRes.error;

  return {
    lists: ((listsRes.data ?? []) as DbListRow[]).map(mapListRow),
    items: ((itemsRes.data ?? []) as DbItemRow[]).map(mapItemRow),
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
