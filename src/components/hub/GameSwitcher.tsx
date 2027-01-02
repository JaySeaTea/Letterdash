import { GAME_CATALOG, type GameType } from '../../hub/types';

interface GameSwitcherProps {
  activeGameType: GameType;
  isAdmin: boolean;
  onSelectGame: (gameType: GameType) => void;
  compact?: boolean;
}

export function GameSwitcher({
  activeGameType,
  isAdmin,
  onSelectGame,
  compact = false,
}: GameSwitcherProps) {
  return (
    <section
      aria-label="Switch game in room"
      className={`bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl ${
        compact ? 'p-4' : 'p-5'
      } space-y-3`}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F6]">
            Room Game
          </h2>
          <p className="text-xs text-[#57534E] dark:text-[#A1A6B3]">
            {isAdmin
              ? 'Switch anytime — everyone keeps their seat and room code.'
              : 'Only the host can switch the room’s active game.'}
          </p>
        </div>
      </div>

      <div
        className={`grid gap-2 ${
          compact ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2 sm:grid-cols-3'
        }`}
      >
        {GAME_CATALOG.map((game) => {
          const isActive = game.id === activeGameType;
          return (
            <button
              key={game.id}
              type="button"
              disabled={!isAdmin || isActive}
              aria-pressed={isActive}
              onClick={() => onSelectGame(game.id)}
              className={`min-h-[48px] px-2.5 py-2 rounded-xl border text-left transition-colors flex items-center gap-2.5 ${
                isActive
                  ? 'bg-[#1D4ED8] dark:bg-[#2563EB] border-[#1D4ED8] dark:border-[#2563EB] text-white'
                  : isAdmin
                    ? 'bg-[#F7F5F0] dark:bg-[#232730] border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6] hover:border-[#1D4ED8] dark:hover:border-[#60A5FA]'
                    : 'bg-[#F7F5F0]/60 dark:bg-[#232730]/60 border-[#E4E0D8] dark:border-[#2E3340] text-[#78716C] dark:text-[#6B7280] cursor-not-allowed'
              }`}
            >
              <img
                src={game.icon}
                alt=""
                aria-hidden="true"
                className={`w-8 h-8 rounded-lg shrink-0 ring-1 ${
                  isActive ? 'ring-white/25' : 'ring-black/5 dark:ring-white/10'
                } ${!isAdmin && !isActive ? 'opacity-65' : ''}`}
              />
              <span className="min-w-0">
                <span className="block text-xs font-bold leading-tight truncate">
                  {game.shortName}
                </span>
                <span
                  className={`block text-[11px] leading-tight mt-0.5 truncate ${
                    isActive ? 'text-white/85' : 'text-[#57534E] dark:text-[#A1A6B3]'
                  }`}
                >
                  {game.category === 'word'
                    ? 'Word'
                    : game.category === 'cards'
                      ? 'Cards'
                      : 'Dice'}{' '}
                  · {game.minPlayers}–{game.maxPlayers}p
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
