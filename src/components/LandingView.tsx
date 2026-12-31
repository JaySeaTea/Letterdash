import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Dices, QrCode, Users } from 'lucide-react';
import { loadSavedPlayerName } from '../hooks/useGameSocket';

interface LandingViewProps {
  initialRoomCode: string;
  error: string | null;
  onClearError: () => void;
  onCreateRoom: (name: string) => void;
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
  const [name, setName] = useState<string>(() => loadSavedPlayerName());
  const [roomCode, setRoomCode] = useState<string>(initialRoomCode.toUpperCase());
  const [localError, setLocalError] = useState<string | null>(null);
  const joinCardRef = useRef<HTMLDivElement | null>(null);
  const didInitialScrollRef = useRef(false);

  const activeError = localError || error;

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
      const cleanCode = roomCode.trim().toUpperCase();
      if (cleanCode.length !== 4) {
        setLocalError('Enter the 4-character room code.');
        return;
      }
      setLocalError(null);
      onClearError();
      onJoinRoom(cleanCode, trimmedName);
    } else {
      setLocalError(null);
      onClearError();
      onCreateRoom(trimmedName);
    }
  };

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-14 lg:py-20">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Left: Editorial Overview & Rules */}
        <div className="lg:col-span-7 space-y-8">
          <div className="space-y-5">
            <div className="inline-flex items-center gap-3.5">
              <img
                src="/favicon.svg"
                alt="Letterdash logo"
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl shadow-sm ring-1 ring-black/5 dark:ring-white/10 shrink-0"
              />
              <div>
                <p className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#18181B] dark:text-[#F4F4F6] leading-none">
                  Letterdash
                </p>
                <p className="text-xs sm:text-sm font-medium text-[#57534E] dark:text-[#A1A6B3] mt-1">
                  Live Word Party Game
                </p>
              </div>
            </div>

            <h1
              className="font-display text-5xl sm:text-6xl font-extrabold tracking-tight text-[#18181B] dark:text-[#F4F4F6] leading-[1.03]"
              style={{ textWrap: 'balance' }}
            >
              The classic word race, rebuilt for phones.
            </h1>
            <p className="text-base sm:text-lg text-[#57534E] dark:text-[#A1A6B3] max-w-xl leading-relaxed">
              Scan a QR code to gather everyone in one live room. Roll the letter die, race a synced countdown clock across any category, and score unique answers with automatic duplicate checks and alliteration bonuses.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-[#E4E0D8] dark:border-[#2E3340]">
            <div className="space-y-1.5">
              <QrCode className="w-5 h-5 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F6]">
                Instant QR Join
              </h2>
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3] leading-relaxed">
                No accounts or downloads. First player in runs the room and plays too.
              </p>
            </div>
            <div className="space-y-1.5">
              <Dices className="w-5 h-5 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F6]">
                Alliteration Bonus
              </h2>
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3] leading-relaxed">
                Earn +1 point for every word matching the rolled letter, ignoring filler words.
              </p>
            </div>
            <div className="space-y-1.5">
              <Users className="w-5 h-5 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F6]">
                Host-Led Scoring
              </h2>
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3] leading-relaxed">
                Duplicates auto-flag while the host reviews each prompt with live updates for everyone.
              </p>
            </div>
          </div>

          {/* Sample Tabletop Card Preview */}
          <div className="hidden sm:flex items-center gap-5 p-5 rounded-2xl bg-[#EFECE6]/70 dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] max-w-xl">
            <div className="w-16 h-16 rounded-xl bg-[#1D4ED8] dark:bg-[#2563EB] text-white font-display text-4xl font-extrabold flex items-center justify-center shrink-0">
              B
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-xs font-medium text-[#57534E] dark:text-[#A1A6B3]">
                Example Scoring · Letter B
              </p>
              <p className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6]">
                “Big Brown Bear” <span className="text-[#57534E] dark:text-[#A1A6B3] font-normal">→ 3 words starting with B</span>
              </p>
              <p className="text-xs font-mono-tabular text-[#047857] dark:text-[#34D399] font-semibold">
                1 base + 2 alliteration = 3 pts · “and”, “the” ignored
              </p>
            </div>
          </div>
        </div>

        {/* Right: Host / Join Card */}
        <div ref={joinCardRef} className="lg:col-span-5 scroll-mt-20">
          <div className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-6 sm:p-7 space-y-6">
            {/* Segmented Mode Control */}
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
                Host New Game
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
              {mode === 'join' && (
                <div>
                  <label
                    htmlFor="join-room-code"
                    className="block text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] mb-1.5"
                  >
                    Room Code
                  </label>
                  <input
                    id="join-room-code"
                    type="text"
                    value={roomCode}
                    onChange={(e) => {
                      const next = e.target.value
                        .toUpperCase()
                        .replace(/[^A-Z0-9]/g, '')
                        .slice(0, 4);
                      setRoomCode(next);
                      setLocalError(null);
                    }}
                    placeholder="e.g., K7MP"
                    maxLength={4}
                    autoCapitalize="characters"
                    autoComplete="off"
                    className="w-full min-h-[52px] px-4 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-[#F7F5F0] dark:bg-[#232730] focus:bg-white dark:focus:bg-[#1A1D24] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none font-mono-tabular text-xl font-bold tracking-[0.22em] text-[#18181B] dark:text-[#F4F4F6] placeholder:text-[#78716C] dark:placeholder:text-[#6B7280] uppercase"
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
                <span>{mode === 'host' ? 'Create Game Room' : 'Join Game'}</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>

            <p className="text-xs text-[#57534E] dark:text-[#A1A6B3] text-center leading-relaxed">
              {mode === 'host'
                ? 'You will get a scannable QR code immediately and join as Player 1 & Admin.'
                : 'Scanned a QR code? Your room code is filled in automatically.'}
            </p>
          </div>
        </div>
      </div>
      <p className="mt-10 text-center text-[11px] font-mono-tabular text-[#78716C] dark:text-[#6B7280]">
        Letterdash v1.1.0
      </p>
    </main>
  );
}
