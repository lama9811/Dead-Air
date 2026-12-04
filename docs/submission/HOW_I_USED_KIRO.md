# How I used Kiro

> Lines marked **[YOU]** need your own experience: something only you saw while building. Judges can tell the difference between a real story and a made-up one, so replace them or delete them. Everything else here comes from what is in the repo.

Dead Air was built task by task from a Kiro spec, never with "build me the whole app". Everything Kiro used is committed in `.kiro/`.

## 1. Spec-driven development: `.kiro/specs/dead-air/`

- **requirements.md:** five requirements in EARS form (R1 Transmit, R2 Receive, R3 Card types, R4 Offline, R5 Accessibility), written from the PRD.
- **design.md:** Kiro turned the requirements into an architecture with three layers (`codec` → `audio` → `ui`), a data model with short keys so frames stay small, and the exact frame format `DA1|K7Q2|2/3|<payload>|9F`. It also did the byte math (the largest frame is 128 bytes, under the 140-byte limit I measured on day 1) and listed seven correctness properties before any code was written.
- **tasks.md:** 11 tasks, each tagged with the requirement it satisfies (for example `_R2.2–R2.4_` on the reassembler). I built them one at a time and checked each one off.

What it did for me: the design decided the hard parts early, like what happens when a frame arrives twice, when two phones send at once, or when a part never arrives. Building after that was mostly filling in boxes.
**[YOU]** One moment where the spec changed your plan or caught a gap.

## 2. Steering: `.kiro/steering/`

| File | Included | Rule Kiro followed on every request |
|---|---|---|
| `product.md` | always | Every action works with one big button, offline. Plain words for stressed users. |
| `tech.md` | always | No server, no network calls. `src/codec/` stays pure (no audio, no DOM, not even `Date.now()`) so it can be property-tested. Never put received text into `innerHTML`. Audio starts only from a tap (iOS). |
| `accessibility.md` | only for `src/ui/**` | 56 px tap targets, WCAG AA contrast, green plus Medical red only, respect reduce-motion, aria-live status. |

What it did for me: because of `tech.md`, Kiro passed time *in* to the reassembler instead of reading the clock, which is why the 30-second missing-part logic can be tested without waiting 30 seconds. The `innerHTML` rule matters because card text comes from the air and anyone can transmit.
**[YOU]** A time steering stopped Kiro from doing the wrong thing.

## 3. Hooks: `.kiro/hooks/`

- **Codec tests on save** (`fileEdited` on `src/codec/**`): runs the codec, reassembler and over-the-air tests, then reports the failing property, the shrunk counterexample and the smallest fix. It is told not to "fix" the tests.
- **Accessibility check for new UI files** (`fileCreated` in `src/ui/`): checks the new file against `accessibility.md` and lists violations with line numbers.
- **Update README features** (`agentStop`): keeps the README feature list in sync with what has been built.

**[YOU]** What the accessibility hook flagged, if anything.

## 4. Property-based testing with fast-check

The codec is pure logic, so instead of a few hand-picked examples, fast-check generates thousands of random cards (including emoji, empty fields and maximum lengths) and checks seven properties:

1. **Round trip:** encode → split → rebuild gives back the identical card.
2. **Shuffled frames** rebuild the same card.
3. **Duplicates** never change the result.
4. **Corruption:** changing any one character of any frame is rejected (2,000 runs). CRC-8 guarantees this mathematically, and the test proves the code really does it.
5. **Size:** every frame is ≤ 140 bytes and ≤ 99 parts for any input.
6. **Two interleaved senders never mix.**
7. **Geo:** distance is symmetric and the bearing stays in [0, 360).

On top of these, an **end-to-end test** runs real frames through ggwave's encoder, adds room noise, decodes them and reassembles the card, all in Node with no speakers. 44 tests in total; `npm test` runs them in under a second.

**Example catch:** if the checksum covers only the payload instead of the whole frame, which is an easy mistake, property 4 fails after 9 random cases. fast-check shrinks it to a Location card where one changed character *in the message id* gets through, which would have sent a part to the wrong message.
**[YOU]** If PBT caught a real bug while you were building, tell that story here instead, or as well.

## 5. MCP

- **Playwright MCP** (`.kiro/settings/mcp.json`): the agent opened the app in a real browser, clicked through Transmit, Listen and Inbox, and took screenshots to check the screens, including the app with the network turned off.
  **[YOU]** Confirm this was done from Kiro and add one thing it found.

## 6. Build diary

`KIRO_NOTES.md` has one line per day on what the spec, hooks or PBT caught.
**[YOU]** Fill in the remaining days before submitting. This section quotes from it.

## What I'd tell another student
**[YOU]** One or two sentences in your own words.
