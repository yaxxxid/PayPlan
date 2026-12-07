import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { AlertTriangle, Database, Loader2 } from 'lucide-react';
import { type AppSection } from './components/AppTopHeader';
import { AppUpdateBanner } from './components/AppUpdateBanner';
import { AuthScreen } from './components/AuthScreen';
import { CreatePlanSheet } from './components/CreatePlanSheet';
import { CreateWishlistSheet } from './components/CreateWishlistSheet';
import { DashboardScreen } from './components/DashboardScreen';
import { GuestWishlistScreen } from './components/GuestWishlistScreen';
import { InviteConfirmScreen } from './components/InviteConfirmScreen';
import { PasswordRecoveryModal } from './components/PasswordRecoveryModal';
import { PlanDetailScreen } from './components/PlanDetailScreen';
import { ProfileSheet } from './components/ProfileSheet';
import { ShareSheet } from './components/ShareSheet';
import { Toast } from './components/Toast';
import { WishlistDetailScreen } from './components/WishlistDetailScreen';
import { WishlistsScreen, type WishlistsTab } from './components/WishlistsScreen';
import {
  acceptInviteInDb,
  clearBoughtItemsInDb,
  createItemInDb,
  createListInDb,
  deleteItemInDb,
  deleteListInDb,
  enqueueItemNotificationInDb,
  fetchInvitePreviewInDb,
  fetchListDetailsInDb,
  fetchWorkspaceData,
  leaveListInDb,
  mapItemRow,
  mapListRow,
  sendPushNotification,
  setInStoreModeInDb,
  updateItemInDb,
  updateListInDb,
  type DbItemRow,
  type DbListRow,
} from './lib/payplanApi';
import {
  createWishlistInDb,
  createWishlistItemInDb,
  deleteWishlistInDb,
  deleteWishlistItemInDb,
  fetchSavedWishlistsData,
  fetchWishlistsData,
  mapWishlistItemRow,
  mapWishlistRow,
  removeSavedWishlistInDb,
  updateWishlistInDb,
  updateWishlistItemInDb,
  type DbWishlistItemRow,
  type DbWishlistRow,
} from './lib/wishlistApi';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { useAppUpdate } from './utils/appUpdate';
import { extractDisplayName, extractUserLogin } from './utils/auth';
import {
  getCurrentPushStatus,
  subscribeToPush,
  syncExistingPushSubscription,
  unsubscribeFromPush,
  type PushToggleStatus,
} from './utils/pushNotifications';
import type {
  InvitePreview,
  ItemLink,
  LargeStatus,
  ListMemberState,
  ListRole,
  PlanColor,
  PlanIcon,
  Priority,
  SavedWishlist,
  ShoppingItem,
  ShoppingList,
  Wishlist,
  WishlistItem,
  WishlistPriority,
  WishlistVisibilityMode,
} from './types';

function isInStoreActive(until?: string | null, nowMs: number = Date.now()): boolean {
  if (!until) return false;
  const parsed = new Date(until).getTime();
  return Number.isFinite(parsed) && parsed > nowMs;
}

const STATUS_CYCLE: Record<LargeStatus, LargeStatus> = {
  research: 'saving',
  saving: 'ready',
  ready: 'research',
};

const PENDING_INVITE_KEY = 'payplan_pending_invite_token';
const PENDING_WISHLIST_ACTION_KEY = 'nezabud_pending_wishlist_action';

interface PendingWishlistAction {
  shareToken: string;
  autoSave: boolean;
  createdAt: number;
}

function readPendingWishlistAction(): PendingWishlistAction | null {
  try {
    const raw = localStorage.getItem(PENDING_WISHLIST_ACTION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingWishlistAction>;
    if (
      typeof parsed?.shareToken !== 'string' ||
      !parsed.shareToken.trim() ||
      typeof parsed.createdAt !== 'number' ||
      Date.now() - parsed.createdAt > 30 * 60 * 1000
    ) {
      localStorage.removeItem(PENDING_WISHLIST_ACTION_KEY);
      return null;
    }
    return {
      shareToken: parsed.shareToken.trim(),
      autoSave: Boolean(parsed.autoSave),
      createdAt: parsed.createdAt,
    };
  } catch {
    return null;
  }
}

function savePendingWishlistAction(shareToken: string, autoSave: boolean): void {
  try {
    localStorage.setItem(
      PENDING_WISHLIST_ACTION_KEY,
      JSON.stringify({ shareToken, autoSave, createdAt: Date.now() })
    );
  } catch {
    // Ignore storage errors
  }
}

function clearPendingWishlistAction(): void {
  try {
    localStorage.removeItem(PENDING_WISHLIST_ACTION_KEY);
  } catch {
    // Ignore storage errors
  }
}

function extractInviteToken(pathname: string): string | null {
  const match = pathname.match(/^\/invite\/([^/]+)\/?$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]).trim() || null;
  } catch {
    return match[1].trim() || null;
  }
}

function extractWishlistShareToken(pathname: string): string | null {
  const match = pathname.match(/^\/w\/([^/]+)\/?$/);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]).trim() || null;
  } catch {
    return match[1].trim() || null;
  }
}

function getPendingInviteToken(): string | null {
  const fromUrl = extractInviteToken(window.location.pathname);
  if (fromUrl) return fromUrl;
  try {
    const saved = sessionStorage.getItem(PENDING_INVITE_KEY);
    return saved?.trim() || null;
  } catch {
    return null;
  }
}

function savePendingInviteToken(token: string): void {
  try {
    sessionStorage.setItem(PENDING_INVITE_KEY, token);
  } catch {
    // Ignore sessionStorage restrictions
  }
}

function clearPendingInviteToken(): void {
  try {
    sessionStorage.removeItem(PENDING_INVITE_KEY);
  } catch {
    // Ignore sessionStorage restrictions
  }
  if (window.location.pathname.startsWith('/invite/')) {
    window.history.replaceState({}, '', '/');
  }
}

function formatSupabaseError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message: unknown }).message ?? '').trim();
    if (msg) return `${fallback}: ${msg}`;
  }
  return fallback;
}

export function App() {
  const [publicWishlistToken, setPublicWishlistToken] = useState<string | null>(
    () => extractWishlistShareToken(window.location.pathname)
  );
  const [showPublicAuth, setShowPublicAuth] = useState(false);
  const [pendingPublicAutoSaveToken, setPendingPublicAutoSaveToken] = useState<
    string | null
  >(() => {
    const initialToken = extractWishlistShareToken(window.location.pathname);
    const pending = readPendingWishlistAction();
    return initialToken && pending?.shareToken === initialToken && pending.autoSave
      ? pending.shareToken
      : null;
  });

  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(
    isSupabaseConfigured && !extractWishlistShareToken(window.location.pathname)
  );

  const [activeSection, setActiveSection] = useState<AppSection>('shopping');
  const [wishlistsTab, setWishlistsTab] = useState<WishlistsTab>('mine');
  const [lists, setLists] = useState<ShoppingList[]>([]);
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [rolesByListId, setRolesByListId] = useState<Record<string, ListRole>>(
    {}
  );
  const [memberCountsByListId, setMemberCountsByListId] = useState<
    Record<string, number>
  >({});
  const [membersByListId, setMembersByListId] = useState<
    Record<string, ListMemberState[]>
  >({});
  const [dataLoading, setDataLoading] = useState(false);

  const [wishlists, setWishlists] = useState<Wishlist[]>([]);
  const [savedWishlists, setSavedWishlists] = useState<SavedWishlist[]>([]);
  const [wishlistItems, setWishlistItems] = useState<WishlistItem[]>([]);
  const [wishlistsLoading, setWishlistsLoading] = useState(false);
  const [selectedWishlistId, setSelectedWishlistId] = useState<string | null>(
    null
  );
  const [isWishlistSheetOpen, setIsWishlistSheetOpen] = useState(false);
  const [editingWishlist, setEditingWishlist] = useState<Wishlist | null>(null);

  const [inviteProcessing, setInviteProcessing] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [pendingInvitePreview, setPendingInvitePreview] =
    useState<InvitePreview | null>(null);
  const [inviteActionBusy, setInviteActionBusy] = useState(false);
  const [isPasswordRecoveryOpen, setIsPasswordRecoveryOpen] = useState(() =>
    typeof window !== 'undefined' &&
    window.location.hash.includes('type=recovery')
  );
  const [hasPendingInvite, setHasPendingInvite] = useState<boolean>(() =>
    Boolean(getPendingInviteToken())
  );

  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const selectedListIdRef = useRef<string | null>(null);
  useEffect(() => {
    selectedListIdRef.current = selectedListId;
  }, [selectedListId]);

  const [membersVersion, setMembersVersion] = useState(0);
  const [isPlanSheetOpen, setIsPlanSheetOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<ShoppingList | null>(null);
  const [isShareSheetOpen, setIsShareSheetOpen] = useState(false);
  const [isProfileSheetOpen, setIsProfileSheetOpen] = useState(false);
  const [pushStatus, setPushStatus] = useState<PushToggleStatus>('disabled');
  const [pushBusy, setPushBusy] = useState(false);
  const [inStoreBusy, setInStoreBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [realtimeRetryTick, setRealtimeRetryTick] = useState(0);
  const sessionRef = useRef<Session | null>(null);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  const {
    hasUpdate: hasAppUpdate,
    updating: appUpdating,
    applyUpdate: handleApplyAppUpdate,
    dismissUpdate: handleDismissAppUpdate,
  } = useAppUpdate();

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const [toast, setToast] = useState<{
    message: string;
    tone: 'info' | 'success';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback(
    (message: string, tone: 'info' | 'success' = 'info') => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ message, tone });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 3300);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Sync Web Push permission & subscription state
  useEffect(() => {
    if (publicWishlistToken || !session?.user?.id || !supabase) {
      setPushStatus('disabled');
      return;
    }

    const client = supabase;
    const currentUserId = session.user.id;
    let active = true;
    const refreshPush = () => {
      getCurrentPushStatus().then((status) => {
        if (!active) return;
        setPushStatus(status);
        if (status === 'enabled') {
          void syncExistingPushSubscription(client, currentUserId);
        }
      });
    };

    refreshPush();
    window.addEventListener('focus', refreshPush);
    document.addEventListener('visibilitychange', refreshPush);

    return () => {
      active = false;
      window.removeEventListener('focus', refreshPush);
      document.removeEventListener('visibilitychange', refreshPush);
    };
  }, [session?.user?.id, publicWishlistToken]);

  // Keep Supabase Realtime WebSocket authenticated with latest user JWT
  useEffect(() => {
    if (publicWishlistToken || !supabase || !session?.access_token) return;
    void supabase.realtime.setAuth(session.access_token);
  }, [session?.access_token, publicWishlistToken]);

  const handleTogglePush = useCallback(async () => {
    if (!supabase || !session?.user?.id || pushBusy) return;

    if (pushStatus === 'unsupported') {
      showToast('Push-уведомления не поддерживаются в этом браузере');
      return;
    }

    if (pushStatus === 'blocked') {
      showToast(
        'Уведомления заблокированы. Разрешите их в настройках браузера для этого сайта.'
      );
      return;
    }

    setPushBusy(true);
    try {
      if (pushStatus === 'enabled') {
        await unsubscribeFromPush(supabase, session.user.id);
        setPushStatus('disabled');
        showToast('Уведомления выключены');
      } else {
        await subscribeToPush(supabase, session.user.id);
        setPushStatus('enabled');
        showToast('Уведомления включены', 'success');
      }
    } catch (err) {
      console.error('[PayPlan Push] toggle error:', err);
      const nextStatus = await getCurrentPushStatus();
      setPushStatus(nextStatus);
      showToast(
        formatSupabaseError(err, 'Не удалось изменить настройку уведомлений')
      );
    } finally {
      setPushBusy(false);
    }
  }, [session?.user?.id, pushBusy, pushStatus, showToast]);

  const handleToggleInStore = useCallback(async () => {
    if (!supabase || !session?.user || !selectedListId || inStoreBusy) return;
    const role = rolesByListId[selectedListId] ?? 'owner';
    if (role === 'viewer') return;

    const currentMembers = membersByListId[selectedListId] ?? [];
    const currentMember = currentMembers.find((m) => m.userId === session.user.id);
    const nextActive = !isInStoreActive(currentMember?.inStoreUntil);

    setInStoreBusy(true);
    try {
      const nextUntil = await setInStoreModeInDb(
        supabase,
        selectedListId,
        session.user.id,
        nextActive
      );

      setMembersByListId((prev) => {
        const listMembers = prev[selectedListId] ?? [];
        const exists = listMembers.some((m) => m.userId === session.user.id);
        const updatedMembers = exists
          ? listMembers.map((m) =>
              m.userId === session.user.id ? { ...m, inStoreUntil: nextUntil } : m
            )
          : [
              ...listMembers,
              { userId: session.user.id, role, inStoreUntil: nextUntil },
            ];
        return { ...prev, [selectedListId]: updatedMembers };
      });
      setNowMs(Date.now());

      if (nextActive) {
        const planTitle =
          lists.find((l) => l.id === selectedListId)?.title ?? 'Незабудь';
        const myName =
          extractDisplayName(session.user) ||
          extractUserLogin(session.user) ||
          'Участник';
        const otherMemberIds = currentMembers
          .filter((m) => m.userId !== session.user.id)
          .map((m) => m.userId);

        void sendPushNotification({
          userIds: otherMemberIds,
          title: planTitle,
          body: `${myName} в магазине — можно докинуть, если что-то забыли`,
          url: '/',
          tag: `in-store-${selectedListId}`,
          accessToken: session.access_token,
          client: supabase,
        }).then((pushRes) => {
          if (!pushRes.ok) {
            showToast(
              `Режим включён, но push не отправлен: ${pushRes.error ?? 'ошибка сервера'}`
            );
          }
        });
        showToast('Режим «Я в магазине» включён на 1 час', 'success');
      } else {
        showToast('Режим «Я в магазине» выключен');
      }
    } catch (err) {
      console.error('[PayPlan] setInStoreMode error:', err);
      showToast(
        formatSupabaseError(err, 'Не удалось обновить статус «Я в магазине»')
      );
    } finally {
      setInStoreBusy(false);
    }
  }, [
    session?.user,
    selectedListId,
    inStoreBusy,
    rolesByListId,
    membersByListId,
    lists,
    showToast,
  ]);

  // Save invite token from URL into sessionStorage immediately if present
  useEffect(() => {
    const urlToken = extractInviteToken(window.location.pathname);
    if (urlToken) {
      savePendingInviteToken(urlToken);
      setHasPendingInvite(true);
    }
  }, []);

  // Sync browser back/forward navigation for /w/:shareToken
  useEffect(() => {
    const handlePopState = () => {
      const nextToken = extractWishlistShareToken(window.location.pathname);
      setPublicWishlistToken(nextToken);
      setShowPublicAuth(false);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Auth lifecycle (runs on all routes so /w/:shareToken also recognizes signed-in sessions)
  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    const applyAuthenticatedWishlistReturn = (activeSession: Session | null) => {
      if (!activeSession) return;
      setShowPublicAuth(false);
      const pending = readPendingWishlistAction();
      if (!pending) return;

      clearPendingWishlistAction();
      const currentRouteToken = extractWishlistShareToken(window.location.pathname);
      if (currentRouteToken !== pending.shareToken) {
        window.history.replaceState(
          {},
          '',
          `/w/${encodeURIComponent(pending.shareToken)}`
        );
        setPublicWishlistToken(pending.shareToken);
      }
      if (pending.autoSave) {
        setPendingPublicAutoSaveToken(pending.shareToken);
      }
    };

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const nextSession = data.session ?? null;
      setSession(nextSession);
      applyAuthenticatedWishlistReturn(nextSession);
      if (
        nextSession &&
        typeof window !== 'undefined' &&
        window.location.hash.includes('type=recovery')
      ) {
        setIsPasswordRecoveryOpen(true);
      }
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecoveryOpen(true);
      }
      if (nextSession) {
        applyAuthenticatedWishlistReturn(nextSession);
      } else {
        setLists([]);
        setItems([]);
        setRolesByListId({});
        setMemberCountsByListId({});
        setMembersByListId({});
        setSelectedListId(null);
        setIsShareSheetOpen(false);
        setPendingInvitePreview(null);
        setIsPasswordRecoveryOpen(false);
        setWishlists([]);
        setSavedWishlists([]);
        setWishlistItems([]);
        setSelectedWishlistId(null);
        setActiveSection('shopping');
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Data loading + pending invite processing + Realtime subscription
  useEffect(() => {
    const client = supabase;
    const userId = session?.user?.id;
    const accessToken = session?.access_token ?? null;
    if (publicWishlistToken || !client || !userId) return;

    let cancelled = false;

    const loadAllAndProcessInvite = async () => {
      const pendingToken = getPendingInviteToken();
      if (pendingToken) {
        setInviteProcessing(true);
        setInviteError(null);

        try {
          const [preview, data, wlData, savedData] = await Promise.all([
            fetchInvitePreviewInDb(client, pendingToken),
            fetchWorkspaceData(client, userId),
            fetchWishlistsData(client, userId).catch(() => ({
              wishlists: [] as Wishlist[],
              wishlistItems: [] as WishlistItem[],
            })),
            fetchSavedWishlistsData(client, userId, accessToken).catch(
              () => [] as SavedWishlist[]
            ),
          ]);
          if (cancelled) return;
          setLists(data.lists);
          setItems(data.items);
          setRolesByListId(data.rolesByListId);
          setMemberCountsByListId(data.memberCountsByListId);
          setMembersByListId(data.membersByListId);
          setWishlists(wlData.wishlists);
          setSavedWishlists(savedData);
          setWishlistItems(wlData.wishlistItems);
          setPendingInvitePreview(preview);
        } catch (err) {
          console.error('[PayPlan] fetchInvitePreview error:', err);
          if (!cancelled) {
            clearPendingInviteToken();
            setHasPendingInvite(false);
            setPendingInvitePreview(null);
            setInviteError(
              'Ссылка-приглашение недействительна или была отключена владельцем.'
            );
            // Still load user's existing workspace in background
            fetchWorkspaceData(client, userId)
              .then((data) => {
                if (cancelled) return;
                setLists(data.lists);
                setItems(data.items);
                setRolesByListId(data.rolesByListId);
                setMemberCountsByListId(data.memberCountsByListId);
                setMembersByListId(data.membersByListId);
              })
              .catch(() => {});
          }
        } finally {
          if (!cancelled) {
            setInviteProcessing(false);
          }
        }
        return;
      }

      setDataLoading(true);
      setWishlistsLoading(true);
      try {
        const [data, wlData, savedData] = await Promise.all([
          fetchWorkspaceData(client, userId),
          fetchWishlistsData(client, userId).catch((wlErr) => {
            console.warn('[PayPlan] fetchWishlistsData skipped:', wlErr);
            return { wishlists: [] as Wishlist[], wishlistItems: [] as WishlistItem[] };
          }),
          fetchSavedWishlistsData(client, userId, accessToken).catch(
            (savedErr) => {
              console.warn('[PayPlan] fetchSavedWishlistsData skipped:', savedErr);
              return [] as SavedWishlist[];
            }
          ),
        ]);
        if (cancelled) return;
        setLists(data.lists);
        setItems(data.items);
        setRolesByListId(data.rolesByListId);
        setMemberCountsByListId(data.memberCountsByListId);
        setMembersByListId(data.membersByListId);
        setWishlists(wlData.wishlists);
        setSavedWishlists(savedData);
        setWishlistItems(wlData.wishlistItems);
      } catch (err) {
        console.error('[PayPlan] fetchWorkspaceData error:', err);
        if (!cancelled) {
          showToast(
            formatSupabaseError(err, 'Не удалось загрузить данные из Supabase')
          );
        }
      } finally {
        if (!cancelled) {
          setDataLoading(false);
          setWishlistsLoading(false);
        }
      }
    };

    loadAllAndProcessInvite();

    // Also load wishlists when returning from an invite link
    if (getPendingInviteToken()) {
      Promise.all([
        fetchWishlistsData(client, userId),
        fetchSavedWishlistsData(client, userId, accessToken).catch(
          () => [] as SavedWishlist[]
        ),
      ])
        .then(([wlData, savedData]) => {
          if (cancelled) return;
          setWishlists(wlData.wishlists);
          setSavedWishlists(savedData);
          setWishlistItems(wlData.wishlistItems);
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [session?.user?.id, session?.access_token, showToast, publicWishlistToken]);

  // Dedicated Realtime subscription for shopping lists, items & list members
  useEffect(() => {
    const client = supabase;
    const userId = session?.user?.id;
    if (publicWishlistToken || !client || !userId) return;

    let cancelled = false;
    let retryTimer: number | null = null;

    if (sessionRef.current?.access_token) {
      void client.realtime.setAuth(sessionRef.current.access_token);
    }

    const syncWorkspace = () => {
      fetchWorkspaceData(client, userId)
        .then((data) => {
          if (cancelled) return;
          setLists(data.lists);
          setItems(data.items);
          setRolesByListId(data.rolesByListId);
          setMemberCountsByListId(data.memberCountsByListId);
          setMembersByListId(data.membersByListId);
        })
        .catch(() => {});
    };

    const scheduleReconnect = () => {
      if (cancelled || retryTimer !== null) return;
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        if (!cancelled) {
          setRealtimeRetryTick((t) => t + 1);
        }
      }, 3000);
    };

    const channelId = `payplan-shopping-${userId}-${realtimeRetryTick}-${Math.random()
      .toString(36)
      .slice(2, 7)}`;

    const channel = client
      .channel(channelId)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'lists' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const added = mapListRow(payload.new as DbListRow);
            setLists((prev) =>
              prev.some((l) => l.id === added.id)
                ? prev.map((l) => (l.id === added.id ? added : l))
                : [added, ...prev]
            );
          } else if (payload.eventType === 'UPDATE') {
            const updated = mapListRow(payload.new as DbListRow);
            setLists((prev) =>
              prev.some((l) => l.id === updated.id)
                ? prev.map((l) => (l.id === updated.id ? updated : l))
                : [updated, ...prev]
            );
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string })?.id;
            if (!deletedId) return;
            setLists((prev) => prev.filter((l) => l.id !== deletedId));
            setItems((prev) => prev.filter((i) => i.listId !== deletedId));
            setSelectedListId((prev) => (prev === deletedId ? null : prev));
            setIsShareSheetOpen(false);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'items' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const added = mapItemRow(payload.new as DbItemRow);
            setItems((prev) =>
              prev.some((i) => i.id === added.id)
                ? prev.map((i) => (i.id === added.id ? added : i))
                : [added, ...prev]
            );
          } else if (payload.eventType === 'UPDATE') {
            const updated = mapItemRow(payload.new as DbItemRow);
            setItems((prev) =>
              prev.some((i) => i.id === updated.id)
                ? prev.map((i) => (i.id === updated.id ? updated : i))
                : [updated, ...prev]
            );
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string })?.id;
            if (!deletedId) return;
            setItems((prev) => prev.filter((i) => i.id !== deletedId));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'list_members' },
        (payload) => {
          setMembersVersion((v) => v + 1);

          if (payload.eventType === 'INSERT') {
            const added = payload.new as {
              list_id?: string;
              user_id?: string;
              role?: string;
              in_store_until?: string | null;
            };
            if (!added.list_id) return;
            const listId = added.list_id;

            if (
              added.user_id === userId &&
              (added.role === 'owner' ||
                added.role === 'editor' ||
                added.role === 'viewer')
            ) {
              const role = added.role;
              setRolesByListId((prev) => ({ ...prev, [listId]: role }));
              syncWorkspace();
            } else {
              setMemberCountsByListId((prev) => ({
                ...prev,
                [listId]: (prev[listId] ?? 1) + 1,
              }));
              if (
                added.user_id &&
                (added.role === 'owner' ||
                  added.role === 'editor' ||
                  added.role === 'viewer')
              ) {
                const memberRole = added.role;
                const memberUserId = added.user_id;
                setMembersByListId((prev) => {
                  const current = prev[listId] ?? [];
                  if (current.some((m) => m.userId === memberUserId)) return prev;
                  return {
                    ...prev,
                    [listId]: [
                      ...current,
                      {
                        userId: memberUserId,
                        role: memberRole,
                        inStoreUntil: added.in_store_until ?? null,
                      },
                    ],
                  };
                });
              }
            }
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as {
              list_id?: string;
              user_id?: string;
              role?: string;
              in_store_until?: string | null;
            };
            const previous = payload.old as {
              role?: string;
            };
            if (!updated.list_id) return;
            const listId = updated.list_id;

            if (updated.user_id) {
              const updatedUserId = updated.user_id;
              const nextRole =
                updated.role === 'owner' ||
                updated.role === 'editor' ||
                updated.role === 'viewer'
                  ? updated.role
                  : null;
              const nextUntil =
                updated.in_store_until !== undefined
                  ? updated.in_store_until
                  : undefined;

              setMembersByListId((prev) => {
                const current = prev[listId] ?? [];
                const exists = current.some((m) => m.userId === updatedUserId);
                if (!exists) {
                  if (!nextRole) return prev;
                  return {
                    ...prev,
                    [listId]: [
                      ...current,
                      {
                        userId: updatedUserId,
                        role: nextRole,
                        inStoreUntil: nextUntil ?? null,
                      },
                    ],
                  };
                }
                return {
                  ...prev,
                  [listId]: current.map((m) =>
                    m.userId === updatedUserId
                      ? {
                          ...m,
                          role: nextRole ?? m.role,
                          inStoreUntil:
                            nextUntil !== undefined ? nextUntil : m.inStoreUntil,
                        }
                      : m
                  ),
                };
              });
            }

            if (
              updated.user_id === userId &&
              (updated.role === 'owner' ||
                updated.role === 'editor' ||
                updated.role === 'viewer') &&
              (!previous.role || previous.role !== updated.role)
            ) {
              const nextRole = updated.role;
              setRolesByListId((prev) => {
                if (prev[listId] === nextRole) return prev;
                if (selectedListIdRef.current === listId) {
                  const roleLabel =
                    nextRole === 'editor'
                      ? 'Редактор'
                      : nextRole === 'viewer'
                        ? 'Только просмотр'
                        : 'Владелец';
                  showToast(`Ваши права обновлены: ${roleLabel}`);
                }
                return { ...prev, [listId]: nextRole };
              });
            }
          } else if (payload.eventType === 'DELETE') {
            const removed = payload.old as {
              list_id?: string;
              user_id?: string;
            };
            if (!removed.list_id) return;
            const listId = removed.list_id;

            if (!removed.user_id || removed.user_id === userId) {
              if (removed.user_id === userId) {
                setLists((prev) => prev.filter((l) => l.id !== listId));
                setItems((prev) => prev.filter((i) => i.listId !== listId));
                setRolesByListId((prev) => {
                  const next = { ...prev };
                  delete next[listId];
                  return next;
                });
                setMemberCountsByListId((prev) => {
                  const next = { ...prev };
                  delete next[listId];
                  return next;
                });
                setMembersByListId((prev) => {
                  const next = { ...prev };
                  delete next[listId];
                  return next;
                });
                if (selectedListIdRef.current === listId) {
                  setSelectedListId(null);
                  setIsShareSheetOpen(false);
                  showToast('Доступ к плану закрыт владельцем');
                }
              } else {
                syncWorkspace();
              }
            } else {
              setMemberCountsByListId((prev) => ({
                ...prev,
                [listId]: Math.max(1, (prev[listId] ?? 2) - 1),
              }));
              const removedUserId = removed.user_id;
              setMembersByListId((prev) => ({
                ...prev,
                [listId]: (prev[listId] ?? []).filter(
                  (m) => m.userId !== removedUserId
                ),
              }));
            }
          }
        }
      )
      .subscribe((status, err) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('[PayPlan Realtime] workspace channel issue:', status, err);
          scheduleReconnect();
        }
      });

    const handleResumeSync = () => {
      if (document.visibilityState === 'visible') {
        if (sessionRef.current?.access_token) {
          void client.realtime.setAuth(sessionRef.current.access_token);
        }
        syncWorkspace();
      }
    };

    document.addEventListener('visibilitychange', handleResumeSync);
    window.addEventListener('online', handleResumeSync);

    return () => {
      cancelled = true;
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
      document.removeEventListener('visibilitychange', handleResumeSync);
      window.removeEventListener('online', handleResumeSync);
      void client.removeChannel(channel);
    };
  }, [session?.user?.id, showToast, publicWishlistToken, realtimeRetryTick]);

  // Dedicated per-list Realtime subscription & sync when opening a plan
  useEffect(() => {
    const client = supabase;
    const userId = session?.user?.id;
    const activeListId = selectedListId;
    if (publicWishlistToken || !client || !userId || !activeListId) return;

    let cancelled = false;

    if (sessionRef.current?.access_token) {
      void client.realtime.setAuth(sessionRef.current.access_token);
    }

    const refreshActiveList = () => {
      fetchListDetailsInDb(client, activeListId)
        .then(({ items: freshItems, members }) => {
          if (cancelled) return;
          setItems((prev) => [
            ...freshItems,
            ...prev.filter((i) => i.listId !== activeListId),
          ]);
          setMembersByListId((prev) => ({ ...prev, [activeListId]: members }));
          setMemberCountsByListId((prev) => ({
            ...prev,
            [activeListId]: members.length,
          }));
        })
        .catch(() => {});
    };

    refreshActiveList();

    const listChannelId = `payplan-list-${activeListId}-${realtimeRetryTick}-${Math.random()
      .toString(36)
      .slice(2, 7)}`;

    const listChannel = client
      .channel(listChannelId)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'items',
          filter: `list_id=eq.${activeListId}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const added = mapItemRow(payload.new as DbItemRow);
            setItems((prev) =>
              prev.some((i) => i.id === added.id)
                ? prev.map((i) => (i.id === added.id ? added : i))
                : [added, ...prev]
            );
          } else if (payload.eventType === 'UPDATE') {
            const updated = mapItemRow(payload.new as DbItemRow);
            setItems((prev) =>
              prev.some((i) => i.id === updated.id)
                ? prev.map((i) => (i.id === updated.id ? updated : i))
                : [updated, ...prev]
            );
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string })?.id;
            if (!deletedId) return;
            setItems((prev) => prev.filter((i) => i.id !== deletedId));
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'list_members',
          filter: `list_id=eq.${activeListId}`,
        },
        () => {
          refreshActiveList();
        }
      )
      .subscribe((status, err) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.error('[PayPlan Realtime] list channel issue:', status, err);
        }
      });

    return () => {
      cancelled = true;
      void client.removeChannel(listChannel);
    };
  }, [session?.user?.id, selectedListId, publicWishlistToken, realtimeRetryTick]);

  // Isolated Realtime channel for Wishlists
  useEffect(() => {
    const client = supabase;
    const userId = session?.user?.id;
    if (publicWishlistToken || !client || !userId) return;

    const wishlistChannel = client
      .channel(`payplan-wishlists-${userId}-${Math.random().toString(36).slice(2, 7)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'wishlists' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const added = mapWishlistRow(payload.new as DbWishlistRow);
            if (added.userId !== userId) return;
            setWishlists((prev) =>
              prev.some((w) => w.id === added.id)
                ? prev.map((w) => (w.id === added.id ? added : w))
                : [added, ...prev]
            );
          } else if (payload.eventType === 'UPDATE') {
            const updated = mapWishlistRow(payload.new as DbWishlistRow);
            if (updated.userId !== userId) return;
            setWishlists((prev) =>
              prev.some((w) => w.id === updated.id)
                ? prev.map((w) => (w.id === updated.id ? updated : w))
                : [updated, ...prev]
            );
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string })?.id;
            if (!deletedId) return;
            setWishlists((prev) => prev.filter((w) => w.id !== deletedId));
            setWishlistItems((prev) =>
              prev.filter((i) => i.wishlistId !== deletedId)
            );
            setSelectedWishlistId((prev) => (prev === deletedId ? null : prev));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'wishlist_items' },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const added = mapWishlistItemRow(payload.new as DbWishlistItemRow);
            setWishlistItems((prev) =>
              prev.some((i) => i.id === added.id)
                ? prev.map((i) => (i.id === added.id ? added : i))
                : [added, ...prev]
            );
          } else if (payload.eventType === 'UPDATE') {
            const updated = mapWishlistItemRow(
              payload.new as DbWishlistItemRow
            );
            setWishlistItems((prev) =>
              prev.some((i) => i.id === updated.id)
                ? prev.map((i) => (i.id === updated.id ? updated : i))
                : [updated, ...prev]
            );
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string })?.id;
            if (!deletedId) return;
            setWishlistItems((prev) => prev.filter((i) => i.id !== deletedId));
          }
        }
      )
      .subscribe();

    return () => {
      void client.removeChannel(wishlistChannel);
    };
  }, [session?.user?.id, publicWishlistToken]);

  const selectedPlan =
    selectedListId !== null
      ? lists.find((l) => l.id === selectedListId) ?? null
      : null;

  const selectedWishlist =
    selectedWishlistId !== null
      ? wishlists.find((w) => w.id === selectedWishlistId) ?? null
      : null;

  const handleSelectSection = useCallback((section: AppSection) => {
    setActiveSection(section);
    if (section === 'shopping') {
      setSelectedWishlistId(null);
    } else {
      setSelectedListId(null);
      setIsShareSheetOpen(false);
    }
  }, []);

  const selectedPlanRole: ListRole =
    selectedPlan ? rolesByListId[selectedPlan.id] ?? 'owner' : 'owner';

  const selectedPlanMembers = selectedPlan
    ? membersByListId[selectedPlan.id] ?? []
    : [];
  const isSelectedPlanInStore = Boolean(
    session?.user?.id &&
      isInStoreActive(
        selectedPlanMembers.find((m) => m.userId === session.user.id)
          ?.inStoreUntil,
        nowMs
      )
  );
  const activeOtherShoppersCount = session?.user?.id
    ? selectedPlanMembers.filter(
        (m) =>
          m.userId !== session.user.id && isInStoreActive(m.inStoreUntil, nowMs)
      ).length
    : 0;

  const handleSignOut = async () => {
    if (!supabase) return;
    clearPendingWishlistAction();
    setPendingPublicAutoSaveToken(null);
    await supabase.auth.signOut();
    setSelectedListId(null);
    setIsShareSheetOpen(false);
  };

  const handleOpenCreatePlan = () => {
    setEditingPlan(null);
    setIsPlanSheetOpen(true);
  };

  const handleOpenEditPlan = (plan: ShoppingList) => {
    if ((rolesByListId[plan.id] ?? 'owner') !== 'owner') return;
    setEditingPlan(plan);
    setIsPlanSheetOpen(true);
  };

  const handleSavePlan = async (data: {
    title: string;
    color: PlanColor;
    icon: PlanIcon;
    isPinned: boolean;
  }) => {
    if (!supabase || !session?.user?.id) return;

    if (editingPlan) {
      if ((rolesByListId[editingPlan.id] ?? 'owner') !== 'owner') return;
      const targetId = editingPlan.id;
      const prevSnapshot = lists;
      const nextPinned = editingPlan.isArchived ? false : data.isPinned;

      setLists((prev) =>
        prev.map((l) =>
          l.id === targetId
            ? {
                ...l,
                title: data.title,
                color: data.color,
                icon: data.icon,
                isPinned: nextPinned,
              }
            : l
        )
      );

      try {
        await updateListInDb(supabase, targetId, {
          title: data.title,
          color: data.color,
          icon: data.icon,
          isPinned: nextPinned,
        });
        showToast('План обновлен', 'success');
      } catch (err) {
        console.error('[PayPlan] updateListInDb error:', err);
        setLists(prevSnapshot);
        showToast(formatSupabaseError(err, 'Не удалось обновить план'));
      }
      return;
    }

    try {
      const created = await createListInDb(supabase, session.user.id, data);
      setLists((prev) =>
        prev.some((l) => l.id === created.id) ? prev : [created, ...prev]
      );
      setRolesByListId((prev) => ({ ...prev, [created.id]: 'owner' }));
      setMemberCountsByListId((prev) => ({ ...prev, [created.id]: 1 }));
      if (session?.user?.id) {
        const ownerId = session.user.id;
        setMembersByListId((prev) => ({
          ...prev,
          [created.id]: [{ userId: ownerId, role: 'owner', inStoreUntil: null }],
        }));
      }
      showToast(`План «${data.title}» создан`, 'success');
    } catch (err) {
      console.error('[PayPlan] createListInDb error:', err);
      showToast(formatSupabaseError(err, 'Не удалось создать план'));
    }
  };

  const handleTogglePin = async (listId: string) => {
    if (!supabase || (rolesByListId[listId] ?? 'owner') !== 'owner') return;
    const target = lists.find((l) => l.id === listId);
    if (!target) return;

    const prevSnapshot = lists;
    const nextPinned = !target.isPinned;

    setLists((prev) =>
      prev.map((l) => (l.id === listId ? { ...l, isPinned: nextPinned } : l))
    );

    try {
      await updateListInDb(supabase, listId, { isPinned: nextPinned });
    } catch (err) {
      console.error('[PayPlan] togglePin error:', err);
      setLists(prevSnapshot);
      showToast(formatSupabaseError(err, 'Не удалось изменить закрепление'));
    }
  };

  const handleToggleArchive = async (listId: string) => {
    if (!supabase || (rolesByListId[listId] ?? 'owner') !== 'owner') return;
    const target = lists.find((l) => l.id === listId);
    if (!target) return;

    const prevSnapshot = lists;
    const nextArchived = !target.isArchived;
    const nextPinned = nextArchived ? false : target.isPinned;

    setLists((prev) =>
      prev.map((l) =>
        l.id === listId
          ? { ...l, isArchived: nextArchived, isPinned: nextPinned }
          : l
      )
    );

    try {
      await updateListInDb(supabase, listId, {
        isArchived: nextArchived,
        isPinned: nextPinned,
      });
      showToast(
        nextArchived
          ? `План «${target.title}» перенесен в архив`
          : `План «${target.title}» восстановлен`
      );
    } catch (err) {
      console.error('[PayPlan] toggleArchive error:', err);
      setLists(prevSnapshot);
      showToast(formatSupabaseError(err, 'Не удалось обновить статус плана'));
    }
  };

  const handleDeletePlan = async (listId: string) => {
    if (!supabase || (rolesByListId[listId] ?? 'owner') !== 'owner') return;
    const target = lists.find((l) => l.id === listId);
    const prevLists = lists;
    const prevItems = items;

    setLists((prev) => prev.filter((l) => l.id !== listId));
    setItems((prev) => prev.filter((i) => i.listId !== listId));
    if (selectedListId === listId) {
      setSelectedListId(null);
    }

    try {
      await deleteListInDb(supabase, listId);
      if (target) {
        showToast(`План «${target.title}» удален`);
      }
    } catch (err) {
      console.error('[PayPlan] deleteList error:', err);
      setLists(prevLists);
      setItems(prevItems);
      showToast(formatSupabaseError(err, 'Не удалось удалить план'));
    }
  };

  const handleAcceptPendingInvite = async () => {
    if (!supabase || !session?.user?.id || !pendingInvitePreview || inviteActionBusy) {
      return;
    }

    if (pendingInvitePreview.alreadyMember && pendingInvitePreview.listId) {
      clearPendingInviteToken();
      setHasPendingInvite(false);
      const targetListId = pendingInvitePreview.listId;
      setPendingInvitePreview(null);
      setActiveSection('shopping');
      setSelectedListId(targetListId);
      return;
    }

    setInviteActionBusy(true);
    try {
      const joinedListId = await acceptInviteInDb(
        supabase,
        pendingInvitePreview.token
      );
      clearPendingInviteToken();
      setHasPendingInvite(false);
      setPendingInvitePreview(null);

      const data = await fetchWorkspaceData(supabase, session.user.id);
      setLists(data.lists);
      setItems(data.items);
      setRolesByListId(data.rolesByListId);
      setMemberCountsByListId(data.memberCountsByListId);
      setMembersByListId(data.membersByListId);
      setActiveSection('shopping');
      setSelectedListId(joinedListId);
      showToast('Вы присоединились к плану', 'success');
    } catch (err) {
      console.error('[PayPlan] acceptInvite error:', err);
      clearPendingInviteToken();
      setHasPendingInvite(false);
      setPendingInvitePreview(null);
      setInviteError(
        'Ссылка-приглашение недействительна или была отключена владельцем.'
      );
    } finally {
      setInviteActionBusy(false);
    }
  };

  const handleDeclinePendingInvite = () => {
    const wasMember = Boolean(pendingInvitePreview?.alreadyMember);
    clearPendingInviteToken();
    setHasPendingInvite(false);
    setPendingInvitePreview(null);
    if (!wasMember) {
      showToast('Приглашение отклонено');
    }
  };

  const handleLeavePlan = async (listId: string) => {
    if (!supabase || !session?.user?.id) return;
    if ((rolesByListId[listId] ?? 'owner') === 'owner') return;

    const target = lists.find((l) => l.id === listId);
    const prevLists = lists;
    const prevItems = items;
    const prevRoles = rolesByListId;
    const prevCounts = memberCountsByListId;
    const prevMembers = membersByListId;

    setLists((prev) => prev.filter((l) => l.id !== listId));
    setItems((prev) => prev.filter((i) => i.listId !== listId));
    setRolesByListId((prev) => {
      const next = { ...prev };
      delete next[listId];
      return next;
    });
    setMemberCountsByListId((prev) => {
      const next = { ...prev };
      delete next[listId];
      return next;
    });
    setMembersByListId((prev) => {
      const next = { ...prev };
      delete next[listId];
      return next;
    });
    setIsShareSheetOpen(false);
    if (selectedListId === listId) {
      setSelectedListId(null);
    }

    try {
      await leaveListInDb(supabase, listId, session.user.id);
      showToast(
        target ? `Вы вышли из списка «${target.title}»` : 'Вы вышли из списка'
      );
    } catch (err) {
      console.error('[PayPlan] leaveList error:', err);
      setLists(prevLists);
      setItems(prevItems);
      setRolesByListId(prevRoles);
      setMemberCountsByListId(prevCounts);
      setMembersByListId(prevMembers);
      showToast(formatSupabaseError(err, 'Не удалось выйти из списка'));
    }
  };

  const handleToggleBought = async (itemId: string) => {
    if (!supabase) return;
    const target = items.find((i) => i.id === itemId);
    if (!target) return;
    const role = rolesByListId[target.listId] ?? 'owner';
    if (role === 'viewer') return;

    const prevSnapshot = items;
    const nextBought = !target.isBought;

    setItems((prev) =>
      prev.map((i) => (i.id === itemId ? { ...i, isBought: nextBought } : i))
    );

    try {
      await updateItemInDb(supabase, itemId, { isBought: nextBought });
    } catch (err) {
      console.error('[PayPlan] toggleBought error:', err);
      setItems(prevSnapshot);
      showToast(formatSupabaseError(err, 'Не удалось обновить покупку'));
    }
  };

  const handleCycleLargeStatus = async (itemId: string) => {
    if (!supabase) return;
    const target = items.find((i) => i.id === itemId);
    if (!target || !target.status) return;
    const role = rolesByListId[target.listId] ?? 'owner';
    if (role === 'viewer') return;

    const prevSnapshot = items;
    const nextStatus = STATUS_CYCLE[target.status];

    setItems((prev) =>
      prev.map((i) => (i.id === itemId ? { ...i, status: nextStatus } : i))
    );

    try {
      await updateItemInDb(supabase, itemId, { status: nextStatus });
    } catch (err) {
      console.error('[PayPlan] cycleLargeStatus error:', err);
      setItems(prevSnapshot);
      showToast(formatSupabaseError(err, 'Не удалось сменить статус'));
    }
  };

  const handleSaveItem = async (data: {
    id?: string;
    title: string;
    priority: Priority;
    status?: LargeStatus;
    price?: number;
    links: ItemLink[];
    note?: string;
    isUrgent?: boolean;
  }) => {
    if (!supabase || !selectedListId) return;
    const role = rolesByListId[selectedListId] ?? 'owner';
    if (role === 'viewer') return;

    if (data.id) {
      const targetId = data.id;
      const prevSnapshot = items;

      setItems((prev) =>
        prev.map((item) =>
          item.id === targetId
            ? {
                ...item,
                title: data.title,
                priority: data.priority,
                status: data.status,
                price: data.price,
                links: data.links,
                note: data.note,
              }
            : item
        )
      );

      try {
        await updateItemInDb(supabase, targetId, {
          title: data.title,
          priority: data.priority,
          status: data.status ?? null,
          price: data.price ?? null,
          links: data.links,
          note: data.note ?? null,
        });
        showToast('Изменения сохранены', 'success');
      } catch (err) {
        console.error('[PayPlan] updateItem error:', err);
        setItems(prevSnapshot);
        showToast(formatSupabaseError(err, 'Не удалось сохранить изменения'));
      }
      return;
    }

    try {
      const created = await createItemInDb(supabase, selectedListId, data);
      setItems((prev) =>
        prev.some((i) => i.id === created.id) ? prev : [created, ...prev]
      );

      if (session?.user?.id) {
        const currentUserId = session.user.id;
        const planTitle =
          lists.find((l) => l.id === selectedListId)?.title ?? 'Незабудь';
        const myName =
          extractDisplayName(session.user) ||
          extractUserLogin(session.user) ||
          'Участник';
        const listMembers = membersByListId[selectedListId] ?? [];
        const otherMemberIds = listMembers
          .filter((m) => m.userId !== currentUserId)
          .map((m) => m.userId);
        const inStoreOtherIds = listMembers
          .filter(
            (m) =>
              m.userId !== currentUserId && isInStoreActive(m.inStoreUntil)
          )
          .map((m) => m.userId);

        if (data.isUrgent) {
          void sendPushNotification({
            userIds: otherMemberIds,
            title: `${planTitle} · Срочно`,
            body: `${myName}: срочно добавить «${data.title}»`,
            url: '/',
            tag: `urgent-${selectedListId}`,
            accessToken: session.access_token,
            client: supabase,
          }).then((pushRes) => {
            if (!pushRes.ok) {
              showToast(
                `Покупка добавлена, но push не отправлен: ${pushRes.error ?? 'ошибка'}`
              );
            }
          });
        } else if (inStoreOtherIds.length > 0) {
          void sendPushNotification({
            userIds: inStoreOtherIds,
            title: planTitle,
            body: `${myName} добавил(а): ${data.title}`,
            url: '/',
            tag: `in-store-add-${selectedListId}`,
            accessToken: session.access_token,
            client: supabase,
          });
        } else if (data.priority === 'today') {
          enqueueItemNotificationInDb(
            supabase,
            selectedListId,
            currentUserId,
            data.title
          ).catch((queueErr) => {
            console.warn('[PayPlan] enqueue notification failed:', queueErr);
          });
        }
      }
    } catch (err) {
      console.error('[PayPlan] createItem error:', err);
      showToast(formatSupabaseError(err, 'Не удалось добавить покупку'));
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!supabase) return;
    const target = items.find((i) => i.id === itemId);
    if (target && (rolesByListId[target.listId] ?? 'owner') === 'viewer') return;
    const prevSnapshot = items;

    setItems((prev) => prev.filter((i) => i.id !== itemId));

    try {
      await deleteItemInDb(supabase, itemId);
      showToast('Покупка удалена');
    } catch (err) {
      console.error('[PayPlan] deleteItem error:', err);
      setItems(prevSnapshot);
      showToast(formatSupabaseError(err, 'Не удалось удалить покупку'));
    }
  };

  const handleClearBought = async () => {
    if (!supabase || !selectedListId) return;
    if ((rolesByListId[selectedListId] ?? 'owner') === 'viewer') return;
    const prevSnapshot = items;

    setItems((prev) =>
      prev.filter((i) => !(i.listId === selectedListId && i.isBought))
    );

    try {
      await clearBoughtItemsInDb(supabase, selectedListId);
      showToast('Купленные товары очищены');
    } catch (err) {
      console.error('[PayPlan] clearBought error:', err);
      setItems(prevSnapshot);
      showToast(formatSupabaseError(err, 'Не удалось очистить купленные товары'));
    }
  };

  const handleMembersChanged = useCallback((listId: string, count: number) => {
    setMemberCountsByListId((prev) => ({ ...prev, [listId]: count }));
  }, []);

  // --- Wishlist Handlers ---

  const handleSaveWishlist = async (data: {
    title: string;
    description?: string;
    visibilityMode: WishlistVisibilityMode;
  }) => {
    if (!supabase || !session?.user) return;

    if (editingWishlist) {
      const targetId = editingWishlist.id;
      const prevSnapshot = wishlists;
      setWishlists((prev) =>
        prev.map((w) =>
          w.id === targetId
            ? {
                ...w,
                title: data.title,
                description: data.description,
                visibilityMode: data.visibilityMode,
              }
            : w
        )
      );
      try {
        const updated = await updateWishlistInDb(
          supabase,
          targetId,
          session.user.id,
          {
            title: data.title,
            description: data.description ?? null,
            visibilityMode: data.visibilityMode,
          }
        );
        setWishlists((prev) =>
          prev.map((w) => (w.id === targetId ? updated : w))
        );
        showToast('Настройки вишлиста сохранены', 'success');
      } catch (err) {
        console.error('[PayPlan] updateWishlist error:', err);
        setWishlists(prevSnapshot);
        showToast(formatSupabaseError(err, 'Не удалось обновить вишлист'));
      }
      return;
    }

    try {
      const created = await createWishlistInDb(supabase, session.user.id, {
        title: data.title,
        description: data.description,
        visibilityMode: data.visibilityMode,
      });
      setWishlists((prev) =>
        prev.some((w) => w.id === created.id) ? prev : [created, ...prev]
      );
      showToast(`Вишлист «${data.title}» создан`, 'success');
    } catch (err) {
      console.error('[PayPlan] createWishlist error:', err);
      showToast(formatSupabaseError(err, 'Не удалось создать вишлист'));
    }
  };

  const handleDeleteWishlist = async (wishlistId: string) => {
    if (!supabase || !session?.user) return;
    const target = wishlists.find((w) => w.id === wishlistId);
    const prevWishlists = wishlists;
    const prevItems = wishlistItems;

    setWishlists((prev) => prev.filter((w) => w.id !== wishlistId));
    setWishlistItems((prev) =>
      prev.filter((i) => i.wishlistId !== wishlistId)
    );
    if (selectedWishlistId === wishlistId) {
      setSelectedWishlistId(null);
    }

    try {
      await deleteWishlistInDb(supabase, wishlistId, session.user.id);
      if (target) {
        showToast(`Вишлист «${target.title}» удалён`);
      }
    } catch (err) {
      console.error('[PayPlan] deleteWishlist error:', err);
      setWishlists(prevWishlists);
      setWishlistItems(prevItems);
      showToast(formatSupabaseError(err, 'Не удалось удалить вишлист'));
    }
  };

  const handleSaveWishlistItem = async (data: {
    id?: string;
    title: string;
    priority: WishlistPriority;
    urls: string[];
    price?: string;
    comment?: string;
  }) => {
    if (!supabase || !selectedWishlistId) return;

    if (data.id) {
      const targetId = data.id;
      const prevSnapshot = wishlistItems;
      setWishlistItems((prev) =>
        prev.map((item) =>
          item.id === targetId
            ? {
                ...item,
                title: data.title,
                priority: data.priority,
                url: data.urls[0],
                urls: data.urls,
                price: data.price,
                comment: data.comment,
              }
            : item
        )
      );

      try {
        const updated = await updateWishlistItemInDb(supabase, targetId, {
          title: data.title,
          priority: data.priority,
          urls: data.urls,
          price: data.price ?? null,
          comment: data.comment ?? null,
        });
        setWishlistItems((prev) =>
          prev.map((item) => (item.id === targetId ? updated : item))
        );
        showToast('Хотелка обновлена', 'success');
      } catch (err) {
        console.error('[PayPlan] updateWishlistItem error:', err);
        setWishlistItems(prevSnapshot);
        showToast(formatSupabaseError(err, 'Не удалось сохранить изменения'));
      }
      return;
    }

    try {
      const created = await createWishlistItemInDb(
        supabase,
        selectedWishlistId,
        data
      );
      setWishlistItems((prev) =>
        prev.some((i) => i.id === created.id) ? prev : [created, ...prev]
      );
      showToast('Хотелка добавлена', 'success');
    } catch (err) {
      console.error('[PayPlan] createWishlistItem error:', err);
      showToast(formatSupabaseError(err, 'Не удалось добавить хотелку'));
    }
  };

  const handleToggleWishlistReceived = async (itemId: string) => {
    if (!supabase) return;
    const target = wishlistItems.find((i) => i.id === itemId);
    if (!target) return;

    const prevSnapshot = wishlistItems;
    const nextReceived = !target.isReceived;
    setWishlistItems((prev) =>
      prev.map((i) =>
        i.id === itemId ? { ...i, isReceived: nextReceived } : i
      )
    );

    try {
      await updateWishlistItemInDb(supabase, itemId, {
        isReceived: nextReceived,
      });
    } catch (err) {
      console.error('[PayPlan] toggleWishlistReceived error:', err);
      setWishlistItems(prevSnapshot);
      showToast(formatSupabaseError(err, 'Не удалось обновить статус'));
    }
  };

  const handleRemoveSavedWishlist = async (saved: SavedWishlist) => {
    if (!supabase || !session?.user) return;
    const prevSaved = savedWishlists;
    setSavedWishlists((prev) =>
      prev.filter((s) => s.wishlistId !== saved.wishlistId)
    );

    try {
      await removeSavedWishlistInDb(
        supabase,
        session.user.id,
        saved.wishlistId
      );
      showToast(`Вишлист «${saved.title}» убран из сохранённых`);
    } catch (err) {
      console.error('[PayPlan] removeSavedWishlist error:', err);
      setSavedWishlists(prevSaved);
      showToast(formatSupabaseError(err, 'Не удалось убрать вишлист'));
    }
  };

  const handleOpenSavedWishlist = (saved: SavedWishlist) => {
    window.history.pushState(
      {},
      '',
      `/w/${encodeURIComponent(saved.shareToken)}`
    );
    setShowPublicAuth(false);
    setPublicWishlistToken(saved.shareToken);
  };

  const handleReturnFromPublicWishlist = (
    targetSection?: AppSection,
    targetWishlistId?: string | null
  ) => {
    clearPendingWishlistAction();
    setPendingPublicAutoSaveToken(null);
    setShowPublicAuth(false);
    window.history.replaceState({}, '', '/');
    setPublicWishlistToken(null);
    if (targetSection) {
      setActiveSection(targetSection);
    }
    if (targetWishlistId !== undefined) {
      setSelectedWishlistId(targetWishlistId);
    }
  };

  const handleDeleteWishlistItem = async (itemId: string) => {
    if (!supabase) return;
    const prevSnapshot = wishlistItems;
    setWishlistItems((prev) => prev.filter((i) => i.id !== itemId));

    try {
      await deleteWishlistItemInDb(supabase, itemId);
      showToast('Хотелка удалена');
    } catch (err) {
      console.error('[PayPlan] deleteWishlistItem error:', err);
      setWishlistItems(prevSnapshot);
      showToast(formatSupabaseError(err, 'Не удалось удалить хотелку'));
    }
  };

  return (
    <div className="min-h-dvh bg-slate-100">
      <div className="max-w-lg mx-auto min-h-dvh bg-slate-50 sm:shadow-xl sm:shadow-slate-200/80 sm:border-x sm:border-slate-200/70 relative">
        {publicWishlistToken && showPublicAuth && !session ? (
          <AuthScreen
            wishlistNotice
            onBackToWishlist={() => {
              clearPendingWishlistAction();
              setPendingPublicAutoSaveToken(null);
              setShowPublicAuth(false);
            }}
          />
        ) : publicWishlistToken ? (
          <GuestWishlistScreen
            shareToken={publicWishlistToken}
            session={session}
            pendingAutoSave={pendingPublicAutoSaveToken === publicWishlistToken}
            onAutoSaveHandled={() => setPendingPublicAutoSaveToken(null)}
            onOpenAuth={(autoSave) => {
              savePendingWishlistAction(publicWishlistToken, autoSave);
              setPendingPublicAutoSaveToken(
                autoSave ? publicWishlistToken : null
              );
              setShowPublicAuth(true);
            }}
            onReturnToApp={() => handleReturnFromPublicWishlist()}
            onOpenOwnerEdit={(wishlistId) =>
              handleReturnFromPublicWishlist('wishlists', wishlistId)
            }
            onSavedStateChange={(wl, saved) => {
              if (!session?.user) return;
              if (saved) {
                setSavedWishlists((prev) => {
                  if (prev.some((s) => s.wishlistId === wl.id)) return prev;
                  return [
                    {
                      id: wl.id,
                      wishlistId: wl.id,
                      userId: wl.userId ?? '',
                      title: wl.title,
                      description: wl.description,
                      shareToken: publicWishlistToken,
                      ownerName: wl.ownerName,
                      savedAt: new Date().toISOString(),
                      createdAt: new Date().toISOString(),
                    },
                    ...prev,
                  ];
                });
              } else {
                setSavedWishlists((prev) =>
                  prev.filter((s) => s.wishlistId !== wl.id)
                );
              }
            }}
            onNotify={showToast}
          />
        ) : !isSupabaseConfigured ? (
          <div className="min-h-dvh flex items-center justify-center px-5 py-10">
            <div className="w-full max-w-sm bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4 text-center">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center mx-auto">
                <Database className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-slate-900">
                  Подключите Supabase
                </h1>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Заполните <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800">VITE_SUPABASE_URL</code> и{' '}
                  <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800">VITE_SUPABASE_ANON_KEY</code> в файле{' '}
                  <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800">.env.local</code>, выполните{' '}
                  <code className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-800">supabase_schema.sql</code> и перезапустите dev-сервер.
                </p>
              </div>
            </div>
          </div>
        ) : authLoading || inviteProcessing ? (
          <div className="min-h-dvh flex flex-col items-center justify-center gap-3 text-slate-500">
            <Loader2 className="w-7 h-7 animate-spin text-slate-700" />
            <span className="text-sm font-medium">
              {inviteProcessing ? 'Подключаем к плану...' : 'Загрузка...'}
            </span>
          </div>
        ) : !session ? (
          <AuthScreen inviteNotice={hasPendingInvite} />
        ) : pendingInvitePreview ? (
          <InviteConfirmScreen
            preview={pendingInvitePreview}
            busy={inviteActionBusy}
            onAccept={handleAcceptPendingInvite}
            onDecline={handleDeclinePendingInvite}
          />
        ) : inviteError ? (
          <div className="min-h-dvh flex items-center justify-center px-5 py-10">
            <div className="w-full max-w-sm bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4 text-center">
              <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-slate-900">
                  Ссылка недействительна
                </h1>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {inviteError}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInviteError(null);
                  setSelectedListId(null);
                }}
                className="w-full py-3 rounded-2xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 active:scale-[0.99] transition-all"
              >
                На главную
              </button>
            </div>
          </div>
        ) : selectedPlan ? (
          <PlanDetailScreen
            plan={selectedPlan}
            items={items.filter((i) => i.listId === selectedPlan.id)}
            userRole={selectedPlanRole}
            isInStore={isSelectedPlanInStore}
            inStoreBusy={inStoreBusy}
            activeOtherShoppersCount={activeOtherShoppersCount}
            onToggleInStore={handleToggleInStore}
            onBack={() => setSelectedListId(null)}
            onEditPlan={handleOpenEditPlan}
            onShareClick={() => setIsShareSheetOpen(true)}
            onToggleBought={handleToggleBought}
            onCycleLargeStatus={handleCycleLargeStatus}
            onSaveItem={handleSaveItem}
            onDeleteItem={handleDeleteItem}
            onClearBought={handleClearBought}
            onNotify={(msg) => showToast(msg, 'success')}
          />
        ) : selectedWishlist ? (
          <WishlistDetailScreen
            wishlist={selectedWishlist}
            items={wishlistItems.filter(
              (i) => i.wishlistId === selectedWishlist.id
            )}
            onBack={() => setSelectedWishlistId(null)}
            onEditWishlist={(wl) => {
              setEditingWishlist(wl);
              setIsWishlistSheetOpen(true);
            }}
            onSaveItem={handleSaveWishlistItem}
            onToggleReceived={handleToggleWishlistReceived}
            onDeleteItem={handleDeleteWishlistItem}
            onNotify={showToast}
          />
        ) : activeSection === 'wishlists' ? (
          <WishlistsScreen
            wishlists={wishlists}
            savedWishlists={savedWishlists}
            wishlistItems={wishlistItems}
            activeTab={wishlistsTab}
            onTabChange={setWishlistsTab}
            shoppingCount={lists.filter((l) => !l.isArchived).length}
            userDisplayName={extractDisplayName(session.user)}
            userLogin={extractUserLogin(session.user)}
            isLoading={wishlistsLoading}
            pushStatus={pushStatus}
            pushBusy={pushBusy}
            onSelectSection={handleSelectSection}
            onTogglePush={handleTogglePush}
            onEditProfile={() => setIsProfileSheetOpen(true)}
            onSignOut={handleSignOut}
            onOpenWishlist={(id) => setSelectedWishlistId(id)}
            onOpenSavedWishlist={handleOpenSavedWishlist}
            onRemoveSavedWishlist={handleRemoveSavedWishlist}
            onCreateWishlistClick={() => {
              setEditingWishlist(null);
              setIsWishlistSheetOpen(true);
            }}
            onEditWishlist={(wl) => {
              setEditingWishlist(wl);
              setIsWishlistSheetOpen(true);
            }}
            onDeleteWishlist={handleDeleteWishlist}
          />
        ) : (
          <DashboardScreen
            lists={lists}
            items={items}
            wishlistsCount={wishlists.length + savedWishlists.length}
            onSelectSection={handleSelectSection}
            rolesByListId={rolesByListId}
            memberCountsByListId={memberCountsByListId}
            userDisplayName={extractDisplayName(session.user)}
            userLogin={extractUserLogin(session.user)}
            isLoading={dataLoading}
            pushStatus={pushStatus}
            pushBusy={pushBusy}
            onTogglePush={handleTogglePush}
            onOpenPlan={(id) => setSelectedListId(id)}
            onCreatePlanClick={handleOpenCreatePlan}
            onEditPlan={handleOpenEditPlan}
            onTogglePin={handleTogglePin}
            onToggleArchive={handleToggleArchive}
            onDeletePlan={handleDeletePlan}
            onLeavePlan={handleLeavePlan}
            onEditProfile={() => setIsProfileSheetOpen(true)}
            onSignOut={handleSignOut}
          />
        )}
      </div>

      <CreatePlanSheet
        isOpen={isPlanSheetOpen}
        onClose={() => {
          setIsPlanSheetOpen(false);
          setEditingPlan(null);
        }}
        editingPlan={editingPlan}
        onSave={handleSavePlan}
      />

      <CreateWishlistSheet
        isOpen={isWishlistSheetOpen}
        onClose={() => {
          setIsWishlistSheetOpen(false);
          setEditingWishlist(null);
        }}
        editingWishlist={editingWishlist}
        onSave={handleSaveWishlist}
      />

      {selectedPlan && session && (
        <ShareSheet
          isOpen={isShareSheetOpen}
          onClose={() => setIsShareSheetOpen(false)}
          plan={selectedPlan}
          userRole={selectedPlanRole}
          currentUserId={session.user.id}
          membersVersion={membersVersion}
          onNotify={showToast}
          onMembersChanged={handleMembersChanged}
          onLeaveList={handleLeavePlan}
        />
      )}

      {session && (
        <PasswordRecoveryModal
          isOpen={isPasswordRecoveryOpen}
          user={session.user}
          onSuccess={() => {
            setIsPasswordRecoveryOpen(false);
            if (window.location.hash.includes('type=recovery')) {
              window.history.replaceState({}, '', window.location.pathname || '/');
            }
            showToast('Пароль успешно обновлён', 'success');
          }}
          onCancel={() => {
            setIsPasswordRecoveryOpen(false);
            if (window.location.hash.includes('type=recovery')) {
              window.history.replaceState({}, '', window.location.pathname || '/');
            }
          }}
        />
      )}

      {session && (
        <ProfileSheet
          isOpen={isProfileSheetOpen}
          onClose={() => setIsProfileSheetOpen(false)}
          user={session.user}
          lists={lists}
          pushStatus={pushStatus}
          pushBusy={pushBusy}
          onTogglePush={handleTogglePush}
          onUserUpdated={(updatedUser) =>
            setSession((prev) => (prev ? { ...prev, user: updatedUser } : prev))
          }
          onNotify={showToast}
        />
      )}

      <AppUpdateBanner
        visible={hasAppUpdate}
        updating={appUpdating}
        onUpdate={handleApplyAppUpdate}
        onDismiss={handleDismissAppUpdate}
      />

      <Toast
        message={toast?.message ?? null}
        tone={toast?.tone ?? 'info'}
        onDismiss={dismissToast}
      />
    </div>
  );
}

export default App;
