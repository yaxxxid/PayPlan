export type Priority = 'today' | 'planned' | 'low';

export type PriorityFilter = 'all' | Priority;

export type LargeStatus = 'research' | 'saving' | 'ready';

export type ListRole = 'owner' | 'editor' | 'viewer';

export type ShareRole = 'editor' | 'viewer';

export interface ListMemberInfo {
  userId: string;
  email: string;
  username?: string;
  role: ListRole;
  createdAt: string;
}

export interface ShareLink {
  id: string;
  listId: string;
  token: string;
  role: ShareRole;
  isActive: boolean;
  createdAt: string;
}

export interface InvitePreview {
  token: string;
  listId: string | null;
  listTitle: string;
  role: ShareRole;
  inviterName?: string;
  alreadyMember: boolean;
}

export type PlanColor =
  | 'blue'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'slate';

export type PlanIcon =
  | 'home'
  | 'party'
  | 'cart'
  | 'plane'
  | 'gift'
  | 'wrench'
  | 'heart'
  | 'sparkles';

export interface ItemLink {
  id: string;
  label: string;
  url: string;
}

export interface ShoppingList {
  id: string;
  title: string;
  color: PlanColor;
  icon: PlanIcon;
  isPinned: boolean;
  isArchived: boolean;
  createdAt: string;
}

export interface ShoppingItem {
  id: string;
  listId: string;
  title: string;
  priority: Priority;
  status?: LargeStatus;
  price?: number;
  links: ItemLink[];
  note?: string;
  isBought: boolean;
  createdAt: string;
}

export interface AppState {
  lists: ShoppingList[];
  items: ShoppingItem[];
}

export interface ListMemberState {
  userId: string;
  role: ListRole;
  inStoreUntil: string | null;
}

export interface NotificationSettings {
  digestEnabled: boolean;
  digestDays: number[];
  digestTime: string;
  timezone: string;
  listIds: string[];
}

export type WishlistVisibilityMode = 'surprise' | 'status_only' | 'full';

export type WishlistPriority = 'really_want' | 'want' | 'nice_to_have';

export interface Wishlist {
  id: string;
  userId: string;
  title: string;
  description?: string;
  shareToken: string;
  visibilityMode: WishlistVisibilityMode;
  createdAt: string;
}

export interface WishlistItem {
  id: string;
  wishlistId: string;
  title: string;
  url?: string;
  urls: string[];
  price?: string;
  comment?: string;
  priority: WishlistPriority;
  isReceived: boolean;
  isBooked: boolean;
  bookedByName?: string;
  bookedAt?: string;
  createdAt: string;
}

export interface SavedWishlist {
  id: string;
  wishlistId: string;
  userId: string;
  title: string;
  description?: string;
  shareToken: string;
  ownerName?: string;
  savedAt: string;
  createdAt: string;
}

export interface GuestWishlist {
  id: string;
  userId?: string;
  title: string;
  description?: string;
  ownerName?: string;
  isOwner?: boolean;
  isSaved?: boolean;
}

export interface GuestWishlistItem {
  id: string;
  title: string;
  url?: string;
  urls: string[];
  price?: string;
  comment?: string;
  priority: WishlistPriority;
  isReceived: boolean;
  isBooked: boolean;
  bookedByName?: string;
  isBookedByMe: boolean;
  bookedAt?: string;
  createdAt: string;
}
