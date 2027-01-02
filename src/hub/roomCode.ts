/**
 * Canonical 6-character alphanumeric room code generator and validator shared
 * across all games in the games.tnjunction.net hub.
 *
 * Excludes ambiguous characters (0, O, 1, I) consistently in both generation
 * and validation so codes are easy to read aloud and type on phones.
 */

export const ROOM_CODE_LENGTH = 6;
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_RE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function isValidRoomCode(value: unknown): value is string {
  return typeof value === 'string' && ROOM_CODE_RE.test(normalizeRoomCode(value));
}

export function generateRoomCode(randomFn: () => number = Math.random): string {
  let code = '';
  const alphabetLen = ROOM_CODE_ALPHABET.length;
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    const safeRand = Math.min(0.9999999, Math.max(0, randomFn()));
    code += ROOM_CODE_ALPHABET[Math.floor(safeRand * alphabetLen)];
  }
  return code;
}

/**
 * Generates a unique 6-character room code that does not collide with any
 * existing room across all active game types.
 */
export function createUniqueRoomCode(
  hasRoom: (code: string) => boolean,
  randomFn: () => number = Math.random,
  maxAttempts = 200
): string {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const code = generateRoomCode(randomFn);
    if (!hasRoom(code)) {
      return code;
    }
  }
  // Fallback deterministic-safe scan using extra randomness; still strictly 6 valid chars.
  throw new Error('Unable to allocate a unique 6-character room code.');
}
