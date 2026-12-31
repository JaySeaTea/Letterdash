import { useEffect } from 'react';
import { Award, RotateCcw, Trophy } from 'lucide-react';
import { computeRankings } from '../game/rules';
import type { CategoryPack, RoomSnapshot } from '../game/types';
import { useTwoTapConfirm } from '../hooks/useTwoTapConfirm';
import { soundEngine } from '../utils/audio';
import { triggerHaptic } from '../utils/haptics';
import { AdminSetupPanel } from './AdminSetupPanel';
import { LetterDie } from './LetterDie';

interface LeaderboardViewProps {
  room: RoomSnapshot;
  youId: string;
  customPacks: CategoryPack[];
  onUpdateSettings: (patch: Partial<RoomSnapshot['settings']>) => void;
  onRollLetter: () => void;
  onStartRound: () => void;
  onOpenCustomPacks: () => void;
  onPlayAgain: () => void;
  onLeaveRoom: () => void;
}

export function LeaderboardView({
  room,
  youId,
  customPacks,
  onUpdateSettings,
  onRollLetter,
  onStartRound,
  onOpenCustomPacks,
  onPlayAgain,
  onLeaveRoom,
}: LeaderboardViewProps) {
  const isFinal = room.phase === 'FINAL_LEADERBOARD';
  const isAdmin = room.adminId === youId;
  const adminPlayer = room.players.find((p) => p.id === room.adminId);
  const rankings = computeRankings(room.players, false);
  const winners = rankings.filter((r) => r.rank === 1);
  const resetConfirm = useTwoTapConfirm(() => {
    triggerHaptic('light');
    onPlayAgain();
  }, 3500);

  useEffect(() => {
    if (isFinal) {
      soundEngine.playVictory();
    }
  }, [isFinal]);

  if (isFinal) {
    const podium = rankings.slice(0, 3);
    return (
      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
        {/* Winner Hero */}
        <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-6 sm:p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#B45309]/12 dark:bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FBBF24] flex items-center justify-center mx-auto">
            <Trophy className="w-7 h-7" aria-hidden="true" />
          </div>
          <p className="text-sm font-semibold text-[#57534E] dark:text-[#A1A6B3] tabular-nums">
            Final Standings · {room.roundHistory.length}{' '}
            {room.roundHistory.length === 1 ? 'Round' : 'Rounds'} Played
          </p>
          <h1
            data-testid="winner-headline"
            className="font-display text-3xl sm:text-5xl font-extrabold text-[#18181B] dark:text-[#F4F4F6]"
            style={{ textWrap: 'balance' }}
          >
            {winners.length === 1
              ? `${winners[0].player.name} wins!`
              : winners.length > 1
                ? `Tie: ${winners.map((w) => w.player.name).join(' & ')}!`
                : 'Game Complete'}
          </h1>
          {winners[0] && (
            <p className="font-mono-tabular text-xl font-bold text-[#1D4ED8] dark:text-[#60A5FA]">
              {winners[0].player.totalScore}{' '}
              {winners[0].player.totalScore === 1 ? 'point' : 'points'}
            </p>
          )}

          {/* Top 3 Podium Cards */}
          {podium.length > 1 && (
            <div
              className={`grid grid-cols-1 gap-3 pt-6 mx-auto ${
                podium.length === 2
                  ? 'sm:grid-cols-2 max-w-md'
                  : 'sm:grid-cols-3 max-w-2xl'
              }`}
            >
              {podium.map((entry) => (
                <div
                  key={entry.player.id}
                  className={`p-4 rounded-xl border ${
                    entry.rank === 1
                      ? 'bg-[#B45309]/[0.06] dark:bg-[#F59E0B]/10 border-[#B45309]/35 dark:border-[#FBBF24]/40'
                      : 'bg-[#F7F5F0] dark:bg-[#232730] border-[#E4E0D8] dark:border-[#2E3340]'
                  }`}
                >
                  <p className="text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3] inline-flex items-center gap-1">
                    {entry.rank === 1 && (
                      <Award className="w-3.5 h-3.5 text-[#B45309] dark:text-[#FBBF24]" aria-hidden="true" />
                    )}
                    Rank #{entry.rank}
                    {entry.isTied ? ' (Tie)' : ''}
                  </p>
                  <p className="font-display text-lg font-bold text-[#18181B] dark:text-[#F4F4F6] mt-1 truncate">
                    {entry.player.name}
                  </p>
                  <p className="font-mono-tabular text-2xl font-extrabold text-[#18181B] dark:text-[#F4F4F6] mt-0.5">
                    {entry.player.totalScore}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-center gap-3 pt-5">
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  resetConfirm.trigger();
                }}
                className={`min-h-[48px] px-6 py-2.5 rounded-xl text-white text-sm font-bold inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
                  resetConfirm.armed
                    ? 'bg-[#B91C1C] hover:bg-[#991B1B] dark:bg-[#DC2626] dark:hover:bg-[#B91C1C]'
                    : 'bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8]'
                }`}
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>{resetConfirm.armed ? 'Tap again to reset' : 'Play Again'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onLeaveRoom}
              className="min-h-[48px] px-5 py-2.5 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#232730] hover:bg-[#F7F5F0] dark:hover:bg-[#2B303B] text-[#18181B] dark:text-[#F4F4F6] text-sm font-semibold transition-colors whitespace-nowrap"
            >
              Leave Room
            </button>
          </div>
        </section>

        {/* Round-by-Round Breakdown Table */}
        <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E0D8] dark:border-[#2E3340]">
            <h2 className="font-display text-lg font-bold text-[#18181B] dark:text-[#F4F4F6]">
              Score Breakdown
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#F7F5F0] dark:bg-[#232730] border-b border-[#E4E0D8] dark:border-[#2E3340] text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3]">
                  <th className="py-3 px-4 whitespace-nowrap">Rank</th>
                  <th className="py-3 px-4 whitespace-nowrap">Player</th>
                  {room.roundHistory.map((r) => (
                    <th
                      key={r.roundNumber}
                      className="py-3 px-3 text-right whitespace-nowrap font-mono-tabular"
                    >
                      R{r.roundNumber} ({r.letter})
                    </th>
                  ))}
                  <th className="py-3 px-4 text-right whitespace-nowrap">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E0D8] dark:divide-[#2E3340] text-sm">
                {rankings.map((entry) => (
                  <tr key={entry.player.id}>
                    <td className="py-3.5 px-4 font-mono-tabular font-bold text-[#57534E] dark:text-[#A1A6B3]">
                      #{entry.rank}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-[#18181B] dark:text-[#F4F4F6] whitespace-nowrap">
                      {entry.player.name}
                      {entry.player.id === youId && (
                        <span className="text-[#57534E] dark:text-[#A1A6B3] font-normal"> (You)</span>
                      )}
                    </td>
                    {room.roundHistory.map((r) => (
                      <td
                        key={r.roundNumber}
                        className="py-3.5 px-3 text-right font-mono-tabular text-[#57534E] dark:text-[#A1A6B3]"
                      >
                        {r.scoresByPlayer[entry.player.id] ?? 0}
                      </td>
                    ))}
                    <td className="py-3.5 px-4 text-right font-mono-tabular font-extrabold text-[#18181B] dark:text-[#F4F4F6]">
                      {entry.player.totalScore}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    );
  }

  // Between-Round Leaderboard + Next Round Setup
  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E0D8] dark:border-[#2E3340]">
            <p className="text-xs font-semibold text-[#57534E] dark:text-[#A1A6B3] tabular-nums">
              After Round {room.currentRound} of {room.settings.totalRounds}
            </p>
            <h1 className="font-display text-2xl font-bold text-[#18181B] dark:text-[#F4F4F6] mt-0.5">
              Leaderboard
            </h1>
          </div>

          <ul className="divide-y divide-[#E4E0D8] dark:divide-[#2E3340]" data-testid="leaderboard-list">
            {rankings.map((entry) => (
              <li
                key={entry.player.id}
                className="px-5 py-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-8 h-8 rounded-lg font-mono-tabular text-sm font-bold flex items-center justify-center shrink-0 ${
                      entry.rank === 1
                        ? 'bg-[#B45309]/12 dark:bg-[#F59E0B]/15 text-[#B45309] dark:text-[#FBBF24]'
                        : 'bg-[#F7F5F0] dark:bg-[#232730] text-[#57534E] dark:text-[#A1A6B3]'
                    }`}
                  >
                    {entry.rank}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F6] truncate">
                      {entry.player.name}
                      {entry.player.id === youId && (
                        <span className="text-[#57534E] dark:text-[#A1A6B3] font-normal"> (You)</span>
                      )}
                    </p>
                    <p className="text-xs font-mono-tabular text-[#047857] dark:text-[#34D399] font-medium">
                      +{entry.player.roundTotal} this round
                    </p>
                  </div>
                </div>
                <p className="font-mono-tabular text-xl font-extrabold text-[#18181B] dark:text-[#F4F4F6] shrink-0">
                  {entry.player.totalScore}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <div className="lg:col-span-7">
          {isAdmin ? (
            <AdminSetupPanel
              room={room}
              customPacks={customPacks}
              onUpdateSettings={onUpdateSettings}
              onRollLetter={onRollLetter}
              onStartRound={onStartRound}
              onOpenCustomPacks={onOpenCustomPacks}
              heading={`Set Up Round ${room.currentRound + 1}`}
            />
          ) : (
            <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row items-center gap-6">
              <LetterDie
                letter={room.rolledLetter}
                rollId={room.rollId}
                size="lg"
              />
              <div className="text-center sm:text-left space-y-1.5">
                <h2 className="font-display text-2xl font-bold text-[#18181B] dark:text-[#F4F4F6]">
                  Next round coming up
                </h2>
                <p className="text-sm text-[#57534E] dark:text-[#A1A6B3]">
                  Waiting for{' '}
                  <span className="font-semibold text-[#18181B] dark:text-[#F4F4F6]">
                    {adminPlayer?.name ?? 'the admin'}
                  </span>{' '}
                  to roll the next letter and start Round {room.currentRound + 1}.
                </p>
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
