import { Loader2, RefreshCw, X } from 'lucide-react';

interface AppUpdateBannerProps {
  visible: boolean;
  updating: boolean;
  onUpdate: () => void;
  onDismiss: () => void;
}

export function AppUpdateBanner({
  visible,
  updating,
  onUpdate,
  onDismiss,
}: AppUpdateBannerProps) {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-3 inset-x-0 z-50 px-3 flex justify-center pointer-events-none"
    >
      <div className="w-full max-w-md pointer-events-auto animate-fade-in bg-slate-900 text-white rounded-2xl shadow-xl border border-slate-700/70 px-3.5 py-3 flex items-center gap-3">
        <span className="w-9 h-9 rounded-xl bg-blue-500/20 text-blue-300 flex items-center justify-center shrink-0">
          <RefreshCw className={`w-4 h-4 ${updating ? 'animate-spin' : ''}`} />
        </span>

        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">
            Доступно обновление
          </p>
          <p className="text-xs text-slate-300 mt-0.5 leading-snug">
            Вышла новая версия «Незабудь». Обновите приложение.
          </p>
        </div>

        <button
          type="button"
          disabled={updating}
          onClick={onUpdate}
          className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 active:scale-[0.98] text-xs font-semibold text-white shrink-0 inline-flex items-center gap-1.5 transition-all disabled:opacity-70"
        >
          {updating ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Обновление…</span>
            </>
          ) : (
            <span>Обновить</span>
          )}
        </button>

        <button
          type="button"
          disabled={updating}
          onClick={onDismiss}
          aria-label="Скрыть уведомление об обновлении"
          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0 disabled:opacity-50"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
