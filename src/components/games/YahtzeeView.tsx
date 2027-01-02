import { Dices, RotateCcw, Trophy } from 'lucide-react';
import {
  UPPER_BONUS_THRESHOLD,
  YAHTZEE_CATEGORIES,
  YAHTZEE_CATEGORY_LABELS,
  getYahtzeeTotals,
  scoreYahtzeeCategory,
} from '../../games/yahtzee/rules';
import type { HubPlayer, YahtzeeCategory, YahtzeeState } from '../../hub/types';
import { DicePips } from './DicePips';

interface YahtzeeViewProps {
  state: YahtzeeState;
  players: HubPlayer[];
  youId: string;
  isAdmin: boolean;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
}

export function YahtzeeView({
  state,
  players,
  youId,
  isAdmin,
  onAction,
}: YahtzeeViewProps) {
  const activeId = state.playerOrder[state.currentPlayerIndex];
  const isMyTurn = state.phase === 'PLAYING' && activeId === youId;
  const playerName = (id: string) => players.find((p) => p.id === id)?.name ?? 'Player';
  const activeName = activeId ? playerName(activeId) : 'Player';
  const myCard = state.scorecards[youId] ?? { categories: {}, yahtzeeBonusCount: 0 };
  const rollsLeft = 3 - state.rollsUsed;

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/icons/yahtzee.svg"
              alt="Yahtzee icon"
              className="w-11 h-11 rounded-xl shadow-sm ring-1 ring-black/5 dark:ring-white/10 shrink-0"
            />
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#18181B] dark:text-[#F4F4F6] leading-tight">
                Yahtzee
              </h1>
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3]">
                {state.phase === 'PLAYING'
                  ? `Round ${state.roundNumber}/13 · ${activeName}’s turn`
                  : 'Up to 3 rolls per turn · +35 upper bonus at 63'}
              </p>
            </div>
          </div>
          {isAdmin && state.phase !== 'LOBBY' && (
            <button
              type="button"
              onClick={() => onAction('reset')}
              className="min-h-[40px] px-3 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3] hover:bg-[#F7F5F0] dark:hover:bg-[#232730] inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>

        <p
          role="status"
          className="text-sm font-medium px-4 py-3 rounded-xl border bg-[#F7F5F0] dark:bg-[#232730] border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6]"
        >
          {state.lastEvent}
        </p>

        {state.phase === 'LOBBY' && (
          <div>
            {isAdmin ? (
              <button
                type="button"
                onClick={() => onAction('start')}
                className="w-full min-h-[50px] rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-base inline-flex items-center justify-center gap-2"
              >
                <Dices className="w-4 h-4" aria-hidden="true" />
                <span>Start Yahtzee</span>
              </button>
            ) : (
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3] text-center py-2">
                Waiting for the host to start Yahtzee…
              </p>
            )}
          </div>
        )}

        {state.phase === 'PLAYING' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-center gap-3 py-4 px-3 rounded-2xl bg-[#F7F5F0] dark:bg-[#111318] border border-[#E4E0D8] dark:border-[#2E3340]">
              {state.dice.map((val, idx) => (
                <DicePips
                  key={idx}
                  value={val}
                  selected={state.held[idx]}
                  disabled={!isMyTurn || state.rollsUsed === 0 || state.rollsUsed >= 3}
                  onClick={() => onAction('toggle_hold', { index: idx })}
                  size="lg"
                />
              ))}
            </div>

            {isMyTurn ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#57534E] dark:text-[#A1A6B3]">
                  {state.rollsUsed === 0
                    ? 'Roll to begin your turn.'
                    : rollsLeft > 0
                      ? 'Tap dice to hold, roll again, or tap a scorecard row.'
                      : 'Choose a category below to score your turn.'}
                </p>
                <button
                  type="button"
                  disabled={rollsLeft <= 0}
                  onClick={() => onAction('roll')}
                  className="min-h-[48px] px-5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#E4E0D8] dark:disabled:bg-[#2E3340] disabled:text-[#78716C] text-white font-bold text-sm inline-flex items-center gap-2 shrink-0"
                >
                  <Dices className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {state.rollsUsed === 0
                      ? 'Roll Dice'
                      : `Roll (${rollsLeft} left)`}
                  </span>
                </button>
              </div>
            ) : (
              <p className="text-xs text-center text-[#57534E] dark:text-[#A1A6B3]">
                Watching {activeName}’s turn ({rollsLeft} roll{rollsLeft === 1 ? '' : 's'} left).
              </p>
            )}
          </div>
        )}

        {state.phase === 'FINISHED' && (
          <div className="space-y-4 text-center py-3">
            <Trophy className="w-10 h-10 text-[#B45309] dark:text-[#FBBF24] mx-auto" aria-hidden="true" />
            <p className="font-display text-2xl font-extrabold text-[#18181B] dark:text-[#F4F4F6]">
              {state.winnerIds.map(playerName).join(' & ')} won!
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={() => onAction('start')}
                className="min-h-[48px] px-6 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-sm"
              >
                Play Again
              </button>
            )}
          </div>
        )}
      </section>

      {/* Shared Scorecard Table */}
      <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-[#F7F5F0] dark:bg-[#232730] border-b border-[#E4E0D8] dark:border-[#2E3340]">
                <th className="text-left py-3 px-4 font-bold text-[#18181B] dark:text-[#F4F4F6] sticky left-0 bg-[#F7F5F0] dark:bg-[#232730]">
                  Category
                </th>
                {state.playerOrder.map((pid) => (
                  <th
                    key={pid}
                    className={`text-right py-3 px-3 font-bold whitespace-nowrap ${
                      state.phase === 'PLAYING' && pid === activeId
                        ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                        : 'text-[#18181B] dark:text-[#F4F4F6]'
                    }`}
                  >
                    {playerName(pid)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E0D8] dark:divide-[#2E3340]">
              {YAHTZEE_CATEGORIES.map((cat: YahtzeeCategory) => {
                const canScoreThis =
                  isMyTurn &&
                  state.rollsUsed > 0 &&
                  myCard.categories[cat] === undefined;
                const preview = canScoreThis
                  ? scoreYahtzeeCategory(cat, state.dice, myCard)
                  : null;
                return (
                  <tr key={cat}>
                    <td className="py-2 px-4 font-medium text-[#18181B] dark:text-[#F4F4F6] sticky left-0 bg-white dark:bg-[#1A1D24] whitespace-nowrap">
                      {YAHTZEE_CATEGORY_LABELS[cat]}
                    </td>
                    {state.playerOrder.map((pid) => {
                      const card = state.scorecards[pid] ?? {
                        categories: {},
                        yahtzeeBonusCount: 0,
                      };
                      const val = card.categories[cat];
                      const isInteractive = pid === youId && canScoreThis;
                      return (
                        <td key={pid} className="py-1.5 px-3 text-right font-mono-tabular">
                          {val !== undefined ? (
                            <span className="font-bold text-[#18181B] dark:text-[#F4F4F6]">
                              {val}
                            </span>
                          ) : isInteractive && preview ? (
                            <button
                              type="button"
                              onClick={() => onAction('score_category', { category: cat })}
                              className="min-h-[36px] min-w-[54px] px-2.5 rounded-lg bg-[#1D4ED8]/10 hover:bg-[#1D4ED8] text-[#1D4ED8] hover:text-white dark:bg-[#3B82F6]/20 dark:text-[#93C5FD] dark:hover:bg-[#2563EB] dark:hover:text-white font-bold text-xs transition-colors"
                            >
                              {preview.points}
                              {preview.awardsYahtzeeBonus ? '*' : ''}
                            </button>
                          ) : (
                            <span className="text-[#A8A29E] dark:text-[#4B5563]">—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-[#F7F5F0] dark:bg-[#232730] border-t-2 border-[#E4E0D8] dark:border-[#2E3340]">
              <tr>
                <td className="py-2.5 px-4 text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3] sticky left-0 bg-[#F7F5F0] dark:bg-[#232730]">
                  Upper Bonus ({UPPER_BONUS_THRESHOLD}+ → +35)
                </td>
                {state.playerOrder.map((pid) => {
                  const t = getYahtzeeTotals(
                    state.scorecards[pid] ?? { categories: {}, yahtzeeBonusCount: 0 }
                  );
                  return (
                    <td
                      key={pid}
                      className="py-2.5 px-3 text-right font-mono-tabular text-xs font-bold text-[#57534E] dark:text-[#A1A6B3]"
                    >
                      {t.upperSubtotal}/{UPPER_BONUS_THRESHOLD}
                      {t.upperBonus > 0 ? ' (+35)' : ''}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td className="py-3 px-4 font-bold text-[#18181B] dark:text-[#F4F4F6] sticky left-0 bg-[#F7F5F0] dark:bg-[#232730]">
                  Total
                </td>
                {state.playerOrder.map((pid) => {
                  const t = getYahtzeeTotals(
                    state.scorecards[pid] ?? { categories: {}, yahtzeeBonusCount: 0 }
                  );
                  return (
                    <td
                      key={pid}
                      className="py-3 px-3 text-right font-mono-tabular text-base font-extrabold text-[#18181B] dark:text-[#F4F4F6]"
                    >
                      {t.grandTotal}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
