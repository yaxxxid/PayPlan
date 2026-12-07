import type { User } from '@supabase/supabase-js';

export const SYNTHETIC_DOMAIN = 'payplan.app';
const CYRILLIC_REGEX = /[а-яА-ЯёЁ]/;
const LOGIN_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9._-]{1,30}[a-zA-Z0-9])?$/;
const STRICT_USERNAME_CHARS_REGEX =
  /^[\p{L}\p{N}](?:[\p{L}\p{N}._-]{1,18}[\p{L}\p{N}])$/u;
const STRICT_EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PRIMITIVE_PASSWORDS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '01234567',
  '87654321',
  '987654321',
  '00000000',
  '11111111',
  '22222222',
  'qwerty12',
  'qwerty123',
  'qwerty1234',
  'qwertyui',
  'qwertyuiop',
  'asdfgh12',
  'asdfghjk',
  'zxcvbn12',
  'zxcvbnm1',
  'password',
  'password1',
  'password12',
  'password123',
  'pass1234',
  'passw0rd',
  'p@ssword1',
  'admin123',
  'admin1234',
  'welcome1',
  'letmein1',
  'abc12345',
  'abcd1234',
  '1q2w3e4r',
  '1qaz2wsx',
  'q1w2e3r4',
  'iloveyou1',
  'test1234',
  'user1234',
  'йцукен123',
  'пароль12',
  'пароль123',
  'привет123',
]);

export function validateEmail(raw: string): string | null {
  const value = raw.trim();
  if (!value) return 'Введите Email';
  if (/\s/.test(value)) {
    return 'Email не должен содержать пробелы';
  }
  if (CYRILLIC_REGEX.test(value)) {
    return 'Email должен быть указан латиницей';
  }
  if (
    value.length > 254 ||
    value.includes('..') ||
    !STRICT_EMAIL_REGEX.test(value)
  ) {
    return 'Введите корректный Email (например: name@example.com)';
  }
  return null;
}

export function validateStrictUsername(raw: string): string | null {
  const value = raw.trim();
  if (!value) return 'Введите логин или имя';
  if (/\s/.test(value)) {
    return 'Логин/имя не должно содержать пробелы';
  }
  if (value.length < 3 || value.length > 20) {
    return 'Логин/имя должно быть от 3 до 20 символов';
  }
  if (value.includes('..') || !STRICT_USERNAME_CHARS_REGEX.test(value)) {
    return 'Допустимы буквы, цифры и символы «_», «-», «.» (без двух точек подряд и спецсимволов по краям)';
  }
  if (
    /(.)\1{2,}/iu.test(value) ||
    new Set(value.toLowerCase()).size < 2
  ) {
    return 'Нельзя использовать повторяющиеся символы вроде «hhh», «aaa» или «111»';
  }
  return null;
}

export interface PasswordStrengthChecks {
  minLength: boolean;
  hasLetter: boolean;
  hasDigit: boolean;
  notPrimitive: boolean;
}

export function getPasswordChecks(password: string): PasswordStrengthChecks {
  const lower = password.trim().toLowerCase();
  const minLength = password.length >= 8;
  const hasLetter = /[a-zA-Zа-яА-ЯёЁ]/.test(password);
  const hasDigit = /\d/.test(password);

  const hasLongRepeat = /(.)\1{4,}/.test(lower);
  const tooFewUniqueChars =
    lower.length >= 8 && new Set(lower).size < 3;
  const hasSequentialDigits =
    /(?:012345|123456|234567|345678|456789|987654|876543|765432|654321|543210)/.test(
      lower
    );

  const notPrimitive =
    Boolean(lower) &&
    !PRIMITIVE_PASSWORDS.has(lower) &&
    !hasLongRepeat &&
    !tooFewUniqueChars &&
    !hasSequentialDigits;

  return {
    minLength,
    hasLetter,
    hasDigit,
    notPrimitive,
  };
}

export function validateStrongPassword(password: string): string | null {
  if (!password) return 'Введите пароль';
  const checks = getPasswordChecks(password);
  if (!checks.minLength) {
    return 'Пароль должен содержать минимум 8 символов';
  }
  if (!checks.hasLetter || !checks.hasDigit) {
    return 'Пароль должен содержать и буквы, и цифры';
  }
  if (!checks.notPrimitive) {
    return 'Слишком простой пароль (избегайте «12345678», «qwerty123», «password» и повторов)';
  }
  return null;
}

export function validateLogin(raw: string): string | null {
  const value = raw.trim();
  if (!value) return 'Введите Email или логин';
  if (CYRILLIC_REGEX.test(value)) {
    return 'Кириллица в логине запрещена. Используйте латинские буквы и цифры.';
  }
  if (/\s/.test(value)) {
    return 'Логин не должен содержать пробелы';
  }
  if (value.includes('@')) {
    if (!EMAIL_REGEX.test(value)) {
      return 'Введите корректный Email без пробелов и кириллицы';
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

export function loginToAuthEmail(login: string): string {
  const normalized = login.trim().toLowerCase();
  return normalized.includes('@')
    ? normalized
    : `${normalized}@${SYNTHETIC_DOMAIN}`;
}

export function isSyntheticEmail(email?: string | null): boolean {
  const normalized = (email ?? '').trim().toLowerCase();
  return normalized.endsWith(`@${SYNTHETIC_DOMAIN}`);
}

export function extractProfileEmail(user: User): string {
  const authEmail = (user.email ?? '').trim().toLowerCase();
  if (authEmail && !isSyntheticEmail(authEmail)) {
    return authEmail;
  }
  const metaEmail = user.user_metadata?.recovery_email;
  if (typeof metaEmail === 'string') {
    const clean = metaEmail.trim().toLowerCase();
    if (clean && !isSyntheticEmail(clean) && !validateEmail(clean)) {
      return clean;
    }
  }
  return '';
}

export function doesEmailMatchProfile(user: User, enteredEmail: string): boolean {
  const saved = extractProfileEmail(user);
  const candidate = enteredEmail.trim().toLowerCase();
  return Boolean(saved && candidate && saved === candidate);
}

export function extractUserLogin(user: User): string {
  const metaUsername = user.user_metadata?.username;
  if (typeof metaUsername === 'string' && metaUsername.trim()) {
    return metaUsername.trim().replace(/@payplan\.app$/i, '');
  }
  const email = user.email ?? '';
  return email.replace(/@payplan\.app$/i, '');
}

export function extractDisplayName(user: User): string {
  const metaName = user.user_metadata?.display_name;
  if (typeof metaName === 'string' && metaName.trim()) {
    return metaName.trim();
  }
  return '';
}

export function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Неверный логин или пароль';
  }
  if (lower.includes('email not confirmed')) {
    return 'Вход заблокирован настройкой подтверждения Email в Supabase. Отключите «Confirm email» в Authentication → Providers → Email.';
  }
  if (
    lower.includes('user already registered') ||
    lower.includes('already been registered') ||
    lower.includes('email address already')
  ) {
    return 'Аккаунт с таким Email уже зарегистрирован';
  }
  if (lower.includes('password should be at least')) {
    return 'Пароль должен содержать минимум 8 символов';
  }
  if (lower.includes('new password should be different')) {
    return 'Новый пароль должен отличаться от текущего';
  }
  if (lower.includes('unable to validate email')) {
    return 'Недопустимый формат логина';
  }
  if (lower.includes('rate limit') || lower.includes('security purposes')) {
    return 'Слишком много запросов. Подождите немного и попробуйте снова.';
  }
  return message;
}
