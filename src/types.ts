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
