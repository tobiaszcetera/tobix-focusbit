import type { FocusBitTranslations } from '../i18n';
import type { FocusBitSettings, TimerMode, TimerState } from '../types';

export const DURATION_LIMITS = {
  focusMin: 1,
  focusMax: 120,
  shortBreakMin: 1,
  shortBreakMax: 60,
  longBreakMin: 1,
  longBreakMax: 90,
  intervalMin: 1,
  intervalMax: 12,
} as const;

const MODE_DURATION_CONFIG: Record<
  TimerMode,
  {
    pick: (settings: FocusBitSettings) => number;
    min: number;
    max: number;
    fallback: number;
  }
> = {
  focus: {
    pick: (settings) => settings.focusMinutes,
    min: DURATION_LIMITS.focusMin,
    max: DURATION_LIMITS.focusMax,
    fallback: 25,
  },
  shortBreak: {
    pick: (settings) => settings.shortBreakMinutes,
    min: DURATION_LIMITS.shortBreakMin,
    max: DURATION_LIMITS.shortBreakMax,
    fallback: 5,
  },
  longBreak: {
    pick: (settings) => settings.longBreakMinutes,
    min: DURATION_LIMITS.longBreakMin,
    max: DURATION_LIMITS.longBreakMax,
    fallback: 15,
  },
};

/**
 * Clamps a numeric setting value into [min, max] after rounding, returning fallback for non-finite inputs.
 */
export function clampDuration(val: number, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, Math.round(val)));
}

/**
 * Returns the clamped phase duration in milliseconds for the given timer mode.
 */
export function getModeDurationMs(mode: TimerMode, settings: FocusBitSettings): number {
  const cfg = MODE_DURATION_CONFIG[mode];
  return clampDuration(cfg.pick(settings), cfg.min, cfg.max, cfg.fallback) * 60_000;
}

function buildIdleState(
  mode: TimerMode,
  settings: FocusBitSettings,
  completedFocusBlocks: number,
): TimerState {
  const durationMs = getModeDurationMs(mode, settings);
  const safeBlocks =
    typeof completedFocusBlocks === 'number' && Number.isFinite(completedFocusBlocks)
      ? Math.max(0, Math.floor(completedFocusBlocks))
      : 0;
  return {
    mode,
    status: 'idle',
    durationMs,
    remainingMs: durationMs,
    targetEndMs: null,
    completedFocusBlocks: safeBlocks,
  };
}

/**
 * Creates a fresh idle timer state for the specified mode and cycle count.
 */
export function createInitialTimerState(
  settings: FocusBitSettings,
  mode: TimerMode = 'focus',
  completedFocusBlocks = 0,
): TimerState {
  return buildIdleState(mode, settings, completedFocusBlocks);
}

/**
 * Starts or resumes the countdown using an absolute targetEndMs anchor to prevent interval drift.
 */
export function startTimer(state: TimerState, nowMs: number = Date.now()): TimerState {
  if (state.status === 'running' && state.targetEndMs !== null) {
    return state;
  }
  const remainingMs = Math.max(0, state.remainingMs);
  return {
    ...state,
    status: 'running',
    remainingMs,
    targetEndMs: nowMs + remainingMs,
  };
}

/**
 * Pauses a running timer and captures exact remaining milliseconds from targetEndMs - nowMs.
 */
export function pauseTimer(state: TimerState, nowMs: number = Date.now()): TimerState {
  if (state.status !== 'running') {
    return state;
  }
  const remainingMs =
    state.targetEndMs !== null
      ? Math.max(0, state.targetEndMs - nowMs)
      : Math.max(0, state.remainingMs);
  return {
    ...state,
    status: 'paused',
    remainingMs,
    targetEndMs: null,
  };
}

/**
 * Resets the current mode back to idle with the latest configured duration.
 */
export function resetTimer(state: TimerState, settings: FocusBitSettings): TimerState {
  return buildIdleState(state.mode, settings, state.completedFocusBlocks);
}

/**
 * Switches to a target timer mode in idle status while preserving current cycle progress.
 */
export function switchMode(
  state: TimerState,
  mode: TimerMode,
  settings: FocusBitSettings,
): TimerState {
  return buildIdleState(mode, settings, state.completedFocusBlocks);
}

/**
 * Evaluates a running timer against nowMs without decrementing by fixed intervals.
 */
export function tickTimer(
  state: TimerState,
  nowMs: number = Date.now(),
): { state: TimerState; completed: boolean } {
  if (state.status !== 'running' || state.targetEndMs === null) {
    return { state, completed: false };
  }
  const remainingMs = Math.max(0, state.targetEndMs - nowMs);
  if (remainingMs === 0) {
    return {
      state: {
        ...state,
        status: 'idle',
        remainingMs: 0,
        targetEndMs: null,
      },
      completed: true,
    };
  }
  if (remainingMs === state.remainingMs) {
    return { state, completed: false };
  }
  return {
    state: {
      ...state,
      remainingMs,
    },
    completed: false,
  };
}

/**
 * Transitions from a completed or skipped phase to the next mode and applies auto-start preferences.
 */
export function completePhase(
  state: TimerState,
  settings: FocusBitSettings,
  nowMs: number = Date.now(),
): { nextState: TimerState; completedMode: TimerMode; completedMinutes: number } {
  const completedMode = state.mode;
  const fallbackMs = getModeDurationMs(completedMode, settings);
  const completedMs = state.durationMs > 0 ? state.durationMs : fallbackMs;
  const completedMinutes = Math.max(1, Math.round(completedMs / 60_000));

  const interval = clampDuration(
    settings.longBreakInterval,
    DURATION_LIMITS.intervalMin,
    DURATION_LIMITS.intervalMax,
    4,
  );

  let nextMode: TimerMode;
  let nextCompletedFocusBlocks = state.completedFocusBlocks;
  let shouldAutoStart: boolean;

  if (completedMode === 'focus') {
    nextCompletedFocusBlocks += 1;
    nextMode = nextCompletedFocusBlocks >= interval ? 'longBreak' : 'shortBreak';
    shouldAutoStart = settings.autoStartBreaks;
  } else {
    nextMode = 'focus';
    if (completedMode === 'longBreak') {
      nextCompletedFocusBlocks = 0;
    }
    shouldAutoStart = settings.autoStartFocus;
  }

  const idleNext = buildIdleState(nextMode, settings, nextCompletedFocusBlocks);
  const nextState = shouldAutoStart ? startTimer(idleNext, nowMs) : idleNext;

  return {
    nextState,
    completedMode,
    completedMinutes,
  };
}

/**
 * Synchronizes duration and remaining time with updated settings only when the timer is idle.
 */
export function syncIdleTimerDuration(
  state: TimerState,
  settings: FocusBitSettings,
): TimerState {
  if (state.status !== 'idle') {
    return state;
  }
  const durationMs = getModeDurationMs(state.mode, settings);
  if (state.durationMs === durationMs && state.remainingMs === durationMs && state.targetEndMs === null) {
    return state;
  }
  return {
    ...state,
    durationMs,
    remainingMs: durationMs,
    targetEndMs: null,
  };
}

/**
 * Formats milliseconds into MM:SS rounded up to the nearest whole second.
 */
export function formatCountdown(ms: number): string {
  const safeMs = typeof ms === 'number' && Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const totalSeconds = Math.ceil(safeMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Formats the localized browser tab title for idle, running, and paused timer states.
 */
export function formatDocumentTitle(state: TimerState, t: FocusBitTranslations): string {
  if (state.status === 'idle') {
    return t.documentTitle.idle;
  }
  const time = formatCountdown(state.remainingMs);
  const modeLabel = t.modes[state.mode];
  const template = state.status === 'running' ? t.documentTitle.running : t.documentTitle.paused;
  return template.replaceAll('{time}', time).replaceAll('{mode}', modeLabel);
}
