---
inclusion: fileMatch
fileMatchPattern: "src/ui/**"
---
# Accessibility

- Every button and input is at least **56 px tall** (`--tap` in `theme.css`). Primary actions use `button.big` (96 px).
- Text contrast is **WCAG AA or better** in the spooky theme. `test/contrast.test.ts` checks the real CSS tokens; add any new colour pair there.
- One accent colour (phosphor green `--fg`) plus warning red (`--red`) **only for Medical**. Nothing else.
- Body text at least 18 px.
- `prefers-reduced-motion: reduce` turns off scan-line flicker, shake, blink, pulse, the radar sweep and the type-out effect.
- Status changes go in `role="status"` / `aria-live` regions; typed-out text sets `aria-label` with the full text immediately.
- Keyboard: every control is a real `<button>`/`<input>`; visible focus outline.
