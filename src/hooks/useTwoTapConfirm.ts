import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Lightweight two-tap confirmation guard for destructive or disruptive actions
 * on mobile/touch viewports. First tap arms confirmation; second tap executes.
 */
export function useTwoTapConfirm(
  onConfirm: () => void,
  timeoutMs = 3500
): {
  armed: boolean;
  trigger: () => void;
  reset: () => void;
} {
  const [armed, setArmed] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    clearTimer();
    setArmed(false);
  }, [clearTimer]);

  const trigger = useCallback(() => {
    if (armed) {
      reset();
      onConfirm();
      return;
    }
    setArmed(true);
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      setArmed(false);
      timerRef.current = null;
    }, timeoutMs);
  }, [armed, clearTimer, onConfirm, reset, timeoutMs]);

  useEffect(() => clearTimer, [clearTimer]);

  return { armed, trigger, reset };
}
