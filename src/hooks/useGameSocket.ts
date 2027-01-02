import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, RoomSnapshot, ServerMessage } from '../game/types';
import { ROOM_CODE_LENGTH, normalizeRoomCode } from '../hub/roomCode';
import type { GameType, HubRoomSnapshot } from '../hub/types';

const PLAYER_ID_KEY = 'letterdash.playerId.v1';
const PLAYER_NAME_KEY = 'letterdash.playerName.v1';
const LAST_ROOM_KEY = 'letterdash.lastRoom.v1';
const SESSION_TOKEN_PREFIX = 'letterdash.sessionToken.v1.';

function getSessionTokenKey(code: string): string {
  return `${SESSION_TOKEN_PREFIX}${normalizeRoomCode(code)}`;
}

export function loadRoomSessionToken(code: string): string | undefined {
  if (typeof window === 'undefined' || !code) return undefined;
  try {
    const value = window.localStorage.getItem(getSessionTokenKey(code));
    return value && value.length > 0 ? value : undefined;
  } catch {
    return undefined;
  }
}

export function saveRoomSessionToken(code: string, token: string | null): void {
  if (typeof window === 'undefined' || !code) return;
  try {
    if (token) {
      window.localStorage.setItem(getSessionTokenKey(code), token);
    } else {
      window.localStorage.removeItem(getSessionTokenKey(code));
    }
  } catch {
    // Ignore storage errors
  }
}

export function getOrCreatePlayerId(): string {
  if (typeof window === 'undefined') return 'ssr-player';
  try {
    const existing = window.localStorage.getItem(PLAYER_ID_KEY);
    if (existing && existing.length >= 6) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(PLAYER_ID_KEY, generated);
    return generated;
  } catch {
    return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function loadSavedPlayerName(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(PLAYER_NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function savePlayerName(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PLAYER_NAME_KEY, name.trim());
  } catch {
    // Ignore storage errors
  }
}

export function loadLastRoomCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(LAST_ROOM_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveLastRoomCode(code: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (code) {
      window.localStorage.setItem(LAST_ROOM_KEY, normalizeRoomCode(code));
    } else {
      window.localStorage.removeItem(LAST_ROOM_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export function useGameSocket() {
  const [hub, setHub] = useState<HubRoomSnapshot | null>(null);
  const [legacyRoom, setLegacyRoom] = useState<RoomSnapshot | null>(null);
  const [youId, setYouId] = useState<string>(() => getOrCreatePlayerId());
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingIntervalRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const pendingQueueRef = useRef<ClientMessage[]>([]);
  const activeSessionRef = useRef<{
    code: string;
    name: string;
    sessionToken?: string;
  } | null>(null);

  const clearError = useCallback(() => setError(null), []);

  const sendRaw = useCallback((msg: ClientMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
      return true;
    }
    return false;
  }, []);

  const send = useCallback(
    (msg: ClientMessage) => {
      let outbound: ClientMessage = msg;
      if (msg.type === 'room:create') {
        activeSessionRef.current = null;
        savePlayerName(msg.name);
      } else if (msg.type === 'room:join') {
        const upperCode = normalizeRoomCode(msg.code);
        const token = msg.sessionToken ?? loadRoomSessionToken(upperCode);
        outbound = token
          ? { ...msg, code: upperCode, sessionToken: token }
          : { ...msg, code: upperCode };
        activeSessionRef.current = { code: upperCode, name: msg.name, sessionToken: token };
        savePlayerName(msg.name);
      }
      if (!sendRaw(outbound)) {
        if (outbound.type !== 'ping') {
          pendingQueueRef.current.push(outbound);
        }
      }
    },
    [sendRaw]
  );

  const selectGame = useCallback(
    (gameType: GameType) => {
      send({ type: 'hub:select_game', gameType });
    },
    [send]
  );

  const sendGameAction = useCallback(
    (gameType: GameType, action: string, payload?: Record<string, unknown>) => {
      send({
        type: 'game:action',
        gameType,
        action,
        ...(payload ? { payload } : {}),
      });
    },
    [send]
  );

  const connect = useCallback(() => {
    if (!mountedRef.current) return;
    if (
      wsRef.current &&
      (wsRef.current.readyState === WebSocket.OPEN ||
        wsRef.current.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      if (!mountedRef.current) return;
      setStatus('connected');

      const savedSession = activeSessionRef.current;
      const pid = getOrCreatePlayerId();
      if (savedSession) {
        const token = savedSession.sessionToken ?? loadRoomSessionToken(savedSession.code);
        ws.send(
          JSON.stringify({
            type: 'room:join',
            code: savedSession.code,
            name: savedSession.name,
            playerId: pid,
            ...(token ? { sessionToken: token } : {}),
          } satisfies ClientMessage)
        );
      }

      const queued = pendingQueueRef.current.splice(0);
      for (const item of queued) {
        ws.send(JSON.stringify(item));
      }

      if (pingIntervalRef.current) window.clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = window.setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' } satisfies ClientMessage));
        }
      }, 15000);
    };

    ws.onmessage = (event) => {
      if (!mountedRef.current) return;
      try {
        const msg = JSON.parse(String(event.data)) as ServerMessage;
        if (msg.type === 'session:token') {
          saveRoomSessionToken(msg.code, msg.sessionToken);
          const current = activeSessionRef.current;
          activeSessionRef.current = {
            code: msg.code,
            name: current?.code === msg.code ? current.name : loadSavedPlayerName(),
            sessionToken: msg.sessionToken,
          };
        } else if (msg.type === 'hub:state') {
          setServerOffsetMs(msg.hub.serverNow - Date.now());
          setHub(msg.hub);
          setLegacyRoom(null);
          setYouId(msg.youId);
          setError(null);
          saveLastRoomCode(msg.hub.code);
          const me = msg.hub.players.find((p) => p.id === msg.youId);
          if (me) {
            activeSessionRef.current = {
              code: msg.hub.code,
              name: me.name,
              sessionToken:
                activeSessionRef.current?.code === msg.hub.code
                  ? activeSessionRef.current.sessionToken ?? loadRoomSessionToken(msg.hub.code)
                  : loadRoomSessionToken(msg.hub.code),
            };
          }
          const url = new URL(window.location.href);
          if (url.searchParams.get('room') !== msg.hub.code) {
            url.searchParams.set('room', msg.hub.code);
            window.history.replaceState({}, '', url.toString());
          }
        } else if (msg.type === 'room:state') {
          // Backward compatibility with legacy Letterdash-only state frames
          setServerOffsetMs(msg.room.serverNow - Date.now());
          setLegacyRoom(msg.room);
          setHub({
            code: msg.room.code,
            gameType: 'letterdash',
            adminId: msg.room.adminId,
            players: msg.room.players.map((p) => ({
              id: p.id,
              name: p.name,
              connected: p.connected,
              isAdmin: p.isAdmin,
            })),
            serverNow: msg.room.serverNow,
            letterdash: msg.room,
          });
          setYouId(msg.youId);
          setError(null);
          saveLastRoomCode(msg.room.code);
          const url = new URL(window.location.href);
          if (url.searchParams.get('room') !== msg.room.code) {
            url.searchParams.set('room', msg.room.code);
            window.history.replaceState({}, '', url.toString());
          }
        } else if (msg.type === 'room:error') {
          setError(msg.message);
          if (msg.code === 'ROOM_NOT_FOUND' || msg.code === 'SESSION_INVALID') {
            const failedCode = activeSessionRef.current?.code ?? loadLastRoomCode();
            if (failedCode) {
              saveRoomSessionToken(failedCode, null);
            }
            activeSessionRef.current = null;
            saveLastRoomCode('');
          }
        } else if (msg.type === 'pong') {
          setServerOffsetMs(msg.serverNow - Date.now());
        }
      } catch {
        // Ignore malformed payloads
      }
    };

    ws.onclose = () => {
      if (!mountedRef.current) return;
      wsRef.current = null;
      if (pingIntervalRef.current) {
        window.clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = null;
      }
      setStatus('reconnecting');
      reconnectTimerRef.current = window.setTimeout(() => {
        connect();
      }, 1200);
    };

    ws.onerror = () => {
      if (!mountedRef.current) return;
      setStatus((prev) => (prev === 'connected' ? 'reconnecting' : 'offline'));
    };
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    connect();
    return () => {
      mountedRef.current = false;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingIntervalRef.current) window.clearInterval(pingIntervalRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect]);

  const leaveRoom = useCallback(() => {
    const leavingCode = activeSessionRef.current?.code ?? loadLastRoomCode();
    if (leavingCode) {
      saveRoomSessionToken(leavingCode, null);
    }
    activeSessionRef.current = null;
    saveLastRoomCode('');
    setHub(null);
    setLegacyRoom(null);
    setError(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    if (url.hash) {
      const hashStr = url.hash.replace(/^#/, '');
      const hashCodeRe = new RegExp(`^[A-Za-z0-9]{${ROOM_CODE_LENGTH}}$`);
      const isRoomHash = /(?:^|&)room=/i.test(hashStr) || hashCodeRe.test(hashStr);
      if (isRoomHash) {
        url.hash = '';
      }
    }
    window.history.replaceState({}, '', url.toString());
    if (wsRef.current) {
      wsRef.current.close();
    }
  }, []);

  const room = hub?.letterdash ?? legacyRoom;

  return {
    hub,
    room,
    youId,
    status,
    error,
    serverOffsetMs,
    send,
    selectGame,
    sendGameAction,
    clearError,
    leaveRoom,
  };
}
