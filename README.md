# Dead Air

> When the towers fall, sound still travels.

Dead Air brings dial-up modem sound back so phones can pass emergency messages through the air when cell towers and Wi-Fi are down. One phone screeches like a 1998 modem; every phone in earshot receives the card. No internet, no pairing, no app store. Built on [ggwave](https://github.com/ggerganov/ggwave) (MIT) by [Georgi Gerganov](https://github.com/ggerganov).

🎥 **Demo video:** https://youtu.be/JRotHE2jaN8

<p align="center">
  <img src="docs/screenshots/listen-screen.png" alt="Dead Air's Listen screen on an iPhone in airplane mode, showing the radar and step-by-step help for turning on the microphone" width="300">
  <br>
  <em>The Listen screen on an iPhone in airplane mode. If the microphone is blocked, the app explains how to turn it on.</em>
</p>

## Features

- **Transmit:** pick a card, press **BROADCAST INTO THE DEAD AIR**. The phone plays a modem handshake, then the data tones, with a live waveform and "part 2 of 3".
- **Listen:** a radar sweep with static that tunes in when a message arrives. The card types itself out like an old terminal.
- **Three card types:** Medical (name, blood type, allergies, medications, contact; saved on your phone, ready to beam), Location (filled from GPS, which works offline), and Notice (free text).
- **Multi-part messages:** long cards are split into numbered frames, deduplicated and reassembled in any order. After 30 s of silence the app shows which parts are missing; when the sender broadcasts again, the gaps fill in.
- **Checksums:** every frame carries a CRC-8; corrupted frames are rejected, never shown.
- **Inbox:** received cards are saved on the phone as "ghost transmissions" and survive reloads.
- **Works offline:** after the first visit the app loads with airplane mode on.
- **Relay:** one tap re-broadcasts a received card, so a message hops across a building. Phones that already have it ignore the echo.
- **Direction and distance:** a Location card shows "312 m north-east" from you, since there are no map tiles offline.
- **Ultrasound mode:** a near-silent switch for quiet places.
- **Read aloud:** received cards can be spoken for low-vision users.
- **Accessible:** 56 px+ buttons, WCAG AA contrast (tested), and the spooky effects switch off with "reduce motion".

## Run it

```sh
npm install
npm run dev
```

The dev server prints an `https://<your-LAN-IP>:5173` URL. Open it on your laptop and your phone (same Wi-Fi) and accept the self-signed certificate warning, because phones only allow the microphone over https. Press **LISTEN** on one device and **BROADCAST** on the other. Hold the phones about 30 cm apart.

`/proof.html` is the original day-1 proof page (raw text over sound), handy for debugging.

## Test

```sh
npm test
```

- **Property-based tests** (fast-check) on the codec: round trip, shuffled frames, duplicates, single-character corruption always caught, every frame under the 140-byte limit, two senders never mix.
- **End to end through real ggwave:** a multi-part card goes to tones, gets room noise added, is decoded and reassembled, all in Node and with no speakers.
- **Contrast:** checks the real theme colours against WCAG AA.

## Build and deploy

```sh
npm run build   # outputs dist/
```

Pushing to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml`. In the repo, set Settings › Pages › Source to **GitHub Actions** once.

## How it works

**In plain English:** Dead Air sends emergency information from phone to phone **using sound**, like an old dial-up modem, so it still works when there's no cell signal or Wi-Fi.

```
Dead Air: send a card from phone to phone using sound
│
├── 📱 SENDER PHONE
│   ├── 1. You fill out a card (Medical / Location / Notice)
│   ├── 2. Card is turned into short text
│   ├── 3. Text is cut into numbered pieces      → "part 1 of 3", "2 of 3", "3 of 3"
│   │       └── each piece gets:
│   │           ├── a message ID                  → "K7Q2" (whose message is this?)
│   │           └── a CRC-8 checksum              → "9F"   (is it damaged?)
│   └── 4. ggwave turns each piece into beeps 🔊
│
├── 🌫️ THROUGH THE AIR (no internet, no Wi-Fi)
│
└── 📱 RECEIVER PHONE
    ├── 5. ggwave hears the beeps 🎤 and turns them back into text
    ├── 6. Checksum check
    │   ├── ✅ matches  → keep the piece
    │   └── ❌ wrong    → throw it away (noise damaged it)
    ├── 7. Deduplication
    │   └── already have this piece or message? → ignore it
    ├── 8. Reassembly
    │   └── put the pieces in order by number (arrival order doesn't matter)
    ├── 9. Missing-part detection
    │   └── nothing new for 30 s and still incomplete? → "missing part 2"
    ├── 10. ✅ Card complete → shown on screen and saved to the inbox
    └── 11. Relay (optional)
        └── re-broadcast the card 🔊 → the next phone receives it → the next one...
                                        (deduplication stops endless echoes)
```

### The pieces, explained

| Term | What it means | Where |
|---|---|---|
| **ggwave** | An open-source library that turns text into beeps and beeps back into text. It handles the sound. | `src/audio/ggwave.ts` |
| **Frames (splitting)** | One beep message holds only about 140 characters, so a long card is cut into numbered pieces ("part 2 of 3"). | `src/codec/frame.ts` |
| **Message ID** | A random 4-character tag (e.g. `K7Q2`) on every piece, so messages from two phones never get mixed up. | `src/codec/id.ts` |
| **CRC-8 checksum** | A short code computed from each piece. If noise changes even one character, the code won't match and the piece is thrown away, so the app never shows wrong info (like the wrong blood type). | `src/codec/checksum.ts` |
| **Out-of-order reassembly** | Pieces can arrive in any order; the phone puts them back together using their numbers. | `src/codec/reassembler.ts` |
| **Missing-part detection** | If a piece never arrives, the app shows which one is missing after 30 seconds, so the sender can broadcast again. Only the gaps are filled in. | `src/codec/reassembler.ts` |
| **Relay** | A phone can re-broadcast a card it received, so the message hops from phone to phone across a building. | `src/ui/inbox.ts`, `src/ui/transmit.ts` |
| **Deduplication** | Each phone remembers the message IDs it already has and ignores repeats, so relayed messages don't echo forever. | `src/codec/reassembler.ts` |

### What one frame looks like

```
DA1 | K7Q2 | 2/3 | {"t":"M","b":"O+",… | 9F
 │     │      │            │             └─ CRC-8 checksum
 │     │      │            └─ this piece of the card (≤ 110 characters)
 │     │      └─ part 2 of 3
 │     └─ message ID
 └─ "this is a Dead Air frame, version 1" (anything else is ignored)
```

**Who built what:** ggwave sends and hears the sound (steps 4 and 5). Everything else, including splitting, checksums, reassembly, missing-part detection, relay and deduplication, is Dead Air's own protocol.

The modem screech is synthesized from scratch with the Web Audio API (dial tone, dialing beeps, answer tone, carrier bongs, warbling static). It is decoration and carries no data. No recordings are used.

Code layout: `src/codec/` (pure logic, no audio or DOM), `src/audio/` (ggwave, handshake, transmitter), `src/store/` (inbox), `src/lib/` (geo), `src/ui/` (screens and theme). Specs, steering and hooks are in `.kiro/`.

## Submission

Live app: https://lama9811.github.io/Dead-Air/ · Demo video: https://youtu.be/JRotHE2jaN8

The write-up, Devpost text, demo shot list and device-test checklist are in [`docs/submission/`](docs/submission/). See [How I used Kiro](docs/submission/HOW_I_USED_KIRO.md).

## Credits

- **[ggwave](https://github.com/ggerganov/ggwave)** by [Georgi Gerganov](https://github.com/ggerganov) (MIT License): the library that turns data into sound and back. Dead Air uses it through the [`ggwave` npm package](https://www.npmjs.com/package/ggwave) (v0.4.0). The framing, checksums, reassembly, relay and app are Dead Air's own code built on top of it.

## License

MIT
