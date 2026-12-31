import { useCallback, useEffect, useRef, useState } from 'react';
import type { ClientMessage, RoomSnapshot, ServerMessage } from '../game/types';

const PLAYER_ID_KEY = 'letterdash.playerId.v1';
const PLAYER_NAME_KEY = 'letterdash.playerName.v1';
const LAST_ROOM_KEY = 'letterdash.lastRoom.v1';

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
      window.localStorage.setItem(LAST_ROOM_KEY, code.toUpperCase());
    } else {
      window.localStorage.removeItem(LAST_ROOM_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export type ConnectionStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export function useGameSocket() {
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [youId, setYouId] = useState<string>(() => getOrCreatePlayerId());
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingIntervalRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const pendingQueueRef = useRef<ClientMessage[]>([]);
  const activeSessionRef = useRef<{ code: string; name: string } | null>(null);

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
      if (msg.type === 'room:create') {
        activeSessionRef.current = null;
        savePlayerName(msg.name);
      } else if (msg.type === 'room:join') {
        activeSessionRef.current = { code: msg.code.toUpperCase(), name: msg.name };
        savePlayerName(msg.name);
      }
      if (!sendRaw(msg)) {
        // Queue safe non-duplicate mutations during brief reconnects
        if (msg.type !== 'ping') {
          pendingQueueRef.current.push(msg);
        }
      }
    },
    [sendRaw]
  );

  const connect = useCallback(() => {
    if (!mountedRef.current) return;
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      if (!mountedRef.current) return;
      setStatus('connected');

      // Rejoin active room automatically on reconnect
      const savedSession = activeSessionRef.current;
      const pid = getOrCreatePlayerId();
      if (savedSession) {
        ws.send(
          JSON.stringify({
            type: 'room:join',
            code: savedSession.code,
            name: savedSession.name,
            playerId: pid,
          } satisfies ClientMessage)
        );
      }

      // Flush queued messages
      const queued = pendingQueueRef.current.splice(0);
      for (const item of queued) {
        ws.send(JSON.stringify(item));
      }

      // Keepalive & clock sync ping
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
        if (msg.type === 'room:state') {
          setServerOffsetMs(msg.room.serverNow - Date.now());
          setRoom(msg.room);
          setYouId(msg.youId);
          setError(null);
          saveLastRoomCode(msg.room.code);
          const me = msg.room.players.find((p) => p.id === msg.youId);
          if (me) {
            activeSessionRef.current = { code: msg.room.code, name: me.name };
          }
          // Sync URL ?room=CODE without reloading so refresh/sharing works cleanly
          const url = new URL(window.location.href);
          if (url.searchParams.get('room') !== msg.room.code) {
            url.searchParams.set('room', msg.room.code);
            window.history.replaceState({}, '', url.toString());
          }
        } else if (msg.type === 'room:error') {
          setError(msg.message);
          if (msg.code === 'ROOM_NOT_FOUND') {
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
    activeSessionRef.current = null;
    saveLastRoomCode('');
    setRoom(null);
    setError(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    if (url.hash) {
      const hashStr = url.hash.replace(/^#/, '');
      const isRoomHash =
        /(?:^|&)room=/i.test(hashStr) || /^[A-Za-z0-9]{4}$/.test(hashStr);
      if (isRoomHash) {
        url.hash = '';
      }
    }
    window.history.replaceState({}, '', url.toString());
    // Reconnect socket cleanly so server drops membership for this room
    if (wsRef.current) {
      wsRef.current.close();
    }
  }, []);

  return {
    room,
    youId,
    status,
    error,
    serverOffsetMs,
    send,
    clearError,
    leaveRoom,
  };
}
