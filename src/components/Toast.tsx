import { CheckCircle2, Info } from 'lucide-react';

interface ToastProps {
  message: string | null;
  tone?: 'info' | 'success';
}

export function Toast({ message, tone = 'info' }: ToastProps) {
  if (!message) return null;

  return (
    <div className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 pointer-events-none w-[calc(100%-2rem)] max-w-sm animate-toast-in">
      <div className="bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-sm font-medium">
        {tone === 'success' ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        ) : (
          <Info className="w-4 h-4 text-blue-400 shrink-0" />
        )}
        <span className="leading-snug">{message}</span>
      </div>
    </div>
  );
}
