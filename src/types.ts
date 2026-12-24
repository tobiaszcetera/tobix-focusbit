export type Locale = 'en' | 'pl';

export type TimerMode = 'focus' | 'shortBreak' | 'longBreak';

export const ALARM_REPEAT_MODES = ['once', 'repeat3', 'continuous'] as const;
export type AlarmRepeatMode = (typeof ALARM_REPEAT_MODES)[number];

export const CHIME_PRESETS = ['retroChime', 'victory8Bit', 'softBell', 'doublePulse'] as const;
export type ChimePreset = (typeof CHIME_PRESETS)[number];

export type TimerStatus = 'idle' | 'running' | 'paused';

export interface FocusBitSettings {
  locale: Locale;
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakInterval: number;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
  soundEnabled: boolean;
  /** Master volume percentage from 0 to 100. */
  soundVolume: number;
  alarmRepeatMode: AlarmRepeatMode;
  chimePreset: ChimePreset;
}

export interface TaskItem {
  id: string;
  title: string;
  done: boolean;
  completedPomodoros: number;
  createdAt: number;
}

export interface DailyStats {
  /** Local calendar date key in YYYY-MM-DD format. */
  date: string;
  completedBlocks: number;
  focusMinutes: number;
}

export interface StreakData {
  count: number;
  lastDate: string | null;
}

export interface TimerSnapshot {
  mode: TimerMode;
  remainingMs: number;
  targetEndMs: number | null;
  isRunning: boolean;
  completedFocusBlocks: number;
}

export interface FocusBitData {
  tasks: TaskItem[];
  activeTaskId: string | null;
  dailyStats: Record<string, DailyStats>;
  streak?: StreakData;
  timerSnapshot?: TimerSnapshot | null;
}

export interface TimerState {
  mode: TimerMode;
  status: TimerStatus;
  durationMs: number;
  remainingMs: number;
  /** Epoch ms timestamp when the current running countdown reaches zero, or null when idle/paused. */
  targetEndMs: number | null;
  /** Focus blocks completed in the current cycle toward the next long break. */
  completedFocusBlocks: number;
}

export interface DayBar {
  /** Local calendar date key in YYYY-MM-DD format. */
  date: string;
  label: string;
  blocks: number;
  minutes: number;
  isToday: boolean;
}

export interface ComputedStats {
  todayBlocks: number;
  todayMinutes: number;
  streakDays: number;
  last7Days: DayBar[];
}
