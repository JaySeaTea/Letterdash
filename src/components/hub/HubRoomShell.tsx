import type { ReactNode } from 'react';
import { Users } from 'lucide-react';
import { getGameCatalogEntry, type GameType, type HubRoomSnapshot } from '../../hub/types';
import { QrCodeCard } from '../QrCodeCard';
import { GameSwitcher } from './GameSwitcher';

interface HubRoomShellProps {
  hub: HubRoomSnapshot;
  youId: string;
  onSelectGame: (gameType: GameType) => void;
  children: ReactNode;
  showSidebarOnPlaying?: boolean;
}

export function HubRoomShell({
  hub,
  youId,
  onSelectGame,
  children,
}: HubRoomShellProps) {
  const isAdmin = hub.adminId === youId;
  const connectedCount = hub.players.filter((p) => p.connected).length;

  return (
    <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-5">{children}</div>

        <aside className="lg:col-span-4 space-y-5">
          <GameSwitcher
            activeGameType={hub.gameType}
            isAdmin={isAdmin}
            onSelectGame={onSelectGame}
            compact
          />

          <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#E4E0D8] dark:border-[#2E3340]">
              <h2 className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F6] inline-flex items-center gap-2">
                <Users className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
                <span>Players</span>
              </h2>
              <span className="text-xs font-medium text-[#57534E] dark:text-[#A1A6B3] tabular-nums">
                {connectedCount} active · {hub.players.length} joined
              </span>
            </div>

            <ul className="divide-y divide-[#E4E0D8] dark:divide-[#2E3340]" data-testid="player-roster">
              {hub.players.map((player, idx) => (
                <li
                  key={player.id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-[#F7F5F0] dark:bg-[#232730] border border-[#E4E0D8] dark:border-[#2E3340] font-mono-tabular text-[11px] font-bold text-[#57534E] dark:text-[#A1A6B3] flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    <span className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] truncate">
                      {player.name}
                      {player.id === youId && (
                        <span className="text-[#57534E] dark:text-[#A1A6B3] font-normal">
                          {' '}
                          (You)
                        </span>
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
          </section>

          <QrCodeCard
            roomCode={hub.code}
            iconSrc={getGameCatalogEntry(hub.gameType).icon}
          />
        </aside>
      </div>
    </main>
  );
}
