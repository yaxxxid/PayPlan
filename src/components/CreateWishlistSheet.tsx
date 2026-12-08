import { useEffect, useState } from 'react';
import { Eye, EyeOff, Users } from 'lucide-react';
import { WISHLIST_VISIBILITY_META } from '../constants';
import type { Wishlist, WishlistVisibilityMode } from '../types';
import { BottomSheet } from './BottomSheet';

interface CreateWishlistSheetProps {
  isOpen: boolean;
  onClose: () => void;
  editingWishlist?: Wishlist | null;
  onSave: (data: {
    title: string;
    description?: string;
    visibilityMode: WishlistVisibilityMode;
  }) => void;
}

const VISIBILITY_OPTIONS: WishlistVisibilityMode[] = [
  'surprise',
  'status_only',
  'full',
];

export function CreateWishlistSheet({
  isOpen,
  onClose,
  editingWishlist,
  onSave,
}: CreateWishlistSheetProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibilityMode, setVisibilityMode] =
    useState<WishlistVisibilityMode>('surprise');

  useEffect(() => {
    if (!isOpen) return;
    if (editingWishlist) {
      setTitle(editingWishlist.title);
      setDescription(editingWishlist.description ?? '');
      setVisibilityMode(editingWishlist.visibilityMode);
    } else {
      setTitle('');
      setDescription('');
      setVisibilityMode('surprise');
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
      visibilityMode,
    });
    onClose();
  };

  return (
    <BottomSheet
      isOpen={isOpen}
      onClose={onClose}
      title={editingWishlist ? 'Настройки вишлиста' : 'Новый вишлист'}
    >
      <form autoComplete="off" onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label
            htmlFor="wishlist-title-input"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Название вишлиста
          </label>
          <input
            id="wishlist-title-input"
            name="wishlist-title-input"
            type="text"
            autoComplete="off"
            autoCorrect="on"
            data-lpignore="true"
            data-1p-ignore="true"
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
            htmlFor="wishlist-description-input"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Описание (необязательно)
          </label>
          <textarea
            id="wishlist-description-input"
            name="wishlist-description-input"
            rows={3}
            autoComplete="off"
            autoCorrect="on"
            data-lpignore="true"
            data-1p-ignore="true"
            maxLength={500}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Размеры одежды, любимые цвета или общие пожелания..."
            className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all resize-none"
          />
        </div>

        <div>
          <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
            Видимость броней для вас
          </span>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-slate-100">
            {VISIBILITY_OPTIONS.map((mode) => {
              const active = visibilityMode === mode;
              const meta = WISHLIST_VISIBILITY_META[mode];
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setVisibilityMode(mode)}
                  className={`py-2 px-2 rounded-xl text-xs font-semibold transition-all inline-flex items-center justify-center gap-1 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode === 'surprise' ? (
                    <EyeOff className="w-3.5 h-3.5 shrink-0" />
                  ) : mode === 'status_only' ? (
                    <Eye className="w-3.5 h-3.5 shrink-0" />
                  ) : (
                    <Users className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="truncate">{meta.label}</span>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-slate-500 mt-1.5 px-1">
            {WISHLIST_VISIBILITY_META[visibilityMode].description}
          </p>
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
