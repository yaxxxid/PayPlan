import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  Flame,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Share2,
  SlidersHorizontal,
  Sparkles,
  Store,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  LARGE_STATUS_META,
  PRIORITY_FILTERS,
  PRIORITY_META,
} from '../constants';
import type {
  ItemLink,
  LargeStatus,
  ListRole,
  Priority,
  PriorityFilter,
  ShoppingItem,
  ShoppingList,
} from '../types';
import { extractDomain, formatRub } from '../utils/storage';
import { ItemFormSheet } from './ItemFormSheet';
import { PlanIconBadge } from './PlanIconBadge';

interface PlanDetailScreenProps {
  plan: ShoppingList;
  items: ShoppingItem[];
  userRole: ListRole;
  isInStore: boolean;
  inStoreBusy?: boolean;
  activeOtherShoppersCount: number;
  onToggleInStore: () => void;
  onBack: () => void;
  onEditPlan: (plan: ShoppingList) => void;
  onShareClick: () => void;
  onToggleBought: (itemId: string) => void;
  onCycleLargeStatus: (itemId: string) => void;
  onSaveItem: (data: {
    id?: string;
    title: string;
    priority: Priority;
    status?: LargeStatus;
    price?: number;
    links: ItemLink[];
    note?: string;
    isUrgent?: boolean;
  }) => void;
  onDeleteItem: (itemId: string) => void;
  onClearBought: () => void;
  onNotify?: (message: string) => void;
}

const PRIORITY_OPTIONS: Priority[] = ['today', 'planned', 'low'];

export function PlanDetailScreen({
  plan,
  items,
  userRole,
  isInStore,
  inStoreBusy = false,
  activeOtherShoppersCount,
  onToggleInStore,
  onBack,
  onEditPlan,
  onShareClick,
  onToggleBought,
  onCycleLargeStatus,
  onSaveItem,
  onDeleteItem,
  onClearBought,
  onNotify,
}: PlanDetailScreenProps) {
  const isOwner = userRole === 'owner';
  const canEdit = userRole === 'owner' || userRole === 'editor';
  const isViewer = userRole === 'viewer';
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const [isBoughtExpanded, setIsBoughtExpanded] = useState(false);

  // Quick 1-line inline add bar + optional expand to full BottomSheet
  const [isQuickInputOpen, setIsQuickInputOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickPriority, setQuickPriority] = useState<Priority>('planned');
  const [quickUrgent, setQuickUrgent] = useState(false);
  const [keyboardOffset, setKeyboardOffset] = useState(0);
  const quickInputRef = useRef<HTMLInputElement>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetDraftTitle, setSheetDraftTitle] = useState('');
  const [sheetDraftUrgent, setSheetDraftUrgent] = useState(false);
  const [editingItem, setEditingItem] = useState<ShoppingItem | null>(null);

  useEffect(() => {
    if (isQuickInputOpen) {
      requestAnimationFrame(() =>
        quickInputRef.current?.focus({ preventScroll: true })
      );
    }
  }, [isQuickInputOpen]);

  useEffect(() => {
    if (!isQuickInputOpen || typeof window === 'undefined') {
      setKeyboardOffset(0);
      return;
    }

    const updateViewportOffset = () => {
      const vv = window.visualViewport;
      if (!vv) {
        setKeyboardOffset(0);
        return;
      }
      const nextOffset = Math.max(
        0,
        Math.round(window.innerHeight - (vv.height + vv.offsetTop))
      );
      setKeyboardOffset(nextOffset);
    };

    updateViewportOffset();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateViewportOffset);
    vv?.addEventListener('scroll', updateViewportOffset);
    window.addEventListener('resize', updateViewportOffset);

    return () => {
      vv?.removeEventListener('resize', updateViewportOffset);
      vv?.removeEventListener('scroll', updateViewportOffset);
      window.removeEventListener('resize', updateViewportOffset);
    };
  }, [isQuickInputOpen]);

  useEffect(() => {
    if (!canEdit) {
      setIsQuickInputOpen(false);
      setSheetOpen(false);
      setEditingItem(null);
    }
  }, [canEdit]);

  const urgentCount = useMemo(
    () => items.filter((i) => !i.isBought && i.priority === 'today').length,
    [items]
  );

  // Filtered & sorted active items (Today always first)
  const activeItems = useMemo(() => {
    const filtered = items.filter((item) => {
      if (item.isBought) return false;
      if (priorityFilter === 'all') return true;
      return item.priority === priorityFilter;
    });

    return [...filtered].sort((a, b) => {
      const orderDiff =
        PRIORITY_META[a.priority].order - PRIORITY_META[b.priority].order;
      if (orderDiff !== 0) return orderDiff;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [items, priorityFilter]);

  const boughtItems = useMemo(
    () =>
      items
        .filter((item) => item.isBought)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [items]
  );

  const selectionBudget = useMemo(
    () =>
      activeItems.reduce(
        (sum, item) => sum + (typeof item.price === 'number' ? item.price : 0),
        0
      ),
    [activeItems]
  );

  const defaultPriorityForNew: Priority =
    priorityFilter === 'today'
      ? 'today'
      : priorityFilter === 'low'
        ? 'low'
        : 'planned';

  const handleOpenQuickInput = () => {
    setQuickPriority(defaultPriorityForNew);
    setQuickUrgent(false);
    setIsQuickInputOpen(true);
  };

  const handleSelectQuickPriority = (nextPriority: Priority) => {
    setQuickPriority(nextPriority);
    if (nextPriority !== 'today') {
      setQuickUrgent(false);
    }
  };

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickTitle.trim();
    if (!trimmed) return;
    onSaveItem({
      title: trimmed,
      priority: quickPriority,
      links: [],
      isUrgent: quickPriority === 'today' && quickUrgent,
    });
    if (priorityFilter !== 'all' && quickPriority !== priorityFilter) {
      onNotify?.(`Добавлено в «${PRIORITY_META[quickPriority].label}»`);
    }
    setQuickTitle('');
    setQuickUrgent(false);
    quickInputRef.current?.blur();
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  };

  const handleExpandToFullSheet = () => {
    setEditingItem(null);
    setSheetDraftTitle(quickTitle.trim());
    setSheetDraftUrgent(quickPriority === 'today' && quickUrgent);
    setIsQuickInputOpen(false);
    setQuickTitle('');
    setQuickUrgent(false);
    setSheetOpen(true);
  };

  const handleOpenEdit = (item: ShoppingItem) => {
    if (!canEdit) return;
    setEditingItem(item);
    setSheetDraftTitle('');
    setSheetDraftUrgent(false);
    setSheetOpen(true);
  };

  return (
    <div className="min-h-dvh flex flex-col pb-32">
      {/* Top Sticky Header */}
      <header className="sticky top-0 z-20 bg-slate-50/95 backdrop-blur-md border-b border-slate-200/80">
        <div className="px-3 pt-3 pb-2.5 grid grid-cols-[44px_1fr_44px] sm:grid-cols-[120px_1fr_120px] items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Назад к спискам"
            title="Все списки"
            className="justify-self-start inline-flex items-center justify-center sm:justify-start gap-1.5 w-10 h-10 sm:w-auto sm:h-auto sm:px-2.5 sm:py-2 rounded-xl text-sm font-semibold text-slate-700 hover:bg-slate-200/60 active:bg-slate-200 transition-colors"
          >
            <ArrowLeft className="w-5 h-5 sm:w-4 sm:h-4 shrink-0" />
            <span className="hidden sm:inline truncate">Все списки</span>
          </button>

          {isOwner ? (
            <button
              type="button"
              onClick={() => onEditPlan(plan)}
              title="Редактировать список"
              aria-label="Редактировать список"
              className="justify-self-center max-w-full flex items-center justify-center gap-1.5 min-w-0 px-2 py-1 rounded-xl hover:bg-slate-200/60 active:bg-slate-200 transition-colors"
            >
              <PlanIconBadge icon={plan.icon} color={plan.color} size="sm" />
              <h1 className="text-base font-bold text-slate-900 text-center truncate">
                {plan.title}
              </h1>
              <Pencil className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          ) : (
            <div className="justify-self-center max-w-full flex items-center justify-center gap-1.5 min-w-0 px-2 py-1">
              <PlanIconBadge icon={plan.icon} color={plan.color} size="sm" />
              <h1 className="text-base font-bold text-slate-900 text-center truncate">
                {plan.title}
              </h1>
            </div>
          )}

          <button
            type="button"
            onClick={onShareClick}
            aria-label={isOwner ? 'Поделиться списком' : 'Доступ к списку'}
            className="justify-self-end inline-flex items-center justify-center gap-1.5 w-10 h-10 sm:w-auto sm:h-auto sm:px-3 sm:py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 active:scale-[0.98] transition-all shadow-2xs"
          >
            <Share2 className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-slate-500 shrink-0" />
            <span className="hidden sm:inline truncate">
              {isOwner ? 'Поделиться' : 'Доступ'}
            </span>
          </button>
        </div>

        {/* Viewer Read-only Badge */}
        {isViewer && (
          <div className="px-3 pb-2 flex items-center justify-center">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-slate-200/80 text-slate-700 border border-slate-300/70">
              <Eye className="w-3.5 h-3.5 text-slate-500" />
              Только просмотр
            </span>
          </div>
        )}

        {/* "Я в магазине" Mode Strip (for owner & editor) */}
        {canEdit && (
          <div className="px-3 pb-2.5 flex items-center justify-between gap-2 flex-wrap">
            <button
              type="button"
              disabled={inStoreBusy}
              onClick={onToggleInStore}
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-2xl text-xs font-semibold border transition-all active:scale-[0.98] disabled:opacity-60 ${
                isInStore
                  ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm shadow-emerald-200'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {inStoreBusy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Store className="w-3.5 h-3.5" />
              )}
              <span>Я в магазине</span>
              <span
                className={`w-7 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                  isInStore
                    ? 'bg-white/25 justify-end'
                    : 'bg-slate-200 justify-start'
                }`}
              >
                <span className="w-3 h-3 rounded-full bg-white shadow-2xs" />
              </span>
            </button>

            {activeOtherShoppersCount > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                В магазине: {activeOtherShoppersCount}
              </span>
            )}
          </div>
        )}

        {/* Priority Filter Chips */}
        <div className="px-3 pb-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {PRIORITY_FILTERS.map((chip) => {
            const active = priorityFilter === chip.id;
            let activeStyle =
              'bg-slate-900 text-white border-slate-900 shadow-xs';
            if (chip.id === 'today') {
              activeStyle = PRIORITY_META.today.chipActiveClass;
            } else if (chip.id === 'planned') {
              activeStyle = PRIORITY_META.planned.chipActiveClass;
            } else if (chip.id === 'low') {
              activeStyle = PRIORITY_META.low.chipActiveClass;
            }

            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setPriorityFilter(chip.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all shrink-0 flex items-center gap-1.5 ${
                  active
                    ? activeStyle
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {chip.id === 'today' && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      active ? 'bg-white' : 'bg-rose-500'
                    }`}
                  />
                )}
                {chip.id === 'planned' && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      active ? 'bg-white' : 'bg-blue-500'
                    }`}
                  />
                )}
                {chip.id === 'low' && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      active ? 'bg-white' : 'bg-slate-400'
                    }`}
                  />
                )}
                <span>{chip.label}</span>
                {chip.id === 'today' && urgentCount > 0 && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] leading-none font-bold tabular-nums ${
                      active
                        ? 'bg-white/25 text-white'
                        : 'bg-rose-100 text-rose-700'
                    }`}
                  >
                    {urgentCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 pt-3.5 space-y-3.5">
        {selectionBudget > 0 && (
          <div className="flex items-center justify-between px-3.5 py-2 rounded-2xl bg-white border border-slate-200/80 text-xs">
            <span className="text-slate-500 font-medium">
              Бюджет в списке
            </span>
            <span className="font-bold text-slate-900 tabular-nums">
              {formatRub(selectionBudget)}
            </span>
          </div>
        )}

        {/* Active Items */}
        {activeItems.length === 0 ? (
          <div className="py-10 px-5 text-center rounded-3xl bg-white border border-dashed border-slate-200">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-2.5">
              <Sparkles className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-slate-800">
              В этой выборке пока пусто
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {canEdit
                ? 'Нажмите «+ Добавить» внизу или выберите другой фильтр приоритета'
                : 'В этой выборке пока нет покупок — попробуйте другой фильтр'}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeItems.map((item) => {
              const pMeta = PRIORITY_META[item.priority];
              const isToday = item.priority === 'today';
              const sMeta = item.status ? LARGE_STATUS_META[item.status] : null;
              const hasDetails =
                (typeof item.price === 'number' && item.price > 0) ||
                Boolean(item.note) ||
                item.links.length > 0 ||
                Boolean(item.status);

              return (
                <div
                  key={item.id}
                  onClick={canEdit ? () => handleOpenEdit(item) : undefined}
                  role={canEdit ? 'button' : undefined}
                  tabIndex={canEdit ? 0 : undefined}
                  onKeyDown={
                    canEdit
                      ? (e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleOpenEdit(item);
                          }
                        }
                      : undefined
                  }
                  className={`bg-white rounded-3xl border shadow-xs transition-all ${
                    canEdit
                      ? 'hover:shadow-md active:scale-[0.995] cursor-pointer'
                      : ''
                  } ${
                    hasDetails ? 'p-4' : 'px-3 py-2.5'
                  } ${
                    isToday
                      ? 'border-rose-200 ring-1 ring-rose-100'
                      : 'border-slate-200/80'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {/* Large Checkbox touch target (disabled for viewer) */}
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleBought(item.id);
                        }}
                        aria-label={`Отметить «${item.title}» купленным`}
                        className={`-ml-1 w-10 h-10 flex items-center justify-center rounded-2xl hover:bg-slate-100 active:scale-90 transition-all shrink-0 ${
                          hasDetails ? '-mt-1' : ''
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-lg border-2 ${
                            isToday ? 'border-rose-400' : 'border-slate-300'
                          }`}
                        />
                      </button>
                    ) : (
                      <div
                        className={`-ml-1 w-10 h-10 flex items-center justify-center shrink-0 ${
                          hasDetails ? '-mt-1' : ''
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-lg border-2 opacity-60 ${
                            isToday ? 'border-rose-300' : 'border-slate-300'
                          }`}
                        />
                      </div>
                    )}

                    <div className={`flex-1 min-w-0 ${hasDetails ? '' : 'py-1.5'}`}>
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-[15px] font-semibold text-slate-900 leading-snug break-words">
                          {item.title}
                        </h3>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {typeof item.price === 'number' && item.price > 0 && (
                            <span className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-900 text-xs font-bold tabular-nums">
                              {formatRub(item.price)}
                            </span>
                          )}
                          {!hasDetails && isToday && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200">
                              <Flame className="w-3 h-3 fill-rose-500 text-rose-500" />
                              Сегодня
                            </span>
                          )}
                          {!hasDetails && item.priority === 'planned' && (
                            <span
                              className="w-2 h-2 rounded-full bg-blue-500 mr-1"
                              title="В планах"
                            />
                          )}
                          {!hasDetails && item.priority === 'low' && (
                            <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-500">
                              Не горит
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Extended metadata row */}
                      {hasDetails && (
                        <>
                          <div className="flex items-center flex-wrap gap-1.5 mt-2">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border ${pMeta.badgeClass}`}
                            >
                              {isToday ? (
                                <Flame className="w-3 h-3 fill-rose-500 text-rose-500" />
                              ) : (
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${pMeta.dotClass}`}
                                />
                              )}
                              {pMeta.label}
                            </span>

                            {sMeta &&
                              (canEdit ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onCycleLargeStatus(item.id);
                                  }}
                                  title="Нажмите, чтобы сменить статус"
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-transform active:scale-95 ${sMeta.badgeClass}`}
                                >
                                  {sMeta.label}
                                </button>
                              ) : (
                                <span
                                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${sMeta.badgeClass}`}
                                >
                                  {sMeta.label}
                                </span>
                              ))}
                          </div>

                          {item.note && (
                            <p className="mt-2.5 text-xs text-slate-600 leading-relaxed bg-slate-50 rounded-2xl px-3 py-2 border border-slate-100">
                              {item.note}
                            </p>
                          )}

                          {item.links.length > 0 && (
                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                              {item.links.map((link) => (
                                <a
                                  key={link.id}
                                  href={link.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-medium transition-colors max-w-full"
                                >
                                  <ExternalLink className="w-3 h-3 shrink-0" />
                                  <span className="truncate">
                                    {link.label || extractDomain(link.url)}
                                  </span>
                                </a>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Collapsed "Куплено" section */}
        {boughtItems.length > 0 && (
          <section className="pt-2">
            <div className="bg-slate-200/55 rounded-3xl border border-slate-200/80 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3">
                <button
                  type="button"
                  onClick={() => setIsBoughtExpanded((prev) => !prev)}
                  className="flex-1 flex items-center gap-2 text-left text-sm font-semibold text-slate-600 hover:text-slate-900"
                >
                  {isBoughtExpanded ? (
                    <ChevronDown className="w-4 h-4 text-slate-500" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-500" />
                  )}
                  <span>Куплено ({boughtItems.length})</span>
                </button>

                {canEdit && (
                  <button
                    type="button"
                    onClick={onClearBought}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold text-slate-500 hover:text-rose-600 hover:bg-white/80 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Очистить
                  </button>
                )}
              </div>

              {isBoughtExpanded && (
                <div className="px-2 pb-2 space-y-1.5">
                  {boughtItems.map((item) => (
                    <div
                      key={item.id}
                      onClick={canEdit ? () => handleOpenEdit(item) : undefined}
                      role={canEdit ? 'button' : undefined}
                      tabIndex={canEdit ? 0 : undefined}
                      onKeyDown={
                        canEdit
                          ? (e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleOpenEdit(item);
                              }
                            }
                          : undefined
                      }
                      className={`flex items-center justify-between gap-2 bg-white/80 rounded-2xl px-3 py-2.5 border border-slate-200/60 transition-colors ${
                        canEdit ? 'hover:bg-white cursor-pointer' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-5 h-5 rounded-md bg-emerald-500 text-white flex items-center justify-center shrink-0">
                          <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm text-slate-500 line-through truncate">
                            {item.title}
                          </p>
                          {typeof item.price === 'number' && item.price > 0 && (
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {formatRub(item.price)}
                            </p>
                          )}
                        </div>
                      </div>

                      {canEdit && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleBought(item.id);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold shrink-0 transition-colors"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Вернуть
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Bottom Smart '+' Action OR Quick Inline Input (hidden for viewer) */}
      {canEdit && (
        <div
          className="fixed bottom-0 inset-x-0 z-30 pointer-events-none"
          style={isQuickInputOpen ? { bottom: `${keyboardOffset}px` } : undefined}
        >
          <div
            className={`max-w-lg mx-auto px-2.5 sm:px-4 pt-3 bg-gradient-to-t from-slate-100 via-slate-100/95 to-transparent ${
              isQuickInputOpen && keyboardOffset > 0 ? 'pb-2' : 'pb-5'
            }`}
          >
            {isQuickInputOpen ? (
              <form
                autoComplete="off"
                onSubmit={handleQuickSubmit}
                className="pointer-events-auto bg-white rounded-3xl p-2.5 sm:p-3 border border-slate-200 shadow-2xl shadow-slate-900/15 space-y-2.5 animate-slide-up"
              >
                <div className="flex items-center gap-2">
                  <input
                    id="quick-add-item"
                    name="quick-add-item"
                    ref={quickInputRef}
                    type="text"
                    autoComplete="off"
                    autoCorrect="on"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    enterKeyHint="done"
                    value={quickTitle}
                    onChange={(e) => setQuickTitle(e.target.value)}
                    placeholder="Что нужно купить..."
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={handleExpandToFullSheet}
                    title="Цена, ссылки, заметка, статус"
                    aria-label="Добавить с ценой, ссылками и заметкой"
                    className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0 hover:bg-slate-200 transition-colors"
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                  </button>
                  <button
                    type="submit"
                    disabled={!quickTitle.trim()}
                    aria-label="Добавить"
                    className="w-10 h-10 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0 hover:bg-slate-800 disabled:opacity-35 transition-all"
                  >
                    <ArrowUp className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsQuickInputOpen(false)}
                    aria-label="Закрыть ввод"
                    className="w-10 h-10 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center shrink-0 hover:bg-slate-200 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-1 sm:gap-1.5 flex-nowrap overflow-x-auto no-scrollbar">
                  {PRIORITY_OPTIONS.map((p) => {
                    const meta = PRIORITY_META[p];
                    const active = quickPriority === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => handleSelectQuickPriority(p)}
                        className={`flex-1 min-w-fit py-1.5 px-1.5 sm:px-2.5 rounded-xl text-[11px] sm:text-xs font-semibold border transition-all flex items-center justify-center gap-1 whitespace-nowrap shrink-0 ${
                          active
                            ? meta.chipActiveClass
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                            active ? 'bg-white' : meta.dotClass
                          }`}
                        />
                        <span>{meta.label}</span>
                      </button>
                    );
                  })}

                  {quickPriority === 'today' && (
                    <button
                      type="button"
                      onClick={() => setQuickUrgent((prev) => !prev)}
                      title="Мгновенный пуш участникам (минуя очередь)"
                      aria-label="Срочно"
                      className={`py-1.5 px-1.5 sm:px-2.5 rounded-xl text-[11px] sm:text-xs font-semibold border transition-all flex items-center justify-center gap-0.5 sm:gap-1 whitespace-nowrap shrink-0 ${
                        quickUrgent
                          ? 'bg-amber-500 text-white border-amber-500 shadow-sm shadow-amber-200'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <Zap
                        className={`w-3.5 h-3.5 shrink-0 ${
                          quickUrgent ? 'fill-white' : 'text-amber-500'
                        }`}
                      />
                      <span>Срочно</span>
                    </button>
                  )}
                </div>
              </form>
            ) : (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleOpenQuickInput}
                  aria-label="Добавить покупку"
                  className="pointer-events-auto h-14 px-5 rounded-full bg-slate-900 text-white font-semibold text-sm shadow-xl shadow-slate-900/25 hover:bg-slate-800 active:scale-95 transition-all flex items-center gap-2"
                >
                  <Plus className="w-5 h-5" />
                  <span>Добавить</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Bottom Sheet for rich item creation & editing */}
      {canEdit && (
        <ItemFormSheet
          isOpen={sheetOpen}
          onClose={() => {
            setSheetOpen(false);
            setEditingItem(null);
            setSheetDraftTitle('');
            setSheetDraftUrgent(false);
          }}
          defaultPriority={quickPriority || defaultPriorityForNew}
          initialDraftTitle={sheetDraftTitle}
          initialUrgent={sheetDraftUrgent}
          editingItem={editingItem}
          onSave={(data) => {
            onSaveItem(data);
            if (
              !data.id &&
              priorityFilter !== 'all' &&
              data.priority !== priorityFilter
            ) {
              onNotify?.(`Добавлено в «${PRIORITY_META[data.priority].label}»`);
            }
          }}
          onDelete={onDeleteItem}
        />
      )}
    </div>
  );
}
