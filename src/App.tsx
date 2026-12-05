import { useCallback, useEffect, useRef, useState } from 'react';
import { CreatePlanSheet } from './components/CreatePlanSheet';
import { DashboardScreen } from './components/DashboardScreen';
import { PlanDetailScreen } from './components/PlanDetailScreen';
import { Toast } from './components/Toast';
import type {
  AppState,
  ItemLink,
  LargeStatus,
  PlanColor,
  PlanIcon,
  Priority,
  ShoppingItem,
  ShoppingList,
} from './types';
import { createId, loadAppState, saveAppState } from './utils/storage';

const STATUS_CYCLE: Record<LargeStatus, LargeStatus> = {
  research: 'saving',
  saving: 'ready',
  ready: 'research',
};

export function App() {
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [selectedListId, setSelectedListId] = useState<string | null>(null);
  const [isPlanSheetOpen, setIsPlanSheetOpen] = useState(false);

  const [toast, setToast] = useState<{
    message: string;
    tone: 'info' | 'success';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    saveAppState(state);
  }, [state]);

  const showToast = useCallback(
    (message: string, tone: 'info' | 'success' = 'info') => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ message, tone });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 2600);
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

  const selectedPlan =
    selectedListId !== null
      ? state.lists.find((l) => l.id === selectedListId) ?? null
      : null;

  const handleCreatePlan = (data: {
    title: string;
    color: PlanColor;
    icon: PlanIcon;
    isPinned: boolean;
  }) => {
    const newPlan: ShoppingList = {
      id: createId('list'),
      title: data.title,
      color: data.color,
      icon: data.icon,
      isPinned: data.isPinned,
      isArchived: false,
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      lists: [newPlan, ...prev.lists],
    }));
    showToast(`План «${data.title}» создан`, 'success');
  };

  const handleTogglePin = (listId: string) => {
    setState((prev) => ({
      ...prev,
      lists: prev.lists.map((l) =>
        l.id === listId ? { ...l, isPinned: !l.isPinned } : l
      ),
    }));
  };

  const handleToggleArchive = (listId: string) => {
    const target = state.lists.find((l) => l.id === listId);
    setState((prev) => ({
      ...prev,
      lists: prev.lists.map((l) =>
        l.id === listId
          ? {
              ...l,
              isArchived: !l.isArchived,
              isPinned: !l.isArchived ? false : l.isPinned,
            }
          : l
      ),
    }));
    if (target) {
      showToast(
        target.isArchived
          ? `План «${target.title}» восстановлен`
          : `План «${target.title}» перенесен в архив`
      );
    }
  };

  const handleDeletePlan = (listId: string) => {
    const target = state.lists.find((l) => l.id === listId);
    setState((prev) => ({
      lists: prev.lists.filter((l) => l.id !== listId),
      items: prev.items.filter((i) => i.listId !== listId),
    }));
    if (selectedListId === listId) {
      setSelectedListId(null);
    }
    if (target) {
      showToast(`План «${target.title}» удален`);
    }
  };

  const handleToggleBought = (itemId: string) => {
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === itemId ? { ...item, isBought: !item.isBought } : item
      ),
    }));
  };

  const handleCycleLargeStatus = (itemId: string) => {
    setState((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        if (item.id !== itemId || !item.status) return item;
        return { ...item, status: STATUS_CYCLE[item.status] };
      }),
    }));
  };

  const handleSaveItem = (data: {
    id?: string;
    title: string;
    priority: Priority;
    status?: LargeStatus;
    price?: number;
    links: ItemLink[];
    note?: string;
  }) => {
    if (!selectedListId) return;

    if (data.id) {
      setState((prev) => ({
        ...prev,
        items: prev.items.map((item) =>
          item.id === data.id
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
        ),
      }));
      showToast('Изменения сохранены', 'success');
    } else {
      const newItem: ShoppingItem = {
        id: createId('item'),
        listId: selectedListId,
        title: data.title,
        priority: data.priority,
        status: data.status,
        price: data.price,
        links: data.links,
        note: data.note,
        isBought: false,
        createdAt: new Date().toISOString(),
      };
      setState((prev) => ({
        ...prev,
        items: [newItem, ...prev.items],
      }));
    }
  };

  const handleDeleteItem = (itemId: string) => {
    setState((prev) => ({
      ...prev,
      items: prev.items.filter((i) => i.id !== itemId),
    }));
    showToast('Покупка удалена');
  };

  const handleClearBought = () => {
    if (!selectedListId) return;
    setState((prev) => ({
      ...prev,
      items: prev.items.filter(
        (i) => !(i.listId === selectedListId && i.isBought)
      ),
    }));
    showToast('Купленные товары очищены');
  };

  return (
    <div className="min-h-dvh bg-slate-100">
      <div className="max-w-lg mx-auto min-h-dvh bg-slate-50 sm:shadow-xl sm:shadow-slate-200/80 sm:border-x sm:border-slate-200/70 relative">
        {selectedPlan ? (
          <PlanDetailScreen
            plan={selectedPlan}
            items={state.items.filter((i) => i.listId === selectedPlan.id)}
            onBack={() => setSelectedListId(null)}
            onShareClick={() => showToast('Доступно на следующем этапе')}
            onToggleBought={handleToggleBought}
            onCycleLargeStatus={handleCycleLargeStatus}
            onSaveItem={handleSaveItem}
            onDeleteItem={handleDeleteItem}
            onClearBought={handleClearBought}
          />
        ) : (
          <DashboardScreen
            lists={state.lists}
            items={state.items}
            onOpenPlan={(id) => setSelectedListId(id)}
            onCreatePlanClick={() => setIsPlanSheetOpen(true)}
            onTogglePin={handleTogglePin}
            onToggleArchive={handleToggleArchive}
            onDeletePlan={handleDeletePlan}
          />
        )}
      </div>

      <CreatePlanSheet
        isOpen={isPlanSheetOpen}
        onClose={() => setIsPlanSheetOpen(false)}
        onSave={handleCreatePlan}
      />

      <Toast message={toast?.message ?? null} tone={toast?.tone ?? 'info'} />
    </div>
  );
}

export default App;
