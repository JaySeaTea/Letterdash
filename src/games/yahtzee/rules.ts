import type { YahtzeeCategory, YahtzeeScorecard } from '../../hub/types';

export const YAHTZEE_CATEGORIES: YahtzeeCategory[] = [
  'ones',
  'twos',
  'threes',
  'fours',
  'fives',
  'sixes',
  'three_kind',
  'four_kind',
  'full_house',
  'small_straight',
  'large_straight',
  'yahtzee',
  'chance',
];

export const UPPER_CATEGORIES: YahtzeeCategory[] = [
  'ones',
  'twos',
  'threes',
  'fours',
  'fives',
  'sixes',
];

export const LOWER_CATEGORIES: YahtzeeCategory[] = [
  'three_kind',
  'four_kind',
  'full_house',
  'small_straight',
  'large_straight',
  'yahtzee',
  'chance',
];

export const UPPER_BONUS_THRESHOLD = 63;
export const UPPER_BONUS_POINTS = 35;
export const YAHTZEE_BONUS_POINTS = 100;

export const YAHTZEE_CATEGORY_LABELS: Record<YahtzeeCategory, string> = {
  ones: 'Ones',
  twos: 'Twos',
  threes: 'Threes',
  fours: 'Fours',
  fives: 'Fives',
  sixes: 'Sixes',
  three_kind: '3 of a Kind',
  four_kind: '4 of a Kind',
  full_house: 'Full House',
  small_straight: 'Small Straight',
  large_straight: 'Large Straight',
  yahtzee: 'Yahtzee',
  chance: 'Chance',
};

const VALID_CATEGORY_SET = new Set<string>(YAHTZEE_CATEGORIES);

export function isValidYahtzeeCategory(value: unknown): value is YahtzeeCategory {
  return typeof value === 'string' && VALID_CATEGORY_SET.has(value);
}

export function rollDie(): number {
  return Math.floor(Math.random() * 6) + 1;
}

export function isYahtzeeRoll(dice: number[]): boolean {
  if (dice.length !== 5) return false;
  return dice.every((d) => d >= 1 && d <= 6 && d === dice[0]);
}

function getCounts(dice: number[]): number[] {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const d of dice) {
    if (d >= 1 && d <= 6) counts[d] += 1;
  }
  return counts;
}

function sumDice(dice: number[]): number {
  let total = 0;
  for (const d of dice) total += d;
  return total;
}

function hasStraight(dice: number[], length: number): boolean {
  const unique = new Set(dice.filter((d) => d >= 1 && d <= 6));
  const sorted = Array.from(unique).sort((a, b) => a - b);
  let run = 0;
  let prev = -1;
  for (const val of sorted) {
    if (val === prev + 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run >= length) return true;
    prev = val;
  }
  return false;
}

export function scoreYahtzeeCategory(
  category: YahtzeeCategory,
  dice: number[],
  scorecard?: YahtzeeScorecard
): { points: number; awardsYahtzeeBonus: boolean } {
  const counts = getCounts(dice);
  const sum = sumDice(dice);
  const rolledYahtzee = isYahtzeeRoll(dice);
  const existingYahtzee = scorecard?.categories.yahtzee;
  const awardsYahtzeeBonus =
    rolledYahtzee && typeof existingYahtzee === 'number' && existingYahtzee === 50;

  // Standard Yahtzee joker rule when a bonus Yahtzee is scored in a lower category
  // after its matching upper box is already filled.
  const jokerActive =
    awardsYahtzeeBonus &&
    scorecard !== undefined &&
    scorecard.categories[UPPER_CATEGORIES[dice[0] - 1]] !== undefined;

  let points = 0;
  switch (category) {
    case 'ones':
      points = counts[1] * 1;
      break;
    case 'twos':
      points = counts[2] * 2;
      break;
    case 'threes':
      points = counts[3] * 3;
      break;
    case 'fours':
      points = counts[4] * 4;
      break;
    case 'fives':
      points = counts[5] * 5;
      break;
    case 'sixes':
      points = counts[6] * 6;
      break;
    case 'three_kind':
      points = counts.some((c) => c >= 3) ? sum : 0;
      break;
    case 'four_kind':
      points = counts.some((c) => c >= 4) ? sum : 0;
      break;
    case 'full_house': {
      const hasThree = counts.some((c) => c === 3);
      const hasTwo = counts.some((c) => c === 2);
      points = (hasThree && hasTwo) || jokerActive ? 25 : 0;
      break;
    }
    case 'small_straight':
      points = hasStraight(dice, 4) || jokerActive ? 30 : 0;
      break;
    case 'large_straight':
      points = hasStraight(dice, 5) || jokerActive ? 40 : 0;
      break;
    case 'yahtzee':
      points = rolledYahtzee ? 50 : 0;
      break;
    case 'chance':
      points = sum;
      break;
  }

  return { points, awardsYahtzeeBonus };
}

export function getYahtzeeTotals(scorecard: YahtzeeScorecard): {
  upperSubtotal: number;
  upperBonus: number;
  lowerTotal: number;
  yahtzeeBonusTotal: number;
  grandTotal: number;
} {
  let upperSubtotal = 0;
  for (const cat of UPPER_CATEGORIES) {
    upperSubtotal += scorecard.categories[cat] ?? 0;
  }
  const upperBonus = upperSubtotal >= UPPER_BONUS_THRESHOLD ? UPPER_BONUS_POINTS : 0;
  let lowerTotal = 0;
  for (const cat of LOWER_CATEGORIES) {
    lowerTotal += scorecard.categories[cat] ?? 0;
  }
  const yahtzeeBonusTotal = scorecard.yahtzeeBonusCount * YAHTZEE_BONUS_POINTS;
  return {
    upperSubtotal,
    upperBonus,
    lowerTotal,
    yahtzeeBonusTotal,
    grandTotal: upperSubtotal + upperBonus + lowerTotal + yahtzeeBonusTotal,
  };
}
