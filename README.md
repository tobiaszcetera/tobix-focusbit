# FocusBit Timer

Minimalist retro Pomodoro timer and local-first deep-work tracker for **[focusbit.tobix.app](https://focusbit.tobix.app/)**.

## Features
- **Drift-Free Timer Engine:** Timestamp-anchored (`targetEndMs`) countdown immune to browser tab throttling across Focus, Short Break, and Long Break phases.
- **Procedural Web Audio Synth:** Synthesized retro completion chime plus zero-asset ambient rain and brown noise generators with volume control and mute toggle.
- **Task Queue:** Lightweight local task list with active task assignment, per-task pomodoro counters, completion toggling, and one-click done cleanup.
- **Deep-Work Stats:** Daily completed blocks, focus minutes, streak calculation, and a 7-day activity bar chart stored purely in `localStorage`.
- **Bilingual & Keyboard-First:** Instant EN/PL switch, dynamic tab title countdown, and input-safe keyboard shortcuts (`Space`, `R`, `S`, `1`/`2`/`3`, `M`).
- **Zero Trackers:** Purely client-side local-first app with no analytics, no telemetry, and no third-party cookies.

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
