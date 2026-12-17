import { useEffect, useRef, useState, type FormEvent } from 'react';
import { DEFAULT_SETTINGS } from '../core/storage';
import { clampDuration, DURATION_LIMITS } from '../core/timer';
import type { FocusBitTranslations } from '../i18n';
import type { AmbientMode, FocusBitSettings } from '../types';

interface SettingsModalProps {
  isOpen: boolean;
  settings: FocusBitSettings;
  t: FocusBitTranslations;
  onClose: () => void;
  onSave: (nextSettings: FocusBitSettings) => void;
  onTestChime: (volume: number) => void;
}

interface DurationStrings {
  focusMinutes: string;
  shortBreakMinutes: string;
  longBreakMinutes: string;
  longBreakInterval: string;
}

const AMBIENT_OPTIONS: AmbientMode[] = ['off', 'rain', 'brown'];

function toDurationStrings(settings: FocusBitSettings): DurationStrings {
  return {
    focusMinutes: String(settings.focusMinutes),
    shortBreakMinutes: String(settings.shortBreakMinutes),
    longBreakMinutes: String(settings.longBreakMinutes),
    longBreakInterval: String(settings.longBreakInterval),
  };
}

export function SettingsModal({
  isOpen,
  settings,
  t,
  onClose,
  onSave,
  onTestChime,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<FocusBitSettings>(settings);
  const [durationInputs, setDurationInputs] = useState<DurationStrings>(() =>
    toDurationStrings(settings),
  );
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const modalRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    setDraft(settings);
    setDurationInputs(toDurationStrings(settings));
  }, [isOpen, settings]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeBtnRef.current?.focus();

    const getFocusableElements = (): HTMLElement[] => {
      const container = modalRef.current;
      if (!container) {
        return [];
      }
      return Array.from(
        container.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => el.offsetParent !== null || el === document.activeElement);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }
      if (event.key === 'Tab') {
        const focusable = getFocusableElements();
        if (focusable.length === 0) {
          event.preventDefault();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        const active = document.activeElement;
        if (event.shiftKey) {
          if (active === first || !modalRef.current?.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !modalRef.current?.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [isOpen]);

  if (!isOpen) {
    return null;
  }

  const parseField = (
    raw: string,
    min: number,
    max: number,
    fallback: number,
  ): number => {
    const parsed = Number(raw);
    return clampDuration(parsed, min, max, fallback);
  };

  const handleResetDefaults = () => {
    const resetDraft: FocusBitSettings = {
      ...DEFAULT_SETTINGS,
      locale: draft.locale,
    };
    setDraft(resetDraft);
    setDurationInputs(toDurationStrings(resetDraft));
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextSettings: FocusBitSettings = {
      ...draft,
      focusMinutes: parseField(
        durationInputs.focusMinutes,
        DURATION_LIMITS.focusMin,
        DURATION_LIMITS.focusMax,
        DEFAULT_SETTINGS.focusMinutes,
      ),
      shortBreakMinutes: parseField(
        durationInputs.shortBreakMinutes,
        DURATION_LIMITS.shortBreakMin,
        DURATION_LIMITS.shortBreakMax,
        DEFAULT_SETTINGS.shortBreakMinutes,
      ),
      longBreakMinutes: parseField(
        durationInputs.longBreakMinutes,
        DURATION_LIMITS.longBreakMin,
        DURATION_LIMITS.longBreakMax,
        DEFAULT_SETTINGS.longBreakMinutes,
      ),
      longBreakInterval: parseField(
        durationInputs.longBreakInterval,
        DURATION_LIMITS.intervalMin,
        DURATION_LIMITS.intervalMax,
        DEFAULT_SETTINGS.longBreakInterval,
      ),
      soundVolume: clampDuration(draft.soundVolume, 0, 100, DEFAULT_SETTINGS.soundVolume),
    };
    onSave(nextSettings);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-[2px] sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        data-testid="settings-modal"
        className="pixel-card max-h-[90dvh] w-full max-w-lg overflow-y-auto p-4 sm:p-6"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b-2 border-[#2A3548] pb-3">
          <h2
            id="settings-modal-title"
            className="font-pixel text-sm tracking-wider text-[#22D3EE] uppercase sm:text-base"
          >
            {t.settings.title}
          </h2>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={t.settings.close}
            data-testid="settings-close-btn"
            className="flex h-8 w-8 cursor-pointer items-center justify-center border-2 border-[#2A3548] bg-[#0D1117] text-[#9BA8BC] transition-colors hover:border-[#22D3EE] hover:text-[#E6EDF3]"
          >
            <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="h-4 w-4" aria-hidden="true">
              <path
                d="M3 3h2v2h2v2h2V5h2V3h2v2h-2v2H9v2h2v2h2v2h-2v-2H9V9H7v2H5v2H3v-2h2V9h2V7H5V5H3V3z"
                fill="currentColor"
              />
            </svg>
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-5">
          {/* Durations Section */}
          <fieldset className="space-y-3">
            <legend className="font-pixel text-[11px] tracking-wider text-[#E6EDF3] uppercase">
              {t.settings.durationsSection}
            </legend>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col justify-between gap-1">
                <span className="block font-mono text-xs leading-snug text-[#9BA8BC]">
                  {t.settings.focusMinutes} ({DURATION_LIMITS.focusMin}–{DURATION_LIMITS.focusMax})
                </span>
                <input
                  type="number"
                  min={DURATION_LIMITS.focusMin}
                  max={DURATION_LIMITS.focusMax}
                  value={durationInputs.focusMinutes}
                  onChange={(e) =>
                    setDurationInputs((prev) => ({ ...prev, focusMinutes: e.target.value }))
                  }
                  onBlur={() =>
                    setDurationInputs((prev) => ({
                      ...prev,
                      focusMinutes: String(
                        parseField(
                          prev.focusMinutes,
                          DURATION_LIMITS.focusMin,
                          DURATION_LIMITS.focusMax,
                          DEFAULT_SETTINGS.focusMinutes,
                        ),
                      ),
                    }))
                  }
                  data-testid="settings-focus-input"
                  className="w-full border-2 border-[#2A3548] bg-[#0D1117] px-3 py-2 font-mono text-sm tabular-nums text-[#E6EDF3] focus:border-[#22D3EE] focus:outline-none"
                />
              </label>

              <label className="flex flex-col justify-between gap-1">
                <span className="block font-mono text-xs leading-snug text-[#9BA8BC]">
                  {t.settings.shortBreakMinutes} ({DURATION_LIMITS.shortBreakMin}–
                  {DURATION_LIMITS.shortBreakMax})
                </span>
                <input
                  type="number"
                  min={DURATION_LIMITS.shortBreakMin}
                  max={DURATION_LIMITS.shortBreakMax}
                  value={durationInputs.shortBreakMinutes}
                  onChange={(e) =>
                    setDurationInputs((prev) => ({ ...prev, shortBreakMinutes: e.target.value }))
                  }
                  onBlur={() =>
                    setDurationInputs((prev) => ({
                      ...prev,
                      shortBreakMinutes: String(
                        parseField(
                          prev.shortBreakMinutes,
                          DURATION_LIMITS.shortBreakMin,
                          DURATION_LIMITS.shortBreakMax,
                          DEFAULT_SETTINGS.shortBreakMinutes,
                        ),
                      ),
                    }))
                  }
                  data-testid="settings-short-break-input"
                  className="w-full border-2 border-[#2A3548] bg-[#0D1117] px-3 py-2 font-mono text-sm tabular-nums text-[#E6EDF3] focus:border-[#34D399] focus:outline-none"
                />
              </label>

              <label className="flex flex-col justify-between gap-1">
                <span className="block font-mono text-xs leading-snug text-[#9BA8BC]">
                  {t.settings.longBreakMinutes} ({DURATION_LIMITS.longBreakMin}–
                  {DURATION_LIMITS.longBreakMax})
                </span>
                <input
                  type="number"
                  min={DURATION_LIMITS.longBreakMin}
                  max={DURATION_LIMITS.longBreakMax}
                  value={durationInputs.longBreakMinutes}
                  onChange={(e) =>
                    setDurationInputs((prev) => ({ ...prev, longBreakMinutes: e.target.value }))
                  }
                  onBlur={() =>
                    setDurationInputs((prev) => ({
                      ...prev,
                      longBreakMinutes: String(
                        parseField(
                          prev.longBreakMinutes,
                          DURATION_LIMITS.longBreakMin,
                          DURATION_LIMITS.longBreakMax,
                          DEFAULT_SETTINGS.longBreakMinutes,
                        ),
                      ),
                    }))
                  }
                  data-testid="settings-long-break-input"
                  className="w-full border-2 border-[#2A3548] bg-[#0D1117] px-3 py-2 font-mono text-sm tabular-nums text-[#E6EDF3] focus:border-[#FBBF24] focus:outline-none"
                />
              </label>

              <label className="flex flex-col justify-between gap-1">
                <span className="block font-mono text-xs leading-snug text-[#9BA8BC]">
                  {t.settings.longBreakInterval} ({DURATION_LIMITS.intervalMin}–
                  {DURATION_LIMITS.intervalMax})
                </span>
                <input
                  type="number"
                  min={DURATION_LIMITS.intervalMin}
                  max={DURATION_LIMITS.intervalMax}
                  value={durationInputs.longBreakInterval}
                  onChange={(e) =>
                    setDurationInputs((prev) => ({ ...prev, longBreakInterval: e.target.value }))
                  }
                  onBlur={() =>
                    setDurationInputs((prev) => ({
                      ...prev,
                      longBreakInterval: String(
                        parseField(
                          prev.longBreakInterval,
                          DURATION_LIMITS.intervalMin,
                          DURATION_LIMITS.intervalMax,
                          DEFAULT_SETTINGS.longBreakInterval,
                        ),
                      ),
                    }))
                  }
                  data-testid="settings-interval-input"
                  className="w-full border-2 border-[#2A3548] bg-[#0D1117] px-3 py-2 font-mono text-sm tabular-nums text-[#E6EDF3] focus:border-[#22D3EE] focus:outline-none"
                />
              </label>
            </div>
          </fieldset>

          {/* Automation Section */}
          <fieldset className="space-y-2.5 border-t-2 border-[#2A3548] pt-4">
            <legend className="font-pixel text-[11px] tracking-wider text-[#E6EDF3] uppercase">
              {t.settings.automationSection}
            </legend>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                role="switch"
                aria-checked={draft.autoStartBreaks}
                onClick={() =>
                  setDraft((prev) => ({ ...prev, autoStartBreaks: !prev.autoStartBreaks }))
                }
                data-testid="settings-autostart-breaks-toggle"
                className={`flex cursor-pointer items-center justify-between gap-2 border-2 px-3 py-2.5 text-left text-xs transition-colors ${
                  draft.autoStartBreaks
                    ? 'border-[#34D399] bg-[#34D399]/10 text-[#E6EDF3]'
                    : 'border-[#2A3548] bg-[#0D1117] text-[#9BA8BC]'
                }`}
              >
                <span>{t.settings.autoStartBreaks}</span>
                <span
                  className={`shrink-0 border px-1.5 py-0.5 font-pixel text-[10px] ${
                    draft.autoStartBreaks
                      ? 'border-[#34D399] bg-[#34D399] text-[#0D1117]'
                      : 'border-[#3B4B66] bg-[#141923] text-[#8B98AD]'
                  }`}
                >
                  {draft.autoStartBreaks ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={draft.autoStartFocus}
                onClick={() =>
                  setDraft((prev) => ({ ...prev, autoStartFocus: !prev.autoStartFocus }))
                }
                data-testid="settings-autostart-focus-toggle"
                className={`flex cursor-pointer items-center justify-between gap-2 border-2 px-3 py-2.5 text-left text-xs transition-colors ${
                  draft.autoStartFocus
                    ? 'border-[#22D3EE] bg-[#22D3EE]/10 text-[#E6EDF3]'
                    : 'border-[#2A3548] bg-[#0D1117] text-[#9BA8BC]'
                }`}
              >
                <span>{t.settings.autoStartFocus}</span>
                <span
                  className={`shrink-0 border px-1.5 py-0.5 font-pixel text-[10px] ${
                    draft.autoStartFocus
                      ? 'border-[#22D3EE] bg-[#22D3EE] text-[#0D1117]'
                      : 'border-[#3B4B66] bg-[#141923] text-[#8B98AD]'
                  }`}
                >
                  {draft.autoStartFocus ? 'ON' : 'OFF'}
                </span>
              </button>
            </div>
          </fieldset>

          {/* Audio & Ambience Section */}
          <fieldset className="space-y-3 border-t-2 border-[#2A3548] pt-4">
            <legend className="font-pixel text-[11px] tracking-wider text-[#E6EDF3] uppercase">
              {t.settings.audioSection}
            </legend>

            <div className="border-2 border-[#2A3548] bg-[#0D1117] p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <label htmlFor="settings-volume-range" className="font-mono text-xs text-[#9BA8BC]">
                  {t.settings.soundVolume}
                </label>
                <span className="font-mono text-xs font-semibold tabular-nums text-[#22D3EE]">
                  {draft.soundVolume}%
                </span>
              </div>
              <input
                id="settings-volume-range"
                type="range"
                min={0}
                max={100}
                step={1}
                value={draft.soundVolume}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, soundVolume: Number(e.target.value) }))
                }
                data-testid="settings-volume-input"
                className="pixel-range w-full cursor-pointer"
              />
            </div>

            <div>
              <span className="mb-1.5 block font-mono text-xs text-[#9BA8BC]">
                {t.settings.ambientMode}
              </span>
              <div className="grid grid-cols-3 gap-2">
                {AMBIENT_OPTIONS.map((mode) => {
                  const selected = draft.ambientMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setDraft((prev) => ({ ...prev, ambientMode: mode }))}
                      aria-pressed={selected}
                      data-testid={`settings-ambient-${mode}-btn`}
                      className={`cursor-pointer border-2 px-2 py-2 font-pixel text-[10px] transition-colors sm:text-xs ${
                        selected
                          ? 'border-[#34D399] bg-[#34D399]/15 text-[#34D399]'
                          : 'border-[#2A3548] bg-[#0D1117] text-[#9BA8BC] hover:border-[#3B4B66] hover:text-[#E6EDF3]'
                      }`}
                    >
                      {t.audio.modes[mode]}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <button
                type="button"
                onClick={() => onTestChime(draft.soundVolume)}
                data-testid="settings-test-chime-btn"
                className="pixel-btn inline-flex cursor-pointer items-center gap-2 border-[#2A3548] bg-[#1A2230] px-3 py-2 font-pixel text-[11px] text-[#FBBF24] hover:border-[#FBBF24]"
              >
                <svg viewBox="0 0 16 16" shapeRendering="crispEdges" className="h-3.5 w-3.5" aria-hidden="true">
                  <path d="M2 6h3l3-3v10l-3-3H2V6z" fill="currentColor" />
                  <rect x="10" y="5" width="1.5" height="6" fill="currentColor" />
                  <rect x="13" y="3" width="1.5" height="10" fill="currentColor" />
                </svg>
                <span>{t.settings.testChime}</span>
              </button>
            </div>
          </fieldset>

          {/* Footer Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t-2 border-[#2A3548] pt-4">
            <button
              type="button"
              onClick={handleResetDefaults}
              data-testid="settings-reset-defaults-btn"
              className="cursor-pointer border-2 border-[#2A3548] bg-[#0D1117] px-3 py-2 font-mono text-xs text-[#9BA8BC] transition-colors hover:border-[#FBBF24] hover:text-[#FBBF24]"
            >
              {t.settings.resetDefaults}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="cursor-pointer border-2 border-[#2A3548] bg-[#1A2230] px-3.5 py-2 font-pixel text-xs text-[#E6EDF3] transition-colors hover:border-[#3B4B66]"
              >
                {t.settings.close}
              </button>
              <button
                type="submit"
                data-testid="settings-save-btn"
                className="pixel-btn cursor-pointer border-[#22D3EE] bg-[#22D3EE] px-4 py-2 font-pixel text-xs font-bold text-[#0D1117] hover:bg-[#67E8F9]"
              >
                {t.settings.save}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
