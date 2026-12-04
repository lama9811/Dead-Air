# Real-device test (task 10)

Do this on one iPhone and one Android. Tick each box, and write the result as one line in `KIRO_NOTES.md`.

## Setup
- [ ] Deploy to GitHub Pages (or run `npm run dev` and open the `https://<LAN-IP>:5173` URL on both phones).
- [ ] Open the app once on each phone **with network**, wait for it to load fully, then **Add to Home Screen**.
- [ ] Turn on **airplane mode** on both phones (and turn Wi-Fi off too). Reopen the app from the home screen. It must load.

## Core flow (phones 30 cm apart, quiet room)
| Test | iPhone → Android | Android → iPhone |
|---|---|---|
| Notice, 1 part ("WATER AT 3PM") | [ ] | [ ] |
| Medical card, filled in completely (several parts) | [ ] | [ ] |
| Location card, GPS fill works in airplane mode | [ ] | [ ] |
| Opening Location over a saved draft asks for a fresh fix; "fix 0 s ago" appears and counts up | [ ] | [ ] |
| BROADCAST with a fix older than 2 minutes gets a new fix within 10 s, then sends | [ ] | [ ] |
| Location blocked: the reason shows once, and the confirm box appears with SEND ANYWAY and CANCEL visible above the tab bar | [ ] | [ ] |
| Typed coordinates are never replaced by GPS: BROADCAST shows "Send these coordinates? (manual)" | [ ] | [ ] |
| Latitude or longitude empty: BROADCAST is disabled | [ ] | [ ] |
| iPhone: a broadcast that waited for GPS still makes sound | [ ] | [ ] |
| Microphone blocked or missing: LISTEN shows the matching help (blocked / not found / busy) | [ ] | [ ] |
| Direction + distance shows on the received Location card | [ ] | [ ] |
| Relay: receiver re-broadcasts, a third phone gets it, the sender ignores the echo | [ ] | [ ] |
| Ultrasound mode | [ ] | [ ] |
| Read aloud | [ ] | [ ] |
| Inbox survives closing and reopening the app | [ ] | [ ] |

## Hard cases
- [ ] **Noisy room** (TV, chatter or a fan). Write down how many tries it took.
- [ ] **Missing part:** move the phones apart halfway through a multi-part card. After 30 s, the "missing parts" warning appears. Press broadcast again; the gaps fill in.
- [ ] **Distance:** largest distance that still decodes: ____ cm (audible), ____ cm (ultrasound).
- [ ] **Mic denied:** deny the permission once and check the help text matches what that phone actually shows.
- [ ] **iOS:** listening keeps working after you switch tabs inside the app. Write down what happens when the screen locks.
- [ ] **Reduce motion** turned on in the phone's settings: flicker, shake, sweep and type-out stop.

## If something fails
Open `/proof.html` on both phones to check whether raw ggwave works there. If it does, the bug is in the app, not in the audio.
