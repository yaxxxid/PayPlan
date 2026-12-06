import { useEffect, useState } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { AlertCircle, AtSign, Loader2, User } from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  extractDisplayName,
  extractUserLogin,
  loginToAuthEmail,
  translateAuthError,
  validateLogin,
} from '../utils/auth';
import { BottomSheet } from './BottomSheet';

interface ProfileSheetProps {
  isOpen: boolean;
  onClose: () => void;
  user: SupabaseUser;
  onUserUpdated: (user: SupabaseUser) => void;
  onNotify: (message: string, tone?: 'info' | 'success') => void;
}

export function ProfileSheet({
  isOpen,
  onClose,
  user,
  onUserUpdated,
  onNotify,
}: ProfileSheetProps) {
  const [displayName, setDisplayName] = useState('');
  const [login, setLogin] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDisplayName(extractDisplayName(user));
    setLogin(extractUserLogin(user));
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

    if (!emailChanged && !loginMetaChanged && !nameChanged) {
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

      const { data, error: updateError } = await supabase.auth.updateUser(
        emailChanged
          ? { email: targetEmail, data: nextMetadata }
          : { data: nextMetadata }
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
          if (nameChanged) {
            onNotify('Отображаемое имя обновлено', 'success');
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
