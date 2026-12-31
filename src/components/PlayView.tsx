import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutList,
  Square,
} from 'lucide-react';
import {
  analyzeAlliteration,
  checkStartsWithLetter,
  formatTimer,
  getCountdownBeepSlot,
  getMsUntilNextCountdownBoundary,
  getTimerAudioCue,
} from '../game/rules';
import type { RoomSnapshot } from '../game/types';
import { useTwoTapConfirm } from '../hooks/useTwoTapConfirm';
import { soundEngine } from '../utils/audio';
import { triggerHaptic } from '../utils/haptics';

interface PlayViewProps {
  room: RoomSnapshot;
  youId: string;
  serverOffsetMs: number;
  onUpdateAnswer: (categoryIndex: number, value: string) => void;
  onFlushAnswers: (answers: Record<number, string>) => void;
  onToggleReady: (ready: boolean) => void;
  onEndRoundEarly: () => void;
}

export function PlayView({
  room,
  youId,
  serverOffsetMs,
  onUpdateAnswer,
  onFlushAnswers,
  onToggleReady,
  onEndRoundEarly,
}: PlayViewProps) {
  const me = room.players.find((p) => p.id === youId);
  const isAdmin = room.adminId === youId;
  const letter = room.rolledLetter ?? 'A';
  const categories = room.roundCategories;

  const [activeIndex, setActiveIndex] = useState(0);
  const [viewMode, setViewMode] = useState<'focus' | 'list'>('focus');
  const [showOneMinuteNotice, setShowOneMinuteNotice] = useState(false);
  const [localAnswers, setLocalAnswers] = useState<Record<number, string>>(
    () => ({ ...(me?.answers ?? {}) })
  );
  const [remainingSec, setRemainingSec] = useState<number>(() => {
    if (!room.roundEndsAt) return room.settings.timeLimitSec;
    return Math.max(0, (room.roundEndsAt - (Date.now() + serverOffsetMs)) / 1000);
  });

  const lastWholeSecRef = useRef<number | null>(null);
  const lastBeepSlotRef = useRef<string | null>(null);
  const roundEndBuzzerRef = useRef(false);
  const oneMinutePlayedRef = useRef(false);
  const serverOffsetRef = useRef<number>(serverOffsetMs);
  const finalFlushedRef = useRef(false);
  const debounceTimersRef = useRef<Record<number, number>>({});
  const answersRef = useRef<Record<number, string>>(localAnswers);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    serverOffsetRef.current = serverOffsetMs;
  }, [serverOffsetMs]);

  useEffect(() => {
    answersRef.current = localAnswers;
  }, [localAnswers]);

  // Automatically dismiss the "One minute remaining!" banner after 5 seconds.
  // Kept in its own effect so clock-sync pings cannot cancel the timeout.
  useEffect(() => {
    if (!showOneMinuteNotice) return;
    const timeoutId = window.setTimeout(() => {
      setShowOneMinuteNotice(false);
    }, 5000);
    return () => window.clearTimeout(timeoutId);
  }, [showOneMinuteNotice]);

  // Reset local answers, scroll viewport to top, & reset timer cues when a new round starts
  useEffect(() => {
    setLocalAnswers({ ...(me?.answers ?? {}) });
    setActiveIndex(0);
    finalFlushedRef.current = false;
    oneMinutePlayedRef.current = false;
    roundEndBuzzerRef.current = false;
    lastWholeSecRef.current = null;
    lastBeepSlotRef.current = null;
    setShowOneMinuteNotice(false);
    try {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
    } catch {
      window.scrollTo(0, 0);
    }
    const rafId = window.requestAnimationFrame(() => {
      try {
        window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior });
      } catch {
        window.scrollTo(0, 0);
      }
    });
    soundEngine.playRoundStart();
    triggerHaptic('roundStart');
    return () => window.cancelAnimationFrame(rafId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.currentRound]);

  // Authoritative server-synced countdown timer locked to exact roundEndsAt boundaries:
  // - One-minute chime + speech for rounds > 90s
  // - Same warm tick pitch at 1/sec for 10..4s, then 2/sec (every 500ms) for 3..1s
  // - Single round-end buzzer at 0s (deduplicated with ScoringView mount)
  useEffect(() => {
    let active = true;
    let timerId: number | null = null;

    const updateClock = () => {
      if (!active) return;
      if (!room.roundEndsAt) {
        setRemainingSec(0);
        return;
      }
      const left = Math.max(
        0,
        (room.roundEndsAt - (Date.now() + serverOffsetRef.current)) / 1000
      );
      setRemainingSec(left);

      const whole = Math.ceil(left);
      const cue = getTimerAudioCue(
        lastWholeSecRef.current,
        whole,
        room.settings.timeLimitSec
      );
      lastWholeSecRef.current = whole;

      if (cue === 'one-minute' && !oneMinutePlayedRef.current) {
        oneMinutePlayedRef.current = true;
        soundEngine.playOneMinuteWarning();
        setShowOneMinuteNotice(true);
      }

      const beepSlot = getCountdownBeepSlot(left);
      if (beepSlot && beepSlot !== lastBeepSlotRef.current) {
        lastBeepSlotRef.current = beepSlot;
        soundEngine.playTick();
      } else if (!beepSlot && left > 10) {
        lastBeepSlotRef.current = null;
      }

      if (left <= 0.4 && !finalFlushedRef.current) {
        finalFlushedRef.current = true;
        onFlushAnswers(answersRef.current);
      }

      if (left <= 0) {
        if (!roundEndBuzzerRef.current) {
          roundEndBuzzerRef.current = true;
          soundEngine.playRoundLock(room.currentRound);
          triggerHaptic('roundEnd');
        }
        return;
      }

      const nextDelayMs = getMsUntilNextCountdownBoundary(left);
      timerId = window.setTimeout(updateClock, nextDelayMs);
    };

    updateClock();
    return () => {
      active = false;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [room.roundEndsAt, room.currentRound, room.settings.timeLimitSec, onFlushAnswers]);

  // Flush answers cleanly on unmount (e.g., when transitioning to SCORING)
  useEffect(() => {
    return () => {
      Object.values(debounceTimersRef.current).forEach((t) =>
        window.clearTimeout(t)
      );
      onFlushAnswers(answersRef.current);
    };
  }, [onFlushAnswers]);

  const handleChange = (idx: number, value: string) => {
    setLocalAnswers((prev) => ({ ...prev, [idx]: value }));

    if (debounceTimersRef.current[idx]) {
      window.clearTimeout(debounceTimersRef.current[idx]);
    }
    debounceTimersRef.current[idx] = window.setTimeout(() => {
      onUpdateAnswer(idx, value);
    }, 140);
  };

  const handleBlur = (idx: number) => {
    if (debounceTimersRef.current[idx]) {
      window.clearTimeout(debounceTimersRef.current[idx]);
      delete debounceTimersRef.current[idx];
    }
    onUpdateAnswer(idx, answersRef.current[idx] ?? '');
  };

  const jumpTo = (idx: number) => {
    const clamped = Math.max(0, Math.min(categories.length - 1, idx));
    setActiveIndex(clamped);
    if (viewMode === 'focus') {
      window.setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      window.setTimeout(() => {
        const el = document.getElementById(`list-input-${clamped}`);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.focus({ preventScroll: true });
        }
      }, 20);
    }
  };

  const answeredCount = useMemo(() => {
    let count = 0;
    for (let i = 0; i < categories.length; i++) {
      if ((localAnswers[i] ?? '').trim().length > 0) count++;
    }
    return count;
  }, [localAnswers, categories.length]);

  const readyCount = room.players.filter((p) => p.connected && p.readyForScoring).length;
  const connectedCount = room.players.filter((p) => p.connected).length;
  const isUrgent = remainingSec <= 10;
  const progressPct = Math.min(
    100,
    Math.max(0, (remainingSec / Math.max(1, room.settings.timeLimitSec)) * 100)
  );

  const renderHint = (idx: number) => {
    const val = (localAnswers[idx] ?? '').trim();
    if (!val) return null;
    const startsOk = checkStartsWithLetter(val, letter);
    if (!startsOk) {
      return (
        <p className="text-xs font-medium text-[#B91C1C] dark:text-[#F87171]">
          Must start with “{letter}” (leading a/an/the ignored)
        </p>
      );
    }
    const { matchingWordCount, matchingWords, detectedBonus } =
      analyzeAlliteration(val, letter);
    if (matchingWordCount >= 2) {
      return (
        <p className="text-xs font-medium text-[#B45309] dark:text-[#FBBF24]">
          {matchingWordCount} “{letter}” words ({matchingWords.join(', ')}) · +{detectedBonus} alliteration bonus if unique
        </p>
      );
    }
    return (
      <p className="text-xs font-medium text-[#047857] dark:text-[#34D399]">
        Valid “{letter}” answer · 1 pt if unique
      </p>
    );
  };

  const handleToggleReady = () => {
    triggerHaptic('light');
    onFlushAnswers(answersRef.current);
    onToggleReady(!me?.readyForScoring);
  };

  const handleEndEarlyConfirmed = () => {
    triggerHaptic('light');
    onFlushAnswers(answersRef.current);
    onEndRoundEarly();
  };

  const endEarlyConfirm = useTwoTapConfirm(handleEndEarlyConfirmed, 3500);

  return (
    <div className="min-h-[calc(100vh-3rem-env(safe-area-inset-top))] sm:min-h-[calc(100vh-3.5rem-env(safe-area-inset-top))] flex flex-col">
      {/* Compact Sticky Round HUD pinned directly beneath safe-area-padded top bar */}
      <div className="sticky top-[calc(3rem+env(safe-area-inset-top))] sm:top-[calc(3.5rem+env(safe-area-inset-top))] z-20 bg-[#F7F5F0]/95 dark:bg-[#111318]/95 backdrop-blur-md border-b border-[#E4E0D8] dark:border-[#2E3340]">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div
              data-testid="play-letter"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#1D4ED8] dark:bg-[#2563EB] text-white font-display text-2xl font-extrabold flex items-center justify-center shrink-0"
            >
              {letter}
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F6] whitespace-nowrap truncate tabular-nums">
                Round {room.currentRound} of {room.settings.totalRounds}
              </p>
              <p className="text-xs text-[#57534E] dark:text-[#A1A6B3] whitespace-nowrap tabular-nums">
                {answeredCount}/{categories.length} filled
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div
              data-testid="round-timer"
              className={`font-mono-tabular text-xl sm:text-2xl font-bold inline-flex items-center gap-1.5 ${
                isUrgent
                  ? 'text-[#B91C1C] dark:text-[#F87171]'
                  : 'text-[#18181B] dark:text-[#F4F4F6]'
              }`}
              aria-live="polite"
            >
              <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{formatTimer(remainingSec)}</span>
            </div>

            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'focus' ? 'list' : 'focus'))}
              aria-label={viewMode === 'focus' ? 'Switch to all categories list' : 'Switch to single category focus'}
              className="min-h-[44px] px-3 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#1A1D24] hover:bg-[#EFECE6] dark:hover:bg-[#232730] text-xs font-semibold text-[#18181B] dark:text-[#F4F4F6] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {viewMode === 'focus' ? (
                <>
                  <LayoutList className="w-4 h-4" aria-hidden="true" />
                  <span>List</span>
                </>
              ) : (
                <>
                  <Square className="w-4 h-4" aria-hidden="true" />
                  <span>Focus</span>
                </>
              )}
            </button>
          </div>
        </div>
        {/* Thin progress bar */}
        <div className="h-[3px] w-full bg-[#E4E0D8] dark:bg-[#2E3340]">
          <div
            className={`h-full transition-[width] duration-200 linear ${
              isUrgent
                ? 'bg-[#B91C1C] dark:bg-[#EF4444]'
                : 'bg-[#1D4ED8] dark:bg-[#3B82F6]'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Transient 1-minute remaining visual alert */}
      {showOneMinuteNotice && (
        <div
          role="status"
          className="bg-[#B45309]/10 dark:bg-[#F59E0B]/15 border-b border-[#B45309]/25 dark:border-[#F59E0B]/30 px-4 py-2 text-center text-sm font-bold text-[#B45309] dark:text-[#FBBF24]"
        >
          One minute remaining!
        </div>
      )}

      {/* Main Play Workspace */}
      <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-7 flex-1 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Category Jump Navigation */}
          <nav
            aria-label="Category navigation"
            className="lg:col-span-4 space-y-2.5"
          >
            <div className="flex items-center justify-between px-0.5">
              <p className="text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3]">
                Jump to any category
              </p>
              <span className="text-xs text-[#57534E] dark:text-[#A1A6B3] tabular-nums">
                {answeredCount} of {categories.length}
              </span>
            </div>

            {/* Mobile horizontal chip strip */}
            <div className="flex lg:hidden gap-2 overflow-x-auto pb-1.5 -mx-1 px-1">
              {categories.map((cat, idx) => {
                const filled = (localAnswers[idx] ?? '').trim().length > 0;
                const active = activeIndex === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => jumpTo(idx)}
                    aria-label={`Category ${idx + 1}: ${cat}${filled ? ' (answered)' : ''}`}
                    className={`min-h-[44px] min-w-[44px] px-2 rounded-xl border font-mono-tabular text-sm font-bold transition-colors shrink-0 ${
                      active
                        ? 'bg-[#1D4ED8] dark:bg-[#2563EB] border-[#1D4ED8] dark:border-[#3B82F6] text-white'
                        : filled
                          ? 'bg-[#047857]/10 dark:bg-[#10B981]/15 border-[#047857]/35 dark:border-[#34D399]/40 text-[#047857] dark:text-[#34D399]'
                          : 'bg-white dark:bg-[#1A1D24] border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6]'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            {/* Desktop full category rail */}
            <ul className="hidden lg:block bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl overflow-hidden divide-y divide-[#E4E0D8] dark:divide-[#2E3340]">
              {categories.map((cat, idx) => {
                const val = (localAnswers[idx] ?? '').trim();
                const filled = val.length > 0;
                const active = viewMode === 'focus' && activeIndex === idx;
                return (
                  <li key={idx}>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('focus');
                        jumpTo(idx);
                      }}
                      className={`w-full text-left px-3.5 py-2.5 flex items-center gap-3 transition-colors ${
                        active
                          ? 'bg-[#1D4ED8]/[0.08] dark:bg-[#3B82F6]/15'
                          : 'hover:bg-[#F7F5F0] dark:hover:bg-[#232730]'
                      }`}
                    >
                      <span
                        className={`w-7 h-7 rounded-lg font-mono-tabular text-xs font-bold flex items-center justify-center shrink-0 ${
                          active
                            ? 'bg-[#1D4ED8] dark:bg-[#2563EB] text-white'
                            : filled
                              ? 'bg-[#047857]/12 dark:bg-[#10B981]/15 text-[#047857] dark:text-[#34D399]'
                              : 'bg-[#F7F5F0] dark:bg-[#232730] text-[#57534E] dark:text-[#A1A6B3]'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[#18181B] dark:text-[#F4F4F6] truncate">
                          {cat}
                        </p>
                        <p className="text-xs text-[#57534E] dark:text-[#A1A6B3] truncate">
                          {filled ? val : 'Blank'}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* Answer Input Area */}
          <div className="lg:col-span-8 space-y-5">
            {viewMode === 'focus' ? (
              <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-5 sm:p-7 space-y-5 animate-fade-lift">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3] tabular-nums">
                      Category {activeIndex + 1} of {categories.length}
                    </p>
                    <h2
                      data-testid="active-category-title"
                      className="font-display text-2xl sm:text-3xl font-bold text-[#18181B] dark:text-[#F4F4F6] leading-tight"
                    >
                      {categories[activeIndex]}
                    </h2>
                  </div>
                  <span className="font-mono-tabular text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3] pt-1 shrink-0">
                    Starts with {letter}
                  </span>
                </div>

                <div className="space-y-2">
                  <label htmlFor={`focus-input-${activeIndex}`} className="sr-only">
                    Answer for {categories[activeIndex]}
                  </label>
                  <input
                    ref={inputRef}
                    id={`focus-input-${activeIndex}`}
                    type="text"
                    value={localAnswers[activeIndex] ?? ''}
                    onChange={(e) => handleChange(activeIndex, e.target.value)}
                    onBlur={() => handleBlur(activeIndex)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (activeIndex < categories.length - 1) {
                          jumpTo(activeIndex + 1);
                        }
                      }
                    }}
                    placeholder={`Type a “${letter}” answer…`}
                    autoComplete="off"
                    autoCapitalize="words"
                    enterKeyHint={activeIndex < categories.length - 1 ? 'next' : 'done'}
                    className="w-full min-h-[56px] px-4 scroll-mt-36 rounded-xl border-2 border-[#E4E0D8] dark:border-[#2E3340] bg-[#F7F5F0] dark:bg-[#232730] focus:bg-white dark:focus:bg-[#1A1D24] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none text-lg font-medium text-[#18181B] dark:text-[#F4F4F6] placeholder:text-[#78716C] dark:placeholder:text-[#6B7280]"
                  />
                  <div className="min-h-[20px]">{renderHint(activeIndex)}</div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E4E0D8] dark:border-[#2E3340]">
                  <button
                    type="button"
                    disabled={activeIndex === 0}
                    onClick={() => jumpTo(activeIndex - 1)}
                    className="min-h-[48px] px-4 py-2 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#232730] hover:bg-[#F7F5F0] dark:hover:bg-[#2B303B] disabled:opacity-40 disabled:cursor-not-allowed text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Previous</span>
                  </button>

                  <button
                    type="button"
                    disabled={activeIndex >= categories.length - 1}
                    onClick={() => jumpTo(activeIndex + 1)}
                    className="min-h-[48px] px-5 py-2 rounded-xl bg-[#18181B] dark:bg-[#F4F4F6] hover:bg-[#27272A] dark:hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed text-sm font-semibold text-white dark:text-[#111318] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    <span>Next Category</span>
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </section>
            ) : (
              <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl divide-y divide-[#E4E0D8] dark:divide-[#2E3340] overflow-hidden">
                {categories.map((cat, idx) => (
                  <div key={idx} className="p-4 space-y-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <label
                        htmlFor={`list-input-${idx}`}
                        className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6]"
                      >
                        <span className="font-mono-tabular text-xs text-[#57534E] dark:text-[#A1A6B3] mr-2">
                          {idx + 1}.
                        </span>
                        {cat}
                      </label>
                    </div>
                    <input
                      id={`list-input-${idx}`}
                      type="text"
                      value={localAnswers[idx] ?? ''}
                      onChange={(e) => handleChange(idx, e.target.value)}
                      onBlur={() => handleBlur(idx)}
                      placeholder={`Starts with ${letter}…`}
                      autoComplete="off"
                      autoCapitalize="words"
                      className="w-full min-h-[46px] px-3.5 scroll-mt-36 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-[#F7F5F0] dark:bg-[#232730] focus:bg-white dark:focus:bg-[#1A1D24] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none text-base text-[#18181B] dark:text-[#F4F4F6] placeholder:text-[#78716C] dark:placeholder:text-[#6B7280]"
                    />
                    {renderHint(idx)}
                  </div>
                ))}
              </section>
            )}

            {/* Done & Admin Early End Controls */}
            <div className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6]">
                  {me?.readyForScoring
                    ? 'Marked as done'
                    : 'Finished early?'}
                </p>
                <p className="text-xs text-[#57534E] dark:text-[#A1A6B3] tabular-nums">
                  {readyCount} of {connectedCount} players done · Auto-locks at 0:00
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleReady}
                  aria-pressed={Boolean(me?.readyForScoring)}
                  className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                    me?.readyForScoring
                      ? 'bg-[#047857] dark:bg-[#059669] border-[#047857] dark:border-[#059669] text-white'
                      : 'bg-[#F7F5F0] dark:bg-[#232730] border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6] hover:bg-[#EFECE6] dark:hover:bg-[#2B303B]'
                  }`}
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>{me?.readyForScoring ? 'I’m Done' : 'Mark Done'}</span>
                </button>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('light');
                      endEarlyConfirm.trigger();
                    }}
                    className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-semibold transition-colors whitespace-nowrap ${
                      endEarlyConfirm.armed
                        ? 'bg-[#B91C1C] dark:bg-[#DC2626] border-[#B91C1C] dark:border-[#DC2626] text-white'
                        : 'border-[#B91C1C]/30 dark:border-[#F87171]/35 bg-[#B91C1C]/[0.06] dark:bg-[#DC2626]/15 hover:bg-[#B91C1C]/12 dark:hover:bg-[#DC2626]/25 text-[#B91C1C] dark:text-[#F87171]'
                    }`}
                  >
                    {endEarlyConfirm.armed ? 'Tap again to end' : 'End Round Now'}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
