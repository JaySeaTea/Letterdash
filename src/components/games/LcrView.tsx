import { Dices, RotateCcw, Trophy } from 'lucide-react';
import type { HubPlayer, LcrFace, LcrState } from '../../hub/types';

interface LcrViewProps {
  state: LcrState;
  players: HubPlayer[];
  youId: string;
  isAdmin: boolean;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
}

function faceLabel(face: LcrFace): string {
  return face === 'DOT' ? '•' : face;
}

function faceStyle(face: LcrFace): string {
  if (face === 'C') {
    return 'bg-[#B45309] dark:bg-[#D97706] border-[#92400E] dark:border-[#F59E0B] text-white';
  }
  if (face === 'L' || face === 'R') {
    return 'bg-[#1D4ED8] dark:bg-[#2563EB] border-[#1E40AF] dark:border-[#60A5FA] text-white';
  }
  return 'bg-white dark:bg-[#232730] border-[#D6D3D1] dark:border-[#3A4152] text-[#18181B] dark:text-[#F4F4F6]';
}

export function LcrView({
  state,
  players,
  youId,
  isAdmin,
  onAction,
}: LcrViewProps) {
  const activeId = state.playerOrder[state.currentPlayerIndex];
  const isMyTurn = state.phase === 'PLAYING' && activeId === youId;
  const playerName = (id: string) => players.find((p) => p.id === id)?.name ?? 'Player';
  const activeName = activeId ? playerName(activeId) : 'Player';
  const hasEnoughPlayers = state.playerOrder.length >= 3;

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/icons/lcr.svg"
              alt="LCR icon"
              className="w-11 h-11 rounded-xl shadow-sm ring-1 ring-black/5 dark:ring-white/10 shrink-0"
            />
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#18181B] dark:text-[#F4F4F6] leading-tight">
                Left Center Right
              </h1>
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3]">
                3+ players · Roll up to 3 dice. Last player with chips wins the center pot.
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
          <div className="space-y-3">
            {!hasEnoughPlayers && (
              <p className="text-sm font-medium text-[#B45309] dark:text-[#FBBF24] text-center">
                Invite {3 - state.playerOrder.length} more player
                {3 - state.playerOrder.length === 1 ? '' : 's'} to start LCR.
              </p>
            )}
            {isAdmin ? (
              <button
                type="button"
                disabled={!hasEnoughPlayers}
                onClick={() => onAction('start')}
                className="w-full min-h-[50px] rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#E4E0D8] dark:disabled:bg-[#2E3340] disabled:text-[#78716C] text-white font-bold text-base inline-flex items-center justify-center gap-2"
              >
                <Dices className="w-4 h-4" aria-hidden="true" />
                <span>Start LCR</span>
              </button>
            ) : (
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3] text-center">
                Waiting for the host to start LCR…
              </p>
            )}
          </div>
        )}

        {state.phase === 'PLAYING' && (
          <div className="space-y-5">
            <div className="flex flex-col items-center justify-center gap-3 py-5 rounded-2xl bg-[#F7F5F0] dark:bg-[#111318] border border-[#E4E0D8] dark:border-[#2E3340]">
              <div className="text-center">
                <p className="text-xs font-semibold uppercase tracking-wider text-[#57534E] dark:text-[#A1A6B3]">
                  Center Pot
                </p>
                <p className="font-mono-tabular text-4xl font-extrabold text-[#B45309] dark:text-[#FBBF24] mt-0.5">
                  {state.pot}
                </p>
              </div>

              {state.lastRoll.length > 0 && (
                <div className="flex items-center gap-3 pt-2">
                  {state.lastRoll.map((face, idx) => (
                    <div
                      key={idx}
                      className={`w-14 h-14 rounded-2xl border-2 font-display text-2xl font-extrabold flex items-center justify-center shadow-sm ${faceStyle(face)}`}
                    >
                      {faceLabel(face)}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isMyTurn ? (
              <button
                type="button"
                onClick={() => onAction('roll')}
                className="w-full min-h-[52px] rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-base inline-flex items-center justify-center gap-2"
              >
                <Dices className="w-4 h-4" aria-hidden="true" />
                <span>
                  Roll {Math.min(3, state.chips[activeId] ?? 0)}{' '}
                  {Math.min(3, state.chips[activeId] ?? 0) === 1 ? 'Die' : 'Dice'}
                </span>
              </button>
            ) : (
              <p className="text-sm text-center text-[#57534E] dark:text-[#A1A6B3]">
                Waiting for {activeName} to roll…
              </p>
            )}
          </div>
        )}

        {state.phase === 'FINISHED' && (
          <div className="space-y-4 text-center py-3">
            <Trophy className="w-10 h-10 text-[#B45309] dark:text-[#FBBF24] mx-auto" aria-hidden="true" />
            <p className="font-display text-2xl font-extrabold text-[#18181B] dark:text-[#F4F4F6]">
              {state.winnerId ? `${playerName(state.winnerId)} takes the pot!` : 'Game over!'}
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
          Table Chips
        </h2>
        <ul className="divide-y divide-[#E4E0D8] dark:divide-[#2E3340]">
          {state.playerOrder.map((pid) => {
            const count = state.chips[pid] ?? 0;
            const isCurrent = state.phase === 'PLAYING' && pid === activeId;
            return (
              <li
                key={pid}
                className={`py-3 flex items-center justify-between gap-3 ${
                  count === 0 ? 'opacity-50' : ''
                }`}
              >
                <span
                  className={`text-sm font-semibold truncate ${
                    isCurrent
                      ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                      : 'text-[#18181B] dark:text-[#F4F4F6]'
                  }`}
                >
                  {playerName(pid)}
                  {pid === youId ? ' (You)' : ''}
                </span>
                <span className="font-mono-tabular text-lg font-bold text-[#18181B] dark:text-[#F4F4F6]">
                  {count} chip{count === 1 ? '' : 's'}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
