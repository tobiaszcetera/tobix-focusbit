import type {
  ComputedStats,
  DailyStats,
  DayBar,
  FocusBitData,
  FocusBitSettings,
  Locale,
  StreakData,
  TaskItem,
  TimerMode,
  TimerSnapshot,
} from '../types';
import { ALARM_REPEAT_MODES, CHIME_PRESETS } from '../types';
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
  alarmRepeatMode: 'repeat3',
  chimePreset: 'retroChime',
};

const VALID_LOCALES: ReadonlySet<Locale> = new Set(['en', 'pl']);

export interface ResolveLocaleInput {
  pathname: string;
  savedLocale?: string | null;
  languages?: readonly string[] | null;
}

export function resolveInitialLocale({
  pathname,
  savedLocale,
  languages,
}: ResolveLocaleInput): Locale {
  if (pathname === '/pl' || pathname.startsWith('/pl/')) {
    return 'pl';
  }
  if (savedLocale === 'pl' || savedLocale === 'en') {
    return savedLocale;
  }
  const preferred = languages?.find((lang) => typeof lang === 'string' && lang.trim().length > 0);
  return preferred?.trim().toLowerCase().startsWith('pl') ? 'pl' : 'en';
}

export function getBrowserLanguages(): readonly string[] {
  if (typeof navigator === 'undefined') {
    return [];
  }
  if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
    return navigator.languages;
  }
  return typeof navigator.language === 'string' && navigator.language.trim()
    ? [navigator.language]
    : [];
}
const VALID_TIMER_MODES: ReadonlySet<TimerMode> = new Set(['focus', 'shortBreak', 'longBreak']);
const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

function parseDateKeyToLocalMidnight(key: unknown): Date | null {
  if (typeof key !== 'string') {
    return null;
  }
  const match = DATE_KEY_PATTERN.exec(key);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

function sanitizeStreak(raw: unknown): StreakData | undefined {
  if (!isPlainObject(raw)) {
    return undefined;
  }
  const count = toNonNegativeInt(raw.count);
  const lastDate = parseDateKeyToLocalMidnight(raw.lastDate) ? (raw.lastDate as string) : null;
  if (count <= 0 || lastDate === null) {
    return undefined;
  }
  return { count, lastDate };
}

function sanitizeTimerSnapshot(raw: unknown): TimerSnapshot | undefined {
  if (!isPlainObject(raw) || !VALID_TIMER_MODES.has(raw.mode as TimerMode)) {
    return undefined;
  }
  const remainingMs = toNonNegativeInt(raw.remainingMs, -1);
  if (remainingMs < 0) {
    return undefined;
  }
  const rawIsRunning = typeof raw.isRunning === 'boolean' ? raw.isRunning : false;
  const targetEndMs =
    typeof raw.targetEndMs === 'number' && Number.isFinite(raw.targetEndMs) && raw.targetEndMs > 0
      ? Math.round(raw.targetEndMs)
      : null;
  const isRunning = rawIsRunning && targetEndMs !== null;
  const completedFocusBlocks = toNonNegativeInt(raw.completedFocusBlocks);

  return {
    mode: raw.mode as TimerMode,
    remainingMs,
    targetEndMs: isRunning ? targetEndMs : null,
    isRunning,
    completedFocusBlocks,
  };
}

function deriveStreakFromDailyStats(
  dailyStats: Record<string, DailyStats>,
  today: Date,
): StreakData {
  const hasBlocksAtOffset = (daysAgo: number): boolean => {
    const key = getLocalDateKey(shiftLocalDays(today, -daysAgo));
    return (dailyStats[key]?.completedBlocks ?? 0) >= 1;
  };

  const startOffset = hasBlocksAtOffset(0) ? 0 : 1;
  if (!hasBlocksAtOffset(startOffset)) {
    return { count: 0, lastDate: null };
  }

  let count = 0;
  let offset = startOffset;
  while (hasBlocksAtOffset(offset)) {
    count += 1;
    offset += 1;
  }

  return {
    count,
    lastDate: getLocalDateKey(shiftLocalDays(today, -startOffset)),
  };
}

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
    alarmRepeatMode:
      ALARM_REPEAT_MODES.find((mode) => mode === raw.alarmRepeatMode) ?? DEFAULT_SETTINGS.alarmRepeatMode,
    chimePreset:
      CHIME_PRESETS.find((preset) => preset === raw.chimePreset) ?? DEFAULT_SETTINGS.chimePreset,
  };
}

/**
 * Loads and sanitizes FocusBit settings from focusbit_settings_v1 safely.
 */
export function loadSettings(
  storage?: StorageLike | null,
  options?: { pathname?: string; languages?: readonly string[] | null },
): FocusBitSettings {
  const pathname = options?.pathname ?? '';
  const languages = options?.languages;
  const fallbackLocale =
    options !== undefined ? resolveInitialLocale({ pathname, languages }) : DEFAULT_SETTINGS.locale;
  const defaults: FocusBitSettings = { ...DEFAULT_SETTINGS, locale: fallbackLocale };

  const store = resolveStorage(storage);
  if (!store) {
    return defaults;
  }
  try {
    const raw = store.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return defaults;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) {
      return defaults;
    }
    const sanitized = sanitizeSettings(parsed);
    if (options !== undefined) {
      const hasSavedLocale = VALID_LOCALES.has(parsed.locale as Locale);
      const locale = resolveInitialLocale({
        pathname,
        savedLocale: hasSavedLocale ? (parsed.locale as Locale) : null,
        languages,
      });
      return { ...sanitized, locale };
    }
    return sanitized;
  } catch {
    return defaults;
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

  const safe = Number.isNaN(today.getTime()) ? new Date() : today;
  const todayMidnight = new Date(safe.getFullYear(), safe.getMonth(), safe.getDate());

  const pruned: Record<string, DailyStats> = {};
  for (const [key, entry] of Object.entries(dailyStats)) {
    const keyDate = parseDateKeyToLocalMidnight(key);
    if (!keyDate || !isPlainObject(entry)) {
      continue;
    }
    const diffDays = Math.round((todayMidnight.getTime() - keyDate.getTime()) / MS_PER_DAY);
    // Keep entries within retention window and avoid wiping newer entries on system clock rollback.
    if (diffDays >= safeKeepDays) {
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
    const streak = sanitizeStreak(parsed.streak);
    const timerSnapshot = sanitizeTimerSnapshot(parsed.timerSnapshot);

    const loaded: FocusBitData = {
      tasks,
      activeTaskId,
      dailyStats,
    };
    if (streak) {
      loaded.streak = streak;
    }
    if (timerSnapshot) {
      loaded.timerSnapshot = timerSnapshot;
    }
    return loaded;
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
 * Toggles completion state for the specified task and advances activeTaskId when completing the active task.
 */
export function toggleTaskDone(data: FocusBitData, taskId: string): FocusBitData {
  const targetIndex = data.tasks.findIndex((task) => task.id === taskId);
  if (targetIndex === -1) {
    return data;
  }

  const targetTask = data.tasks[targetIndex];
  const nextDone = !targetTask.done;
  const tasks = data.tasks.map((task, idx) =>
    idx === targetIndex ? { ...task, done: nextDone } : task,
  );

  let nextActiveTaskId = data.activeTaskId;
  if (data.activeTaskId === taskId && !targetTask.done && nextDone) {
    const nextAfter = tasks.slice(targetIndex + 1).find((task) => !task.done);
    const nextBefore = tasks.slice(0, targetIndex).find((task) => !task.done);
    nextActiveTaskId = nextAfter?.id ?? nextBefore?.id ?? null;
  }

  return {
    ...data,
    tasks,
    activeTaskId: nextActiveTaskId,
  };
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

  const yesterdayKey = getLocalDateKey(shiftLocalDays(now, -1));
  const sanitizedPrev = sanitizeStreak(data.streak);
  const baseStreak = sanitizedPrev ?? deriveStreakFromDailyStats(data.dailyStats, now);

  let nextStreak: StreakData;
  if (!baseStreak.lastDate || baseStreak.count <= 0) {
    nextStreak = { count: 1, lastDate: todayKey };
  } else if (baseStreak.lastDate > todayKey) {
    // Monotonic guard on temporary OS clock rollback: keep existing streak without resetting or regressing lastDate.
    nextStreak = { count: baseStreak.count, lastDate: baseStreak.lastDate };
  } else if (baseStreak.lastDate === todayKey) {
    nextStreak = { count: Math.max(1, baseStreak.count), lastDate: todayKey };
  } else if (baseStreak.lastDate === yesterdayKey) {
    nextStreak = { count: baseStreak.count + 1, lastDate: todayKey };
  } else {
    nextStreak = { count: 1, lastDate: todayKey };
  }

  return {
    ...data,
    tasks,
    dailyStats: nextDailyStats,
    streak: nextStreak,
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
  const yesterdayKey = getLocalDateKey(shiftLocalDays(today, -1));
  const todayEntry = data.dailyStats[todayKey];
  const todayBlocks = todayEntry?.completedBlocks ?? 0;
  const todayMinutes = todayEntry?.focusMinutes ?? 0;

  const derivedStreak = deriveStreakFromDailyStats(data.dailyStats, today);
  const storedStreak = sanitizeStreak(data.streak);
  let streakDays = derivedStreak.count;

  if (
    storedStreak &&
    storedStreak.lastDate &&
    (storedStreak.lastDate === todayKey ||
      storedStreak.lastDate === yesterdayKey ||
      storedStreak.lastDate > todayKey)
  ) {
    streakDays = Math.max(derivedStreak.count, storedStreak.count);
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
