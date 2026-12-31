import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { BUILTIN_PACKS, pickCategoriesFromPack } from './src/game/categories';
import {
  buildInitialRoundScores,
  computeCategoryTotal,
  generateRoomCode,
  getNextScoringAction,
  rollNextLetter,
  sumRoundScore,
} from './src/game/rules';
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
const ADMIN_GRACE_MS = 15_000;
const ROOM_IDLE_TTL_MS = 4 * 60 * 60 * 1000;

interface InternalRoom {
  code: string;
  phase: GamePhase;
  adminId: string;
  settings: RoomSettings;
  currentRound: number;
  rolledLetter: string | null;
  rollId: number;
  usedLetters: string[];
  roundEndsAt: number | null;
  roundCategories: string[];
  players: Map<string, PlayerState>;
  playerJoinOrder: string[];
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
}

const rooms = new Map<string, InternalRoom>();
const defaultPack = BUILTIN_PACKS[0];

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

function sanitizeName(raw: string): string {
  const trimmed = String(raw ?? '').trim().replace(/\s+/g, ' ');
  return trimmed.slice(0, 24);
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
      currentPlayerIndex: room.scoringState.currentPlayerIndex,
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

  // Start spotlight with the first connected player (or first player overall).
  const playerOrder = ordered.map((p) => p.id);
  room.scoringState = {
    playerOrder,
    currentPlayerIndex: 0,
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
}

function handleMessage(ctx: ClientContext, raw: string): void {
  let msg: ClientMessage;
  try {
    msg = JSON.parse(raw) as ClientMessage;
  } catch {
    sendJson(ctx.ws, { type: 'room:error', message: 'Invalid message payload.' });
    return;
  }

  if (msg.type === 'ping') {
    sendJson(ctx.ws, { type: 'pong', serverNow: Date.now() });
    return;
  }

  if (msg.type === 'room:create') {
    const name = sanitizeName(msg.name);
    const playerId = String(msg.playerId ?? '').trim();
    if (!name) {
      sendJson(ctx.ws, { type: 'room:error', message: 'Please enter your name.' });
      return;
    }
    if (!playerId) {
      sendJson(ctx.ws, { type: 'room:error', message: 'Missing player identifier.' });
      return;
    }

    detachClientFromRoom(ctx);

    const code = createUniqueRoomCode();
    const room: InternalRoom = {
      code,
      phase: 'LOBBY',
      adminId: playerId,
      settings: createDefaultSettings(),
      currentRound: 0,
      rolledLetter: null,
      rollId: 0,
      usedLetters: [],
      roundEndsAt: null,
      roundCategories: [],
      players: new Map(),
      playerJoinOrder: [playerId],
      scoringState: { playerOrder: [], currentPlayerIndex: 0 },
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

    broadcastRoom(room);
    return;
  }

  if (msg.type === 'room:join') {
    const code = String(msg.code ?? '').trim().toUpperCase();
    const name = sanitizeName(msg.name);
    const playerId = String(msg.playerId ?? '').trim();

    if (!code || code.length !== 4) {
      sendJson(ctx.ws, { type: 'room:error', message: 'Enter a 4-character room code.' });
      return;
    }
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

    if (ctx.roomCode && ctx.roomCode !== code) {
      detachClientFromRoom(ctx);
    }

    const existing = room.players.get(playerId);
    if (existing) {
      existing.name = name;
      existing.connected = true;
      if (room.adminId === playerId && room.adminTransferTimer) {
        clearTimeout(room.adminTransferTimer);
        room.adminTransferTimer = null;
      }
    } else {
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

    // Close previous socket for same player if open (prevents duplicate listeners)
    const oldWs = room.sockets.get(playerId);
    if (oldWs && oldWs !== ctx.ws && oldWs.readyState === WebSocket.OPEN) {
      oldWs.close();
    }

    room.sockets.set(playerId, ctx.ws);
    ctx.roomCode = code;
    ctx.playerId = playerId;

    broadcastRoom(room);
    return;
  }

  // All remaining messages require being inside a room
  if (!ctx.roomCode || !ctx.playerId) {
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

  const sender = room.players.get(ctx.playerId);
  if (!sender) return;
  const isAdmin = room.adminId === ctx.playerId;

  if (msg.type === 'room:update_settings') {
    if (!isAdmin) return;
    if (room.phase !== 'LOBBY' && room.phase !== 'LEADERBOARD') return;

    const incoming = msg.settings;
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
      next.categoryCount = clampInt(incoming.categoryCount, 1, 24, next.categoryCount);
    }
    if (typeof incoming.includeAllLetters === 'boolean') {
      next.includeAllLetters = incoming.includeAllLetters;
    }
    if (typeof incoming.avoidRepeatLetters === 'boolean') {
      next.avoidRepeatLetters = incoming.avoidRepeatLetters;
    }
    if (typeof incoming.activePackId === 'string') {
      next.activePackId = incoming.activePackId;
    }
    if (typeof incoming.activePackName === 'string' && incoming.activePackName.trim()) {
      next.activePackName = incoming.activePackName.trim().slice(0, 48);
    }
    if (Array.isArray(incoming.categories)) {
      const cleaned = incoming.categories
        .map((c) => String(c).trim().slice(0, 90))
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
    if (!isAdmin) return;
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
    if (!isAdmin) return;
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
    room.roundCategories = pickCategoriesFromPack(room.settings.categories, roundCount);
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
    const idx = Math.floor(Number(msg.categoryIndex));
    if (idx < 0 || idx >= room.roundCategories.length) return;
    sender.answers[idx] = String(msg.value ?? '').slice(0, 120);
    // Keep server quiet on every keystroke; clients update locally and only need periodic/end sync
    room.lastActivityAt = Date.now();
    return;
  }

  if (msg.type === 'answer:batch') {
    if (room.phase !== 'PLAYING') return;
    for (const [key, value] of Object.entries(msg.answers ?? {})) {
      const idx = Math.floor(Number(key));
      if (idx >= 0 && idx < room.roundCategories.length) {
        sender.answers[idx] = String(value ?? '').slice(0, 120);
      }
    }
    room.lastActivityAt = Date.now();
    return;
  }

  if (msg.type === 'player:ready') {
    if (room.phase !== 'PLAYING') return;
    sender.readyForScoring = Boolean(msg.ready);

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
    if (!isAdmin) return;
    if (room.phase !== 'PLAYING') return;
    lockRoundAndEnterScoring(room);
    return;
  }

  if (msg.type === 'scoring:advance_player') {
    if (!isAdmin) return;
    if (room.phase !== 'SCORING') return;
    const maxIdx = Math.max(0, room.scoringState.playerOrder.length - 1);
    room.scoringState.currentPlayerIndex = clampInt(msg.playerIndex, 0, maxIdx, 0);
    broadcastRoom(room);
    return;
  }

  if (msg.type === 'scoring:set_player_score' || msg.type === 'scoring:admin_override') {
    if (room.phase !== 'SCORING') return;
    const targetPlayer = room.players.get(msg.playerId);
    if (!targetPlayer) return;

    const activePlayerId =
      room.scoringState.playerOrder[room.scoringState.currentPlayerIndex];

    const isSelfOnSpotlight =
      msg.type === 'scoring:set_player_score' &&
      ctx.playerId === targetPlayer.id &&
      targetPlayer.id === activePlayerId;

    if (!isAdmin && !isSelfOnSpotlight) return;

    const catIdx = Math.floor(Number(msg.categoryIndex));
    const existing = targetPlayer.scores[catIdx];
    if (!existing) return;

    const isUnique = Boolean(msg.isUnique);
    const bonusPoints = Math.max(
      0,
      Math.floor(Number.isFinite(Number(msg.bonusPoints)) ? Number(msg.bonusPoints) : 0)
    );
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
      scoredBy: msg.type === 'scoring:admin_override' ? 'admin' : 'player',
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
    if (room.phase !== 'SCORING') return;
    const targetPlayer = room.players.get(msg.playerId);
    if (!targetPlayer) return;

    const activePlayerId =
      room.scoringState.playerOrder[room.scoringState.currentPlayerIndex];
    const isSelfOnSpotlight =
      ctx.playerId === targetPlayer.id && targetPlayer.id === activePlayerId;
    if (!isAdmin && !isSelfOnSpotlight) return;

    for (let i = 0; i < room.roundCategories.length; i++) {
      const existing = targetPlayer.scores[i];
      if (!existing) continue;
      if (!existing.confirmed) {
        existing.confirmed = true;
        existing.scoredBy = isSelfOnSpotlight ? 'player' : 'admin';
      }
    }
    targetPlayer.roundTotal = sumRoundScore(targetPlayer.scores);
    targetPlayer.scoringCompleted = true;
    targetPlayer.autoScoresConfirmed = true;

    if (targetPlayer.id === activePlayerId) {
      const completedIds = new Set<string>();
      for (const pid of room.scoringState.playerOrder) {
        const p = room.players.get(pid);
        if (p?.scoringCompleted || p?.autoScoresConfirmed) {
          completedIds.add(pid);
        }
      }

      const nextAction = getNextScoringAction(
        room.scoringState.playerOrder,
        room.scoringState.currentPlayerIndex,
        completedIds
      );

      if (nextAction.action === 'advance') {
        room.scoringState.currentPlayerIndex = nextAction.playerIndex;
        broadcastRoom(room);
        return;
      }

      finishRoundAndTransition(room);
      return;
    }

    broadcastRoom(room);
    return;
  }

  if (msg.type === 'scoring:finish_round') {
    if (!isAdmin) return;
    if (room.phase !== 'SCORING') return;

    finishRoundAndTransition(room);
    return;
  }

  if (msg.type === 'game:reset') {
    if (!isAdmin) return;
    if (room.roundTimer) {
      clearTimeout(room.roundTimer);
      room.roundTimer = null;
    }
    room.phase = 'LOBBY';
    room.currentRound = 0;
    room.rolledLetter = null;
    room.usedLetters = [];
    room.roundEndsAt = null;
    room.roundCategories = [];
    room.roundHistory = [];
    room.scoringState = { playerOrder: [], currentPlayerIndex: 0 };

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
    });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const ctx: ClientContext = {
      ws,
      roomCode: null,
      playerId: null,
    };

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

  // Periodic cleanup of stale empty rooms
  setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      if (room.sockets.size === 0 && now - room.lastActivityAt > ROOM_IDLE_TTL_MS) {
        clearRoomTimers(room);
        rooms.delete(code);
      }
    }
  }, 15 * 60 * 1000).unref();

  const isProd = process.env.NODE_ENV === 'production';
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
