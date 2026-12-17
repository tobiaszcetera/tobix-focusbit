import type { AmbientMode, Locale, TimerMode, TimerStatus } from './types';

export interface FocusBitTranslations {
  header: {
    brand: string;
    subtitle: string;
    hubLink: string;
    settings: string;
    muteAudio: string;
    unmuteAudio: string;
    switchLocaleLabel: string;
    localeBadge: string;
  };
  modes: Record<TimerMode, string>;
  status: Record<TimerStatus, string>;
  controls: {
    start: string;
    pause: string;
    resume: string;
    reset: string;
    skip: string;
    cycleLabel: string;
  };
  shortcuts: {
    title: string;
    items: {
      startPause: { key: string; label: string };
      reset: { key: string; label: string };
      skip: { key: string; label: string };
      modes: { key: string; label: string };
      mute: { key: string; label: string };
    };
  };
  audio: {
    title: string;
    soundOn: string;
    soundOff: string;
    ambientLabel: string;
    modes: Record<AmbientMode, string>;
  };
  tasks: {
    title: string;
    progressLabel: string;
    placeholder: string;
    add: string;
    emptyState: string;
    clearDone: string;
    activeBadge: string;
    pomodorosLabel: string;
    setActiveAria: string;
    toggleDoneAria: string;
    deleteTaskAria: string;
  };
  stats: {
    title: string;
    todayBlocks: string;
    todayMinutes: string;
    streakDays: string;
    chartTitle: string;
    minutesUnit: string;
    blocksUnit: string;
    weekdaysShort: [string, string, string, string, string, string, string];
  };
  settings: {
    title: string;
    durationsSection: string;
    focusMinutes: string;
    shortBreakMinutes: string;
    longBreakMinutes: string;
    longBreakInterval: string;
    automationSection: string;
    autoStartBreaks: string;
    autoStartFocus: string;
    audioSection: string;
    soundVolume: string;
    ambientMode: string;
    testChime: string;
    save: string;
    resetDefaults: string;
    close: string;
  };
  documentTitle: {
    idle: string;
    running: string;
    paused: string;
  };
  footer: {
    tagline: string;
    tobixApp: string;
    privacy: string;
    cookies: string;
  };
}

export const TRANSLATIONS: Record<Locale, FocusBitTranslations> = {
  en: {
    header: {
      brand: 'FOCUSBIT',
      subtitle: 'Minimalist Retro Pomodoro',
      hubLink: 'Tobix.app',
      settings: 'Settings',
      muteAudio: 'Mute sound',
      unmuteAudio: 'Unmute sound',
      switchLocaleLabel: 'Switch language to Polish',
      localeBadge: 'EN',
    },
    modes: {
      focus: 'Focus',
      shortBreak: 'Short Break',
      longBreak: 'Long Break',
    },
    status: {
      idle: 'Ready',
      running: 'Running',
      paused: 'Paused',
    },
    controls: {
      start: 'Start',
      pause: 'Pause',
      resume: 'Resume',
      reset: 'Reset',
      skip: 'Skip',
      cycleLabel: 'Cycle',
    },
    shortcuts: {
      title: 'Shortcuts',
      items: {
        startPause: { key: 'Space', label: 'Start / Pause' },
        reset: { key: 'R', label: 'Reset' },
        skip: { key: 'S', label: 'Skip' },
        modes: { key: '1-3', label: 'Mode' },
        mute: { key: 'M', label: 'Mute' },
      },
    },
    audio: {
      title: 'Audio & Ambience',
      soundOn: 'Chime On',
      soundOff: 'Muted',
      ambientLabel: 'Ambient',
      modes: {
        off: 'Off',
        rain: 'Rain',
        brown: 'Brown Noise',
      },
    },
    tasks: {
      title: 'Task Queue',
      progressLabel: '{done} of {total} completed ({open} left)',
      placeholder: 'Add a focus task...',
      add: 'Add',
      emptyState: 'No tasks yet. Add one above or run a free focus block.',
      clearDone: 'Clear done',
      activeBadge: 'ACTIVE',
      pomodorosLabel: 'Pomodoros',
      setActiveAria: 'Set as active task',
      toggleDoneAria: 'Toggle task completion',
      deleteTaskAria: 'Delete task',
    },
    stats: {
      title: 'Deep-Work Stats',
      todayBlocks: 'Today Blocks',
      todayMinutes: 'Today Minutes',
      streakDays: 'Streak Days',
      chartTitle: 'Last 7 Days',
      minutesUnit: 'min',
      blocksUnit: 'blk',
      weekdaysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    },
    settings: {
      title: 'Settings',
      durationsSection: 'Timer Durations (min)',
      focusMinutes: 'Focus',
      shortBreakMinutes: 'Short Break',
      longBreakMinutes: 'Long Break',
      longBreakInterval: 'Long break interval (blocks)',
      automationSection: 'Cycle Automation',
      autoStartBreaks: 'Auto-start breaks',
      autoStartFocus: 'Auto-start focus blocks',
      audioSection: 'Web Audio & Ambience',
      soundVolume: 'Volume',
      ambientMode: 'Ambient sound',
      testChime: 'Test chime',
      save: 'Save',
      resetDefaults: 'Reset defaults',
      close: 'Close',
    },
    documentTitle: {
      idle: 'FocusBit Timer — Retro Pomodoro & Deep-Work Tracker | Tobix.app',
      running: '{time} · {mode} — FocusBit',
      paused: '[{time}] {mode} (Paused) — FocusBit',
    },
    footer: {
      tagline: 'Local-First Pomodoro & Deep-Work Tracker · Zero Trackers',
      tobixApp: 'Tobix.app',
      privacy: 'Privacy',
      cookies: 'Cookies',
    },
  },
  pl: {
    header: {
      brand: 'FOCUSBIT',
      subtitle: 'Minimalistyczny Retro Pomodoro',
      hubLink: 'Tobix.app',
      settings: 'Ustawienia',
      muteAudio: 'Wycisz dźwięk',
      unmuteAudio: 'Włącz dźwięk',
      switchLocaleLabel: 'Zmień język na angielski',
      localeBadge: 'PL',
    },
    modes: {
      focus: 'Skupienie',
      shortBreak: 'Krótka przerwa',
      longBreak: 'Długa przerwa',
    },
    status: {
      idle: 'Gotowy',
      running: 'W toku',
      paused: 'Pauza',
    },
    controls: {
      start: 'Start',
      pause: 'Pauza',
      resume: 'Wznów',
      reset: 'Reset',
      skip: 'Pomiń',
      cycleLabel: 'Cykl',
    },
    shortcuts: {
      title: 'Skróty',
      items: {
        startPause: { key: 'Spacja', label: 'Start / Pauza' },
        reset: { key: 'R', label: 'Reset' },
        skip: { key: 'S', label: 'Pomiń' },
        modes: { key: '1-3', label: 'Tryb' },
        mute: { key: 'M', label: 'Wycisz' },
      },
    },
    audio: {
      title: 'Audio i tło',
      soundOn: 'Dźwięk wł.',
      soundOff: 'Wyciszony',
      ambientLabel: 'Tło audio',
      modes: {
        off: 'Wył.',
        rain: 'Deszcz',
        brown: 'Brązowy szum',
      },
    },
    tasks: {
      title: 'Kolejka zadań',
      progressLabel: 'Ukończono {done} z {total} (pozostało: {open})',
      placeholder: 'Dodaj zadanie do zrobienia...',
      add: 'Dodaj',
      emptyState: 'Brak zadań. Dodaj pierwsze powyżej lub uruchom blok skupienia.',
      clearDone: 'Usuń ukończone',
      activeBadge: 'AKTYWNE',
      pomodorosLabel: 'Pomodoro',
      setActiveAria: 'Ustaw jako aktywne zadanie',
      toggleDoneAria: 'Przełącz status ukończenia',
      deleteTaskAria: 'Usuń zadanie',
    },
    stats: {
      title: 'Statystyki skupienia',
      todayBlocks: 'Bloki dziś',
      todayMinutes: 'Minuty dziś',
      streakDays: 'Seria dni',
      chartTitle: 'Ostatnie 7 dni',
      minutesUnit: 'min',
      blocksUnit: 'bl.',
      weekdaysShort: ['Nd', 'Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'Sb'],
    },
    settings: {
      title: 'Ustawienia',
      durationsSection: 'Czasy trwania (min)',
      focusMinutes: 'Skupienie',
      shortBreakMinutes: 'Krótka przerwa',
      longBreakMinutes: 'Długa przerwa',
      longBreakInterval: 'Długa przerwa co (bloki)',
      automationSection: 'Automatyzacja cyklu',
      autoStartBreaks: 'Auto-start przerw',
      autoStartFocus: 'Auto-start bloków skupienia',
      audioSection: 'Dźwięk Web Audio i tło',
      soundVolume: 'Głośność',
      ambientMode: 'Dźwięk w tle',
      testChime: 'Testuj dzwonek',
      save: 'Zapisz',
      resetDefaults: 'Przywróć domyślne',
      close: 'Zamknij',
    },
    documentTitle: {
      idle: 'FocusBit Timer — Retro Pomodoro & Deep-Work Tracker | Tobix.app',
      running: '{time} · {mode} — FocusBit',
      paused: '[{time}] {mode} (Pauza) — FocusBit',
    },
    footer: {
      tagline: 'Timer Pomodoro z lokalnym zapisem · Zero trackerów',
      tobixApp: 'Tobix.app',
      privacy: 'Prywatność',
      cookies: 'Cookies',
    },
  },
};
