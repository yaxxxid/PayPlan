import { useMemo } from 'react';
import {
  Bookmark,
  BookmarkMinus,
  ChevronRight,
  Eye,
  EyeOff,
  Gift,
  Plus,
  Settings,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import { WISHLIST_VISIBILITY_META } from '../constants';
import type { SavedWishlist, Wishlist, WishlistItem } from '../types';
import type { PushToggleStatus } from '../utils/pushNotifications';
import { AppTopHeader, type AppSection } from './AppTopHeader';

export type WishlistsTab = 'mine' | 'friends';

interface WishlistsScreenProps {
  wishlists: Wishlist[];
  savedWishlists: SavedWishlist[];
  wishlistItems: WishlistItem[];
  activeTab: WishlistsTab;
  onTabChange: (tab: WishlistsTab) => void;
  shoppingCount: number;
  userDisplayName?: string;
  userLogin?: string;
  isLoading?: boolean;
  pushStatus: PushToggleStatus;
  pushBusy?: boolean;
  onSelectSection: (section: AppSection) => void;
  onTogglePush: () => void;
  onEditProfile: () => void;
  onSignOut: () => void;
  onOpenWishlist: (wishlistId: string) => void;
  onOpenSavedWishlist: (saved: SavedWishlist) => void;
  onRemoveSavedWishlist: (saved: SavedWishlist) => void;
  onCreateWishlistClick: () => void;
  onEditWishlist: (wishlist: Wishlist) => void;
  onDeleteWishlist: (wishlistId: string) => void;
}

export function WishlistsScreen({
  wishlists,
  savedWishlists,
  wishlistItems,
  activeTab,
  onTabChange,
  shoppingCount,
  userDisplayName,
  userLogin,
  isLoading = false,
  pushStatus,
  pushBusy = false,
  onSelectSection,
  onTogglePush,
  onEditProfile,
  onSignOut,
  onOpenWishlist,
  onOpenSavedWishlist,
  onRemoveSavedWishlist,
  onCreateWishlistClick,
  onEditWishlist,
  onDeleteWishlist,
}: WishlistsScreenProps) {
  const statsByWishlist = useMemo(() => {
    const map: Record<string, { active: number; received: number }> = {};
    for (const wl of wishlists) {
      map[wl.id] = { active: 0, received: 0 };
    }
    for (const item of wishlistItems) {
      const entry = map[item.wishlistId];
      if (!entry) continue;
      if (item.isReceived) {
        entry.received += 1;
      } else {
        entry.active += 1;
      }
    }
    return map;
  }, [wishlists, wishlistItems]);

  return (
    <div className="min-h-dvh flex flex-col pb-28">
      <AppTopHeader
        activeSection="wishlists"
        onSelectSection={onSelectSection}
        shoppingCount={shoppingCount}
        wishlistsCount={wishlists.length + savedWishlists.length}
        userDisplayName={userDisplayName}
        userLogin={userLogin}
        pushStatus={pushStatus}
        pushBusy={pushBusy}
        onTogglePush={onTogglePush}
        onEditProfile={onEditProfile}
        onSignOut={onSignOut}
      />

      <main className="flex-1 px-4 pt-4 space-y-3">
        {/* Sub-navigation: Мои вишлисты / Вишлисты друзей */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-slate-200/75 border border-slate-200/80">
          <button
            type="button"
            onClick={() => onTabChange('mine')}
            className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all inline-flex items-center justify-center gap-1.5 ${
              activeTab === 'mine'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Gift className="w-3.5 h-3.5 shrink-0" />
            <span>Мои вишлисты ({wishlists.length})</span>
          </button>

          <button
            type="button"
            onClick={() => onTabChange('friends')}
            className={`py-2 px-3 rounded-xl text-xs font-semibold transition-all inline-flex items-center justify-center gap-1.5 ${
              activeTab === 'friends'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5 shrink-0" />
            <span>Вишлисты друзей ({savedWishlists.length})</span>
          </button>
        </div>

        {isLoading &&
        ((activeTab === 'mine' && wishlists.length === 0) ||
          (activeTab === 'friends' && savedWishlists.length === 0)) ? (
          <div className="space-y-3">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="bg-white rounded-3xl p-4 border border-slate-200/80 animate-pulse space-y-4"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-slate-200" />
                  <div className="space-y-2 flex-1">
                    <div className="h-4 w-40 rounded bg-slate-200" />
                    <div className="h-3 w-28 rounded bg-slate-100" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : activeTab === 'friends' ? (
          savedWishlists.length === 0 ? (
            <div className="mt-12 text-center px-6 py-10 bg-white rounded-3xl border border-dashed border-slate-200">
              <div className="w-12 h-12 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center mx-auto mb-3">
                <Bookmark className="w-6 h-6" />
              </div>
              <p className="text-base font-semibold text-slate-900">
                Сохранённых вишлистов пока нет
              </p>
              <p className="text-sm text-slate-500 mt-1">
                Откройте ссылку вишлиста друга и нажмите «Сохранить к себе» — он
                появится здесь для быстрого доступа и бронирования подарков
              </p>
            </div>
          ) : (
            savedWishlists.map((saved) => (
              <div
                key={saved.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenSavedWishlist(saved)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenSavedWishlist(saved);
                  }
                }}
                className="group relative bg-white rounded-3xl p-4 border border-slate-200/80 shadow-2xs hover:shadow-md hover:border-slate-300/80 active:scale-[0.995] transition-all cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                      <Gift className="w-5 h-5" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <h2 className="text-base font-semibold text-slate-900 truncate">
                        {saved.title}
                      </h2>

                      {saved.description && (
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-2 leading-relaxed">
                          {saved.description}
                        </p>
                      )}

                      <div className="flex items-center gap-2 mt-2 flex-wrap">
                        {saved.ownerName && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                            <User className="w-3 h-3 text-slate-400" />
                            <span>{saved.ownerName}</span>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                          Сохранён
                        </span>
                      </div>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (
                          window.confirm(
                            `Убрать вишлист «${saved.title}» из сохранённых?`
                          )
                        ) {
                          onRemoveSavedWishlist(saved);
                        }
                      }}
                      aria-label="Убрать из сохранённых"
                      title="Убрать из сохранённых"
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      <BookmarkMinus className="w-4 h-4" />
                    </button>

                    <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-500 transition-colors ml-0.5" />
                  </div>
                </div>
              </div>
            ))
          )
        ) : wishlists.length === 0 ? (
          <div className="mt-12 text-center px-6 py-10 bg-white rounded-3xl border border-dashed border-slate-200">
            <div className="w-12 h-12 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center mx-auto mb-3">
              <Gift className="w-6 h-6" />
            </div>
            <p className="text-base font-semibold text-slate-900">
              Вишлистов пока нет
            </p>
            <p className="text-sm text-slate-500 mt-1">
              Соберите желания к празднику и отправьте гостям ссылку — они
              смогут бронировать подарки без регистрации
            </p>
            <button
              type="button"
              onClick={onCreateWishlistClick}
              className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 active:scale-[0.98] transition-all"
            >
              <Plus className="w-4 h-4" />
              Создать вишлист
            </button>
          </div>
        ) : (
          wishlists.map((wishlist) => {
            const stats = statsByWishlist[wishlist.id] ?? {
              active: 0,
              received: 0,
            };
            const visMeta = WISHLIST_VISIBILITY_META[wishlist.visibilityMode];

            return (
              <div
                key={wishlist.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenWishlist(wishlist.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenWishlist(wishlist.id);
                  }
                }}
                className="group relative bg-white rounded-3xl p-4 border border-slate-200/80 shadow-2xs hover:shadow-md hover:border-slate-300/80 active:scale-[0.995] transition-all cursor-pointer"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="w-11 h-11 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
                      <Gift className="w-5 h-5" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <h2 className="text-base font-semibold text-slate-900 truncate">
                        {wishlist.title}
                      </h2>

                      {wishlist.description && (
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-2 leading-relaxed">
                          {wishlist.description}
                        </p>
                      )}

                      <div className="flex items-center gap-2 mt-2 flex-wrap">
                        <span className="text-xs font-medium text-slate-600">
                          Активных желаний: {stats.active}
                        </span>
                        {stats.received > 0 && (
                          <span className="text-xs text-slate-400">
                            · получено {stats.received}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                          {wishlist.visibilityMode === 'surprise' ? (
                            <EyeOff className="w-3 h-3" />
                          ) : wishlist.visibilityMode === 'status_only' ? (
                            <Eye className="w-3 h-3" />
                          ) : (
                            <Users className="w-3 h-3" />
                          )}
                          {visMeta.label}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onEditWishlist(wishlist)}
                      aria-label="Настройки вишлиста"
                      className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors"
                    >
                      <Settings className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (
                          window.confirm(
                            `Удалить вишлист «${wishlist.title}» и все желания внутри?`
                          )
                        ) {
                          onDeleteWishlist(wishlist.id);
                        }
                      }}
                      aria-label="Удалить вишлист"
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>

                    <ChevronRight className="w-4 h-4 text-slate-300 group-hover:text-slate-500 transition-colors ml-0.5" />
                  </div>
                </div>
              </div>
            );
          })
        )}
      </main>

      {activeTab === 'mine' && (
        <div className="fixed bottom-0 inset-x-0 z-20 pointer-events-none">
          <div className="max-w-lg mx-auto px-4 pb-6 pt-3 bg-gradient-to-t from-slate-50 via-slate-50/95 to-transparent">
            <button
              type="button"
              onClick={onCreateWishlistClick}
              className="pointer-events-auto w-full py-3.5 px-5 rounded-2xl bg-slate-900 text-white font-semibold text-base shadow-xl shadow-slate-900/20 hover:bg-slate-800 active:scale-[0.99] transition-all flex items-center justify-center gap-2"
            >
              <Plus className="w-5 h-5" />
              <span>Новый вишлист</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
