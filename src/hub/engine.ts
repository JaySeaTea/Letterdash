import type { GameType, HubPlayer } from './types';

export type LogValue = string | number | boolean | null;

export interface EngineActionContext {
  roomCode: string;
  playerId: string;
  isAdmin: boolean;
  players: HubPlayer[];
  playerJoinOrder: string[];
  adminId: string;
  now: number;
  broadcast: () => void;
  sendError: (message: string, code?: string) => void;
  logInfo: (event: string, fields: Record<string, LogValue>) => void;
  logWarn: (event: string, fields: Record<string, LogValue>) => void;
}

export interface EngineSnapshotContext {
  code: string;
  adminId: string;
  players: HubPlayer[];
  now: number;
}

/**
 * Pluggable contract implemented by every game in the games.tnjunction.net hub.
 * All state mutations remain strictly server-authoritative and room-scoped.
 */
export interface GameEngine<TState = unknown> {
  readonly gameType: GameType;
  createInitialState(players: HubPlayer[], adminId: string): TState;
  onPlayerJoined?(state: TState, player: HubPlayer, players: HubPlayer[]): void;
  onPlayerConnectionChanged?(
    state: TState,
    playerId: string,
    connected: boolean,
    players: HubPlayer[]
  ): void;
  onAdminChanged?(state: TState, newAdminId: string): void;
  handleAction(
    state: TState,
    action: string,
    payload: Record<string, unknown>,
    ctx: EngineActionContext
  ): boolean;
  toSnapshot(state: TState, ctx: EngineSnapshotContext): unknown;
  dispose?(state: TState): void;
}
