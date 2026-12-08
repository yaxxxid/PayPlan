import { useEffect, useRef, useState } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import {
  AlertCircle,
  AtSign,
  Bell,
  BellOff,
  Clock,
  Loader2,
  Lock,
  Mail,
  User,
} from 'lucide-react';
import {
  NO_AUTOFILL_RAW_INPUT_PROPS,
  NO_AUTOFILL_TEXT_INPUT_PROPS,
} from '../constants';
import {
  fetchNotificationSettings,
  getBrowserTimezone,
  normalizeDigestTime,
  saveNotificationSettings,
} from '../lib/payplanApi';
import { supabase } from '../lib/supabase';
import type { NotificationSettings, ShoppingList } from '../types';
import {
  extractDisplayName,
  extractProfileEmail,
  extractUserLogin,
  isSyntheticEmail,
  loginToAuthEmail,
  translateAuthError,
  validateEmail,
  validateLogin,
} from '../utils/auth';
import type { PushToggleStatus } from '../utils/pushNotifications';
import { BottomSheet } from './BottomSheet';

const DIGEST_WEEKDAYS: { id: number; label: string }[] = [
  { id: 1, label: 'Пн' },
  { id: 2, label: 'Вт' },
  { id: 3, label: 'Ср' },
  { id: 4, label: 'Чт' },
  { id: 5, label: 'Пт' },
  { id: 6, label: 'Сб' },
  { id: 0, label: 'Вс' },
];

interface ProfileSheetProps {
  isOpen: boolean;
  onClose: () => void;
  user: SupabaseUser;
  lists: ShoppingList[];
  pushStatus: PushToggleStatus;
  pushBusy?: boolean;
  onTogglePush: () => void;
  onUserUpdated: (user: SupabaseUser) => void;
  onNotify: (message: string, tone?: 'info' | 'success') => void;
}

export function ProfileSheet({
  isOpen,
  onClose,
  user,
  lists,
  pushStatus,
  pushBusy = false,
  onTogglePush,
  onUserUpdated,
  onNotify,
}: ProfileSheetProps) {
  const [displayName, setDisplayName] = useState('');
  const [login, setLogin] = useState('');
  const [profileEmail, setProfileEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [digestLoading, setDigestLoading] = useState(false);
  const [digestSaving, setDigestSaving] = useState(false);
  const digestSaveChainRef = useRef<Promise<void>>(Promise.resolve());
  const digestSaveCountRef = useRef(0);
  const [digestSettings, setDigestSettings] = useState<NotificationSettings>({
    digestEnabled: false,
    digestDays: [1, 2, 3, 4, 5, 6, 0],
    digestTime: '18:00',
    timezone: getBrowserTimezone(),
    listIds: [],
  });

  useEffect(() => {
    if (!isOpen) return;
    setDisplayName(extractDisplayName(user));
    setLogin(extractUserLogin(user));
    setProfileEmail(extractProfileEmail(user));
    setNewPassword('');
    setConfirmPassword('');
    setError(null);
  }, [isOpen, user]);

  useEffect(() => {
    if (!isOpen || !supabase) {
      setDigestLoading(false);
      return;
    }
    let cancelled = false;
    setDigestLoading(true);
    fetchNotificationSettings(supabase, user.id)
      .then((loaded) => {
        if (!cancelled) {
          setDigestSettings({
            ...loaded,
            digestTime: normalizeDigestTime(loaded.digestTime),
          });
        }
      })
      .catch((err) => {
        console.warn('[PayPlan] fetchNotificationSettings:', err);
        if (!cancelled) {
          onNotify('Не удалось загрузить настройки «По пути домой»');
        }
      })
      .finally(() => {
        if (!cancelled) setDigestLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, user.id, onNotify]);

  const persistDigestSettings = (nextSettings: NotificationSettings) => {
    const normalized: NotificationSettings = {
      ...nextSettings,
      digestTime: normalizeDigestTime(nextSettings.digestTime),
    };
    setDigestSettings(normalized);

    const client = supabase;
    if (!client) return;

    digestSaveCountRef.current += 1;
    setDigestSaving(true);

    digestSaveChainRef.current = digestSaveChainRef.current
      .then(async () => {
        await saveNotificationSettings(client, user.id, normalized);
      })
      .catch((err) => {
        console.error('[PayPlan] saveNotificationSettings error:', err);
        const msg =
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : '';
        onNotify(
          msg
            ? `Не удалось сохранить «По пути домой»: ${msg}`
            : 'Не удалось сохранить настройки «По пути домой»'
        );
      })
      .finally(() => {
        digestSaveCountRef.current = Math.max(0, digestSaveCountRef.current - 1);
        if (digestSaveCountRef.current === 0) {
          setDigestSaving(false);
        }
      });
  };

  const handleToggleDigestDay = (dayId: number) => {
    const exists = digestSettings.digestDays.includes(dayId);
    const nextDays = exists
      ? digestSettings.digestDays.filter((d) => d !== dayId)
      : [...digestSettings.digestDays, dayId];
    if (nextDays.length === 0) return; // keep at least 1 day selected
    persistDigestSettings({ ...digestSettings, digestDays: nextDays });
  };

  const handleToggleDigestList = (listId: string) => {
    const exists = digestSettings.listIds.includes(listId);
    const nextListIds = exists
      ? digestSettings.listIds.filter((id) => id !== listId)
      : [...digestSettings.listIds, listId];
    persistDigestSettings({ ...digestSettings, listIds: nextListIds });
  };

  const activePlans = lists.filter((l) => !l.isArchived);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || saving) return;

    const trimmedName = displayName.trim();
    if (trimmedName.length > 40) {
      setError('Отображаемое имя не должно быть длиннее 40 символов');
      return;
    }

    const loginError = validateLogin(login);
    if (loginError) {
      setError(loginError);
      return;
    }

    const normalizedLogin = login.trim().toLowerCase();
    const trimmedEmail = profileEmail.trim().toLowerCase();
    const currentAuthEmail = (user.email ?? '').trim().toLowerCase();
    const hasRealAuthEmail =
      Boolean(currentAuthEmail) && !isSyntheticEmail(currentAuthEmail);

    if (trimmedEmail) {
      const emailErr = validateEmail(trimmedEmail);
      if (emailErr) {
        setError(emailErr);
        return;
      }
    } else if (hasRealAuthEmail) {
      setError('Email нельзя удалить из профиля');
      return;
    }

    const targetEmail = trimmedEmail
      ? trimmedEmail
      : hasRealAuthEmail
        ? currentAuthEmail
        : loginToAuthEmail(normalizedLogin);
    const currentEmail = currentAuthEmail;
    const currentSavedProfileEmail = extractProfileEmail(user);
    const currentLogin = extractUserLogin(user).toLowerCase();
    const currentName = extractDisplayName(user);

    const emailChanged = targetEmail !== currentEmail;
    const recoveryMetaChanged =
      trimmedEmail !== currentSavedProfileEmail;
    const loginMetaChanged = normalizedLogin !== currentLogin;
    const nameChanged = trimmedName !== currentName;
    const wantsPasswordChange = Boolean(newPassword || confirmPassword);

    if (wantsPasswordChange) {
      if (newPassword.length < 6) {
        setError('Новый пароль должен содержать минимум 6 символов');
        return;
      }
      if (newPassword !== confirmPassword) {
        setError('Пароли не совпадают');
        return;
      }
    }

    if (
      !emailChanged &&
      !recoveryMetaChanged &&
      !loginMetaChanged &&
      !nameChanged &&
      !wantsPasswordChange
    ) {
      onClose();
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const nextMetadata = {
        ...user.user_metadata,
        username: normalizedLogin,
        display_name: trimmedName || null,
        recovery_email: trimmedEmail || null,
      };

      const updatePayload: {
        email?: string;
        password?: string;
        data: Record<string, unknown>;
      } = {
        data: nextMetadata,
      };

      if (emailChanged) {
        updatePayload.email = targetEmail;
      }
      if (wantsPasswordChange) {
        updatePayload.password = newPassword;
      }

      const { data, error: updateError } = await supabase.auth.updateUser(
        updatePayload
      );

      if (updateError) {
        setError(translateAuthError(updateError.message));
        return;
      }

      if (data.user) {
        const emailAppliedImmediately =
          !emailChanged || data.user.email?.toLowerCase() === targetEmail;

        if (!emailAppliedImmediately) {
          // Restore username metadata to match active auth email so UI and login stay in sync
          const fallbackLogin = (data.user.email ?? '')
            .replace(/@payplan\.app$/i, '')
            .toLowerCase();
          const { data: synced } = await supabase.auth.updateUser({
            data: {
              ...data.user.user_metadata,
              username: fallbackLogin,
              display_name: trimmedName || null,
            },
          });
          onUserUpdated(synced.user ?? data.user);
          setError(
            'Для мгновенной смены логина отключите «Confirm email» / «Secure email change» в настройках Supabase Auth.'
          );
          if (nameChanged || wantsPasswordChange) {
            onNotify(
              wantsPasswordChange && nameChanged
                ? 'Имя и пароль обновлены'
                : wantsPasswordChange
                  ? 'Пароль обновлён'
                  : 'Отображаемое имя обновлено',
              'success'
            );
          }
          return;
        }

        onUserUpdated(data.user);
      }

      onNotify('Профиль обновлён', 'success');
      onClose();
    } catch {
      setError('Не удалось сохранить профиль. Проверьте соединение.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet isOpen={isOpen} onClose={onClose} title="Профиль">
      <form autoComplete="off" onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs leading-relaxed">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label
            htmlFor="member-alias-input"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Отображаемое имя
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="member-alias-input"
              name="member-alias-input"
              {...NO_AUTOFILL_TEXT_INPUT_PROPS}
              enterKeyHint="next"
              maxLength={40}
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Например: Данила"
              className="w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
            />
          </div>
          <p className="text-[11px] text-slate-400 mt-1.5">
            Показывается в шапке и списке участников (если пусто — используется логин)
          </p>
        </div>

        <div>
          <label
            htmlFor="member-handle-input"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Логин
          </label>
          <div className="relative">
            <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="member-handle-input"
              name="member-handle-input"
              {...NO_AUTOFILL_RAW_INPUT_PROPS}
              enterKeyHint="next"
              required
              value={login}
              onChange={(e) => {
                setLogin(e.target.value);
                if (error) setError(null);
              }}
              placeholder="Например: alex_home"
              className="w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
            />
          </div>
          <p className="text-[11px] text-slate-400 mt-1.5">
            Используется для входа: латиница, цифры, «_», «-», «.» без кириллицы
          </p>
        </div>

        <div>
          <label
            htmlFor="member-contact-input"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Email (для восстановления пароля)
          </label>
          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="member-contact-input"
              name="member-contact-input"
              {...NO_AUTOFILL_RAW_INPUT_PROPS}
              inputMode="email"
              enterKeyHint="next"
              value={profileEmail}
              onChange={(e) => {
                setProfileEmail(e.target.value);
                if (error) setError(null);
              }}
              placeholder="name@example.com"
              className="w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
            />
          </div>
          <p className="text-[11px] text-slate-400 mt-1.5">
            При сбросе пароля система сверяет введённую почту с этим адресом
          </p>
        </div>

        <div className="pt-2 border-t border-slate-100 space-y-3">
          <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
            Смена пароля (необязательно)
          </span>

          <div>
            <label
              htmlFor="member-code-a"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Новый пароль
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="member-code-a"
                name="member-code-a"
                {...NO_AUTOFILL_RAW_INPUT_PROPS}
                type={
                  typeof CSS !== 'undefined' &&
                  typeof CSS.supports === 'function' &&
                  CSS.supports('-webkit-text-security', 'disc')
                    ? 'search'
                    : 'password'
                }
                enterKeyHint="next"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Оставьте пустым, чтобы не менять"
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all masked-secret-input"
              />
            </div>
          </div>

          {newPassword.length > 0 && (
            <div>
              <label
                htmlFor="member-code-b"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Повторите новый пароль
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="member-code-b"
                  name="member-code-b"
                  {...NO_AUTOFILL_RAW_INPUT_PROPS}
                  type={
                    typeof CSS !== 'undefined' &&
                    typeof CSS.supports === 'function' &&
                    CSS.supports('-webkit-text-security', 'disc')
                      ? 'search'
                      : 'password'
                  }
                  enterKeyHint="done"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Минимум 6 символов"
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all masked-secret-input"
                />
              </div>
            </div>
          )}
        </div>

        {/* Notifications toggle */}
        <div className="pt-2 border-t border-slate-100">
          <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
            Уведомления
          </span>
          <button
            type="button"
            disabled={pushBusy || pushStatus === 'unsupported'}
            onClick={onTogglePush}
            className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl border text-left transition-colors ${
              pushStatus === 'enabled'
                ? 'border-blue-200 bg-blue-50/70 text-blue-950'
                : pushStatus === 'blocked'
                  ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                  : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100/80'
            } disabled:opacity-60`}
          >
            <div className="flex items-center gap-3 min-w-0">
              {pushStatus === 'blocked' || pushStatus === 'unsupported' ? (
                <BellOff className="w-4 h-4 text-amber-600 shrink-0" />
              ) : (
                <Bell
                  className={`w-4 h-4 shrink-0 ${
                    pushStatus === 'enabled' ? 'text-blue-600' : 'text-slate-400'
                  }`}
                />
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium leading-tight">
                  Push-уведомления
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {pushStatus === 'enabled'
                    ? 'Включены'
                    : pushStatus === 'blocked'
                      ? 'Заблокированы в браузере (разрешите в настройках сайта)'
                      : pushStatus === 'unsupported'
                        ? 'Не поддерживаются в этом браузере'
                        : 'Выключены — нажмите, чтобы включить'}
                </p>
              </div>
            </div>

            {pushBusy ? (
              <Loader2 className="w-4 h-4 animate-spin text-slate-500 shrink-0" />
            ) : pushStatus !== 'blocked' && pushStatus !== 'unsupported' ? (
              <span
                className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                  pushStatus === 'enabled'
                    ? 'bg-blue-600 justify-end'
                    : 'bg-slate-300 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
              </span>
            ) : null}
          </button>

          {/* "По пути домой" Evening Digest Settings */}
          <div className="mt-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Clock
                  className={`w-4 h-4 shrink-0 ${
                    digestSettings.digestEnabled
                      ? 'text-blue-600'
                      : 'text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 leading-tight">
                    По пути домой
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Вечерний дайджест покупок на «Сегодня»
                  </p>
                </div>
              </div>

              {digestLoading || digestSaving ? (
                <Loader2 className="w-4 h-4 animate-spin text-slate-400 shrink-0" />
              ) : (
                <button
                  type="button"
                  role="switch"
                  aria-checked={digestSettings.digestEnabled}
                  aria-label="Включить напоминание «По пути домой»"
                  onClick={() =>
                    persistDigestSettings({
                      ...digestSettings,
                      digestEnabled: !digestSettings.digestEnabled,
                    })
                  }
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                    digestSettings.digestEnabled
                      ? 'bg-blue-600 justify-end'
                      : 'bg-slate-300 justify-start'
                  }`}
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-xs" />
                </button>
              )}
            </div>

            {digestSettings.digestEnabled && (
              <div className="pt-2.5 border-t border-slate-200/70 space-y-3">
                {/* Time + Timezone */}
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <label
                      htmlFor="digest-time"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Время напоминания
                    </label>
                    <p className="text-[11px] text-slate-400">
                      Часовой пояс: {digestSettings.timezone}
                    </p>
                  </div>
                  <input
                    id="digest-time"
                    type="time"
                    value={digestSettings.digestTime}
                    onChange={(e) => {
                      const nextValue = e.target.value.trim();
                      if (!nextValue) return;
                      persistDigestSettings({
                        ...digestSettings,
                        digestTime: nextValue,
                      });
                    }}
                    className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
                  />
                </div>

                {/* Days of week */}
                <div>
                  <span className="block text-xs font-medium text-slate-700 mb-1.5">
                    Дни недели
                  </span>
                  <div className="grid grid-cols-7 gap-1">
                    {DIGEST_WEEKDAYS.map((day) => {
                      const active = digestSettings.digestDays.includes(day.id);
                      return (
                        <button
                          key={day.id}
                          type="button"
                          onClick={() => handleToggleDigestDay(day.id)}
                          className={`py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                            active
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          {day.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Lists selection */}
                <div>
                  <span className="block text-xs font-medium text-slate-700 mb-1">
                    Списки для напоминания
                  </span>
                  <p className="text-[11px] text-slate-400 mb-1.5">
                    Если не выбрано ни одного — проверяются все активные планы
                  </p>
                  {activePlans.length === 0 ? (
                    <p className="text-xs text-slate-400">Нет активных планов</p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {activePlans.map((plan) => {
                        const selected = digestSettings.listIds.includes(plan.id);
                        return (
                          <button
                            key={plan.id}
                            type="button"
                            onClick={() => handleToggleDigestList(plan.id)}
                            className={`px-2.5 py-1 rounded-xl text-xs font-medium border transition-colors ${
                              selected
                                ? 'bg-blue-600 text-white border-blue-600'
                                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {plan.title}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <button
          type="submit"
          disabled={saving || !login.trim()}
          className="w-full py-3.5 rounded-2xl bg-slate-900 text-white font-semibold text-base shadow-lg shadow-slate-900/15 hover:bg-slate-800 active:scale-[0.99] disabled:opacity-45 disabled:pointer-events-none transition-all flex items-center justify-center gap-2"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>Сохранить</span>
        </button>
      </form>
    </BottomSheet>
  );
}
