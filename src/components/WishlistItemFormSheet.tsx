import { useEffect, useState } from 'react';
import { Banknote, Link2, MessageSquareText } from 'lucide-react';
import { WISHLIST_PRIORITY_META } from '../constants';
import type { WishlistItem, WishlistPriority } from '../types';
import { BottomSheet } from './BottomSheet';

interface WishlistItemFormSheetProps {
  isOpen: boolean;
  onClose: () => void;
  editingItem?: WishlistItem | null;
  onSave: (data: {
    id?: string;
    title: string;
    priority: WishlistPriority;
    url?: string;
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
  const [url, setUrl] = useState('');
  const [price, setPrice] = useState('');
  const [comment, setComment] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setUrlError(null);
    if (editingItem) {
      setTitle(editingItem.title);
      setPriority(editingItem.priority);
      setUrl(editingItem.url ?? '');
      setPrice(editingItem.price ?? '');
      setComment(editingItem.comment ?? '');
    } else {
      setTitle('');
      setPriority('want');
      setUrl('');
      setPrice('');
      setComment('');
    }
  }, [isOpen, editingItem]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;

    const trimmedUrl = url.trim();
    if (trimmedUrl) {
      const candidate =
        trimmedUrl.startsWith('http://') || trimmedUrl.startsWith('https://')
          ? trimmedUrl
          : `https://${trimmedUrl}`;
      try {
        const parsed = new URL(candidate);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
          setUrlError('Разрешены только ссылки http:// и https://');
          return;
        }
      } catch {
        setUrlError('Введите корректную ссылку');
        return;
      }
    }

    onSave({
      id: editingItem?.id,
      title: trimmedTitle,
      priority,
      url: trimmedUrl || undefined,
      price: price.trim() || undefined,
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
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="wishlist-item-title"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Название *
          </label>
          <input
            id="wishlist-item-title"
            type="text"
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
          <label
            htmlFor="wishlist-item-url"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Ссылка (необязательно)
          </label>
          <div className="relative">
            <Link2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="wishlist-item-url"
              type="text"
              inputMode="url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value);
                if (urlError) setUrlError(null);
              }}
              placeholder="https://ozon.ru/..."
              className="w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
            />
          </div>
          {urlError && (
            <p className="mt-1 text-xs text-rose-600">{urlError}</p>
          )}
        </div>

        <div>
          <label
            htmlFor="wishlist-item-price"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Примерная цена (необязательно)
          </label>
          <div className="relative">
            <Banknote className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="wishlist-item-price"
              type="text"
              maxLength={60}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="Например: 3 500 ₽"
              className="w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="wishlist-item-comment"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Комментарий (необязательно)
          </label>
          <div className="relative">
            <MessageSquareText className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
            <textarea
              id="wishlist-item-comment"
              rows={2}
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
