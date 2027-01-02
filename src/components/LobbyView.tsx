import { Users } from 'lucide-react';
import type { CategoryPack, RoomSnapshot } from '../game/types';
import type { GameType } from '../hub/types';
import { AdminSetupPanel } from './AdminSetupPanel';
import { GameSwitcher } from './hub/GameSwitcher';
import { LetterDie } from './LetterDie';
import { QrCodeCard } from './QrCodeCard';

interface LobbyViewProps {
  room: RoomSnapshot;
  youId: string;
  customPacks: CategoryPack[];
  onUpdateSettings: (patch: Partial<RoomSnapshot['settings']>) => void;
  onRollLetter: () => void;
  onStartRound: () => void;
  onOpenCustomPacks: () => void;
  activeGameType?: GameType;
  onSelectGame?: (gameType: GameType) => void;
}

export function LobbyView({
  room,
  youId,
  customPacks,
  onUpdateSettings,
  onRollLetter,
  onStartRound,
  onOpenCustomPacks,
  activeGameType = 'letterdash',
  onSelectGame,
}: LobbyViewProps) {
  const isAdmin = room.adminId === youId;
  const adminPlayer = room.players.find((p) => p.id === room.adminId);
  const connectedCount = room.players.filter((p) => p.connected).length;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left column: QR code + Game Switcher + Active Players */}
        <div className="lg:col-span-5 space-y-5">
          <QrCodeCard roomCode={room.code} iconSrc="/icons/letterdash.svg" />

          {onSelectGame && (
            <GameSwitcher
              activeGameType={activeGameType}
              isAdmin={isAdmin}
              onSelectGame={onSelectGame}
              compact
            />
          )}

          <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E4E0D8] dark:border-[#2E3340]">
              <h2 className="text-base font-bold text-[#18181B] dark:text-[#F4F4F6] inline-flex items-center gap-2">
                <Users className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
                <span>Players</span>
              </h2>
              <span className="text-xs font-medium text-[#57534E] dark:text-[#A1A6B3] tabular-nums">
                {connectedCount} active · {room.players.length} joined
              </span>
            </div>

            {room.players.length === 0 ? (
              <p className="text-sm text-[#57534E] dark:text-[#A1A6B3] py-4 text-center">
                Waiting for players to scan the QR code…
              </p>
            ) : (
              <ul className="divide-y divide-[#E4E0D8] dark:divide-[#2E3340]" data-testid="player-roster">
                {room.players.map((player, index) => (
                  <li
                    key={player.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-[#F7F5F0] dark:bg-[#232730] border border-[#E4E0D8] dark:border-[#2E3340] font-mono-tabular text-xs font-bold text-[#57534E] dark:text-[#A1A6B3] flex items-center justify-center shrink-0">
                        {index + 1}
                      </span>
                      <span className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] truncate">
                        {player.name}
                        {player.id === youId && (
                          <span className="text-[#57534E] dark:text-[#A1A6B3] font-normal"> (You)</span>
                        )}
                      </span>
                    </div>
                    <span className="text-xs text-[#57534E] dark:text-[#A1A6B3] shrink-0">
                      {[
                        player.isAdmin ? 'Admin' : null,
                        !player.connected ? 'Offline' : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right column: Admin Setup OR Waiting Card */}
        <div className="lg:col-span-7">
          {isAdmin ? (
            <AdminSetupPanel
              room={room}
              customPacks={customPacks}
              onUpdateSettings={onUpdateSettings}
              onRollLetter={onRollLetter}
              onStartRound={onStartRound}
              onOpenCustomPacks={onOpenCustomPacks}
              heading="Set Up the Game"
            />
          ) : (
            <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row items-center gap-6">
                <LetterDie
                  letter={room.rolledLetter}
                  rollId={room.rollId}
                  size="lg"
                />
                <div className="text-center sm:text-left space-y-1.5">
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#18181B] dark:text-[#F4F4F6]">
                    You’re in the game!
                  </h2>
                  <p className="text-sm text-[#57534E] dark:text-[#A1A6B3]">
                    Waiting for{' '}
                    <span className="font-semibold text-[#18181B] dark:text-[#F4F4F6]">
                      {adminPlayer?.name ?? 'the admin'}
                    </span>{' '}
                    to finish setting up and start Round {room.currentRound + 1}.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-[#E4E0D8] dark:border-[#2E3340]">
                <div>
                  <p className="text-xs text-[#57534E] dark:text-[#A1A6B3]">Timer</p>
                  <p className="font-mono-tabular text-lg font-bold text-[#18181B] dark:text-[#F4F4F6] mt-0.5">
                    {room.settings.timeLimitSec}s
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#57534E] dark:text-[#A1A6B3]">Rounds</p>
                  <p className="font-mono-tabular text-lg font-bold text-[#18181B] dark:text-[#F4F4F6] mt-0.5">
                    {room.settings.totalRounds}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#57534E] dark:text-[#A1A6B3]">Prompts</p>
                  <p className="font-mono-tabular text-lg font-bold text-[#18181B] dark:text-[#F4F4F6] mt-0.5">
                    {Math.min(
                      room.settings.categoryCount,
                      room.settings.categories.length
                    )}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#57534E] dark:text-[#A1A6B3]">Pack</p>
                  <p className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F6] mt-1 truncate">
                    {room.settings.activePackName}
                  </p>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
