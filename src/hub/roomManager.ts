import crypto from 'crypto';
import type { EngineActionContext, GameEngine, LogValue } from './engine';
import { createUniqueRoomCode, normalizeRoomCode } from './roomCode';
import type { GameType, HubPlayer, HubRoomSnapshot } from './types';
import type { RoomSnapshot } from '../game/types';

export interface RoomSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  readonly isOpen: boolean;
}

export interface RoomClientContext {
  socket: RoomSocket;
  roomCode: string | null;
  playerId: string | null;
  sessionToken: string | null;
}

interface ManagedRoom {
  code: string;
  gameType: GameType;
  adminId: string;
  players: Map<string, HubPlayer>;
  playerJoinOrder: string[];
  sessionTokens: Map<string, string>; // strictly server-side; never broadcast
  sockets: Map<string, RoomSocket>;
  gameState: unknown;
  adminTransferTimer: NodeJS.Timeout | null;
  lastActivityAt: number;
}

export interface RoomManagerOptions {
  engines: Record<GameType, GameEngine<unknown>>;
  maxRooms: number;
  maxPlayersPerRoom: number;
  adminGraceMs?: number;
  roomIdleTtlMs?: number;
  soloLobbyIdleTtlMs?: number;
  capacityErrorMessage?: string;
  logInfo: (event: string, fields: Record<string, LogValue>) => void;
  logWarn: (event: string, fields: Record<string, LogValue>) => void;
  nowFn?: () => number;
}

const DEFAULT_ADMIN_GRACE_MS = 15_000;
const DEFAULT_ROOM_IDLE_TTL_MS = 4 * 60 * 60 * 1000;
const DEFAULT_SOLO_LOBBY_IDLE_TTL_MS = 30 * 60 * 1000;
const DEFAULT_CAPACITY_MSG =
  'The games server is at capacity. Please try again later.';

export function generateSessionToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

export function tokensMatch(expected: string | undefined, supplied: unknown): boolean {
  if (!expected || typeof supplied !== 'string' || !supplied) return false;
  const expectedBuf = Buffer.from(expected, 'utf8');
  const suppliedBuf = Buffer.from(supplied, 'utf8');
  if (expectedBuf.length !== suppliedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, suppliedBuf);
}

/**
 * Shared room/session core for all hub games.
 * Enforces 6-char collision-free codes, server-only timing-safe session tokens,
 * duplicate-tab seat protection, cross-room isolation, idle cleanup, and admin failover.
 */
export class RoomManager {
  private readonly rooms = new Map<string, ManagedRoom>();
  private readonly socketContexts = new WeakMap<RoomSocket, RoomClientContext>();
  private readonly engines: Record<GameType, GameEngine<unknown>>;
  private readonly maxRooms: number;
  private readonly maxPlayersPerRoom: number;
  private readonly adminGraceMs: number;
  private readonly roomIdleTtlMs: number;
  private readonly soloLobbyIdleTtlMs: number;
  private readonly capacityErrorMessage: string;
  private readonly logInfo: RoomManagerOptions['logInfo'];
  private readonly logWarn: RoomManagerOptions['logWarn'];
  private readonly nowFn: () => number;

  constructor(options: RoomManagerOptions) {
    this.engines = options.engines;
    this.maxRooms = options.maxRooms;
    this.maxPlayersPerRoom = options.maxPlayersPerRoom;
    this.adminGraceMs = options.adminGraceMs ?? DEFAULT_ADMIN_GRACE_MS;
    this.roomIdleTtlMs = options.roomIdleTtlMs ?? DEFAULT_ROOM_IDLE_TTL_MS;
    this.soloLobbyIdleTtlMs =
      options.soloLobbyIdleTtlMs ?? DEFAULT_SOLO_LOBBY_IDLE_TTL_MS;
    this.capacityErrorMessage =
      options.capacityErrorMessage ?? DEFAULT_CAPACITY_MSG;
    this.logInfo = options.logInfo;
    this.logWarn = options.logWarn;
    this.nowFn = options.nowFn ?? (() => Date.now());
  }

  public get activeRoomCount(): number {
    return this.rooms.size;
  }

  public hasRoom(code: string): boolean {
    return this.rooms.has(normalizeRoomCode(code));
  }

  public registerSocketContext(ctx: RoomClientContext): void {
    this.socketContexts.set(ctx.socket, ctx);
  }

  private getOrderedPlayers(room: ManagedRoom): HubPlayer[] {
    const list: HubPlayer[] = [];
    const seen = new Set<string>();
    for (const id of room.playerJoinOrder) {
      const p = room.players.get(id);
      if (p) {
        list.push({ ...p, isAdmin: p.id === room.adminId });
        seen.add(id);
      }
    }
    for (const p of room.players.values()) {
      if (!seen.has(p.id)) {
        list.push({ ...p, isAdmin: p.id === room.adminId });
      }
    }
    return list;
  }

  private sendJson(socket: RoomSocket, payload: unknown): void {
    if (socket.isOpen) {
      socket.send(JSON.stringify(payload));
    }
  }

  public sendError(socket: RoomSocket, message: string, code?: string): void {
    this.sendJson(socket, {
      type: 'room:error',
      message,
      ...(code ? { code } : {}),
    });
  }

  public buildHubSnapshot(room: ManagedRoom): HubRoomSnapshot {
    const players = this.getOrderedPlayers(room);
    const now = this.nowFn();
    const engine = this.engines[room.gameType];
    const gameSnap = engine.toSnapshot(room.gameState, {
      code: room.code,
      adminId: room.adminId,
      players,
      now,
    });

    const hub: HubRoomSnapshot = {
      code: room.code,
      gameType: room.gameType,
      adminId: room.adminId,
      players,
      serverNow: now,
    };

    switch (room.gameType) {
      case 'letterdash':
        hub.letterdash = gameSnap as RoomSnapshot;
        break;
      case 'ten_thousand':
        hub.tenThousand = gameSnap as HubRoomSnapshot['tenThousand'];
        break;
      case 'shut_the_box':
        hub.shutTheBox = gameSnap as HubRoomSnapshot['shutTheBox'];
        break;
      case 'lcr':
        hub.lcr = gameSnap as HubRoomSnapshot['lcr'];
        break;
      case 'yahtzee':
        hub.yahtzee = gameSnap as HubRoomSnapshot['yahtzee'];
        break;
      case 'war':
        hub.war = gameSnap as HubRoomSnapshot['war'];
        break;
    }

    return hub;
  }

  public broadcastRoom(room: ManagedRoom): void {
    room.lastActivityAt = this.nowFn();
    const hub = this.buildHubSnapshot(room);
    for (const [playerId, socket] of room.sockets.entries()) {
      this.sendJson(socket, {
        type: 'hub:state',
        hub,
        youId: playerId,
      });
    }
  }

  private clearAdminTimer(room: ManagedRoom): void {
    if (room.adminTransferTimer) {
      clearTimeout(room.adminTransferTimer);
      room.adminTransferTimer = null;
    }
  }

  public createRoom(
    ctx: RoomClientContext,
    playerId: string,
    name: string,
    gameType: GameType = 'letterdash'
  ): boolean {
    if (this.rooms.size >= this.maxRooms) {
      this.logWarn('capacity_rejected', {
        code: 'SERVER_FULL',
        activeRooms: this.rooms.size,
        maxRooms: this.maxRooms,
      });
      this.sendError(ctx.socket, this.capacityErrorMessage, 'SERVER_FULL');
      return false;
    }

    this.detachClient(ctx);

    const code = createUniqueRoomCode((c) => this.rooms.has(c));
    const sessionToken = generateSessionToken();
    const host: HubPlayer = {
      id: playerId,
      name,
      connected: true,
      isAdmin: true,
    };
    const engine = this.engines[gameType];
    const room: ManagedRoom = {
      code,
      gameType,
      adminId: playerId,
      players: new Map([[playerId, host]]),
      playerJoinOrder: [playerId],
      sessionTokens: new Map([[playerId, sessionToken]]),
      sockets: new Map([[playerId, ctx.socket]]),
      gameState: engine.createInitialState([host], playerId),
      adminTransferTimer: null,
      lastActivityAt: this.nowFn(),
    };

    this.rooms.set(code, room);
    ctx.roomCode = code;
    ctx.playerId = playerId;
    ctx.sessionToken = sessionToken;

    this.logInfo('room_created', {
      roomCode: code,
      gameType,
      activeRooms: this.rooms.size,
    });

    this.sendJson(ctx.socket, {
      type: 'session:token',
      code,
      playerId,
      sessionToken,
    });
    this.broadcastRoom(room);
    return true;
  }

  public joinRoom(
    ctx: RoomClientContext,
    rawCode: string,
    playerId: string,
    name: string,
    suppliedToken?: string
  ): boolean {
    const code = normalizeRoomCode(rawCode);
    const room = this.rooms.get(code);
    if (!room) {
      this.sendError(
        ctx.socket,
        `Room ${code} was not found. Double-check the 6-character code or host a new room.`,
        'ROOM_NOT_FOUND'
      );
      return false;
    }

    const existing = room.players.get(playerId);
    const engine = this.engines[room.gameType];
    let activeToken: string;

    if (existing) {
      const expectedToken = room.sessionTokens.get(playerId);
      if (!tokensMatch(expectedToken, suppliedToken)) {
        this.logWarn('session_invalid', {
          roomCode: code,
          type: 'room:join',
          reason: suppliedToken ? 'token_mismatch' : 'token_missing',
        });
        this.sendError(
          ctx.socket,
          'Your session could not be verified for this seat. Please rejoin with a new session.',
          'SESSION_INVALID'
        );
        return false;
      }

      if (ctx.roomCode && (ctx.roomCode !== code || ctx.playerId !== playerId)) {
        this.detachClient(ctx);
      }

      activeToken = expectedToken!;
      existing.name = name;
      existing.connected = true;
      existing.isAdmin = room.adminId === playerId;
      if (room.adminId === playerId && room.adminTransferTimer) {
        this.clearAdminTimer(room);
      }
      engine.onPlayerConnectionChanged?.(
        room.gameState,
        playerId,
        true,
        this.getOrderedPlayers(room)
      );
      engine.onPlayerJoined?.(room.gameState, { ...existing }, this.getOrderedPlayers(room));
    } else {
      if (room.players.size >= this.maxPlayersPerRoom) {
        this.logWarn('capacity_rejected', {
          code: 'ROOM_FULL',
          roomCode: code,
          players: room.players.size,
          maxPlayers: this.maxPlayersPerRoom,
        });
        this.sendError(ctx.socket, this.capacityErrorMessage, 'ROOM_FULL');
        return false;
      }

      if (ctx.roomCode && (ctx.roomCode !== code || ctx.playerId !== playerId)) {
        this.detachClient(ctx);
      }

      activeToken = generateSessionToken();
      room.sessionTokens.set(playerId, activeToken);

      const allOffline = this.getOrderedPlayers(room).every((p) => !p.connected);
      const isFirst = room.players.size === 0 || allOffline;
      const newPlayer: HubPlayer = {
        id: playerId,
        name,
        connected: true,
        isAdmin: isFirst,
      };
      room.players.set(playerId, newPlayer);
      room.playerJoinOrder.push(playerId);
      if (isFirst) {
        room.adminId = playerId;
        engine.onAdminChanged?.(room.gameState, playerId);
      }
      engine.onPlayerJoined?.(room.gameState, { ...newPlayer }, this.getOrderedPlayers(room));
    }

    // Bind new socket FIRST so closing a superseded socket cannot clear the new binding.
    const oldSocket = room.sockets.get(playerId);
    room.sockets.set(playerId, ctx.socket);
    ctx.roomCode = code;
    ctx.playerId = playerId;
    ctx.sessionToken = activeToken;

    if (oldSocket && oldSocket !== ctx.socket) {
      const oldCtx = this.socketContexts.get(oldSocket);
      if (oldCtx) {
        oldCtx.roomCode = null;
        oldCtx.playerId = null;
        oldCtx.sessionToken = null;
      }
      oldSocket.close(1000, 'Replaced by new connection');
    }

    this.sendJson(ctx.socket, {
      type: 'session:token',
      code,
      playerId,
      sessionToken: activeToken,
    });
    this.broadcastRoom(room);
    return true;
  }

  private authenticate(
    ctx: RoomClientContext,
    msgType: string
  ): { room: ManagedRoom; player: HubPlayer; isAdmin: boolean } | null {
    if (!ctx.roomCode || !ctx.playerId || !ctx.sessionToken) {
      this.sendError(ctx.socket, 'Join a room first.');
      return null;
    }
    const room = this.rooms.get(ctx.roomCode);
    if (!room) {
      this.sendError(ctx.socket, 'This room is no longer active.', 'ROOM_NOT_FOUND');
      return null;
    }
    if (!tokensMatch(room.sessionTokens.get(ctx.playerId), ctx.sessionToken)) {
      this.logWarn('session_invalid', {
        roomCode: ctx.roomCode,
        type: msgType,
        reason: 'token_mismatch',
      });
      this.sendError(
        ctx.socket,
        'Session verification failed. Please rejoin the room.',
        'SESSION_INVALID'
      );
      return null;
    }
    const player = room.players.get(ctx.playerId);
    if (!player) {
      this.logWarn('unauthorized_action', {
        roomCode: room.code,
        type: msgType,
        reason: 'player_not_found',
      });
      this.sendError(
        ctx.socket,
        'Your player seat was not found. Please rejoin the room.',
        'SESSION_INVALID'
      );
      return null;
    }
    return { room, player, isAdmin: room.adminId === ctx.playerId };
  }

  /**
   * Switches the active game inside a room while preserving the player roster,
   * admin seat, and server-side session tokens.
   */
  public selectGame(ctx: RoomClientContext, gameType: GameType): boolean {
    const auth = this.authenticate(ctx, 'hub:select_game');
    if (!auth) return false;
    const { room, isAdmin } = auth;
    if (!isAdmin) {
      this.logWarn('unauthorized_action', {
        roomCode: room.code,
        type: 'hub:select_game',
      });
      this.sendError(ctx.socket, 'Only the host can switch games.', 'UNAUTHORIZED');
      return false;
    }

    const prevEngine = this.engines[room.gameType];
    prevEngine.dispose?.(room.gameState);

    room.gameType = gameType;
    const nextEngine = this.engines[gameType];
    room.gameState = nextEngine.createInitialState(
      this.getOrderedPlayers(room),
      room.adminId
    );
    this.logInfo('game_switched', {
      roomCode: room.code,
      gameType,
      players: room.players.size,
    });
    this.broadcastRoom(room);
    return true;
  }

  public dispatchGameAction(
    ctx: RoomClientContext,
    expectedGameType: GameType,
    action: string,
    payload: Record<string, unknown>
  ): boolean {
    const auth = this.authenticate(ctx, `game:action:${action}`);
    if (!auth) return false;
    const { room, player, isAdmin } = auth;
    if (room.gameType !== expectedGameType) {
      this.sendError(
        ctx.socket,
        'The active game changed. Please refresh your view.',
        'GAME_MISMATCH'
      );
      return false;
    }

    const engine = this.engines[room.gameType];
    room.lastActivityAt = this.nowFn();
    const actionCtx: EngineActionContext = {
      roomCode: room.code,
      playerId: player.id,
      isAdmin,
      players: this.getOrderedPlayers(room),
      playerJoinOrder: [...room.playerJoinOrder],
      adminId: room.adminId,
      now: this.nowFn(),
      broadcast: () => this.broadcastRoom(room),
      sendError: (message, code) => this.sendError(ctx.socket, message, code),
      logInfo: this.logInfo,
      logWarn: this.logWarn,
    };
    return engine.handleAction(room.gameState, action, payload, actionCtx);
  }

  public dispatchLegacyLetterdashMessage(
    ctx: RoomClientContext,
    action: string,
    payload: Record<string, unknown>
  ): boolean {
    return this.dispatchGameAction(ctx, 'letterdash', action, payload);
  }

  public detachClient(ctx: RoomClientContext): void {
    if (!ctx.roomCode || !ctx.playerId) return;
    const room = this.rooms.get(ctx.roomCode);
    if (!room) {
      ctx.roomCode = null;
      ctx.playerId = null;
      ctx.sessionToken = null;
      return;
    }

    const currentSocket = room.sockets.get(ctx.playerId);
    if (currentSocket === ctx.socket) {
      room.sockets.delete(ctx.playerId);
      const player = room.players.get(ctx.playerId);
      if (player) {
        player.connected = false;
      }
      this.engines[room.gameType].onPlayerConnectionChanged?.(
        room.gameState,
        ctx.playerId,
        false,
        this.getOrderedPlayers(room)
      );

      if (room.adminId === ctx.playerId) {
        this.clearAdminTimer(room);
        room.adminTransferTimer = setTimeout(() => {
          const adminPlayer = room.players.get(room.adminId);
          if (adminPlayer && adminPlayer.connected) return;
          const nextConnected = this.getOrderedPlayers(room).find((p) => p.connected);
          if (nextConnected) {
            room.adminId = nextConnected.id;
            for (const p of room.players.values()) {
              p.isAdmin = p.id === room.adminId;
            }
            this.engines[room.gameType].onAdminChanged?.(room.gameState, room.adminId);
            this.broadcastRoom(room);
          }
        }, this.adminGraceMs);
      }

      this.broadcastRoom(room);
    }

    ctx.roomCode = null;
    ctx.playerId = null;
    ctx.sessionToken = null;
  }

  public cleanupExpiredRooms(): number {
    const now = this.nowFn();
    let removed = 0;

    for (const [code, room] of this.rooms.entries()) {
      const idleMs = now - room.lastActivityAt;
      const expiredEmpty = room.sockets.size === 0 && idleMs > this.roomIdleTtlMs;
      const expiredSoloLobby =
        room.players.size <= 1 && idleMs > this.soloLobbyIdleTtlMs;

      if (expiredEmpty || expiredSoloLobby) {
        const playerCount = room.players.size;
        for (const socket of room.sockets.values()) {
          this.sendError(socket, 'This lobby expired after being idle.', 'ROOM_NOT_FOUND');
          socket.close(1000, 'Room expired');
        }
        this.clearAdminTimer(room);
        this.engines[room.gameType].dispose?.(room.gameState);
        this.rooms.delete(code);
        removed += 1;
        this.logInfo('room_expired', {
          roomCode: code,
          gameType: room.gameType,
          reason: expiredEmpty ? 'empty_idle' : 'solo_lobby_idle',
          players: playerCount,
          activeRooms: this.rooms.size,
        });
      }
    }

    return removed;
  }
}
