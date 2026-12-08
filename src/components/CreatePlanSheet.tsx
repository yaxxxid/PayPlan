import { useEffect, useState } from 'react';
import { Pin } from 'lucide-react';
import { PLAN_COLORS, PLAN_ICON_OPTIONS } from '../constants';
import type { PlanColor, PlanIcon, ShoppingList } from '../types';
import { BottomSheet } from './BottomSheet';
import { PlanIconBadge } from './PlanIconBadge';

interface CreatePlanSheetProps {
  isOpen: boolean;
  onClose: () => void;
  editingPlan?: ShoppingList | null;
  onSave: (data: {
    title: string;
    color: PlanColor;
    icon: PlanIcon;
    isPinned: boolean;
  }) => void;
}

const COLOR_KEYS = Object.keys(PLAN_COLORS) as PlanColor[];

export function CreatePlanSheet({
  isOpen,
  onClose,
  editingPlan,
  onSave,
}: CreatePlanSheetProps) {
  const [title, setTitle] = useState('');
  const [color, setColor] = useState<PlanColor>('blue');
  const [icon, setIcon] = useState<PlanIcon>('cart');
  const [isPinned, setIsPinned] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingPlan) {
      setTitle(editingPlan.title);
      setColor(editingPlan.color);
      setIcon(editingPlan.icon);
      setIsPinned(editingPlan.isPinned);
    } else {
      setTitle('');
      setColor('blue');
      setIcon('cart');
      setIsPinned(false);
    }
  }, [isOpen, editingPlan]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    onSave({ title: trimmed, color, icon, isPinned });
    onClose();
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={editingPlan ? 'Настроить список' : 'Новый список'}
    >
      <form autoComplete="off" onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label
            htmlFor="list-title-input"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Название списка
          </label>
          <input
            id="list-title-input"
            name="list-title-input"
            type="text"
            autoComplete="off"
            autoCorrect="on"
            data-lpignore="true"
            data-1p-ignore="true"
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Например: Отпуск в июле, Ремонт кухни..."
            className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all text-base"
          />
        </div>

        <div>
          <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Цвет
          </span>
          <div className="flex items-center gap-3 flex-wrap">
            {COLOR_KEYS.map((key) => {
              const palette = PLAN_COLORS[key];
              const active = color === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setColor(key)}
                  aria-label={palette.label}
                  className={`w-10 h-10 rounded-full ${palette.swatch} flex items-center justify-center transition-transform ${
                    active ? `ring-2 ring-offset-2 ${palette.ring} scale-105` : 'opacity-80 hover:opacity-100'
                  }`}
                >
                  {active && <span className="w-2.5 h-2.5 rounded-full bg-white" />}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Иконка
          </span>
          <div className="grid grid-cols-4 gap-2.5">
            {PLAN_ICON_OPTIONS.map((opt) => {
              const active = icon === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIcon(opt.id)}
                  className={`flex flex-col items-center gap-1.5 p-2.5 rounded-2xl border transition-all ${
                    active
                      ? 'border-blue-500 bg-blue-50/70 text-blue-700 shadow-xs'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <PlanIconBadge icon={opt.id} color={active ? color : 'slate'} size="sm" />
                  <span className="text-[11px] font-medium leading-none">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {!editingPlan?.isArchived && (
          <button
            type="button"
            onClick={() => setIsPinned((prev) => !prev)}
            className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl border transition-colors ${
              isPinned
                ? 'border-blue-200 bg-blue-50/60 text-blue-900'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            <span className="flex items-center gap-2.5 text-sm font-medium">
              <Pin className={`w-4 h-4 ${isPinned ? 'text-blue-600 fill-blue-600' : 'text-slate-400'}`} />
              Закрепить сверху на дашборде
            </span>
            <span
              className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                isPinned ? 'bg-blue-600 justify-end' : 'bg-slate-300 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
            </span>
          </button>
        )}

        <button
          type="submit"
          disabled={!title.trim()}
          className="w-full py-3.5 rounded-2xl bg-slate-900 text-white font-semibold text-base shadow-lg shadow-slate-900/15 hover:bg-slate-800 active:scale-[0.99] disabled:opacity-40 disabled:pointer-events-none transition-all"
        >
          {editingPlan ? 'Сохранить изменения' : 'Создать список'}
        </button>
      </form>
    </BottomSheet>
  );
}
