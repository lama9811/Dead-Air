# Demo video shot list (2:45 max)

Rules: filmed on real phones, your own voice, no copyrighted music, public on YouTube. Keep it under 3:00.

Before filming: put both phones in airplane mode, clear both inboxes, fill in your Medical card ahead of time, and set screen brightness to maximum.

| Time | Shot | Voice-over / title card |
|---|---|---|
| 0:00–0:15 | Dark room. Two phones, close-up on the airplane-mode icon. Press **BROADCAST** on phone A. The modem screech plays. Phone B's static tunes in and a red Medical card types itself out. | Title card: **DEAD AIR** |
| 0:15–0:40 | Plain text cards on black. | "After a disaster, the towers go dark. But every phone still has a speaker and a microphone." / "Dead Air turns them into a 1998 modem." |
| 0:40–1:05 | Medical: show the saved card, press broadcast, "part 1 of 3 … 3 of 3", card appears on B. | "A survivor beams their allergies and medications to a medic in seconds. No pairing, no app store." |
| 1:05–1:25 | Location in airplane mode: the form fills from GPS and "**fix 5 s ago**" counts up. Broadcast; B shows "**312 m north-east**". Optional 3 s cut: location turned off, BROADCAST, the "Send these coordinates?" box. | "GPS still works offline. Dead Air always sends a fresh fix, and asks before it sends an old one. There are no map tiles, so you get a direction and a distance." |
| 1:25–1:40 | Notice: one phone, three phones on a table. Broadcast "WATER AT 3PM, ROOM 4". All three receive it. | "One phone reaches a whole room at once. Bluetooth can't do that." |
| 1:40–2:00 | Same demo with a fan or chatter. Optional: tap **Relay** on B so a fourth phone across the room gets it. | "Every frame has a checksum. If a part goes missing, the app says which one, and you send it again." |
| 2:00–2:35 | Screen recording in Kiro: the spec (requirements → design → tasks), steering files, the codec test hook running on save, then **a property-based test catching a bug** (recipe below). | "I built it with Kiro: specs first, steering rules, hooks that run the tests on every save, and property-based tests that try thousands of random cards." |
| 2:35–2:45 | Both phones side by side, then the repo URL. | "Dial-up died. It came back to save lives. Dead Air." |

## Recipe: a property-based test catching a bug (verified)

This is a real and believable bug: the checksum covers only the payload, not the whole frame.

1. In `src/codec/frame.ts`, change both checksum lines to use only the payload:
   ```ts
   return `${body}|${crc8(f.payload)}`;          // in formatFrame
   if (crc8(m[4]) !== m[5]) return null;          // in parseFrame
   ```
2. Save. The **Codec tests on save** hook runs the tests. You can also run `npx vitest run test/codec.test.ts -t corruption`.
3. fast-check fails after a handful of runs and shrinks the failure to a tiny counterexample, for example a Location card with id `AA0A` and one changed character **in the id**. A corrupted id would make a part go to the wrong message, and the checksum didn't notice.
4. Undo it with `git checkout -- src/codec/frame.ts`. The tests pass again.

Voice line: "I thought the checksum was fine. fast-check found the gap in under a second: a changed character in the message id slipped through."
