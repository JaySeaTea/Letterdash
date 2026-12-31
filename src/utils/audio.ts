// Web Audio API sound effects + Web Speech API one-minute reminder.
// Respects user mute preference and handles autoplay restrictions silently.

const MUTE_KEY = 'letterdash.muted.v1';

const COUNTDOWN_TICK_PRIMARY_HZ = 784.0;
const COUNTDOWN_TICK_HARMONIC_HZ = 1046.5;

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.muted = window.localStorage.getItem(MUTE_KEY) === 'true';
      } catch {
        this.muted = false;
      }
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech cancel failures
      }
    } else if (!muted) {
      this.unlock();
    }
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(MUTE_KEY, String(muted));
      } catch {
        // Ignore storage errors
      }
    }
  }

  /**
   * Unlocks Web Audio on mobile browsers during a user gesture without emitting sound.
   */
  public unlock(): void {
    if (this.muted || typeof window === 'undefined') return;
    this.getContext();
  }

  private getContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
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
    delaySec = 0
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainValue, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.025);
  }

  public playDieRoll(): void {
    const freqs = [280, 340, 390, 460, 520];
    freqs.forEach((f, idx) => {
      this.playTone(f, 0.055, 'triangle', 0.07, idx * 0.055);
    });
  }

  public playRoundStart(): void {
    this.playTone(440, 0.14, 'triangle', 0.12, 0);
    this.playTone(554.37, 0.16, 'triangle', 0.12, 0.1);
    this.playTone(659.25, 0.28, 'sine', 0.14, 0.2);
  }

  /**
   * Noticeable countdown beep for the final 10 seconds.
   * Seconds 10-6: base beep frequency.
   * Seconds 5-1: exact same waveform, duration, and envelope at 2x frequency.
   */
  public playTick(urgent = false): void {
    const freqMultiplier = urgent ? 2 : 1;
    this.playTone(
      COUNTDOWN_TICK_PRIMARY_HZ * freqMultiplier,
      0.12,
      'triangle',
      0.22,
      0
    );
    this.playTone(
      COUNTDOWN_TICK_HARMONIC_HZ * freqMultiplier,
      0.1,
      'sine',
      0.15,
      0
    );
  }

  /**
   * Clear chime + spoken "One minute remaining" announcement for rounds > 90s.
   */
  public playOneMinuteWarning(): void {
    if (this.muted) return;
    // Two-note attention chime
    this.playTone(523.25, 0.18, 'triangle', 0.2, 0);
    this.playTone(783.99, 0.26, 'triangle', 0.22, 0.16);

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

  public playRoundLock(): void {
    this.playTone(523.25, 0.22, 'sawtooth', 0.12, 0);
    this.playTone(392.0, 0.26, 'triangle', 0.2, 0.14);
    this.playTone(293.66, 0.42, 'triangle', 0.22, 0.28);
  }

  public playScoreTap(): void {
    this.playTone(587.33, 0.07, 'sine', 0.08);
  }

  public playVictory(): void {
    this.playTone(523.25, 0.18, 'triangle', 0.12, 0);
    this.playTone(659.25, 0.18, 'triangle', 0.12, 0.12);
    this.playTone(783.99, 0.2, 'triangle', 0.12, 0.24);
    this.playTone(1046.5, 0.45, 'sine', 0.16, 0.36);
  }
}

export const soundEngine = new SoundEngine();
