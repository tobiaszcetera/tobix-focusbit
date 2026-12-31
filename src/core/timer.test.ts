import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { TRANSLATIONS } from '../i18n';
import { CHIME_PRESETS, type FocusBitData, type FocusBitSettings } from '../types';
import { startAlarm } from './alarm';
import { FocusAudioEngine } from './audio';
import {
  addTask,
  clearCompletedTasks,
  computeStats,
  DATA_STORAGE_KEY,
  DEFAULT_SETTINGS,
  deleteTask,
  getLocalDateKey,
  loadData,
  loadSettings,
  MAX_TASK_TITLE_LENGTH,
  pruneDailyStats,
  recordCompletedFocusSession,
  resolveInitialLocale,
  RETENTION_DAYS,
  sanitizeSettings,
  saveData,
  saveSettings,
  selectActiveTask,
  SETTINGS_STORAGE_KEY,
  toggleTaskDone,
  type StorageLike,
} from './storage';
import {
  clampDuration,
  completePhase,
  createInitialTimerState,
  DURATION_LIMITS,
  formatCountdown,
  formatDocumentTitle,
  getModeDurationMs,
  pauseTimer,
  resetTimer,
  resolveCompletionTimestamp,
  restoreTimerFromSnapshot,
  skipPhase,
  startTimer,
  switchMode,
  syncIdleTimerDuration,
  tickTimer,
} from './timer';

function createMemoryStorage(initial: Record<string, string> = {}): {
  storage: StorageLike;
  store: Map<string, string>;
} {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    store,
    storage: {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => {
        store.set(key, value);
      },
    },
  };
}

describe('timer core logic', () => {
  for (const [mode, key, max] of [
    ['focus', 'focusMinutes', 120],
    ['shortBreak', 'shortBreakMinutes', 60],
    ['longBreak', 'longBreakMinutes', 90],
  ] as const) {
    it(`validates custom ${mode} minutes in settings and countdowns`, () => {
      for (const [input, expected] of [
        [-1, 1],
        [0, 1],
        [1, 1],
        [max, max],
        [max + 1, max],
        [NaN, DEFAULT_SETTINGS[key]],
      ]) {
        const settings = { ...DEFAULT_SETTINGS, [key]: input };
        const label = `${key} = ${input}`;
        assert.equal(sanitizeSettings(settings)[key], expected, label);
        assert.equal(getModeDurationMs(mode, settings), expected * 60_000, label);
      }
    });
  }

  it('computes drift-free countdown across background tab sleep', () => {
    const settings: FocusBitSettings = { ...DEFAULT_SETTINGS, focusMinutes: 25 };
    const t0 = 1_700_000_000_000;
    const initial = createInitialTimerState(settings);
    assert.equal(initial.durationMs, 1_500_000);
    assert.equal(initial.remainingMs, 1_500_000);
    assert.equal(initial.status, 'idle');

    const running = startTimer(initial, t0);
    assert.equal(running.status, 'running');
    assert.equal(running.targetEndMs, t0 + 1_500_000);

    // Simulate browser tab throttling: next tick arrives 90_000 ms later.
    const afterSleep = tickTimer(running, t0 + 90_000);
    assert.equal(afterSleep.completed, false);
    assert.equal(afterSleep.state.remainingMs, 1_410_000);
    assert.equal(afterSleep.state.targetEndMs, t0 + 1_500_000);

    // Jump past targetEndMs.
    const finished = tickTimer(afterSleep.state, t0 + 1_505_000);
    assert.equal(finished.completed, true);
    assert.equal(finished.state.remainingMs, 0);
    assert.equal(finished.state.targetEndMs, null);
    assert.equal(finished.state.status, 'idle');

    // Subsequent tick while idle does nothing.
    const idleTick = tickTimer(finished.state, t0 + 1_510_000);
    assert.equal(idleTick.completed, false);
    assert.equal(idleTick.state, finished.state);
  });

  it('handles pause and resume with exact remaining time', () => {
    const t0 = 10_000;
    const initial = createInitialTimerState(DEFAULT_SETTINGS);
    const running = startTimer(initial, t0);

    const paused = pauseTimer(running, t0 + 31_250);
    assert.equal(paused.status, 'paused');
    assert.equal(paused.remainingMs, 1_500_000 - 31_250);
    assert.equal(paused.targetEndMs, null);

    // Pausing an already paused timer is a no-op.
    assert.equal(pauseTimer(paused, t0 + 50_000), paused);

    // Resume 100s later.
    const resumed = startTimer(paused, t0 + 131_250);
    assert.equal(resumed.status, 'running');
    assert.equal(resumed.targetEndMs, t0 + 131_250 + (1_500_000 - 31_250));

    const done = tickTimer(resumed, resumed.targetEndMs!);
    assert.equal(done.completed, true);
    assert.equal(done.state.remainingMs, 0);
  });

  it('supports reset, switchMode, and idle-only settings sync', () => {
    const settings1: FocusBitSettings = { ...DEFAULT_SETTINGS, focusMinutes: 25 };
    const settings2: FocusBitSettings = { ...DEFAULT_SETTINGS, focusMinutes: 50, shortBreakMinutes: 10 };

    const idle = createInitialTimerState(settings1, 'focus', 2);
    const syncedIdle = syncIdleTimerDuration(idle, settings2);
    assert.equal(syncedIdle.durationMs, 50 * 60_000);
    assert.equal(syncedIdle.remainingMs, 50 * 60_000);

    const running = startTimer(idle, 1_000);
    assert.equal(syncIdleTimerDuration(running, settings2), running);
    const paused = pauseTimer(running, 2_000);
    assert.equal(syncIdleTimerDuration(paused, settings2), paused);

    const switched = switchMode(running, 'shortBreak', settings2);
    assert.equal(switched.mode, 'shortBreak');
    assert.equal(switched.status, 'idle');
    assert.equal(switched.durationMs, 10 * 60_000);
    assert.equal(switched.completedFocusBlocks, 2);

    const reset = resetTimer(startTimer(switched, 5_000), settings1);
    assert.equal(reset.mode, 'shortBreak');
    assert.equal(reset.status, 'idle');
    assert.equal(reset.durationMs, 5 * 60_000);
    assert.equal(reset.completedFocusBlocks, 2);
  });

  it('transitions through full 4-block Pomodoro cycle and respects autoStart options', () => {
    const settings: FocusBitSettings = {
      ...DEFAULT_SETTINGS,
      focusMinutes: 25,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      longBreakInterval: 4,
      autoStartBreaks: false,
      autoStartFocus: false,
    };

    let state = createInitialTimerState(settings);

    // Blocks 1..3 -> Short Break
    for (let block = 1; block <= 3; block += 1) {
      const focusDone = completePhase(state, settings, 1_000);
      assert.equal(focusDone.completedMode, 'focus');
      assert.equal(focusDone.completedMinutes, 25);
      assert.equal(focusDone.nextState.mode, 'shortBreak');
      assert.equal(focusDone.nextState.completedFocusBlocks, block);
      assert.equal(focusDone.nextState.status, 'idle');

      const breakDone = completePhase(focusDone.nextState, settings, 2_000);
      assert.equal(breakDone.completedMode, 'shortBreak');
      assert.equal(breakDone.nextState.mode, 'focus');
      assert.equal(breakDone.nextState.completedFocusBlocks, block);
      assert.equal(breakDone.nextState.status, 'idle');
      state = breakDone.nextState;
    }

    // Block 4 -> Long Break
    const fourthFocusDone = completePhase(state, settings, 3_000);
    assert.equal(fourthFocusDone.nextState.mode, 'longBreak');
    assert.equal(fourthFocusDone.nextState.completedFocusBlocks, 4);

    // Long Break -> Focus with cycle reset to 0
    const longBreakDone = completePhase(fourthFocusDone.nextState, settings, 4_000);
    assert.equal(longBreakDone.completedMode, 'longBreak');
    assert.equal(longBreakDone.nextState.mode, 'focus');
    assert.equal(longBreakDone.nextState.completedFocusBlocks, 0);

    // Auto-start breaks & focus
    const autoSettings: FocusBitSettings = {
      ...settings,
      autoStartBreaks: true,
      autoStartFocus: true,
    };
    const autoBreak = completePhase(createInitialTimerState(autoSettings), autoSettings, 50_000);
    assert.equal(autoBreak.nextState.status, 'running');
    assert.equal(autoBreak.nextState.targetEndMs, 50_000 + 5 * 60_000);

    const autoFocus = completePhase(autoBreak.nextState, autoSettings, 60_000);
    assert.equal(autoFocus.nextState.mode, 'focus');
    assert.equal(autoFocus.nextState.status, 'running');
    assert.equal(autoFocus.nextState.targetEndMs, 60_000 + 25 * 60_000);
  });

  it('does not increment Pomodoro cycle counter when skipping a phase', () => {
    const settings: FocusBitSettings = {
      ...DEFAULT_SETTINGS,
      longBreakInterval: 4,
      autoStartBreaks: false,
      autoStartFocus: false,
    };

    const initial = createInitialTimerState(settings, 'focus', 1);
    const skippedFocus = skipPhase(initial, settings, 5_000);
    assert.equal(skippedFocus.completedMode, 'focus');
    assert.equal(skippedFocus.nextState.mode, 'shortBreak');
    assert.equal(skippedFocus.nextState.completedFocusBlocks, 1);

    const skippedBreak = skipPhase(skippedFocus.nextState, settings, 6_000);
    assert.equal(skippedBreak.nextState.mode, 'focus');
    assert.equal(skippedBreak.nextState.completedFocusBlocks, 1);
  });

  it('attributes midnight rollover completion to min(now, previousTargetEndMs)', () => {
    const scheduledEnd = new Date(2026, 11, 17, 23, 59, 55).getTime();
    const morningWake = new Date(2026, 11, 18, 8, 0, 10).getTime();
    const earlyManual = new Date(2026, 11, 17, 23, 50, 0).getTime();

    const rolloverTimestamp = resolveCompletionTimestamp(morningWake, scheduledEnd);
    assert.equal(rolloverTimestamp, scheduledEnd);
    assert.equal(getLocalDateKey(new Date(rolloverTimestamp)), '2026-12-17');

    assert.equal(resolveCompletionTimestamp(earlyManual, scheduledEnd), earlyManual);
    assert.equal(resolveCompletionTimestamp(morningWake, null), morningWake);
  });

  it('clamps durations and formats countdowns and localized document titles', () => {
    assert.equal(clampDuration(NaN, 1, 120, 25), 25);
    assert.equal(clampDuration(0, DURATION_LIMITS.focusMin, DURATION_LIMITS.focusMax, 25), 1);
    assert.equal(clampDuration(999, DURATION_LIMITS.focusMin, DURATION_LIMITS.focusMax, 25), 120);
    assert.equal(
      getModeDurationMs('longBreak', { ...DEFAULT_SETTINGS, longBreakMinutes: 500 }),
      90 * 60_000,
    );

    assert.equal(formatCountdown(-100), '00:00');
    assert.equal(formatCountdown(0), '00:00');
    assert.equal(formatCountdown(1), '00:01');
    assert.equal(formatCountdown(1_500_000), '25:00');
    assert.equal(formatCountdown(120 * 60_000), '120:00');

    const idle = createInitialTimerState(DEFAULT_SETTINGS);
    assert.equal(formatDocumentTitle(idle, TRANSLATIONS.en), TRANSLATIONS.en.documentTitle.idle);
    assert.match(formatDocumentTitle(idle, TRANSLATIONS.pl), /Minimalistyczny timer Pomodoro/);

    const running = startTimer(idle, 0);
    assert.equal(formatDocumentTitle(running, TRANSLATIONS.pl), '25:00 - Skupienie | FocusBit Timer');

    const paused = pauseTimer(running, 60_000);
    assert.equal(formatDocumentTitle(paused, TRANSLATIONS.en), '[24:00] Focus (Paused) | FocusBit Timer');
  });
});

describe('storage and sanitization', () => {
  it('uses defaults for valid JSON with a non-object root in either store', () => {
    for (const raw of ['null', '[]', 'false', '42', '"text"']) {
      const { storage } = createMemoryStorage({
        [SETTINGS_STORAGE_KEY]: raw,
        [DATA_STORAGE_KEY]: raw,
      });
      assert.deepEqual(loadSettings(storage), DEFAULT_SETTINGS, raw);
      assert.deepEqual(loadData(storage), { tasks: [], activeTaskId: null, dailyStats: {} }, raw);
    }
  });

  it('defaults mistyped settings without losing valid preferences', () => {
    const { storage } = createMemoryStorage({
      [SETTINGS_STORAGE_KEY]: JSON.stringify({
        locale: 'pl',
        focusMinutes: '45',
        shortBreakMinutes: true,
        longBreakMinutes: null,
        longBreakInterval: [3],
        autoStartFocus: 'false',
        soundEnabled: 0,
        soundVolume: {},
        chimePreset: [],
      }),
    });
    assert.deepEqual(loadSettings(storage), { ...DEFAULT_SETTINGS, locale: 'pl' });
  });

  it('discards mistyped task and session fields while retaining valid daily stats', () => {
    const dailyStats = {
      '2026-12-17': { date: '2026-12-17', completedBlocks: 2, focusMinutes: 50 },
    };
    const { storage } = createMemoryStorage({
      [DATA_STORAGE_KEY]: JSON.stringify({
        tasks: { id: 't1', title: 'Read' },
        activeTaskId: 1,
        streak: '2',
        timerSnapshot: [],
        dailyStats,
      }),
    });
    assert.deepEqual(loadData(storage, new Date(2026, 11, 17)), {
      tasks: [],
      activeTaskId: null,
      dailyStats,
    });
  });

  it('ignores legacy ambientMode without resetting other v1 settings', () => {
    const legacy = {
      locale: 'pl', focusMinutes: 48, shortBreakMinutes: 8, longBreakMinutes: 22,
      longBreakInterval: 3, autoStartBreaks: true, autoStartFocus: true,
      soundEnabled: false, soundVolume: 35,
    };
    for (const ambientMode of ['rain', 'brown', 'off', null]) {
      const raw = { ...legacy, ambientMode };
      const { storage, store } = createMemoryStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify(raw) });
      const expected = { ...legacy, chimePreset: 'retroChime', alarmRepeatMode: 'repeat3' };
      assert.deepEqual(sanitizeSettings(raw), expected);
      assert.deepEqual(loadSettings(storage), expected);
      saveSettings(loadSettings(storage), storage);
      assert.deepEqual(JSON.parse(store.get(SETTINGS_STORAGE_KEY)!), expected);
      assert.deepEqual([...store.keys()], ['focusbit_settings_v1']);
    }
  });

  it('round-trips all chime presets and defaults missing or invalid values to retroChime', () => {
    const { storage } = createMemoryStorage();
    for (const chimePreset of ['retroChime', 'victory8Bit', 'softBell', 'doublePulse'] as const) {
      saveSettings({ ...DEFAULT_SETTINGS, chimePreset }, storage);
      assert.equal(loadSettings(storage).chimePreset, chimePreset);
      assert.equal(sanitizeSettings({ chimePreset, ambientMode: 'rain' }).chimePreset, chimePreset);
    }
    for (const chimePreset of [undefined, null, 2, 'rain', ['softBell']]) {
      assert.equal(sanitizeSettings({ chimePreset }).chimePreset, 'retroChime');
    }
  });

  it('sanitizes corrupted JSON, invalid types, and out-of-range settings using exact keys', () => {
    const { storage, store } = createMemoryStorage({
      [SETTINGS_STORAGE_KEY]: '{bad json',
      [DATA_STORAGE_KEY]: 'not-json-either',
    });

    assert.deepEqual(loadSettings(storage), DEFAULT_SETTINGS);
    assert.deepEqual(loadData(storage, new Date(2026, 11, 17)), {
      tasks: [],
      activeTaskId: null,
      dailyStats: {},
    });

    const dirtySettings = sanitizeSettings({
      locale: 'de',
      focusMinutes: 999,
      shortBreakMinutes: -10,
      longBreakMinutes: 'invalid',
      longBreakInterval: 99,
      autoStartBreaks: 'yes',
      autoStartFocus: true,
      soundEnabled: false,
      soundVolume: 150,
      chimePreset: 'invalid',
    });

    assert.deepEqual(dirtySettings, {
      locale: 'en',
      focusMinutes: 120,
      shortBreakMinutes: 1,
      longBreakMinutes: 15,
      longBreakInterval: 12,
      autoStartBreaks: false,
      autoStartFocus: true,
      soundEnabled: false,
      soundVolume: 100,
      alarmRepeatMode: 'repeat3',
      chimePreset: 'retroChime',
    });

    saveSettings(dirtySettings, storage);
    assert.deepEqual([...store.keys()].sort(), [DATA_STORAGE_KEY, SETTINGS_STORAGE_KEY]);
    assert.deepEqual(loadSettings(storage), dirtySettings);

    // Corrupted data payload sanitization
    storage.setItem(
      DATA_STORAGE_KEY,
      JSON.stringify({
        tasks: [
          { id: 't1', title: `  ${'a'.repeat(150)}  `, done: 'nope', completedPomodoros: -3, createdAt: 100 },
          { id: 't1', title: 'duplicate id', done: false, completedPomodoros: 2, createdAt: 200 },
          { id: 't2', title: '   ', done: false, completedPomodoros: 0, createdAt: 300 },
          null,
        ],
        activeTaskId: 'missing-id',
        dailyStats: {
          '2026-12-17': { date: '2026-12-17', completedBlocks: 3, focusMinutes: 75 },
          '2026-10-01': { date: '2026-10-01', completedBlocks: 5, focusMinutes: 125 },
          'bad-key': { date: 'bad-key', completedBlocks: 1, focusMinutes: 25 },
        },
      }),
    );

    const loaded = loadData(storage, new Date(2026, 11, 17));
    assert.equal(loaded.tasks.length, 1);
    assert.equal(loaded.tasks[0].id, 't1');
    assert.equal(loaded.tasks[0].title.length, MAX_TASK_TITLE_LENGTH);
    assert.equal(loaded.tasks[0].done, false);
    assert.equal(loaded.tasks[0].completedPomodoros, 0);
    assert.equal(loaded.activeTaskId, null);
    assert.deepEqual(Object.keys(loaded.dailyStats), ['2026-12-17']);
  });

  it('survives throwing storage implementations without crashing', () => {
    const throwingStorage: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };

    assert.deepEqual(loadSettings(throwingStorage), DEFAULT_SETTINGS);
    assert.doesNotThrow(() => saveSettings(DEFAULT_SETTINGS, throwingStorage));
    assert.deepEqual(loadData(throwingStorage), {
      tasks: [],
      activeTaskId: null,
      dailyStats: {},
    });
    assert.doesNotThrow(() =>
      saveData({ tasks: [], activeTaskId: null, dailyStats: {} }, throwingStorage),
    );
  });

  it('formats local date keys and prunes dailyStats to last 30 local days', () => {
    // 00:15 local time on Jan 1 must stay 2026-01-01 even in UTC+ timezones.
    const localMidnightPlus = new Date(2026, 0, 1, 0, 15, 0);
    assert.equal(getLocalDateKey(localMidnightPlus), '2026-01-01');

    const today = new Date(2026, 11, 17, 12, 0, 0);
    const keepBoundary = new Date(2026, 11, 17 - (RETENTION_DAYS - 1), 12, 0, 0);
    const pruneBoundary = new Date(2026, 11, 17 - RETENTION_DAYS, 12, 0, 0);

    const todayKey = getLocalDateKey(today);
    const keepKey = getLocalDateKey(keepBoundary);
    const pruneKey = getLocalDateKey(pruneBoundary);

    const pruned = pruneDailyStats(
      {
        [todayKey]: { date: todayKey, completedBlocks: 2, focusMinutes: 50 },
        [keepKey]: { date: keepKey, completedBlocks: 1, focusMinutes: 25 },
        [pruneKey]: { date: pruneKey, completedBlocks: 4, focusMinutes: 100 },
      },
      today,
      RETENTION_DAYS,
    );

    assert.ok(pruned[todayKey]);
    assert.ok(pruned[keepKey]);
    assert.equal(pruned[pruneKey], undefined);
  });

  it('computes today stats, streaks, and 7-day bars accurately', () => {
    const today = new Date(2026, 11, 17, 15, 0, 0); // Thursday
    const keyFor = (offset: number) =>
      getLocalDateKey(new Date(2026, 11, 17 + offset, 12, 0, 0));

    // Active streak preserved when today still has 0 blocks, yesterday & day before >= 1
    const preservedData: FocusBitData = {
      tasks: [],
      activeTaskId: null,
      dailyStats: {
        [keyFor(-1)]: { date: keyFor(-1), completedBlocks: 2, focusMinutes: 50 },
        [keyFor(-2)]: { date: keyFor(-2), completedBlocks: 1, focusMinutes: 25 },
        [keyFor(-4)]: { date: keyFor(-4), completedBlocks: 3, focusMinutes: 75 },
      },
    };
    const preservedStats = computeStats(preservedData, TRANSLATIONS.en.stats.weekdaysShort, today);
    assert.equal(preservedStats.todayBlocks, 0);
    assert.equal(preservedStats.todayMinutes, 0);
    assert.equal(preservedStats.streakDays, 2);
    assert.equal(preservedStats.last7Days.length, 7);
    assert.equal(preservedStats.last7Days[0].date, keyFor(-6));
    assert.equal(preservedStats.last7Days[0].isToday, false);
    assert.equal(preservedStats.last7Days[6].date, keyFor(0));
    assert.equal(preservedStats.last7Days[6].isToday, true);
    assert.equal(preservedStats.last7Days[6].label, 'Thu');

    // Streak increments when today gets a block
    const withToday = recordCompletedFocusSession(preservedData, 25, today);
    const activeStats = computeStats(withToday, TRANSLATIONS.en.stats.weekdaysShort, today);
    assert.equal(activeStats.todayBlocks, 1);
    assert.equal(activeStats.todayMinutes, 25);
    assert.equal(activeStats.streakDays, 3);

    // Streak resets to 0 when yesterday was missed
    const brokenData: FocusBitData = {
      tasks: [],
      activeTaskId: null,
      dailyStats: {
        [keyFor(-2)]: { date: keyFor(-2), completedBlocks: 4, focusMinutes: 100 },
      },
    };
    const brokenStats = computeStats(brokenData, TRANSLATIONS.en.stats.weekdaysShort, today);
    assert.equal(brokenStats.streakDays, 0);
  });

  it('preserves streak beyond 30-day dailyStats retention and resists OS clock rollback', () => {
    let evolving: FocusBitData = { tasks: [], activeTaskId: null, dailyStats: {} };
    const startDay = new Date(2026, 9, 1, 12, 0, 0); // Oct 1, 2026
    for (let dayIndex = 0; dayIndex < 45; dayIndex += 1) {
      const dayDate = new Date(
        startDay.getFullYear(),
        startDay.getMonth(),
        startDay.getDate() + dayIndex,
        12,
        0,
        0,
      );
      evolving = recordCompletedFocusSession(evolving, 25, dayDate);
    }

    const day45 = new Date(
      startDay.getFullYear(),
      startDay.getMonth(),
      startDay.getDate() + 44,
      12,
      0,
      0,
    );
    const { storage } = createMemoryStorage();
    saveData(evolving, storage);
    const reloaded = loadData(storage, day45);

    assert.equal(Object.keys(reloaded.dailyStats).length, RETENTION_DAYS);
    assert.equal(reloaded.streak?.count, 45);
    assert.equal(reloaded.streak?.lastDate, getLocalDateKey(day45));

    const stats = computeStats(reloaded, TRANSLATIONS.en.stats.weekdaysShort, day45);
    assert.equal(stats.streakDays, 45);

    // Simulate temporary clock rollback by 1 day: streak stays intact at 45
    const rolledBack = new Date(
      startDay.getFullYear(),
      startDay.getMonth(),
      startDay.getDate() + 43,
      12,
      0,
      0,
    );
    const afterRollback = recordCompletedFocusSession(reloaded, 25, rolledBack);
    assert.equal(afterRollback.streak?.count, 45);
    assert.equal(afterRollback.streak?.lastDate, getLocalDateKey(day45));
    const rollbackStats = computeStats(afterRollback, TRANSLATIONS.en.stats.weekdaysShort, rolledBack);
    assert.equal(rollbackStats.streakDays, 45);
  });

  it('persists, restores, and sanitizes timerSnapshot in focusbit_data_v1', () => {
    const { storage } = createMemoryStorage();
    const settings: FocusBitSettings = { ...DEFAULT_SETTINGS, focusMinutes: 25 };
    const t0 = new Date(2026, 11, 17, 23, 45, 0).getTime();

    // Active running timer snapshot restores exact remaining countdown
    saveData(
      {
        tasks: [],
        activeTaskId: null,
        dailyStats: {},
        timerSnapshot: {
          mode: 'focus',
          remainingMs: 25 * 60_000,
          targetEndMs: t0 + 25 * 60_000,
          isRunning: true,
          completedFocusBlocks: 2,
        },
      },
      storage,
    );

    const loadedRunning = loadData(storage, new Date(t0 + 10_000));
    const restoredRunning = restoreTimerFromSnapshot(
      loadedRunning.timerSnapshot,
      settings,
      t0 + 10 * 60_000,
    );
    assert.equal(restoredRunning.state.status, 'running');
    assert.equal(restoredRunning.state.remainingMs, 15 * 60_000);
    assert.equal(restoredRunning.state.completedFocusBlocks, 2);
    assert.equal(restoredRunning.expiredFocusCompletion, null);

    // Expired overnight running focus snapshot attributes completion to targetEndMs day
    const morning = new Date(2026, 11, 18, 8, 30, 0).getTime();
    const restoredExpired = restoreTimerFromSnapshot(
      {
        mode: 'focus',
        remainingMs: 5 * 60_000,
        targetEndMs: new Date(2026, 11, 17, 23, 59, 0).getTime(),
        isRunning: true,
        completedFocusBlocks: 1,
      },
      settings,
      morning,
    );
    assert.equal(restoredExpired.state.mode, 'shortBreak');
    assert.equal(restoredExpired.state.completedFocusBlocks, 2);
    assert.ok(restoredExpired.expiredFocusCompletion);
    assert.equal(
      getLocalDateKey(new Date(restoredExpired.expiredFocusCompletion!.completedAtMs)),
      '2026-12-17',
    );

    // Corrupted/malformed timerSnapshot payload is discarded safely
    storage.setItem(
      DATA_STORAGE_KEY,
      JSON.stringify({
        tasks: [],
        activeTaskId: null,
        dailyStats: {},
        streak: { count: -4, lastDate: 'invalid' },
        timerSnapshot: {
          mode: 'hyperFocus',
          remainingMs: 'bad',
          targetEndMs: -1,
          isRunning: 'yes',
        },
      }),
    );
    const sanitized = loadData(storage, new Date(2026, 11, 17));
    assert.equal(sanitized.streak, undefined);
    assert.equal(sanitized.timerSnapshot, undefined);
  });

  it('handles task CRUD, 120-char cap, pomodoro increments, and clearing done tasks', () => {
    const empty: FocusBitData = { tasks: [], activeTaskId: null, dailyStats: {} };

    // Ignore empty/whitespace
    assert.equal(addTask(empty, '   ', 1000), empty);

    // Trim & cap at 120 chars; auto-select first task
    const longTitle = `  ${'x'.repeat(140)}  `;
    const withFirst = addTask(empty, longTitle, 1000);
    assert.equal(withFirst.tasks.length, 1);
    assert.equal(withFirst.tasks[0].title.length, 120);
    assert.equal(withFirst.activeTaskId, withFirst.tasks[0].id);

    // Second task preserves existing activeTaskId
    const withSecond = addTask(withFirst, 'Write unit tests', 1000);
    assert.equal(withSecond.tasks.length, 2);
    assert.equal(withSecond.activeTaskId, withFirst.tasks[0].id);
    assert.notEqual(withSecond.tasks[0].id, withSecond.tasks[1].id);

    // Record completed focus session increments active task pomodoros
    const today = new Date(2026, 11, 17, 10, 0, 0);
    const recorded = recordCompletedFocusSession(withSecond, 25, today);
    assert.equal(recorded.tasks[0].completedPomodoros, 1);
    assert.equal(recorded.tasks[1].completedPomodoros, 0);
    assert.equal(recorded.dailyStats['2026-12-17'].completedBlocks, 1);
    assert.equal(recorded.dailyStats['2026-12-17'].focusMinutes, 25);

    // Select, toggle done, clear completed
    const selectedSecond = selectActiveTask(recorded, withSecond.tasks[1].id);
    assert.equal(selectedSecond.activeTaskId, withSecond.tasks[1].id);

    const toggledFirst = toggleTaskDone(selectedSecond, withFirst.tasks[0].id);
    assert.equal(toggledFirst.tasks[0].done, true);

    const cleared = clearCompletedTasks(toggledFirst);
    assert.equal(cleared.tasks.length, 1);
    assert.equal(cleared.tasks[0].id, withSecond.tasks[1].id);
    assert.equal(cleared.activeTaskId, withSecond.tasks[1].id);

    // Deleting active task resets activeTaskId to null
    const deleted = deleteTask(cleared, withSecond.tasks[1].id);
    assert.equal(deleted.tasks.length, 0);
    assert.equal(deleted.activeTaskId, null);
  });

  it('advances activeTaskId on completing the active task and preserves it for inactive tasks', () => {
    const baseData: FocusBitData = {
      tasks: [
        { id: 't1', title: 'Task 1', done: false, completedPomodoros: 0, createdAt: 1 },
        { id: 't2', title: 'Task 2', done: false, completedPomodoros: 0, createdAt: 2 },
        { id: 't3', title: 'Task 3', done: true, completedPomodoros: 1, createdAt: 3 },
        { id: 't4', title: 'Task 4', done: false, completedPomodoros: 0, createdAt: 4 },
      ],
      activeTaskId: 't2',
      dailyStats: {},
    };

    // Completing inactive task leaves activeTaskId unchanged
    const toggledInactive = toggleTaskDone(baseData, 't1');
    assert.equal(toggledInactive.tasks[0].done, true);
    assert.equal(toggledInactive.activeTaskId, 't2');

    const untoggledInactive = toggleTaskDone(toggledInactive, 't1');
    assert.equal(untoggledInactive.tasks[0].done, false);
    assert.equal(untoggledInactive.activeTaskId, 't2');

    // Completing active task picks the first !done task after its index (skipping already done t3)
    const afterNext = toggleTaskDone(baseData, 't2');
    assert.equal(afterNext.tasks[1].done, true);
    assert.equal(afterNext.activeTaskId, 't4');

    // Wrap-around: when no !done tasks exist after active index, picks first !done from start (skipping done ones)
    const wrapData: FocusBitData = {
      tasks: [
        { id: 't1', title: 'Task 1', done: true, completedPomodoros: 0, createdAt: 1 },
        { id: 't2', title: 'Task 2', done: false, completedPomodoros: 0, createdAt: 2 },
        { id: 't3', title: 'Task 3', done: false, completedPomodoros: 0, createdAt: 3 },
        { id: 't4', title: 'Task 4', done: true, completedPomodoros: 0, createdAt: 4 },
      ],
      activeTaskId: 't3',
      dailyStats: {},
    };
    const wrapped = toggleTaskDone(wrapData, 't3');
    assert.equal(wrapped.tasks[2].done, true);
    assert.equal(wrapped.activeTaskId, 't2');

    // Completing the last remaining open task sets activeTaskId to null
    const allCompleted = toggleTaskDone(wrapped, 't2');
    assert.equal(allCompleted.tasks[1].done, true);
    assert.equal(allCompleted.activeTaskId, null);

    // Unchecking an already-completed active task leaves activeTaskId unchanged
    const reactivated = toggleTaskDone(
      {
        tasks: [{ id: 't1', title: 'Only task', done: true, completedPomodoros: 0, createdAt: 1 }],
        activeTaskId: 't1',
        dailyStats: {},
      },
      't1',
    );
    assert.equal(reactivated.tasks[0].done, false);
    assert.equal(reactivated.activeTaskId, 't1');
  });
});

describe('resolveInitialLocale', () => {
  it('forces pl on /pl and /pl/ even when saved locale is en', () => {
    assert.equal(
      resolveInitialLocale({ pathname: '/pl', savedLocale: 'en', languages: ['en-US'] }),
      'pl',
    );
    assert.equal(
      resolveInitialLocale({ pathname: '/pl/', savedLocale: 'en', languages: ['en-US'] }),
      'pl',
    );
  });

  it('respects explicit saved locale on / over navigator languages', () => {
    assert.equal(
      resolveInitialLocale({ pathname: '/', savedLocale: 'en', languages: ['pl-PL', 'en-US'] }),
      'en',
    );
    assert.equal(
      resolveInitialLocale({ pathname: '/', savedLocale: 'pl', languages: ['en-US'] }),
      'pl',
    );
  });

  it('detects pl from languages when no locale is saved on /', () => {
    assert.equal(
      resolveInitialLocale({ pathname: '/', savedLocale: null, languages: ['pl-PL', 'en-US'] }),
      'pl',
    );
    assert.equal(
      resolveInitialLocale({ pathname: '/', savedLocale: undefined, languages: ['PL'] }),
      'pl',
    );
  });

  it('falls back to en on / without saved locale and non-pl or missing languages', () => {
    assert.equal(
      resolveInitialLocale({ pathname: '/', savedLocale: null, languages: ['en-US'] }),
      'en',
    );
    assert.equal(
      resolveInitialLocale({ pathname: '/', savedLocale: null, languages: [] }),
      'en',
    );
    assert.equal(
      resolveInitialLocale({ pathname: '/', savedLocale: null, languages: undefined }),
      'en',
    );
  });

  it('integrates with loadSettings without overriding existing settings keys', () => {
    const { storage, store } = createMemoryStorage();
    assert.equal(loadSettings(storage, { pathname: '/', languages: ['pl-PL'] }).locale, 'pl');
    assert.equal(loadSettings(storage, { pathname: '/', languages: ['en-US'] }).locale, 'en');
    assert.equal(loadSettings(storage, { pathname: '/pl/', languages: ['en-US'] }).locale, 'pl');

    // Missing locale field inside saved settings falls back to navigator.languages
    store.set(SETTINGS_STORAGE_KEY, JSON.stringify({ focusMinutes: 40 }));
    const withoutLocale = loadSettings(storage, { pathname: '/', languages: ['pl-PL'] });
    assert.equal(withoutLocale.locale, 'pl');
    assert.equal(withoutLocale.focusMinutes, 40);

    // Explicit saved 'en' is preserved on /, overridden to 'pl' on /pl/
    store.set(SETTINGS_STORAGE_KEY, JSON.stringify({ locale: 'en', focusMinutes: 50 }));
    assert.equal(loadSettings(storage, { pathname: '/', languages: ['pl-PL'] }).locale, 'en');
    const onPl = loadSettings(storage, { pathname: '/pl/', languages: ['en-US'] });
    assert.equal(onPl.locale, 'pl');
    assert.equal(onPl.focusMinutes, 50);
  });
});

describe('FocusAudioEngine', () => {
  it('safely no-ops when AudioContext is unavailable', () => {
    const engine = new FocusAudioEngine();
    assert.doesNotThrow(() => {
      engine.unlock();
      engine.playChime('focus', DEFAULT_SETTINGS);
      engine.playChime('shortBreak', DEFAULT_SETTINGS);
      engine.dispose();
    });
  });

  it('unlocks on demand, respects mute and volume, and cleans up all eight melodies', () => {
    const pitches: number[] = [];
    const peaks: number[] = [];
    const oscillators: { onended: (() => void) | null }[] = [];
    let disconnects = 0;
    let closes = 0;
    let resumes = 0;

    class MockAudioContext {
      state: AudioContextState = 'suspended';
      currentTime = 1;
      destination = {};

      async resume() {
        resumes++;
        this.state = 'running';
      }
      async close() {
        closes++;
        this.state = 'closed';
      }
      createOscillator() {
        const osc = {
          frequency: { setValueAtTime: (value: number) => pitches.push(value) },
          onended: null,
          connect() {},
          disconnect() { disconnects++; },
          start() {},
          stop() {},
        };
        oscillators.push(osc);
        return osc;
      }
      createGain() {
        return {
          gain: {
            setValueAtTime() {},
            linearRampToValueAtTime: (value: number) => peaks.push(value),
            exponentialRampToValueAtTime() {},
          },
          connect() {},
          disconnect() { disconnects++; },
        };
      }
    }

    const scope = globalThis as { AudioContext?: unknown };
    const previous = scope.AudioContext;
    scope.AudioContext = MockAudioContext;
    try {
      const engine = new FocusAudioEngine();
      engine.playChime('focus', DEFAULT_SETTINGS);
      assert.equal(resumes, 0);
      engine.unlock();
      assert.equal(resumes, 1);
      engine.playChime('focus', { ...DEFAULT_SETTINGS, soundEnabled: false });
      engine.playChime('shortBreak', { ...DEFAULT_SETTINGS, soundVolume: 0 });
      assert.equal(oscillators.length, 0);

      const melodies = new Set<string>();
      for (const chimePreset of CHIME_PRESETS) {
        const settings = { ...DEFAULT_SETTINGS, chimePreset };
        engine.playChime('focus', settings);
        assert.ok(pitches.length >= 2);
        melodies.add(pitches.splice(0).join());
        const focusPeak = Math.max(...peaks.splice(0));
        const beforeEnd = disconnects;
        oscillators.at(-1)?.onended?.();
        assert.equal(disconnects, beforeEnd + 2);

        engine.playChime('shortBreak', settings);
        assert.ok(pitches.length >= 2);
        melodies.add(pitches.splice(0).join());
        assert.ok(Math.max(...peaks.splice(0)) < focusPeak);
      }
      assert.equal(melodies.size, 8);
      engine.dispose();
      assert.equal(disconnects, oscillators.length * 2);
      assert.equal(closes, 1);
    } finally {
      if (previous === undefined) delete scope.AudioContext;
      else scope.AudioContext = previous;
    }
  });
});

describe('completion alarm', () => {
  it('loads legacy settings safely and preserves valid repeat modes', () => {
    const { storage } = createMemoryStorage();
    for (const alarmRepeatMode of [undefined, 'invalid', null, ['once']]) {
      storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify({ alarmRepeatMode }));
      assert.equal(loadSettings(storage).alarmRepeatMode, 'repeat3');
    }
    for (const alarmRepeatMode of ['once', 'repeat3', 'continuous'] as const) {
      saveSettings({ ...DEFAULT_SETTINGS, alarmRepeatMode }, storage);
      assert.equal(loadSettings(storage).alarmRepeatMode, alarmRepeatMode);
    }
  });

  for (const mode of ['once', 'repeat3', 'continuous'] as const) {
    it(`schedules ${mode} and enforces the continuous cutoff`, (t) => {
      t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'], now: 0 });
      const calls: number[] = [];
      const stopped = t.mock.fn();
      const page = { title: 'FocusBit' };
      const alarm = startAlarm(mode, () => calls.push(Date.now()), stopped, page, () => {});
      alarm.updateTitle('Break', 'Done');
      const expected = mode === 'continuous'
        ? Array.from({ length: 24 }, (_, i) => i * 2500)
        : mode === 'repeat3' ? [0, 2200, 4400] : [0];
      for (let ms = 100; ms < 60000; ms += 100) t.mock.timers.tick(100);
      assert.equal(stopped.mock.callCount(), 0);
      t.mock.timers.tick(100);
      assert.equal(stopped.mock.callCount(), mode === 'continuous' ? 1 : 0);
      if (mode !== 'continuous') alarm.stopAlarm();
      assert.equal(page.title, 'Break');
      assert.deepEqual(calls, expected);
    });
  }

  for (const muted of [true, false]) {
    it(`restores the latest title and cancels pending callbacks on dismissal (muted=${muted})`, (t) => {
      t.mock.timers.enable({ apis: ['Date', 'setInterval', 'setTimeout'] });
      const page = { title: 'FocusBit' };
      const play = t.mock.fn();
      const dismissed = t.mock.fn();
      const alarm = startAlarm('continuous', muted ? null : play, () => {}, page, dismissed);
      alarm.updateTitle('Break', 'Done');
      assert.equal(page.title, 'Done');
      t.mock.timers.tick(1000);
      assert.equal(page.title, 'Break');
      alarm.updateTitle('Przerwa', 'Koniec');
      t.mock.timers.tick(1000);
      assert.equal(page.title, 'Koniec');
      if (muted) {
        for (let second = 0; second < 60; second++) t.mock.timers.tick(1000);
        assert.equal(dismissed.mock.callCount(), 0);
        assert.equal(page.title, 'Koniec');
      }
      alarm.stopAlarm();
      assert.equal(page.title, 'Przerwa');
      t.mock.timers.tick(61000);
      assert.equal(page.title, 'Przerwa');
      assert.equal(play.mock.callCount(), muted ? 0 : 1);
      assert.equal(dismissed.mock.callCount(), 1);
    });
  }
});

describe('indie craft copy and SEO metadata invariants', () => {
  const ROOT = path.resolve(import.meta.dirname, '..', '..');
  const FORBIDDEN_CHARS = /[\u2013\u2014\u2026\u2018\u2019\u201C\u201D\u00D7]/;
  const NAMED_ENTITIES: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    ndash: '\u2013',
    mdash: '\u2014',
    hellip: '\u2026',
    lsquo: '\u2018',
    rsquo: '\u2019',
    ldquo: '\u201C',
    rdquo: '\u201D',
    times: '\u00D7',
  };

  function decodeHtmlEntities(input: string): string {
    return input.replace(/&(#[xX][0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity: string) => {
      if (entity.startsWith('#x') || entity.startsWith('#X')) {
        const code = Number.parseInt(entity.slice(2), 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : full;
      }
      if (entity.startsWith('#')) {
        const code = Number.parseInt(entity.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : full;
      }
      return NAMED_ENTITIES[entity.toLowerCase()] ?? full;
    });
  }

  function extractMetaContent(html: string, attr: 'name' | 'property', key: string): string {
    const regex = new RegExp(`<meta\\b[^>]*\\b${attr}="${key}"[^>]*>`, 'i');
    const tagMatch = html.match(regex);
    assert.ok(tagMatch, `missing meta[${attr}="${key}"]`);
    const contentMatch = tagMatch[0].match(/\bcontent="([^"]*)"/i);
    assert.ok(contentMatch, `missing content on meta[${attr}="${key}"]`);
    return decodeHtmlEntities(contentMatch[1]).trim();
  }

  function collectStrings(value: unknown, trail: string, out: Array<[string, string]>): void {
    if (typeof value === 'string') {
      out.push([trail, value]);
      return;
    }
    if (Array.isArray(value)) {
      value.forEach((item, index) => collectStrings(item, `${trail}[${index}]`, out));
      return;
    }
    if (value && typeof value === 'object') {
      for (const [key, entry] of Object.entries(value)) {
        collectStrings(entry, trail ? `${trail}.${key}` : key, out);
      }
    }
  }

  it('decodes named and numeric HTML entities to catch hidden forbidden characters', () => {
    assert.equal(decodeHtmlEntities('A&mdash;B &ndash; C&hellip; D&times;E'), 'A\u2014B \u2013 C\u2026 D\u00D7E');
    assert.equal(decodeHtmlEntities('&#8212; &#x2013; &#8230; &#215; &amp;mdash;'), '\u2014 \u2013 \u2026 \u00D7 &mdash;');
    assert.match(decodeHtmlEntities('foo&mdash;bar'), FORBIDDEN_CHARS);
    assert.match(decodeHtmlEntities('foo&#8211;bar'), FORBIDDEN_CHARS);
    assert.match(decodeHtmlEntities('foo&#x2026;bar'), FORBIDDEN_CHARS);
  });

  for (const page of [
    {
      file: 'index.html',
      locale: 'en' as const,
      expectedTitle: 'FocusBit Timer | Minimalist Pomodoro & Focus Timer',
    },
    {
      file: 'pl/index.html',
      locale: 'pl' as const,
      expectedTitle: 'FocusBit Timer | Minimalistyczny timer Pomodoro i skupienia',
    },
  ]) {
    it(`validates SEO metadata, separator, and JSON-LD in ${page.file}`, () => {
      const html = readFileSync(path.join(ROOT, page.file), 'utf8');
      const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
      assert.ok(titleMatch, `missing <title> in ${page.file}`);
      const title = decodeHtmlEntities(titleMatch[1]).trim();
      const description = extractMetaContent(html, 'name', 'description');
      const ogTitle = extractMetaContent(html, 'property', 'og:title');
      const ogDescription = extractMetaContent(html, 'property', 'og:description');
      const ogImageAlt = extractMetaContent(html, 'property', 'og:image:alt');
      const twitterTitle = extractMetaContent(html, 'name', 'twitter:title');
      const twitterDescription = extractMetaContent(html, 'name', 'twitter:description');
      const twitterCard = extractMetaContent(html, 'name', 'twitter:card');

      const ldMatch = html.match(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/i);
      assert.ok(ldMatch, `missing JSON-LD in ${page.file}`);
      const rawJsonLd = ldMatch[1].trim();
      assert.ok(rawJsonLd.length > 0, `empty JSON-LD in ${page.file}`);
      const parsedJsonLd = JSON.parse(rawJsonLd) as Record<string, unknown>;

      for (const [label, value] of [
        ['title', title],
        ['description', description],
        ['og:title', ogTitle],
        ['og:description', ogDescription],
        ['og:image:alt', ogImageAlt],
        ['twitter:title', twitterTitle],
        ['twitter:description', twitterDescription],
      ]) {
        assert.ok(value.length > 0, `${page.file} ${label} must be non-empty`);
        assert.doesNotMatch(value, FORBIDDEN_CHARS, `${page.file} ${label} contains forbidden punctuation`);
      }

      assert.equal(twitterCard, 'summary_large_image');
      assert.equal(title, page.expectedTitle);
      assert.equal(ogTitle, page.expectedTitle);
      assert.equal(twitterTitle, page.expectedTitle);
      assert.ok(title.includes(' | '), `${page.file} <title> must use | separator`);
      assert.ok(ogTitle.includes(' | '), `${page.file} og:title must use | separator`);
      assert.equal(TRANSLATIONS[page.locale].documentTitle.idle, page.expectedTitle);

      const jsonLdStrings: Array<[string, string]> = [];
      collectStrings(parsedJsonLd, 'jsonLd', jsonLdStrings);
      assert.ok(jsonLdStrings.length > 0);
      for (const [trail, value] of jsonLdStrings) {
        const decoded = decodeHtmlEntities(value);
        assert.doesNotMatch(decoded, FORBIDDEN_CHARS, `${page.file} ${trail} contains forbidden punctuation`);
      }
      assert.doesNotMatch(decodeHtmlEntities(html), FORBIDDEN_CHARS, `${page.file} contains forbidden punctuation`);
    });
  }

  it('keeps UI copy, dynamic tab titles, components, and README free of forbidden characters', () => {
    for (const locale of ['en', 'pl'] as const) {
      const t = TRANSLATIONS[locale];
      const entries: Array<[string, string]> = [];
      collectStrings(t, `i18n.${locale}`, entries);
      for (const [trail, value] of entries) {
        assert.doesNotMatch(decodeHtmlEntities(value), FORBIDDEN_CHARS, `${trail}: ${value}`);
      }

      for (const mode of ['focus', 'shortBreak', 'longBreak'] as const) {
        const idle = createInitialTimerState(DEFAULT_SETTINGS, mode);
        const running = startTimer(idle, 0);
        const paused = pauseTimer(running, 1_000);
        for (const [status, state] of [
          ['idle', idle],
          ['running', running],
          ['paused', paused],
        ] as const) {
          const formatted = formatDocumentTitle(state, t);
          assert.ok(formatted.includes(' | '), `${locale} ${mode} ${status} title must use | separator`);
          assert.doesNotMatch(formatted, FORBIDDEN_CHARS, `${locale} ${mode} ${status}: ${formatted}`);
        }
      }
    }

    for (const relativePath of [
      'README.md',
      'src/App.tsx',
      'src/components/Footer.tsx',
      'src/components/SettingsModal.tsx',
      'src/components/StatsPanel.tsx',
      'src/components/TaskPanel.tsx',
      'src/components/TimerDisplay.tsx',
    ]) {
      const content = readFileSync(path.join(ROOT, relativePath), 'utf8');
      assert.doesNotMatch(decodeHtmlEntities(content), FORBIDDEN_CHARS, `${relativePath} contains forbidden punctuation`);
    }

    const appSource = readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    assert.ok(appSource.includes('`${t.audio.done} | FocusBit Timer`'));
    assert.equal(appSource.includes('\u{1F514}'), false);

    assert.equal(SETTINGS_STORAGE_KEY, 'focusbit_settings_v1');
    assert.equal(DATA_STORAGE_KEY, 'focusbit_data_v1');
  });
});
