import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookmarkCheck,
  Check,
  ExternalLink,
  Gift,
  Loader2,
  Pencil,
  Undo2,
  X,
} from 'lucide-react';
import { WISHLIST_PRIORITY_META } from '../constants';
import {
  bookGuestWishlistItem,
  fetchGuestWishlist,
  getOrCreateGuestToken,
  getSavedGuestName,
  getSavedGuestToken,
  GuestWishlistApiError,
  saveGuestName,
  unbookGuestWishlistItem,
} from '../lib/wishlistApi';
import type { GuestWishlist, GuestWishlistItem } from '../types';
import {
  formatWishlistLinkLabel,
  formatWishlistPrice,
  parseWishlistUrls,
} from '../utils/wishlist';

interface GuestWishlistScreenProps {
  shareToken: string;
  onNotify: (message: string, tone?: 'info' | 'success') => void;
}

export function GuestWishlistScreen({
  shareToken,
  onNotify,
}: GuestWishlistScreenProps) {
  const [wishlist, setWishlist] = useState<GuestWishlist | null>(null);
  const [items, setItems] = useState<GuestWishlistItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyItemId, setBusyItemId] = useState<string | null>(null);

  const [guestName, setGuestName] = useState(() => getSavedGuestName());
  const [nameModalItemId, setNameModalItemId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [isEditingNameOnly, setIsEditingNameOnly] = useState(false);

  const loadWishlist = useCallback(async () => {
    setError(null);
    try {
      const savedToken = getSavedGuestToken();
      const data = await fetchGuestWishlist(shareToken, savedToken);
      setWishlist(data.wishlist);
      setItems(data.items);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Не удалось загрузить вишлист';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [shareToken]);

  useEffect(() => {
    setLoading(true);
    void loadWishlist();
  }, [loadWishlist]);

  const sortedItems = useMemo(() => {
    return [...items].sort((a, b) => {
      const pa = WISHLIST_PRIORITY_META[a.priority]?.order ?? 1;
      const pb = WISHLIST_PRIORITY_META[b.priority]?.order ?? 1;
      if (pa !== pb) return pa - pb;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [items]);

  const executeBook = async (itemId: string, nameToUse: string) => {
    const cleanName = saveGuestName(nameToUse);
    if (!cleanName) return;
    setGuestName(cleanName);

    const guestToken = getOrCreateGuestToken();
    setBusyItemId(itemId);
    try {
      const updated = await bookGuestWishlistItem(shareToken, {
        itemId,
        guestName: cleanName,
        guestToken,
      });

      setItems((prev) =>
        prev.map((item) =>
          item.id === updated.id
            ? {
                ...item,
                isBooked: updated.isBooked,
                bookedByName: updated.bookedByName,
                isBookedByMe: updated.isBookedByMe,
                bookedAt: updated.bookedAt,
              }
            : item
        )
      );
      onNotify(`Подарок забронирован на имя «${cleanName}»`, 'success');
    } catch (err) {
      if (err instanceof GuestWishlistApiError && err.status === 409) {
        onNotify('Этот подарок только что забронировал кто-то другой');
        await loadWishlist();
      } else {
        onNotify(
          err instanceof Error ? err.message : 'Не удалось забронировать'
        );
      }
    } finally {
      setBusyItemId(null);
    }
  };

  const handleBookClick = (itemId: string) => {
    // Generate and persist guestToken on first booking interaction
    getOrCreateGuestToken();

    const existingName = guestName.trim() || getSavedGuestName();
    if (!existingName) {
      setNameInput('');
      setIsEditingNameOnly(false);
      setNameModalItemId(itemId);
      return;
    }

    void executeBook(itemId, existingName);
  };

  const handleUnbookClick = async (itemId: string) => {
    const guestToken = getSavedGuestToken();
    if (!guestToken) {
      onNotify('Не найден токен брони в этом браузере');
      return;
    }

    setBusyItemId(itemId);
    try {
      const updated = await unbookGuestWishlistItem(shareToken, {
        itemId,
        guestToken,
      });

      setItems((prev) =>
        prev.map((item) =>
          item.id === updated.id
            ? {
                ...item,
                isBooked: false,
                bookedByName: undefined,
                isBookedByMe: false,
                bookedAt: undefined,
              }
            : item
        )
      );
      onNotify('Бронь снята');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Не удалось снять бронь');
      await loadWishlist();
    } finally {
      setBusyItemId(null);
    }
  };

  const handleNameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim().slice(0, 80);
    if (!trimmed) return;

    const saved = saveGuestName(trimmed);
    setGuestName(saved);

    const targetItemId = nameModalItemId;
    const onlyEditing = isEditingNameOnly;
    setNameModalItemId(null);
    setIsEditingNameOnly(false);

    if (!onlyEditing && targetItemId) {
      void executeBook(targetItemId, saved);
    } else {
      onNotify(`Имя обновлено: ${saved}`, 'success');
    }
  };

  if (loading) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-3 text-slate-500 px-5">
        <Loader2 className="w-7 h-7 animate-spin text-slate-700" />
        <span className="text-sm font-medium">Загрузка вишлиста...</span>
      </div>
    );
  }

  if (error || !wishlist) {
    return (
      <div className="min-h-dvh flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4 text-center">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-slate-900">
              Вишлист не найден
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed">
              {error || 'Проверьте ссылку или попросите автора прислать новую.'}
            </p>
          </div>
          <a
            href="/"
            className="block w-full py-3 rounded-2xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 active:scale-[0.99] transition-all"
          >
            На главную «Незабудь»
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh flex flex-col pb-12">
      <header className="sticky top-0 z-20 bg-slate-50/92 backdrop-blur-md border-b border-slate-200/70 px-4 pt-5 pb-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2">
            <span className="w-7 h-7 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Gift className="w-4 h-4" />
            </span>
            <span className="text-sm font-bold tracking-tight text-slate-900">
              Незабудь · Вишлист
            </span>
          </div>

          {guestName && (
            <button
              type="button"
              onClick={() => {
                setNameInput(guestName);
                setIsEditingNameOnly(true);
                setNameModalItemId(null);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors"
            >
              <span className="truncate max-w-[140px]">Вы: {guestName}</span>
              <Pencil className="w-3 h-3 text-slate-400 shrink-0" />
            </button>
          )}
        </div>

        <div>
          <h1 className="text-xl font-bold text-slate-900 leading-snug">
            {wishlist.title}
          </h1>
          {wishlist.description && (
            <p className="text-sm text-slate-600 mt-1 leading-relaxed">
              {wishlist.description}
            </p>
          )}
        </div>
      </header>

      <main className="flex-1 px-4 pt-4 space-y-3">
        {sortedItems.length === 0 ? (
          <div className="mt-10 text-center px-6 py-10 bg-white rounded-3xl border border-dashed border-slate-200">
            <div className="w-12 h-12 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center mx-auto mb-3">
              <Gift className="w-6 h-6" />
            </div>
            <p className="text-base font-semibold text-slate-900">
              Пока нет активных желаний
            </p>
            <p className="text-sm text-slate-500 mt-1">
              Все подарки из этого списка уже получены или ещё не добавлены
            </p>
          </div>
        ) : (
          sortedItems.map((item) => {
            const pMeta = WISHLIST_PRIORITY_META[item.priority];
            const isBusy = busyItemId === item.id;
            const displayPrice = formatWishlistPrice(item.price);
            const itemUrls =
              item.urls && item.urls.length > 0
                ? item.urls
                : parseWishlistUrls(item.url);

            return (
              <div
                key={item.id}
                className={`bg-white rounded-3xl p-4 border shadow-2xs space-y-3 transition-all ${
                  item.isBooked
                    ? 'border-slate-200/70 bg-white/85'
                    : 'border-slate-200/80'
                }`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${pMeta.badgeClass}`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${pMeta.dotClass}`}
                      />
                      {pMeta.label}
                    </span>

                    {displayPrice && (
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700 tabular-nums">
                        {displayPrice}
                      </span>
                    )}
                  </div>

                  <h2 className="text-base font-semibold text-slate-900 leading-snug break-words">
                    {item.title}
                  </h2>
                </div>

                {item.comment && (
                  <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 rounded-2xl px-3 py-2 border border-slate-100">
                    {item.comment}
                  </p>
                )}

                {itemUrls.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {itemUrls.map((linkUrl, idx) => (
                      <a
                        key={`${linkUrl}-${idx}`}
                        href={linkUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-medium transition-colors max-w-full"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {formatWishlistLinkLabel(linkUrl, idx, itemUrls)}
                        </span>
                      </a>
                    ))}
                  </div>
                )}

                <div className="pt-1 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                  {item.isBooked ? (
                    <>
                      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                        <Check className="w-3.5 h-3.5" />
                        <span>
                          Забронировано ({item.bookedByName || 'Гость'})
                        </span>
                      </span>

                      {item.isBookedByMe && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleUnbookClick(item.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-semibold active:scale-[0.98] transition-all disabled:opacity-60"
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Undo2 className="w-3.5 h-3.5" />
                          )}
                          <span>Снять бронь</span>
                        </button>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleBookClick(item.id)}
                      className="w-full py-2.5 px-4 rounded-2xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2 disabled:opacity-60 shadow-sm"
                    >
                      {isBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <BookmarkCheck className="w-4 h-4" />
                      )}
                      <span>Забронировать</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}

        <div className="pt-4 text-center">
          <a
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-slate-600 transition-colors"
          >
            <span>Создать свой вишлист в «Незабудь»</span>
          </a>
        </div>
      </main>

      {/* Guest Name Prompt Modal */}
      {(nameModalItemId !== null || isEditingNameOnly) && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[2px] animate-fade-in"
            onClick={() => {
              setNameModalItemId(null);
              setIsEditingNameOnly(false);
            }}
          />

          <div className="relative z-10 w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl animate-slide-up">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-bold text-slate-900">
                Как тебя подписать?
              </h2>
              <button
                type="button"
                onClick={() => {
                  setNameModalItemId(null);
                  setIsEditingNameOnly(false);
                }}
                aria-label="Закрыть"
                className="p-2 -mr-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-500 mb-4 leading-relaxed">
              Другие гости увидят это имя на забронированном подарке. Мы сохраним
              его в браузере для следующих подарков.
            </p>

            <form onSubmit={handleNameSubmit} className="space-y-4">
              <input
                type="text"
                autoFocus
                required
                maxLength={80}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="Например: Дима, Мама, Оля..."
                className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-base text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
              />

              <button
                type="submit"
                disabled={!nameInput.trim()}
                className="w-full py-3.5 rounded-2xl bg-slate-900 text-white font-semibold text-base hover:bg-slate-800 active:scale-[0.99] transition-all disabled:opacity-40"
              >
                {isEditingNameOnly ? 'Сохранить имя' : 'Забронировать подарок'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
