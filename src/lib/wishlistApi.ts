import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  GuestWishlist,
  GuestWishlistItem,
  SavedWishlist,
  Wishlist,
  WishlistItem,
  WishlistPriority,
  WishlistVisibilityMode,
} from '../types';
import { assertUuid } from './payplanApi';
import {
  normalizeWishlistPrice,
  normalizeWishlistUrlCandidate,
  parseWishlistUrls,
  serializeWishlistUrls,
} from '../utils/wishlist';

export interface DbWishlistRow {
  id: string;
  user_id: string;
  title: string;
  description: string | null;
  share_token: string;
  visibility_mode: string;
  created_at: string;
}

export interface DbWishlistItemRow {
  id: string;
  wishlist_id: string;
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
}

const VALID_VISIBILITY_MODES = new Set<WishlistVisibilityMode>([
  'surprise',
  'status_only',
  'full',
]);

const VALID_WISHLIST_PRIORITIES = new Set<WishlistPriority>([
  'really_want',
  'want',
  'nice_to_have',
]);

const GUEST_TOKEN_KEY = 'nezabud_wishlist_guest_token';
const GUEST_NAME_KEY = 'nezabud_wishlist_guest_name';
const SAFE_TOKEN_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;

export function mapWishlistRow(row: DbWishlistRow): Wishlist {
  const visibilityMode = VALID_VISIBILITY_MODES.has(
    row.visibility_mode as WishlistVisibilityMode
  )
    ? (row.visibility_mode as WishlistVisibilityMode)
    : 'surprise';

  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    description: row.description?.trim() || undefined,
    shareToken: row.share_token,
    visibilityMode,
    createdAt: row.created_at,
  };
}

export function mapWishlistItemRow(row: DbWishlistItemRow): WishlistItem {
  const priority = VALID_WISHLIST_PRIORITIES.has(
    row.priority as WishlistPriority
  )
    ? (row.priority as WishlistPriority)
    : 'want';
  const isBooked = Boolean(row.booked_by_token);
  const urls = parseWishlistUrls(row.url);

  return {
    id: row.id,
    wishlistId: row.wishlist_id,
    title: row.title,
    url: urls[0],
    urls,
    price: row.price?.trim() || undefined,
    comment: row.comment?.trim() || undefined,
    priority,
    isReceived: Boolean(row.is_received),
    isBooked,
    bookedByName: isBooked
      ? row.booked_by_name?.trim() || 'Гость'
      : undefined,
    bookedAt: isBooked ? (row.booked_at ?? undefined) : undefined,
    createdAt: row.created_at,
  };
}

function validateAndSerializeItemUrls(rawUrls: readonly string[]): string | null {
  for (const candidate of rawUrls) {
    if (candidate.trim() && !normalizeWishlistUrlCandidate(candidate)) {
      throw new Error('Укажите корректную ссылку (http:// или https://)');
    }
  }
  return serializeWishlistUrls(rawUrls);
}

export async function fetchWishlistsData(
  client: SupabaseClient,
  userId: string
): Promise<{ wishlists: Wishlist[]; wishlistItems: WishlistItem[] }> {
  const safeUserId = assertUuid(userId, 'userId');

  const { data: wlRows, error: wlErr } = await client
    .from('wishlists')
    .select('*')
    .eq('user_id', safeUserId)
    .order('created_at', { ascending: false });

  if (wlErr) throw wlErr;

  const wishlists = ((wlRows ?? []) as DbWishlistRow[]).map(mapWishlistRow);
  if (wishlists.length === 0) {
    return { wishlists: [], wishlistItems: [] };
  }

  const wishlistIds = wishlists.map((w) => w.id);
  const { data: itemRows, error: itemErr } = await client
    .from('wishlist_items')
    .select('*')
    .in('wishlist_id', wishlistIds)
    .order('created_at', { ascending: false });

  if (itemErr) throw itemErr;

  const wishlistItems = ((itemRows ?? []) as DbWishlistItemRow[]).map(
    mapWishlistItemRow
  );

  return { wishlists, wishlistItems };
}

export async function createWishlistInDb(
  client: SupabaseClient,
  userId: string,
  data: {
    title: string;
    description?: string;
    visibilityMode?: WishlistVisibilityMode;
  }
): Promise<Wishlist> {
  const safeUserId = assertUuid(userId, 'userId');
  const title = data.title.trim().slice(0, 120);
  if (!title) throw new Error('Введите название вишлиста');

  const description = data.description?.trim().slice(0, 500) || null;
  const visibilityMode =
    data.visibilityMode && VALID_VISIBILITY_MODES.has(data.visibilityMode)
      ? data.visibilityMode
      : 'surprise';

  const { data: row, error } = await client
    .from('wishlists')
    .insert({
      user_id: safeUserId,
      title,
      description,
      visibility_mode: visibilityMode,
    })
    .select()
    .single();

  if (error) throw error;
  return mapWishlistRow(row as DbWishlistRow);
}

export async function updateWishlistInDb(
  client: SupabaseClient,
  wishlistId: string,
  userId: string,
  patch: Partial<{
    title: string;
    description: string | null;
    visibilityMode: WishlistVisibilityMode;
  }>
): Promise<Wishlist> {
  const safeWishlistId = assertUuid(wishlistId, 'wishlistId');
  const safeUserId = assertUuid(userId, 'userId');

  const dbPatch: Record<string, unknown> = {};
  if (patch.title !== undefined) {
    const clean = patch.title.trim().slice(0, 120);
    if (!clean) throw new Error('Введите название вишлиста');
    dbPatch.title = clean;
  }
  if (patch.description !== undefined) {
    dbPatch.description = patch.description?.trim().slice(0, 500) || null;
  }
  if (
    patch.visibilityMode !== undefined &&
    VALID_VISIBILITY_MODES.has(patch.visibilityMode)
  ) {
    dbPatch.visibility_mode = patch.visibilityMode;
  }

  const { data: row, error } = await client
    .from('wishlists')
    .update(dbPatch)
    .eq('id', safeWishlistId)
    .eq('user_id', safeUserId)
    .select()
    .single();

  if (error) throw error;
  return mapWishlistRow(row as DbWishlistRow);
}

export async function deleteWishlistInDb(
  client: SupabaseClient,
  wishlistId: string,
  userId: string
): Promise<void> {
  const safeWishlistId = assertUuid(wishlistId, 'wishlistId');
  const safeUserId = assertUuid(userId, 'userId');

  const { error } = await client
    .from('wishlists')
    .delete()
    .eq('id', safeWishlistId)
    .eq('user_id', safeUserId);

  if (error) throw error;
}

export async function createWishlistItemInDb(
  client: SupabaseClient,
  wishlistId: string,
  data: {
    title: string;
    priority: WishlistPriority;
    url?: string;
    urls?: string[];
    price?: string;
    comment?: string;
  }
): Promise<WishlistItem> {
  const safeWishlistId = assertUuid(wishlistId, 'wishlistId');
  const title = data.title.trim().slice(0, 200);
  if (!title) throw new Error('Введите название желания');

  const priority = VALID_WISHLIST_PRIORITIES.has(data.priority)
    ? data.priority
    : 'want';
  const rawUrls =
    Array.isArray(data.urls)
      ? data.urls
      : data.url !== undefined
      ? [data.url]
      : [];
  const serializedUrl = validateAndSerializeItemUrls(rawUrls);
  const cleanPrice = normalizeWishlistPrice(data.price);

  const { data: row, error } = await client
    .from('wishlist_items')
    .insert({
      wishlist_id: safeWishlistId,
      title,
      priority,
      url: serializedUrl,
      price: cleanPrice,
      comment: data.comment?.trim().slice(0, 500) || null,
      is_received: false,
    })
    .select()
    .single();

  if (error) throw error;
  return mapWishlistItemRow(row as DbWishlistItemRow);
}

export async function updateWishlistItemInDb(
  client: SupabaseClient,
  itemId: string,
  patch: Partial<{
    title: string;
    priority: WishlistPriority;
    url: string | null;
    urls: string[] | null;
    price: string | null;
    comment: string | null;
    isReceived: boolean;
  }>
): Promise<WishlistItem> {
  const safeItemId = assertUuid(itemId, 'itemId');
  const dbPatch: Record<string, unknown> = {};

  if (patch.title !== undefined) {
    const clean = patch.title.trim().slice(0, 200);
    if (!clean) throw new Error('Введите название желания');
    dbPatch.title = clean;
  }
  if (
    patch.priority !== undefined &&
    VALID_WISHLIST_PRIORITIES.has(patch.priority)
  ) {
    dbPatch.priority = patch.priority;
  }
  if (patch.urls !== undefined || patch.url !== undefined) {
    const rawUrls =
      patch.urls !== undefined
        ? (patch.urls ?? [])
        : [patch.url ?? ''];
    dbPatch.url = validateAndSerializeItemUrls(rawUrls);
  }
  if (patch.price !== undefined) {
    dbPatch.price = normalizeWishlistPrice(patch.price);
  }
  if (patch.comment !== undefined) {
    dbPatch.comment = patch.comment?.trim().slice(0, 500) || null;
  }
  if (patch.isReceived !== undefined) {
    dbPatch.is_received = Boolean(patch.isReceived);
  }

  const { data: row, error } = await client
    .from('wishlist_items')
    .update(dbPatch)
    .eq('id', safeItemId)
    .select()
    .single();

  if (error) throw error;
  return mapWishlistItemRow(row as DbWishlistItemRow);
}

export async function deleteWishlistItemInDb(
  client: SupabaseClient,
  itemId: string
): Promise<void> {
  const safeItemId = assertUuid(itemId, 'itemId');
  const { error } = await client
    .from('wishlist_items')
    .delete()
    .eq('id', safeItemId);

  if (error) throw error;
}

// --- Saved Wishlists (authenticated friends' wishlists) ---

interface DbSavedWishlistRow {
  id: string;
  wishlist_id: string;
  created_at: string;
}

export async function fetchSavedWishlistOwners(
  wishlistIds: readonly string[],
  accessToken?: string | null
): Promise<Record<string, string>> {
  if (!accessToken || wishlistIds.length === 0) return {};
  try {
    const res = await fetch('/api/wishlists/owners', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ wishlistIds }),
    });
    if (!res.ok) return {};
    const data = (await res.json().catch(() => null)) as {
      owners?: Record<string, string>;
    } | null;
    return data?.owners && typeof data.owners === 'object' ? data.owners : {};
  } catch {
    return {};
  }
}

export async function fetchSavedWishlistsData(
  client: SupabaseClient,
  userId: string,
  accessToken?: string | null
): Promise<SavedWishlist[]> {
  const safeUserId = assertUuid(userId, 'userId');

  const { data: savedRows, error: savedErr } = await client
    .from('saved_wishlists')
    .select('id, wishlist_id, created_at')
    .eq('user_id', safeUserId)
    .order('created_at', { ascending: false });

  if (savedErr) throw savedErr;

  const typedSavedRows = (savedRows ?? []) as DbSavedWishlistRow[];
  if (typedSavedRows.length === 0) return [];

  const wishlistIds = Array.from(
    new Set(typedSavedRows.map((row) => row.wishlist_id))
  );

  const [wlResult, ownersMap] = await Promise.all([
    client
      .from('wishlists')
      .select('id, user_id, title, description, share_token, created_at')
      .in('id', wishlistIds),
    fetchSavedWishlistOwners(wishlistIds, accessToken),
  ]);

  if (wlResult.error) throw wlResult.error;

  const wlById = new Map<string, DbWishlistRow>();
  for (const row of (wlResult.data ?? []) as DbWishlistRow[]) {
    wlById.set(row.id, row);
  }

  const result: SavedWishlist[] = [];
  for (const savedRow of typedSavedRows) {
    const wl = wlById.get(savedRow.wishlist_id);
    if (!wl) continue;
    result.push({
      id: savedRow.id,
      wishlistId: wl.id,
      userId: wl.user_id,
      title: wl.title,
      description: wl.description?.trim() || undefined,
      shareToken: wl.share_token,
      ownerName: ownersMap[wl.id]?.trim() || undefined,
      savedAt: savedRow.created_at,
      createdAt: wl.created_at,
    });
  }

  return result;
}

export async function saveWishlistInDb(
  client: SupabaseClient,
  userId: string,
  wishlistId: string
): Promise<{ id: string; wishlistId: string; createdAt: string }> {
  const safeUserId = assertUuid(userId, 'userId');
  const safeWishlistId = assertUuid(wishlistId, 'wishlistId');

  const { data: existing, error: checkErr } = await client
    .from('saved_wishlists')
    .select('id, wishlist_id, created_at')
    .eq('user_id', safeUserId)
    .eq('wishlist_id', safeWishlistId)
    .maybeSingle();

  if (checkErr) throw checkErr;
  if (existing) {
    const row = existing as DbSavedWishlistRow;
    return {
      id: row.id,
      wishlistId: row.wishlist_id,
      createdAt: row.created_at,
    };
  }

  const { data: inserted, error: insErr } = await client
    .from('saved_wishlists')
    .insert({
      user_id: safeUserId,
      wishlist_id: safeWishlistId,
    })
    .select('id, wishlist_id, created_at')
    .single();

  if (insErr) {
    if ((insErr as { code?: string }).code === '23505') {
      const { data: retryRow, error: retryErr } = await client
        .from('saved_wishlists')
        .select('id, wishlist_id, created_at')
        .eq('user_id', safeUserId)
        .eq('wishlist_id', safeWishlistId)
        .maybeSingle();
      if (retryErr) throw retryErr;
      if (retryRow) {
        const row = retryRow as DbSavedWishlistRow;
        return {
          id: row.id,
          wishlistId: row.wishlist_id,
          createdAt: row.created_at,
        };
      }
    }
    throw insErr;
  }

  const row = inserted as DbSavedWishlistRow;
  return {
    id: row.id,
    wishlistId: row.wishlist_id,
    createdAt: row.created_at,
  };
}

export async function removeSavedWishlistInDb(
  client: SupabaseClient,
  userId: string,
  wishlistId: string
): Promise<void> {
  const safeUserId = assertUuid(userId, 'userId');
  const safeWishlistId = assertUuid(wishlistId, 'wishlistId');

  const { error } = await client
    .from('saved_wishlists')
    .delete()
    .eq('user_id', safeUserId)
    .eq('wishlist_id', safeWishlistId);

  if (error) throw error;
}

// --- Guest helpers & Worker API calls (no auth session required) ---

export class GuestWishlistApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function getSavedGuestToken(): string | null {
  try {
    const raw = localStorage.getItem(GUEST_TOKEN_KEY)?.trim() ?? '';
    return SAFE_TOKEN_REGEX.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function getOrCreateGuestToken(): string {
  const existing = getSavedGuestToken();
  if (existing) return existing;

  const generated =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;

  try {
    localStorage.setItem(GUEST_TOKEN_KEY, generated);
  } catch {
    // Ignore storage quota errors
  }
  return generated;
}

export function getSavedGuestName(): string {
  try {
    return localStorage.getItem(GUEST_NAME_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

export function saveGuestName(name: string): string {
  const clean = name.trim().slice(0, 80);
  try {
    if (clean) {
      localStorage.setItem(GUEST_NAME_KEY, clean);
    }
  } catch {
    // Ignore storage errors
  }
  return clean;
}

export async function fetchGuestWishlist(
  shareToken: string,
  guestToken?: string | null,
  accessToken?: string | null
): Promise<{ wishlist: GuestWishlist; items: GuestWishlistItem[] }> {
  const headers: Record<string, string> = {};
  if (guestToken && SAFE_TOKEN_REGEX.test(guestToken)) {
    headers['X-Guest-Token'] = guestToken;
  }
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch(
    `/api/wishlist/${encodeURIComponent(shareToken)}?t=${Date.now()}`,
    {
      method: 'GET',
      cache: 'no-store',
      headers,
    }
  );

  const data = (await res.json().catch(() => null)) as {
    wishlist?: GuestWishlist;
    items?: GuestWishlistItem[];
    error?: string;
  } | null;

  if (!res.ok || !data?.wishlist) {
    throw new GuestWishlistApiError(
      data?.error || 'Не удалось загрузить вишлист',
      res.status
    );
  }

  const items = Array.isArray(data.items)
    ? data.items.map((item) => {
        const urls =
          Array.isArray(item.urls) && item.urls.length > 0
            ? item.urls
            : parseWishlistUrls(item.url);
        return {
          ...item,
          url: urls[0],
          urls,
        };
      })
    : [];

  return {
    wishlist: data.wishlist,
    items,
  };
}

export async function bookGuestWishlistItem(
  shareToken: string,
  params: { itemId: string; guestName: string; guestToken?: string },
  accessToken?: string | null
): Promise<{
  id: string;
  isBooked: boolean;
  bookedByName?: string;
  isBookedByMe: boolean;
  bookedAt?: string;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch(
    `/api/wishlist/${encodeURIComponent(shareToken)}/book`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    }
  );

  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    item?: {
      id: string;
      isBooked: boolean;
      bookedByName?: string;
      isBookedByMe: boolean;
      bookedAt?: string;
    };
    error?: string;
  } | null;

  if (!res.ok || !data?.item) {
    throw new GuestWishlistApiError(
      data?.error || 'Не удалось забронировать подарок',
      res.status
    );
  }

  return data.item;
}

export async function unbookGuestWishlistItem(
  shareToken: string,
  params: { itemId: string; guestToken?: string },
  accessToken?: string | null
): Promise<{
  id: string;
  isBooked: boolean;
  bookedByName?: string | null;
  isBookedByMe: boolean;
  bookedAt?: string | null;
}> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch(
    `/api/wishlist/${encodeURIComponent(shareToken)}/unbook`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify(params),
    }
  );

  const data = (await res.json().catch(() => null)) as {
    ok?: boolean;
    item?: {
      id: string;
      isBooked: boolean;
      bookedByName?: string | null;
      isBookedByMe: boolean;
      bookedAt?: string | null;
    };
    error?: string;
  } | null;

  if (!res.ok || !data?.item) {
    throw new GuestWishlistApiError(
      data?.error || 'Не удалось снять бронь',
      res.status
    );
  }

  return data.item;
}
