import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Dices, QrCode, Users } from 'lucide-react';
import { loadSavedPlayerName } from '../hooks/useGameSocket';
import { ROOM_CODE_LENGTH, normalizeRoomCode } from '../hub/roomCode';
import { GAME_CATALOG, HUB_ICON_PATH, type GameType } from '../hub/types';

interface LandingViewProps {
  initialRoomCode: string;
  error: string | null;
  onClearError: () => void;
  onCreateRoom: (name: string, gameType: GameType) => void;
  onJoinRoom: (code: string, name: string) => void;
}

export function LandingView({
  initialRoomCode,
  error,
  onClearError,
  onCreateRoom,
  onJoinRoom,
}: LandingViewProps) {
  const [mode, setMode] = useState<'host' | 'join'>(
    initialRoomCode ? 'join' : 'host'
  );
  const [selectedGame, setSelectedGame] = useState<GameType>('letterdash');
  const [name, setName] = useState<string>(() => loadSavedPlayerName());
  const [roomCode, setRoomCode] = useState<string>(normalizeRoomCode(initialRoomCode));
  const [localError, setLocalError] = useState<string | null>(null);
  const joinCardRef = useRef<HTMLDivElement | null>(null);
  const didInitialScrollRef = useRef(false);

  const activeError = localError || error;
  const activeGameMeta =
    GAME_CATALOG.find((g) => g.id === selectedGame) ?? GAME_CATALOG[0];

  // On deep-link arrival (?room=CODE / #room=CODE), scroll once directly to
  // the "Join with Code" card so mobile players land on code entry immediately.
  useEffect(() => {
    if (!initialRoomCode || didInitialScrollRef.current) return;
    didInitialScrollRef.current = true;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timerId = window.setTimeout(() => {
      joinCardRef.current?.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    }, 60);
    return () => window.clearTimeout(timerId);
  }, [initialRoomCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setLocalError('Enter your player name to jump in.');
      return;
    }

    if (mode === 'join') {
      const cleanCode = normalizeRoomCode(roomCode);
      if (cleanCode.length !== ROOM_CODE_LENGTH) {
        setLocalError(`Enter the ${ROOM_CODE_LENGTH}-character room code.`);
        return;
      }
      setLocalError(null);
      onClearError();
      onJoinRoom(cleanCode, trimmedName);
    } else {
      setLocalError(null);
      onClearError();
      onCreateRoom(trimmedName, selectedGame);
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 lg:py-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Left: Hub Overview & Game Catalog */}
        <div className="lg:col-span-7 space-y-8">
          <div className="space-y-4">
            <div className="inline-flex items-center gap-3.5">
              <img
                src={HUB_ICON_PATH}
                alt="TN Junction Games logo"
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl shadow-sm ring-1 ring-black/5 dark:ring-white/10 shrink-0"
              />
              <div>
                <p className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#18181B] dark:text-[#F4F4F6] leading-none">
                  TN Junction Games
                </p>
                <p className="text-xs sm:text-sm font-medium text-[#57534E] dark:text-[#A1A6B3] mt-1 font-mono-tabular">
                  games.tnjunction.net
                </p>
              </div>
            </div>

            <h1
              className="font-display text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-[#18181B] dark:text-[#F4F4F6] leading-[1.04]"
              style={{ textWrap: 'balance' }}
            >
              One live room for every game night favorite.
            </h1>
            <p className="text-base sm:text-lg text-[#57534E] dark:text-[#A1A6B3] max-w-xl leading-relaxed">
              Scan one QR code to gather everyone around the table. Start with Letterdash, 10,000, Shut the Box, Left Center Right, Yahtzee, or War — and switch games anytime without losing your seats.
            </p>
          </div>

          {/* Interactive Game Catalog */}
          <div className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[#57534E] dark:text-[#A1A6B3]">
              6 Games Ready to Play
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {GAME_CATALOG.map((game) => {
                const isSelected = selectedGame === game.id;
                return (
                  <button
                    key={game.id}
                    type="button"
                    onClick={() => {
                      setSelectedGame(game.id);
                      setMode('host');
                      setLocalError(null);
                    }}
                    className={`p-4 rounded-2xl border text-left transition-all flex items-start gap-3.5 ${
                      isSelected
                        ? 'bg-white dark:bg-[#1A1D24] border-[#1D4ED8] dark:border-[#3B82F6] shadow-sm ring-1 ring-[#1D4ED8]/20'
                        : 'bg-[#EFECE6]/55 dark:bg-[#1A1D24]/70 border-[#E4E0D8] dark:border-[#2E3340] hover:bg-white dark:hover:bg-[#1A1D24] hover:border-[#C8C2B8] dark:hover:border-[#3E4656]'
                    }`}
                  >
                    <img
                      src={game.icon}
                      alt={`${game.name} icon`}
                      className="w-12 h-12 rounded-xl shrink-0 shadow-sm ring-1 ring-black/5 dark:ring-white/10"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <h2 className="font-display text-base font-bold text-[#18181B] dark:text-[#F4F4F6] truncate">
                          {game.name}
                        </h2>
                        <span className="text-[11px] font-mono-tabular font-semibold text-[#57534E] dark:text-[#A1A6B3] shrink-0">
                          {game.minPlayers}–{game.maxPlayers}p
                        </span>
                      </div>
                      <p className="text-xs text-[#57534E] dark:text-[#A1A6B3] mt-1 leading-relaxed">
                        {game.tagline}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-5 border-t border-[#E4E0D8] dark:border-[#2E3340]">
            <div className="space-y-1.5">
              <QrCode className="w-5 h-5 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F6]">
                6-Character Room Codes
              </h3>
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3] leading-relaxed">
                Unambiguous codes and instant QR links — zero accounts or downloads.
              </p>
            </div>
            <div className="space-y-1.5">
              <Dices className="w-5 h-5 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F6]">
                Fair Server Rolls
              </h3>
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3] leading-relaxed">
                All dice, timers, scoring, and shuffled decks run live on the server.
              </p>
            </div>
            <div className="space-y-1.5">
              <Users className="w-5 h-5 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
              <h3 className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F6]">
                Stay Together
              </h3>
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3] leading-relaxed">
                Switch between all 6 games inside the same room without re-inviting anyone.
              </p>
            </div>
          </div>
        </div>

        {/* Right: Host / Join Card */}
        <div ref={joinCardRef} className="lg:col-span-5 scroll-mt-20 lg:sticky lg:top-20">
          <div className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-6 sm:p-7 space-y-6">
            <div
              className="grid grid-cols-2 gap-1 p-1 bg-[#F7F5F0] dark:bg-[#232730] border border-[#E4E0D8] dark:border-[#2E3340] rounded-xl"
              role="tablist"
              aria-label="Start or join a game"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'host'}
                onClick={() => {
                  setMode('host');
                  setLocalError(null);
                  onClearError();
                }}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                  mode === 'host'
                    ? 'bg-white dark:bg-[#1A1D24] text-[#18181B] dark:text-[#F4F4F6] shadow-sm'
                    : 'text-[#57534E] dark:text-[#A1A6B3] hover:text-[#18181B] dark:hover:text-[#F4F4F6]'
                }`}
              >
                Host New Room
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'join'}
                onClick={() => {
                  setMode('join');
                  setLocalError(null);
                  onClearError();
                }}
                className={`min-h-[44px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                  mode === 'join'
                    ? 'bg-white dark:bg-[#1A1D24] text-[#18181B] dark:text-[#F4F4F6] shadow-sm'
                    : 'text-[#57534E] dark:text-[#A1A6B3] hover:text-[#18181B] dark:hover:text-[#F4F4F6]'
                }`}
              >
                Join with Code
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'host' && (
                <div>
                  <label
                    htmlFor="host-game-select"
                    className="block text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] mb-1.5"
                  >
                    Starting Game
                  </label>
                  <select
                    id="host-game-select"
                    value={selectedGame}
                    onChange={(e) => setSelectedGame(e.target.value as GameType)}
                    className="w-full min-h-[50px] px-4 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-[#F7F5F0] dark:bg-[#232730] focus:bg-white dark:focus:bg-[#1A1D24] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6]"
                  >
                    {GAME_CATALOG.map((game) => (
                      <option key={game.id} value={game.id}>
                        {game.name} ({game.minPlayers}–{game.maxPlayers} players)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {mode === 'join' && (
                <div>
                  <label
                    htmlFor="join-room-code"
                    className="block text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] mb-1.5"
                  >
                    6-Character Room Code
                  </label>
                  <input
                    id="join-room-code"
                    type="text"
                    value={roomCode}
                    onChange={(e) => {
                      const next = e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, '')
                        .slice(0, ROOM_CODE_LENGTH);
                      setRoomCode(next);
                      setLocalError(null);
                    }}
                    placeholder="e.g., K7MP2W"
                    maxLength={ROOM_CODE_LENGTH}
                    autoCapitalize="characters"
                    autoComplete="off"
                    className="w-full min-h-[52px] px-4 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-[#F7F5F0] dark:bg-[#232730] focus:bg-white dark:focus:bg-[#1A1D24] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none font-mono-tabular text-xl font-bold tracking-[0.16em] text-[#18181B] dark:text-[#F4F4F6] placeholder:text-[#78716C] dark:placeholder:text-[#6B7280] uppercase"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="player-name"
                  className="block text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] mb-1.5"
                >
                  Your Name
                </label>
                <input
                  id="player-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setLocalError(null);
                  }}
                  placeholder="Enter display name"
                  maxLength={24}
                  autoComplete="nickname"
                  className="w-full min-h-[52px] px-4 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-[#F7F5F0] dark:bg-[#232730] focus:bg-white dark:focus:bg-[#1A1D24] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none text-base text-[#18181B] dark:text-[#F4F4F6] placeholder:text-[#78716C] dark:placeholder:text-[#6B7280]"
                />
              </div>

              {activeError && (
                <p
                  role="alert"
                  className="text-sm font-medium text-[#B91C1C] dark:text-[#F87171] bg-[#B91C1C]/[0.06] dark:bg-[#DC2626]/15 border border-[#B91C1C]/20 dark:border-[#F87171]/30 rounded-xl px-3.5 py-2.5"
                >
                  {activeError}
                </p>
              )}

              <button
                type="submit"
                className="w-full min-h-[52px] px-5 py-3 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] active:scale-[0.99] text-white text-base font-bold inline-flex items-center justify-center gap-2 transition-all shadow-sm"
              >
                <span>
                  {mode === 'host'
                    ? `Create ${activeGameMeta.shortName} Room`
                    : 'Join Game Room'}
                </span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>

            <p className="text-xs text-[#57534E] dark:text-[#A1A6B3] text-center leading-relaxed">
              {mode === 'host'
                ? 'You will get a scannable QR code and 6-character code immediately.'
                : 'Scanned a QR code? Your room code is filled in automatically.'}
            </p>
          </div>
        </div>
      </div>

      <p className="mt-10 text-center text-[11px] font-mono-tabular text-[#78716C] dark:text-[#6B7280]">
        TN Junction Games v1.2.0
      </p>
    </main>
  );
}
