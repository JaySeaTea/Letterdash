import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import type { Duplex } from 'stream';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { BUILTIN_PACKS, pickCategoriesWithoutRepeat } from './src/game/categories';
import {
  buildInitialRoundScores,
  computeCategoryTotal,
  generateRoomCode,
  rollNextLetter,
  sumRoundScore,
} from './src/game/rules';
import {
  MAX_ANSWER_LEN,
  MAX_CATEGORIES_PER_PACK,
  MAX_CATEGORY_NAME_LEN,
  MAX_PACK_ID_LEN,
  MAX_PACK_NAME_LEN,
  MAX_PLAYER_NAME_LEN,
  RATE_LIMIT_MAX_MSGS,
  RATE_LIMIT_WINDOW_MS,
  checkSlidingWindowRateLimit,
  evaluateOrigin,
  isPlainObject,
  isValidPlayerId,
  isValidRoomCode,
  sanitizeText,
} from './src/game/security';
import type {
  ClientMessage,
  GamePhase,
  PlayerState,
  RoomSettings,
  RoomSnapshot,
  RoundSummary,
  ScoringState,
  ServerMessage,
} from './src/game/types';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

function loadAppVersion(): string {
  try {
    const pkgPath = path.resolve(__dirname, 'package.json');
    const raw = fs.readFileSync(pkgPath, 'utf8');
    const parsed = JSON.parse(raw) as { version?: unknown };
    return typeof parsed.version === 'string' && parsed.version.trim()
      ? parsed.version.trim()
      : '1.1.0';
  } catch {
    return '1.1.0';
  }
}

const APP_VERSION = loadAppVersion();
const ADMIN_GRACE_MS = 15_000;
const ROOM_IDLE_TTL_MS = 4 * 60 * 60 * 1000;
const SOLO_LOBBY_IDLE_TTL_MS = 30 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const WS_MAX_PAYLOAD_BYTES = 16 * 1024;
const MAX_ROOMS = Math.max(1, Number(process.env.MAX_ROOMS) || 50);
const MAX_PLAYERS_PER_ROOM = Math.max(1, Number(process.env.MAX_PLAYERS_PER_ROOM) || 24);
const MAX_RATE_LIMIT_VIOLATIONS = 15;
const CAPACITY_ERROR_MESSAGE =
  'The Letterdash server is at capacity. Please try again later.';

const KNOWN_MESSAGE_TYPES = new Set<string>([
  'ping',
  'room:create',
  'room:join',
  'room:update_settings',
  'room:roll_letter',
  'room:start_round',
  'room:end_round_early',
  'answer:update',
  'answer:batch',
  'player:ready',
  'scoring:advance_category',
  'scoring:advance_player',
  'scoring:set_player_score',
  'scoring:confirm_all',
  'scoring:admin_override',
  'scoring:finish_round',
  'game:reset',
]);

interface InternalRoom {
  code: string;
  phase: GamePhase;
  adminId: string;
  settings: RoomSettings;
  currentRound: number;
  rolledLetter: string | null;
  rollId: number;
  usedLetters: string[];
  usedCategoriesByPack: Map<string, Set<string>>; // strictly server-side; never broadcast
  roundEndsAt: number | null;
  roundCategories: string[];
  players: Map<string, PlayerState>;
  playerJoinOrder: string[];
  sessionTokens: Map<string, string>; // strictly server-side; never broadcast
  scoringState: ScoringState;
  roundHistory: RoundSummary[];
  sockets: Map<string, WebSocket>;
  roundTimer: NodeJS.Timeout | null;
  adminTransferTimer: NodeJS.Timeout | null;
  lastActivityAt: number;
}

interface ClientContext {
  ws: WebSocket;
  roomCode: string | null;
  playerId: string | null;
  sessionToken: string | null;
  msgTimestamps: number[];
  rateLimitViolations: number;
  lastRateWarnAt: number;
}

const rooms = new Map<string, InternalRoom>();
const socketContexts = new WeakMap<WebSocket, ClientContext>();
const defaultPack = BUILTIN_PACKS[0];

type LogValue = string | number | boolean | null;

function sanitizeLogField(value: string | undefined | null, maxLen = 200): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = sanitizeText(value, maxLen);
  return cleaned || null;
}

function logInfo(event: string, fields: Record<string, LogValue>): void {
  console.log(
    JSON.stringify({ ts: new Date().toISOString(), level: 'info', event, ...fields })
  );
}

function logWarn(event: string, fields: Record<string, LogValue>): void {
  console.warn(
    JSON.stringify({ ts: new Date().toISOString(), level: 'warn', event, ...fields })
  );
}

function rejectUpgrade(socket: Duplex, statusCode: 403 | 404, statusText: string): void {
  if (socket.listenerCount('error') === 0) {
    socket.on('error', () => {
      if (!socket.destroyed) socket.destroy();
    });
  }
  if (!socket.destroyed && socket.writable) {
    const body = statusText;
    socket.write(
      `HTTP/1.1 ${statusCode} ${statusText}\r\n` +
        'Connection: close\r\n' +
        'Content-Type: text/plain\r\n' +
        `Content-Length: ${Buffer.byteLength(body)}\r\n` +
        '\r\n' +
        body
    );
  }
  socket.destroy();
}

function rejectUnauthorized(
  ctx: ClientContext,
  roomCode: string,
  msgType: string,
  message: string
): void {
  logWarn('unauthorized_action', { roomCode, type: msgType });
  sendJson(ctx.ws, {
    type: 'room:error',
    code: 'UNAUTHORIZED',
    message,
  });
}

function generateSessionToken(): string {
  return crypto.randomBytes(24).toString('base64url');
}

function tokensMatch(expected: string | undefined, supplied: unknown): boolean {
  if (!expected || typeof supplied !== 'string' || !supplied) return false;
  const expectedBuf = Buffer.from(expected, 'utf8');
  const suppliedBuf = Buffer.from(supplied, 'utf8');
  if (expectedBuf.length !== suppliedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, suppliedBuf);
}

function createDefaultSettings(): RoomSettings {
  return {
    timeLimitSec: 120,
    totalRounds: 3,
    categoryCount: 10,
    includeAllLetters: false,
    avoidRepeatLetters: true,
    activePackId: defaultPack.id,
    activePackName: defaultPack.name,
    categories: [...defaultPack.categories],
  };
}

function createUniqueRoomCode(): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    const code = generateRoomCode();
    if (!rooms.has(code)) return code;
  }
  return `${generateRoomCode()}${Math.floor(Math.random() * 10)}`.slice(0, 4);
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function getOrderedPlayers(room: InternalRoom): PlayerState[] {
  const list: PlayerState[] = [];
  const seen = new Set<string>();
  for (const id of room.playerJoinOrder) {
    const player = room.players.get(id);
    if (player) {
      list.push(player);
      seen.add(id);
    }
  }
  for (const player of room.players.values()) {
    if (!seen.has(player.id)) list.push(player);
  }
  return list;
}

function toRoomSnapshot(room: InternalRoom): RoomSnapshot {
  const players = getOrderedPlayers(room).map((p) => ({
    ...p,
    isAdmin: p.id === room.adminId,
    answers: { ...p.answers },
    scores: { ...p.scores },
    roundScores: [...p.roundScores],
  }));

  return {
    code: room.code,
    phase: room.phase,
    adminId: room.adminId,
    settings: {
      ...room.settings,
      categories: [...room.settings.categories],
    },
    currentRound: room.currentRound,
    rolledLetter: room.rolledLetter,
    rollId: room.rollId,
    usedLetters: [...room.usedLetters],
    roundEndsAt: room.roundEndsAt,
    serverNow: Date.now(),
    roundCategories: [...room.roundCategories],
    players,
    scoringState: {
      playerOrder: [...room.scoringState.playerOrder],
      currentCategoryIndex: room.scoringState.currentCategoryIndex,
    },
    roundHistory: room.roundHistory.map((r) => ({
      ...r,
      scoresByPlayer: { ...r.scoresByPlayer },
    })),
  };
}

function sendJson(ws: WebSocket, payload: ServerMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room: InternalRoom): void {
  room.lastActivityAt = Date.now();
  const snapshot = toRoomSnapshot(room);
  for (const [playerId, ws] of room.sockets.entries()) {
    sendJson(ws, {
      type: 'room:state',
      room: snapshot,
      youId: playerId,
    });
  }
}

function clearRoomTimers(room: InternalRoom): void {
  if (room.roundTimer) {
    clearTimeout(room.roundTimer);
    room.roundTimer = null;
  }
  if (room.adminTransferTimer) {
    clearTimeout(room.adminTransferTimer);
    room.adminTransferTimer = null;
  }
}

function checkPlayerScoringCompleted(player: PlayerState, categoryCount: number): boolean {
  for (let i = 0; i < categoryCount; i++) {
    const score = player.scores[i];
    if (score && !score.isBlank && !score.confirmed) {
      return false;
    }
  }
  return true;
}

function lockRoundAndEnterScoring(room: InternalRoom): void {
  if (room.phase !== 'PLAYING') return;
  if (room.roundTimer) {
    clearTimeout(room.roundTimer);
    room.roundTimer = null;
  }

  room.phase = 'SCORING';
  room.roundEndsAt = null;

  const letter = room.rolledLetter ?? 'A';
  const ordered = getOrderedPlayers(room);
  const initialScores = buildInitialRoundScores(
    ordered.map((p) => ({ id: p.id, name: p.name, answers: p.answers })),
    room.roundCategories.length,
    letter
  );

  for (const player of ordered) {
    const pScores = initialScores[player.id] ?? {};
    player.scores = pScores;
    player.roundTotal = sumRoundScore(pScores);
    player.scoringCompleted = checkPlayerScoringCompleted(
      player,
      room.roundCategories.length
    );
    player.autoScoresConfirmed = false;
  }

  // Start prompt-by-prompt scoring at category index 0 with fixed player join order.
  const playerOrder = ordered.map((p) => p.id);
  room.scoringState = {
    playerOrder,
    currentCategoryIndex: 0,
  };

  broadcastRoom(room);
}

function finishRoundAndTransition(room: InternalRoom): void {
  const scoresByPlayer: Record<string, number> = {};
  for (const player of getOrderedPlayers(room)) {
    player.roundTotal = sumRoundScore(player.scores);
    player.totalScore += player.roundTotal;
    player.roundScores.push(player.roundTotal);
    player.scoringCompleted = true;
    scoresByPlayer[player.id] = player.roundTotal;
  }

  room.roundHistory.push({
    roundNumber: room.currentRound,
    letter: room.rolledLetter ?? '?',
    packName: room.settings.activePackName,
    scoresByPlayer,
  });

  if (room.currentRound >= room.settings.totalRounds) {
    room.phase = 'FINAL_LEADERBOARD';
  } else {
    room.phase = 'LEADERBOARD';
    room.rolledLetter = null;
  }

  broadcastRoom(room);
}

function createPlayer(id: string, name: string, isAdmin: boolean): PlayerState {
  return {
    id,
    name,
    connected: true,
    isAdmin,
    readyForScoring: false,
    answers: {},
    scores: {},
    roundTotal: 0,
    totalScore: 0,
    roundScores: [],
    scoringCompleted: false,
    autoScoresConfirmed: false,
  };
}

function detachClientFromRoom(ctx: ClientContext): void {
  if (!ctx.roomCode || !ctx.playerId) return;
  const room = rooms.get(ctx.roomCode);
  if (!room) {
    ctx.roomCode = null;
    ctx.playerId = null;
    ctx.sessionToken = null;
    return;
  }

  // Only clear if this exact socket is still registered for this player
  const currentWs = room.sockets.get(ctx.playerId);
  if (currentWs === ctx.ws) {
    room.sockets.delete(ctx.playerId);
    const player = room.players.get(ctx.playerId);
    if (player) {
      player.connected = false;
    }

    // If the admin disconnected while others are still connected, transfer after grace period
    if (room.adminId === ctx.playerId) {
      if (room.adminTransferTimer) clearTimeout(room.adminTransferTimer);
      room.adminTransferTimer = setTimeout(() => {
        const adminPlayer = room.players.get(room.adminId);
        if (adminPlayer && adminPlayer.connected) return;
        const nextConnected = getOrderedPlayers(room).find((p) => p.connected);
        if (nextConnected) {
          room.adminId = nextConnected.id;
          broadcastRoom(room);
        }
      }, ADMIN_GRACE_MS);
    }

    broadcastRoom(room);
  }

  ctx.roomCode = null;
  ctx.playerId = null;
  ctx.sessionToken = null;
}

function handleMessage(ctx: ClientContext, raw: string): void {
  const now = Date.now();
  if (
    !checkSlidingWindowRateLimit(
      ctx.msgTimestamps,
      now,
      RATE_LIMIT_MAX_MSGS,
      RATE_LIMIT_WINDOW_MS
    )
  ) {
    ctx.rateLimitViolations += 1;
    if (ctx.rateLimitViolations >= MAX_RATE_LIMIT_VIOLATIONS) {
      logWarn('rate_limit_closed', {
        roomCode: ctx.roomCode,
        violations: ctx.rateLimitViolations,
        maxMsgs: RATE_LIMIT_MAX_MSGS,
        windowMs: RATE_LIMIT_WINDOW_MS,
      });
      ctx.ws.close(1008, 'Rate limit exceeded');
      return;
    }
    if (now - ctx.lastRateWarnAt > 1000) {
      ctx.lastRateWarnAt = now;
      sendJson(ctx.ws, {
        type: 'room:error',
        code: 'RATE_LIMITED',
        message: 'Too many messages sent too quickly. Please slow down.',
      });
    }
    return;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    sendJson(ctx.ws, { type: 'room:error', message: 'Invalid message payload.' });
    return;
  }

  if (!isPlainObject(parsed) || typeof parsed.type !== 'string' || !KNOWN_MESSAGE_TYPES.has(parsed.type)) {
    sendJson(ctx.ws, { type: 'room:error', message: 'Unsupported message format.' });
    return;
  }

  const msg = parsed as unknown as ClientMessage;

  if (msg.type === 'ping') {
    sendJson(ctx.ws, { type: 'pong', serverNow: Date.now() });
    return;
  }

  if (msg.type === 'room:create') {
    if (rooms.size >= MAX_ROOMS) {
      logWarn('capacity_rejected', {
        code: 'SERVER_FULL',
        activeRooms: rooms.size,
        maxRooms: MAX_ROOMS,
      });
      sendJson(ctx.ws, {
        type: 'room:error',
        code: 'SERVER_FULL',
        message: CAPACITY_ERROR_MESSAGE,
      });
      return;
    }
    if (typeof parsed.name !== 'string' || !isValidPlayerId(parsed.playerId)) {
      sendJson(ctx.ws, { type: 'room:error', message: 'Invalid player details.' });
      return;
    }
    const name = sanitizeText(parsed.name, MAX_PLAYER_NAME_LEN);
    const playerId = parsed.playerId.trim();
    if (!name) {
      sendJson(ctx.ws, { type: 'room:error', message: 'Please enter your name.' });
      return;
    }

    detachClientFromRoom(ctx);

    const code = createUniqueRoomCode();
    const sessionToken = generateSessionToken();
    const room: InternalRoom = {
      code,
      phase: 'LOBBY',
      adminId: playerId,
      settings: createDefaultSettings(),
      currentRound: 0,
      rolledLetter: null,
      rollId: 0,
      usedLetters: [],
      usedCategoriesByPack: new Map(),
      roundEndsAt: null,
      roundCategories: [],
      players: new Map(),
      playerJoinOrder: [playerId],
      sessionTokens: new Map([[playerId, sessionToken]]),
      scoringState: { playerOrder: [], currentCategoryIndex: 0 },
      roundHistory: [],
      sockets: new Map(),
      roundTimer: null,
      adminTransferTimer: null,
      lastActivityAt: Date.now(),
    };

    const player = createPlayer(playerId, name, true);
    room.players.set(playerId, player);
    room.sockets.set(playerId, ctx.ws);
    rooms.set(code, room);

    ctx.roomCode = code;
    ctx.playerId = playerId;
    ctx.sessionToken = sessionToken;

    logInfo('room_created', { roomCode: code, activeRooms: rooms.size });

    sendJson(ctx.ws, {
      type: 'session:token',
      code,
      playerId,
      sessionToken,
    });
    broadcastRoom(room);
    return;
  }

  if (msg.type === 'room:join') {
    if (
      !isValidRoomCode(parsed.code) ||
      typeof parsed.name !== 'string' ||
      !isValidPlayerId(parsed.playerId)
    ) {
      sendJson(ctx.ws, { type: 'room:error', message: 'Enter a valid 4-character room code and name.' });
      return;
    }

    const code = parsed.code.trim().toUpperCase();
    const name = sanitizeText(parsed.name, MAX_PLAYER_NAME_LEN);
    const playerId = parsed.playerId.trim();
    const suppliedToken =
      typeof parsed.sessionToken === 'string' ? parsed.sessionToken : undefined;

    if (!name) {
      sendJson(ctx.ws, { type: 'room:error', message: 'Please enter your name.' });
      return;
    }

    const room = rooms.get(code);
    if (!room) {
      sendJson(ctx.ws, {
        type: 'room:error',
        code: 'ROOM_NOT_FOUND',
        message: `Room ${code} was not found. Double-check the code or host a new game.`,
      });
      return;
    }

    const existing = room.players.get(playerId);
    let activeToken: string;

    if (existing) {
      const expectedToken = room.sessionTokens.get(playerId);
      if (!tokensMatch(expectedToken, suppliedToken)) {
        logWarn('session_invalid', {
          roomCode: code,
          type: msg.type,
          reason: suppliedToken ? 'token_mismatch' : 'token_missing',
        });
        sendJson(ctx.ws, {
          type: 'room:error',
          code: 'SESSION_INVALID',
          message: 'Your session could not be verified for this seat. Please rejoin with a new session.',
        });
        return;
      }
      if (ctx.roomCode && (ctx.roomCode !== code || ctx.playerId !== playerId)) {
        detachClientFromRoom(ctx);
      }
      activeToken = expectedToken!;
      existing.name = name;
      existing.connected = true;
      if (room.adminId === playerId && room.adminTransferTimer) {
        clearTimeout(room.adminTransferTimer);
        room.adminTransferTimer = null;
      }
    } else {
      if (room.players.size >= MAX_PLAYERS_PER_ROOM) {
        logWarn('capacity_rejected', {
          code: 'ROOM_FULL',
          roomCode: code,
          players: room.players.size,
          maxPlayers: MAX_PLAYERS_PER_ROOM,
        });
        sendJson(ctx.ws, {
          type: 'room:error',
          code: 'ROOM_FULL',
          message: CAPACITY_ERROR_MESSAGE,
        });
        return;
      }
      if (ctx.roomCode && (ctx.roomCode !== code || ctx.playerId !== playerId)) {
        detachClientFromRoom(ctx);
      }
      activeToken = generateSessionToken();
      room.sessionTokens.set(playerId, activeToken);

      const noConnectedAdmin =
        !room.players.get(room.adminId)?.connected &&
        getOrderedPlayers(room).every((p) => !p.connected);
      const isFirst = room.players.size === 0 || noConnectedAdmin;
      const newPlayer = createPlayer(playerId, name, isFirst);
      room.players.set(playerId, newPlayer);
      room.playerJoinOrder.push(playerId);
      if (isFirst) {
        room.adminId = playerId;
      }
      if (room.phase === 'SCORING' && !room.scoringState.playerOrder.includes(playerId)) {
        room.scoringState.playerOrder.push(playerId);
      }
    }

    // Bind the new socket FIRST so closing the superseded socket can never clear
    // the new socket's room/player binding or trigger a false disconnect.
    const oldWs = room.sockets.get(playerId);
    room.sockets.set(playerId, ctx.ws);
    ctx.roomCode = code;
    ctx.playerId = playerId;
    ctx.sessionToken = activeToken;

    if (oldWs && oldWs !== ctx.ws) {
      const oldCtx = socketContexts.get(oldWs);
      if (oldCtx) {
        oldCtx.roomCode = null;
        oldCtx.playerId = null;
        oldCtx.sessionToken = null;
      }
      if (oldWs.readyState === WebSocket.OPEN || oldWs.readyState === WebSocket.CONNECTING) {
        oldWs.close(1000, 'Replaced by new connection');
      }
    }

    sendJson(ctx.ws, {
      type: 'session:token',
      code,
      playerId,
      sessionToken: activeToken,
    });
    broadcastRoom(room);
    return;
  }

  // All remaining messages require an authenticated session strictly bound to ctx.roomCode & ctx.playerId
  if (!ctx.roomCode || !ctx.playerId || !ctx.sessionToken) {
    sendJson(ctx.ws, { type: 'room:error', message: 'Join a room first.' });
    return;
  }

  const room = rooms.get(ctx.roomCode);
  if (!room) {
    sendJson(ctx.ws, {
      type: 'room:error',
      code: 'ROOM_NOT_FOUND',
      message: 'This room is no longer active.',
    });
    return;
  }

  if (!tokensMatch(room.sessionTokens.get(ctx.playerId), ctx.sessionToken)) {
    logWarn('session_invalid', {
      roomCode: ctx.roomCode,
      type: msg.type,
      reason: 'token_mismatch',
    });
    sendJson(ctx.ws, {
      type: 'room:error',
      code: 'SESSION_INVALID',
      message: 'Session verification failed. Please rejoin the room.',
    });
    return;
  }

  const sender = room.players.get(ctx.playerId);
  if (!sender) {
    logWarn('unauthorized_action', {
      roomCode: room.code,
      type: msg.type,
      reason: 'player_not_found',
    });
    sendJson(ctx.ws, {
      type: 'room:error',
      code: 'SESSION_INVALID',
      message: 'Your player seat was not found. Please rejoin the room.',
    });
    return;
  }
  const isAdmin = room.adminId === ctx.playerId;

  if (msg.type === 'room:update_settings') {
    if (!isAdmin) {
      rejectUnauthorized(ctx, room.code, msg.type, 'Only the host can update room settings.');
      return;
    }
    if (room.phase !== 'LOBBY' && room.phase !== 'LEADERBOARD') return;
    if (!isPlainObject(parsed.settings)) return;

    const incoming = parsed.settings;
    const next: RoomSettings = { ...room.settings };

    if (incoming.timeLimitSec !== undefined) {
      next.timeLimitSec = clampInt(incoming.timeLimitSec, 15, 600, next.timeLimitSec);
    }
    if (incoming.totalRounds !== undefined) {
      next.totalRounds = clampInt(
        incoming.totalRounds,
        Math.max(1, room.currentRound),
        20,
        next.totalRounds
      );
    }
    if (incoming.categoryCount !== undefined) {
      next.categoryCount = clampInt(incoming.categoryCount, 1, MAX_CATEGORIES_PER_PACK, next.categoryCount);
    }
    if (typeof incoming.includeAllLetters === 'boolean') {
      next.includeAllLetters = incoming.includeAllLetters;
    }
    if (typeof incoming.avoidRepeatLetters === 'boolean') {
      next.avoidRepeatLetters = incoming.avoidRepeatLetters;
    }
    if (typeof incoming.activePackId === 'string') {
      const cleanedId = sanitizeText(incoming.activePackId, MAX_PACK_ID_LEN);
      if (cleanedId) next.activePackId = cleanedId;
    }
    if (typeof incoming.activePackName === 'string') {
      const cleanedName = sanitizeText(incoming.activePackName, MAX_PACK_NAME_LEN);
      if (cleanedName) next.activePackName = cleanedName;
    }
    if (Array.isArray(incoming.categories)) {
      const cleaned = incoming.categories
        .slice(0, MAX_CATEGORIES_PER_PACK)
        .filter((c): c is string => typeof c === 'string')
        .map((c) => sanitizeText(c, MAX_CATEGORY_NAME_LEN))
        .filter(Boolean);
      if (cleaned.length > 0) {
        next.categories = cleaned;
        next.categoryCount = Math.min(next.categoryCount, cleaned.length);
      }
    }

    room.settings = next;
    broadcastRoom(room);
    return;
  }

  if (msg.type === 'room:roll_letter') {
    if (!isAdmin) {
      rejectUnauthorized(ctx, room.code, msg.type, 'Only the host can roll the letter.');
      return;
    }
    if (room.phase !== 'LOBBY' && room.phase !== 'LEADERBOARD') return;

    const letter = rollNextLetter(
      room.settings.includeAllLetters,
      room.settings.avoidRepeatLetters,
      room.usedLetters
    );
    room.rolledLetter = letter;
    room.rollId += 1;
    broadcastRoom(room);
    return;
  }

  if (msg.type === 'room:start_round') {
    if (!isAdmin) {
      rejectUnauthorized(ctx, room.code, msg.type, 'Only the host can start the round.');
      return;
    }
    if (room.phase !== 'LOBBY' && room.phase !== 'LEADERBOARD') return;

    if (room.settings.categories.length === 0) {
      sendJson(ctx.ws, {
        type: 'room:error',
        message: 'Select a category pack with at least one category.',
      });
      return;
    }

    if (!room.rolledLetter) {
      room.rolledLetter = rollNextLetter(
        room.settings.includeAllLetters,
        room.settings.avoidRepeatLetters,
        room.usedLetters
      );
      room.rollId += 1;
    }

    if (!room.usedLetters.includes(room.rolledLetter)) {
      room.usedLetters.push(room.rolledLetter);
    }

    const roundCount = Math.min(room.settings.categoryCount, room.settings.categories.length);
    const packKey =
      room.settings.activePackId.trim().toLowerCase() ||
      room.settings.activePackName.trim().toLowerCase() ||
      'default';
    const prevUsed = room.usedCategoriesByPack.get(packKey) ?? new Set<string>();
    const { picked, nextUsed, didReset } = pickCategoriesWithoutRepeat(
      room.settings.categories,
      roundCount,
      prevUsed
    );
    room.usedCategoriesByPack.set(packKey, nextUsed);
    room.roundCategories = picked;
    if (didReset) {
      logInfo('pack_prompts_reset', { roomCode: room.code, packId: packKey });
    }
    room.currentRound += 1;
    if (room.currentRound > room.settings.totalRounds) {
      room.settings.totalRounds = room.currentRound;
    }
    room.phase = 'PLAYING';
    room.roundEndsAt = Date.now() + room.settings.timeLimitSec * 1000;

    for (const player of room.players.values()) {
      player.answers = {};
      player.scores = {};
      player.roundTotal = 0;
      player.readyForScoring = false;
      player.scoringCompleted = false;
      player.autoScoresConfirmed = false;
    }

    if (room.roundTimer) clearTimeout(room.roundTimer);
    room.roundTimer = setTimeout(() => {
      lockRoundAndEnterScoring(room);
    }, room.settings.timeLimitSec * 1000 + 500);

    broadcastRoom(room);
    return;
  }

  if (msg.type === 'answer:update') {
    if (room.phase !== 'PLAYING') return;
    if (typeof parsed.categoryIndex !== 'number' || !Number.isFinite(parsed.categoryIndex)) return;
    if (typeof parsed.value !== 'string') return;
    const idx = Math.floor(parsed.categoryIndex);
    if (idx < 0 || idx >= room.roundCategories.length) return;
    sender.answers[idx] = sanitizeText(parsed.value, MAX_ANSWER_LEN);
    // Keep server quiet on every keystroke; clients update locally and only need periodic/end sync
    room.lastActivityAt = Date.now();
    return;
  }

  if (msg.type === 'answer:batch') {
    if (room.phase !== 'PLAYING') return;
    if (!isPlainObject(parsed.answers)) return;
    for (const [key, value] of Object.entries(parsed.answers)) {
      if (typeof value !== 'string') continue;
      const idx = Math.floor(Number(key));
      if (Number.isInteger(idx) && idx >= 0 && idx < room.roundCategories.length) {
        sender.answers[idx] = sanitizeText(value, MAX_ANSWER_LEN);
      }
    }
    room.lastActivityAt = Date.now();
    return;
  }

  if (msg.type === 'player:ready') {
    if (room.phase !== 'PLAYING') return;
    if (typeof parsed.ready !== 'boolean') return;
    sender.readyForScoring = parsed.ready;

    const connectedPlayers = getOrderedPlayers(room).filter((p) => p.connected);
    if (
      connectedPlayers.length > 0 &&
      connectedPlayers.every((p) => p.readyForScoring)
    ) {
      lockRoundAndEnterScoring(room);
      return;
    }

    broadcastRoom(room);
    return;
  }

  if (msg.type === 'room:end_round_early') {
    if (!isAdmin) {
      rejectUnauthorized(ctx, room.code, msg.type, 'Only the host can end the round early.');
      return;
    }
    if (room.phase !== 'PLAYING') return;
    lockRoundAndEnterScoring(room);
    return;
  }

  if (msg.type === 'scoring:advance_category') {
    if (!isAdmin) {
      rejectUnauthorized(ctx, room.code, msg.type, 'Only the host can navigate scoring prompts.');
      return;
    }
    if (room.phase !== 'SCORING') return;
    if (typeof parsed.categoryIndex !== 'number' || !Number.isFinite(parsed.categoryIndex)) return;
    const maxIdx = Math.max(0, room.roundCategories.length - 1);
    room.scoringState.currentCategoryIndex = clampInt(parsed.categoryIndex, 0, maxIdx, 0);
    broadcastRoom(room);
    return;
  }

  if (msg.type === 'scoring:advance_player') {
    if (!isAdmin) {
      rejectUnauthorized(ctx, room.code, msg.type, 'Only the host can navigate scoring prompts.');
      return;
    }
    if (room.phase !== 'SCORING') return;
    if (typeof parsed.playerIndex !== 'number' || !Number.isFinite(parsed.playerIndex)) return;
    const maxIdx = Math.max(0, room.roundCategories.length - 1);
    room.scoringState.currentCategoryIndex = clampInt(parsed.playerIndex, 0, maxIdx, 0);
    broadcastRoom(room);
    return;
  }

  if (msg.type === 'scoring:set_player_score' || msg.type === 'scoring:admin_override') {
    if (!isAdmin) {
      rejectUnauthorized(ctx, room.code, msg.type, 'Only the host can modify scores.');
      return;
    }
    if (room.phase !== 'SCORING') return;
    if (typeof parsed.playerId !== 'string') return;
    if (typeof parsed.categoryIndex !== 'number' || !Number.isFinite(parsed.categoryIndex)) return;
    if (typeof parsed.isUnique !== 'boolean') return;
    if (typeof parsed.bonusPoints !== 'number' || !Number.isFinite(parsed.bonusPoints)) return;

    const targetPlayer = room.players.get(parsed.playerId);
    if (!targetPlayer) return;

    const catIdx = Math.floor(parsed.categoryIndex);
    const existing = targetPlayer.scores[catIdx];
    if (!existing) return;

    const isUnique = parsed.isUnique;
    const bonusPoints = Math.max(0, Math.min(50, Math.floor(parsed.bonusPoints)));
    const { baseAwarded, bonusAwarded, total } = computeCategoryTotal(
      isUnique,
      bonusPoints
    );

    targetPlayer.scores[catIdx] = {
      ...existing,
      isUnique,
      baseAwarded,
      bonusPoints: bonusAwarded,
      total,
      scoredBy: 'admin',
      confirmed: true,
    };

    targetPlayer.roundTotal = sumRoundScore(targetPlayer.scores);
    targetPlayer.scoringCompleted = checkPlayerScoringCompleted(
      targetPlayer,
      room.roundCategories.length
    );
    broadcastRoom(room);
    return;
  }

  if (msg.type === 'scoring:confirm_all') {
    if (!isAdmin) {
      rejectUnauthorized(ctx, room.code, msg.type, 'Only the host can confirm scores.');
      return;
    }
    if (room.phase !== 'SCORING') return;
    if (typeof parsed.playerId !== 'string') return;
    const targetPlayer = room.players.get(parsed.playerId);
    if (!targetPlayer) return;

    for (let i = 0; i < room.roundCategories.length; i++) {
      const existing = targetPlayer.scores[i];
      if (!existing) continue;
      if (!existing.confirmed) {
        existing.confirmed = true;
        existing.scoredBy = 'admin';
      }
    }
    targetPlayer.roundTotal = sumRoundScore(targetPlayer.scores);
    targetPlayer.scoringCompleted = true;
    targetPlayer.autoScoresConfirmed = true;
    broadcastRoom(room);
    return;
  }

  if (msg.type === 'scoring:finish_round') {
    if (!isAdmin) {
      rejectUnauthorized(ctx, room.code, msg.type, 'Only the host can finish scoring this round.');
      return;
    }
    if (room.phase !== 'SCORING') return;

    finishRoundAndTransition(room);
    return;
  }

  if (msg.type === 'game:reset') {
    if (!isAdmin) {
      rejectUnauthorized(ctx, room.code, msg.type, 'Only the host can reset the game.');
      return;
    }
    if (room.roundTimer) {
      clearTimeout(room.roundTimer);
      room.roundTimer = null;
    }
    room.phase = 'LOBBY';
    room.currentRound = 0;
    room.rolledLetter = null;
    room.usedLetters = [];
    room.usedCategoriesByPack.clear();
    room.roundEndsAt = null;
    room.roundCategories = [];
    room.roundHistory = [];
    room.scoringState = { playerOrder: [], currentCategoryIndex: 0 };

    for (const player of room.players.values()) {
      player.answers = {};
      player.scores = {};
      player.roundTotal = 0;
      player.totalScore = 0;
      player.roundScores = [];
      player.readyForScoring = false;
      player.scoringCompleted = false;
      player.autoScoresConfirmed = false;
    }

    broadcastRoom(room);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/info', (_req, res) => {
    res.json({
      port: PORT,
      appUrl: process.env.APP_URL || null,
      activeRooms: rooms.size,
      version: APP_VERSION,
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  const server = http.createServer(app);
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: WS_MAX_PAYLOAD_BYTES,
  });

  server.on('upgrade', (req, socket, head) => {
    const rawUrl = req.url ?? '/';
    const hostHeader = typeof req.headers.host === 'string' ? req.headers.host : undefined;
    const forwardedHostRaw = req.headers['x-forwarded-host'];
    const forwardedHostHeader = Array.isArray(forwardedHostRaw)
      ? forwardedHostRaw[0]
      : forwardedHostRaw;
    const forwardedProtoRaw = req.headers['x-forwarded-proto'];
    const forwardedProtoHeader = Array.isArray(forwardedProtoRaw)
      ? forwardedProtoRaw[0]
      : forwardedProtoRaw;
    const originRaw = req.headers.origin;
    const origin = Array.isArray(originRaw) ? originRaw[0] : originRaw;

    let pathname = '/';
    try {
      pathname = new URL(rawUrl, `http://${hostHeader || 'localhost'}`).pathname;
    } catch {
      pathname = rawUrl.split('?')[0] || '/';
    }

    if (pathname !== '/ws') {
      logWarn('ws_upgrade_rejected', {
        reason: 'bad_path',
        path: sanitizeLogField(pathname),
        origin: sanitizeLogField(origin),
        host: sanitizeLogField(hostHeader),
        forwardedHost: sanitizeLogField(forwardedHostHeader),
      });
      rejectUpgrade(socket, 404, 'Not Found');
      return;
    }

    const originCheck = evaluateOrigin({
      origin,
      hostHeader,
      forwardedHostHeader,
      forwardedProtoHeader,
      appUrl: process.env.APP_URL,
      allowedOrigins: process.env.ALLOWED_ORIGINS,
      isProd,
    });

    if (!originCheck.allowed) {
      logWarn('ws_upgrade_rejected', {
        reason: originCheck.reason,
        path: sanitizeLogField(pathname),
        origin: sanitizeLogField(origin),
        host: sanitizeLogField(hostHeader),
        forwardedHost: sanitizeLogField(forwardedHostHeader),
      });
      rejectUpgrade(socket, 403, 'Origin not allowed');
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (ws) => {
    const ctx: ClientContext = {
      ws,
      roomCode: null,
      playerId: null,
      sessionToken: null,
      msgTimestamps: [],
      rateLimitViolations: 0,
      lastRateWarnAt: 0,
    };
    socketContexts.set(ws, ctx);

    ws.on('message', (data) => {
      handleMessage(ctx, String(data));
    });

    ws.on('close', () => {
      detachClientFromRoom(ctx);
    });

    ws.on('error', () => {
      detachClientFromRoom(ctx);
    });
  });

  // Periodic cleanup: 4h idle empty rooms + 30m idle single-player lobbies
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      const idleMs = now - room.lastActivityAt;
      const expiredEmpty = room.sockets.size === 0 && idleMs > ROOM_IDLE_TTL_MS;
      const expiredSoloLobby =
        room.phase === 'LOBBY' &&
        room.players.size <= 1 &&
        idleMs > SOLO_LOBBY_IDLE_TTL_MS;

      if (expiredEmpty || expiredSoloLobby) {
        const playerCount = room.players.size;
        for (const ws of room.sockets.values()) {
          sendJson(ws, {
            type: 'room:error',
            code: 'ROOM_NOT_FOUND',
            message: 'This lobby expired after being idle.',
          });
          ws.close(1000, 'Room expired');
        }
        clearRoomTimers(room);
        rooms.delete(code);
        logInfo('room_expired', {
          roomCode: code,
          reason: expiredEmpty ? 'empty_idle' : 'solo_lobby_idle',
          players: playerCount,
          activeRooms: rooms.size,
        });
      }
    }
  }, CLEANUP_INTERVAL_MS).unref();
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(
        `Port ${PORT} is already in use. Start with another port, e.g. PORT=3001 npm run dev`
      );
      process.exit(1);
    }
    throw err;
  });

  server.listen(PORT, HOST, () => {
    console.log(`Letterdash server listening on http://localhost:${PORT}`);
  });
}

void startServer();
