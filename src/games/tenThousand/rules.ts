/**
 * Pure 10,000 (5-dice Farkle) scoring and rule helpers.
 * - Single 1 = 100, single 5 = 50
 * - Three of a kind: 1s = 1000, Ns = N * 100
 * - Four/Five of a kind: doubles per extra die beyond 3
 * - 5-die straight (1-2-3-4-5 or 2-3-4-5-6) = 1500
 */

export function rollDieValue(randomFn: () => number = Math.random): number {
  const safe = Math.min(0.9999999, Math.max(0, randomFn()));
  return Math.floor(safe * 6) + 1;
}

export function rollDice(count: number, randomFn: () => number = Math.random): number[] {
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    out.push(rollDieValue(randomFn));
  }
  return out;
}

export interface SelectionScoreResult {
  valid: boolean;
  points: number;
  label: string;
}

function scoreCounts(counts: number[], totalDiceSelected: number): SelectionScoreResult {
  if (totalDiceSelected === 0) {
    return { valid: false, points: 0, label: 'Select at least one scoring die.' };
  }

  // Straight check (must be 5 dice: 1-2-3-4-5 or 2-3-4-5-6)
  if (totalDiceSelected === 5) {
    const isLowStraight = [1, 2, 3, 4, 5].every((v) => counts[v] === 1);
    const isHighStraight = [2, 3, 4, 5, 6].every((v) => counts[v] === 1);
    if (isLowStraight || isHighStraight) {
      return { valid: true, points: 1500, label: 'Straight (1,500)' };
    }
  }

  let points = 0;
  const parts: string[] = [];

  for (let face = 1; face <= 6; face++) {
    const c = counts[face];
    if (c === 0) continue;

    if (c >= 3) {
      const base = face === 1 ? 1000 : face * 100;
      const mult = Math.pow(2, c - 3); // 3->1x, 4->2x, 5->4x
      const pts = base * mult;
      points += pts;
      parts.push(`${c}×${face} (${pts.toLocaleString()})`);
    } else if (face === 1) {
      const pts = c * 100;
      points += pts;
      parts.push(`${c}×1 (${pts})`);
    } else if (face === 5) {
      const pts = c * 50;
      points += pts;
      parts.push(`${c}×5 (${pts})`);
    } else {
      // Selected non-scoring die!
      return {
        valid: false,
        points: 0,
        label: `Die face ${face} cannot score by itself.`,
      };
    }
  }

  return { valid: true, points, label: parts.join(' + ') };
}

/**
 * Evaluates a specific player selection of dice indices from a roll.
 * Rejects any selection containing non-scoring dice.
 */
export function scoreSelectedDice(dice: number[], indices: number[]): SelectionScoreResult {
  const uniqueIdx = Array.from(new Set(indices));
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const idx of uniqueIdx) {
    if (!Number.isInteger(idx) || idx < 0 || idx >= dice.length) {
      return { valid: false, points: 0, label: 'Invalid die index.' };
    }
    const val = dice[idx];
    if (!Number.isInteger(val) || val < 1 || val > 6) {
      return { valid: false, points: 0, label: 'Invalid die face.' };
    }
    counts[val] += 1;
  }
  return scoreCounts(counts, uniqueIdx.length);
}

/**
 * Checks whether an unlocked subset of dice contains ANY scoring move (for bust/farkle detection).
 */
export function hasAnyScoringCombination(dice: number[]): boolean {
  if (dice.length === 0) return false;
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const val of dice) {
    if (val >= 1 && val <= 6) counts[val] += 1;
  }
  if (dice.length === 5) {
    const low = [1, 2, 3, 4, 5].every((v) => counts[v] === 1);
    const high = [2, 3, 4, 5, 6].every((v) => counts[v] === 1);
    if (low || high) return true;
  }
  if (counts[1] > 0 || counts[5] > 0) return true;
  for (let face = 1; face <= 6; face++) {
    if (counts[face] >= 3) return true;
  }
  return false;
}
