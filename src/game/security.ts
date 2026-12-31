/**
 * Pure, dependency-free validation and sanitization helpers shared by server.ts
 * and unit tests. Safe for strict TypeScript and ESM runtime execution.
 */

export const MAX_PLAYER_NAME_LEN = 24;
export const MAX_CATEGORY_NAME_LEN = 90;
export const MAX_PACK_NAME_LEN = 48;
export const MAX_PACK_ID_LEN = 64;
export const MAX_ANSWER_LEN = 120;
export const MAX_CATEGORIES_PER_PACK = 24;
export const MAX_PLAYER_ID_LEN = 80;

export const RATE_LIMIT_WINDOW_MS = 1000;
export const RATE_LIMIT_MAX_MSGS = 30;

const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g;
const PLAYER_ID_RE = /^[A-Za-z0-9._-]+$/;
const ROOM_CODE_RE = /^[A-Z0-9]{4}$/;

/**
 * Checks whether a value is a non-null, non-array plain object.
 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Coerces to string, removes ASCII control characters (keeping spaces),
 * collapses internal whitespace, trims, and enforces strict max length.
 */
export function sanitizeText(value: unknown, maxLen: number): string {
  const limit = Math.max(0, Math.floor(maxLen));
  const raw = typeof value === 'string' ? value : value == null ? '' : String(value);
  return raw
    .replace(CONTROL_CHARS_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, limit);
}

export function isValidRoomCode(value: unknown): value is string {
  return typeof value === 'string' && ROOM_CODE_RE.test(value.trim().toUpperCase());
}

export function isValidPlayerId(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  return (
    trimmed.length >= 6 &&
    trimmed.length <= MAX_PLAYER_ID_LEN &&
    PLAYER_ID_RE.test(trimmed)
  );
}

function normalizeOrigin(raw: string): string | null {
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

export interface OriginCheckConfig {
  origin?: string;
  hostHeader?: string;
  forwardedHostHeader?: string;
  appUrl?: string;
  allowedOrigins?: string;
  isProd: boolean;
}

/**
 * Validates WebSocket upgrade Origin headers against same-origin host headers,
 * APP_URL, comma-separated ALLOWED_ORIGINS, and localhost/127.0.0.1 in development.
 */
export function isAllowedOrigin(config: OriginCheckConfig): boolean {
  const rawOrigin = config.origin?.trim();
  // Allow non-browser clients without an Origin header (e.g., health checks / CLI tools)
  if (!rawOrigin) {
    return true;
  }

  const normalizedOrigin = normalizeOrigin(rawOrigin);
  if (!normalizedOrigin) {
    return false;
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(normalizedOrigin);
  } catch {
    return false;
  }

  // Same-origin match against X-Forwarded-Host (first entry) or Host header
  const candidateHosts = [
    config.forwardedHostHeader?.split(',')[0]?.trim(),
    config.hostHeader?.trim(),
  ].filter((h): h is string => Boolean(h));

  for (const host of candidateHosts) {
    if (parsedOrigin.host.toLowerCase() === host.toLowerCase()) {
      return true;
    }
  }

  // Exact origin match against APP_URL
  if (config.appUrl) {
    const allowedAppOrigin = normalizeOrigin(config.appUrl);
    if (allowedAppOrigin && normalizedOrigin === allowedAppOrigin) {
      return true;
    }
  }

  // Exact origin match against comma-separated ALLOWED_ORIGINS
  if (config.allowedOrigins) {
    for (const entry of config.allowedOrigins.split(',')) {
      const normalized = normalizeOrigin(entry);
      if (normalized && normalizedOrigin === normalized) {
        return true;
      }
    }
  }

  // Allow localhost loopback origins during local development
  if (!config.isProd) {
    const hostname = parsedOrigin.hostname.toLowerCase();
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') {
      return true;
    }
  }

  return false;
}

/**
 * Sliding-window per-socket message rate limiter.
 * Mutates `timestamps` in place to prune expired entries and record accepted messages.
 */
export function checkSlidingWindowRateLimit(
  timestamps: number[],
  nowMs: number,
  maxMsgs = RATE_LIMIT_MAX_MSGS,
  windowMs = RATE_LIMIT_WINDOW_MS
): boolean {
  const cutoff = nowMs - windowMs;
  while (timestamps.length > 0 && timestamps[0] <= cutoff) {
    timestamps.shift();
  }
  if (timestamps.length >= maxMsgs) {
    return false;
  }
  timestamps.push(nowMs);
  return true;
}
