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

function normalizeConfigOrigin(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'ws:') {
      return `http://${parsed.host}`.toLowerCase();
    }
    if (parsed.protocol === 'wss:') {
      return `https://${parsed.host}`.toLowerCase();
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.origin.toLowerCase();
  } catch {
    return null;
  }
}

function normalizeHostForProtocol(rawHost: string, protocol: 'http:' | 'https:'): string | null {
  const trimmed = rawHost.trim();
  if (
    !trimmed ||
    /\s/.test(trimmed) ||
    trimmed.includes('/') ||
    trimmed.includes('?') ||
    trimmed.includes('#') ||
    trimmed.includes('@')
  ) {
    return null;
  }
  try {
    return new URL(`${protocol}//${trimmed}`).host.toLowerCase();
  } catch {
    return null;
  }
}

function normalizeForwardedProto(raw?: string): 'http:' | 'https:' | null {
  const first = raw?.split(',')[0]?.trim().toLowerCase();
  if (!first) return null;
  if (first === 'https' || first === 'wss') return 'https:';
  if (first === 'http' || first === 'ws') return 'http:';
  return null;
}

export type OriginCheckReason =
  | 'allowed_missing_origin'
  | 'allowed_same_origin'
  | 'allowed_app_url'
  | 'allowed_origin_list'
  | 'allowed_dev_localhost'
  | 'missing_origin'
  | 'invalid_origin'
  | 'disallowed_origin';

export interface OriginCheckResult {
  allowed: boolean;
  reason: OriginCheckReason;
}

export interface OriginCheckConfig {
  origin?: string;
  hostHeader?: string;
  forwardedHostHeader?: string;
  forwardedProtoHeader?: string;
  appUrl?: string;
  allowedOrigins?: string;
  isProd: boolean;
  requireOrigin?: boolean;
}

/**
 * Evaluates WebSocket upgrade Origin headers against same-origin host headers
 * (including reverse-proxy X-Forwarded-Host / X-Forwarded-Proto and default ports),
 * APP_URL, comma-separated ALLOWED_ORIGINS, and localhost/127.0.0.1 in development.
 */
export function evaluateOrigin(config: OriginCheckConfig): OriginCheckResult {
  // Omitted Origin header: allow non-browser clients (e.g., health checks / CLI tools) unless required.
  if (config.origin === undefined) {
    if (config.requireOrigin) {
      return { allowed: false, reason: 'missing_origin' };
    }
    return { allowed: true, reason: 'allowed_missing_origin' };
  }

  // Explicitly present but blank Origin header is malformed/missing.
  const rawOrigin = config.origin.trim();
  if (!rawOrigin) {
    return { allowed: false, reason: 'missing_origin' };
  }

  const normalizedOrigin = normalizeOrigin(rawOrigin);
  if (!normalizedOrigin) {
    return { allowed: false, reason: 'invalid_origin' };
  }

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(normalizedOrigin);
  } catch {
    return { allowed: false, reason: 'invalid_origin' };
  }

  const originProtocol = parsedOrigin.protocol === 'https:' ? 'https:' : 'http:';
  const forwardedProto = normalizeForwardedProto(config.forwardedProtoHeader);

  // Exact origin match against APP_URL
  if (config.appUrl) {
    const allowedAppOrigin = normalizeConfigOrigin(config.appUrl);
    if (allowedAppOrigin && normalizedOrigin === allowedAppOrigin) {
      return { allowed: true, reason: 'allowed_app_url' };
    }
  }

  // Exact origin match against comma-separated ALLOWED_ORIGINS
  if (config.allowedOrigins) {
    for (const entry of config.allowedOrigins.split(',')) {
      const normalized = normalizeConfigOrigin(entry);
      if (normalized && normalizedOrigin === normalized) {
        return { allowed: true, reason: 'allowed_origin_list' };
      }
    }
  }

  // Same-origin match against X-Forwarded-Host (first entry) or Host header.
  // If the reverse proxy explicitly terminated TLS (X-Forwarded-Proto: https/wss),
  // do not accept an http:// downgrade via same-origin host matching.
  const isHttpsDowngrade = forwardedProto === 'https:' && originProtocol === 'http:';
  if (!isHttpsDowngrade) {
    const candidateHosts = [
      config.forwardedHostHeader?.split(',')[0]?.trim(),
      config.hostHeader?.trim(),
    ].filter((h): h is string => Boolean(h));

    for (const host of candidateHosts) {
      const normalizedHost = normalizeHostForProtocol(host, originProtocol);
      if (normalizedHost && parsedOrigin.host.toLowerCase() === normalizedHost) {
        return { allowed: true, reason: 'allowed_same_origin' };
      }
    }
  }

  // Allow localhost loopback origins during local development
  if (!config.isProd) {
    const hostname = parsedOrigin.hostname.toLowerCase();
    if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]') {
      return { allowed: true, reason: 'allowed_dev_localhost' };
    }
  }

  return { allowed: false, reason: 'disallowed_origin' };
}

/**
 * Validates WebSocket upgrade Origin headers against same-origin host headers,
 * APP_URL, comma-separated ALLOWED_ORIGINS, and localhost/127.0.0.1 in development.
 */
export function isAllowedOrigin(config: OriginCheckConfig): boolean {
  return evaluateOrigin(config).allowed;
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
