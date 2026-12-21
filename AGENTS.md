# AGENTS.md — tobix-focusbit

## Overview
Local-first minimalist retro Pomodoro timer and deep-work tracker for `https://focusbit.tobix.app/`, deployed on Cloudflare Pages (`tobix-focusbit`).

## Tech Stack
- React 19, TypeScript (strict), Vite 8, Tailwind CSS v4
- Web Audio API procedural sound engine (four synthesized completion chimes)
- Built-in unit tests via `tsx --test`

## Verification Commands
Run before reporting completion or pushing to `main`:
- `npm run lint` (`tsc --noEmit`)
- `npm test` (`tsx --test src/core/timer.test.ts`)
- `npm run build` (`vite build`)

## Project Conventions & Guardrails
- **Strict Local Storage Surface (Exactly 2 Keys):** Persist user state strictly using `focusbit_settings_v1` and `focusbit_data_v1` in `localStorage`. Do NOT add extra storage keys, analytics, tracking scripts, or marketing cookies.
- **Drift-Free Countdown Architecture:** Compute remaining time from an absolute `targetEndMs` (`Date.now() + remainingMs`) anchor rather than decrementing inside `setInterval` ticks, so background tab throttling cannot introduce timer drift.
- **Input-Safe Hotkeys:** Global keyboard shortcuts (`Space`, `R`, `S`, `1`/`2`/`3`, `M`, etc.) MUST be ignored whenever focus is inside `<input>`, `<textarea>`, `<select>`, or `contentEditable` elements, or when modifier keys (`ctrlKey`, `metaKey`, `altKey`) are pressed.
- **Bilingual UI (EN/PL):** Keep all UI copy, settings labels, dynamic `document.title` templates, and legal links in sync between English and Polish in `src/i18n.ts`.
- **Web Audio Procedural Synth:** Synthesize each completion preset with Web Audio oscillators and gain envelopes. Use a gentler melody for breaks. Unlock AudioContext on user gestures and disconnect nodes after playback or teardown.
- **Footer Legal Links:** Preserve outbound links to `https://tobix.app/` (EN) or `https://tobix.app/pl/` (PL), `https://tobix.app/privacy`, and `https://tobix.app/cookies`.
- **SEO & Social Cards:** Preserve `public/og-image.png` (`1200x630`), `public/favicon.svg`, `og:*` metadata, and `twitter:card="summary_large_image"` in `index.html`.
- **Git Hygiene:** Never force-push to `main`.
