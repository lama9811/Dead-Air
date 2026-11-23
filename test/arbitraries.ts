// fast-check generators for every card type, shared by the property tests.
import fc from 'fast-check';
import { BLOOD_TYPES, LIMITS, type Card } from '../src/codec/card';

// Full Unicode (emoji, accents, CJK) so the ASCII-escaping path is exercised.
const text = (max: number) => fc.string({ unit: 'grapheme', minLength: 1, maxLength: max }).filter((s) => s.length <= max && s.trim() === s && s.length > 0);
const opt = <T>(arb: fc.Arbitrary<T>) => fc.option(arb, { nil: undefined });
const coord = (max: number) =>
  fc.integer({ min: -max * 1e5, max: max * 1e5 }).map((n) => n / 1e5);

function strip<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}

export const medicalArb = fc
  .record({
    t: fc.constant('M' as const),
    n: opt(text(LIMITS.field)),
    b: opt(fc.constantFrom(...BLOOD_TYPES)),
    a: opt(text(LIMITS.field)),
    m: opt(text(LIMITS.field)),
    c: opt(text(LIMITS.field)),
  })
  .map(strip);

export const locationArb = fc
  .record({ t: fc.constant('L' as const), la: coord(90), lo: coord(180), l: opt(text(LIMITS.field)) })
  .map(strip);

export const noticeArb = fc.record({ t: fc.constant('N' as const), x: text(LIMITS.notice) });

export const cardArb: fc.Arbitrary<Card> = fc.oneof(medicalArb, locationArb, noticeArb);

export const idArb = fc.stringMatching(/^[0-9A-Z]{4}$/);
