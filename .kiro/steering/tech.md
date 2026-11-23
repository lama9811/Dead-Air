---
inclusion: always
---
# Tech

- Vite + TypeScript, plain DOM (tiny `h()` helper in `src/ui/dom.ts`). No framework.
- ggwave (npm, WebAssembly inlined in JS) encodes/decodes sound. Max 140 bytes per transmission (measured day 1).
- Web Audio API for playback and the handshake synth; `getUserMedia` for the mic with echo cancellation, noise suppression and auto gain **off**.
- vite-plugin-pwa (Workbox) precaches everything; localStorage for inbox, drafts and settings.
- Vitest + fast-check for unit and property-based tests. `npm test`.
- GitHub Pages hosting via `.github/workflows/deploy.yml`. MIT license.

## Hard rules
- **No server, no network calls.** Nothing leaves the phone except sound.
- **`src/codec/` is pure**: no audio, no DOM, no `Date.now()` (time is passed in). That is what keeps it property-testable.
- Never put received text into `innerHTML`; card text comes from the air and is untrusted.
- Audio must start from a user tap (iOS unlocks audio only inside a gesture).

## Layout
- `src/codec/` cards ↔ compact JSON ↔ frames `DA1|ID|n/N|payload|CRC8`, reassembly.
- `src/audio/` ggwave wrapper, handshake synth, transmitter.
- `src/store/` inbox.
- `src/lib/` geo (distance/direction).
- `src/ui/` screens, state, theme.
