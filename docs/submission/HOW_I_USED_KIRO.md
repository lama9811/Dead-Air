# How I used Kiro

> Lines marked **[YOU]** need your own experience: something only you saw while building. Judges can tell the difference between a real story and a made-up one, so replace them or delete them. Everything else here comes from what is in the repo.

Dead Air was built task by task from a Kiro spec, never with "build me the whole app". Everything Kiro used is committed in `.kiro/`.

## 1. Spec-driven development: `.kiro/specs/dead-air/`

- **requirements.md:** five requirements in EARS form (R1 Transmit, R2 Receive, R3 Card types, R4 Offline, R5 Accessibility), written from the PRD.
- **design.md:** Kiro turned the requirements into an architecture with three layers (`codec` → `audio` → `ui`), a data model with short keys so frames stay small, and the exact frame format `DA1|K7Q2|2/3|<payload>|9F`. It also did the byte math (the largest frame is 128 bytes, under the 140-byte limit I measured on day 1) and listed seven correctness properties before any code was written.
- **tasks.md:** 13 tasks, each tagged with the requirement it satisfies (for example `_R2.2–R2.4_` on the reassembler). I built them one at a time and checked each one off. Tasks 12 and 13 are split into subtasks and have a dependency graph, so independent subtasks could run in parallel Kiro sessions.

What it did for me: the design decided the hard parts early, like what happens when a frame arrives twice, when two phones send at once, or when a part never arrives. Building after that was mostly filling in boxes.
**[YOU]** One moment where the spec changed your plan or caught a gap.

### Changing the spec mid-project

The first build left two gaps. Location cards could send a GPS position that was hours old, and every microphone failure said "permission denied", even when the mic was missing or busy. I didn't patch the code directly. I rewrote the requirements first (R3.2, R3.4–R3.9 for fresh GPS, R2.5–R2.10 for microphone errors), and Kiro turned them into tasks 12 and 13:

- **Pure logic first, then tests, then UI.** 12.1 put the freshness rules in `src/lib/geo.ts` as pure functions (`decideBroadcast` returns send, refresh, confirm or disabled), 12.2 and 12.3 tested them, and only then did 12.4–12.7 wire them into the Transmit screen. 13.1 did the same for microphone errors: a pure `micErrorKind(name, environment)` mapping, tested in 13.2 before any UI changed.
- **The spec caught a privacy bug.** An automated security review of the finished task 12 found that a location the user *typed* (say, a triage tent across the street) was silently replaced by the phone's own GPS position at BROADCAST, and that position went out over the air to everyone nearby. The code was doing exactly what R3.4 said, so the fix started in the spec: a new **R3.10** says typed coordinates are never replaced by GPS, and task **12.8** implemented it, with a property test that typed coordinates never lead to a refresh.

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

**A real catch:** while Kiro was writing the GPS property tests (task 12.3), it added new generators to `test/arbitraries.ts`. That file is in the codec hook's patterns, so the hook fired and asked for the codec, reassembler and over-the-air tests to be run. They passed, which confirmed the new generators hadn't changed anything the codec tests depend on.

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
8. **GPS freshness:** a fix's age is never negative and never goes down; a refresh is needed exactly when there is no fix or it is over 120 s old (exactly 120 s is still fresh); with no coordinates, broadcasting is always disabled.
9. **Typed coordinates:** whatever the fix time, typed coordinates always go to the confirm step and never to a GPS refresh (R3.10).

Unit tests also check that every microphone error maps to the right kind, and that only `NotAllowedError` is ever reported as "denied".

On top of these, an **end-to-end test** runs real frames through ggwave's encoder, adds room noise, decodes them and reassembles the card, all in Node with no speakers. 91 tests in 8 files; `npm test` runs them in about a second.

**Example catch:** if the checksum covers only the payload instead of the whole frame, which is an easy mistake, property 4 fails after 9 random cases. fast-check shrinks it to a Location card where one changed character *in the message id* gets through, which would have sent a part to the wrong message.
**[YOU]** If PBT caught a real bug while you were building, tell that story here instead, or as well.

## 5. MCP

- **Playwright MCP** (`.kiro/settings/mcp.json`): the agent opened the app in a real browser, clicked through Transmit, Listen and Inbox, and took screenshots to check the screens, including the app with the network turned off.
  **[YOU]** Confirm this was done from Kiro and add one thing it found.

## 6. Build diary

`KIRO_NOTES.md` has one line per day on what the spec, hooks or PBT caught.
**[YOU]** Fill in the remaining days before submitting. This section quotes from it.

## What Kiro didn't do

To be straight with the judges: while tasks 12 and 13 were being built, Kiro's built-in terminal stopped working, so Kiro wrote the code and tests but couldn't run them. I ran `npm test` and `npx tsc --noEmit` in a separate terminal and pasted the results back. Task 12.8 (the privacy fix) was written with Claude Code, following the R3.10 requirement added to the Kiro spec. **[YOU]** Edit this to match what you want to say.

## What I'd tell another student
**[YOU]** One or two sentences in your own words.
