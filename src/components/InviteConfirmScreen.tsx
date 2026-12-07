import { Check, Eye, Link2, Loader2, Pencil, Users, X } from 'lucide-react';
import type { InvitePreview } from '../types';

interface InviteConfirmScreenProps {
  preview: InvitePreview;
  busy?: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

export function InviteConfirmScreen({
  preview,
  busy = false,
  onAccept,
  onDecline,
}: InviteConfirmScreenProps) {
  return (
    <div className="min-h-dvh flex items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm space-y-5 text-center">
        <div className="w-14 h-14 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto">
          <Users className="w-7 h-7" />
        </div>

        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-[11px] font-semibold">
            <Link2 className="w-3 h-3" />
            <span>Приглашение в список покупок</span>
          </span>

          <h1 className="text-xl font-bold text-slate-900 leading-snug break-words">
            {preview.listTitle}
          </h1>

          {preview.inviterName && (
            <p className="text-sm text-slate-600">
              Пригласил(а):{' '}
              <span className="font-semibold text-slate-900">
                {preview.inviterName}
              </span>
            </p>
          )}

          <div className="pt-1 flex items-center justify-center">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                preview.role === 'editor'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-blue-50 text-blue-700 border-blue-200'
              }`}
            >
              {preview.role === 'editor' ? (
                <>
                  <Pencil className="w-3.5 h-3.5" />
                  <span>Права: Редактор</span>
                </>
              ) : (
                <>
                  <Eye className="w-3.5 h-3.5" />
                  <span>Права: Только просмотр</span>
                </>
              )}
            </span>
          </div>
        </div>

        {preview.alreadyMember ? (
          <div className="space-y-2.5">
            <p className="text-xs text-slate-500">
              Вы уже являетесь участником этого списка.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={onAccept}
              className="w-full py-3.5 rounded-2xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Открыть список</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={onDecline}
              className="w-full py-3 rounded-2xl bg-slate-100 text-slate-700 text-sm font-semibold hover:bg-slate-200 transition-all disabled:opacity-50"
            >
              На главную
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={onAccept}
              className="w-full py-3.5 rounded-2xl bg-slate-900 text-white text-sm font-semibold shadow-lg shadow-slate-900/15 hover:bg-slate-800 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              <span>Присоединиться</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={onDecline}
              className="w-full py-3 rounded-2xl bg-slate-100 text-slate-700 text-sm font-semibold hover:bg-slate-200 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <X className="w-4 h-4" />
              <span>Отказаться</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
