import { useEffect, useState } from 'react';
import type { Wishlist } from '../types';
import { BottomSheet } from './BottomSheet';

interface CreateWishlistSheetProps {
  isOpen: boolean;
  onClose: () => void;
  editingWishlist?: Wishlist | null;
  onSave: (data: { title: string; description?: string }) => void;
}

export function CreateWishlistSheet({
  isOpen,
  onClose,
  editingWishlist,
  onSave,
}: CreateWishlistSheetProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    if (editingWishlist) {
      setTitle(editingWishlist.title);
      setDescription(editingWishlist.description ?? '');
    } else {
      setTitle('');
      setDescription('');
    }
  }, [isOpen, editingWishlist]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;
    const trimmedDesc = description.trim();
    onSave({
      title: trimmedTitle,
      description: trimmedDesc || undefined,
    });
    onClose();
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={editingWishlist ? 'Редактировать вишлист' : 'Новый вишлист'}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="wishlist-title"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Название вишлиста
          </label>
          <input
            id="wishlist-title"
            type="text"
            autoFocus
            required
            maxLength={120}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Например: День рождения, Новый год..."
            className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all text-base"
          />
        </div>

        <div>
          <label
            htmlFor="wishlist-description"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Описание (необязательно)
          </label>
          <textarea
            id="wishlist-description"
            rows={3}
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Размеры одежды, любимые цвета или общие пожелания..."
            className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={!title.trim()}
          className="w-full py-3.5 rounded-2xl bg-slate-900 text-white font-semibold text-base hover:bg-slate-800 active:scale-[0.99] transition-all disabled:opacity-40 disabled:pointer-events-none shadow-lg shadow-slate-900/15"
        >
          {editingWishlist ? 'Сохранить изменения' : 'Создать вишлист'}
        </button>
      </form>
    </BottomSheet>
  );
}
