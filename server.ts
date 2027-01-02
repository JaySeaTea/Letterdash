import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import type { Duplex } from 'stream';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import {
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
import { lcrEngine } from './src/games/lcr/engine';
import { letterdashEngine } from './src/games/letterdash/engine';
import { shutTheBoxEngine } from './src/games/shutTheBox/engine';
import { tenThousandEngine } from './src/games/tenThousand/engine';
import { warEngine } from './src/games/war/engine';
import { yahtzeeEngine } from './src/games/yahtzee/engine';
import type { GameEngine, LogValue } from './src/hub/engine';
import { ROOM_CODE_LENGTH, normalizeRoomCode } from './src/hub/roomCode';
import {
  RoomManager,
  type RoomClientContext,
  type RoomSocket,
} from './src/hub/roomManager';
import {
  GAME_CATALOG,
  isValidGameType,
  type GameType,
} from './src/hub/types';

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
      : '1.2.0';
  } catch {
    return '1.2.0';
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
  'The games server is at capacity. Please try again later.';

const LEGACY_LETTERDASH_MESSAGE_TYPES = new Set<string>([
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

const KNOWN_MESSAGE_TYPES = new Set<string>([
  'ping',
  'room:create',
  'room:join',
  'hub:select_game',
  'game:action',
  ...LEGACY_LETTERDASH_MESSAGE_TYPES,
]);

interface WsClientContext extends RoomClientContext {
  ws: WebSocket;
  msgTimestamps: number[];
  rateLimitViolations: number;
  lastRateWarnAt: number;
}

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

function sendRawJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function wrapWebSocket(ws: WebSocket): RoomSocket {
  return {
    send(data: string) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(data);
      }
    },
    close(code?: number, reason?: string) {
      if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
        ws.close(code, reason);
      }
    },
    get isOpen(): boolean {
      return ws.readyState === WebSocket.OPEN;
    },
  };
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

const engines: Record<GameType, GameEngine<unknown>> = {
  letterdash: letterdashEngine as GameEngine<unknown>,
  ten_thousand: tenThousandEngine as GameEngine<unknown>,
  shut_the_box: shutTheBoxEngine as GameEngine<unknown>,
  lcr: lcrEngine as GameEngine<unknown>,
  yahtzee: yahtzeeEngine as GameEngine<unknown>,
  war: warEngine as GameEngine<unknown>,
};

const roomManager = new RoomManager({
  engines,
  maxRooms: MAX_ROOMS,
  maxPlayersPerRoom: MAX_PLAYERS_PER_ROOM,
  adminGraceMs: ADMIN_GRACE_MS,
  roomIdleTtlMs: ROOM_IDLE_TTL_MS,
  soloLobbyIdleTtlMs: SOLO_LOBBY_IDLE_TTL_MS,
  capacityErrorMessage: CAPACITY_ERROR_MESSAGE,
  logInfo,
  logWarn,
});

function handleMessage(ctx: WsClientContext, raw: string): void {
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
      sendRawJson(ctx.ws, {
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
    sendRawJson(ctx.ws, { type: 'room:error', message: 'Invalid message payload.' });
    return;
  }

  if (
    !isPlainObject(parsed) ||
    typeof parsed.type !== 'string' ||
    !KNOWN_MESSAGE_TYPES.has(parsed.type)
  ) {
    sendRawJson(ctx.ws, { type: 'room:error', message: 'Unsupported message format.' });
    return;
  }

  const msgType = parsed.type;

  if (msgType === 'ping') {
    sendRawJson(ctx.ws, { type: 'pong', serverNow: Date.now() });
    return;
  }

  if (msgType === 'room:create') {
    if (typeof parsed.name !== 'string' || !isValidPlayerId(parsed.playerId)) {
      sendRawJson(ctx.ws, { type: 'room:error', message: 'Invalid player details.' });
      return;
    }
    const name = sanitizeText(parsed.name, MAX_PLAYER_NAME_LEN);
    const playerId = parsed.playerId.trim();
    if (!name) {
      sendRawJson(ctx.ws, { type: 'room:error', message: 'Please enter your name.' });
      return;
    }
    let gameType: GameType = 'letterdash';
    if (parsed.gameType !== undefined) {
      if (!isValidGameType(parsed.gameType)) {
        sendRawJson(ctx.ws, { type: 'room:error', message: 'Unsupported game selection.' });
        return;
      }
      gameType = parsed.gameType;
    }

    roomManager.createRoom(ctx, playerId, name, gameType);
    return;
  }

  if (msgType === 'room:join') {
    if (
      !isValidRoomCode(parsed.code) ||
      typeof parsed.name !== 'string' ||
      !isValidPlayerId(parsed.playerId)
    ) {
      sendRawJson(ctx.ws, {
        type: 'room:error',
        message: `Enter a valid ${ROOM_CODE_LENGTH}-character room code and name.`,
      });
      return;
    }

    const code = normalizeRoomCode(parsed.code);
    const name = sanitizeText(parsed.name, MAX_PLAYER_NAME_LEN);
    const playerId = parsed.playerId.trim();
    const suppliedToken =
      typeof parsed.sessionToken === 'string' ? parsed.sessionToken : undefined;

    if (!name) {
      sendRawJson(ctx.ws, { type: 'room:error', message: 'Please enter your name.' });
      return;
    }

    roomManager.joinRoom(ctx, code, playerId, name, suppliedToken);
    return;
  }

  if (msgType === 'hub:select_game') {
    if (!isValidGameType(parsed.gameType)) {
      sendRawJson(ctx.ws, { type: 'room:error', message: 'Unsupported game selection.' });
      return;
    }
    roomManager.selectGame(ctx, parsed.gameType);
    return;
  }

  if (msgType === 'game:action') {
    if (
      !isValidGameType(parsed.gameType) ||
      typeof parsed.action !== 'string' ||
      parsed.action.length === 0 ||
      parsed.action.length > 64
    ) {
      sendRawJson(ctx.ws, { type: 'room:error', message: 'Invalid game action.' });
      return;
    }
    const payload = isPlainObject(parsed.payload) ? parsed.payload : {};
    roomManager.dispatchGameAction(ctx, parsed.gameType, parsed.action, payload);
    return;
  }

  if (LEGACY_LETTERDASH_MESSAGE_TYPES.has(msgType)) {
    roomManager.dispatchLegacyLetterdashMessage(ctx, msgType, parsed);
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/info', (_req, res) => {
    res.json({
      port: PORT,
      appUrl: process.env.APP_URL || null,
      activeRooms: roomManager.activeRoomCount,
      version: APP_VERSION,
      games: GAME_CATALOG.map((g) => g.id),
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
    const ctx: WsClientContext = {
      ws,
      socket: wrapWebSocket(ws),
      roomCode: null,
      playerId: null,
      sessionToken: null,
      msgTimestamps: [],
      rateLimitViolations: 0,
      lastRateWarnAt: 0,
    };
    roomManager.registerSocketContext(ctx);

    ws.on('message', (data) => {
      handleMessage(ctx, String(data));
    });

    ws.on('close', () => {
      roomManager.detachClient(ctx);
    });

    ws.on('error', () => {
      roomManager.detachClient(ctx);
    });
  });

  setInterval(() => {
    roomManager.cleanupExpiredRooms();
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
    console.log(`Games hub server v${APP_VERSION} listening on http://localhost:${PORT}`);
  });
}

void startServer();
