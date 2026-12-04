# Tasks: Dead Air

- [x] 1. Day-1 proof: text box + Send + Listen over ggwave; measure the byte limit (140). _R1, R2_
- [x] 2. Steering files: product, tech, accessibility.
- [x] 3. Codec
  - [x] 3.1 Card types, compact ASCII JSON, strict validation. _R3.1, R3.3_
  - [x] 3.2 CRC-8 checksum and frame format `DA1|ID|n/N|payload|CS`. _R3.3_
  - [x] 3.3 Split into frames / rebuild from frames. _R1.3, R2.2_
  - [x] 3.4 Reassembler: dedupe, progress, 30 s missing-part report. _R2.2–R2.4_
  - [x] 3.5 Property-based tests: round trip, shuffle, duplicates, corruption, size, no mixing.
  - [x] 3.6 Hook: run codec tests on save.
- [x] 4. Audio
  - [x] 4.1 ggwave wrapper: encode, stoppable playback, listen with voice processing off. _R2.1_
  - [x] 4.2 Handshake screech synth (no recordings). _R1.1_
  - [x] 4.3 Transmitter: handshake then frames, progress, stop. _R1.1, R1.2_
  - [x] 4.4 End-to-end test through real ggwave with noise.
- [x] 5. Store: inbox in localStorage, dedupe by id, survives reload. _R4.2_
- [x] 6. UI
  - [x] 6.1 Shell: three tabs, CRT theme, reduce-motion. _R5_
  - [x] 6.2 Transmit: type picker, Medical/Location/Notice forms, GPS fill, big button, waveform, "part n of N". _R1, R3.2_
  - [x] 6.3 Listen: radar + static, tuning-in, progress, missing-part warning, mic-denied help, type-out. _R2_
  - [x] 6.4 Inbox: ghost transmissions, details, delete. _R4.2_
  - [x] 6.5 Contrast test over theme tokens. _R5.2_
- [x] 7. Offline PWA: manifest, icons, precache incl. ggwave wasm. _R4.1_
- [x] 8. Stretch: Relay, direction + distance, Ultrasound mode, Read aloud.
- [x] 9. GitHub Pages deploy workflow.
- [ ] 10. Real-device test: iPhone + Android, airplane mode, noisy room, 30 cm. _Nov 25 / Nov 29_ · checklist: `docs/submission/DEVICE_TEST.md`
- [ ] 11. Demo video, write-up, social post, blog, Devpost. Drafts in `docs/submission/`; video shots in `DEMO_SHOTLIST.md`.
- [x] 12. Fresh GPS for Location cards. _R3.2, R3.4–R3.10_
  - [x] 12.1 Pure fix logic in `src/lib/geo.ts`: format fix age ("fix 12 s ago", "manual"), and decide whether broadcast needs a fresh fix, needs user confirmation (manual or older coordinates), or is disabled (no coordinates). Also add a pure function deciding whether a fresh fix is needed at Transmit (age > 120 s or no fix), and export constants for the 120 s staleness threshold and the 10 s timeout. _R3.4, R3.5, R3.6, R3.8, R3.9_
  - [x] 12.2 Unit tests for the geo logic: age formatting, manual label, confirm and disabled decisions, and the refresh decision (exactly 120 s needs no refresh; > 120 s or no fix needs refresh) and that the timeout constant is 10000 ms. _R3.4, R3.5, R3.8, R3.9_
  - [x] 12.3 Property-based tests (fast-check, arbitraries in `test/arbitraries.ts`): age is never negative and grows with time; draft-restored coordinates never yield a fix age; no coordinates always disables broadcast; manual or older coordinates always require confirmation; refresh is needed exactly when there is no fix or age > 120 s (age of exactly 120 s never needs refresh); the timeout constant is 10000 ms. _R3.4, R3.6, R3.8, R3.9_
  - [x] 12.4 `src/ui/transmit.ts`: request a fresh GPS fix every time the Location form is shown, even when `drafts.L.la` is already saved. Fill latitude and longitude from that fix. _R3.2_
  - [x] 12.5 `src/ui/transmit.ts`: keep the fix timestamp in memory only (never persisted, never restored from drafts) and show the age live, updating on a timer that stops when the form is hidden. _R3.5, R3.6_
  - [x] 12.6 `src/ui/transmit.ts`: on Transmit for a Location card, if the current fix is older than 2 minutes (or there is none), request a fresh fix with a 10-second timeout and broadcast the coordinates from it. If the fix is 2 minutes old or newer, broadcast without a new request. On failure or timeout fall back to the R3.8 confirmation flow (R3.9 when no coordinates). Never block broadcasting longer than 10 s waiting for GPS. _R3.4, R3.8, R3.9_
  - [x] 12.7 `src/ui/transmit.ts`: on GPS failure (denied, timeout, unavailable) show the reason and allow manual latitude/longitude entry. Require a confirmation before broadcasting manual or older coordinates, showing their age or "manual". Disable broadcast when there are none. This is also the fallback path used by 12.6 when a fresh fix fails or times out. _R3.7, R3.8, R3.9_
  - [x] 12.8 Typed coordinates are never replaced by GPS (found by an automated security review of 12.6). `src/lib/geo.ts`: `decideBroadcast` takes `manual` and returns `confirm` for typed coordinates. `src/ui/transmit.ts`: the automatic fix on opening the form skips typed coordinates, and a fix that arrives after the user edited latitude or longitude is dropped. Unit and property tests: manual with coordinates never gives `refresh` or `send`. _R3.10_
- [x] 13. Distinguish microphone errors. _R2.5–R2.10_
  - [x] 13.1 `src/audio/ggwave.ts`: replace the blanket `MicPermissionError` with a typed mic error carrying a kind (`denied`, `not-found`, `not-readable`, `unsupported`, `unknown`) and the original browser message. Add a pure mapping function from error name and environment (getUserMedia present, secure context) to kind. _R2.5–R2.10_
  - [x] 13.2 Unit tests for the mapping: NotAllowedError, NotFoundError, NotReadableError, missing getUserMedia, insecure context, and unknown errors (including non-Error values). Check that only NotAllowedError maps to `denied`. _R2.5–R2.10_
  - [x] 13.3 `src/ui/state.ts`: change `rx.error` to carry the kind and the browser message. _R2.9, R2.10_
  - [x] 13.4 `src/ui/listen.ts` and `src/proof.ts`: show exactly one help text per kind (browser and OS settings for denied, check connected microphone for not-found, close other apps for not-readable, use a supported browser over HTTPS for unsupported, generic message plus browser message for unknown). _R2.5–R2.10_

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["10", "11", "12.1", "13.1"] },
    { "id": 1, "tasks": ["12.2", "12.3", "12.4", "13.2", "13.3"] },
    { "id": 2, "tasks": ["12.5", "13.4"] },
    { "id": 3, "tasks": ["12.6"] },
    { "id": 4, "tasks": ["12.7"] },
    { "id": 5, "tasks": ["12.8"] }
  ]
}
```
