# FocusBit Timer

Minimalist retro Pomodoro timer with a task queue and local focus stats for **[focusbit.tobix.app](https://focusbit.tobix.app/)**.

## Features
- **Drift-free timer engine:** Timestamp-anchored (`targetEndMs`) countdown across focus, short break, and long break phases so background tab throttling does not skew the clock.
- **Web Audio completion chimes:** Four synthesized melodies with softer break variants, preview, volume control, and mute toggle.
- **Task queue:** Local task list with active task selection, per-task Pomodoro counters, completion toggling, and clearing done items.
- **Focus stats:** Daily completed blocks, focus minutes, streak tracking, and a 7-day bar chart stored locally in `localStorage`.
- **Bilingual and keyboard controls:** EN/PL switch, live tab title countdown, and input-safe shortcuts (`Space`, `R`, `S`, `1`/`2`/`3`, `M`).
- **Local storage only:** No analytics, no telemetry, no accounts, and no third-party cookies. Uses exactly two `localStorage` keys (`focusbit_settings_v1`, `focusbit_data_v1`).

## Tech Stack
- React 19 + TypeScript (strict)
- Vite 8 + Tailwind CSS v4
- Web Audio API
- Node built-in test runner via `tsx --test`

## Local Development

```bash
npm install
npm run dev      # http://localhost:3001
npm run lint     # TypeScript type-check (tsc --noEmit)
npm test         # Run unit tests (tsx --test src/core/timer.test.ts)
npm run build    # Production bundle in dist/
```

## Live URL
- Production: [https://focusbit.tobix.app/](https://focusbit.tobix.app/)
- Hub: [https://tobix.app/](https://tobix.app/)
