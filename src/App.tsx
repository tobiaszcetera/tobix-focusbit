import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Footer } from './components/Footer';
import { SettingsModal } from './components/SettingsModal';
import { StatsPanel } from './components/StatsPanel';
import { TaskPanel } from './components/TaskPanel';
import { TimerDisplay } from './components/TimerDisplay';
import { FocusAudioEngine } from './core/audio';
import {
  addTask,
  clearCompletedTasks,
  computeStats,
  deleteTask,
  getBrowserLanguages,
  loadData,
  loadSettings,
  MAX_TASK_TITLE_LENGTH,
  recordCompletedFocusSession,
  saveData,
  saveSettings,
  selectActiveTask,
  toggleTaskDone,
} from './core/storage';
import {
  completePhase,
  createInitialTimerState,
  createTimerSnapshot,
  formatCountdown,
  formatDocumentTitle,
  pauseTimer,
  resetTimer,
  resolveCompletionTimestamp,
  restoreTimerFromSnapshot,
  skipPhase,
  startTimer,
  switchMode,
  syncIdleTimerDuration,
  tickTimer,
} from './core/timer';
import { TRANSLATIONS } from './i18n';
import type { AmbientMode, FocusBitData, FocusBitSettings, TimerMode, TimerState } from './types';

const AMBIENT_CYCLE: readonly AmbientMode[] = ['off', 'rain', 'brown'];

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tagName = target.tagName.toLowerCase();
  if (tagName === 'input' || tagName === 'textarea' || tagName === 'select') {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  return target.closest('[contenteditable="true"]') !== null;
}

function buildInitialSessionState(): {
  settings: FocusBitSettings;
  data: FocusBitData;
  timerState: TimerState;
} {
  const settings = loadSettings(undefined, {
    pathname: typeof window !== 'undefined' ? window.location.pathname : '/',
    languages: getBrowserLanguages(),
  });
  const now = Date.now();
  let data = loadData(undefined, new Date(now));

  let timerState: TimerState;
  if (data.timerSnapshot) {
    const restored = restoreTimerFromSnapshot(data.timerSnapshot, settings, now);
    timerState = restored.state;
    if (restored.expiredFocusCompletion) {
      data = recordCompletedFocusSession(
        data,
        restored.expiredFocusCompletion.completedMinutes,
        new Date(restored.expiredFocusCompletion.completedAtMs),
      );
    }
  } else {
    timerState = createInitialTimerState(settings);
  }

  return {
    settings,
    data: {
      ...data,
      timerSnapshot: createTimerSnapshot(timerState),
    },
    timerState,
  };
}

export default function App() {
  const [initialSession] = useState(buildInitialSessionState);
  const [settings, setSettings] = useState<FocusBitSettings>(initialSession.settings);
  const [data, setData] = useState<FocusBitData>(initialSession.data);
  const [timerState, setTimerState] = useState<TimerState>(initialSession.timerState);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const t = TRANSLATIONS[settings.locale];

  const audioRef = useRef<FocusAudioEngine | null>(null);
  if (!audioRef.current) {
    audioRef.current = new FocusAudioEngine();
  }

  const timerRef = useRef(timerState);
  timerRef.current = timerState;

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const unlockAudio = useCallback(() => {
    audioRef.current?.unlock();
    setAudioUnlocked(true);
  }, []);

  // Unlock AudioContext on first explicit user interaction if ambient sound is enabled in saved settings
  useEffect(() => {
    if (audioUnlocked || settings.ambientMode === 'off' || !settings.soundEnabled) {
      return;
    }
    const handleFirstGesture = () => {
      unlockAudio();
    };
    window.addEventListener('pointerdown', handleFirstGesture, { once: true, capture: true });
    window.addEventListener('keydown', handleFirstGesture, { once: true, capture: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture, { capture: true });
      window.removeEventListener('keydown', handleFirstGesture, { capture: true });
    };
  }, [audioUnlocked, settings.ambientMode, settings.soundEnabled, unlockAudio]);

  // Persist settings on change
  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  // Sync timerSnapshot into data only on structural timer transitions (avoiding 4Hz running-tick writes)
  useEffect(() => {
    const nextSnapshot = createTimerSnapshot(timerState);
    setData((prev) => {
      const current = prev.timerSnapshot;
      if (
        current &&
        current.mode === nextSnapshot.mode &&
        current.isRunning === nextSnapshot.isRunning &&
        current.targetEndMs === nextSnapshot.targetEndMs &&
        current.completedFocusBlocks === nextSnapshot.completedFocusBlocks &&
        (nextSnapshot.isRunning || current.remainingMs === nextSnapshot.remainingMs)
      ) {
        return prev;
      }
      return {
        ...prev,
        timerSnapshot: nextSnapshot,
      };
    });
  }, [
    timerState.mode,
    timerState.status,
    timerState.targetEndMs,
    timerState.completedFocusBlocks,
    timerState.remainingMs,
  ]);

  // Persist tasks, streak, timerSnapshot and stats on change
  useEffect(() => {
    saveData(data);
  }, [data]);

  // Sync <html lang> and canonical URL
  useEffect(() => {
    document.documentElement.lang = settings.locale;
    const canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonical) {
      canonical.href =
        settings.locale === 'pl'
          ? 'https://focusbit.tobix.app/pl/'
          : 'https://focusbit.tobix.app/';
    }
  }, [settings.locale]);

  // Sync dynamic document.title
  useEffect(() => {
    document.title = formatDocumentTitle(timerState, t);
  }, [timerState, t]);

  // Sync Web Audio procedural ambient loop only after explicit user gesture
  useEffect(() => {
    if (!audioUnlocked) {
      return;
    }
    audioRef.current?.syncAmbient(
      settings.ambientMode,
      settings.soundEnabled,
      settings.soundVolume,
    );
  }, [audioUnlocked, settings.ambientMode, settings.soundEnabled, settings.soundVolume]);

  // Dispose audio engine cleanly on unmount
  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
    };
  }, []);

  // Drift-free 250ms countdown ticker + visibility wake sync
  const processTick = useCallback(() => {
    const now = Date.now();
    const previousTargetEndMs = timerRef.current.targetEndMs;
    const { state: ticked, completed } = tickTimer(timerRef.current, now);
    if (!completed) {
      if (ticked !== timerRef.current) {
        timerRef.current = ticked;
        setTimerState(ticked);
      }
      return;
    }

    const currentSettings = settingsRef.current;
    const { nextState, completedMode, completedMinutes } = completePhase(
      ticked,
      currentSettings,
      now,
    );

    timerRef.current = nextState;
    setTimerState(nextState);
    setNowTick(now);

    const completionTimestamp = resolveCompletionTimestamp(now, previousTargetEndMs);

    if (completedMode === 'focus') {
      setData((prevData) => ({
        ...recordCompletedFocusSession(prevData, completedMinutes, new Date(completionTimestamp)),
        timerSnapshot: createTimerSnapshot(nextState),
      }));
      audioRef.current?.playFocusCompleteChime(
        currentSettings.soundEnabled,
        currentSettings.soundVolume,
      );
    } else {
      setData((prevData) => ({
        ...prevData,
        timerSnapshot: createTimerSnapshot(nextState),
      }));
      audioRef.current?.playBreakCompleteChime(
        currentSettings.soundEnabled,
        currentSettings.soundVolume,
      );
    }
  }, []);

  useEffect(() => {
    if (timerState.status !== 'running') {
      return;
    }
    const intervalId = window.setInterval(processTick, 250);
    const handleVisibility = () => {
      if (!document.hidden) {
        processTick();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [timerState.status, processTick]);

  // Keep daily date rollovers fresh when idle/paused across midnight
  useEffect(() => {
    const refreshClock = () => setNowTick(Date.now());
    const minuteId = window.setInterval(refreshClock, 60_000);
    window.addEventListener('focus', refreshClock);
    return () => {
      window.clearInterval(minuteId);
      window.removeEventListener('focus', refreshClock);
    };
  }, []);

  // Handlers
  const handleStartOrPause = useCallback(() => {
    unlockAudio();
    const now = Date.now();
    setTimerState((prev) =>
      prev.status === 'running' ? pauseTimer(prev, now) : startTimer(prev, now),
    );
  }, [unlockAudio]);

  const handleReset = useCallback(() => {
    unlockAudio();
    setTimerState((prev) => resetTimer(prev, settingsRef.current));
  }, [unlockAudio]);

  const handleSkip = useCallback(() => {
    unlockAudio();
    const now = Date.now();
    setTimerState((prev) => skipPhase(prev, settingsRef.current, now).nextState);
  }, [unlockAudio]);

  const handleSelectMode = useCallback(
    (mode: TimerMode) => {
      unlockAudio();
      setTimerState((prev) => switchMode(prev, mode, settingsRef.current));
    },
    [unlockAudio],
  );

  const handleToggleLocale = useCallback(() => {
    const nextLocale = settingsRef.current.locale === 'en' ? 'pl' : 'en';
    setSettings((prev) => ({
      ...prev,
      locale: nextLocale,
    }));
    if (typeof window !== 'undefined') {
      const { pathname, hash } = window.location;
      if (pathname === '/' || pathname === '/pl' || pathname === '/pl/') {
        const nextPath = nextLocale === 'pl' ? '/pl/' : '/';
        if (pathname !== nextPath) {
          window.history.replaceState(null, '', `${nextPath}${hash}`);
        }
      }
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    unlockAudio();
    setSettings((prev) => ({
      ...prev,
      soundEnabled: !prev.soundEnabled,
    }));
  }, [unlockAudio]);

  const handleCycleAmbient = useCallback(() => {
    unlockAudio();
    setSettings((prev) => {
      const idx = AMBIENT_CYCLE.indexOf(prev.ambientMode);
      const nextMode = AMBIENT_CYCLE[(idx + 1) % AMBIENT_CYCLE.length];
      return {
        ...prev,
        ambientMode: nextMode,
        soundEnabled: nextMode !== 'off' ? true : prev.soundEnabled,
      };
    });
  }, [unlockAudio]);

  const handleCloseSettings = useCallback(() => {
    setSettingsOpen(false);
  }, []);

  const handleSaveSettings = useCallback((nextSettings: FocusBitSettings) => {
    unlockAudio();
    setSettings(nextSettings);
    setTimerState((prev) => syncIdleTimerDuration(prev, nextSettings));
  }, [unlockAudio]);

  const handleTestChime = useCallback(
    (volume: number) => {
      unlockAudio();
      audioRef.current?.playFocusCompleteChime(true, volume);
    },
    [unlockAudio],
  );

  // Task handlers
  const handleAddTask = useCallback((title: string) => {
    setData((prev) => addTask(prev, title, Date.now()));
  }, []);

  const handleSelectActiveTask = useCallback((taskId: string) => {
    setData((prev) =>
      selectActiveTask(prev, prev.activeTaskId === taskId ? null : taskId),
    );
  }, []);

  const handleToggleTaskDone = useCallback((taskId: string) => {
    setData((prev) => toggleTaskDone(prev, taskId));
  }, []);

  const handleDeleteTask = useCallback((taskId: string) => {
    setData((prev) => deleteTask(prev, taskId));
  }, []);

  const handleClearDoneTasks = useCallback(() => {
    setData((prev) => clearCompletedTasks(prev));
  }, []);

  // Global keyboard shortcuts (strictly input-safe & disabled when SettingsModal is open)
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (settingsOpen) {
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (isEditableTarget(event.target)) {
        return;
      }

      if (event.code === 'Space' || event.key === ' ') {
        event.preventDefault();
        if (event.repeat) {
          return;
        }
        handleStartOrPause();
        return;
      }

      const key = event.key.toLowerCase();
      switch (key) {
        case 'r':
          event.preventDefault();
          if (!event.repeat) {
            handleReset();
          }
          break;
        case 's':
          event.preventDefault();
          if (!event.repeat) {
            handleSkip();
          }
          break;
        case '1':
          event.preventDefault();
          if (!event.repeat) {
            handleSelectMode('focus');
          }
          break;
        case '2':
          event.preventDefault();
          if (!event.repeat) {
            handleSelectMode('shortBreak');
          }
          break;
        case '3':
          event.preventDefault();
          if (!event.repeat) {
            handleSelectMode('longBreak');
          }
          break;
        case 'm':
          event.preventDefault();
          if (!event.repeat) {
            handleToggleMute();
          }
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    settingsOpen,
    handleStartOrPause,
    handleReset,
    handleSkip,
    handleSelectMode,
    handleToggleMute,
  ]);

  const formattedTime = useMemo(
    () => formatCountdown(timerState.remainingMs),
    [timerState.remainingMs],
  );

  const activeTask = useMemo(
    () => data.tasks.find((task) => task.id === data.activeTaskId) ?? null,
    [data.tasks, data.activeTaskId],
  );

  const stats = useMemo(
    () => computeStats(data, t.stats.weekdaysShort, new Date(nowTick)),
    [data, t.stats.weekdaysShort, nowTick],
  );

  const shortcutList = [
    t.shortcuts.items.startPause,
    t.shortcuts.items.reset,
    t.shortcuts.items.skip,
    t.shortcuts.items.modes,
    t.shortcuts.items.mute,
  ];

  return (
    <div className="bg-pixel-grid flex min-h-dvh flex-col bg-[#0D1117] text-[#E6EDF3]">
      {/* Sticky Arcade Header */}
      <header className="sticky top-0 z-40 border-b-2 border-[#2A3548] bg-[#0D1117]/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-2 px-2.5 sm:gap-4 sm:px-6 lg:px-8">
          {/* Brand Emblem + Title */}
          <div className="flex min-w-0 items-center gap-1.5 sm:gap-3">
            <svg
              viewBox="0 0 16 16"
              shapeRendering="crispEdges"
              className="h-6 w-6 shrink-0 sm:h-8 sm:w-8"
              aria-hidden="true"
            >
              <rect width="16" height="16" fill="#0D1117" />
              <rect x="6" y="1" width="4" height="1" fill="#FBBF24" />
              <rect x="7" y="2" width="2" height="1" fill="#FBBF24" />
              <rect x="5" y="3" width="6" height="1" fill="#22D3EE" />
              <rect x="3" y="4" width="2" height="1" fill="#22D3EE" />
              <rect x="11" y="4" width="2" height="1" fill="#22D3EE" />
              <rect x="2" y="5" width="1" height="8" fill="#22D3EE" />
              <rect x="13" y="5" width="1" height="8" fill="#22D3EE" />
              <rect x="3" y="13" width="2" height="1" fill="#22D3EE" />
              <rect x="11" y="13" width="2" height="1" fill="#22D3EE" />
              <rect x="5" y="14" width="6" height="1" fill="#22D3EE" />
              <rect x="7" y="5" width="2" height="3" fill="#34D399" />
              <rect x="9" y="8" width="3" height="2" fill="#34D399" />
              <rect x="7" y="8" width="2" height="2" fill="#FBBF24" />
            </svg>
            <div className="min-w-0">
              <h1 className="truncate font-pixel text-xs tracking-normal text-[#E6EDF3] sm:text-base sm:tracking-wider">
                {t.header.brand}
              </h1>
              <p className="hidden truncate font-mono text-[11px] text-[#8B98AD] md:block">
                {t.header.subtitle}
              </p>
            </div>
          </div>

          {/* Right Header Controls */}
          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {/* EN/PL Switcher */}
            <button
              type="button"
              onClick={handleToggleLocale}
              aria-label={t.header.switchLocaleLabel}
              title={t.header.switchLocaleLabel}
              data-testid="lang-toggle-btn"
              className="shrink-0 cursor-pointer whitespace-nowrap border-2 border-[#2A3548] bg-[#141923] px-1.5 py-1.5 font-pixel text-[10px] text-[#E6EDF3] transition-colors hover:border-[#22D3EE] sm:px-2.5 sm:text-xs"
            >
              <span className={settings.locale === 'en' ? 'text-[#22D3EE]' : 'text-[#8B9BB4]'}>
                EN
              </span>
              <span className="mx-0.5 text-[#3B4B66] sm:mx-1">/</span>
              <span className={settings.locale === 'pl' ? 'text-[#22D3EE]' : 'text-[#8B9BB4]'}>
                PL
              </span>
            </button>

            {/* Mute Toggle */}
            <button
              type="button"
              onClick={handleToggleMute}
              aria-pressed={!settings.soundEnabled}
              aria-label={t.header.muteAudio}
              title={t.header.muteAudio}
              data-testid="mute-btn"
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap border-2 px-1.5 py-1.5 font-pixel text-[11px] transition-colors sm:px-2.5 sm:text-xs ${
                settings.soundEnabled
                  ? 'border-[#34D399] bg-[#34D399]/12 text-[#34D399]'
                  : 'border-[#2A3548] bg-[#141923] text-[#8B98AD] hover:border-[#3B4B66] hover:text-[#E6EDF3]'
              }`}
            >
              <svg
                viewBox="0 0 16 16"
                shapeRendering="crispEdges"
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              >
                <path d="M2 6h3l3-3v10l-3-3H2V6z" fill="currentColor" />
                {settings.soundEnabled ? (
                  <>
                    <rect x="10" y="5" width="1.5" height="6" fill="currentColor" />
                    <rect x="13" y="3" width="1.5" height="10" fill="currentColor" />
                  </>
                ) : (
                  <path
                    d="M10 5h1.5v1.5H13V5h1.5v1.5H13V8h1.5v1.5H13V11h-1.5V9.5H10V8h1.5V6.5H10V5z"
                    fill="currentColor"
                    opacity="0.7"
                  />
                )}
              </svg>
              <span className="hidden sm:inline">
                {settings.soundEnabled ? t.audio.soundOn : t.audio.soundOff}
              </span>
            </button>

            {/* Ambient Quick Pill */}
            <button
              type="button"
              onClick={handleCycleAmbient}
              aria-label={`${t.audio.ambientLabel}: ${t.audio.modes[settings.ambientMode]}`}
              title={`${t.audio.ambientLabel}: ${t.audio.modes[settings.ambientMode]}`}
              data-testid="ambient-cycle-btn"
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap border-2 px-1.5 py-1.5 font-pixel text-[11px] transition-colors sm:px-2.5 sm:text-xs ${
                settings.ambientMode !== 'off' && settings.soundEnabled
                  ? 'border-[#22D3EE] bg-[#22D3EE]/12 text-[#22D3EE]'
                  : 'border-[#2A3548] bg-[#141923] text-[#9BA8BC] hover:border-[#3B4B66] hover:text-[#E6EDF3]'
              }`}
            >
              <svg
                viewBox="0 0 16 16"
                shapeRendering="crispEdges"
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              >
                <rect x="2" y="9" width="2" height="5" fill="currentColor" />
                <rect x="6" y="5" width="2" height="9" fill="currentColor" />
                <rect x="10" y="7" width="2" height="7" fill="currentColor" />
                <rect x="14" y="3" width="2" height="11" fill="currentColor" opacity="0.7" />
              </svg>
              <span className="hidden md:inline">
                {t.audio.ambientLabel}: {t.audio.modes[settings.ambientMode]}
              </span>
            </button>

            {/* Settings Button */}
            <button
              type="button"
              onClick={() => {
                unlockAudio();
                setSettingsOpen(true);
              }}
              aria-label={t.header.settings}
              title={t.header.settings}
              data-testid="settings-btn"
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap border-2 border-[#2A3548] bg-[#141923] px-1.5 py-1.5 font-pixel text-[11px] text-[#E6EDF3] transition-colors hover:border-[#FBBF24] hover:text-[#FBBF24] sm:px-2.5 sm:text-xs"
            >
              <svg
                viewBox="0 0 16 16"
                shapeRendering="crispEdges"
                className="h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              >
                <path
                  d="M7 1h2v2h2v2h2v2h2v2h-2v2h-2v2H9v2H7v-2H5v-2H3V9H1V7h2V5h2V3h2V1zm0 5v4h2V6H7z"
                  fill="currentColor"
                />
              </svg>
              <span className="hidden sm:inline">{t.header.settings}</span>
            </button>

            {/* Outbound Hub Link */}
            <a
              href="https://tobix.app/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap border-2 border-[#2A3548] bg-[#141923] px-1.5 py-1.5 font-pixel text-[10px] text-[#22D3EE] transition-colors hover:border-[#22D3EE] hover:bg-[#1A2230] sm:px-2.5 sm:text-xs"
            >
              <span>{t.header.hubLink}</span>
              <span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </header>

      {/* Main Responsive Workspace */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-5 sm:px-6 sm:py-8 lg:px-8">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1.15fr_0.85fr] lg:items-start lg:gap-6">
          {/* Left Column: Timer + Shortcut Pills */}
          <div className="min-w-0 space-y-4">
            <TimerDisplay
              timerState={timerState}
              formattedTime={formattedTime}
              longBreakInterval={settings.longBreakInterval}
              activeTask={activeTask}
              t={t}
              onSelectMode={handleSelectMode}
              onStartOrPause={handleStartOrPause}
              onReset={handleReset}
              onSkip={handleSkip}
            />

            {/* Keyboard Shortcut Pills */}
            <section
              aria-label={t.shortcuts.title}
              className="pixel-panel px-4 py-3"
              data-testid="shortcuts-bar"
            >
              <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                <span className="font-pixel text-[10px] tracking-wider text-[#8B98AD] uppercase">
                  {t.shortcuts.title}:
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {shortcutList.map((item) => (
                    <span
                      key={item.key}
                      className="inline-flex items-center gap-1.5 border border-[#2A3548] bg-[#0D1117] px-2 py-1 text-[11px] text-[#9BA8BC]"
                    >
                      <kbd className="border border-[#3B4B66] bg-[#141923] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#22D3EE]">
                        {item.key}
                      </kbd>
                      <span>{item.label}</span>
                    </span>
                  ))}
                </div>
              </div>
            </section>
          </div>

          {/* Right Column: Task Queue + Deep-Work Stats */}
          <div className="min-w-0 space-y-4 sm:space-y-6">
            <TaskPanel
              tasks={data.tasks}
              activeTaskId={data.activeTaskId}
              maxTitleLength={MAX_TASK_TITLE_LENGTH}
              t={t}
              onAddTask={handleAddTask}
              onSelectActive={handleSelectActiveTask}
              onToggleDone={handleToggleTaskDone}
              onDeleteTask={handleDeleteTask}
              onClearDone={handleClearDoneTasks}
            />

            <StatsPanel stats={stats} t={t} />
          </div>
        </div>
      </main>

      <Footer t={t} />

      <SettingsModal
        isOpen={settingsOpen}
        settings={settings}
        t={t}
        onClose={handleCloseSettings}
        onSave={handleSaveSettings}
        onTestChime={handleTestChime}
      />
    </div>
  );
}
