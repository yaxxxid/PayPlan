import { useEffect, useState } from 'react';
import { Banknote, Link2, MessageSquareText, Plus, X } from 'lucide-react';
import { WISHLIST_PRIORITY_META } from '../constants';
import type { WishlistItem, WishlistPriority } from '../types';
import {
  MAX_WISHLIST_URLS,
  normalizeWishlistPrice,
  normalizeWishlistUrlCandidate,
  parseWishlistUrls,
  sanitizeWishlistPriceInput,
} from '../utils/wishlist';
import { BottomSheet } from './BottomSheet';

interface WishlistItemFormSheetProps {
  isOpen: boolean;
  onClose: () => void;
  editingItem?: WishlistItem | null;
  onSave: (data: {
    id?: string;
    title: string;
    priority: WishlistPriority;
    urls: string[];
    price?: string;
    comment?: string;
  }) => void;
}

const PRIORITY_OPTIONS: WishlistPriority[] = [
  'really_want',
  'want',
  'nice_to_have',
];

export function WishlistItemFormSheet({
  isOpen,
  onClose,
  editingItem,
  onSave,
}: WishlistItemFormSheetProps) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<WishlistPriority>('want');
  const [urlInputs, setUrlInputs] = useState<string[]>(['']);
  const [price, setPrice] = useState('');
  const [comment, setComment] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setUrlError(null);
    if (editingItem) {
      const existingUrls =
        editingItem.urls && editingItem.urls.length > 0
          ? editingItem.urls
          : parseWishlistUrls(editingItem.url);
      setTitle(editingItem.title);
      setPriority(editingItem.priority);
      setUrlInputs(existingUrls.length > 0 ? existingUrls : ['']);
      setPrice(sanitizeWishlistPriceInput(editingItem.price));
      setComment(editingItem.comment ?? '');
    } else {
      setTitle('');
      setPriority('want');
      setUrlInputs(['']);
      setPrice('');
      setComment('');
    }
  }, [isOpen, editingItem]);

  const handleUrlChange = (index: number, value: string) => {
    setUrlInputs((prev) => prev.map((entry, i) => (i === index ? value : entry)));
    if (urlError) setUrlError(null);
  };

  const handleAddUrlRow = () => {
    setUrlInputs((prev) =>
      prev.length >= MAX_WISHLIST_URLS ? prev : [...prev, '']
    );
  };

  const handleRemoveUrlRow = (index: number) => {
    setUrlInputs((prev) => {
      if (prev.length <= 1) return [''];
      return prev.filter((_, i) => i !== index);
    });
    if (urlError) setUrlError(null);
  };

  const handlePricePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedDigits = sanitizeWishlistPriceInput(
      e.clipboardData.getData('text')
    );
    e.preventDefault();
    if (!pastedDigits) return;
    const input = e.currentTarget;
    const start = input.selectionStart ?? price.length;
    const end = input.selectionEnd ?? price.length;
    const next = sanitizeWishlistPriceInput(
      `${price.slice(0, start)}${pastedDigits}${price.slice(end)}`
    );
    setPrice(next);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    const normalizedUrls: string[] = [];
    for (const rawEntry of urlInputs) {
      const trimmed = rawEntry.trim();
      if (!trimmed) continue;
      const safeUrl = normalizeWishlistUrlCandidate(trimmed);
      if (!safeUrl) {
        setUrlError('Проверьте ссылки: разрешены только адреса сайтов http:// или https://');
        return;
      }
      if (!normalizedUrls.includes(safeUrl)) {
        normalizedUrls.push(safeUrl);
      }
    }

    onSave({
      id: editingItem?.id,
      title: trimmedTitle,
      priority,
      urls: normalizedUrls,
      price: normalizeWishlistPrice(price) ?? undefined,
      comment: comment.trim() || undefined,
    });
    onClose();
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={editingItem ? 'Редактировать хотелку' : 'Новая хотелка'}
    >
      <form autoComplete="off" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="wishlist-item-title-input"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Название *
          </label>
          <input
            id="wishlist-item-title-input"
            name="wishlist-item-title-input"
            type="text"
            autoComplete="off"
            autoCorrect="on"
            data-lpignore="true"
            data-1p-ignore="true"
            autoFocus
            required
            maxLength={200}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Например: Наушники Sony, Настольная игра..."
            className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all text-base"
          />
        </div>

        <div>
          <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Приоритет
          </span>
          <div className="grid grid-cols-3 gap-2">
            {PRIORITY_OPTIONS.map((key) => {
              const meta = WISHLIST_PRIORITY_META[key];
              const active = priority === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPriority(key)}
                  className={`py-2.5 px-2 rounded-2xl text-xs font-semibold border transition-all text-center ${
                    active
                      ? meta.chipActiveClass
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label
              htmlFor="wishlist-item-link-0"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-500"
            >
              Ссылки (необязательно)
            </label>
            {urlInputs.length < MAX_WISHLIST_URLS && (
              <button
                type="button"
                onClick={handleAddUrlRow}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Добавить ссылку</span>
              </button>
            )}
          </div>

          <div className="space-y-2">
            {urlInputs.map((value, index) => (
              <div key={index} className="relative flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id={`wishlist-item-link-${index}`}
                    name={`wishlist-item-link-${index}`}
                    type="text"
                    inputMode="url"
                    autoComplete="off"
                    autoCorrect="off"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={value}
                    onChange={(e) => handleUrlChange(index, e.target.value)}
                    placeholder={
                      index === 0
                        ? 'https://ozon.ru/...'
                        : 'https://wildberries.ru/...'
                    }
                    className="w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
                  />
                </div>
                {(urlInputs.length > 1 || value.trim().length > 0) && (
                  <button
                    type="button"
                    onClick={() => handleRemoveUrlRow(index)}
                    aria-label="Удалить ссылку"
                    className="p-2.5 rounded-xl bg-slate-100 text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          {urlError && (
            <p className="mt-1.5 text-xs text-rose-600">{urlError}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="wishlist-item-price-input"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Примерная цена, ₽ (необязательно)
          </label>
          <div className="relative">
            <Banknote className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="wishlist-item-price-input"
              name="wishlist-item-price-input"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="off"
              autoCorrect="on"
              data-lpignore="true"
              data-1p-ignore="true"
              maxLength={12}
              value={price}
              onChange={(e) => setPrice(sanitizeWishlistPriceInput(e.target.value))}
              onPaste={handlePricePaste}
              placeholder="Например: 3500"
              className="w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all tabular-nums"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="wishlist-item-comment-input"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Комментарий (необязательно)
          </label>
          <div className="relative">
            <MessageSquareText className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
            <textarea
              id="wishlist-item-comment-input"
              name="wishlist-item-comment-input"
              rows={2}
              autoComplete="off"
              autoCorrect="on"
              data-lpignore="true"
              data-1p-ignore="true"
              maxLength={500}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Цвет, размер, где лучше брать..."
              className="w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all resize-none"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={!title.trim()}
          className="w-full py-3.5 rounded-2xl bg-slate-900 text-white font-semibold text-base hover:bg-slate-800 active:scale-[0.99] transition-all disabled:opacity-40 disabled:pointer-events-none shadow-lg shadow-slate-900/15"
        >
          {editingItem ? 'Сохранить изменения' : 'Добавить в вишлист'}
        </button>
      </form>
    </BottomSheet>
  );
}
