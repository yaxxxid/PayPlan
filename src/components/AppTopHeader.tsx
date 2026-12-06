import type { ReactNode } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Gift,
  Loader2,
  LogOut,
  Pencil,
  ShoppingBag,
  User,
} from 'lucide-react';
import type { PushToggleStatus } from '../utils/pushNotifications';

export type AppSection = 'shopping' | 'wishlists';

interface AppTopHeaderProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  shoppingCount: number;
  wishlistsCount: number;
  userDisplayName?: string;
  userLogin?: string;
  pushStatus: PushToggleStatus;
  pushBusy?: boolean;
  onTogglePush: () => void;
  onEditProfile: () => void;
  onSignOut: () => void;
  children?: ReactNode;
}

export function AppTopHeader({
  activeSection,
  onSelectSection,
  shoppingCount,
  wishlistsCount,
  userDisplayName,
  userLogin,
  pushStatus,
  pushBusy = false,
  onTogglePush,
  onEditProfile,
  onSignOut,
  children,
}: AppTopHeaderProps) {
  const cleanLogin = userLogin?.replace(/@payplan\.app$/i, '').trim();
  const cleanDisplayName = userDisplayName?.trim();
  const headerPrimaryName = cleanDisplayName || cleanLogin;

  return (
    <header className="sticky top-0 z-20 bg-slate-50/90 backdrop-blur-md border-b border-slate-200/70 px-4 pt-5 pb-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              {activeSection === 'wishlists' ? (
                <Gift className="w-4 h-4" />
              ) : (
                <ShoppingBag className="w-4 h-4" />
              )}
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

      {/* Section navigation: Покупки / Вишлисты */}
      <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-900/[0.06]">
        <button
          type="button"
          onClick={() => onSelectSection('shopping')}
          className={`py-2 px-3 rounded-xl text-sm font-semibold transition-all inline-flex items-center justify-center gap-1.5 ${
            activeSection === 'shopping'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <ShoppingBag className="w-4 h-4" />
          <span>Покупки</span>
          <span className="text-xs font-medium text-slate-400">
            ({shoppingCount})
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('wishlists')}
          className={`py-2 px-3 rounded-xl text-sm font-semibold transition-all inline-flex items-center justify-center gap-1.5 ${
            activeSection === 'wishlists'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Gift className="w-4 h-4" />
          <span>Вишлисты</span>
          <span className="text-xs font-medium text-slate-400">
            ({wishlistsCount})
          </span>
        </button>
      </div>

      {children}
    </header>
  );
}
