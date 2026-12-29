import { useEffect, useState } from 'react';
import { soundEngine } from '../utils/audio';

interface LetterDieProps {
  letter: string | null;
  rollId: number;
  size?: 'sm' | 'md' | 'lg';
}

export function LetterDie({ letter, rollId, size = 'lg' }: LetterDieProps) {
  const [animKey, setAnimKey] = useState(0);

  useEffect(() => {
    if (rollId > 0 && letter) {
      setAnimKey(rollId);
      soundEngine.playDieRoll();
    }
  }, [rollId, letter]);

  const sizeClasses =
    size === 'lg'
      ? 'w-24 h-24 sm:w-28 sm:h-28 text-6xl sm:text-7xl rounded-2xl border-2'
      : size === 'md'
        ? 'w-14 h-14 text-3xl rounded-xl border-2'
        : 'w-10 h-10 text-xl rounded-lg border';

  const isEmpty = !letter;

  return (
    <div
      key={animKey}
      aria-label={letter ? `Current letter ${letter}` : 'No letter rolled yet'}
      data-testid="rolled-letter"
      className={`${sizeClasses} ${
        animKey > 0 ? 'animate-die-tumble' : ''
      } ${
        isEmpty
          ? 'bg-[#EFECE6] dark:bg-[#232730] border-dashed border-[#C7C1B5] dark:border-[#4B5563] text-[#57534E] dark:text-[#A1A6B3]'
          : 'bg-[#1D4ED8] dark:bg-[#2563EB] border-[#1E40AF] dark:border-[#3B82F6] text-white shadow-sm'
      } font-display font-extrabold flex items-center justify-center select-none shrink-0`}
    >
      {letter ?? '?'}
    </div>
  );
}
