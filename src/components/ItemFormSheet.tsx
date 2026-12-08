import { useEffect, useState } from 'react';
import { Link2, Plus, Trash2, X, Zap } from 'lucide-react';
import { LARGE_STATUS_META, PRIORITY_META } from '../constants';
import type {
  ItemLink,
  LargeStatus,
  Priority,
  ShoppingItem,
} from '../types';
import { createId, normalizeUrl } from '../utils/storage';
import { BottomSheet } from './BottomSheet';

interface ItemFormSheetProps {
  isOpen: boolean;
  onClose: () => void;
  defaultPriority: Priority;
  initialDraftTitle?: string;
  initialUrgent?: boolean;
  editingItem?: ShoppingItem | null;
  onSave: (data: {
    id?: string;
    title: string;
    priority: Priority;
    status?: LargeStatus;
    price?: number;
    links: ItemLink[];
    note?: string;
    isUrgent?: boolean;
  }) => void;
  onDelete?: (itemId: string) => void;
}

const PRIORITIES: Priority[] = ['today', 'planned', 'low'];
const LARGE_STATUSES: LargeStatus[] = ['research', 'saving', 'ready'];

export function ItemFormSheet({
  isOpen,
  onClose,
  defaultPriority,
  initialDraftTitle = '',
  initialUrgent = false,
  editingItem,
  onSave,
  onDelete,
}: ItemFormSheetProps) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<Priority>(defaultPriority);
  const [status, setStatus] = useState<LargeStatus | undefined>(undefined);
  const [isUrgent, setIsUrgent] = useState(false);
  const [priceInput, setPriceInput] = useState('');
  const [note, setNote] = useState('');
  const [links, setLinks] = useState<ItemLink[]>([]);
  const [draftUrl, setDraftUrl] = useState('');
  const [draftLabel, setDraftLabel] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editingItem) {
      setTitle(editingItem.title);
      setPriority(editingItem.priority);
      setStatus(editingItem.status);
      setPriceInput(
        typeof editingItem.price === 'number' && editingItem.price > 0
          ? String(editingItem.price)
          : ''
      );
      setNote(editingItem.note ?? '');
      setLinks(editingItem.links ?? []);
      setIsUrgent(false);
    } else {
      setTitle(initialDraftTitle);
      setPriority(defaultPriority);
      setStatus(undefined);
      setPriceInput('');
      setNote('');
      setLinks([]);
      setIsUrgent(defaultPriority === 'today' && initialUrgent);
    }
    setDraftUrl('');
    setDraftLabel('');
  }, [isOpen, editingItem, defaultPriority, initialDraftTitle, initialUrgent]);

  const handleSelectPriority = (nextPriority: Priority) => {
    setPriority(nextPriority);
    if (nextPriority !== 'today') {
      setIsUrgent(false);
    }
  };

  const handleAddLink = () => {
    const normalized = normalizeUrl(draftUrl);
    if (!normalized) return;
    const label = draftLabel.trim();
    setLinks((prev) => [
      ...prev,
      {
        id: createId('link'),
        label,
        url: normalized,
      },
    ]);
    setDraftUrl('');
    setDraftLabel('');
  };

  const handleRemoveLink = (linkId: string) => {
    setLinks((prev) => prev.filter((l) => l.id !== linkId));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    const finalLinks = [...links];
    const pendingUrl = normalizeUrl(draftUrl);
    if (pendingUrl) {
      finalLinks.push({
        id: createId('link'),
        label: draftLabel.trim(),
        url: pendingUrl,
      });
    }

    const numericPrice = Number(priceInput.replace(/\s+/g, '').replace(',', '.'));
    const parsedPrice =
      Number.isFinite(numericPrice) && numericPrice > 0
        ? Math.round(numericPrice)
        : undefined;

    onSave({
      id: editingItem?.id,
      title: trimmedTitle,
      priority,
      status,
      price: parsedPrice,
      links: finalLinks,
      note: note.trim() || undefined,
      isUrgent: !editingItem && priority === 'today' ? isUrgent : undefined,
    });
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    onClose();
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={editingItem ? 'Редактировать покупку' : 'Новая покупка'}
    >
      <form autoComplete="off" onSubmit={handleSubmit} className="space-y-4">
        {/* Title */}
        <div>
          <label
            htmlFor="item-title-input"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Что нужно купить
          </label>
          <input
            id="item-title-input"
            name="item-title-input"
            type="text"
            autoComplete="off"
            autoCorrect="on"
            data-lpignore="true"
            data-1p-ignore="true"
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Например: Хлеб или Пылесос"
            className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all text-base"
          />
        </div>

        {/* Priority + Urgent Flag */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Приоритет
            </span>
            {!editingItem && priority === 'today' && (
              <button
                type="button"
                onClick={() => setIsUrgent((prev) => !prev)}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all ${
                  isUrgent
                    ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <Zap className={`w-3 h-3 ${isUrgent ? 'fill-white' : 'text-amber-500'}`} />
                <span>Срочно (пуш сразу)</span>
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            {PRIORITIES.map((p) => {
              const meta = PRIORITY_META[p];
              const active = priority === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => handleSelectPriority(p)}
                  className={`py-2.5 px-1.5 sm:px-2 rounded-xl text-[11px] sm:text-xs font-semibold border transition-all flex items-center justify-center gap-1 sm:gap-1.5 whitespace-nowrap ${
                    active
                      ? meta.chipActiveClass
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      active ? 'bg-white' : meta.dotClass
                    }`}
                  />
                  <span>{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Budget / Price */}
        <div>
          <label
            htmlFor="item-price-input"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Бюджет / Цена, ₽ (необязательно)
          </label>
          <input
            id="item-price-input"
            name="item-price-input"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            autoCorrect="on"
            data-lpignore="true"
            data-1p-ignore="true"
            value={priceInput}
            onChange={(e) => setPriceInput(e.target.value.replace(/[^\d\s]/g, ''))}
            placeholder="Например: 6500"
            className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all text-base tabular-nums"
          />
        </div>

        {/* Optional Status */}
        <div>
          <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
            Статус (для крупных покупок)
          </span>
          <div className="grid grid-cols-3 gap-2">
            {LARGE_STATUSES.map((st) => {
              const meta = LARGE_STATUS_META[st];
              const active = status === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatus(active ? undefined : st)}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold border transition-all ${
                    active
                      ? `${meta.badgeClass} ring-2 ring-offset-1 ring-slate-300`
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Links */}
        <div>
          <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
            Ссылки на товары
          </span>

          {links.length > 0 && (
            <div className="space-y-1.5 mb-2">
              {links.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-blue-50/70 border border-blue-100 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Link2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span className="font-medium text-blue-900 truncate">
                      {l.label || l.url}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveLink(l.id)}
                    className="p-1 text-slate-400 hover:text-rose-600 shrink-0"
                    aria-label="Удалить ссылку"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <input
              id="item-link-url-input"
              name="item-link-url-input"
              type="text"
              inputMode="url"
              autoComplete="off"
              autoCorrect="off"
              data-lpignore="true"
              data-1p-ignore="true"
              value={draftUrl}
              onChange={(e) => setDraftUrl(e.target.value)}
              placeholder="https://ozon.ru/..."
              className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <div className="flex gap-2">
              <input
                id="item-link-label-input"
                name="item-link-label-input"
                type="text"
                autoComplete="off"
                autoCorrect="on"
                data-lpignore="true"
                data-1p-ignore="true"
                value={draftLabel}
                onChange={(e) => setDraftLabel(e.target.value)}
                placeholder="Подпись (например: Ozon)"
                className="flex-1 px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={handleAddLink}
                disabled={!draftUrl.trim()}
                className="px-3 py-2 rounded-xl bg-slate-200 text-slate-800 text-xs font-semibold hover:bg-slate-300 disabled:opacity-40 transition-colors flex items-center gap-1 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Добавить
              </button>
            </div>
          </div>
        </div>

        {/* Note */}
        <div>
          <label
            htmlFor="item-note-input"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Заметка
          </label>
          <textarea
            id="item-note-input"
            name="item-note-input"
            rows={2}
            autoComplete="off"
            autoCorrect="on"
            data-lpignore="true"
            data-1p-ignore="true"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Параметры, размеры, что важно не забыть..."
            className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white resize-none"
          />
        </div>

        {/* Footer Actions */}
        <div className="pt-2 flex items-center gap-2.5">
          {editingItem && onDelete && (
            <button
              type="button"
              onClick={() => {
                onDelete(editingItem.id);
                onClose();
              }}
              className="p-3.5 rounded-2xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 active:scale-[0.98] transition-all"
              aria-label="Удалить покупку"
              title="Удалить покупку"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          )}
          <button
            type="submit"
            disabled={!title.trim()}
            className="flex-1 py-3.5 rounded-2xl bg-slate-900 text-white font-semibold text-base shadow-lg shadow-slate-900/15 hover:bg-slate-800 active:scale-[0.99] disabled:opacity-40 disabled:pointer-events-none transition-all"
          >
            {editingItem ? 'Сохранить' : 'Добавить в план'}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
