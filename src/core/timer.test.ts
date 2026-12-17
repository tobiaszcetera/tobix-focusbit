import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { TRANSLATIONS } from '../i18n';
import type { FocusBitData, FocusBitSettings } from '../types';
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

    const running = startTimer(idle, 0);
    assert.equal(formatDocumentTitle(running, TRANSLATIONS.pl), '25:00 · Skupienie — FocusBit');

    const paused = pauseTimer(running, 60_000);
    assert.equal(formatDocumentTitle(paused, TRANSLATIONS.en), '[24:00] Focus (Paused) — FocusBit');
  });
});

describe('storage and sanitization', () => {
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
      ambientMode: 'ocean',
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
      ambientMode: 'off',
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
});

describe('FocusAudioEngine', () => {
  it('safely no-ops when AudioContext is unavailable', () => {
    const engine = new FocusAudioEngine();
    assert.doesNotThrow(() => {
      engine.unlock();
      engine.playFocusCompleteChime(true, 80);
      engine.playBreakCompleteChime(true, 80);
      engine.syncAmbient('rain', true, 70);
      engine.syncAmbient('off', true, 70);
      engine.dispose();
    });
  });

  it('unlocks, synthesizes chimes, switches ambient nodes cleanly, and disposes resources', () => {
    let stopCalls = 0;
    let disconnectCalls = 0;
    let closeCalls = 0;
    let resumeCalls = 0;
    let oscCount = 0;

    class MockAudioContext {
      state: AudioContextState = 'suspended';
      currentTime = 1;
      sampleRate = 44100;
      destination = {};

      resume(): Promise<void> {
        resumeCalls += 1;
        this.state = 'running';
        return Promise.resolve();
      }
      close(): Promise<void> {
        closeCalls += 1;
        this.state = 'closed';
        return Promise.resolve();
      }
      createOscillator() {
        oscCount += 1;
        return {
          type: 'sine',
          frequency: { setValueAtTime: () => {} },
          onended: null,
          connect: () => {},
          disconnect: () => {
            disconnectCalls += 1;
          },
          start: () => {},
          stop: () => {},
        };
      }
      createGain() {
        return {
          gain: {
            value: 1,
            setValueAtTime: () => {},
            linearRampToValueAtTime: () => {},
            exponentialRampToValueAtTime: () => {},
            setTargetAtTime: () => {},
          },
          connect: () => {},
          disconnect: () => {
            disconnectCalls += 1;
          },
        };
      }
      createBiquadFilter() {
        return {
          type: 'lowpass',
          frequency: { value: 350 },
          Q: { value: 1 },
          connect: () => {},
          disconnect: () => {
            disconnectCalls += 1;
          },
        };
      }
      createBuffer(_channels: number, length: number) {
        const channelData = new Float32Array(length);
        return { getChannelData: () => channelData };
      }
      createBufferSource() {
        return {
          buffer: null,
          loop: false,
          connect: () => {},
          disconnect: () => {
            disconnectCalls += 1;
          },
          start: () => {},
          stop: () => {
            stopCalls += 1;
          },
        };
      }
    }

    const globalAny = globalThis as { AudioContext?: unknown };
    const previousAudioContext = globalAny.AudioContext;
    globalAny.AudioContext = MockAudioContext;

    try {
      const engine = new FocusAudioEngine();
      engine.unlock();
      assert.equal(resumeCalls, 1);

      // Muted chimes should not instantiate oscillators
      engine.playFocusCompleteChime(false, 80);
      assert.equal(oscCount, 0);

      engine.playFocusCompleteChime(true, 80);
      assert.equal(oscCount, 4);

      engine.playBreakCompleteChime(true, 80);
      assert.equal(oscCount, 7);

      // Ambient rain -> volume update (no node teardown) -> brown (tears down rain) -> dispose
      engine.syncAmbient('rain', true, 70);
      engine.syncAmbient('rain', true, 40);
      assert.equal(stopCalls, 0);

      engine.syncAmbient('brown', true, 60);
      assert.equal(stopCalls, 1);
      assert.ok(disconnectCalls >= 4);

      engine.dispose();
      assert.equal(stopCalls, 2);
      assert.equal(closeCalls, 1);
    } finally {
      if (previousAudioContext === undefined) {
        delete globalAny.AudioContext;
      } else {
        globalAny.AudioContext = previousAudioContext;
      }
    }
  });
});
