import { useEffect, useState } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import {
  AlertCircle,
  AtSign,
  Bell,
  BellOff,
  Loader2,
  Lock,
  Send,
  User,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  extractDisplayName,
  extractUserLogin,
  loginToAuthEmail,
  translateAuthError,
  validateLogin,
} from '../utils/auth';
import type { PushToggleStatus } from '../utils/pushNotifications';
import { BottomSheet } from './BottomSheet';

interface ProfileSheetProps {
  isOpen: boolean;
  onClose: () => void;
  user: SupabaseUser;
  pushStatus: PushToggleStatus;
  pushBusy?: boolean;
  testPushBusy?: boolean;
  onTogglePush: () => void;
  onTestPush: () => void;
  onUserUpdated: (user: SupabaseUser) => void;
  onNotify: (message: string, tone?: 'info' | 'success') => void;
}

export function ProfileSheet({
  isOpen,
  onClose,
  user,
  pushStatus,
  pushBusy = false,
  testPushBusy = false,
  onTogglePush,
  onTestPush,
  onUserUpdated,
  onNotify,
}: ProfileSheetProps) {
  const [displayName, setDisplayName] = useState('');
  const [login, setLogin] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDisplayName(extractDisplayName(user));
    setLogin(extractUserLogin(user));
    setNewPassword('');
    setConfirmPassword('');
    setError(null);
  }, [isOpen, user]);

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
    const targetEmail = loginToAuthEmail(normalizedLogin);
    const currentEmail = (user.email ?? '').toLowerCase();
    const currentLogin = extractUserLogin(user).toLowerCase();
    const currentName = extractDisplayName(user);

    const emailChanged = targetEmail !== currentEmail;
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
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs leading-relaxed">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <div>
          <label
            htmlFor="profile-display-name"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Отображаемое имя
          </label>
          <div className="relative">
            <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="profile-display-name"
              type="text"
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
            htmlFor="profile-login"
            className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
          >
            Логин
          </label>
          <div className="relative">
            <AtSign className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="profile-login"
              type="text"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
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

        <div className="pt-2 border-t border-slate-100 space-y-3">
          <span className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
            Смена пароля (необязательно)
          </span>

          <div>
            <label
              htmlFor="profile-new-password"
              className="block text-xs font-medium text-slate-600 mb-1"
            >
              Новый пароль
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="profile-new-password"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Оставьте пустым, чтобы не менять"
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
              />
            </div>
          </div>

          {newPassword.length > 0 && (
            <div>
              <label
                htmlFor="profile-confirm-password"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Повторите новый пароль
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="profile-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (error) setError(null);
                  }}
                  placeholder="Минимум 6 символов"
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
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

          <button
            type="button"
            disabled={testPushBusy || pushBusy || pushStatus === 'unsupported'}
            onClick={onTestPush}
            className="mt-2 w-full py-2.5 px-3.5 rounded-2xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 active:scale-[0.99] disabled:opacity-50 transition-all text-xs font-semibold flex items-center justify-center gap-2"
          >
            {testPushBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5 text-blue-600" />
            )}
            <span>Тест пуша</span>
          </button>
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
