# Social post (Social Blitz)

It must start with the hashtag. Attach a 10–15 s clip of the screech plus the card appearing.

> #KiroweenHackathon26 I brought the dial-up modem back from the dead 📞👻
>
> Dead Air lets phones pass emergency cards (medical info, GPS location, shelter notices) by *sound* when the cell towers are down. One phone screeches like 1998, and every phone in the room gets the message. No internet, no pairing.
>
> What I liked about @kirodotdev: specs first, so the hard edge cases were decided before any code, and property-based tests that found a checksum gap in under a second.
>
> 🔗 [live app] · [repo]

(Check Kiro's handle on the platform you post to.)

---

# Blog post draft (Dev.to / Medium / Hashnode)

**Title:** I resurrected the dial-up modem to send emergency messages without the internet
**Tags:** kiro, webaudio, typescript, hackathon

*This post was written for the Kiroween 2026 hackathon.*

When a hurricane takes out the cell towers, your phone becomes a very expensive flashlight. But it still has a speaker and a microphone, and in 1998 that was all a computer needed to get online.

**Dead Air** is a web app that sends emergency cards between phones as sound. One phone screeches like a dial-up modem, and every phone in earshot receives a medical card, a GPS location or a shelter notice. No internet, no pairing, no app store. [video]

## How the sound works
I didn't write a modem. [ggwave](https://github.com/ggerganov/ggwave) (MIT) turns short text into tones with error correction and back again, in WebAssembly. On day 1 I built a proof page and measured its limit: **140 bytes decodes and 141 fails.**

The famous screech is decoration. I synthesized it from scratch with the Web Audio API (no recordings): a 350+440 Hz dial tone, made-up dialing beeps, a 2100 Hz answer tone with phase-flip clicks, carrier "bongs" over band-passed hiss, then an FM-warbled square wave.

## Fitting a card in 140 bytes
Each transmission is one frame:

```
DA1|K7Q2|2/3|{"t":"M","b":"O+","a":"penicillin"}|9F
```

`DA1` filters out noise and other apps, `K7Q2` is a message id so two senders never mix, `2/3` is part 2 of 3, then a slice of compact JSON, then a CRC-8 over everything before it. The largest frame is 128 bytes. The receiver groups frames by id, drops duplicates, rebuilds the card in any order, and after 30 seconds of silence lists the missing parts. The sender broadcasts again with the *same* id, so the gaps fill in instead of starting over.

## Building it with Kiro
[Summarize HOW_I_USED_KIRO.md in your own words: the spec, the steering rule that kept the codec pure, the hooks, and a screenshot of each.]

## Property-based tests caught what I wouldn't have
[The fast-check story: show the failing output and the shrunk counterexample.]

## What surprised me on real phones
[From your device-test notes: distance, noise, iOS quirks.]

## Try it
Open [live app] on two phones, turn on airplane mode, press LISTEN on one and BROADCAST on the other. Code: [repo] (MIT).

*Dial-up died. It came back to save lives.*
