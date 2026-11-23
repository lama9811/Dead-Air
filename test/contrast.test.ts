// R5.2: text contrast is WCAG AA or better in the spooky theme. Reads the real CSS tokens.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const css = readFileSync(resolve(__dirname, '../src/ui/theme.css'), 'utf8');
const token = (name: string) => {
  const m = new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`).exec(css);
  if (!m) throw new Error(`token --${name} missing`);
  return m[1];
};

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('theme contrast (WCAG AA)', () => {
  // [foreground, background, minimum]: 4.5 for text, 3 for UI borders (WCAG 1.4.11)
  const pairs: [string, string, number][] = [
    ['fg', 'bg', 4.5],
    ['fg', 'panel', 4.5],
    ['dim', 'bg', 4.5],
    ['dim', 'panel', 4.5],
    ['red', 'bg', 4.5],
    ['red', 'panel', 4.5],
    ['ink', 'fg', 4.5],
    ['ink', 'red', 4.5],
    ['line', 'bg', 3],
  ];
  for (const [fg, bg, min] of pairs) {
    it(`--${fg} on --${bg} ≥ ${min}:1`, () => {
      expect(ratio(token(fg), token(bg))).toBeGreaterThanOrEqual(min);
    });
  }
});
