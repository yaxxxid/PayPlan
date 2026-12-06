import { useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { Database, Loader2 } from 'lucide-react';
import { AuthScreen } from './components/AuthScreen';
import { CreatePlanSheet } from './components/CreatePlanSheet';
import { DashboardScreen } from './components/DashboardScreen';
import { PlanDetailScreen } from './components/PlanDetailScreen';
import { Toast } from './components/Toast';
import {
  clearBoughtItemsInDb,
  createItemInDb,
  createListInDb,
  deleteItemInDb,
  deleteListInDb,
  fetchWorkspaceData,
  mapItemRow,
  mapListRow,
  updateItemInDb,
  updateListInDb,
  type DbItemRow,
  type DbListRow,
} from './lib/payplanApi';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import type {
  ItemLink,
  LargeStatus,
  PlanColor,
  PlanIcon,
  Priority,
  ShoppingItem,
  ShoppingList,
} from './types';

const STATUS_CYCLE: Record<LargeStatus, LargeStatus> = {
  research: 'saving',
  saving: 'ready',
  ready: 'research',
};

function getDisplayLogin(session: Session): string | undefined {
  const metaUsername = session.user.user_metadata?.username;
  if (typeof metaUsername === 'string' && metaUsername.trim()) {
    return metaUsername.trim();
  }
  const email = session.user.email;
  if (!email) return undefined;
  return email.replace(/@payplan\.app$/i, '');
}

function formatSupabaseError(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err) {
    const msg = String((err as { message: unknown }).message ?? '').trim();
    if (msg) return `${fallback}: ${msg}`;
  }
  return fallback;
}

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);

  const [lists, setLists] = useState<ShoppingList[]>([]);
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [isPlanSheetOpen, setIsPlanSheetOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<ShoppingList | null>(null);

  const [toast, setToast] = useState<{
    message: string;
    tone: 'info' | 'success';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback(
    (message: string, tone: 'info' | 'success' = 'info') => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ message, tone });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 5000);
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

  // Auth lifecycle
  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (!nextSession) {
        setLists([]);
        setItems([]);
        setSelectedListId(null);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Data loading + Realtime subscription
  useEffect(() => {
    const client = supabase;
    const userId = session?.user?.id;
    if (!client || !userId) return;

    let cancelled = false;
    setDataLoading(true);

    fetchWorkspaceData(client)
      .then((data) => {
        if (cancelled) return;
        setLists(data.lists);
        setItems(data.items);
      })
      .catch((err) => {
        console.error('[PayPlan] fetchWorkspaceData error:', err);
        if (!cancelled) {
          showToast(
            formatSupabaseError(err, 'Не удалось загрузить данные из Supabase')
          );
        }
      })
      .finally(() => {
        if (!cancelled) setDataLoading(false);
      });

    const channel = client
      .channel(`payplan-realtime-${userId}`)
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
      .subscribe();

    return () => {
      cancelled = true;
      client.removeChannel(channel);
    };
  }, [session?.user?.id, showToast]);

  const selectedPlan =
    selectedListId !== null
      ? lists.find((l) => l.id === selectedListId) ?? null
      : null;

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSelectedListId(null);
  };

  const handleOpenCreatePlan = () => {
    setEditingPlan(null);
    setIsPlanSheetOpen(true);
  };

  const handleOpenEditPlan = (plan: ShoppingList) => {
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
      showToast(`План «${data.title}» создан`, 'success');
    } catch (err) {
      console.error('[PayPlan] createListInDb error:', err);
      showToast(formatSupabaseError(err, 'Не удалось создать план'));
    }
  };

  const handleTogglePin = async (listId: string) => {
    if (!supabase) return;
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
    if (!supabase) return;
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
    if (!supabase) return;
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

  const handleToggleBought = async (itemId: string) => {
    if (!supabase) return;
    const target = items.find((i) => i.id === itemId);
    if (!target) return;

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
  }) => {
    if (!supabase || !selectedListId) return;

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
    } catch (err) {
      console.error('[PayPlan] createItem error:', err);
      showToast(formatSupabaseError(err, 'Не удалось добавить покупку'));
    }
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!supabase) return;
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

  return (
    <div className="min-h-dvh bg-slate-100">
      <div className="max-w-lg mx-auto min-h-dvh bg-slate-50 sm:shadow-xl sm:shadow-slate-200/80 sm:border-x sm:border-slate-200/70 relative">
        {!isSupabaseConfigured ? (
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
        ) : authLoading ? (
          <div className="min-h-dvh flex flex-col items-center justify-center gap-3 text-slate-500">
            <Loader2 className="w-7 h-7 animate-spin text-slate-700" />
            <span className="text-sm font-medium">Загрузка...</span>
          </div>
        ) : !session ? (
          <AuthScreen />
        ) : selectedPlan ? (
          <PlanDetailScreen
            plan={selectedPlan}
            items={items.filter((i) => i.listId === selectedPlan.id)}
            onBack={() => setSelectedListId(null)}
            onEditPlan={handleOpenEditPlan}
            onShareClick={() => showToast('Доступно на следующем этапе')}
            onToggleBought={handleToggleBought}
            onCycleLargeStatus={handleCycleLargeStatus}
            onSaveItem={handleSaveItem}
            onDeleteItem={handleDeleteItem}
            onClearBought={handleClearBought}
            onNotify={(msg) => showToast(msg, 'success')}
          />
        ) : (
          <DashboardScreen
            lists={lists}
            items={items}
            userLogin={getDisplayLogin(session)}
            isLoading={dataLoading}
            onOpenPlan={(id) => setSelectedListId(id)}
            onCreatePlanClick={handleOpenCreatePlan}
            onEditPlan={handleOpenEditPlan}
            onTogglePin={handleTogglePin}
            onToggleArchive={handleToggleArchive}
            onDeletePlan={handleDeletePlan}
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

      <Toast message={toast?.message ?? null} tone={toast?.tone ?? 'info'} />
    </div>
  );
}

export default App;
