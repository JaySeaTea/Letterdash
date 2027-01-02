interface DicePipsProps {
  value: number;
  selected?: boolean;
  locked?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  label?: string;
  size?: 'sm' | 'md' | 'lg';
}

const PIP_POSITIONS: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 25],
    [72, 25],
    [28, 50],
    [72, 50],
    [28, 75],
    [72, 75],
  ],
};

export function DicePips({
  value,
  selected = false,
  locked = false,
  disabled = false,
  onClick,
  label,
  size = 'md',
}: DicePipsProps) {
  const safeVal = Math.max(1, Math.min(6, Math.round(value)));
  const pips = PIP_POSITIONS[safeVal] ?? PIP_POSITIONS[1];
  const sizeClass =
    size === 'sm'
      ? 'w-11 h-11 rounded-xl'
      : size === 'lg'
        ? 'w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl'
        : 'w-14 h-14 sm:w-16 sm:h-16 rounded-2xl';

  const stateClass = locked
    ? 'bg-[#EFECE6] dark:bg-[#232730] border-[#D6D3D1] dark:border-[#3A4152] opacity-55'
    : selected
      ? 'bg-[#1D4ED8] dark:bg-[#2563EB] border-[#1E40AF] dark:border-[#60A5FA] shadow-md -translate-y-0.5'
      : 'bg-white dark:bg-[#1E222B] border-[#D6D3D1] dark:border-[#383F4F] shadow-sm hover:border-[#1D4ED8] dark:hover:border-[#60A5FA]';

  const pipColor = selected
    ? '#FFFFFF'
    : locked
      ? 'currentColor'
      : safeVal === 1
        ? '#B91C1C'
        : 'currentColor';

  const content = (
    <svg
      viewBox="0 0 100 100"
      className="w-full h-full text-[#18181B] dark:text-[#F4F4F6]"
      aria-hidden="true"
    >
      {pips.map(([cx, cy], idx) => (
        <circle key={idx} cx={cx} cy={cy} r={9.2} fill={pipColor} />
      ))}
    </svg>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || locked}
        aria-pressed={selected}
        aria-label={label ?? `Die showing ${safeVal}${selected ? ', selected' : ''}${locked ? ', locked' : ''}`}
        className={`${sizeClass} border-2 p-1.5 transition-all select-none shrink-0 flex items-center justify-center ${stateClass} ${
          disabled || locked ? 'cursor-default' : 'cursor-pointer active:scale-95'
        }`}
      >
        {content}
      </button>
    );
  }

  return (
    <div
      aria-label={label ?? `Die showing ${safeVal}`}
      className={`${sizeClass} border-2 p-1.5 select-none shrink-0 flex items-center justify-center ${stateClass}`}
    >
      {content}
    </div>
  );
}
