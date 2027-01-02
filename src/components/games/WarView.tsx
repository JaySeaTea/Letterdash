import { RotateCcw, Swords, Trophy } from 'lucide-react';
import { formatCardRank, getSuitSymbol, isRedSuit } from '../../games/war/rules';
import type { HubPlayer, PlayingCard, WarState } from '../../hub/types';

interface WarViewProps {
  state: WarState;
  players: HubPlayer[];
  youId: string;
  isAdmin: boolean;
  onAction: (action: string, payload?: Record<string, unknown>) => void;
}

function PlayingCardFace({
  card,
  ready,
  eliminated = false,
  highlight = 'none',
  compact = false,
}: {
  card: PlayingCard | null;
  ready?: boolean;
  eliminated?: boolean;
  highlight?: 'none' | 'winner' | 'war';
  compact?: boolean;
}) {
  const sizeClass = compact
    ? 'w-24 h-34 sm:w-28 sm:h-40 rounded-xl p-2'
    : 'w-28 h-40 sm:w-32 sm:h-44 rounded-2xl p-3';

  if (!card) {
    return (
      <div
        className={`${sizeClass} border-2 flex flex-col items-center justify-center transition-colors ${
          eliminated
            ? 'bg-[#EFECE6]/50 dark:bg-[#171A21] border-dashed border-[#D6D3D1] dark:border-[#2E3340] text-[#A8A29E] dark:text-[#4B5563]'
            : ready
              ? 'bg-[#1D4ED8] dark:bg-[#2563EB] border-[#1E40AF] dark:border-[#60A5FA] text-white'
              : 'bg-[#F7F5F0] dark:bg-[#232730] border-dashed border-[#C8C2B8] dark:border-[#3A4152] text-[#78716C] dark:text-[#6B7280]'
        }`}
      >
        <span className="text-xs font-bold uppercase tracking-wider">
          {eliminated ? 'Out' : ready ? 'Ready' : 'Flip'}
        </span>
      </div>
    );
  }

  const red = isRedSuit(card.suit);
  const rank = formatCardRank(card.rank);
  const symbol = getSuitSymbol(card.suit);
  const ringClass =
    highlight === 'winner'
      ? 'border-[#047857] dark:border-[#34D399] ring-2 ring-[#047857]/30 dark:ring-[#34D399]/30'
      : highlight === 'war'
        ? 'border-[#B45309] dark:border-[#FBBF24] ring-2 ring-[#B45309]/35 dark:ring-[#FBBF24]/35'
        : 'border-[#D6D3D1] dark:border-[#3A4152]';

  return (
    <div
      className={`${sizeClass} border-2 ${ringClass} bg-white shadow-md flex flex-col justify-between select-none transition-all`}
    >
      <div
        className={`text-left font-display ${compact ? 'text-lg' : 'text-xl'} font-extrabold leading-none ${
          red ? 'text-[#B91C1C]' : 'text-[#18181B]'
        }`}
      >
        {rank}
        <span className="block text-sm leading-none">{symbol}</span>
      </div>
      <div
        className={`text-center ${compact ? 'text-3xl' : 'text-4xl'} font-bold leading-none ${
          red ? 'text-[#B91C1C]' : 'text-[#18181B]'
        }`}
      >
        {symbol}
      </div>
      <div
        className={`text-right font-display ${compact ? 'text-lg' : 'text-xl'} font-extrabold leading-none rotate-180 ${
          red ? 'text-[#B91C1C]' : 'text-[#18181B]'
        }`}
      >
        {rank}
        <span className="block text-sm leading-none">{symbol}</span>
      </div>
    </div>
  );
}

export function WarView({
  state,
  players,
  youId,
  isAdmin,
  onAction,
}: WarViewProps) {
  const playerName = (id: string | null) =>
    players.find((p) => p.id === id)?.name ?? 'Open Seat';
  const isSeated = state.seatIds.includes(youId);
  const isEliminated = state.eliminatedIds.includes(youId);
  const isWarRound = state.warContenderIds.length > 0;
  const mustFlip =
    state.phase === 'PLAYING' &&
    isSeated &&
    !isEliminated &&
    (!isWarRound || state.warContenderIds.includes(youId));
  const myReady = Boolean(state.ready[youId]);
  const inQueue = state.queue.includes(youId);
  const hasOpenSeat = state.seatIds.length < state.maxSeats;
  const seatCount = Math.max(2, state.seatIds.length);

  const arenaGridClass =
    seatCount <= 2
      ? 'grid-cols-2'
      : seatCount === 3
        ? 'grid-cols-2 sm:grid-cols-3'
        : 'grid-cols-2 sm:grid-cols-4';
  const compactCards = seatCount >= 3;

  // Fill visual slots up to maxSeats in LOBBY when fewer than 4 are seated
  const displayedSeats: Array<string | null> = [...state.seatIds];
  if (state.phase === 'LOBBY' && displayedSeats.length < 2) {
    while (displayedSeats.length < 2) displayedSeats.push(null);
  }

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/icons/war.svg"
              alt="War icon"
              className="w-11 h-11 rounded-xl shadow-sm ring-1 ring-black/5 dark:ring-white/10 shrink-0"
            />
            <div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-[#18181B] dark:text-[#F4F4F6] leading-tight">
                War
              </h1>
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3]">
                52-card battle for 2–{state.maxSeats} players · Extra guests join the queue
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
            state.battle.outcome === 'war'
              ? 'bg-[#B45309]/[0.08] dark:bg-[#F59E0B]/15 border-[#B45309]/25 dark:border-[#FBBF24]/30 text-[#B45309] dark:text-[#FBBF24]'
              : 'bg-[#F7F5F0] dark:bg-[#232730] border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6]'
          }`}
        >
          {state.lastEvent}
        </p>

        {/* Battle Arena (2–4 seats) */}
        <div
          className={`grid ${arenaGridClass} gap-3 sm:gap-4 py-5 px-3 rounded-2xl bg-[#F7F5F0] dark:bg-[#111318] border border-[#E4E0D8] dark:border-[#2E3340] text-center`}
        >
          {displayedSeats.map((pid, idx) => {
            const card = pid ? state.battle.cards[pid] ?? null : null;
            const out = Boolean(pid && state.eliminatedIds.includes(pid));
            const inWar = Boolean(pid && state.warContenderIds.includes(pid));
            const isRoundWinner = Boolean(
              pid && state.battle.outcome === 'round_win' && state.battle.roundWinnerId === pid
            );
            const seatReady = Boolean(pid && state.phase === 'PLAYING' && state.ready[pid]);
            const count = pid ? state.counts[pid] ?? 0 : 0;

            return (
              <div
                key={pid ?? `open-${idx}`}
                className={`flex flex-col items-center gap-2.5 ${out ? 'opacity-50' : ''}`}
              >
                <div className="min-w-0 max-w-full px-1">
                  <p className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F6] truncate">
                    {pid ? playerName(pid) : 'Open Seat'}
                    {pid === youId ? ' (You)' : ''}
                  </p>
                  <p className="font-mono-tabular text-xs text-[#57534E] dark:text-[#A1A6B3]">
                    {state.phase === 'LOBBY'
                      ? `Seat ${idx + 1}`
                      : out
                        ? '0 cards · Out'
                        : `${count} card${count === 1 ? '' : 's'}`}
                  </p>
                </div>
                <PlayingCardFace
                  card={card}
                  ready={seatReady}
                  eliminated={out}
                  compact={compactCards}
                  highlight={isRoundWinner ? 'winner' : inWar ? 'war' : 'none'}
                />
              </div>
            );
          })}
        </div>

        {state.phase === 'PLAYING' && state.battle.potCount > 0 && (
          <p className="text-center font-mono-tabular text-xs font-bold text-[#B45309] dark:text-[#FBBF24]">
            WAR pot: {state.battle.potCount} cards at stake
          </p>
        )}

        {state.phase === 'LOBBY' && (
          <div className="flex flex-wrap gap-2.5">
            {isAdmin && (
              <button
                type="button"
                disabled={state.seatIds.length < 2}
                onClick={() => onAction('start')}
                className="flex-1 min-h-[50px] px-4 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#E4E0D8] dark:disabled:bg-[#2E3340] disabled:text-[#78716C] text-white font-bold text-base inline-flex items-center justify-center gap-2"
              >
                <Swords className="w-4 h-4" aria-hidden="true" />
                <span>
                  Deal & Start ({state.seatIds.length}/{state.maxSeats} seated)
                </span>
              </button>
            )}
            {!isSeated && hasOpenSeat && (
              <button
                type="button"
                onClick={() => onAction('take_open_seat')}
                className="min-h-[50px] px-5 rounded-xl bg-[#047857] hover:bg-[#065F46] text-white font-bold text-sm"
              >
                Take Open Seat
              </button>
            )}
            {!isAdmin && isSeated && (
              <p className="w-full text-sm text-center text-[#57534E] dark:text-[#A1A6B3]">
                Waiting for the host to deal the deck…
              </p>
            )}
          </div>
        )}

        {state.phase === 'PLAYING' && (
          <div>
            {mustFlip ? (
              <button
                type="button"
                disabled={myReady}
                onClick={() => onAction('flip')}
                className="w-full min-h-[52px] rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:bg-[#047857] text-white font-bold text-base inline-flex items-center justify-center gap-2"
              >
                <Swords className="w-4 h-4" aria-hidden="true" />
                <span>
                  {myReady
                    ? 'Waiting for other players…'
                    : isWarRound
                      ? 'Flip for WAR!'
                      : 'Flip Top Card'}
                </span>
              </button>
            ) : (
              <p className="text-sm text-center text-[#57534E] dark:text-[#A1A6B3]">
                {isEliminated
                  ? `You’re out · Spectating round ${state.roundCount} (${state.warCount} wars)`
                  : isWarRound
                    ? 'Watching the tied players battle in WAR…'
                    : `Spectating match · Round ${state.roundCount} (${state.warCount} wars)`}
              </p>
            )}
          </div>
        )}

        {state.phase === 'FINISHED' && (
          <div className="space-y-4 text-center py-2">
            <Trophy className="w-10 h-10 text-[#B45309] dark:text-[#FBBF24] mx-auto" aria-hidden="true" />
            <p className="font-display text-2xl font-extrabold text-[#18181B] dark:text-[#F4F4F6]">
              {playerName(state.winnerId)} wins War!
            </p>
            {isAdmin && (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onAction('start')}
                  className="min-h-[48px] px-5 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] text-white font-bold text-sm"
                >
                  Rematch
                </button>
                {state.queue.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onAction('rotate_challenger')}
                    className="min-h-[48px] px-5 rounded-xl bg-[#047857] hover:bg-[#065F46] text-white font-bold text-sm"
                  >
                    Next Challenger ({playerName(state.queue[0])})
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E4E0D8] dark:border-[#2E3340]">
          <h2 className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F6]">
            Challenger Queue
          </h2>
          {!isSeated && (
            <button
              type="button"
              onClick={() => onAction(inQueue ? 'leave_queue' : 'join_queue')}
              className="min-h-[36px] px-3 rounded-lg border border-[#E4E0D8] dark:border-[#2E3340] text-xs font-semibold text-[#18181B] dark:text-[#F4F4F6] hover:bg-[#F7F5F0] dark:hover:bg-[#232730]"
            >
              {inQueue ? 'Leave Queue' : 'Join Queue'}
            </button>
          )}
        </div>
        {state.queue.length === 0 ? (
          <p className="text-xs text-[#57534E] dark:text-[#A1A6B3]">
            No spectators waiting right now.
          </p>
        ) : (
          <ol className="space-y-1.5 text-sm">
            {state.queue.map((pid, idx) => (
              <li
                key={pid}
                className="flex items-center gap-2 text-[#18181B] dark:text-[#F4F4F6]"
              >
                <span className="font-mono-tabular text-xs font-bold text-[#57534E] dark:text-[#A1A6B3] w-5">
                  #{idx + 1}
                </span>
                <span className="font-semibold">{playerName(pid)}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
