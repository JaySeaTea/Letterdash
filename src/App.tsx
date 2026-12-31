/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { LogOut, Moon, Sun, Volume2, VolumeX, WifiOff } from 'lucide-react';
import { CustomPacksModal } from './components/CustomPacksModal';
import { LandingView } from './components/LandingView';
import { LeaderboardView } from './components/LeaderboardView';
import { LobbyView } from './components/LobbyView';
import { PlayView } from './components/PlayView';
import { ScoringView } from './components/ScoringView';
import { loadCustomPacks, saveCustomPacks } from './game/categories';
import type { CategoryPack, RoomSnapshot } from './game/types';
import {
  getOrCreatePlayerId,
  loadLastRoomCode,
  loadRoomSessionToken,
  loadSavedPlayerName,
  useGameSocket,
} from './hooks/useGameSocket';
import { useTwoTapConfirm } from './hooks/useTwoTapConfirm';
import { soundEngine } from './utils/audio';
import { triggerHaptic } from './utils/haptics';

const THEME_STORAGE_KEY = 'letterdash.theme.v1';

function readInitialDarkMode(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
  } catch {
    return false;
  }
}

function readUrlRoomCode(): string {
  if (typeof window === 'undefined') return '';
  try {
    const params = new URLSearchParams(window.location.search);
    let code = (params.get('room') ?? '').trim().toUpperCase();
    if (!code && window.location.hash) {
      const hashStr = window.location.hash.replace(/^#/, '');
      const hashParams = new URLSearchParams(
        hashStr.includes('=') ? hashStr : `room=${hashStr}`
      );
      code = (hashParams.get('room') ?? '').trim().toUpperCase();
    }
    return /^[A-Z0-9]{4}$/.test(code) ? code : '';
  } catch {
    return '';
  }
}

export default function App() {
  const {
    room,
    youId,
    status,
    error,
    serverOffsetMs,
    send,
    clearError,
    leaveRoom,
  } = useGameSocket();

  const [initialRoomCode] = useState<string>(() => readUrlRoomCode());
  const [customPacks, setCustomPacks] = useState<CategoryPack[]>(() =>
    loadCustomPacks()
  );
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [isDark, setIsDark] = useState<boolean>(() => readInitialDarkMode());
  const autoRejoinedRef = useRef(false);

  // Keep <html> .dark class, meta theme-color, and localStorage synchronized
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage failures
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#111318' : '#F7F5F0');
    }
  }, [isDark]);

  // Seamless auto-rejoin on accidental refresh when room URL matches last room
  useEffect(() => {
    if (autoRejoinedRef.current || room || status !== 'connected') return;
    const savedName = loadSavedPlayerName();
    const lastRoom = loadLastRoomCode();
    if (initialRoomCode && savedName && lastRoom === initialRoomCode) {
      autoRejoinedRef.current = true;
      const sessionToken = loadRoomSessionToken(initialRoomCode);
      send({
        type: 'room:join',
        code: initialRoomCode,
        name: savedName,
        playerId: getOrCreatePlayerId(),
        ...(sessionToken ? { sessionToken } : {}),
      });
    }
  }, [initialRoomCode, room, send, status]);

  // Expose active phase on body for clean automated state checks
  useEffect(() => {
    document.body.dataset.phase = room ? room.phase : 'LANDING';
  }, [room]);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const handleToggleTheme = () => {
    setIsDark((prev) => !prev);
  };

  const handleCreateRoom = useCallback(
    (name: string) => {
      soundEngine.unlock();
      send({
        type: 'room:create',
        name,
        playerId: getOrCreatePlayerId(),
      });
    },
    [send]
  );

  const handleJoinRoom = useCallback(
    (code: string, name: string) => {
      soundEngine.unlock();
      send({
        type: 'room:join',
        code,
        name,
        playerId: getOrCreatePlayerId(),
      });
    },
    [send]
  );

  const handleUpdateSettings = useCallback(
    (patch: Partial<RoomSnapshot['settings']>) => {
      send({ type: 'room:update_settings', settings: patch });
    },
    [send]
  );

  const handleRollLetter = useCallback(() => {
    triggerHaptic('light');
    send({ type: 'room:roll_letter' });
  }, [send]);

  const handleStartRound = useCallback(() => {
    soundEngine.unlock();
    send({ type: 'room:start_round' });
  }, [send]);

  const handleEndRoundEarly = useCallback(() => {
    send({ type: 'room:end_round_early' });
  }, [send]);

  const handleUpdateAnswer = useCallback(
    (categoryIndex: number, value: string) => {
      send({ type: 'answer:update', categoryIndex, value });
    },
    [send]
  );

  const handleFlushAnswers = useCallback(
    (answers: Record<number, string>) => {
      send({ type: 'answer:batch', answers });
    },
    [send]
  );

  const handleToggleReady = useCallback(
    (ready: boolean) => {
      send({ type: 'player:ready', ready });
    },
    [send]
  );

  const handleAdvancePlayer = useCallback(
    (playerIndex: number) => {
      send({ type: 'scoring:advance_player', playerIndex });
    },
    [send]
  );

  const handleSetPlayerScore = useCallback(
    (
      playerId: string,
      categoryIndex: number,
      isUnique: boolean,
      bonusPoints: number,
      isOverride: boolean
    ) => {
      send({
        type: isOverride ? 'scoring:admin_override' : 'scoring:set_player_score',
        playerId,
        categoryIndex,
        isUnique,
        bonusPoints,
      });
    },
    [send]
  );

  const handleConfirmAll = useCallback(
    (playerId: string) => {
      send({ type: 'scoring:confirm_all', playerId });
    },
    [send]
  );

  const handleFinishRound = useCallback(() => {
    send({ type: 'scoring:finish_round' });
  }, [send]);

  const handlePlayAgain = useCallback(() => {
    send({ type: 'game:reset' });
  }, [send]);

  const handleSaveCustomPacks = useCallback((packs: CategoryPack[]) => {
    setCustomPacks(packs);
    saveCustomPacks(packs);
  }, []);

  const handleSelectCustomPack = useCallback(
    (pack: CategoryPack) => {
      handleUpdateSettings({
        activePackId: pack.id,
        activePackName: pack.name,
        categories: pack.categories,
        categoryCount: Math.min(
          room?.settings.categoryCount ?? 10,
          pack.categories.length
        ),
      });
    },
    [handleUpdateSettings, room?.settings.categoryCount]
  );

  const isMidGame = room?.phase === 'PLAYING' || room?.phase === 'SCORING';
  const leaveConfirm = useTwoTapConfirm(leaveRoom, 3500);

  return (
    <div className="min-h-screen bg-[#F7F5F0] dark:bg-[#111318] text-[#18181B] dark:text-[#F4F4F6] flex flex-col">
      {/* Compact single-row Top Bar with iOS/Android safe-area-inset-top support */}
      <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-[#F7F5F0]/95 dark:bg-[#111318]/95 backdrop-blur-md border-b border-[#E4E0D8] dark:border-[#2E3340]">
        <div className="max-w-6xl mx-auto h-12 sm:h-14 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <a
            href="/"
            onClick={(e) => {
              if (!room) e.preventDefault();
            }}
            className="inline-flex items-center gap-2 font-display text-lg sm:text-xl font-extrabold tracking-tight text-[#18181B] dark:text-[#F4F4F6] whitespace-nowrap shrink-0"
          >
            <img
              src="/favicon.svg"
              alt=""
              aria-hidden="true"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg ring-1 ring-black/5 dark:ring-white/10 shrink-0"
            />
            <span>Letterdash</span>
          </a>

          {room && (
            <div className="hidden sm:flex items-center gap-2 text-xs font-medium text-[#57534E] dark:text-[#A1A6B3] whitespace-nowrap">
              <span>Room</span>
              <span className="font-mono-tabular font-bold text-[#18181B] dark:text-[#F4F4F6]">
                {room.code}
              </span>
              {room.currentRound > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Round {room.currentRound}/{room.settings.totalRounds}
                  </span>
                </>
              )}
            </div>
          )}

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-pressed={isDark}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Light mode' : 'Dark mode'}
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#57534E] dark:text-[#A1A6B3] hover:bg-[#EFECE6] dark:hover:bg-[#232730] hover:text-[#18181B] dark:hover:text-[#F4F4F6] transition-colors"
            >
              {isDark ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
              title={muted ? 'Unmute' : 'Mute'}
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#57534E] dark:text-[#A1A6B3] hover:bg-[#EFECE6] dark:hover:bg-[#232730] hover:text-[#18181B] dark:hover:text-[#F4F4F6] transition-colors"
            >
              {muted ? (
                <VolumeX className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Volume2 className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            {room && (
              <button
                type="button"
                onClick={() => {
                  if (isMidGame) {
                    triggerHaptic('light');
                    leaveConfirm.trigger();
                  } else {
                    leaveConfirm.reset();
                    leaveRoom();
                  }
                }}
                className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  isMidGame && leaveConfirm.armed
                    ? 'bg-[#B91C1C] dark:bg-[#DC2626] text-white'
                    : 'text-[#57534E] dark:text-[#A1A6B3] hover:bg-[#EFECE6] dark:hover:bg-[#232730] hover:text-[#18181B] dark:hover:text-[#F4F4F6]'
                }`}
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{isMidGame && leaveConfirm.armed ? 'Tap to leave' : 'Leave'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Real WebSocket disconnection banner (only rendered when actually disconnected) */}
      {(status === 'reconnecting' || status === 'offline') && (
        <div
          role="status"
          className="bg-[#B45309]/10 dark:bg-[#F59E0B]/15 border-b border-[#B45309]/25 dark:border-[#F59E0B]/30 px-4 py-2 text-center text-xs font-semibold text-[#B45309] dark:text-[#FBBF24] inline-flex items-center justify-center gap-2"
        >
          <img
            src="/favicon.svg"
            alt=""
            aria-hidden="true"
            className="w-4 h-4 rounded shrink-0 opacity-90"
          />
          <WifiOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Connection interrupted. Reconnecting to room…</span>
        </div>
      )}

      {/* Active Phase Content */}
      <div className="flex-1">
        {!room ? (
          <LandingView
            initialRoomCode={initialRoomCode}
            error={error}
            onClearError={clearError}
            onCreateRoom={handleCreateRoom}
            onJoinRoom={handleJoinRoom}
          />
        ) : room.phase === 'LOBBY' ? (
          <LobbyView
            room={room}
            youId={youId}
            customPacks={customPacks}
            onUpdateSettings={handleUpdateSettings}
            onRollLetter={handleRollLetter}
            onStartRound={handleStartRound}
            onOpenCustomPacks={() => setCustomModalOpen(true)}
          />
        ) : room.phase === 'PLAYING' ? (
          <PlayView
            room={room}
            youId={youId}
            serverOffsetMs={serverOffsetMs}
            onUpdateAnswer={handleUpdateAnswer}
            onFlushAnswers={handleFlushAnswers}
            onToggleReady={handleToggleReady}
            onEndRoundEarly={handleEndRoundEarly}
          />
        ) : room.phase === 'SCORING' ? (
          <ScoringView
            room={room}
            youId={youId}
            onAdvancePlayer={handleAdvancePlayer}
            onSetPlayerScore={handleSetPlayerScore}
            onConfirmAll={handleConfirmAll}
            onFinishRound={handleFinishRound}
          />
        ) : (
          <LeaderboardView
            room={room}
            youId={youId}
            customPacks={customPacks}
            onUpdateSettings={handleUpdateSettings}
            onRollLetter={handleRollLetter}
            onStartRound={handleStartRound}
            onOpenCustomPacks={() => setCustomModalOpen(true)}
            onPlayAgain={handlePlayAgain}
            onLeaveRoom={leaveRoom}
          />
        )}
      </div>

      {/* Custom Saved Category Lists Modal */}
      <CustomPacksModal
        isOpen={customModalOpen}
        customPacks={customPacks}
        onClose={() => setCustomModalOpen(false)}
        onSavePacks={handleSaveCustomPacks}
        onSelectPack={handleSelectCustomPack}
      />
    </div>
  );
}
