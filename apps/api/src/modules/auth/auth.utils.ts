const UNIT_IN_MS: Record<string, number> = {
  ms: 1,
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
  w: 7 * 24 * 60 * 60 * 1000,
};

/**
 * Parses duration strings such as "15m", "7d", or "3600s" into milliseconds.
 */
export function parseDurationToMs(raw: string, fallbackMs: number): number {
  const trimmed = raw.trim();
  const match = /^(\d+)(ms|s|m|h|d|w)?$/i.exec(trimmed);
  if (!match) {
    return fallbackMs;
  }

  const amount = Number(match[1]);
  const unit = (match[2] ?? 'ms').toLowerCase();
  const multiplier = UNIT_IN_MS[unit];
  if (!Number.isFinite(amount) || !multiplier) {
    return fallbackMs;
  }

  return amount * multiplier;
}

/**
 * Generates a URL-safe slug from a restaurant name when no custom slug is provided.
 */
export function slugifyRestaurantName(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  return base || 'restaurant';
}
