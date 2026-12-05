import { SEED_STATE } from '../data/seed';
import type { AppState } from '../types';

const STORAGE_KEY = 'payplan_stage1_state_v1';

export function loadAppState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(SEED_STATE));
      return SEED_STATE;
    }
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (Array.isArray(parsed.lists) && Array.isArray(parsed.items)) {
      return {
        lists: parsed.lists,
        items: parsed.items,
      };
    }
  } catch {
    // Fallback to seed state if storage is unavailable or corrupted
  }
  return SEED_STATE;
}

export function saveAppState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors in prototype mode
  }
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function formatRub(amount: number): string {
  return `${new Intl.NumberFormat('ru-RU').format(Math.round(amount))} ₽`;
}

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function extractDomain(url: string): string {
  try {
    const u = new URL(normalizeUrl(url));
    return u.hostname.replace(/^www\./i, '');
  } catch {
    return url;
  }
}
