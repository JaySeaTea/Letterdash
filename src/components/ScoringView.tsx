import { useEffect } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Eye,
  Minus,
  Plus,
  Trophy,
} from 'lucide-react';
import type { PlayerState, RoomSnapshot } from '../game/types';
import { soundEngine } from '../utils/audio';
import { triggerHaptic } from '../utils/haptics';

interface ScoringViewProps {
  room: RoomSnapshot;
  youId: string;
  onAdvanceCategory: (categoryIndex: number) => void;
  onSetPlayerScore: (
    playerId: string,
    categoryIndex: number,
    isUnique: boolean,
    bonusPoints: number,
    isOverride: boolean
  ) => void;
  onFinishRound: () => void;
}

export function ScoringView({
  room,
  youId,
  onAdvanceCategory,
  onSetPlayerScore,
  onFinishRound,
}: ScoringViewProps) {
  const isAdmin = room.adminId === youId;
  const totalPrompts = room.roundCategories.length;
  const currentCatIdx = Math.max(
    0,
    Math.min(Math.max(0, totalPrompts - 1), room.scoringState.currentCategoryIndex)
  );
  const currentPrompt = room.roundCategories[currentCatIdx] ?? '';
  const isLastPrompt = currentCatIdx >= totalPrompts - 1;
  const isFinalRound = room.currentRound >= room.settings.totalRounds;

  // Keep players in exact fixed join order on every prompt
  const orderedPlayers: PlayerState[] = [];
  const seenIds = new Set<string>();
  for (const pid of room.scoringState.playerOrder) {
    const match = room.players.find((p) => p.id === pid);
    if (match) {
      orderedPlayers.push(match);
      seenIds.add(match.id);
    }
  }
  for (const player of room.players) {
    if (!seenIds.has(player.id)) {
      orderedPlayers.push(player);
    }
  }

  useEffect(() => {
    soundEngine.playRoundLock(room.currentRound);
    triggerHaptic('roundEnd');
  }, [room.currentRound]);

  if (totalPrompts === 0) return null;

  const handleToggleUnique = (player: PlayerState, nextUnique: boolean) => {
    if (!isAdmin) return;
    const score = player.scores[currentCatIdx];
    if (!score || score.isBlank) return;
    const nextBonus = nextUnique
      ? score.bonusPoints > 0
        ? score.bonusPoints
        : score.detectedBonus
      : 0;
    soundEngine.playScoreTap();
    triggerHaptic('light');
    onSetPlayerScore(
      player.id,
      currentCatIdx,
      nextUnique,
      nextBonus,
      player.id !== youId
    );
  };

  const handleBonusDelta = (player: PlayerState, delta: number) => {
    if (!isAdmin) return;
    const score = player.scores[currentCatIdx];
    if (!score || score.isBlank) return;
    const nextBonus = Math.max(0, score.bonusPoints + delta);
    soundEngine.playScoreTap();
    triggerHaptic('light');
    onSetPlayerScore(
      player.id,
      currentCatIdx,
      true,
      nextBonus,
      player.id !== youId
    );
  };

  const finishLabel = isFinalRound ? 'Show Final Winner' : 'Finish Round';

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Prompt Header & Navigation */}
      <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-start gap-4">
          <div
            data-testid="scoring-letter"
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[#1D4ED8] dark:bg-[#2563EB] text-white font-display text-3xl font-extrabold flex items-center justify-center shrink-0"
          >
            {room.rolledLetter}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3] tabular-nums">
              Scoring · Round {room.currentRound} · Prompt {currentCatIdx + 1} of {totalPrompts}
            </p>
            <h1
              data-testid="scoring-prompt-title"
              className="font-display text-2xl sm:text-3xl font-extrabold text-[#18181B] dark:text-[#F4F4F6] leading-tight break-words"
            >
              {currentPrompt}
            </h1>
            <p className="text-sm text-[#57534E] dark:text-[#A1A6B3]">
              {isAdmin
                ? 'Review every player’s answer for this prompt. Duplicates and starting letters are auto-checked.'
                : 'Live scoring led by the host. Follow along as each prompt is reviewed.'}
            </p>
          </div>
          {!isAdmin && (
            <span className="shrink-0 hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3] pt-1">
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              <span>View only</span>
            </span>
          )}
        </div>

        {/* Prompt Progress Strip */}
        <div className="flex flex-wrap items-center gap-1.5 pt-4 border-t border-[#E4E0D8] dark:border-[#2E3340]">
          {room.roundCategories.map((cat, idx) => {
            const active = idx === currentCatIdx;
            const visited = idx < currentCatIdx;
            return (
              <button
                key={idx}
                type="button"
                disabled={!isAdmin}
                onClick={() => isAdmin && onAdvanceCategory(idx)}
                aria-label={`Prompt ${idx + 1}: ${cat}`}
                aria-current={active ? 'step' : undefined}
                title={cat}
                className={`min-h-[38px] min-w-[38px] px-2.5 rounded-xl border font-mono-tabular text-xs font-bold transition-colors ${
                  active
                    ? 'bg-[#1D4ED8] dark:bg-[#2563EB] border-[#1D4ED8] dark:border-[#3B82F6] text-white'
                    : visited
                      ? 'bg-[#047857]/10 dark:bg-[#10B981]/15 border-[#047857]/30 dark:border-[#34D399]/35 text-[#047857] dark:text-[#34D399]'
                      : 'bg-[#F7F5F0] dark:bg-[#232730] border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6]'
                } ${!isAdmin ? 'cursor-default' : 'hover:opacity-90'}`}
              >
                {idx + 1}
              </button>
            );
          })}
        </div>

        {/* Admin Navigation Controls */}
        {isAdmin && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
            <button
              type="button"
              disabled={currentCatIdx === 0}
              onClick={() => onAdvanceCategory(currentCatIdx - 1)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#232730] hover:bg-[#F7F5F0] dark:hover:bg-[#2B303B] disabled:opacity-40 disabled:cursor-not-allowed text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] inline-flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              <span>Previous</span>
            </button>

            <div className="flex flex-wrap items-center gap-2 ml-auto">
              {!isLastPrompt && (
                <button
                  type="button"
                  onClick={onFinishRound}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#232730] hover:bg-[#F7F5F0] dark:hover:bg-[#2B303B] text-sm font-semibold text-[#57534E] dark:text-[#A1A6B3] hover:text-[#18181B] dark:hover:text-[#F4F4F6] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Trophy className="w-4 h-4" aria-hidden="true" />
                  <span>{finishLabel}</span>
                </button>
              )}

              {!isLastPrompt ? (
                <button
                  type="button"
                  onClick={() => onAdvanceCategory(currentCatIdx + 1)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#18181B] dark:bg-[#F4F4F6] hover:bg-[#27272A] dark:hover:bg-white text-white dark:text-[#111318] text-sm font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onFinishRound}
                  data-testid="finish-round-btn"
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Trophy className="w-4 h-4" aria-hidden="true" />
                  <span>{finishLabel}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Fixed-Order Vertical Player Answer List */}
      <section
        aria-label="Player answers for current prompt"
        className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl divide-y divide-[#E4E0D8] dark:divide-[#2E3340] overflow-hidden"
      >
        {orderedPlayers.map((player) => {
          const answer = (player.answers[currentCatIdx] ?? '').trim();
          const score = player.scores[currentCatIdx];
          if (!score) return null;

          const hasDuplicate = score.duplicateOfNames.length > 0;
          const wrongLetter = !score.isBlank && !score.startsWithLetter;
          const isYou = player.id === youId;

          return (
            <article
              key={player.id}
              data-testid={`scoring-player-row-${player.id}`}
              className={`p-4 sm:p-5 space-y-3 transition-colors ${
                score.isBlank
                  ? 'bg-[#F7F5F0]/60 dark:bg-[#15181F] opacity-65'
                  : 'bg-white dark:bg-[#1A1D24]'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-[#18181B] dark:text-[#F4F4F6]">
                      {player.name}
                      {isYou && (
                        <span className="text-[#1D4ED8] dark:text-[#60A5FA] font-semibold">
                          {' '}
                          (you)
                        </span>
                      )}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      Round total: {player.roundTotal}
                    </span>
                  </p>

                  {score.isBlank ? (
                    <p className="text-base italic text-[#78716C] dark:text-[#6B7280]">
                      No answer
                    </p>
                  ) : (
                    <p className="font-display text-xl font-bold text-[#18181B] dark:text-[#F4F4F6] break-words">
                      {answer}
                    </p>
                  )}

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
                  {!score.isBlank && score.scoredBy === 'admin' && (
                    <p className="text-[11px] text-[#57534E] dark:text-[#A1A6B3]">
                      Updated by host
                    </p>
                  )}
                </div>
              </div>

              {/* Admin-Only Per-Answer Controls */}
              {!score.isBlank && isAdmin && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleToggleUnique(player, true)}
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
                      onClick={() => handleToggleUnique(player, false)}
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

                  {/* Bonus Stepper */}
                  <div className="inline-flex items-center gap-2 bg-[#F7F5F0] dark:bg-[#232730] border border-[#E4E0D8] dark:border-[#2E3340] rounded-xl p-1">
                    <span className="text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3] pl-2">
                      Bonus
                    </span>
                    <button
                      type="button"
                      disabled={!score.isUnique || score.bonusPoints <= 0}
                      onClick={() => handleBonusDelta(player, -1)}
                      aria-label={`Decrease bonus for ${player.name}`}
                      className="min-h-[38px] min-w-[38px] rounded-lg bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6] flex items-center justify-center disabled:opacity-40 hover:bg-[#EFECE6] dark:hover:bg-[#2B303B] transition-colors"
                    >
                      <Minus className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <span className="font-mono-tabular text-sm font-bold text-[#18181B] dark:text-[#F4F4F6] w-8 text-center">
                      +{score.bonusPoints}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleBonusDelta(player, 1)}
                      aria-label={`Increase bonus for ${player.name}`}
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

      {/* Bottom Admin Advance Bar */}
      {isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <button
            type="button"
            disabled={currentCatIdx === 0}
            onClick={() => onAdvanceCategory(currentCatIdx - 1)}
            className="min-h-[48px] px-4 py-2 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#1A1D24] hover:bg-[#F7F5F0] dark:hover:bg-[#232730] disabled:opacity-40 text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>Previous</span>
          </button>

          {!isLastPrompt ? (
            <button
              type="button"
              onClick={() => onAdvanceCategory(currentCatIdx + 1)}
              className="min-h-[48px] px-6 py-2 rounded-xl bg-[#18181B] dark:bg-[#F4F4F6] hover:bg-[#27272A] dark:hover:bg-white text-white dark:text-[#111318] text-sm font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onFinishRound}
              className="min-h-[48px] px-6 py-2 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] text-white text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Trophy className="w-4 h-4" aria-hidden="true" />
              <span>{finishLabel}</span>
            </button>
          )}
        </div>
      )}
    </main>
  );
}
