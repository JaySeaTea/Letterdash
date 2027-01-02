import type { CardSuit, PlayingCard } from '../../hub/types';

export const CARD_SUITS: CardSuit[] = ['S', 'H', 'D', 'C'];

export function createStandardDeck(): PlayingCard[] {
  const deck: PlayingCard[] = [];
  for (const suit of CARD_SUITS) {
    for (let rank = 2; rank <= 14; rank++) {
      deck.push({ rank, suit });
    }
  }
  return deck;
}

export function shuffleCards<T>(items: T[], rng: () => number = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function formatCardRank(rank: number): string {
  if (rank === 14) return 'A';
  if (rank === 13) return 'K';
  if (rank === 12) return 'Q';
  if (rank === 11) return 'J';
  return String(rank);
}

export function getSuitSymbol(suit: CardSuit): string {
  switch (suit) {
    case 'S':
      return '♠';
    case 'H':
      return '♥';
    case 'D':
      return '♦';
    case 'C':
      return '♣';
  }
}

export function isRedSuit(suit: CardSuit): boolean {
  return suit === 'H' || suit === 'D';
}

export interface WarDeckInternal {
  deckA: PlayingCard[];
  deckB: PlayingCard[];
  pot: PlayingCard[];
  inWar: boolean;
  warDepth: number;
}

export const MIN_WAR_SEATS = 2;
export const MAX_WAR_SEATS = 4;

export function dealWarDecksForPlayers(
  playerCount: number,
  rng: () => number = Math.random
): PlayingCard[][] {
  const safeCount = Math.max(MIN_WAR_SEATS, Math.min(MAX_WAR_SEATS, Math.floor(playerCount)));
  const shuffled = shuffleCards(createStandardDeck(), rng);
  const hands: PlayingCard[][] = Array.from({ length: safeCount }, () => []);
  shuffled.forEach((card, idx) => {
    hands[idx % safeCount].push(card);
  });
  return hands;
}

export function dealWarDecks(rng: () => number = Math.random): {
  deckA: PlayingCard[];
  deckB: PlayingCard[];
} {
  const [deckA, deckB] = dealWarDecksForPlayers(2, rng);
  return { deckA, deckB };
}
