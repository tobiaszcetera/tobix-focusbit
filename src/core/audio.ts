import type { AmbientMode } from '../types';

type ActiveAmbientMode = Exclude<AmbientMode, 'off'>;
type AudioContextCtor = new () => AudioContext;

interface ChimeNote {
  frequency: number;
  startOffsetSec: number;
  durationSec: number;
  type: OscillatorType;
  gainScale: number;
}

interface AmbientNodes {
  mode: ActiveAmbientMode;
  source: AudioBufferSourceNode;
  filters: BiquadFilterNode[];
  gain: GainNode;
}

const FOCUS_COMPLETE_NOTES: readonly ChimeNote[] = [
  { frequency: 523.25, startOffsetSec: 0, durationSec: 0.11, type: 'square', gainScale: 0.2 },
  { frequency: 659.25, startOffsetSec: 0.09, durationSec: 0.11, type: 'square', gainScale: 0.2 },
  { frequency: 783.99, startOffsetSec: 0.18, durationSec: 0.11, type: 'square', gainScale: 0.2 },
  { frequency: 1046.5, startOffsetSec: 0.27, durationSec: 0.26, type: 'triangle', gainScale: 0.3 },
];

const BREAK_COMPLETE_NOTES: readonly ChimeNote[] = [
  { frequency: 659.25, startOffsetSec: 0, durationSec: 0.16, type: 'triangle', gainScale: 0.24 },
  { frequency: 523.25, startOffsetSec: 0.14, durationSec: 0.16, type: 'triangle', gainScale: 0.22 },
  { frequency: 392.0, startOffsetSec: 0.28, durationSec: 0.28, type: 'triangle', gainScale: 0.24 },
];

const AMBIENT_GAIN_SCALE: Record<ActiveAmbientMode, number> = {
  rain: 0.16,
  brown: 0.26,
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

/**
 * Blends the tail seam of a loop noise buffer into the head and trims fadeLength samples to eliminate discontinuities.
 */
export function crossfadeAndTrimLoopBuffer(
  samples: Float32Array,
  requestedFadeLength = 1024,
): Float32Array {
  if (samples.length <= 4) {
    return samples.slice();
  }
  const fadeLength = Math.max(
    1,
    Math.min(requestedFadeLength, Math.floor(samples.length / 8)),
  );
  if (samples.length - fadeLength <= 1) {
    return samples.slice();
  }
  const outputLength = samples.length - fadeLength;
  const trimmed = samples.slice(0, outputLength);
  for (let i = 0; i < fadeLength; i += 1) {
    const blend = i / fadeLength;
    trimmed[i] = samples[i] * blend + samples[outputLength + i] * (1 - blend);
  }
  return trimmed;
}

function fillBrownNoise(samples: Float32Array): void {
  let lastOut = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const white = Math.random() * 2 - 1;
    lastOut = (lastOut + 0.02 * white) / 1.02;
    samples[i] = Math.max(-1, Math.min(1, lastOut * 3.5));
  }
}

function fillRainNoise(samples: Float32Array): void {
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let dropletEnv = 0;

  for (let i = 0; i < samples.length; i += 1) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    const pink = (b0 + b1 + b2 + white * 0.1848) * 0.16;

    if (Math.random() < 0.0009) {
      dropletEnv = 0.35 + Math.random() * 0.25;
    } else {
      dropletEnv *= 0.992;
    }

    const drop = dropletEnv * (Math.random() * 2 - 1) * 0.45;
    samples[i] = Math.max(-1, Math.min(1, pink + drop));
  }
}

function createAmbientBuffer(ctx: AudioContext, mode: ActiveAmbientMode): AudioBuffer {
  const sampleRate = ctx.sampleRate > 0 ? ctx.sampleRate : 44100;
  const rawLength = Math.max(256, Math.floor(sampleRate * 3));
  const rawSamples = new Float32Array(rawLength);

  if (mode === 'brown') {
    fillBrownNoise(rawSamples);
  } else {
    fillRainNoise(rawSamples);
  }
  const looped = crossfadeAndTrimLoopBuffer(rawSamples);
  const buffer = ctx.createBuffer(1, looped.length, sampleRate);
  buffer.getChannelData(0).set(looped);
  return buffer;
}

function createFilterNode(
  ctx: AudioContext,
  type: BiquadFilterType,
  frequency: number,
  q?: number,
): BiquadFilterNode {
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  if (typeof q === 'number') {
    filter.Q.value = q;
  }
  return filter;
}

function createAmbientFilters(ctx: AudioContext, mode: ActiveAmbientMode): BiquadFilterNode[] {
  if (mode === 'brown') {
    return [createFilterNode(ctx, 'lowpass', 320)];
  }
  return [
    createFilterNode(ctx, 'highpass', 420),
    createFilterNode(ctx, 'lowpass', 3400, 0.7),
  ];
}

/**
 * Procedural Web Audio synthesizer for FocusBit 8-bit chimes and ambient focus noise.
 */
export class FocusAudioEngine {
  private ctx: AudioContext | null = null;
  private ambient: AmbientNodes | null = null;
  private unlocked = false;

  /**
   * Lazily initializes and resumes the AudioContext inside a user gesture handler.
   */
  unlock(): void {
    this.unlocked = true;
    const ctx = this.ensureContext();
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
      void ctx.resume().catch(() => {});
    }
  }

  /**
   * Plays an upbeat 8-bit square/triangle arpeggio signaling the end of a focus block.
   */
  playFocusCompleteChime(soundEnabled: boolean, volumePct: number): void {
    this.playSequence(FOCUS_COMPLETE_NOTES, soundEnabled, volumePct);
  }

  /**
   * Plays a gentler descending 3-tone triangle chime signaling the end of a break.
   */
  playBreakCompleteChime(soundEnabled: boolean, volumePct: number): void {
    this.playSequence(BREAK_COMPLETE_NOTES, soundEnabled, volumePct);
  }

  /**
   * Starts, updates, or cleanly tears down looped procedural ambient noise.
   */
  syncAmbient(mode: AmbientMode, soundEnabled: boolean, volumePct: number): void {
    const volume = normalizeVolume(volumePct);
    if (!soundEnabled || mode === 'off' || volume <= 0 || !this.unlocked) {
      this.stopAmbient(!this.unlocked);
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    if (ctx.state !== 'running' && ctx.state !== 'closed') {
      void ctx.resume().catch(() => {});
    }

    const targetGain = volume * AMBIENT_GAIN_SCALE[mode];
    if (this.ambient && this.ambient.mode === mode) {
      this.setGainSmoothly(this.ambient.gain, targetGain, ctx.currentTime);
      return;
    }

    this.stopAmbient();

    const source = ctx.createBufferSource();
    source.buffer = createAmbientBuffer(ctx, mode);
    source.loop = true;

    const filters = createAmbientFilters(ctx, mode);
    const gain = ctx.createGain();
    this.setGainImmediate(gain, targetGain, ctx.currentTime);

    let tail: AudioNode = source;
    for (const filter of filters) {
      tail.connect(filter);
      tail = filter;
    }
    tail.connect(gain);
    gain.connect(ctx.destination);

    source.start(ctx.currentTime);
    this.ambient = { mode, source, filters, gain };
  }

  /**
   * Stops all active ambient nodes and closes the underlying AudioContext.
   */
  dispose(): void {
    this.stopAmbient(true);
    this.unlocked = false;
    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      if (ctx.state !== 'closed') {
        void ctx.close().catch(() => {});
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx && this.ctx.state !== 'closed') {
      return this.ctx;
    }
    const Ctor = getAudioContextConstructor();
    if (!Ctor) {
      return null;
    }
    try {
      this.ctx = new Ctor();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playSequence(
    notes: readonly ChimeNote[],
    soundEnabled: boolean,
    volumePct: number,
  ): void {
    const masterVolume = normalizeVolume(volumePct);
    if (!soundEnabled || masterVolume <= 0 || !this.unlocked) {
      return;
    }

    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    if (ctx.state !== 'running' && ctx.state !== 'closed') {
      void ctx.resume().catch(() => {});
    }

    const baseTime = ctx.currentTime;
    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const startTime = baseTime + note.startOffsetSec;
      const stopTime = startTime + note.durationSec;
      const peakGain = Math.max(0.0002, masterVolume * note.gainScale);

      osc.type = note.type;
      osc.frequency.setValueAtTime(note.frequency, startTime);

      gain.gain.setValueAtTime(0.0001, startTime);
      gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.01, note.durationSec * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0001, stopTime);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Ignore teardown errors if context already closed
        }
      };

      osc.start(startTime);
      osc.stop(stopTime + 0.01);
    }
  }

  private setGainImmediate(gain: GainNode, value: number, currentTime: number): void {
    if (typeof gain.gain.setValueAtTime === 'function') {
      gain.gain.setValueAtTime(value, currentTime);
    } else {
      gain.gain.value = value;
    }
  }

  private setGainSmoothly(gain: GainNode, value: number, currentTime: number): void {
    if (typeof gain.gain.setTargetAtTime === 'function') {
      gain.gain.setTargetAtTime(value, currentTime, 0.03);
    } else {
      this.setGainImmediate(gain, value, currentTime);
    }
  }

  private stopAmbient(immediate = false): void {
    if (!this.ambient) {
      return;
    }
    const { source, filters, gain } = this.ambient;
    this.ambient = null;
    const ctx = this.ctx;

    let cleanedUp = false;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    const cleanup = () => {
      if (cleanedUp) {
        return;
      }
      cleanedUp = true;
      if (fallbackTimer !== null) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
      try {
        source.disconnect();
        for (const filter of filters) {
          filter.disconnect();
        }
        gain.disconnect();
      } catch {
        // Ignore disconnect errors during teardown
      }
    };

    if (
      immediate ||
      !ctx ||
      ctx.state === 'closed' ||
      typeof gain.gain.linearRampToValueAtTime !== 'function'
    ) {
      try {
        source.stop();
      } catch {
        // Source may already be stopped
      }
      cleanup();
      return;
    }

    const now = ctx.currentTime;
    const fadeSeconds = 0.025;
    const stopAt = now + fadeSeconds + 0.005;
    try {
      if (typeof gain.gain.cancelScheduledValues === 'function') {
        gain.gain.cancelScheduledValues(now);
      }
      const startGain =
        typeof gain.gain.value === 'number' &&
        Number.isFinite(gain.gain.value) &&
        gain.gain.value > 0.0001
          ? gain.gain.value
          : 0.0001;
      if (typeof gain.gain.setValueAtTime === 'function') {
        gain.gain.setValueAtTime(startGain, now);
      }
      gain.gain.linearRampToValueAtTime(0.0001, now + fadeSeconds);
      source.onended = cleanup;
      source.stop(stopAt);
      if (!cleanedUp && typeof setTimeout === 'function') {
        fallbackTimer = setTimeout(cleanup, 60);
      }
    } catch {
      try {
        source.stop();
      } catch {
        // Source may already be stopped
      }
      cleanup();
    }
  }
}
