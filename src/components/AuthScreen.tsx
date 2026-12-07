import { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Link2,
  Loader2,
  Lock,
  Mail,
  ShoppingBag,
  User,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  loginToAuthEmail,
  translateAuthError,
  validateEmail,
  validateLogin,
  validateStrictUsername,
  validateStrongPassword,
} from '../utils/auth';
import { PasswordHints } from './PasswordHints';

interface AuthScreenProps {
  inviteNotice?: boolean;
  wishlistNotice?: boolean;
  onBackToWishlist?: () => void;
}

export function AuthScreen({
  inviteNotice = false,
  wishlistNotice = false,
  onBackToWishlist,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [login, setLogin] = useState('');
  const [registerEmail, setRegisterEmail] = useState('');
  const [registerName, setRegisterName] = useState('');
  const [resetLogin, setResetLogin] = useState('');
  const [resetEmail, setResetEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  const registerEmailError =
    registerEmail.length > 0 ? validateEmail(registerEmail) : null;
  const registerNameError =
    registerName.length > 0 ? validateStrictUsername(registerName) : null;
  const registerPasswordError =
    password.length > 0 ? validateStrongPassword(password) : null;
  const resetLoginError =
    resetLogin.length > 0 ? validateLogin(resetLogin) : null;
  const resetEmailError =
    resetEmail.length > 0 ? validateEmail(resetEmail) : null;

  const isRegisterValid =
    !validateEmail(registerEmail) &&
    !validateStrictUsername(registerName) &&
    !validateStrongPassword(password);

  const handleTogglePassword = () => {
    const input = passwordInputRef.current;
    const wasFocused = input !== null && document.activeElement === input;
    const selStart = input?.selectionStart ?? null;
    const selEnd = input?.selectionEnd ?? null;

    setShowPassword((prev) => !prev);

    if (wasFocused && input) {
      requestAnimationFrame(() => {
        input.focus({ preventScroll: true });
        if (selStart !== null && selEnd !== null) {
          try {
            input.setSelectionRange(selStart, selEnd);
          } catch {
            // Ignore selection range errors on unsupported input types
          }
        }
      });
    }
  };

  const switchMode = (nextMode: 'login' | 'register' | 'forgot') => {
    setMode(nextMode);
    setError(null);
    setInfoMessage(null);
    if (nextMode === 'forgot') {
      const trimmedLogin = login.trim();
      if (trimmedLogin.includes('@') && !resetEmail) {
        setResetEmail(trimmedLogin);
      } else if (trimmedLogin && !trimmedLogin.includes('@') && !resetLogin) {
        setResetLogin(trimmedLogin);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;

    setError(null);
    setInfoMessage(null);

    if (mode === 'forgot') {
      const loginErr = validateLogin(resetLogin);
      if (loginErr) {
        setError(loginErr);
        return;
      }
      const emailErr = validateEmail(resetEmail);
      if (emailErr) {
        setError(emailErr);
        return;
      }

      const normalizedResetLogin = resetLogin.trim().toLowerCase();
      const normalizedResetEmail = resetEmail.trim().toLowerCase();
      setLoading(true);
      try {
        const res = await fetch('/api/auth/request-password-reset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            login: normalizedResetLogin,
            email: normalizedResetEmail,
            redirectTo: window.location.origin,
          }),
        });

        const contentType = res.headers.get('content-type') ?? '';
        if (!contentType.includes('application/json')) {
          setError(
            'Серверная проверка соответствия логина и Email (/api/auth/request-password-reset) доступна через wrangler dev или после деплоя на Cloudflare.'
          );
          return;
        }

        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          error?: string;
        } | null;

        if (!res.ok || !data?.ok) {
          setError(
            data?.error ||
              'Указанный Email не совпадает с почтой, сохранённой в профиле этого пользователя.'
          );
          return;
        }

        setInfoMessage(
          `Почта подтверждена. Письмо для сброса пароля отправлено на ${normalizedResetEmail}. Перейдите по ссылке из письма, чтобы задать новый пароль.`
        );
      } catch {
        setError('Не удалось подключиться к серверу. Проверьте сеть.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'login') {
      const loginError = validateLogin(login);
      if (loginError) {
        setError(loginError);
        return;
      }
      if (password.length < 6) {
        setError('Пароль должен содержать минимум 6 символов');
        return;
      }

      const authEmail = loginToAuthEmail(login.trim().toLowerCase());
      setLoading(true);
      try {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: authEmail,
          password,
        });
        if (signInError) {
          setError(translateAuthError(signInError.message));
        }
      } catch {
        setError('Не удалось подключиться к серверу. Проверьте сеть.');
      } finally {
        setLoading(false);
      }
      return;
    }

    // mode === 'register'
    const emailError = validateEmail(registerEmail);
    if (emailError) {
      setError(emailError);
      return;
    }
    const nameError = validateStrictUsername(registerName);
    if (nameError) {
      setError(nameError);
      return;
    }
    const pwdError = validateStrongPassword(password);
    if (pwdError) {
      setError(pwdError);
      return;
    }

    const normalizedEmail = registerEmail.trim().toLowerCase();
    const cleanName = registerName.trim();

    setLoading(true);
    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: normalizedEmail,
        password,
        options: {
          emailRedirectTo: window.location.origin,
          data: {
            username: cleanName,
            display_name: cleanName,
            recovery_email: normalizedEmail,
          },
        },
      });
      if (signUpError) {
        setError(translateAuthError(signUpError.message));
      } else if (data.user && !data.session) {
        setInfoMessage(
          `Аккаунт создан для ${normalizedEmail}. Проверьте почту для подтверждения Email или войдите после активации.`
        );
        setLogin(normalizedEmail);
        setMode('login');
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
            Незабудь
          </h1>
          <p className="text-sm text-slate-500">
            Совместный планировщик покупок
          </p>
        </div>

        {/* Auth Card */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-sm space-y-5">
          {onBackToWishlist && (
            <button
              type="button"
              onClick={onBackToWishlist}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Вернуться к вишлисту</span>
            </button>
          )}

          {inviteNotice && (
            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-blue-50 border border-blue-200 text-blue-900 text-xs leading-relaxed">
              <Link2 className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
              <span>
                Войдите или зарегистрируйтесь, чтобы просмотреть приглашение в
                общий список покупок.
              </span>
            </div>
          )}

          {wishlistNotice && (
            <div className="flex items-start gap-2.5 p-3 rounded-2xl bg-violet-50 border border-violet-200 text-violet-900 text-xs leading-relaxed">
              <Link2 className="w-4 h-4 shrink-0 mt-0.5 text-violet-600" />
              <span>
                Войдите или зарегистрируйтесь, чтобы сохранить вишлист к себе и
                управлять своими бронями с любого устройства.
              </span>
            </div>
          )}

          {mode === 'forgot' ? (
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Назад ко входу</span>
              </button>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Сброс пароля
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-2 p-1 rounded-2xl bg-slate-100">
              <button
                type="button"
                onClick={() => switchMode('login')}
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
                onClick={() => switchMode('register')}
                className={`py-2 px-3 rounded-xl text-sm font-semibold transition-all ${
                  mode === 'register'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Регистрация
              </button>
            </div>
          )}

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
            {mode === 'forgot' ? (
              <>
                <div>
                  <label
                    htmlFor="auth-reset-login"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
                  >
                    Логин аккаунта *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-reset-login"
                      type="text"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                      value={resetLogin}
                      onChange={(e) => {
                        setResetLogin(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="Например: alex_home"
                      className={`w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all ${
                        resetLoginError ? 'border-rose-300' : 'border-slate-200'
                      }`}
                    />
                  </div>
                  {resetLoginError && (
                    <p className="text-[11px] font-medium text-rose-600 mt-1.5">
                      {resetLoginError}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="auth-reset-email"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
                  >
                    Email из профиля *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-reset-email"
                      type="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                      value={resetEmail}
                      onChange={(e) => {
                        setResetEmail(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="name@example.com"
                      className={`w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all ${
                        resetEmailError ? 'border-rose-300' : 'border-slate-200'
                      }`}
                    />
                  </div>
                  <p
                    className={`text-[11px] mt-1.5 ${
                      resetEmailError
                        ? 'text-rose-600 font-medium'
                        : 'text-slate-400'
                    }`}
                  >
                    {resetEmailError ??
                      'Для защиты от кражи аккаунта Email должен совпадать с почтой в профиле'}
                  </p>
                </div>
              </>
            ) : mode === 'register' ? (
              <>
                <div>
                  <label
                    htmlFor="auth-register-email"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
                  >
                    Email *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-register-email"
                      type="email"
                      autoComplete="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                      value={registerEmail}
                      onChange={(e) => {
                        setRegisterEmail(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="name@example.com"
                      className={`w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all ${
                        registerEmailError
                          ? 'border-rose-300'
                          : 'border-slate-200'
                      }`}
                    />
                  </div>
                  <p
                    className={`text-[11px] mt-1.5 ${
                      registerEmailError
                        ? 'text-rose-600 font-medium'
                        : registerEmail.trim()
                          ? 'text-emerald-600 font-medium'
                          : 'text-slate-400'
                    }`}
                  >
                    {registerEmailError ??
                      (registerEmail.trim()
                        ? 'Email в корректном формате'
                        : 'Понадобится для входа и восстановления пароля')}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="auth-register-name"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
                  >
                    Логин / имя *
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="auth-register-name"
                      type="text"
                      autoComplete="username"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      required
                      maxLength={20}
                      value={registerName}
                      onChange={(e) => {
                        setRegisterName(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="Например: alex_home или Данил"
                      className={`w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all ${
                        registerNameError
                          ? 'border-rose-300'
                          : 'border-slate-200'
                      }`}
                    />
                  </div>
                  <p
                    className={`text-[11px] mt-1.5 ${
                      registerNameError
                        ? 'text-rose-600 font-medium'
                        : registerName.trim()
                          ? 'text-emerald-600 font-medium'
                          : 'text-slate-400'
                    }`}
                  >
                    {registerNameError ??
                      (registerName.trim()
                        ? 'Логин/имя подходит'
                        : 'От 3 до 20 символов, без пробелов и повторов вроде «aaa»/«111»')}
                  </p>
                </div>
              </>
            ) : (
              <div>
                <label
                  htmlFor="auth-login"
                  className="block text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5"
                >
                  Email или логин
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
                    placeholder="name@example.com или alex_home"
                    className="w-full pl-10 pr-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all"
                  />
                </div>
              </div>
            )}

            {mode !== 'forgot' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="auth-password"
                    className="block text-xs font-semibold uppercase tracking-wider text-slate-500"
                  >
                    Пароль
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => switchMode('forgot')}
                      className="text-xs font-medium text-blue-600 hover:text-blue-700 transition-colors"
                    >
                      Забыли пароль?
                    </button>
                  )}
                </div>

                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={passwordInputRef}
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={
                      mode === 'login' ? 'current-password' : 'new-password'
                    }
                    required
                    minLength={mode === 'register' ? 8 : 6}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={
                      mode === 'register'
                        ? 'Минимум 8 символов (буквы и цифры)'
                        : 'Введите пароль'
                    }
                    className={`w-full pl-10 pr-11 py-3 rounded-2xl bg-slate-50 border text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:bg-white transition-all ${
                      mode === 'register' && registerPasswordError
                        ? 'border-rose-300'
                        : 'border-slate-200'
                    }`}
                  />
                  <button
                    type="button"
                    tabIndex={-1}
                    onPointerDown={(e) => e.preventDefault()}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleTogglePassword}
                    aria-label={
                      showPassword ? 'Скрыть пароль' : 'Показать пароль'
                    }
                    title={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 active:bg-slate-200 transition-colors absolute right-1.5 top-1/2 -translate-y-1/2"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>

                {mode === 'register' && (
                  <PasswordHints password={password} />
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={
                loading ||
                (mode === 'forgot'
                  ? Boolean(validateLogin(resetLogin)) ||
                    Boolean(validateEmail(resetEmail))
                  : mode === 'register'
                    ? !isRegisterValid
                    : !login.trim() || password.length < 6)
              }
              className="w-full py-3.5 rounded-2xl bg-slate-900 text-white font-semibold text-sm shadow-lg shadow-slate-900/15 hover:bg-slate-800 active:scale-[0.99] disabled:opacity-45 disabled:pointer-events-none transition-all flex items-center justify-center gap-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {mode === 'forgot'
                  ? 'Отправить письмо'
                  : mode === 'login'
                    ? 'Войти'
                    : 'Создать аккаунт'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
