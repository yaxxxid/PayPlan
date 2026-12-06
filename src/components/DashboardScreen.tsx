import { useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Bell,
  BellOff,
  BellRing,
  ChevronRight,
  Flame,
  Loader2,
  LogOut,
  Pencil,
  Pin,
  Plus,
  ShoppingBag,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { PLAN_COLORS } from '../constants';
import type { ListRole, ShoppingItem, ShoppingList } from '../types';
import type { PushToggleStatus } from '../utils/pushNotifications';
import { formatRub } from '../utils/storage';
import { PlanIconBadge } from './PlanIconBadge';

interface DashboardScreenProps {
  lists: ShoppingList[];
  items: ShoppingItem[];
  rolesByListId?: Record<string, ListRole>;
  memberCountsByListId?: Record<string, number>;
  userDisplayName?: string;
  userLogin?: string;
  isLoading?: boolean;
  pushStatus: PushToggleStatus;
  pushBusy?: boolean;
  onTogglePush: () => void;
  onOpenPlan: (listId: string) => void;
  onCreatePlanClick: () => void;
  onEditPlan: (plan: ShoppingList) => void;
  onTogglePin: (listId: string) => void;
  onToggleArchive: (listId: string) => void;
  onDeletePlan: (listId: string) => void;
  onEditProfile: () => void;
  onSignOut: () => void;
}

export function DashboardScreen({
  lists,
  items,
  rolesByListId = {},
  memberCountsByListId = {},
  userDisplayName,
  userLogin,
  isLoading = false,
  pushStatus,
  pushBusy = false,
  onTogglePush,
  onOpenPlan,
  onCreatePlanClick,
  onEditPlan,
  onTogglePin,
  onToggleArchive,
  onDeletePlan,
  onEditProfile,
  onSignOut,
}: DashboardScreenProps) {
  const cleanLogin = userLogin?.replace(/@payplan\.app$/i, '').trim();
  const cleanDisplayName = userDisplayName?.trim();
  const headerPrimaryName = cleanDisplayName || cleanLogin;
  const [viewMode, setViewMode] = useState<'active' | 'archive'>('active');

  const counts = useMemo(() => {
    const active = lists.filter((l) => !l.isArchived).length;
    const archive = lists.filter((l) => l.isArchived).length;
    return { active, archive };
  }, [lists]);

  const visibleLists = useMemo(() => {
    const filtered = lists.filter((l) =>
      viewMode === 'active' ? !l.isArchived : l.isArchived
    );
    return [...filtered].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
  }, [lists, viewMode]);

  const statsByList = useMemo(() => {
    const map = new Map<
      string,
      {
        total: number;
        bought: number;
        todayCount: number;
        totalBudget: number;
        hasPrices: boolean;
      }
    >();

    for (const list of lists) {
      map.set(list.id, {
        total: 0,
        bought: 0,
        todayCount: 0,
        totalBudget: 0,
        hasPrices: false,
      });
    }

    for (const item of items) {
      const stat = map.get(item.listId);
      if (!stat) continue;
      stat.total += 1;
      if (item.isBought) {
        stat.bought += 1;
      } else if (item.priority === 'today') {
        stat.todayCount += 1;
      }
      if (typeof item.price === 'number' && item.price > 0) {
        stat.totalBudget += item.price;
        stat.hasPrices = true;
      }
    }

    return map;
  }, [lists, items]);

  return (
    <div className="min-h-dvh flex flex-col pb-28">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-slate-50/90 backdrop-blur-md border-b border-slate-200/70 px-4 pt-5 pb-3.5">
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="w-7 h-7 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
                <ShoppingBag className="w-4 h-4" />
              </span>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">
                Незабудь
              </h1>
            </div>
            <button
              type="button"
              onClick={onEditProfile}
              title="Редактировать профиль"
              className="mt-1 -ml-1.5 px-1.5 py-0.5 rounded-lg inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 active:bg-slate-200 transition-colors max-w-full"
            >
              <span className="truncate font-medium">
                {headerPrimaryName || 'Совместный планировщик покупок'}
              </span>
              <Pencil className="w-3 h-3 text-slate-400 shrink-0" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {pushStatus !== 'unsupported' && (
              <button
                type="button"
                disabled={pushBusy}
                onClick={onTogglePush}
                title={
                  pushStatus === 'enabled'
                    ? 'Уведомления включены (нажмите, чтобы выключить)'
                    : pushStatus === 'blocked'
                      ? 'Уведомления заблокированы в браузере'
                      : 'Уведомления выключены (нажмите, чтобы включить)'
                }
                aria-label={
                  pushStatus === 'enabled'
                    ? 'Уведомления включены'
                    : pushStatus === 'blocked'
                      ? 'Уведомления заблокированы в браузере'
                      : 'Включить уведомления'
                }
                className={`w-9 h-9 rounded-xl border transition-all flex items-center justify-center shadow-2xs active:scale-[0.98] disabled:opacity-60 ${
                  pushStatus === 'enabled'
                    ? 'bg-blue-50 border-blue-200 text-blue-600 hover:bg-blue-100'
                    : pushStatus === 'blocked'
                      ? 'bg-amber-50 border-amber-200 text-amber-600 hover:bg-amber-100'
                      : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {pushBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : pushStatus === 'enabled' ? (
                  <BellRing className="w-4 h-4" />
                ) : pushStatus === 'blocked' ? (
                  <BellOff className="w-4 h-4" />
                ) : (
                  <Bell className="w-4 h-4" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={onEditProfile}
              title="Профиль"
              aria-label="Редактировать профиль"
              className="w-9 h-9 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900 active:scale-[0.98] transition-all flex items-center justify-center shadow-2xs"
            >
              <User className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 hover:text-slate-900 active:scale-[0.98] transition-all shrink-0 shadow-2xs"
            >
              <LogOut className="w-3.5 h-3.5 text-slate-500" />
              <span>Выйти</span>
            </button>
          </div>
        </div>

        {/* Active / Archive Switch */}
        <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-200/75">
          <button
            type="button"
            onClick={() => setViewMode('active')}
            className={`py-2 px-3 rounded-xl text-sm font-semibold transition-all ${
              viewMode === 'active'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Активные ({counts.active})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('archive')}
            className={`py-2 px-3 rounded-xl text-sm font-semibold transition-all ${
              viewMode === 'archive'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Архив ({counts.archive})
          </button>
        </div>
      </header>

      {/* Plans List */}
      <main className="flex-1 px-4 pt-4 space-y-3">
        {isLoading && lists.length === 0 ? (
          <div className="space-y-3">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="bg-white rounded-3xl p-4 border border-slate-200/80 animate-pulse space-y-4"
              >
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-2xl bg-slate-200" />
                  <div className="space-y-2 flex-1">
                    <div className="h-4 w-32 bg-slate-200 rounded-lg" />
                    <div className="h-3 w-20 bg-slate-100 rounded-lg" />
                  </div>
                </div>
                <div className="h-1.5 w-full bg-slate-100 rounded-full" />
              </div>
            ))}
          </div>
        ) : visibleLists.length === 0 ? (
          <div className="mt-10 text-center px-6 py-10 rounded-3xl bg-white border border-dashed border-slate-200">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              {viewMode === 'archive' ? (
                <Archive className="w-6 h-6" />
              ) : (
                <ShoppingBag className="w-6 h-6" />
              )}
            </div>
            <p className="text-base font-semibold text-slate-800">
              {viewMode === 'archive'
                ? 'В архиве пока пусто'
                : 'Нет активных планов'}
            </p>
            <p className="text-sm text-slate-500 mt-1">
              {viewMode === 'archive'
                ? 'Завершенные или отложенные планы можно перенести сюда'
                : 'Создайте первый план, чтобы разложить покупки по полочкам'}
            </p>
          </div>
        ) : (
          visibleLists.map((list) => {
            const stat = statsByList.get(list.id) ?? {
              total: 0,
              bought: 0,
              todayCount: 0,
              totalBudget: 0,
              hasPrices: false,
            };
            const progressPct =
              stat.total > 0 ? Math.round((stat.bought / stat.total) * 100) : 0;
            const palette = PLAN_COLORS[list.color] ?? PLAN_COLORS.blue;
            const role: ListRole = rolesByListId[list.id] ?? 'owner';
            const isOwner = role === 'owner';
            const membersCount = memberCountsByListId[list.id] ?? 1;
            const isShared = membersCount > 1 || !isOwner;

            return (
              <div
                key={list.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenPlan(list.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenPlan(list.id);
                  }
                }}
                className="group relative bg-white rounded-3xl p-4 border border-slate-200/80 shadow-xs hover:shadow-md hover:border-slate-300 active:scale-[0.99] transition-all cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <PlanIconBadge icon={list.icon} color={list.color} size="lg" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {list.isPinned && (
                          <Pin className="w-3.5 h-3.5 text-blue-600 fill-blue-600 shrink-0" />
                        )}
                        <h2 className="text-base font-bold text-slate-900 truncate">
                          {list.title}
                        </h2>
                      </div>

                      <div className="flex items-center flex-wrap gap-1.5 mt-1.5">
                        {stat.todayCount > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 whitespace-nowrap">
                            <Flame className="w-3 h-3 fill-rose-500 text-rose-500 shrink-0" />
                            Сегодня: {stat.todayCount}
                          </span>
                        )}
                        {stat.hasPrices && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 whitespace-nowrap">
                            {formatRub(stat.totalBudget)}
                          </span>
                        )}
                        {isShared && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
                            <Users className="w-3 h-3 shrink-0" />
                            {role === 'viewer'
                              ? 'Только просмотр'
                              : role === 'editor'
                                ? 'Редактор'
                                : `Совместный · ${membersCount}`}
                          </span>
                        )}
                        {stat.total === 0 && (
                          <span className="text-xs text-slate-400">
                            Пока нет товаров
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Quick card actions (owner only) */}
                  {isOwner && (
                    <div
                      className="flex items-center gap-1 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onEditPlan(list)}
                        title="Редактировать план"
                        aria-label="Редактировать план"
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>

                      {viewMode === 'active' && (
                        <button
                          type="button"
                          onClick={() => onTogglePin(list.id)}
                          title={list.isPinned ? 'Открепить' : 'Закрепить сверху'}
                          aria-label={list.isPinned ? 'Открепить' : 'Закрепить сверху'}
                          className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors ${
                            list.isPinned
                              ? 'text-blue-600 bg-blue-50 hover:bg-blue-100'
                              : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <Pin
                            className={`w-4 h-4 ${list.isPinned ? 'fill-blue-600' : ''}`}
                          />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onToggleArchive(list.id)}
                        title={list.isArchived ? 'Вернуть из архива' : 'В архив'}
                        aria-label={list.isArchived ? 'Вернуть из архива' : 'В архив'}
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                      >
                        {list.isArchived ? (
                          <ArchiveRestore className="w-4 h-4" />
                        ) : (
                          <Archive className="w-4 h-4" />
                        )}
                      </button>

                      {list.isArchived && (
                        <button
                          type="button"
                          onClick={() => onDeletePlan(list.id)}
                          title="Удалить навсегда"
                          aria-label="Удалить навсегда"
                          className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Progress row */}
                <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-3">
                  <div className="flex-1">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-500 font-medium">
                        Прогресс покупок
                      </span>
                      <span className="font-semibold text-slate-700 tabular-nums">
                        {stat.bought} / {stat.total}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${palette.accentBar}`}
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-500 shrink-0 transition-colors" />
                </div>
              </div>
            );
          })
        )}
      </main>

      {/* Bottom Sticky Action (Thumb-friendly) */}
      <div className="fixed bottom-0 inset-x-0 z-30 pointer-events-none">
        <div className="max-w-lg mx-auto px-4 pb-5 pt-3 bg-gradient-to-t from-slate-100 via-slate-100/95 to-transparent">
          <button
            type="button"
            onClick={onCreatePlanClick}
            className="pointer-events-auto w-full py-3.5 px-5 rounded-2xl bg-slate-900 text-white font-semibold text-base shadow-xl shadow-slate-900/20 hover:bg-slate-800 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
          >
            <Plus className="w-5 h-5" />
            Новый план
          </button>
        </div>
      </div>
    </div>
  );
}
