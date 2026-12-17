import type {
  AmbientMode,
  ComputedStats,
  DailyStats,
  DayBar,
  FocusBitData,
  FocusBitSettings,
  Locale,
  TaskItem,
} from '../types';
import { clampDuration, DURATION_LIMITS } from './timer';

export const SETTINGS_STORAGE_KEY = 'focusbit_settings_v1';
export const DATA_STORAGE_KEY = 'focusbit_data_v1';
export const MAX_TASK_TITLE_LENGTH = 120;
export const RETENTION_DAYS = 30;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const DEFAULT_SETTINGS: FocusBitSettings = {
  locale: 'en',
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakInterval: 4,
  autoStartBreaks: false,
  autoStartFocus: false,
  soundEnabled: true,
  soundVolume: 70,
  ambientMode: 'off',
};

const VALID_LOCALES: ReadonlySet<Locale> = new Set(['en', 'pl']);
const VALID_AMBIENT_MODES: ReadonlySet<AmbientMode> = new Set(['off', 'rain', 'brown']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toNonNegativeInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(0, Math.floor(value));
}

function createEmptyData(): FocusBitData {
  return {
    tasks: [],
    activeTaskId: null,
    dailyStats: {},
  };
}

function resolveStorage(storage?: StorageLike | null): StorageLike | null {
  if (storage !== undefined) {
    return storage;
  }
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return (globalThis as { localStorage?: StorageLike }).localStorage ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

function shiftLocalDays(baseDate: Date, deltaDays: number): Date {
  const safe = Number.isNaN(baseDate.getTime()) ? new Date() : baseDate;
  return new Date(safe.getFullYear(), safe.getMonth(), safe.getDate() + deltaDays);
}

function normalizeTaskTitle(rawTitle: unknown): string {
  if (typeof rawTitle !== 'string') {
    return '';
  }
  return rawTitle.trim().slice(0, MAX_TASK_TITLE_LENGTH).trim();
}

function createTaskId(nowMs: number, existingTasks: readonly TaskItem[]): string {
  const existingIds = new Set(existingTasks.map((task) => task.id));
  const candidate =
    typeof globalThis !== 'undefined' && typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID()
      : `task_${nowMs}_${Math.random().toString(36).slice(2, 10)}`;
  if (!existingIds.has(candidate)) {
    return candidate;
  }
  return `task_${nowMs}_${existingTasks.length}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Formats a Date into a local calendar YYYY-MM-DD key without UTC conversion drift.
 */
export function getLocalDateKey(date: Date = new Date()): string {
  const safe = Number.isNaN(date.getTime()) ? new Date() : date;
  const year = safe.getFullYear();
  const month = String(safe.getMonth() + 1).padStart(2, '0');
  const day = String(safe.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Validates and clamps an untrusted settings payload against FocusBit schema and limits.
 */
export function sanitizeSettings(raw: unknown): FocusBitSettings {
  if (!isPlainObject(raw)) {
    return { ...DEFAULT_SETTINGS };
  }

  const locale = VALID_LOCALES.has(raw.locale as Locale)
    ? (raw.locale as Locale)
    : DEFAULT_SETTINGS.locale;
  const ambientMode = VALID_AMBIENT_MODES.has(raw.ambientMode as AmbientMode)
    ? (raw.ambientMode as AmbientMode)
    : DEFAULT_SETTINGS.ambientMode;

  return {
    locale,
    focusMinutes: clampDuration(
      raw.focusMinutes as number,
      DURATION_LIMITS.focusMin,
      DURATION_LIMITS.focusMax,
      DEFAULT_SETTINGS.focusMinutes,
    ),
    shortBreakMinutes: clampDuration(
      raw.shortBreakMinutes as number,
      DURATION_LIMITS.shortBreakMin,
      DURATION_LIMITS.shortBreakMax,
      DEFAULT_SETTINGS.shortBreakMinutes,
    ),
    longBreakMinutes: clampDuration(
      raw.longBreakMinutes as number,
      DURATION_LIMITS.longBreakMin,
      DURATION_LIMITS.longBreakMax,
      DEFAULT_SETTINGS.longBreakMinutes,
    ),
    longBreakInterval: clampDuration(
      raw.longBreakInterval as number,
      DURATION_LIMITS.intervalMin,
      DURATION_LIMITS.intervalMax,
      DEFAULT_SETTINGS.longBreakInterval,
    ),
    autoStartBreaks:
      typeof raw.autoStartBreaks === 'boolean'
        ? raw.autoStartBreaks
        : DEFAULT_SETTINGS.autoStartBreaks,
    autoStartFocus:
      typeof raw.autoStartFocus === 'boolean'
        ? raw.autoStartFocus
        : DEFAULT_SETTINGS.autoStartFocus,
    soundEnabled:
      typeof raw.soundEnabled === 'boolean' ? raw.soundEnabled : DEFAULT_SETTINGS.soundEnabled,
    soundVolume: clampDuration(
      raw.soundVolume as number,
      0,
      100,
      DEFAULT_SETTINGS.soundVolume,
    ),
    ambientMode,
  };
}

/**
 * Loads and sanitizes FocusBit settings from focusbit_settings_v1 safely.
 */
export function loadSettings(storage?: StorageLike | null): FocusBitSettings {
  const store = resolveStorage(storage);
  if (!store) {
    return { ...DEFAULT_SETTINGS };
  }
  try {
    const raw = store.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_SETTINGS };
    }
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * Sanitizes and persists FocusBit settings to focusbit_settings_v1 safely.
 */
export function saveSettings(settings: FocusBitSettings, storage?: StorageLike | null): void {
  const store = resolveStorage(storage);
  if (!store) {
    return;
  }
  try {
    const sanitized = sanitizeSettings(settings);
    store.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore storage quota or security errors
  }
}

/**
 * Retains daily statistics only for the most recent keepDays local calendar days including today.
 */
export function pruneDailyStats(
  dailyStats: Record<string, DailyStats>,
  today: Date = new Date(),
  keepDays: number = RETENTION_DAYS,
): Record<string, DailyStats> {
  if (!isPlainObject(dailyStats)) {
    return {};
  }
  const safeKeepDays = toNonNegativeInt(keepDays, RETENTION_DAYS);
  if (safeKeepDays === 0) {
    return {};
  }

  const allowedKeys = new Set<string>();
  for (let offset = 0; offset < safeKeepDays; offset += 1) {
    allowedKeys.add(getLocalDateKey(shiftLocalDays(today, -offset)));
  }

  const pruned: Record<string, DailyStats> = {};
  for (const [key, entry] of Object.entries(dailyStats)) {
    if (!allowedKeys.has(key) || !isPlainObject(entry)) {
      continue;
    }
    pruned[key] = {
      date: key,
      completedBlocks: toNonNegativeInt(entry.completedBlocks),
      focusMinutes: toNonNegativeInt(entry.focusMinutes),
    };
  }
  return pruned;
}

function sanitizeTasks(rawTasks: unknown): TaskItem[] {
  if (!Array.isArray(rawTasks)) {
    return [];
  }
  const tasks: TaskItem[] = [];
  const seenIds = new Set<string>();

  for (const item of rawTasks) {
    if (!isPlainObject(item) || typeof item.id !== 'string') {
      continue;
    }
    const id = item.id.trim();
    const title = normalizeTaskTitle(item.title);
    if (!id || !title || seenIds.has(id)) {
      continue;
    }
    seenIds.add(id);
    tasks.push({
      id,
      title,
      done: typeof item.done === 'boolean' ? item.done : false,
      completedPomodoros: toNonNegativeInt(item.completedPomodoros),
      createdAt: toNonNegativeInt(item.createdAt),
    });
  }

  return tasks;
}

/**
 * Loads, validates, and prunes tasks and daily stats from focusbit_data_v1 safely.
 */
export function loadData(
  storage?: StorageLike | null,
  today: Date = new Date(),
): FocusBitData {
  const store = resolveStorage(storage);
  if (!store) {
    return createEmptyData();
  }
  try {
    const rawText = store.getItem(DATA_STORAGE_KEY);
    if (!rawText) {
      return createEmptyData();
    }
    const parsed: unknown = JSON.parse(rawText);
    if (!isPlainObject(parsed)) {
      return createEmptyData();
    }

    const tasks = sanitizeTasks(parsed.tasks);
    const activeTaskId =
      typeof parsed.activeTaskId === 'string' && tasks.some((t) => t.id === parsed.activeTaskId)
        ? parsed.activeTaskId
        : null;
    const dailyStats = isPlainObject(parsed.dailyStats)
      ? pruneDailyStats(parsed.dailyStats as Record<string, DailyStats>, today, RETENTION_DAYS)
      : {};

    return {
      tasks,
      activeTaskId,
      dailyStats,
    };
  } catch {
    return createEmptyData();
  }
}

/**
 * Persists tasks and daily stats to focusbit_data_v1 safely.
 */
export function saveData(data: FocusBitData, storage?: StorageLike | null): void {
  const store = resolveStorage(storage);
  if (!store) {
    return;
  }
  try {
    store.setItem(DATA_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota or security errors
  }
}

/**
 * Appends a trimmed task (capped at 120 chars), ignoring empty titles and auto-selecting if none active.
 */
export function addTask(
  data: FocusBitData,
  rawTitle: string,
  nowMs: number = Date.now(),
): FocusBitData {
  const title = normalizeTaskTitle(rawTitle);
  if (!title) {
    return data;
  }
  const createdAt = toNonNegativeInt(nowMs, Date.now());
  const newTask: TaskItem = {
    id: createTaskId(createdAt, data.tasks),
    title,
    done: false,
    completedPomodoros: 0,
    createdAt,
  };
  return {
    ...data,
    tasks: [...data.tasks, newTask],
    activeTaskId: data.activeTaskId === null ? newTask.id : data.activeTaskId,
  };
}

/**
 * Selects an existing task as active or clears selection when passed null.
 */
export function selectActiveTask(data: FocusBitData, taskId: string | null): FocusBitData {
  if (taskId === null) {
    return data.activeTaskId === null ? data : { ...data, activeTaskId: null };
  }
  if (!data.tasks.some((task) => task.id === taskId)) {
    return data;
  }
  return data.activeTaskId === taskId ? data : { ...data, activeTaskId: taskId };
}

/**
 * Toggles completion state for the specified task.
 */
export function toggleTaskDone(data: FocusBitData, taskId: string): FocusBitData {
  let found = false;
  const tasks = data.tasks.map((task) => {
    if (task.id !== taskId) {
      return task;
    }
    found = true;
    return { ...task, done: !task.done };
  });
  return found ? { ...data, tasks } : data;
}

/**
 * Removes the specified task and clears activeTaskId if it pointed to that task.
 */
export function deleteTask(data: FocusBitData, taskId: string): FocusBitData {
  const tasks = data.tasks.filter((task) => task.id !== taskId);
  if (tasks.length === data.tasks.length) {
    return data;
  }
  return {
    ...data,
    tasks,
    activeTaskId: data.activeTaskId === taskId ? null : data.activeTaskId,
  };
}

/**
 * Deletes all completed tasks and resets activeTaskId if the active task was removed.
 */
export function clearCompletedTasks(data: FocusBitData): FocusBitData {
  const tasks = data.tasks.filter((task) => !task.done);
  if (tasks.length === data.tasks.length) {
    return data;
  }
  const activeStillExists =
    data.activeTaskId !== null && tasks.some((task) => task.id === data.activeTaskId);
  return {
    ...data,
    tasks,
    activeTaskId: activeStillExists ? data.activeTaskId : null,
  };
}

/**
 * Records a completed focus block into today's stats, active task pomodoros, and prunes history to 30 days.
 */
export function recordCompletedFocusSession(
  data: FocusBitData,
  focusMinutes: number,
  now: Date = new Date(),
): FocusBitData {
  const safeMinutes = toNonNegativeInt(focusMinutes);
  const todayKey = getLocalDateKey(now);

  const tasks =
    data.activeTaskId === null
      ? data.tasks
      : data.tasks.map((task) =>
          task.id === data.activeTaskId
            ? { ...task, completedPomodoros: task.completedPomodoros + 1 }
            : task,
        );

  const existing = data.dailyStats[todayKey];
  const nextDailyStats = pruneDailyStats(
    {
      ...data.dailyStats,
      [todayKey]: {
        date: todayKey,
        completedBlocks: (existing?.completedBlocks ?? 0) + 1,
        focusMinutes: (existing?.focusMinutes ?? 0) + safeMinutes,
      },
    },
    now,
    RETENTION_DAYS,
  );

  return {
    ...data,
    tasks,
    dailyStats: nextDailyStats,
  };
}

/**
 * Computes today's totals, active day streak, and oldest-to-newest 7-day chart bars.
 */
export function computeStats(
  data: FocusBitData,
  weekdaysShort: readonly [string, string, string, string, string, string, string],
  today: Date = new Date(),
): ComputedStats {
  const todayKey = getLocalDateKey(today);
  const todayEntry = data.dailyStats[todayKey];
  const todayBlocks = todayEntry?.completedBlocks ?? 0;
  const todayMinutes = todayEntry?.focusMinutes ?? 0;

  const hasBlocksAtOffset = (daysAgo: number): boolean => {
    const key = getLocalDateKey(shiftLocalDays(today, -daysAgo));
    return (data.dailyStats[key]?.completedBlocks ?? 0) >= 1;
  };

  let streakDays = 0;
  const startOffset = hasBlocksAtOffset(0) ? 0 : 1;
  if (hasBlocksAtOffset(startOffset)) {
    let offset = startOffset;
    while (hasBlocksAtOffset(offset)) {
      streakDays += 1;
      offset += 1;
    }
  }

  const last7Days: DayBar[] = [];
  for (let daysAgo = 6; daysAgo >= 0; daysAgo -= 1) {
    const dayDate = shiftLocalDays(today, -daysAgo);
    const dateKey = getLocalDateKey(dayDate);
    const entry = data.dailyStats[dateKey];
    last7Days.push({
      date: dateKey,
      label: weekdaysShort[dayDate.getDay()],
      blocks: entry?.completedBlocks ?? 0,
      minutes: entry?.focusMinutes ?? 0,
      isToday: daysAgo === 0,
    });
  }

  return {
    todayBlocks,
    todayMinutes,
    streakDays,
    last7Days,
  };
}
