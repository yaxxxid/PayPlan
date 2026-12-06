import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  EyeOff,
  Gift,
  Pencil,
  Plus,
  RotateCcw,
  Share2,
  Trash2,
  Users,
} from 'lucide-react';
import {
  WISHLIST_PRIORITY_META,
  WISHLIST_VISIBILITY_META,
} from '../constants';
import type {
  Wishlist,
  WishlistItem,
  WishlistPriority,
  WishlistVisibilityMode,
} from '../types';
import { extractDomain } from '../utils/storage';
import { WishlistItemFormSheet } from './WishlistItemFormSheet';

interface WishlistDetailScreenProps {
  wishlist: Wishlist;
  items: WishlistItem[];
  onBack: () => void;
  onEditWishlist: (wishlist: Wishlist) => void;
  onChangeVisibility: (mode: WishlistVisibilityMode) => void;
  onSaveItem: (data: {
    id?: string;
    title: string;
    priority: WishlistPriority;
    url?: string;
    price?: string;
    comment?: string;
  }) => void;
  onToggleReceived: (itemId: string) => void;
  onDeleteItem: (itemId: string) => void;
  onNotify: (message: string, tone?: 'info' | 'success') => void;
}

const VISIBILITY_OPTIONS: WishlistVisibilityMode[] = [
  'surprise',
  'status_only',
  'full',
];

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function WishlistDetailScreen({
  wishlist,
  items,
  onBack,
  onEditWishlist,
  onChangeVisibility,
  onSaveItem,
  onToggleReceived,
  onDeleteItem,
  onNotify,
}: WishlistDetailScreenProps) {
  const [isItemSheetOpen, setIsItemSheetOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<WishlistItem | null>(null);
  const [receivedExpanded, setReceivedExpanded] = useState(false);

  const { activeItems, receivedItems } = useMemo(() => {
    const sortByPriority = (a: WishlistItem, b: WishlistItem) => {
      const pa = WISHLIST_PRIORITY_META[a.priority]?.order ?? 1;
      const pb = WISHLIST_PRIORITY_META[b.priority]?.order ?? 1;
      if (pa !== pb) return pa - pb;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    };

    const active = items.filter((i) => !i.isReceived).sort(sortByPriority);
    const received = items.filter((i) => i.isReceived).sort(sortByPriority);
    return { activeItems: active, receivedItems: received };
  }, [items]);

  const handleShareLink = async () => {
    const shareUrl = `${window.location.origin}/w/${encodeURIComponent(
      wishlist.shareToken
    )}`;
    const copied = await copyText(shareUrl);
    if (copied) {
      onNotify('Ссылка скопирована', 'success');
    } else {
      window.prompt('Скопируйте ссылку на вишлист:', shareUrl);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col pb-28">
      <header className="sticky top-0 z-20 bg-slate-50/92 backdrop-blur-md border-b border-slate-200/70 px-4 pt-4 pb-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900 py-1 pr-2 -ml-1 rounded-xl transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Вишлисты</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onEditWishlist(wishlist)}
              aria-label="Редактировать вишлист"
              className="p-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
            >
              <Pencil className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleShareLink}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 active:scale-[0.98] transition-all shadow-2xs"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Поделиться</span>
            </button>
          </div>
        </div>

        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
            <Gift className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold text-slate-900 leading-tight truncate">
              {wishlist.title}
            </h1>
            {wishlist.description ? (
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {wishlist.description}
              </p>
            ) : (
              <p className="text-xs text-slate-400 mt-0.5">
                Активных желаний: {activeItems.length}
              </p>
            )}
          </div>
        </div>

        {/* Visibility Mode Switch */}
        <div className="rounded-2xl bg-white border border-slate-200/80 p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2 px-1">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Видимость броней
            </span>
            <span className="text-[11px] text-slate-400 truncate">
              {WISHLIST_VISIBILITY_META[wishlist.visibilityMode].description}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100">
            {VISIBILITY_OPTIONS.map((mode) => {
              const active = wishlist.visibilityMode === mode;
              const meta = WISHLIST_VISIBILITY_META[mode];
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onChangeVisibility(mode)}
                  className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-all inline-flex items-center justify-center gap-1 ${
                    active
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode === 'surprise' ? (
                    <EyeOff className="w-3 h-3 shrink-0" />
                  ) : mode === 'status_only' ? (
                    <Eye className="w-3 h-3 shrink-0" />
                  ) : (
                    <Users className="w-3 h-3 shrink-0" />
                  )}
                  <span className="truncate">{meta.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 pt-4 space-y-3">
        {activeItems.length === 0 && receivedItems.length === 0 ? (
          <div className="mt-10 text-center px-6 py-10 bg-white rounded-3xl border border-dashed border-slate-200">
            <div className="w-12 h-12 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center mx-auto mb-3">
              <Gift className="w-6 h-6" />
            </div>
            <p className="text-base font-semibold text-slate-900">
              В вишлисте пока пусто
            </p>
            <p className="text-sm text-slate-500 mt-1">
              Добавьте желания, чтобы поделиться списком с близкими
            </p>
          </div>
        ) : activeItems.length === 0 ? (
          <div className="text-center px-5 py-8 bg-white rounded-3xl border border-dashed border-slate-200">
            <p className="text-sm font-medium text-slate-600">
              Все текущие желания отмечены как полученные
            </p>
          </div>
        ) : (
          activeItems.map((item) => {
            const pMeta = WISHLIST_PRIORITY_META[item.priority];
            const showBookedStatus =
              wishlist.visibilityMode !== 'surprise' && item.isBooked;

            return (
              <div
                key={item.id}
                className="bg-white rounded-3xl p-4 border border-slate-200/80 shadow-2xs space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${pMeta.badgeClass}`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${pMeta.dotClass}`}
                        />
                        {pMeta.label}
                      </span>

                      {item.price && (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                          {item.price}
                        </span>
                      )}

                      {showBookedStatus && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <Check className="w-3 h-3" />
                          {wishlist.visibilityMode === 'full'
                            ? `Забронировано: ${item.bookedByName || 'Гость'}`
                            : 'Забронировано'}
                        </span>
                      )}
                    </div>

                    <h2 className="text-base font-semibold text-slate-900 leading-snug break-words">
                      {item.title}
                    </h2>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItem(item);
                        setIsItemSheetOpen(true);
                      }}
                      aria-label="Редактировать хотелку"
                      className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      aria-label="Удалить хотелку"
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {item.comment && (
                  <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 rounded-2xl px-3 py-2 border border-slate-100">
                    {item.comment}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                  {item.url ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-medium transition-colors max-w-[220px]"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{extractDomain(item.url)}</span>
                    </a>
                  ) : (
                    <span />
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleReceived(item.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200/80 text-xs font-semibold active:scale-[0.98] transition-all"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Получено</span>
                  </button>
                </div>
              </div>
            );
          })
        )}

        {/* Collapsible Received Items */}
        {receivedItems.length > 0 && (
          <section className="pt-2">
            <button
              type="button"
              onClick={() => setReceivedExpanded((prev) => !prev)}
              className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl bg-slate-200/60 hover:bg-slate-200/90 text-xs font-semibold uppercase tracking-wider text-slate-600 transition-colors"
            >
              <span>Полученные ({receivedItems.length})</span>
              {receivedExpanded ? (
                <ChevronDown className="w-4 h-4" />
              ) : (
                <ChevronRight className="w-4 h-4" />
              )}
            </button>

            {receivedExpanded && (
              <div className="mt-2.5 space-y-2.5">
                {receivedItems.map((item) => (
                  <div
                    key={item.id}
                    className="bg-white/75 rounded-3xl p-4 border border-slate-200/70 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-500 line-through break-words">
                        {item.title}
                      </p>
                      {item.price && (
                        <p className="text-xs text-slate-400 mt-0.5">
                          {item.price}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onToggleReceived(item.id)}
                        title="Вернуть в активные"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-slate-900 text-xs font-semibold transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Вернуть</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteItem(item.id)}
                        aria-label="Удалить полученный подарок"
                        className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </main>

      <div className="fixed bottom-0 inset-x-0 z-20 pointer-events-none">
        <div className="max-w-lg mx-auto px-4 pb-6 pt-3 bg-gradient-to-t from-slate-50 via-slate-50/95 to-transparent">
          <button
            type="button"
            onClick={() => {
              setEditingItem(null);
              setIsItemSheetOpen(true);
            }}
            className="pointer-events-auto w-full py-3.5 px-5 rounded-2xl bg-slate-900 text-white font-semibold text-base shadow-xl shadow-slate-900/20 hover:bg-slate-800 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
          >
            <Plus className="w-5 h-5" />
            <span>Добавить хотелку</span>
          </button>
        </div>
      </div>

      <WishlistItemFormSheet
        isOpen={isItemSheetOpen}
        onClose={() => {
          setIsItemSheetOpen(false);
          setEditingItem(null);
        }}
        editingItem={editingItem}
        onSave={onSaveItem}
      />
    </div>
  );
}
