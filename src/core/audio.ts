import type { ChimePreset, FocusBitSettings, TimerMode } from '../types';

type AudioContextCtor = new () => AudioContext;
type SoundSettings = Pick<FocusBitSettings, 'soundEnabled' | 'soundVolume' | 'chimePreset'>;

const HZ = {
  C4: 261.63, E4: 329.63, G4: 392, A4: 440, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5,
};

type Note = [pitch: keyof typeof HZ, offset: number, duration: number, wave: OscillatorType];

const MELODIES: Record<ChimePreset, { focus: Note[]; break: Note[] }> = {
  retroChime: {
    focus: [
      ['C5', 0, 0.15, 'square'],
      ['E5', 0.1, 0.15, 'square'],
      ['G5', 0.2, 0.15, 'square'],
      ['C6', 0.3, 0.42, 'triangle'],
    ],
    break: [
      ['E5', 0, 0.24, 'triangle'],
      ['C5', 0.16, 0.24, 'triangle'],
      ['G4', 0.32, 0.42, 'triangle'],
    ],
  },
  victory8Bit: {
    focus: [
      ['G4', 0, 0.12, 'square'],
      ['C5', 0.09, 0.12, 'square'],
      ['E5', 0.18, 0.2, 'square'],
      ['D5', 0.36, 0.12, 'square'],
      ['E5', 0.45, 0.14, 'square'],
      ['G5', 0.54, 0.55, 'triangle'],
    ],
    break: [
      ['G4', 0, 0.22, 'triangle'],
      ['C5', 0.14, 0.22, 'triangle'],
      ['B4', 0.28, 0.22, 'triangle'],
      ['C5', 0.42, 0.48, 'sine'],
    ],
  },
  softBell: {
    focus: [
      ['A4', 0, 0.85, 'sine'],
      ['E5', 0.18, 0.85, 'sine'],
      ['A5', 0.36, 1.1, 'sine'],
    ],
    break: [
      ['E5', 0, 0.8, 'sine'],
      ['A4', 0.26, 1.1, 'sine'],
    ],
  },
  doublePulse: {
    focus: [
      ['C5', 0, 0.32, 'triangle'],
      ['G5', 0.28, 0.42, 'triangle'],
    ],
    break: [
      ['G4', 0, 0.38, 'triangle'],
      ['C4', 0.34, 0.52, 'sine'],
    ],
  },
};

function getAudioContextConstructor(): AudioContextCtor | null {
  if (typeof globalThis === 'undefined') {
    return null;
  }
  const scope = globalThis as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

function normalizeVolume(volumePct: number): number {
  if (typeof volumePct !== 'number' || !Number.isFinite(volumePct)) {
    return 0.7;
  }
  return Math.min(1, Math.max(0, volumePct / 100));
}

export class FocusAudioEngine {
  private ctx: AudioContext | null = null;
  private active = new Map<OscillatorNode, GainNode>();

  // Only create the context from a user gesture, never from a timer tick.
  unlock(): void {
    if (!this.ctx || this.ctx.state === 'closed') {
      const Ctor = getAudioContextConstructor();
      if (!Ctor) return;
      try {
        this.ctx = new Ctor();
      } catch {
        return;
      }
    }
    if (this.ctx.state !== 'running') {
      void this.ctx.resume().catch(() => {});
    }
  }

  playChime(mode: TimerMode, settings: SoundSettings): void {
    const ctx = this.ctx;
    const volume = normalizeVolume(settings.soundVolume);
    if (!ctx || ctx.state === 'closed' || !settings.soundEnabled || !volume) return;

    this.stop();
    if (ctx.state !== 'running') {
      void ctx.resume().catch(() => {});
    }
    const melody = MELODIES[settings.chimePreset];
    const isFocus = mode === 'focus';
    const baseTime = ctx.currentTime;
    for (const [pitch, offset, duration, wave] of isFocus ? melody.focus : melody.break) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const start = baseTime + offset;
      const end = start + duration;
      // Square waves sound louder than the softer triangle and sine voices.
      const peak = volume * (wave === 'square' ? 0.12 : 0.22) * (isFocus ? 1 : 0.55);

      osc.type = wave;
      osc.frequency.setValueAtTime(HZ[pitch], start);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(peak, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);

      osc.connect(gain);
      gain.connect(ctx.destination);
      this.active.set(osc, gain);
      osc.onended = () => this.disconnect(osc, gain);
      osc.start(start);
      osc.stop(end + 0.01);
    }
  }

  private disconnect(osc: OscillatorNode, gain: GainNode): void {
    osc.onended = null;
    osc.disconnect();
    gain.disconnect();
    this.active.delete(osc);
  }

  stop(): void {
    for (const [osc, gain] of this.active) {
      osc.stop();
      this.disconnect(osc, gain);
    }
  }

  dispose(): void {
    this.stop();
    if (this.ctx && this.ctx.state !== 'closed') {
      void this.ctx.close().catch(() => {});
    }
    this.ctx = null;
  }
}
