import type { CategoryScore, PlayerState, RankedPlayer } from './types';

// Classic 20-sided Scatter-style die excludes Q, U, V, X, Y, Z.
export const CLASSIC_LETTERS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J',
  'K', 'L', 'M', 'N', 'O', 'P', 'R', 'S', 'T', 'W',
];

export const ALL_LETTERS = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
];

export const FILLER_WORDS = new Set([
  'a', 'an', 'the',
  'of', 'in', 'on', 'at', 'to', 'for', 'with', 'and', 'or', 'by',
  'from', 'as', 'into', 'over', 'vs', 'de', 'la', 'le', 'del',
]);

const LEADING_ARTICLES = /^(?:the|an|a)\s+/i;

/**
 * Strips diacritics, lowercases, removes punctuation, collapses spaces,
 * and drops leading articles so "The Matrix" and "matrix!" match as duplicates.
 */
export function normalizeAnswer(raw: string): string {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, ' ')
    .replace(/['’-]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return '';
  const withoutArticle = cleaned.replace(LEADING_ARTICLES, '').trim();
  return withoutArticle || cleaned;
}

/**
 * Splits an answer into meaningful words, stripping punctuation and ignoring
 * filler words ("a", "an", "the", "of", "in", "and", etc.).
 */
export function extractSignificantWords(raw: string): string[] {
  const cleaned = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s'-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return [];

  const tokens = cleaned
    .split(' ')
    .map((t) => t.replace(/^['’-]+|['’-]+$/g, ''))
    .filter(Boolean);

  return tokens.filter((word) => !FILLER_WORDS.has(word.toLowerCase()));
}

/**
 * Validates whether an answer starts with the rolled letter
 * (ignoring leading filler articles like "A", "An", "The").
 */
export function checkStartsWithLetter(raw: string, letter: string): boolean {
  const target = letter.trim().toUpperCase();
  if (!target) return false;
  const words = extractSignificantWords(raw);
  if (words.length === 0) {
    // Fallback if someone typed only a filler word like "A"
    const trimmed = raw.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return trimmed.length > 0 && trimmed[0].toUpperCase() === target;
  }
  return words[0][0].toUpperCase() === target;
}

/**
 * Counts how many significant (non-filler) words in the answer start with the rolled letter,
 * and returns the alliteration bonus points (+1 per extra letter word beyond the first).
 *
 * Example for letter "B":
 * - "Bear" -> 1 matching word -> 0 bonus (1 total when unique)
 * - "Brown Bear" -> 2 matching words -> 1 bonus (2 total when unique)
 * - "Big Brown Bear" -> 3 matching words -> 2 bonus (3 total when unique)
 * - "Beauty and the Beast" -> 2 matching words ("and", "the" ignored) -> 1 bonus (2 total)
 */
export function analyzeAlliteration(
  raw: string,
  letter: string
): { matchingWords: string[]; matchingWordCount: number; detectedBonus: number } {
  const target = letter.trim().toUpperCase();
  if (!target) {
    return { matchingWords: [], matchingWordCount: 0, detectedBonus: 0 };
  }

  const significant = extractSignificantWords(raw);
  const matchingWords = significant.filter(
    (word) => word[0]?.toUpperCase() === target
  );
  const matchingWordCount = matchingWords.length;
  const startsWithLetter = checkStartsWithLetter(raw, target);

  // Only award alliteration bonus if the answer starts with the rolled letter.
  const detectedBonus =
    startsWithLetter && matchingWordCount >= 2 ? matchingWordCount - 1 : 0;

  return {
    matchingWords,
    matchingWordCount,
    detectedBonus,
  };
}

/**
 * Calculates total points for a single category entry.
 */
export function computeCategoryTotal(
  isUnique: boolean,
  bonusPoints: number
): { baseAwarded: number; bonusAwarded: number; total: number } {
  if (!isUnique) {
    return { baseAwarded: 0, bonusAwarded: 0, total: 0 };
  }
  const safeBonus = Math.max(0, Math.floor(Number.isFinite(bonusPoints) ? bonusPoints : 0));
  return {
    baseAwarded: 1,
    bonusAwarded: safeBonus,
    total: 1 + safeBonus,
  };
}

/**
 * Computes auto-flagged duplicate maps and initial category scores across all players
 * for a locked round.
 */
export function buildInitialRoundScores(
  players: Array<{ id: string; name: string; answers: Record<number, string> }>,
  categoryCount: number,
  letter: string
): Record<string, Record<number, CategoryScore>> {
  const result: Record<string, Record<number, CategoryScore>> = {};
  for (const player of players) {
    result[player.id] = {};
  }

  for (let catIdx = 0; catIdx < categoryCount; catIdx++) {
    // Group non-blank normalized answers by key
    const groups = new Map<string, Array<{ id: string; name: string }>>();

    for (const player of players) {
      const raw = (player.answers[catIdx] ?? '').trim();
      const norm = normalizeAnswer(raw);
      if (!norm) continue;
      const existing = groups.get(norm) ?? [];
      existing.push({ id: player.id, name: player.name });
      groups.set(norm, existing);
    }

    for (const player of players) {
      const raw = (player.answers[catIdx] ?? '').trim();
      const norm = normalizeAnswer(raw);
      const isBlank = norm.length === 0;
      const startsWithLetter = !isBlank && checkStartsWithLetter(raw, letter);
      const { matchingWords, matchingWordCount, detectedBonus } =
        analyzeAlliteration(raw, letter);

      const matches = !isBlank ? (groups.get(norm) ?? []) : [];
      const others = matches.filter((m) => m.id !== player.id);
      const isDuplicate = others.length > 0;

      const isUnique = !isBlank && startsWithLetter && !isDuplicate;
      const initialBonus = isUnique ? detectedBonus : 0;
      const { baseAwarded, bonusAwarded, total } = computeCategoryTotal(
        isUnique,
        initialBonus
      );

      result[player.id][catIdx] = {
        isUnique,
        bonusPoints: bonusAwarded,
        baseAwarded,
        total,
        scoredBy: 'auto',
        duplicateOfIds: others.map((m) => m.id),
        duplicateOfNames: others.map((m) => m.name),
        matchingWordCount,
        detectedBonus,
        matchingWords,
        startsWithLetter,
        isBlank,
        confirmed: isBlank, // blanks don't need manual confirmation
      };
    }
  }

  return result;
}

/**
 * Sums a player's category scores for the current round.
 */
export function sumRoundScore(scores: Record<number, CategoryScore>): number {
  let sum = 0;
  for (const score of Object.values(scores)) {
    sum += score.total;
  }
  return sum;
}

/**
 * Rolls a random letter respecting includeAllLetters and avoidRepeatLetters.
 */
export function rollNextLetter(
  includeAllLetters: boolean,
  avoidRepeatLetters: boolean,
  usedLetters: string[],
  randomValue = Math.random()
): string {
  const basePool = includeAllLetters ? ALL_LETTERS : CLASSIC_LETTERS;
  const usedSet = new Set(usedLetters.map((l) => l.toUpperCase()));
  const filtered = avoidRepeatLetters
    ? basePool.filter((l) => !usedSet.has(l))
    : basePool;
  const pool = filtered.length > 0 ? filtered : basePool;
  const safeRand = Math.min(0.999999, Math.max(0, randomValue));
  return pool[Math.floor(safeRand * pool.length)];
}

/**
 * Sorts players by score descending and assigns standard competition ranks (1, 1, 3).
 */
export function computeRankings(
  players: PlayerState[],
  useRoundScore = false
): RankedPlayer[] {
  const sorted = [...players].sort((a, b) => {
    const scoreA = useRoundScore ? a.roundTotal : a.totalScore;
    const scoreB = useRoundScore ? b.roundTotal : b.totalScore;
    if (scoreB !== scoreA) return scoreB - scoreA;
    if (!useRoundScore && b.roundTotal !== a.roundTotal) {
      return b.roundTotal - a.roundTotal;
    }
    return a.name.localeCompare(b.name);
  });

  const ranked: RankedPlayer[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const player = sorted[i];
    const score = useRoundScore ? player.roundTotal : player.totalScore;
    let rank = i + 1;
    if (i > 0) {
      const prevScore = useRoundScore
        ? sorted[i - 1].roundTotal
        : sorted[i - 1].totalScore;
      if (score === prevScore) {
        rank = ranked[i - 1].rank;
      }
    }
    ranked.push({ player, rank, isTied: false });
  }

  const rankCounts = new Map<number, number>();
  for (const item of ranked) {
    rankCounts.set(item.rank, (rankCounts.get(item.rank) ?? 0) + 1);
  }
  for (const item of ranked) {
    item.isTied = (rankCounts.get(item.rank) ?? 0) > 1;
  }

  return ranked;
}

/**
 * Generates a readable 4-character room code excluding ambiguous chars (0, O, I, 1).
 */
export function generateRoomCode(randomFn: () => number = Math.random): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(randomFn() * chars.length)];
  }
  return code;
}

/**
 * Formats seconds into M:SS tabular string.
 */
export function formatTimer(totalSeconds: number): string {
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export type TimerAudioCue = 'none' | 'one-minute' | 'final-tick' | 'final-urgent';

/**
 * Determines which audio cue should trigger when the countdown crosses from
 * prevWholeSec to currWholeSec.
 * - For rounds strictly longer than 90 seconds, emits 'one-minute' at 60s left.
 * - Emits 'final-tick' for 10..6 seconds remaining.
 * - Emits 'final-urgent' for 5..1 seconds remaining.
 */
export function getTimerAudioCue(
  prevWholeSec: number | null,
  currWholeSec: number,
  totalTimeLimitSec: number
): TimerAudioCue {
  if (currWholeSec <= 0 || prevWholeSec === currWholeSec) return 'none';

  if (
    totalTimeLimitSec > 90 &&
    prevWholeSec !== null &&
    prevWholeSec > 60 &&
    currWholeSec <= 60
  ) {
    return 'one-minute';
  }

  if (currWholeSec >= 1 && currWholeSec <= 5) {
    return 'final-urgent';
  }

  if (currWholeSec >= 6 && currWholeSec <= 10) {
    return 'final-tick';
  }

  return 'none';
}

export type ScoringProgressionAction =
  | { action: 'advance'; playerIndex: number }
  | { action: 'finish_round' };

/**
 * Determines where the scoring spotlight should move after a player's scores
 * are confirmed: prefers the next uncompleted player after currentPlayerIndex,
 * wraps to check earlier uncompleted players, and finishes the round once all
 * players in scoring order are complete.
 */
export function getNextScoringAction(
  playerOrder: string[],
  currentPlayerIndex: number,
  completedPlayerIds: ReadonlySet<string>
): ScoringProgressionAction {
  if (playerOrder.length === 0) {
    return { action: 'finish_round' };
  }

  const startIdx = Math.max(0, Math.min(playerOrder.length - 1, currentPlayerIndex));

  for (let i = startIdx + 1; i < playerOrder.length; i++) {
    if (!completedPlayerIds.has(playerOrder[i])) {
      return { action: 'advance', playerIndex: i };
    }
  }

  for (let i = 0; i < startIdx; i++) {
    if (!completedPlayerIds.has(playerOrder[i])) {
      return { action: 'advance', playerIndex: i };
    }
  }

  return { action: 'finish_round' };
}

/**
 * Returns a unique beep slot identifier for the final 10 seconds of a round:
 * - Seconds 10 down to 4 (3 < leftSec <= 10): 1 beep per second (7 slots: sec-10 .. sec-4).
 * - Final 3 seconds (0 < leftSec <= 3): 2 beeps per second / every 500ms (6 slots: half-6 .. half-1).
 * - Outside (0, 10]: returns null.
 */
export function getCountdownBeepSlot(leftSec: number): string | null {
  if (!Number.isFinite(leftSec) || leftSec <= 0 || leftSec > 10) {
    return null;
  }
  if (leftSec > 3) {
    return `sec-${Math.ceil(leftSec)}`;
  }
  return `half-${Math.ceil(leftSec * 2)}`;
}

/**
 * Returns the exact delay (in ms) until the next countdown beep boundary
 * derived from authoritative remaining seconds so timers do not drift.
 */
export function getMsUntilNextCountdownBoundary(leftSec: number): number {
  if (!Number.isFinite(leftSec) || leftSec <= 0) return 0;
  const leftMs = Math.round(leftSec * 1000);
  if (leftMs > 10_000) {
    return Math.max(10, Math.min(150, leftMs - 10_000));
  }
  if (leftMs > 3_000) {
    const nextSecMs = Math.max(3_000, Math.floor((leftMs - 1) / 1000) * 1000);
    return Math.max(10, Math.min(500, leftMs - nextSecMs));
  }
  const nextHalfMs = Math.max(0, Math.floor((leftMs - 1) / 500) * 500);
  return Math.max(10, Math.min(500, leftMs - nextHalfMs));
}
