import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { describeOffset, distanceM, bearingDeg, compass } from '../src/lib/geo';
import { cardLines, cardSpeech, cardSummary } from '../src/codec/describe';
import { Inbox, STORAGE_KEY } from '../src/store/inbox';
import { cardArb } from './arbitraries';

class MemStorage {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
}

describe('geo', () => {
  it('describes distance and direction', () => {
    const here = { la: 39.3434, lo: -76.5832 };
    // ~0.002° lat north and east ≈ 222 m N, 172 m E → ~280 m north-east
    expect(describeOffset(here, { la: 39.3454, lo: -76.5812 })).toMatch(/^2\d\d m north-east$/);
    expect(describeOffset(here, here)).toBe('right here');
    expect(describeOffset(here, { la: 39.3434, lo: -76.4832 })).toMatch(/km east$/);
  });

  it('compass points', () => {
    expect([0, 44, 46, 90, 180, 270, 359].map(compass)).toEqual(['north', 'north-east', 'north-east', 'east', 'south', 'west', 'north']);
  });

  it('distance is symmetric and non-negative; bearing is in [0, 360)', () => {
    const pt = fc.record({ la: fc.double({ min: -89, max: 89, noNaN: true }), lo: fc.double({ min: -179, max: 179, noNaN: true }) });
    fc.assert(
      fc.property(pt, pt, (a, b) => {
        const d = distanceM(a, b);
        expect(d).toBeGreaterThanOrEqual(0);
        expect(Math.abs(d - distanceM(b, a))).toBeLessThan(1e-6 * Math.max(1, d));
        const br = bearingDeg(a, b);
        expect(br >= 0 && br < 360).toBe(true);
      }),
    );
  });
});

describe('describe', () => {
  it('summaries and lines are never empty for any card', () => {
    fc.assert(
      fc.property(cardArb, (card) => {
        expect(cardSummary(card).length).toBeGreaterThan(0);
        expect(cardSpeech(card).length).toBeGreaterThan(0);
        if (card.t !== 'M') expect(cardLines(card).length).toBeGreaterThan(0);
      }),
    );
  });

  it('reads a medical card aloud', () => {
    expect(cardSpeech({ t: 'M', b: 'O+', a: 'penicillin' })).toBe('medical card. blood: O+. allergies: penicillin.');
  });
});

describe('inbox', () => {
  it('saves cards so they survive a reload, newest first', () => {
    const s = new MemStorage();
    const a = new Inbox(s);
    expect(a.add('AAAA', { t: 'N', x: 'one' }, 1)).toBe(true);
    a.add('BBBB', { t: 'M', b: 'O+' }, 2);
    const b = new Inbox(s);
    expect(b.all().map((e) => e.id)).toEqual(['BBBB', 'AAAA']);
  });

  it('drops a second copy of the same message (relays)', () => {
    const inbox = new Inbox(new MemStorage());
    inbox.add('AAAA', { t: 'N', x: 'one' });
    expect(inbox.add('AAAA', { t: 'N', x: 'one' })).toBe(false);
    expect(inbox.all()).toHaveLength(1);
  });

  it('removes cards and notifies listeners', () => {
    const inbox = new Inbox(new MemStorage());
    let n = 0;
    inbox.onChange(() => n++);
    inbox.add('AAAA', { t: 'N', x: 'one' });
    inbox.remove('AAAA');
    expect(inbox.all()).toHaveLength(0);
    expect(n).toBe(2);
  });

  it('ignores corrupt storage and invalid entries', () => {
    const s = new MemStorage();
    s.setItem(STORAGE_KEY, '{oops');
    expect(new Inbox(s).all()).toEqual([]);
    s.setItem(STORAGE_KEY, JSON.stringify([{ id: 'A', card: { t: 'X' }, receivedAt: 1 }, { id: 'B', card: { t: 'N', x: 'ok' }, receivedAt: 2 }]));
    expect(new Inbox(s).all().map((e) => e.id)).toEqual(['B']);
  });

  it('works with no storage at all', () => {
    const inbox = new Inbox(null);
    inbox.add('AAAA', { t: 'N', x: 'one' });
    expect(inbox.all()).toHaveLength(1);
  });
});
