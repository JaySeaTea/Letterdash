import type { RoomSnapshot } from '../game/types';

export type GameType =
  | 'letterdash'
  | 'ten_thousand'
  | 'shut_the_box'
  | 'lcr'
  | 'yahtzee'
  | 'war';

export interface GameCatalogEntry {
  id: GameType;
  name: string;
  shortName: string;
  tagline: string;
  icon: string;
  minPlayers: number;
  maxPlayers: number;
  category: 'word' | 'dice' | 'cards';
}

export const HUB_ICON_PATH = '/icons/hub.svg';

export const GAME_CATALOG: GameCatalogEntry[] = [
  {
    id: 'letterdash',
    name: 'Letterdash',
    shortName: 'Letterdash',
    tagline: 'Fast-paced word race with auto duplicate checks and alliteration bonuses.',
    icon: '/icons/letterdash.svg',
    minPlayers: 1,
    maxPlayers: 24,
    category: 'word',
  },
  {
    id: 'ten_thousand',
    name: '10,000 (5 Dice)',
    shortName: '10,000',
    tagline: 'Press your luck with 1s, 5s, triples, hot dice, and a race to 10,000.',
    icon: '/icons/ten_thousand.svg',
    minPlayers: 1,
    maxPlayers: 12,
    category: 'dice',
  },
  {
    id: 'shut_the_box',
    name: 'Shut the Box',
    shortName: 'Shut the Box',
    tagline: 'Roll two dice and flip numbered tiles 1–9. Lowest remaining sum wins.',
    icon: '/icons/shut_the_box.svg',
    minPlayers: 1,
    maxPlayers: 12,
    category: 'dice',
  },
  {
    id: 'lcr',
    name: 'Left Center Right',
    shortName: 'LCR',
    tagline: 'Pass chips around the table with 3 LCR dice until one player takes the pot.',
    icon: '/icons/lcr.svg',
    minPlayers: 3,
    maxPlayers: 16,
    category: 'dice',
  },
  {
    id: 'yahtzee',
    name: 'Yahtzee',
    shortName: 'Yahtzee',
    tagline: 'Up to 3 rolls per turn to fill a shared 13-category scorecard with bonuses.',
    icon: '/icons/yahtzee.svg',
    minPlayers: 1,
    maxPlayers: 8,
    category: 'dice',
  },
  {
    id: 'war',
    name: 'War',
    shortName: 'War',
    tagline: 'Classic 52-card battle for 2–4 seats with spectator queue for larger rooms.',
    icon: '/icons/war.svg',
    minPlayers: 2,
    maxPlayers: 4,
    category: 'cards',
  },
];

export const GAME_TYPE_SET = new Set<string>(GAME_CATALOG.map((g) => g.id));

export function isValidGameType(value: unknown): value is GameType {
  return typeof value === 'string' && GAME_TYPE_SET.has(value);
}

export function getGameCatalogEntry(gameType: GameType): GameCatalogEntry {
  return GAME_CATALOG.find((g) => g.id === gameType) ?? GAME_CATALOG[0];
}

export interface HubPlayer {
  id: string;
  name: string;
  connected: boolean;
  isAdmin: boolean;
}

/* ---------- 10,000 (5 Dice) ---------- */
export type TenThousandPhase = 'LOBBY' | 'PLAYING' | 'FINISHED';

export interface TenThousandState {
  phase: TenThousandPhase;
  targetScore: number;
  entryThreshold: number;
  playerOrder: string[];
  currentPlayerIndex: number;
  scores: Record<string, number>;
  onBoard: Record<string, boolean>;
  dice: number[];
  lockedMask: boolean[]; // dice already scored in earlier rolls this turn
  hasRolledThisTurn: boolean;
  turnPoints: number; // accumulated points from previous rolls in this turn
  hotDiceCount: number;
  lastEvent: string;
  lastEventKind: 'info' | 'score' | 'hot' | 'bust' | 'win';
  finalRoundTriggeredBy: string | null;
  finalRoundRemaining: string[]; // playerIds who still get one final turn
  winnerIds: string[];
  rollId: number;
}

/* ---------- Shut the Box ---------- */
export type ShutTheBoxPhase = 'LOBBY' | 'PLAYING' | 'FINISHED';

export interface ShutTheBoxState {
  phase: ShutTheBoxPhase;
  playerOrder: string[];
  currentPlayerIndex: number;
  openTiles: number[]; // active player's remaining open tiles from 1..9
  dice: number[];
  hasRolled: boolean;
  validComboCount: number;
  results: Record<string, number>; // playerId -> final remaining sum (0 = Shut the Box!)
  lastEvent: string;
  winnerIds: string[];
  rollId: number;
}

/* ---------- LCR ---------- */
export type LcrPhase = 'LOBBY' | 'PLAYING' | 'FINISHED';
export type LcrFace = 'L' | 'C' | 'R' | 'DOT';

export interface LcrState {
  phase: LcrPhase;
  startingChips: number;
  playerOrder: string[];
  currentPlayerIndex: number;
  chips: Record<string, number>;
  pot: number;
  lastRoll: LcrFace[];
  lastRollerId: string | null;
  lastEvent: string;
  winnerId: string | null;
  rollId: number;
}

/* ---------- Yahtzee ---------- */
export type YahtzeePhase = 'LOBBY' | 'PLAYING' | 'FINISHED';

export type YahtzeeCategory =
  | 'ones'
  | 'twos'
  | 'threes'
  | 'fours'
  | 'fives'
  | 'sixes'
  | 'three_kind'
  | 'four_kind'
  | 'full_house'
  | 'small_straight'
  | 'large_straight'
  | 'yahtzee'
  | 'chance';

export interface YahtzeeScorecard {
  categories: Partial<Record<YahtzeeCategory, number>>;
  yahtzeeBonusCount: number;
}

export interface YahtzeeState {
  phase: YahtzeePhase;
  playerOrder: string[];
  currentPlayerIndex: number;
  roundNumber: number; // 1..13
  dice: number[];
  held: boolean[];
  rollsUsed: number; // 0..3
  scorecards: Record<string, YahtzeeScorecard>;
  lastEvent: string;
  winnerIds: string[];
  rollId: number;
}

/* ---------- War ---------- */
export type WarPhase = 'LOBBY' | 'PLAYING' | 'FINISHED';
export type CardSuit = 'S' | 'H' | 'D' | 'C';

export interface PlayingCard {
  rank: number; // 2..14 (14 = Ace)
  suit: CardSuit;
}

export interface WarBattleSnapshot {
  cards: Record<string, PlayingCard | null>;
  potCount: number;
  warDepth: number;
  outcome: 'none' | 'round_win' | 'war';
  roundWinnerId: string | null;
}

export interface WarState {
  phase: WarPhase;
  maxSeats: number;
  seatIds: string[]; // 2..4 seated players in seat order
  queue: string[];
  counts: Record<string, number>;
  ready: Record<string, boolean>;
  eliminatedIds: string[];
  warContenderIds: string[]; // non-empty during a tie-breaker WAR
  battle: WarBattleSnapshot;
  roundCount: number;
  warCount: number;
  lastEvent: string;
  winnerId: string | null;
  flipId: number;
}

/* ---------- Unified Hub Snapshot ---------- */
export interface HubRoomSnapshot {
  code: string;
  gameType: GameType;
  adminId: string;
  players: HubPlayer[];
  serverNow: number;
  letterdash?: RoomSnapshot;
  tenThousand?: TenThousandState;
  shutTheBox?: ShutTheBoxState;
  lcr?: LcrState;
  yahtzee?: YahtzeeState;
  war?: WarState;
}
