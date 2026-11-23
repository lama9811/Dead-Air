# Design: Dead Air

One small offline web app. No server, no database, no login. Everything runs on the phone; the only thing that leaves it is sound.

## Architecture

```
 ┌──────────── src/ui ─────────────┐     ┌──── src/store ────┐
 │ transmit · listen · inbox       │────▶│ Inbox (localStorage)
 │ state.ts (event bus, settings)  │     └───────────────────┘
 └──────┬──────────────────┬───────┘
        │ card             │ text from mic
 ┌──────▼──── src/codec (pure) ─────────────┐
 │ card.ts   Card ↔ compact ASCII JSON      │
 │ frame.ts  JSON ↔ DA1|ID|n/N|slice|CRC8   │
 │ reassembler.ts  frames → Card, dedupe,   │
 │                 missing-part detection   │
 └──────┬──────────────────▲───────────────┘
        │ frames           │ decoded text
 ┌──────▼──── src/audio ───┴───────────────┐
 │ transmitter.ts  handshake, then frames  │
 │ handshake.ts    synthesized screech     │
 │ ggwave.ts       encode / play / listen  │
 └─────────────────────────────────────────┘
```

## Data model (compact keys keep frames short)

| Card | Keys |
|---|---|
| Medical `t:"M"` | `n` name, `b` blood type (A±, B±, AB±, O±), `a` allergies, `m` medications, `c` contact; all optional, ≤ 60 chars |
| Location `t:"L"` | `la`, `lo` (5 decimals ≈ 1 m), `l` label |
| Notice `t:"N"` | `x` text, 1–280 chars |

`encodeCard` writes keys in a fixed order and `\u`-escapes every non-ASCII character, so a frame is always printable ASCII. `validateCard` is strict: unknown keys, wrong types, out-of-range coordinates or unknown blood types are rejected (R3.3).

## Frame format

```
DA1|K7Q2|2/3|<≤110 chars of JSON>|9F
```

- `DA1`: marker + version; anything else (noise, other ggwave apps) is ignored.
- `K7Q2`: 4-char id (Crockford base32) so two senders never mix.
- `2/3`: part/total, 1–99.
- `9F`: CRC-8 (poly 0x07) over everything before it. A degree-8 CRC detects every burst of ≤ 8 bits, so **any single changed ASCII character is always detected**. That is the property the corruption test checks.
- Max frame = 3+1+4+1+5+1+110+3 = 128 bytes < 140 (ggwave limit measured day 1).

## Receiving (R2)

`Reassembler.push(text, now)` returns one of `rejected | duplicate | progress | complete | invalid-card`.
- Frames are grouped by id; a frame whose total disagrees with its group is rejected.
- Repeated frames, and whole repeated or relayed messages after completion, are `duplicate` (R2.3).
- `stale(now)` lists messages with no new frame for 30 s and their missing part numbers (R2.4). The UI asks the sender to broadcast again; the sender's "broadcast again" reuses the same id when the card is unchanged, so the gaps fill in.
- The sender marks its own id as done so its own microphone doesn't receive it.
- Up to 16 pending messages; the oldest is evicted.

## Transmitting (R1)

`transmit(frames, mode, onProgress)` encodes every frame first (fail before any sound), then plays the ~2.6 s handshake (audible mode only), then each frame with a 400 ms gap. Progress reports `handshake` → `data part n/N` → `done`/`stopped`. Output passes through an AnalyserNode for the waveform.

### Handshake synth
Made from scratch with oscillators and filtered noise, never a recording: dial tone (350+440 Hz) → four made-up two-tone dialing beeps → 2100 Hz answer tone with phase-flip clicks → alternating 980/1180 Hz "bongs" over swelling band-passed hiss → FM-warbled square-wave screech. It carries no data.

## Offline (R4)

vite-plugin-pwa precaches all assets (ggwave's wasm is inlined in its JS chunk). Inbox, form drafts (your saved medical card) and settings live in localStorage, re-validated on load.

## UI

Three tabs (TRANSMIT / LISTEN / INBOX), bottom-fixed with 64 px buttons. Listening continues across tabs, and a pulsing dot shows the mic is live. Theme tokens in `src/ui/theme.css`; contrast is checked by `test/contrast.test.ts`. Reduce-motion disables flicker, shake, sweep and type-out.

Stretch features built: Relay (same id, so phones that already have it ignore it), direction + distance on Location cards ("312 m north-east", haversine + initial bearing), Ultrasound mode, Read aloud (speechSynthesis).

## Correctness properties (fast-check)

1. Round trip: `rebuild(encodeMessage(card, id)) == card` for any card.
2. Shuffled frames rebuild the same card.
3. Duplicated frames never change the result.
4. Changing any one character of any frame makes `parseFrame` reject it.
5. Every frame ≤ 140 bytes and ≤ 99 parts for any card.
6. Two interleaved senders never mix.
7. Distance is symmetric and bearing stays in [0, 360).

Plus an end-to-end test that pushes real frames through ggwave's encoder and decoder, with added noise, in Node.
