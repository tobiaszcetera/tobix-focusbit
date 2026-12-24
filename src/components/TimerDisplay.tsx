import { useState } from 'react';
import { clampDuration, MODE_DURATION_CONFIG } from '../core/timer';
import type { FocusBitTranslations } from '../i18n';
import type { FocusBitSettings, TaskItem, TimerMode, TimerState } from '../types';

interface TimerDisplayProps {
  timerState: TimerState;
  formattedTime: string;
  settings: FocusBitSettings;
  onOpenSettings: () => void;
  onSaveSettings: (settings: FocusBitSettings) => void;
  hasOpenTasks: boolean;
  activeTask: TaskItem | null;
  t: FocusBitTranslations;
  onSelectMode: (mode: TimerMode) => void;
  onStartOrPause: () => void;
  onStopAlarm?: () => void;
  onReset: () => void;
  onSkip: () => void;
}

interface ModeTheme {
  accentText: string;
  accentBg: string;
  accentBorder: string;
  tabActive: string;
  primaryBtn: string;
  segmentActive: string;
}

const MODE_THEMES: Record<TimerMode, ModeTheme> = {
  focus: {
    accentText: 'text-[#22D3EE]',
    accentBg: 'bg-[#22D3EE]',
    accentBorder: 'border-[#22D3EE]',
    tabActive: 'border-[#22D3EE] bg-[#22D3EE]/15 text-[#22D3EE]',
    primaryBtn: 'border-[#22D3EE] bg-[#22D3EE] text-[#0D1117] hover:bg-[#67E8F9]',
    segmentActive: 'bg-[#22D3EE]',
  },
  shortBreak: {
    accentText: 'text-[#34D399]',
    accentBg: 'bg-[#34D399]',
    accentBorder: 'border-[#34D399]',
    tabActive: 'border-[#34D399] bg-[#34D399]/15 text-[#34D399]',
    primaryBtn: 'border-[#34D399] bg-[#34D399] text-[#0D1117] hover:bg-[#6EE7B7]',
    segmentActive: 'bg-[#34D399]',
  },
  longBreak: {
    accentText: 'text-[#FBBF24]',
    accentBg: 'bg-[#FBBF24]',
    accentBorder: 'border-[#FBBF24]',
    tabActive: 'border-[#FBBF24] bg-[#FBBF24]/15 text-[#FBBF24]',
    primaryBtn: 'border-[#FBBF24] bg-[#FBBF24] text-[#0D1117] hover:bg-[#FCD34D]',
    segmentActive: 'bg-[#FBBF24]',
  },
};

const MODES: Array<{ mode: TimerMode; keyHint: string }> = [
  { mode: 'focus', keyHint: '1' },
  { mode: 'shortBreak', keyHint: '2' },
  { mode: 'longBreak', keyHint: '3' },
];

const SEGMENT_COUNT = 20;

const TIME_PRESETS = [
  { focusMinutes: 25, shortBreakMinutes: 5 },
  { focusMinutes: 50, shortBreakMinutes: 10 },
  { focusMinutes: 15, shortBreakMinutes: 3 },
];

const PRESET_CLASS =
  'cursor-pointer border border-[#2A3548] py-2 text-[#9BA8BC] enabled:hover:border-[#8B98AD] disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:border-[#22D3EE]/60 aria-pressed:bg-[#22D3EE]/10 aria-pressed:text-[#22D3EE]';

export function TimerDisplay({
  timerState,
  formattedTime,
  settings,
  onOpenSettings,
  onSaveSettings,
  hasOpenTasks,
  activeTask,
  t,
  onSelectMode,
  onStartOrPause,
  onStopAlarm,
  onReset,
  onSkip,
}: TimerDisplayProps) {
  const [editing, setEditing] = useState(false);
  const isIdle = timerState.status === 'idle';
  const duration = MODE_DURATION_CONFIG[timerState.mode];
  const editLabel = `${t.controls.editMinutes} (${duration.min}–${duration.max})`;
  const selectedPreset = TIME_PRESETS.find(
    (preset) =>
      preset.focusMinutes === settings.focusMinutes &&
      preset.shortBreakMinutes === settings.shortBreakMinutes,
  );
  const theme = MODE_THEMES[timerState.mode];
  const progress =
    timerState.durationMs > 0
      ? Math.min(1, Math.max(0, 1 - timerState.remainingMs / timerState.durationMs))
      : 0;
  const filledSegments = Math.round(progress * SEGMENT_COUNT);
  const progressPercent = Math.round(progress * 100);

  const cycleTotal = Math.max(1, settings.longBreakInterval);
  const isFullCycleBreak =
    timerState.mode === 'longBreak' &&
    timerState.completedFocusBlocks > 0 &&
    timerState.completedFocusBlocks % cycleTotal === 0;
  const filledCycleDots = isFullCycleBreak
    ? cycleTotal
    : timerState.completedFocusBlocks % cycleTotal;

  const primaryLabel =
    timerState.status === 'running'
      ? t.controls.pause
      : timerState.status === 'paused'
        ? t.controls.resume
        : t.controls.start;

  return (
    <section
      aria-label={t.modes[timerState.mode]}
      className="pixel-card p-4 sm:p-6"
      data-testid="timer-display"
    >
      {/* Mode Switcher */}
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5" role="group" aria-label={t.shortcuts.items.modes.label}>
        {MODES.map(({ mode, keyHint }) => {
          const isCurrent = timerState.mode === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => onSelectMode(mode)}
              aria-pressed={isCurrent}
              data-testid={`mode-${mode}-btn`}
              className={`flex min-w-0 cursor-pointer items-center justify-center gap-1.5 border-2 px-1.5 py-2 font-mono text-xs leading-tight tracking-wide transition-colors sm:px-2 sm:py-2.5 ${
                isCurrent
                  ? MODE_THEMES[mode].tabActive
                  : 'border-[#2A3548] bg-[#0D1117] text-[#9BA8BC] hover:border-[#3B4B66] hover:text-[#E6EDF3]'
              }`}
            >
              <span className="hidden border border-current/40 px-1 py-0.5 font-mono text-[10px] leading-none opacity-75 sm:inline">
                {keyHint}
              </span>
              <span className="text-center">{t.modes[mode]}</span>
            </button>
          );
        })}
      </div>

      <div
        role="group"
        aria-label={t.controls.presets}
        title={isIdle ? t.controls.presets : t.controls.idleOnly}
        className="mt-3 grid grid-cols-4 gap-1.5 font-mono text-xs"
      >
        {TIME_PRESETS.map((preset) => (
          <button
            type="button"
            key={preset.focusMinutes}
            aria-pressed={preset === selectedPreset}
            onClick={() => onSaveSettings({ ...settings, ...preset })}
            disabled={!isIdle}
            className={PRESET_CLASS}
          >
            {preset.focusMinutes}/{preset.shortBreakMinutes}
          </button>
        ))}
        <button
          type="button"
          aria-pressed={!selectedPreset}
          aria-haspopup="dialog"
          onClick={onOpenSettings}
          disabled={!isIdle}
          className={PRESET_CLASS}
        >
          {t.controls.custom}
        </button>
      </div>

      {/* Status Badge & Cycle Dots */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div
          data-testid="timer-status-badge"
          className={`inline-flex items-center gap-2 border px-2.5 py-1 font-mono text-xs tracking-wider uppercase ${
            timerState.status === 'running'
              ? `${theme.accentBorder} bg-[#0D1117] ${theme.accentText}`
              : timerState.status === 'paused'
                ? 'border-[#FBBF24]/70 bg-[#FBBF24]/10 text-[#FBBF24]'
                : 'border-[#2A3548] bg-[#0D1117] text-[#9BA8BC]'
          }`}
        >
          <span
            className={`h-2 w-2 shrink-0 ${
              timerState.status === 'running'
                ? `${theme.accentBg} animate-pulse motion-reduce:animate-none`
                : timerState.status === 'paused'
                  ? 'bg-[#FBBF24]'
                  : 'bg-[#8B9BB4]'
            }`}
            aria-hidden="true"
          />
          <span>{t.status[timerState.status]}</span>
        </div>

        <div
          className="flex items-center gap-2"
          aria-label={`${t.controls.cycleLabel}: ${filledCycleDots} / ${cycleTotal}`}
        >
          <span className="font-mono text-[11px] text-[#8B98AD]">
            {t.controls.cycleLabel} {filledCycleDots}/{cycleTotal}
          </span>
          <div className="flex flex-wrap items-center gap-1" aria-hidden="true">
            {Array.from({ length: cycleTotal }).map((_, idx) => {
              const filled = idx < filledCycleDots;
              return (
                <span
                  key={idx}
                  className={`h-2.5 w-2.5 border ${
                    filled
                      ? `${theme.accentBorder} ${theme.accentBg}`
                      : 'border-[#3B4B66] bg-[#0D1117]'
                  }`}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Digital Countdown Screen */}
      <div className="relative mt-4 border-2 border-[#2A3548] bg-[#0D1117] px-4 py-7 text-center sm:py-10">
        {/* Decorative pixel corners */}
        <span className={`absolute left-2 top-2 h-2 w-2 ${theme.accentBg} opacity-70`} aria-hidden="true" />
        <span className={`absolute right-2 top-2 h-2 w-2 ${theme.accentBg} opacity-70`} aria-hidden="true" />
        <span className={`absolute bottom-2 left-2 h-2 w-2 ${theme.accentBg} opacity-70`} aria-hidden="true" />
        <span className={`absolute bottom-2 right-2 h-2 w-2 ${theme.accentBg} opacity-70`} aria-hidden="true" />

        <p className={`font-mono text-xs tracking-widest uppercase ${theme.accentText}`}>
          {t.modes[timerState.mode]}
        </p>

        <div
          role="timer"
          aria-live="off"
          data-testid="timer-countdown"
          className="timer-digits mt-2 flex h-[1em] items-center justify-center text-[clamp(2.5rem,15vw,3.75rem)] font-bold leading-none text-[#E6EDF3] sm:text-7xl lg:text-8xl"
        >
          {isIdle && editing ? (
            <input
              type="number"
              inputMode="numeric"
              enterKeyHint="done"
              autoFocus
              aria-label={editLabel}
              data-testid="timer-minutes-input"
              min={duration.min}
              max={duration.max}
              defaultValue={settings[duration.key]}
              onFocus={(event) => event.currentTarget.select()}
              onBlur={(event) => {
                const value = event.currentTarget.valueAsNumber;
                setEditing(false);
                if (Number.isFinite(value)) {
                  const minutes = clampDuration(value, duration.min, duration.max, duration.fallback);
                  onSaveSettings({ ...settings, [duration.key]: minutes });
                }
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape' || event.key === 'Enter') {
                  event.preventDefault();
                  if (event.key === 'Escape') event.currentTarget.value = '';
                  event.currentTarget.blur();
                }
              }}
              className="h-full w-[4ch] bg-transparent text-center [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
            />
          ) : isIdle ? (
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={`${formattedTime} · ${editLabel}`}
              title={editLabel}
              className="h-full cursor-text hover:text-white"
            >
              {formattedTime}
            </button>
          ) : formattedTime}
        </div>

        {/* Segmented Pixel Progress Bar */}
        <div
          role="progressbar"
          aria-label={`${t.controls.progress} · ${t.modes[timerState.mode]}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progressPercent}
          className="mx-auto mt-6 max-w-md border-2 border-[#2A3548] bg-[#141923] p-1"
        >
          <div className="grid grid-cols-20 gap-0.5 sm:gap-1">
            {Array.from({ length: SEGMENT_COUNT }).map((_, index) => {
              const active = index < filledSegments;
              return (
                <div
                  key={index}
                  className={`h-2.5 transition-colors duration-150 sm:h-3 ${
                    active ? theme.segmentActive : 'bg-[#0D1117]'
                  }`}
                />
              );
            })}
          </div>
        </div>
      </div>

      {/* Active Task Pill */}
      {activeTask && (
        <div
          data-testid="active-task-pill"
          className="mt-3.5 flex items-center justify-between gap-2 border-2 border-[#22D3EE]/50 bg-[#0D1117] px-3 py-2"
        >
          <div className="flex min-w-0 items-center gap-2">
            <span className="shrink-0 border border-[#22D3EE]/60 bg-[#22D3EE]/15 px-1.5 py-0.5 font-mono text-xs tracking-wider text-[#22D3EE]">
              {t.tasks.activeBadge}
            </span>
            <span
              className={`truncate text-xs sm:text-sm ${
                activeTask.done ? 'text-[#8B9BB4] line-through' : 'text-[#E6EDF3]'
              }`}
            >
              {activeTask.title}
            </span>
          </div>
          <span className="shrink-0 font-mono text-xs tabular-nums text-[#FBBF24]">
            [{activeTask.completedPomodoros}]
          </span>
        </div>
      )}

      {!activeTask && hasOpenTasks && (
        <p className="mt-3 truncate text-center text-xs text-[#9BA8BC]">{t.tasks.selectHint}</p>
      )}

      {onStopAlarm && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 border-2 border-[#FBBF24] bg-[#0D1117] p-3 font-mono text-sm font-bold text-[#FBBF24]">
          <span>{t.audio.done}</span>
          <button
            type="button"
            onClick={onStopAlarm}
            className="pixel-btn cursor-pointer border-[#FBBF24] bg-[#FBBF24] px-3 py-2 text-[#0D1117] hover:bg-[#FDE68A]"
          >
            {t.audio.stop}
          </button>
        </div>
      )}

      {/* Primary Action Controls */}
      <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-[1.5fr_1fr_1fr]">
        <button
          type="button"
          onClick={onStartOrPause}
          data-testid="timer-start-btn"
          className={`pixel-btn inline-flex cursor-pointer items-center justify-center gap-2 px-4 py-3 font-pixel text-sm font-bold tracking-wider uppercase ${theme.primaryBtn}`}
        >
          {timerState.status === 'running' ? (
            <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="h-4 w-4 shrink-0" aria-hidden="true">
              <rect x="3" y="2" width="4" height="12" fill="currentColor" />
              <rect x="9" y="2" width="4" height="12" fill="currentColor" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="h-4 w-4 shrink-0" aria-hidden="true">
              <path d="M3 2h2v1h2v1h2v1h2v1h2v4h-2v1H9v1H7v1H5v1H3V2z" fill="currentColor" />
            </svg>
          )}
          <span>{primaryLabel}</span>
        </button>

        <button
          type="button"
          onClick={onReset}
          data-testid="timer-reset-btn"
          className="pixel-btn inline-flex cursor-pointer items-center justify-center gap-1.5 border-[#2A3548] bg-[#1A2230] px-3 py-3 font-mono text-xs text-[#E6EDF3] hover:border-[#3B4B66] hover:text-[#22D3EE]"
        >
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
            <path
              d="M3 2h4v4H5V4.5A4.5 4.5 0 1 0 12.5 8h2A6.5 6.5 0 1 1 5 3.1V2H3z"
              fill="currentColor"
            />
          </svg>
          <span>{t.controls.reset}</span>
        </button>

        <button
          type="button"
          onClick={onSkip}
          data-testid="timer-skip-btn"
          className="pixel-btn inline-flex cursor-pointer items-center justify-center gap-1.5 border-[#2A3548] bg-[#1A2230] px-3 py-3 font-mono text-xs text-[#E6EDF3] hover:border-[#3B4B66] hover:text-[#FBBF24]"
        >
          <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
            <path d="M2 3h2v1h2v1h2v1h2v4H8v1H6v1H4v1H2V3zm9 0h3v10h-3V3z" fill="currentColor" />
          </svg>
          <span>{t.controls.skip}</span>
        </button>
      </div>
    </section>
  );
}
