import type { GameType, HubRoomSnapshot } from '../hub/types';

export type GamePhase =
  | 'LOBBY'
  | 'PLAYING'
  | 'SCORING'
  | 'LEADERBOARD'
  | 'FINAL_LEADERBOARD';

export interface RoomSettings {
  timeLimitSec: number;
  totalRounds: number;
  categoryCount: number;
  includeAllLetters: boolean;
  avoidRepeatLetters: boolean;
  activePackId: string;
  activePackName: string;
  categories: string[];
}

export interface CategoryScore {
  isUnique: boolean;
  bonusPoints: number;
  baseAwarded: number;
  total: number;
  scoredBy: 'auto' | 'player' | 'admin';
  duplicateOfIds: string[];
  duplicateOfNames: string[];
  matchingWordCount: number;
  detectedBonus: number;
  matchingWords: string[];
  startsWithLetter: boolean;
  isBlank: boolean;
  confirmed: boolean;
}

export interface PlayerState {
  id: string;
  name: string;
  connected: boolean;
  isAdmin: boolean;
  readyForScoring: boolean;
  answers: Record<number, string>;
  scores: Record<number, CategoryScore>;
  roundTotal: number;
  totalScore: number;
  roundScores: number[];
  scoringCompleted: boolean;
  autoScoresConfirmed?: boolean;
}

export interface RoundSummary {
  roundNumber: number;
  letter: string;
  packName: string;
  scoresByPlayer: Record<string, number>;
}

export interface ScoringState {
  playerOrder: string[];
  currentCategoryIndex: number;
}

export interface RoomSnapshot {
  code: string;
  phase: GamePhase;
  adminId: string;
  settings: RoomSettings;
  currentRound: number;
  rolledLetter: string | null;
  rollId: number;
  usedLetters: string[];
  roundEndsAt: number | null;
  serverNow: number;
  roundCategories: string[];
  players: PlayerState[];
  scoringState: ScoringState;
  roundHistory: RoundSummary[];
}

export interface CategoryPack {
  id: string;
  name: string;
  description: string;
  categories: string[];
  isCustom?: boolean;
}

export interface RankedPlayer {
  player: PlayerState;
  rank: number;
  isTied: boolean;
}

export type ClientMessage =
  | { type: 'room:create'; name: string; playerId: string; gameType?: GameType }
  | {
      type: 'room:join';
      code: string;
      name: string;
      playerId: string;
      sessionToken?: string;
    }
  | { type: 'hub:select_game'; gameType: GameType }
  | {
      type: 'game:action';
      gameType: GameType;
      action: string;
      payload?: Record<string, unknown>;
    }
  | { type: 'room:update_settings'; settings: Partial<RoomSettings> }
  | { type: 'room:roll_letter' }
  | { type: 'room:start_round' }
  | { type: 'room:end_round_early' }
  | { type: 'answer:update'; categoryIndex: number; value: string }
  | { type: 'answer:batch'; answers: Record<number, string> }
  | { type: 'player:ready'; ready: boolean }
  | { type: 'scoring:advance_category'; categoryIndex: number }
  | { type: 'scoring:advance_player'; playerIndex: number }
  | {
      type: 'scoring:set_player_score';
      playerId: string;
      categoryIndex: number;
      isUnique: boolean;
      bonusPoints: number;
      confirmed?: boolean;
    }
  | { type: 'scoring:confirm_all'; playerId: string }
  | {
      type: 'scoring:admin_override';
      playerId: string;
      categoryIndex: number;
      isUnique: boolean;
      bonusPoints: number;
    }
  | { type: 'scoring:finish_round' }
  | { type: 'game:reset' }
  | { type: 'ping' };

export type ServerMessage =
  | {
      type: 'session:token';
      code: string;
      playerId: string;
      sessionToken: string;
    }
  | { type: 'hub:state'; hub: HubRoomSnapshot; youId: string }
  | { type: 'room:state'; room: RoomSnapshot; youId: string }
  | { type: 'room:error'; message: string; code?: string }
  | { type: 'pong'; serverNow: number };
