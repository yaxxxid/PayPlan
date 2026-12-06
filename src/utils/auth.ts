import type { User } from '@supabase/supabase-js';

export const SYNTHETIC_DOMAIN = 'payplan.app';
const CYRILLIC_REGEX = /[а-яА-ЯёЁ]/;
const LOGIN_REGEX = /^[a-zA-Z0-9](?:[a-zA-Z0-9._-]{1,30}[a-zA-Z0-9])?$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateLogin(raw: string): string | null {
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

export function loginToAuthEmail(login: string): string {
  const normalized = login.trim().toLowerCase();
  return normalized.includes('@')
    ? normalized
    : `${normalized}@${SYNTHETIC_DOMAIN}`;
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
    return 'Этот логин уже занят';
  }
  if (lower.includes('password should be at least')) {
    return 'Пароль должен содержать минимум 6 символов';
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
