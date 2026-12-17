import type { FocusBitTranslations } from '../i18n';
import type { FocusBitSettings, TimerMode, TimerSnapshot, TimerState } from '../types';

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

export interface PhaseTransitionResult {
  nextState: TimerState;
  completedMode: TimerMode;
  completedMinutes: number;
}

export interface RestoredTimerResult {
  state: TimerState;
  expiredFocusCompletion: {
    completedMinutes: number;
    completedAtMs: number;
  } | null;
}

/**
 * Attributes a completed countdown block to min(nowMs, previousTargetEndMs) so overnight sleep credits the intended local day.
 */
export function resolveCompletionTimestamp(
  nowMs: number,
  previousTargetEndMs: number | null,
): number {
  if (
    typeof previousTargetEndMs === 'number' &&
    Number.isFinite(previousTargetEndMs) &&
    previousTargetEndMs > 0
  ) {
    return Math.min(nowMs, previousTargetEndMs);
  }
  return nowMs;
}

function transitionPhase(
  state: TimerState,
  settings: FocusBitSettings,
  nowMs: number,
  countFocusCompletion: boolean,
): PhaseTransitionResult {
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
    if (countFocusCompletion) {
      nextCompletedFocusBlocks += 1;
      nextMode = nextCompletedFocusBlocks >= interval ? 'longBreak' : 'shortBreak';
    } else {
      nextMode = 'shortBreak';
    }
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
 * Transitions from a naturally completed phase to the next mode and increments cycle counters for focus blocks.
 */
export function completePhase(
  state: TimerState,
  settings: FocusBitSettings,
  nowMs: number = Date.now(),
): PhaseTransitionResult {
  return transitionPhase(state, settings, nowMs, true);
}

/**
 * Skips the current phase without incrementing completedFocusBlocks in the Pomodoro cycle.
 */
export function skipPhase(
  state: TimerState,
  settings: FocusBitSettings,
  nowMs: number = Date.now(),
): PhaseTransitionResult {
  return transitionPhase(state, settings, nowMs, false);
}

/**
 * Serializes active timer runtime state for persistence inside focusbit_data_v1.
 */
export function createTimerSnapshot(state: TimerState): TimerSnapshot {
  return {
    mode: state.mode,
    remainingMs: Math.max(0, state.remainingMs),
    targetEndMs: state.status === 'running' ? state.targetEndMs : null,
    isRunning: state.status === 'running' && state.targetEndMs !== null,
    completedFocusBlocks: Math.max(0, Math.floor(state.completedFocusBlocks)),
  };
}

/**
 * Restores a persisted TimerSnapshot, completing expired focus blocks at min(nowMs, targetEndMs).
 */
export function restoreTimerFromSnapshot(
  snapshot: TimerSnapshot | null | undefined,
  settings: FocusBitSettings,
  nowMs: number = Date.now(),
): RestoredTimerResult {
  if (!snapshot) {
    return {
      state: createInitialTimerState(settings),
      expiredFocusCompletion: null,
    };
  }

  const durationMs = getModeDurationMs(snapshot.mode, settings);
  const completedFocusBlocks = Math.max(0, Math.floor(snapshot.completedFocusBlocks));

  if (snapshot.isRunning && snapshot.targetEndMs !== null) {
    const remainingMs = Math.max(0, snapshot.targetEndMs - nowMs);
    if (remainingMs === 0) {
      const completedAtMs = resolveCompletionTimestamp(nowMs, snapshot.targetEndMs);
      const finishedState: TimerState = {
        mode: snapshot.mode,
        status: 'idle',
        durationMs,
        remainingMs: 0,
        targetEndMs: null,
        completedFocusBlocks,
      };
      const transition = completePhase(finishedState, settings, nowMs);
      return {
        state: transition.nextState,
        expiredFocusCompletion:
          transition.completedMode === 'focus'
            ? {
                completedMinutes: transition.completedMinutes,
                completedAtMs,
              }
            : null,
      };
    }

    return {
      state: {
        mode: snapshot.mode,
        status: 'running',
        durationMs,
        remainingMs: Math.min(durationMs, remainingMs),
        targetEndMs: snapshot.targetEndMs,
        completedFocusBlocks,
      },
      expiredFocusCompletion: null,
    };
  }

  const clampedRemaining = Math.min(durationMs, Math.max(0, snapshot.remainingMs));
  const isIdle = clampedRemaining === 0 || clampedRemaining === durationMs;
  return {
    state: {
      mode: snapshot.mode,
      status: isIdle ? 'idle' : 'paused',
      durationMs,
      remainingMs: isIdle ? durationMs : clampedRemaining,
      targetEndMs: null,
      completedFocusBlocks,
    },
    expiredFocusCompletion: null,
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
