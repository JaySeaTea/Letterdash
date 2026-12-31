// Non-intrusive Web Audio API sound effects + Web Speech API one-minute reminder.
// Uses ambient audioSession mixing (where supported) and suspends the AudioContext
// immediately after every sound finishes so background music/podcasts keep playing.

const MUTE_KEY = 'letterdash.muted.v1';

// Single warm, balanced pitch for all countdown ticks (E5 — never raised or doubled).
const COUNTDOWN_TICK_HZ = 659.25;
const COUNTDOWN_TICK_HARMONIC_HZ = 1318.5;

type AudioSessionNavigator = Navigator & {
  audioSession?: { type: string };
};

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;
  private idleTimer: number | null = null;
  private lastScheduledEndSec = 0;
  private lastRoundLockKey: string | number | null = null;
  private lastRoundLockAtMs = 0;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.muted = window.localStorage.getItem(MUTE_KEY) === 'true';
      } catch {
        this.muted = false;
      }

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) {
            this.suspendNow();
            this.cancelSpeech();
          }
        });
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.cancelSpeech();
      this.suspendNow();
    }
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(MUTE_KEY, String(muted));
      } catch {
        // Ignore storage errors
      }
    }
  }

  private setAmbientAudioSession(): void {
    if (typeof navigator === 'undefined') return;
    try {
      const nav = navigator as AudioSessionNavigator;
      if (nav.audioSession && nav.audioSession.type !== 'ambient') {
        nav.audioSession.type = 'ambient';
      }
    } catch {
      // Unsupported browser or restricted session mode
    }
  }

  private cancelSpeech(): void {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech cancel failures
      }
    }
  }

  private clearIdleTimer(): void {
    if (this.idleTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private suspendNow(): void {
    this.clearIdleTimer();
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {
        // Ignore suspend failures
      });
    }
  }

  private scheduleIdleSuspend(
    ctx: AudioContext,
    endTimeSec: number,
    holdAliveMs = 120
  ): void {
    if (typeof window === 'undefined') return;
    this.lastScheduledEndSec = Math.max(this.lastScheduledEndSec, endTimeSec);
    const delayMs = Math.max(
      40,
      Math.ceil((this.lastScheduledEndSec - ctx.currentTime) * 1000) + holdAliveMs
    );
    this.clearIdleTimer();
    this.idleTimer = window.setTimeout(() => {
      this.idleTimer = null;
      if (this.ctx && this.ctx.state === 'running') {
        // Only suspend once all scheduled notes have finished playing
        if (this.ctx.currentTime + 0.02 >= this.lastScheduledEndSec) {
          void this.ctx.suspend().catch(() => {
            // Ignore suspend failures
          });
        } else {
          this.scheduleIdleSuspend(this.ctx, this.lastScheduledEndSec, 120);
        }
      }
    }, delayMs);
  }

  /**
   * Gently warms up the AudioContext during a real game-entry tap (Create/Join/Start)
   * so Round 1 timer cues work on mobile browsers, then suspends almost immediately
   * so it never holds background music hostage.
   */
  public unlock(): void {
    if (this.muted || typeof window === 'undefined') return;
    const ctx = this.getContext();
    if (!ctx) return;
    this.clearIdleTimer();
    this.idleTimer = window.setTimeout(() => {
      this.idleTimer = null;
      if (this.ctx && this.ctx.state === 'running' && this.ctx.currentTime >= this.lastScheduledEndSec) {
        void this.ctx.suspend().catch(() => {
          // Ignore suspend failures
        });
      }
    }, 60);
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      this.setAmbientAudioSession();
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.lastScheduledEndSec = 0;
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {
          // Autoplay blocked until next user gesture
        });
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    gainValue = 0.08,
    delaySec = 0,
    filterHz?: number,
    holdAliveMs = 120
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const startTime = ctx.currentTime + delaySec;
    const stopTime = startTime + durationSec + 0.025;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    let filter: BiquadFilterNode | null = null;

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(gainValue, startTime + Math.min(0.01, durationSec * 0.25));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

    if (filterHz) {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(filterHz, startTime);
      filter.Q.setValueAtTime(0.8, startTime);
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(ctx.destination);
    osc.onended = () => {
      try {
        osc.disconnect();
        if (filter) filter.disconnect();
        gain.disconnect();
      } catch {
        // Ignore already-disconnected nodes
      }
    };

    osc.start(startTime);
    osc.stop(stopTime);
    this.scheduleIdleSuspend(ctx, stopTime, holdAliveMs);
  }

  public playDieRoll(): void {
    const freqs = [280, 340, 390, 460, 520];
    freqs.forEach((f, idx) => {
      this.playTone(f, 0.055, 'triangle', 0.065, idx * 0.055, 1800);
    });
  }

  public playRoundStart(): void {
    this.playTone(440, 0.14, 'triangle', 0.11, 0, 2000);
    this.playTone(554.37, 0.16, 'triangle', 0.11, 0.1, 2000);
    this.playTone(659.25, 0.28, 'sine', 0.13, 0.2);
  }

  /**
   * Warm, crisp single-pitch tick for the final 10 seconds.
   * Keeps the AudioContext warm across consecutive ticks (~1.25s) to prevent
   * mobile suspend/resume jitter, then suspends cleanly once the countdown ends.
   */
  public playTick(): void {
    // Low-pass filtered warm triangle fundamental + subtle octave shimmer
    this.playTone(COUNTDOWN_TICK_HZ, 0.105, 'triangle', 0.2, 0, 1900, 1250);
    this.playTone(COUNTDOWN_TICK_HARMONIC_HZ, 0.07, 'sine', 0.045, 0, undefined, 1250);
  }

  /**
   * Clear chime + spoken "One minute remaining" announcement for rounds > 90s.
   */
  public playOneMinuteWarning(): void {
    if (this.muted) return;
    this.playTone(523.25, 0.18, 'triangle', 0.18, 0, 2000);
    this.playTone(783.99, 0.26, 'triangle', 0.2, 0.16, 2200);

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance('One minute remaining');
        utterance.rate = 1.02;
        utterance.pitch = 1.0;
        utterance.volume = 1.0;
        window.speechSynthesis.speak(utterance);
      } catch {
        // Fallback already covered by chime above
      }
    }
  }

  public playRoundLock(roundKey?: string | number): void {
    const now = Date.now();
    if (
      roundKey !== undefined &&
      this.lastRoundLockKey === roundKey &&
      now - this.lastRoundLockAtMs < 5000
    ) {
      return;
    }
    if (roundKey !== undefined) {
      this.lastRoundLockKey = roundKey;
      this.lastRoundLockAtMs = now;
    }
    this.playTone(523.25, 0.2, 'triangle', 0.14, 0, 1800, 120);
    this.playTone(392.0, 0.24, 'triangle', 0.18, 0.14, 1600, 120);
    this.playTone(293.66, 0.36, 'triangle', 0.18, 0.28, 1400, 120);
  }

  public playScoreTap(): void {
    this.playTone(587.33, 0.07, 'sine', 0.075);
  }

  public playVictory(): void {
    this.playTone(523.25, 0.18, 'triangle', 0.11, 0, 2000);
    this.playTone(659.25, 0.18, 'triangle', 0.11, 0.12, 2000);
    this.playTone(783.99, 0.2, 'triangle', 0.11, 0.24, 2200);
    this.playTone(1046.5, 0.42, 'sine', 0.14, 0.36);
  }
}

export const soundEngine = new SoundEngine();

