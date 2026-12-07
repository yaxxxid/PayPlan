import { useState } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import {
  AlertCircle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  doesEmailMatchProfile,
  extractProfileEmail,
  translateAuthError,
  validateEmail,
  validateStrongPassword,
} from '../utils/auth';
import { PasswordHints } from './PasswordHints';

interface PasswordRecoveryModalProps {
  isOpen: boolean;
  user: SupabaseUser;
  onSuccess: () => void;
  onCancel: () => void;
}

export function PasswordRecoveryModal({
  isOpen,
  user,
  onSuccess,
  onCancel,
}: PasswordRecoveryModalProps) {
  const [confirmEmail, setConfirmEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const profileEmail = extractProfileEmail(user);
  const emailFormatError =
    confirmEmail.length > 0 ? validateEmail(confirmEmail) : null;
  const emailMismatch =
    Boolean(confirmEmail.trim()) &&
    !emailFormatError &&
    !doesEmailMatchProfile(user, confirmEmail);
  const pwdError = validateStrongPassword(newPassword);
  const confirmMismatch =
    confirmPassword.length > 0 && newPassword !== confirmPassword;

  const canSubmit =
    Boolean(profileEmail) &&
    doesEmailMatchProfile(user, confirmEmail) &&
    !pwdError &&
    newPassword === confirmPassword &&
    !saving;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || saving) return;

    if (!profileEmail) {
      setError(
        'В профиле аккаунта не указана электронная почта. Восстановление пароля невозможно.'
      );
      return;
    }

    const emailErr = validateEmail(confirmEmail);
    if (emailErr) {
      setError(emailErr);
      return;
    }

    if (!doesEmailMatchProfile(user, confirmEmail)) {
      setError(
        'Введённый Email не совпадает с электронной почтой, сохранённой в профиле.'
      );
      return;
    }

    const validationErr = validateStrongPassword(newPassword);
    if (validationErr) {
      setError(validationErr);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Пароли не совпадают');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const { error: updErr } = await supabase.auth.updateUser({
        password: newPassword,
      });
      if (updErr) {
        setError(translateAuthError(updErr.message));
        return;
      }
      setConfirmEmail('');
      setNewPassword('');
      setConfirmPassword('');
      onSuccess();
    } catch {
      setError('Не удалось обновить пароль. Попробуйте ещё раз.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center">
      <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-[2px] animate-fade-in" />

      <div className="relative z-10 w-full max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl animate-slide-up space-y-4">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5" />
          </span>
          <div>
            <h2 className="text-lg font-bold text-slate-900 leading-tight">
              Восстановление пароля
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Подтвердите Email из профиля и задайте новый пароль
            </p>
          </div>
        </div>

        {!profileEmail && (
          <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs leading-relaxed">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              В профиле этого аккаунта не указана реальная электронная почта —
              восстановление пароля заблокировано.
            </span>
          </div>
        )}

        {error && (
          <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs leading-relaxed">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label
              htmlFor="recovery-confirm-email"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
            >
              Email из профиля *
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="recovery-confirm-email"
                type="email"
                autoComplete="email"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                autoFocus
                required
                value={confirmEmail}
                onChange={(e) => {
                  setConfirmEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Введите Email, указанный в профиле"
                className={`w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all ${
                  emailFormatError || emailMismatch
                    ? 'border-rose-300'
                    : 'border-slate-200'
                }`}
              />
            </div>
            {(emailFormatError || emailMismatch) && (
              <p className="text-[11px] font-medium text-rose-600 mt-1.5">
                {emailFormatError ??
                  'Введённый Email не совпадает с почтой, сохранённой в профиле'}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="recovery-new-password"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
            >
              Новый пароль
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="recovery-new-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Минимум 8 символов (буквы и цифры)"
                className="w-full pl-10 pr-11 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors absolute right-1.5 top-1/2 -translate-y-1/2"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>

            <PasswordHints password={newPassword} />
          </div>

          <div>
            <label
              htmlFor="recovery-confirm-password"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
            >
              Повторите пароль
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="recovery-confirm-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Введите пароль ещё раз"
                className={`w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all ${
                  confirmMismatch ? 'border-rose-300' : 'border-slate-200'
                }`}
              />
            </div>
            {confirmMismatch && (
              <p className="text-[11px] font-medium text-rose-600 mt-1.5">
                Пароли не совпадают
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={onCancel}
              className="px-4 py-3.5 rounded-2xl bg-slate-100 text-slate-700 font-semibold text-sm hover:bg-slate-200 transition-all disabled:opacity-50"
            >
              Позже
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex-1 py-3.5 rounded-2xl bg-slate-900 text-white font-semibold text-sm shadow-lg shadow-slate-900/15 hover:bg-slate-800 active:scale-[0.99] disabled:opacity-45 disabled:pointer-events-none transition-all flex items-center justify-center gap-2"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Сохранить пароль</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
