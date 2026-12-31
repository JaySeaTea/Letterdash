// Feature-detected subtle haptic feedback helper.
// Safely no-ops on devices/browsers that do not support navigator.vibrate (e.g., iOS Safari).

export type HapticPattern = 'light' | 'confirm' | 'roundStart' | 'roundEnd';

const HAPTIC_PATTERNS: Record<HapticPattern, number | number[]> = {
  light: 12,
  confirm: [18, 30, 24],
  roundStart: [30, 40, 60],
  roundEnd: [80, 45, 80, 45, 110],
};

export function triggerHaptic(pattern: HapticPattern = 'light'): void {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  try {
    navigator.vibrate(HAPTIC_PATTERNS[pattern]);
  } catch {
    // Ignore blocked or unsupported vibration calls
  }
}
