import { useState } from 'react';
import { Dices, FolderPlus, Minus, Play, Plus } from 'lucide-react';
import { BUILTIN_PACKS } from '../game/categories';
import type { CategoryPack, RoomSnapshot } from '../game/types';
import { LetterDie } from './LetterDie';

interface AdminSetupPanelProps {
  room: RoomSnapshot;
  customPacks: CategoryPack[];
  onUpdateSettings: (patch: Partial<RoomSnapshot['settings']>) => void;
  onRollLetter: () => void;
  onStartRound: () => void;
  onOpenCustomPacks: () => void;
  heading?: string;
}

const TIME_PRESETS = [60, 90, 120, 150, 180];
const CATEGORY_COUNT_PRESETS = [6, 8, 10, 12];

export function AdminSetupPanel({
  room,
  customPacks,
  onUpdateSettings,
  onRollLetter,
  onStartRound,
  onOpenCustomPacks,
  heading = 'Round Setup',
}: AdminSetupPanelProps) {
  const [customTime, setCustomTime] = useState('');
  const allPacks = [...customPacks, ...BUILTIN_PACKS];
  const { settings } = room;
  const nextRoundNumber = room.currentRound + 1;

  const handleSelectPack = (pack: CategoryPack) => {
    onUpdateSettings({
      activePackId: pack.id,
      activePackName: pack.name,
      categories: pack.categories,
      categoryCount: Math.min(settings.categoryCount, pack.categories.length),
    });
  };

  const handleApplyCustomTime = () => {
    const parsed = Math.round(Number(customTime));
    if (Number.isFinite(parsed) && parsed >= 15 && parsed <= 600) {
      onUpdateSettings({ timeLimitSec: parsed });
      setCustomTime('');
    }
  };

  return (
    <section className="bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] rounded-2xl p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#18181B] dark:text-[#F4F4F6]">
            {heading}
          </h2>
          <p className="text-sm text-[#57534E] dark:text-[#A1A6B3] mt-0.5 tabular-nums">
            Configuring Round {nextRoundNumber} of {Math.max(settings.totalRounds, nextRoundNumber)}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="text-xs text-[#57534E] dark:text-[#A1A6B3] font-medium">You are Admin</p>
          <p className="text-xs text-[#1D4ED8] dark:text-[#60A5FA] font-semibold">Controls game flow</p>
        </div>
      </div>

      {/* Letter Die Roller */}
      <div className="p-3.5 rounded-xl bg-[#F7F5F0] dark:bg-[#232730] border border-[#E4E0D8] dark:border-[#2E3340] flex flex-col sm:flex-row items-center gap-4">
        <LetterDie letter={room.rolledLetter} rollId={room.rollId} size="md" />
        <div className="flex-1 text-center sm:text-left space-y-3">
          <div>
            <p className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6]">
              {room.rolledLetter
                ? `Round letter: ${room.rolledLetter}`
                : 'Roll the letter die'}
            </p>
            <p className="text-xs text-[#57534E] dark:text-[#A1A6B3] mt-0.5">
              {settings.includeAllLetters ? 'All 26 letters' : 'Classic 20-letter die'}
              {room.usedLetters.length > 0 &&
                ` · Used: ${room.usedLetters.join(', ')}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5">
            <button
              type="button"
              onClick={onRollLetter}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] hover:border-[#1D4ED8]/50 dark:hover:border-[#3B82F6]/60 hover:bg-[#1D4ED8]/5 dark:hover:bg-[#3B82F6]/10 text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Dices className="w-4 h-4 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
              <span>{room.rolledLetter ? 'Re-roll Letter' : 'Roll Letter'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ includeAllLetters: !settings.includeAllLetters })
              }
              aria-pressed={settings.includeAllLetters}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                settings.includeAllLetters
                  ? 'border-[#1D4ED8] dark:border-[#3B82F6] bg-[#1D4ED8]/10 dark:bg-[#3B82F6]/20 text-[#1D4ED8] dark:text-[#93C5FD]'
                  : 'border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#1A1D24] text-[#57534E] dark:text-[#A1A6B3] hover:text-[#18181B] dark:hover:text-[#F4F4F6]'
              }`}
            >
              {settings.includeAllLetters ? '26 Letters' : 'Classic 20'}
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateSettings({ avoidRepeatLetters: !settings.avoidRepeatLetters })
              }
              aria-pressed={settings.avoidRepeatLetters}
              className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap ${
                settings.avoidRepeatLetters
                  ? 'border-[#1D4ED8] dark:border-[#3B82F6] bg-[#1D4ED8]/10 dark:bg-[#3B82F6]/20 text-[#1D4ED8] dark:text-[#93C5FD]'
                  : 'border-[#E4E0D8] dark:border-[#2E3340] bg-white dark:bg-[#1A1D24] text-[#57534E] dark:text-[#A1A6B3] hover:text-[#18181B] dark:hover:text-[#F4F4F6]'
              }`}
            >
              No Repeats
            </button>
          </div>
        </div>
      </div>

      {/* Time Limit */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <label className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6]">
            Time Limit
          </label>
          <span className="font-mono-tabular text-sm font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
            {settings.timeLimitSec}s
            {settings.timeLimitSec > 90 && (
              <span className="text-xs font-sans font-normal text-[#57534E] dark:text-[#A1A6B3] ml-1.5">
                · 1-min alert on
              </span>
            )}
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {TIME_PRESETS.map((sec) => {
            const active = settings.timeLimitSec === sec;
            return (
              <button
                key={sec}
                type="button"
                onClick={() => onUpdateSettings({ timeLimitSec: sec })}
                className={`min-h-[44px] px-3.5 rounded-xl border text-sm font-semibold font-mono-tabular transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#18181B] dark:bg-[#F4F4F6] border-[#18181B] dark:border-[#F4F4F6] text-white dark:text-[#111318]'
                    : 'bg-[#F7F5F0] dark:bg-[#232730] border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6] hover:bg-[#EFECE6] dark:hover:bg-[#2B303B]'
                }`}
              >
                {sec}s
              </button>
            );
          })}
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={15}
              max={600}
              inputMode="numeric"
              value={customTime}
              onChange={(e) => setCustomTime(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleApplyCustomTime();
                }
              }}
              placeholder="Custom"
              aria-label="Custom time limit in seconds"
              className="w-24 min-h-[44px] px-3 rounded-xl border border-[#E4E0D8] dark:border-[#2E3340] bg-[#F7F5F0] dark:bg-[#232730] focus:bg-white dark:focus:bg-[#1A1D24] focus:border-[#1D4ED8] dark:focus:border-[#3B82F6] focus:outline-none text-sm font-mono-tabular text-[#18181B] dark:text-[#F4F4F6] placeholder:text-[#78716C] dark:placeholder:text-[#6B7280]"
            />
            {customTime && (
              <button
                type="button"
                onClick={handleApplyCustomTime}
                className="min-h-[44px] px-3 rounded-xl bg-[#EFECE6] dark:bg-[#2B303B] hover:bg-[#E4E0D8] dark:hover:bg-[#363C4A] text-xs font-semibold text-[#18181B] dark:text-[#F4F4F6] transition-colors whitespace-nowrap"
              >
                Set
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Rounds & Categories Count */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1 border-t border-[#E4E0D8] dark:border-[#2E3340]">
        <div className="space-y-2 pt-3">
          <span className="block text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6]">
            Total Rounds
          </span>
          <div className="inline-flex items-center gap-1.5 bg-[#F7F5F0] dark:bg-[#232730] border border-[#E4E0D8] dark:border-[#2E3340] rounded-xl p-1">
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  totalRounds: Math.max(Math.max(1, room.currentRound + 1), settings.totalRounds - 1),
                })
              }
              aria-label="Decrease total rounds"
              className="min-h-[40px] min-w-[40px] rounded-lg bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6] flex items-center justify-center hover:bg-[#EFECE6] dark:hover:bg-[#2B303B] transition-colors"
            >
              <Minus className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="w-12 text-center font-mono-tabular text-base font-bold text-[#18181B] dark:text-[#F4F4F6]">
              {settings.totalRounds}
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  totalRounds: Math.min(20, settings.totalRounds + 1),
                })
              }
              aria-label="Increase total rounds"
              className="min-h-[40px] min-w-[40px] rounded-lg bg-white dark:bg-[#1A1D24] border border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6] flex items-center justify-center hover:bg-[#EFECE6] dark:hover:bg-[#2B303B] transition-colors"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="space-y-2 pt-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6]">
              Categories per Round
            </span>
            <span className="text-xs font-mono-tabular font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
              {Math.min(settings.categoryCount, settings.categories.length)} active
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORY_COUNT_PRESETS.map((count) => {
              const disabled = count > settings.categories.length;
              const active = settings.categoryCount === count;
              return (
                <button
                  key={count}
                  type="button"
                  disabled={disabled}
                  onClick={() => onUpdateSettings({ categoryCount: count })}
                  className={`min-h-[42px] min-w-[44px] px-3 rounded-xl border text-sm font-semibold font-mono-tabular transition-colors ${
                    active
                      ? 'bg-[#18181B] dark:bg-[#F4F4F6] border-[#18181B] dark:border-[#F4F4F6] text-white dark:text-[#111318]'
                      : disabled
                        ? 'bg-[#F7F5F0] dark:bg-[#232730]/50 border-[#E4E0D8] dark:border-[#2E3340] text-[#A8A29E] dark:text-[#525866] cursor-not-allowed'
                        : 'bg-[#F7F5F0] dark:bg-[#232730] border-[#E4E0D8] dark:border-[#2E3340] text-[#18181B] dark:text-[#F4F4F6] hover:bg-[#EFECE6] dark:hover:bg-[#2B303B]'
                  }`}
                >
                  {count}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Category Pack Picker */}
      <div className="space-y-2.5 pt-3 border-t border-[#E4E0D8] dark:border-[#2E3340]">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6]">
            Category Pack
          </span>
          <button
            type="button"
            onClick={onOpenCustomPacks}
            className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#F7F5F0] dark:bg-[#232730] hover:bg-[#EFECE6] dark:hover:bg-[#2B303B] border border-[#E4E0D8] dark:border-[#2E3340] text-xs font-semibold text-[#18181B] dark:text-[#F4F4F6] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <FolderPlus className="w-3.5 h-3.5 text-[#1D4ED8] dark:text-[#60A5FA]" aria-hidden="true" />
            <span>Manage Custom Lists</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {allPacks.map((pack) => {
            const selected = settings.activePackId === pack.id;
            return (
              <button
                key={pack.id}
                type="button"
                onClick={() => handleSelectPack(pack)}
                className={`text-left px-3 py-2.5 rounded-xl border transition-colors min-h-[52px] ${
                  selected
                    ? 'border-[#1D4ED8] dark:border-[#3B82F6] bg-[#1D4ED8]/[0.06] dark:bg-[#3B82F6]/15'
                    : 'border-[#E4E0D8] dark:border-[#2E3340] bg-[#F7F5F0]/70 dark:bg-[#232730]/70 hover:bg-[#EFECE6]/70 dark:hover:bg-[#2B303B]'
                }`}
              >
                <p className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F6] flex items-center justify-between gap-2">
                  <span className="truncate">{pack.name}</span>
                  {pack.isCustom && (
                    <span className="text-[11px] font-medium text-[#1D4ED8] dark:text-[#60A5FA] shrink-0">
                      Custom
                    </span>
                  )}
                </p>
                <p className="text-xs text-[#57534E] dark:text-[#A1A6B3] mt-0.5 tabular-nums truncate">
                  {pack.categories.length} prompts · {pack.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Primary Start Round Button */}
      <button
        type="button"
        onClick={onStartRound}
        className="w-full min-h-[52px] px-6 py-3 rounded-xl bg-[#1D4ED8] hover:bg-[#1E40AF] dark:bg-[#2563EB] dark:hover:bg-[#1D4ED8] active:scale-[0.99] text-white text-base font-bold inline-flex items-center justify-center gap-2 transition-all shadow-sm"
      >
        <Play className="w-5 h-5 fill-current" aria-hidden="true" />
        <span>
          {room.rolledLetter
            ? `Start Round ${nextRoundNumber} · Letter ${room.rolledLetter}`
            : `Roll & Start Round ${nextRoundNumber}`}
        </span>
      </button>
    </section>
  );
}
