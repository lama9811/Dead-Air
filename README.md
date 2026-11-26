# Dead Air

> When the towers fall, sound still travels.

Dead Air brings dial-up modem sound back so phones can pass emergency messages through the air when cell towers and Wi-Fi are down. One phone screeches like a 1998 modem; every phone in earshot receives the card. No internet, no pairing, no app store. Built on [ggwave](https://github.com/ggerganov/ggwave) (MIT).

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

```
card ──▶ compact JSON ──▶ frames  DA1|K7Q2|2/3|{"t":"M","b":"O+",…|9F ──▶ ggwave tones ──▶ air
air ──▶ mic ──▶ ggwave decode ──▶ check marker + CRC-8 ──▶ reassemble by id ──▶ validate ──▶ card
```

The modem screech is synthesized from scratch with the Web Audio API (dial tone, dialing beeps, answer tone, carrier bongs, warbling static). It is decoration and carries no data. No recordings are used.

Code layout: `src/codec/` (pure logic, no audio or DOM), `src/audio/` (ggwave, handshake, transmitter), `src/store/` (inbox), `src/lib/` (geo), `src/ui/` (screens and theme). Specs, steering and hooks are in `.kiro/`.

## Submission

Live app: _coming soon (GitHub Pages)_ · Demo video: _coming soon_

The write-up, Devpost text, demo shot list and device-test checklist are in [`docs/submission/`](docs/submission/). See [How I used Kiro](docs/submission/HOW_I_USED_KIRO.md).

## License

MIT
