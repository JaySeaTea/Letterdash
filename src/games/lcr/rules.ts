import type { LcrFace } from '../../hub/types';

/**
 * Standard 6-sided LCR die:
 * 1x L, 1x C, 1x R, 3x DOT (keep chip)
 */
const LCR_FACES: LcrFace[] = ['L', 'C', 'R', 'DOT', 'DOT', 'DOT'];

export function rollLcrDie(randomFn: () => number = Math.random): LcrFace {
  const safe = Math.min(0.9999999, Math.max(0, randomFn()));
  return LCR_FACES[Math.floor(safe * LCR_FACES.length)];
}

export function rollLcrDice(chipCount: number, randomFn: () => number = Math.random): LcrFace[] {
  const count = Math.min(3, Math.max(0, chipCount));
  const faces: LcrFace[] = [];
  for (let i = 0; i < count; i++) {
    faces.push(rollLcrDie(randomFn));
  }
  return faces;
}
