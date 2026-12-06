import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Link2,
  Loader2,
  Lock,
  ShoppingBag,
  User,
} from 'lucide-react';
import { supabase } from '../lib/supabase';

const SYNTHETIC_DOMAIN = 'payplan.app';
const CYRILLIC_REGEX = /[а-яА-ЯёЁ]/;
const LOGIN_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9._-]{1,30}[a-zA-Z0-9])?$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateLogin(raw: string): string | null {
  const value = raw.trim();
  if (!value) return 'Введите логин';
  if (CYRILLIC_REGEX.test(value)) {
    return 'Кириллица в логине запрещена. Используйте латинские буквы и цифры.';
  }
  if (value.includes(' ')) {
    return 'Логин не должен содержать пробелы';
  }
  if (value.includes('@')) {
    if (!EMAIL_REGEX.test(value)) {
      return 'Введите корректный логин или email без пробелов и кириллицы';
    }
    return null;
  }
  if (value.length < 3) {
    return 'Логин должен содержать минимум 3 символа';
  }
  if (value.includes('..') || !LOGIN_REGEX.test(value)) {
    return 'Допустимы только латинские буквы, цифры и символы «_», «-», «.» (без двух точек подряд и спецсимволов по краям)';
  }
  return null;
}

function loginToAuthEmail(login: string): string {
  const normalized = login.trim().toLowerCase();
  return normalized.includes('@')
    ? normalized
    : `${normalized}@${SYNTHETIC_DOMAIN}`;
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Неверный логин или пароль';
  }
  if (lower.includes('email not confirmed')) {
    return 'Вход заблокирован настройкой подтверждения Email в Supabase. Отключите «Confirm email» в Authentication → Providers → Email.';
  }
  if (lower.includes('user already registered')) {
    return 'Этот логин уже занят';
  }
  if (lower.includes('password should be at least')) {
    return 'Пароль должен содержать минимум 6 символов';
  }
  if (lower.includes('unable to validate email')) {
    return 'Недопустимый формат логина';
  }
  return message;
}

interface AuthScreenProps {
  inviteNotice?: boolean;
}

export function AuthScreen({ inviteNotice = false }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;

    const loginError = validateLogin(login);
    if (loginError) {
      setError(loginError);
      return;
    }
    if (password.length < 6) {
      setError('Пароль должен содержать минимум 6 символов');
      return;
    }

    const normalizedLogin = login.trim().toLowerCase();
    const authEmail = loginToAuthEmail(normalizedLogin);

    setLoading(true);
    setError(null);
    setInfoMessage(null);

    try {
      if (mode === 'login') {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: authEmail,
          password,
        });
        if (signInError) {
          setError(translateAuthError(signInError.message));
        }
      } else {
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: authEmail,
          password,
          options: {
            data: {
              username: normalizedLogin,
            },
          },
        });
        if (signUpError) {
          setError(translateAuthError(signUpError.message));
        } else if (data.user && !data.session) {
          setInfoMessage(
            'Логин создан, но в Supabase включено подтверждение Email. Отключите «Confirm email» в Authentication → Providers → Email и войдите снова.'
          );
          setMode('login');
        }
      }
    } catch {
      setError('Не удалось подключиться к серверу. Проверьте сеть.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col justify-center px-5 py-10">
      <div className="w-full max-w-sm mx-auto space-y-6">
        {/* Brand header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-slate-900 text-white flex items-center justify-center mx-auto shadow-lg shadow-slate-900/15">
            <ShoppingBag className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            PayPlan
          </h1>
          <p className="text-sm text-slate-500">
            Семейный планировщик покупок с синхронизацией
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-sm space-y-5">
          {inviteNotice && (
            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-xs leading-relaxed">
              <Link2 className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
              <span>
                Войдите или зарегистрируйтесь, чтобы открыть приглашение в общий план покупок.
              </span>
            </div>
          )}

          {/* Mode Switcher */}
          <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-100">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 px-3 rounded-xl text-sm font-semibold transition-all ${
                mode === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Вход
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
                setInfoMessage(null);
              }}
              className={`py-2 px-3 rounded-xl text-sm font-semibold transition-all ${
                mode === 'register'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Регистрация
            </button>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {infoMessage && (
            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs leading-relaxed">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{infoMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label
                htmlFor="auth-login"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
              >
                Логин
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-login"
                  type="text"
                  autoComplete="username"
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
              {mode === 'register' && (
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Латинские буквы, цифры, «_», «-» или «.» (без кириллицы)
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="auth-password"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
              >
                Пароль
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="auth-password"
                  type="password"
                  autoComplete={
                    mode === 'login' ? 'current-password' : 'new-password'
                  }
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Минимум 6 символов"
                  className="w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || !login.trim() || password.length < 6}
              className="w-full py-3.5 rounded-2xl bg-slate-900 text-white font-semibold text-sm shadow-lg shadow-slate-900/15 hover:bg-slate-800 active:scale-[0.99] disabled:opacity-45 disabled:pointer-events-none transition-all flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {mode === 'login' ? 'Войти' : 'Создать аккаунт'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
