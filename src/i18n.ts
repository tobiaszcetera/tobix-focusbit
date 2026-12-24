import type { AlarmRepeatMode, ChimePreset, Locale, TimerMode, TimerStatus } from './types';

export interface FocusBitTranslations {
  header: {
    brand: string;
    subtitle: string;
    hubLink: string;
    hubUrl: string;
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
    presets: string;
    idleOnly: string;
    custom: string;
    editMinutes: string;
    progress: string;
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
    repeat: string;
    modes: Record<AlarmRepeatMode, string>;
    done: string;
    stop: string;
    soundOn: string;
    soundOff: string;
    presets: Record<ChimePreset, string>;
  };
  tasks: {
    title: string;
    progressLabel: string;
    placeholder: string;
    add: string;
    emptyState: string;
    clearDone: string;
    activeBadge: string;
    selectHint: string;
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
    chimePreset: string;
    on: string;
    off: string;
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
  guide: {
    title: string;
    intro: string;
    questions: { question: string; answer: string }[];
  };
  footer: {
    links: string;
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
      hubUrl: 'https://tobix.app/',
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
      presets: 'Focus and short break in minutes',
      idleOnly: 'Reset the timer to change durations.',
      custom: 'Custom',
      editMinutes: 'Edit minutes',
      progress: 'Progress',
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
      repeat: 'Alarm repeat',
      modes: { once: '1×', repeat3: '3×', continuous: 'Until stopped' },
      done: 'Session done!',
      stop: 'Stop alarm',
      soundOn: 'Chime On',
      soundOff: 'Muted',
      presets: {
        retroChime: 'Retro chime',
        victory8Bit: '8-bit victory',
        softBell: 'Soft bell',
        doublePulse: 'Double pulse',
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
      selectHint: 'Pick a task to track your focus blocks.',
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
      audioSection: 'Completion sound',
      soundVolume: 'Volume',
      chimePreset: 'Melody',
      on: 'ON',
      off: 'OFF',
      testChime: 'Preview',
      save: 'Save',
      resetDefaults: 'Reset defaults',
      close: 'Close',
    },
    documentTitle: {
      idle: 'FocusBit Timer — Retro Pomodoro & Deep-Work Tracker | Tobix.app',
      running: '{time} · {mode} — FocusBit',
      paused: '[{time}] {mode} (Paused) — FocusBit',
    },
    guide: {
      title: 'How to use FocusBit',
      intro: 'Pick one task and start a 25-minute focus block. Take a 5-minute break when the chime sounds. After four blocks, enjoy a longer break.',
      questions: [
        {
          question: 'What do the numbers in 50/10 mean?',
          answer: 'You get 50 minutes of focus and a 10-minute short break. The long break stays the same.',
        },
        {
          question: 'How do I set my own time?',
          answer: 'Before starting, choose a mode and click the clock. Enter the minutes and press Enter to save or Escape to cancel.',
        },
        {
          question: 'How do I count blocks for a task?',
          answer: 'Select its name in the queue. When a focus block ends, it counts toward the task shown under the clock.',
        },
        {
          question: 'Where is my progress saved?',
          answer: 'This browser stores your tasks, settings and daily totals locally. Clearing site data removes them.',
        },
      ],
    },
    footer: {
      links: 'Footer links',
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
      hubUrl: 'https://tobix.app/pl/',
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
      presets: 'Skupienie i krótka przerwa w minutach',
      idleOnly: 'Aby zmienić czas, zresetuj timer.',
      custom: 'Własny',
      editMinutes: 'Zmień liczbę minut',
      progress: 'Postęp',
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
      repeat: 'Powtarzanie alarmu',
      modes: { once: '1×', repeat3: '3×', continuous: 'Do zatrzymania' },
      done: 'Koniec sesji!',
      stop: 'Zatrzymaj alarm',
      soundOn: 'Dźwięk wł.',
      soundOff: 'Wyciszony',
      presets: {
        retroChime: 'Dzwonek retro',
        victory8Bit: 'Triumf 8-bit',
        softBell: 'Delikatny dzwonek',
        doublePulse: 'Podwójny puls',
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
      selectHint: 'Wybierz zadanie, by zliczać jego bloki.',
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
      audioSection: 'Dźwięk końca sesji',
      soundVolume: 'Głośność',
      chimePreset: 'Melodia',
      on: 'WŁ.',
      off: 'WYŁ.',
      testChime: 'Odsłuchaj',
      save: 'Zapisz',
      resetDefaults: 'Przywróć domyślne',
      close: 'Zamknij',
    },
    documentTitle: {
      idle: 'FocusBit Timer — Minimalistyczny timer Pomodoro online bez reklam | Tobix.app',
      running: '{time} · {mode} — FocusBit',
      paused: '[{time}] {mode} (Pauza) — FocusBit',
    },
    guide: {
      title: 'Jak korzystać z FocusBit?',
      intro: 'Wybierz jedno zadanie i zacznij od 25 minut skupienia. Po sygnale odpocznij przez 5 minut. Po czterech blokach zrób sobie dłuższą przerwę.',
      questions: [
        {
          question: 'Co oznacza 50/10?',
          answer: 'To 50 minut skupienia i 10 minut krótkiej przerwy. Czas długiej przerwy pozostaje bez zmian.',
        },
        {
          question: 'Jak ustawić własny czas?',
          answer: 'Przed startem wybierz tryb i kliknij zegar. Wpisz liczbę minut. Enter zapisuje zmianę, a Esc ją anuluje.',
        },
        {
          question: 'Jak zliczać bloki dla zadania?',
          answer: 'Kliknij nazwę zadania w kolejce. Po zakończeniu bloku skupienia licznik wzrośnie przy zadaniu widocznym pod zegarem.',
        },
        {
          question: 'Gdzie zapisują się moje postępy?',
          answer: 'Zadania, ustawienia i dzienne statystyki są zapisane lokalnie w tej przeglądarce. Wyczyszczenie danych witryny je usunie.',
        },
      ],
    },
    footer: {
      links: 'Linki w stopce',
      tagline: 'Timer Pomodoro z lokalnym zapisem · Zero trackerów',
      tobixApp: 'Tobix.app',
      privacy: 'Prywatność',
      cookies: 'Cookies',
    },
  },
};
