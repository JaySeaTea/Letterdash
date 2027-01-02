import { useEffect, useState } from 'react';
import { Dices, RotateCcw, Trophy } from 'lucide-react';
import { scoreSelectedDice } from '../../games/tenThousand/rules';
import type { HubPlayer, TenThousandState } from '../../hub/types';
import { DicePips } from './DicePips';

interface TenThousandViewProps {
  state: TenThousandState;
  players: HubPlayer[];
  youId: string;
  isAdmin: boolean;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
}

export function TenThousandView({
  state,
  players,
  youId,
  isAdmin,
  onAction,
}: TenThousandViewProps) {
  const [selected, setSelected] = useState<number[]>([]);

  useEffect(() => {
    setSelected([]);
  }, [state.rollId, state.currentPlayerIndex, state.phase]);

  const activeId = state.playerOrder[state.currentPlayerIndex];
  const isMyTurn = state.phase === 'PLAYING' && activeId === youId;
  const playerName = (id: string) => players.find((p) => p.id === id)?.name ?? 'Player';
  const activeName = activeId ? playerName(activeId) : 'Player';

  const selectionScore = scoreSelectedDice(state.dice, selected);
  const myOnBoard = Boolean(state.onBoard[activeId]);
  const projectedTurnTotal = state.turnPoints + (selectionScore.valid ? selectionScore.points : 0);
  const canBank =
    isMyTurn &&
    state.hasRolledThisTurn &&
    selectionScore.valid &&
    (myOnBoard || projectedTurnTotal >= state.entryThreshold);

  const toggleDie = (index: number) => {
    if (!isMyTurn || !state.hasRolledThisTurn || state.lockedMask[index]) return;
    setSelected((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]
    );
  };

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/icons/ten_thousand.svg"
              alt="10,000 icon"
              className="w-11 h-11 rounded-xl shadow-sm ring-1 ring-black/5 dark:ring-white/10 shrink-0"
            />
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#18181B] dark:text-[#F4F4F6] leading-tight">
                10,000 (5 Dice)
              </h1>
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3]">
                Target <span className="font-mono-tabular font-semibold">{state.targetScore.toLocaleString()}</span>
                {' · '}Entry <span className="font-mono-tabular font-semibold">{state.entryThreshold.toLocaleString()}</span>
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
          className={`text-sm font-medium px-4 py-3 rounded-xl border ${
            state.lastEventKind === 'bust'
              ? 'bg-[#B91C1C]/[0.06] dark:bg-[#DC2626]/15 border-[#B91C1C]/20 dark:border-[#F87171]/30 text-[#B91C1C] dark:text-[#F87171]'
              : state.lastEventKind === 'hot' || state.lastEventKind === 'win'
                ? 'bg-[#047857]/[0.08] dark:bg-[#059669]/15 border-[#047857]/25 dark:border-[#34D399]/30 text-[#047857] dark:text-[#34D399]'
                : 'bg-[#F7F5F0] dark:bg-[#232730] border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6]'
          }`}
        >
          {state.lastEvent}
        </p>

        {state.phase === 'LOBBY' && (
          <div className="space-y-4">
            {isAdmin && (
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3]">
                    Entry Threshold
                  </span>
                  <select
                    value={state.entryThreshold}
                    onChange={(e) =>
                      onAction('configure', { entryThreshold: Number(e.target.value) })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-[#F7F5F0] dark:bg-[#232730] text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6]"
                  >
                    <option value={0}>0 pts (open)</option>
                    <option value={500}>500 pts</option>
                    <option value={750}>750 pts</option>
                    <option value={1000}>1,000 pts</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3]">
                    Target Score
                  </span>
                  <select
                    value={state.targetScore}
                    onChange={(e) =>
                      onAction('configure', { targetScore: Number(e.target.value) })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-[#F7F5F0] dark:bg-[#232730] text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6]"
                  >
                    <option value={5000}>5,000 pts</option>
                    <option value={10000}>10,000 pts</option>
                  </select>
                </label>
              </div>
            )}

            {isAdmin ? (
              <button
                type="button"
                onClick={() => onAction('start')}
                className="w-full min-h-[50px] rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] text-white font-bold text-base inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Dices className="w-4 h-4" aria-hidden="true" />
                <span>Start 10,000</span>
              </button>
            ) : (
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3] text-center py-2">
                Waiting for the host to start 10,000…
              </p>
            )}
          </div>
        )}

        {state.phase === 'PLAYING' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-semibold text-[#18181B] dark:text-[#F4F4F6]">
                {isMyTurn ? 'Your turn' : `${activeName}’s turn`}
              </span>
              <span className="font-mono-tabular font-bold text-[#1D4ED8] dark:text-[#60A5FA]">
                Turn total: {projectedTurnTotal.toLocaleString()} pts
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 py-4 px-3 rounded-2xl bg-[#F7F5F0] dark:bg-[#111318] border border-[#E4E0D8] dark:border-[#2E3340]">
              {state.dice.map((val, idx) => (
                <DicePips
                  key={idx}
                  value={val}
                  locked={state.lockedMask[idx]}
                  selected={selected.includes(idx)}
                  disabled={!isMyTurn || !state.hasRolledThisTurn}
                  onClick={() => toggleDie(idx)}
                  size="lg"
                />
              ))}
            </div>

            {isMyTurn && state.hasRolledThisTurn && (
              <p className="text-xs text-center text-[#57534E] dark:text-[#A1A6B3]">
                {selected.length === 0
                  ? 'Tap scoring dice (1s, 5s, triples+, or straight) to keep.'
                  : `${selectionScore.label}`}
              </p>
            )}

            {isMyTurn ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {!state.hasRolledThisTurn ? (
                  <button
                    type="button"
                    onClick={() => onAction('roll')}
                    className="sm:col-span-3 min-h-[50px] rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] text-white font-bold text-base inline-flex items-center justify-center gap-2"
                  >
                    <Dices className="w-4 h-4" aria-hidden="true" />
                    <span>Roll Dice</span>
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={!selectionScore.valid}
                      onClick={() => onAction('keep_and_roll', { indices: selected })}
                      className="sm:col-span-2 min-h-[48px] px-4 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#E4E0D8] dark:disabled:bg-[#2E3340] disabled:text-[#78716C] text-white font-bold text-sm"
                    >
                      Keep {selectionScore.valid ? `+${selectionScore.points}` : ''} & Roll Remaining
                    </button>
                    <button
                      type="button"
                      disabled={!canBank}
                      onClick={() => onAction('keep_and_bank', { indices: selected })}
                      className="min-h-[48px] px-4 rounded-xl bg-[#047857] hover:bg-[#065F46] disabled:bg-[#E4E0D8] dark:disabled:bg-[#2E3340] disabled:text-[#78716C] text-white font-bold text-sm"
                    >
                      Bank {canBank ? projectedTurnTotal.toLocaleString() : ''}
                    </button>
                  </>
                )}
              </div>
            ) : (
              <p className="text-xs text-center text-[#57534E] dark:text-[#A1A6B3]">
                Watching {activeName} play…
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

      <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-5">
        <h2 className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F6] pb-3 border-b border-[#E4E0D8] dark:border-[#2E3340]">
          Scoreboard
        </h2>
        <ul className="divide-y divide-[#E4E0D8] dark:divide-[#2E3340]">
          {state.playerOrder.map((pid) => {
            const isCurrent = state.phase === 'PLAYING' && pid === activeId;
            return (
              <li
                key={pid}
                className={`py-3 flex items-center justify-between gap-3 ${
                  isCurrent ? 'text-[#1D4ED8] dark:text-[#60A5FA]' : ''
                }`}
              >
                <div className="min-w-0">
                  <span className="text-sm font-semibold truncate">
                    {playerName(pid)}
                    {pid === youId ? ' (You)' : ''}
                  </span>
                  {!state.onBoard[pid] && state.entryThreshold > 0 && (
                    <span className="block text-[11px] text-[#78716C] dark:text-[#6B7280]">
                      Needs {state.entryThreshold} to get on board
                    </span>
                  )}
                </div>
                <span className="font-mono-tabular text-lg font-bold shrink-0">
                  {(state.scores[pid] ?? 0).toLocaleString()}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
