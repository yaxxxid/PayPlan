export const MAX_WISHLIST_URLS = 10;

export function sanitizeSafeHttpUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.href;
  } catch {
    return null;
  }
}

export function normalizeWishlistUrlCandidate(raw?: string | null): string | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;

  if (/^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed) && !/^https?:/i.test(trimmed)) {
    return null;
  }

  const candidate = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  const safe = sanitizeSafeHttpUrl(candidate);
  if (!safe) return null;

  try {
    const { hostname } = new URL(safe);
    if (hostname !== 'localhost' && !hostname.includes('.')) {
      return null;
    }
    return safe;
  } catch {
    return null;
  }
}

export function parseWishlistUrls(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    const out: string[] = [];
    for (const entry of raw) {
      const safe = sanitizeSafeHttpUrl(entry);
      if (safe && !out.includes(safe)) {
        out.push(safe);
      }
      if (out.length >= MAX_WISHLIST_URLS) break;
    }
    return out;
  }

  if (typeof raw !== 'string') return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parseWishlistUrls(parsed);
      }
    } catch {
      // Fallback to single URL parsing below
    }
  }

  const single = sanitizeSafeHttpUrl(trimmed);
  return single ? [single] : [];
}

export function serializeWishlistUrls(urls: readonly string[]): string | null {
  const clean: string[] = [];
  for (const entry of urls) {
    const safe = normalizeWishlistUrlCandidate(entry);
    if (safe && !clean.includes(safe)) {
      clean.push(safe);
    }
    if (clean.length >= MAX_WISHLIST_URLS) break;
  }

  if (clean.length === 0) return null;
  if (clean.length === 1) return clean[0];
  return JSON.stringify(clean);
}

function getHostname(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase() || null;
  } catch {
    return null;
  }
}

export function formatWishlistLinkLabel(
  url: string,
  index: number,
  allUrls?: readonly string[]
): string {
  const domain = getHostname(url);
  if (!domain) {
    return `Ссылка ${index + 1}`;
  }
  if (!allUrls || allUrls.length <= 1) {
    return domain;
  }

  let totalWithDomain = 0;
  let positionInDomain = 0;
  allUrls.forEach((entry, idx) => {
    if (getHostname(entry) === domain) {
      totalWithDomain += 1;
      if (idx <= index) {
        positionInDomain += 1;
      }
    }
  });

  return totalWithDomain > 1 ? `${domain} (${positionInDomain})` : domain;
}

export function sanitizeWishlistPriceInput(raw?: string | null): string {
  return (raw ?? '').replace(/\D/g, '').slice(0, 12);
}

export function normalizeWishlistPrice(raw?: string | null): string | null {
  const digits = sanitizeWishlistPriceInput(raw).replace(/^0+/, '');
  return digits || null;
}

export function formatWishlistPrice(raw?: string | null): string | undefined {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return undefined;

  const compactDigits = trimmed.replace(/\s+/g, '');
  if (/^\d+$/.test(compactDigits)) {
    const amount = Number(compactDigits);
    if (Number.isFinite(amount) && amount > 0) {
      return `${new Intl.NumberFormat('ru-RU').format(amount)} ₽`;
    }
    return undefined;
  }

  // Backward compatibility for legacy formatted strings like "3 500 ₽"
  const legacyMatch = trimmed.match(/^([\d\s\u00a0]+)\s*(?:₽|руб\.?|р\.?)?$/i);
  if (legacyMatch) {
    const digits = legacyMatch[1].replace(/\D/g, '');
    const amount = Number(digits);
    if (Number.isFinite(amount) && amount > 0) {
      return `${new Intl.NumberFormat('ru-RU').format(amount)} ₽`;
    }
  }

  return trimmed;
}
