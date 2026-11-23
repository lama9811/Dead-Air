import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { cardArb, idArb } from './arbitraries';
import { encodeCard, decodeCard, normalizeCard, type Card } from '../src/codec/card';
import { crc8 } from '../src/codec/checksum';
import { encodeMessage, parseFrame, rebuild, FRAME_LIMIT_BYTES, MAX_PARTS } from '../src/codec/frame';
import { newMessageId } from '../src/codec/id';

const bytes = (s: string) => new TextEncoder().encode(s).length;

describe('card', () => {
  it('encodes a medical card to compact JSON with short keys', () => {
    expect(encodeCard({ t: 'M', b: 'O+', a: 'penicillin' })).toBe('{"t":"M","b":"O+","a":"penicillin"}');
  });

  it('escapes non-ASCII so frames are pure ASCII', () => {
    const json = encodeCard({ t: 'N', x: 'café 🚑' });
    expect(/^[\x20-\x7e]*$/.test(json)).toBe(true);
    expect(decodeCard(json)).toEqual({ t: 'N', x: 'café 🚑' });
  });

  it('rejects malformed or out-of-range cards', () => {
    expect(decodeCard('not json')).toBeNull();
    expect(decodeCard('{"t":"X"}')).toBeNull();
    expect(decodeCard('{"t":"N","x":""}')).toBeNull();
    expect(decodeCard('{"t":"L","la":91,"lo":0}')).toBeNull();
    expect(decodeCard('{"t":"L","la":0,"lo":-181}')).toBeNull();
    expect(decodeCard('{"t":"M","b":"Q+"}')).toBeNull();
    expect(decodeCard('{"t":"N","x":"hi","zz":1}')).toBeNull();
  });

  it('normalizes location coordinates to 5 decimals', () => {
    expect(normalizeCard({ t: 'L', la: 39.3434567891, lo: -76.5832123 })).toEqual({ t: 'L', la: 39.34346, lo: -76.58321 });
  });

  it('round-trips any card through JSON', () => {
    fc.assert(fc.property(cardArb, (card) => { expect(decodeCard(encodeCard(card))).toEqual(card); }));
  });
});

describe('checksum', () => {
  it('is two uppercase hex chars', () => {
    expect(crc8('DA1|K7Q2|1/1|hello')).toMatch(/^[0-9A-F]{2}$/);
  });
});

describe('frame', () => {
  it('uses the DA1|id|n/N|payload|CS format', () => {
    const [f] = encodeMessage({ t: 'N', x: 'WATER AT 3PM' }, 'K7Q2');
    expect(f).toMatch(/^DA1\|K7Q2\|1\/1\|\{"t":"N","x":"WATER AT 3PM"\}\|[0-9A-F]{2}$/);
    expect(parseFrame(f)).toEqual({ id: 'K7Q2', part: 1, total: 1, payload: '{"t":"N","x":"WATER AT 3PM"}' });
  });

  it('ignores random noise and other apps', () => {
    expect(parseFrame('')).toBeNull();
    expect(parseFrame('hello')).toBeNull();
    expect(parseFrame('DA2|K7Q2|1/1|{}|00')).toBeNull();
    expect(parseFrame('DA1|K7Q2|3/2|x|00')).toBeNull();
  });

  it('message ids are 4 chars from the frame alphabet', () => {
    for (let i = 0; i < 50; i++) expect(newMessageId()).toMatch(/^[0-9A-Z]{4}$/);
  });

  // ---- Property-based tests from the PRD ----

  it('PBT round trip: encode → split → rebuild gives the identical card', () => {
    fc.assert(fc.property(cardArb, idArb, (card, id) => { expect(rebuild(encodeMessage(card, id))).toEqual(card); }));
  });

  it('PBT shuffled frames rebuild the same card', () => {
    fc.assert(
      fc.property(cardArb, idArb, fc.infiniteStream(fc.nat()), (card, id, seeds) => {
        const frames = encodeMessage(card, id);
        const shuffled = frames.map((f) => [seeds.next().value, f] as const).sort((a, b) => a[0] - b[0]).map((p) => p[1]);
        expect(rebuild(shuffled)).toEqual(card);
      }),
    );
  });

  it('PBT duplicates never change the result', () => {
    fc.assert(
      fc.property(cardArb, idArb, fc.array(fc.nat(), { maxLength: 20 }), (card, id, picks) => {
        const frames = encodeMessage(card, id);
        const extra = picks.map((p) => frames[p % frames.length]);
        expect(rebuild([...extra, ...frames, ...extra])).toEqual(card);
      }),
    );
  });

  it('PBT corruption: changing any one character makes the checksum reject the frame', () => {
    fc.assert(
      fc.property(cardArb, idArb, fc.nat(), fc.nat(), fc.integer({ min: 0x20, max: 0x7e }), (card, id, fi, ci, code) => {
        const frames = encodeMessage(card, id);
        const f = frames[fi % frames.length];
        const i = ci % f.length;
        const ch = String.fromCharCode(code);
        fc.pre(ch !== f[i]);
        expect(parseFrame(f.slice(0, i) + ch + f.slice(i + 1))).toBeNull();
      }),
      { numRuns: 2000 },
    );
  });

  it('PBT size: every frame is under the byte limit for any input length', () => {
    fc.assert(
      fc.property(cardArb, idArb, (card, id) => {
        const frames = encodeMessage(card, id);
        expect(frames.length).toBeLessThanOrEqual(MAX_PARTS);
        for (const f of frames) expect(bytes(f)).toBeLessThanOrEqual(FRAME_LIMIT_BYTES);
      }),
    );
  });

  it('rebuild returns null when parts are missing or ids mix', () => {
    const frames = encodeMessage({ t: 'N', x: 'x'.repeat(300) }, 'AAAA');
    expect(frames.length).toBeGreaterThan(1);
    expect(rebuild(frames.slice(1))).toBeNull();
    const other = encodeMessage({ t: 'N', x: 'y'.repeat(300) }, 'BBBB');
    expect(rebuild([frames[0], ...other.slice(1)])).toBeNull();
  });

  it('a max-size notice still fits in the part limit', () => {
    const card: Card = { t: 'N', x: '🚑'.repeat(250) };
    expect(encodeMessage(card, 'ZZZZ').length).toBeLessThanOrEqual(MAX_PARTS);
  });
});
