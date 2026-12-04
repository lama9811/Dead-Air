# Devpost submission

**Name:** Dead Air
**Tagline:** When the towers fall, sound still travels.
**Category:** Resurrection (the dial-up modem)
**Bonus:** Best Student Project: Resurrection · Best Demo · Social Blitz · Bonus Blog

**Links**
- Live app: `https://lama9811.github.io/Dead-Air/` **[CHECK after the Pages deploy]**
- Repo: `https://github.com/lama9811/Dead-Air`
- Video: **[FILL IN: YouTube, public]**
- Social post: **[FILL IN]** · Blog: **[FILL IN]**

**Student details (every team member):** LinkedIn, student email, year, degree, Morgan State University. **[FILL IN]**

---

## Inspiration
After hurricanes, floods and earthquakes, cell towers and power fail right when people most need to share information. But every phone still has a speaker and a microphone. In 1998 that was all a computer needed to get online: a modem screaming down a phone line. Dead Air brings that dead technology back as an emergency radio.

## What it does
One phone screeches like a dial-up modem, and every phone in earshot receives the message. No internet, no pairing, no app store.

- **Three card types:** Medical (blood type, allergies, medications, contact; saved on your phone, ready to beam to a medic), Location (GPS, which works offline, plus a label; the app shows how old the fix is, gets a fresh one before sending, asks before sending older or typed coordinates, and never swaps a place you typed for your own position), and Notice (free text for a whole shelter).
- **Multi-part messages:** long cards are split into numbered frames, checked with a CRC-8, deduplicated and reassembled in any order. After 30 s the app says exactly which parts are missing, and broadcasting again fills the gaps.
- **Relay:** one tap re-broadcasts a card so it hops across a building. Phones that already have it ignore the echo.
- **Direction and distance:** "312 m north-east", because there are no map tiles offline.
- **Clear microphone help:** blocked, missing, busy and unsupported microphones each get their own plain fix-it message, never a generic "permission denied".
- **Ultrasound mode** for quiet places, and **read aloud** for low-vision users.
- **Works fully offline** after the first visit (PWA), and every card is saved on the device.
- **Accessible:** 56 px+ buttons, WCAG AA contrast (tested), and the spooky CRT effects switch off with reduce-motion.

## How we built it
Vite + TypeScript with plain DOM, ggwave (WebAssembly) for the data tones, the Web Audio API for a handshake screech synthesized from scratch (dial tone, dialing beeps, answer tone, carrier bongs, warbling static; no recordings), vite-plugin-pwa for offline use, and GitHub Pages for free https.

It was built with **Kiro**, spec first: EARS requirements → design → 13 tasks built one by one, including two added mid-project when the requirements changed. Steering files keep the codec pure and the UI accessible. Hooks run the tests on every codec save and check new UI files for accessibility. fast-check property tests cover round trips, shuffled and duplicated frames, single-character corruption, frame size and interleaved senders, and an end-to-end test pushes real frames through ggwave with added noise. Full details are in `docs/submission/HOW_I_USED_KIRO.md`.

## Challenges we ran into
- **140 bytes.** ggwave decodes up to 140 bytes per transmission, and 141 fails (measured on day 1). Fitting a card meant compact JSON with one-letter keys and a 4-character id, so the largest frame is 128 bytes.
- **Phones fight you.** Echo cancellation and noise suppression treat data tones as noise, so the mic runs with all of it turned off. iOS only unlocks audio inside a tap.
- **Partial messages.** Sound gets lost. Designing missing-part detection and "broadcast again with the same id" so receivers fill gaps instead of starting over.
- **[YOU]** Add what actually happened in the real-device tests.

## Accomplishments that we're proud of
- A cross-brand, zero-network, one-to-many channel using nothing but a speaker and a mic.
- Property tests show that any single changed character in any frame is always rejected.
- The modem screech is entirely synthesized code.

## What we learned
**[YOU]**

## What's next for Dead Air
Error-correcting resend requests sent by the receiver, an "I got it" acknowledgement tone, more card types (shelter status, roll call), and field tests with a local CERT team.

## Prior art (said openly)
ggwave's own demos and the old Chirp company already sent data over sound. Dead Air's contribution is the emergency use case, the offline-first card system, multi-part reliability, and the dial-up experience.

## Built with
typescript · vite · ggwave · webassembly · web-audio-api · pwa · workbox · fast-check · vitest · github-pages · kiro
