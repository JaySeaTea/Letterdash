import { useEffect, useState } from 'react';
import { Dices, RotateCcw, Trophy } from 'lucide-react';
import { ALL_TILES, canRollOneDie, sumTiles } from '../../games/shutTheBox/rules';
import type { HubPlayer, ShutTheBoxState } from '../../hub/types';
import { DicePips } from './DicePips';

interface ShutTheBoxViewProps {
  state: ShutTheBoxState;
  players: HubPlayer[];
  youId: string;
  isAdmin: boolean;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
}

export function ShutTheBoxView({
  state,
  players,
  youId,
  isAdmin,
  onAction,
}: ShutTheBoxViewProps) {
  const [selectedTiles, setSelectedTiles] = useState<number[]>([]);

  useEffect(() => {
    setSelectedTiles([]);
  }, [state.rollId, state.currentPlayerIndex, state.phase]);

  const activeId = state.playerOrder[state.currentPlayerIndex];
  const isMyTurn = state.phase === 'PLAYING' && activeId === youId;
  const playerName = (id: string) => players.find((p) => p.id === id)?.name ?? 'Player';
  const activeName = activeId ? playerName(activeId) : 'Player';
  const diceSum = sumTiles(state.dice);
  const selectedSum = sumTiles(selectedTiles);
  const canFlip = isMyTurn && state.hasRolled && selectedSum === diceSum && diceSum > 0;
  const oneDieAllowed = canRollOneDie(state.openTiles);

  const toggleTile = (tile: number) => {
    if (!isMyTurn || !state.hasRolled || !state.openTiles.includes(tile)) return;
    setSelectedTiles((prev) =>
      prev.includes(tile) ? prev.filter((t) => t !== tile) : [...prev, tile]
    );
  };

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/icons/shut_the_box.svg"
              alt="Shut the Box icon"
              className="w-11 h-11 rounded-xl shadow-sm ring-1 ring-black/5 dark:ring-white/10 shrink-0"
            />
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#18181B] dark:text-[#F4F4F6] leading-tight">
                Shut the Box
              </h1>
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3]">
                Flip tiles 1–9 matching your roll. Lowest remaining sum wins.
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
          <div className="pt-1">
            {isAdmin ? (
              <button
                type="button"
                onClick={() => onAction('start')}
                className="w-full min-h-[50px] rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-base inline-flex items-center justify-center gap-2"
              >
                <Dices className="w-4 h-4" aria-hidden="true" />
                <span>Start Shut the Box</span>
              </button>
            ) : (
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3] text-center py-2">
                Waiting for the host to start…
              </p>
            )}
          </div>
        )}

        {state.phase === 'PLAYING' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between text-sm">
              <span className="font-semibold text-[#18181B] dark:text-[#F4F4F6]">
                {isMyTurn ? 'Your board' : `${activeName}’s board`}
              </span>
              <span className="font-mono-tabular font-bold text-[#57534E] dark:text-[#A1A6B3]">
                Open sum: {sumTiles(state.openTiles)}
              </span>
            </div>

            {/* 1..9 Flipping Tiles */}
            <div className="grid grid-cols-9 gap-1.5 sm:gap-2">
              {ALL_TILES.map((tile) => {
                const isOpen = state.openTiles.includes(tile);
                const isSel = selectedTiles.includes(tile);
                return (
                  <button
                    key={tile}
                    type="button"
                    disabled={!isOpen || !isMyTurn || !state.hasRolled}
                    onClick={() => toggleTile(tile)}
                    aria-pressed={isSel}
                    className={`min-h-[56px] sm:min-h-[68px] rounded-xl border-2 font-display text-xl sm:text-2xl font-extrabold transition-all ${
                      !isOpen
                        ? 'bg-[#EFECE6]/50 dark:bg-[#111318] border-[#E4E0D8] dark:border-[#232730] text-[#A8A29E] dark:text-[#4B5563] line-through'
                        : isSel
                          ? 'bg-[#1D4ED8] dark:bg-[#2563EB] border-[#1E40AF] dark:border-[#60A5FA] text-white -translate-y-0.5 shadow-sm'
                          : 'bg-[#FAF8F4] dark:bg-[#232730] border-[#D6D3D1] dark:border-[#3A4152] text-[#18181B] dark:text-[#F4F4F6] hover:border-[#1D4ED8]'
                    }`}
                  >
                    {tile}
                  </button>
                );
              })}
            </div>

            {/* Dice display */}
            {state.hasRolled && (
              <div className="flex flex-col items-center gap-2 py-3 rounded-2xl bg-[#F7F5F0] dark:bg-[#111318] border border-[#E4E0D8] dark:border-[#2E3340]">
                <div className="flex items-center gap-3">
                  {state.dice.map((val, idx) => (
                    <DicePips key={idx} value={val} size="lg" />
                  ))}
                </div>
                <p className="text-xs font-mono-tabular font-semibold text-[#57534E] dark:text-[#A1A6B3]">
                  Roll total: {diceSum} · Selected: {selectedSum}
                </p>
              </div>
            )}

            {isMyTurn && (
              <div className="flex flex-wrap gap-2.5">
                {!state.hasRolled ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onAction('roll', { dieCount: 2 })}
                      className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-sm inline-flex items-center justify-center gap-2"
                    >
                      <Dices className="w-4 h-4" aria-hidden="true" />
                      <span>Roll 2 Dice</span>
                    </button>
                    {oneDieAllowed && (
                      <button
                        type="button"
                        onClick={() => onAction('roll', { dieCount: 1 })}
                        className="flex-1 min-h-[48px] px-4 rounded-xl bg-[#047857] hover:bg-[#065F46] text-white font-bold text-sm inline-flex items-center justify-center gap-2"
                      >
                        <Dices className="w-4 h-4" aria-hidden="true" />
                        <span>Roll 1 Die</span>
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={!canFlip}
                    onClick={() => onAction('flip_tiles', { tiles: selectedTiles })}
                    className="w-full min-h-[48px] rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#E4E0D8] dark:disabled:bg-[#2E3340] disabled:text-[#78716C] text-white font-bold text-sm"
                  >
                    Flip Tiles ({selectedSum}/{diceSum})
                  </button>
                )}
              </div>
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
          Scores (Lowest Wins)
        </h2>
        <ul className="divide-y divide-[#E4E0D8] dark:divide-[#2E3340]">
          {state.playerOrder.map((pid) => {
            const done = state.results[pid] !== undefined;
            return (
              <li key={pid} className="py-3 flex items-center justify-between gap-3">
                <span className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] truncate">
                  {playerName(pid)}
                  {pid === youId ? ' (You)' : ''}
                </span>
                <span className="font-mono-tabular text-base font-bold text-[#18181B] dark:text-[#F4F4F6]">
                  {done
                    ? state.results[pid] === 0
                      ? '0 (Shut!)'
                      : state.results[pid]
                    : '—'}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
