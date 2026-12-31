import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Trophy,
} from 'lucide-react';
import type { RoomSnapshot } from '../game/types';
import { soundEngine } from '../utils/audio';
import { triggerHaptic } from '../utils/haptics';

interface ScoringViewProps {
  room: RoomSnapshot;
  youId: string;
  onAdvancePlayer: (playerIndex: number) => void;
  onSetPlayerScore: (
    playerId: string,
    categoryIndex: number,
    isUnique: boolean,
    bonusPoints: number,
    isOverride: boolean
  ) => void;
  onConfirmAll: (playerId: string) => void;
  onFinishRound: () => void;
}

export function ScoringView({
  room,
  youId,
  onAdvancePlayer,
  onSetPlayerScore,
  onConfirmAll,
  onFinishRound,
}: ScoringViewProps) {
  const isAdmin = room.adminId === youId;
  const order = room.scoringState.playerOrder;
  const currentIdx = room.scoringState.currentPlayerIndex;
  const spotlightId = order[currentIdx] ?? room.players[0]?.id;
  const spotlightPlayer = room.players.find((p) => p.id === spotlightId);

  const isYourTurn = spotlightPlayer?.id === youId;
  const canEdit = isYourTurn || isAdmin;
  const isLastPlayer = currentIdx >= order.length - 1;
  const isFinalRound = room.currentRound >= room.settings.totalRounds;

  const [confirmedNotice, setConfirmedNotice] = useState<string | null>(null);

  useEffect(() => {
    soundEngine.playRoundLock();
    triggerHaptic('roundEnd');
  }, [room.currentRound]);

  useEffect(() => {
    if (!confirmedNotice) return;
    const timeoutId = window.setTimeout(() => setConfirmedNotice(null), 2600);
    return () => window.clearTimeout(timeoutId);
  }, [confirmedNotice]);

  if (!spotlightPlayer) return null;

  const hasNonBlank = room.roundCategories.some((_, idx) => {
    const score = spotlightPlayer.scores[idx];
    return Boolean(score && !score.isBlank);
  });
  const allNonBlankConfirmed =
    hasNonBlank &&
    room.roundCategories.every((_, idx) => {
      const score = spotlightPlayer.scores[idx];
      return !score || score.isBlank || score.confirmed;
    });
  const isConfirmedAll =
    Boolean(spotlightPlayer.autoScoresConfirmed) || allNonBlankConfirmed;

  const handleConfirmAllClick = () => {
    soundEngine.unlock();
    soundEngine.playScoreTap();
    triggerHaptic('confirm');
    setConfirmedNotice(`Confirmed ${spotlightPlayer.name}’s scores`);
    onConfirmAll(spotlightPlayer.id);
  };

  const handleToggleUnique = (catIdx: number, nextUnique: boolean) => {
    const score = spotlightPlayer.scores[catIdx];
    if (!score) return;
    const nextBonus = nextUnique
      ? score.bonusPoints > 0
        ? score.bonusPoints
        : score.detectedBonus
      : 0;
    soundEngine.playScoreTap();
    onSetPlayerScore(
      spotlightPlayer.id,
      catIdx,
      nextUnique,
      nextBonus,
      !isYourTurn && isAdmin
    );
  };

  const handleBonusDelta = (catIdx: number, delta: number) => {
    const score = spotlightPlayer.scores[catIdx];
    if (!score) return;
    const nextBonus = Math.max(0, score.bonusPoints + delta);
    soundEngine.playScoreTap();
    onSetPlayerScore(
      spotlightPlayer.id,
      catIdx,
      true,
      nextBonus,
      !isYourTurn && isAdmin
    );
  };

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Scoring Header & Spotlight Selector */}
      <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3] tabular-nums">
              Scoring · Round {room.currentRound} · Letter {room.rolledLetter} · Player{' '}
              {currentIdx + 1} of {order.length}
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#18181B] dark:text-[#F4F4F6]">
              {spotlightPlayer.name}’s Answers
              {isYourTurn && (
                <span className="text-[#1D4ED8] dark:text-[#60A5FA] font-bold"> (Your turn)</span>
              )}
            </h1>
            <p className="text-sm text-[#57534E] dark:text-[#A1A6B3]">
              {isYourTurn
                ? 'Tap Unique or Duplicate for each answer. Each word matching the letter earns +1 (filler words ignored).'
                : isAdmin
                  ? `Waiting for ${spotlightPlayer.name} to self-score. You can override any row or advance when ready.`
                  : `${spotlightPlayer.name} is scoring their sheet right now. Watch live updates below.`}
            </p>
          </div>

          <div className="bg-[#F7F5F0] dark:bg-[#232730] border border-[#E4E0D8] dark:border-[#2E3340] rounded-xl px-5 py-3 text-center shrink-0">
            <p className="text-xs font-medium text-[#57534E] dark:text-[#A1A6B3]">Round Score</p>
            <p
              data-testid="spotlight-round-score"
              className="font-mono-tabular text-3xl font-extrabold text-[#1D4ED8] dark:text-[#60A5FA]"
            >
              {spotlightPlayer.roundTotal}
            </p>
          </div>
        </div>

        {/* Player Progress Strip */}
        <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-[#E4E0D8] dark:border-[#2E3340]">
          {order.map((pid, idx) => {
            const p = room.players.find((pl) => pl.id === pid);
            if (!p) return null;
            const active = idx === currentIdx;
            const done = p.scoringCompleted;
            return (
              <button
                key={pid}
                type="button"
                disabled={!isAdmin}
                onClick={() => isAdmin && onAdvancePlayer(idx)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#1D4ED8] dark:bg-[#2563EB] border-[#1D4ED8] dark:border-[#3B82F6] text-white'
                    : done
                      ? 'bg-[#047857]/10 dark:bg-[#10B981]/15 border-[#047857]/30 dark:border-[#34D399]/35 text-[#047857] dark:text-[#34D399]'
                      : 'bg-[#F7F5F0] dark:bg-[#232730] border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6]'
                } ${!isAdmin ? 'cursor-default' : 'hover:opacity-90'}`}
              >
                {done && !active && (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{p.name}</span>
                <span className="font-mono-tabular opacity-80">{p.roundTotal}</span>
              </button>
            );
          })}
        </div>

        {/* Quick Confirm & Admin Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="flex flex-wrap items-center gap-2.5">
            {canEdit && (
              <button
                type="button"
                onClick={handleConfirmAllClick}
                aria-pressed={isConfirmedAll}
                data-testid="confirm-all-scores"
                className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                  isConfirmedAll
                    ? 'bg-[#047857] hover:bg-[#065F46] dark:bg-[#059669] dark:hover:bg-[#047857] border-[#047857] dark:border-[#059669] text-white'
                    : 'bg-white dark:bg-[#232730] hover:bg-[#F7F5F0] dark:hover:bg-[#2B303B] border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6]'
                }`}
              >
                {isConfirmedAll && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
                <span>
                  {isConfirmedAll
                    ? 'All Auto-Scores Confirmed'
                    : 'Confirm All Auto-Scores'}
                </span>
              </button>
            )}
            {confirmedNotice && (
              <span
                role="status"
                className="text-xs font-semibold text-[#047857] dark:text-[#34D399] inline-flex items-center gap-1"
              >
                <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{confirmedNotice}</span>
              </span>
            )}
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <button
                type="button"
                disabled={currentIdx === 0}
                onClick={() => onAdvancePlayer(currentIdx - 1)}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#232730] hover:bg-[#F7F5F0] dark:hover:bg-[#2B303B] disabled:opacity-40 disabled:cursor-not-allowed text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                <span>Prev Player</span>
              </button>

              {!isLastPlayer ? (
                <button
                  type="button"
                  onClick={() => onAdvancePlayer(currentIdx + 1)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#18181B] dark:bg-[#F4F4F6] hover:bg-[#27272A] dark:hover:bg-white text-white dark:text-[#111318] text-sm font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <span>Next Player</span>
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onFinishRound}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Trophy className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {isFinalRound ? 'Show Final Winner' : 'Show Leaderboard'}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Answer Rows */}
      <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl divide-y divide-[#E4E0D8] dark:divide-[#2E3340] overflow-hidden">
        {room.roundCategories.map((category, idx) => {
          const answer = (spotlightPlayer.answers[idx] ?? '').trim();
          const score = spotlightPlayer.scores[idx];
          if (!score) return null;

          const hasDuplicate = score.duplicateOfNames.length > 0;
          const wrongLetter = !score.isBlank && !score.startsWithLetter;

          return (
            <article
              key={idx}
              className={`p-4 sm:p-5 space-y-3 ${
                score.isBlank
                  ? 'bg-[#F7F5F0]/55 dark:bg-[#15181F]'
                  : 'bg-white dark:bg-[#1A1D24]'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-medium text-[#57534E] dark:text-[#A1A6B3]">
                    <span className="font-mono-tabular mr-1.5">{idx + 1}.</span>
                    {category}
                  </p>

                  {score.isBlank ? (
                    <p className="text-base italic text-[#78716C] dark:text-[#6B7280]">No answer</p>
                  ) : (
                    <p className="font-display text-xl font-bold text-[#18181B] dark:text-[#F4F4F6] break-words">
                      {answer}
                    </p>
                  )}

                  {/* Auto-detection metadata (clean unboxed text) */}
                  {!score.isBlank && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs pt-0.5">
                      {hasDuplicate && (
                        <span className="text-[#B45309] dark:text-[#FBBF24] font-semibold inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          Duplicate · also {score.duplicateOfNames.join(', ')}
                        </span>
                      )}
                      {wrongLetter && (
                        <span className="text-[#B91C1C] dark:text-[#F87171] font-semibold inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          Doesn’t start with {room.rolledLetter}
                        </span>
                      )}
                      {!hasDuplicate && !wrongLetter && (
                        <span className="text-[#047857] dark:text-[#34D399] font-medium">
                          No exact match found
                        </span>
                      )}
                      {score.matchingWordCount >= 2 && (
                        <span className="text-[#57534E] dark:text-[#A1A6B3]">
                          Alliteration: {score.matchingWords.join(', ')} ({score.matchingWordCount} words · +{score.detectedBonus} bonus)
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Live Points Breakdown */}
                <div className="sm:text-right shrink-0">
                  <p className="font-mono-tabular text-2xl font-extrabold text-[#18181B] dark:text-[#F4F4F6]">
                    +{score.total}
                    <span className="text-xs font-sans font-medium text-[#57534E] dark:text-[#A1A6B3] ml-1">
                      {score.total === 1 ? 'pt' : 'pts'}
                    </span>
                  </p>
                  {score.isUnique && score.bonusPoints > 0 && (
                    <p className="text-xs font-mono-tabular text-[#B45309] dark:text-[#FBBF24] font-medium">
                      1 base + {score.bonusPoints} bonus
                    </p>
                  )}
                  {!score.isBlank && score.confirmed && (
                    <p className="text-[11px] text-[#57534E] dark:text-[#A1A6B3]">
                      {score.scoredBy === 'admin' ? 'Set by admin' : 'Confirmed'}
                    </p>
                  )}
                </div>
              </div>

              {/* Interactive Self-Score / Override Controls */}
              {!score.isBlank && canEdit && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleUnique(idx, true)}
                      aria-pressed={score.isUnique}
                      className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-semibold transition-colors whitespace-nowrap ${
                        score.isUnique
                          ? 'bg-[#047857] dark:bg-[#059669] border-[#047857] dark:border-[#059669] text-white'
                          : 'bg-[#F7F5F0] dark:bg-[#232730] border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6] hover:bg-[#EFECE6] dark:hover:bg-[#2B303B]'
                      }`}
                    >
                      Unique (+1)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleUnique(idx, false)}
                      aria-pressed={!score.isUnique}
                      className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-semibold transition-colors whitespace-nowrap ${
                        !score.isUnique
                          ? 'bg-[#B91C1C] dark:bg-[#DC2626] border-[#B91C1C] dark:border-[#DC2626] text-white'
                          : 'bg-[#F7F5F0] dark:bg-[#232730] border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6] hover:bg-[#EFECE6] dark:hover:bg-[#2B303B]'
                      }`}
                    >
                      Duplicate / 0
                    </button>
                  </div>

                  {/* Unbounded Alliteration Bonus Stepper */}
                  <div className="inline-flex items-center gap-2 bg-[#F7F5F0] dark:bg-[#232730] border border-[#E4E0D8] dark:border-[#2E3340] rounded-xl p-1">
                    <span className="text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3] pl-2">
                      Bonus
                    </span>
                    <button
                      type="button"
                      disabled={!score.isUnique || score.bonusPoints <= 0}
                      onClick={() => handleBonusDelta(idx, -1)}
                      aria-label={`Decrease bonus for category ${idx + 1}`}
                      className="min-h-[38px] min-w-[38px] rounded-lg bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6] flex items-center justify-center disabled:opacity-40 hover:bg-[#EFECE6] dark:hover:bg-[#2B303B] transition-colors"
                    >
                      <Minus className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <span className="font-mono-tabular text-sm font-bold text-[#18181B] dark:text-[#F4F4F6] w-8 text-center">
                      +{score.bonusPoints}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleBonusDelta(idx, 1)}
                      aria-label={`Increase bonus for category ${idx + 1}`}
                      className="min-h-[38px] min-w-[38px] rounded-lg bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6] flex items-center justify-center hover:bg-[#EFECE6] dark:hover:bg-[#2B303B] transition-colors"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </section>

      {/* Bottom admin advance bar */}
      {isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            disabled={currentIdx === 0}
            onClick={() => onAdvancePlayer(currentIdx - 1)}
            className="min-h-[48px] px-4 py-2 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#1A1D24] hover:bg-[#F7F5F0] dark:hover:bg-[#232730] disabled:opacity-40 text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>Prev Player</span>
          </button>

          {!isLastPlayer ? (
            <button
              type="button"
              onClick={() => onAdvancePlayer(currentIdx + 1)}
              className="min-h-[48px] px-6 py-2 rounded-xl bg-[#18181B] dark:bg-[#F4F4F6] hover:bg-[#27272A] dark:hover:bg-white text-white dark:text-[#111318] text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span>Next Player</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onFinishRound}
              className="min-h-[48px] px-6 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Trophy className="w-4 h-4" aria-hidden="true" />
              <span>{isFinalRound ? 'Show Final Winner' : 'Show Leaderboard'}</span>
            </button>
          )}
        </div>
      )}
    </main>
  );
}
