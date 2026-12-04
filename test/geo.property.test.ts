// Property-based tests for GPS fix freshness (tasks 12.3, 12.8). R3.4, R3.6, R3.8, R3.9, R3.10.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { nowArb, spanMsArb, fixOffsetMsArb, staleOffsetMsArb, freshOffsetMsArb } from './arbitraries';
import {
  fixAgeS,
  formatFixAge,
  needsFreshFix,
  decideBroadcast,
  FIX_STALE_S,
  FIX_TIMEOUT_MS,
} from '../src/lib/geo';

/** A GPS fix time, or null when there is none (nothing yet, typed by hand, or restored from a draft). */
const fixAtOrNullArb = fc.option(
  fc.tuple(nowArb, fixOffsetMsArb).map(([now, off]) => now - off),
  { nil: null },
);

describe('fix age', () => {
  it('is never negative, even for a fix time in the future (clock skew)', () => {
    fc.assert(
      fc.property(nowArb, fixOffsetMsArb, (now, off) => {
        const age = fixAgeS(now - off, now);
        expect(age).not.toBeNull();
        expect(age!).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('never decreases as the clock moves forward', () => {
    fc.assert(
      fc.property(nowArb, fixOffsetMsArb, spanMsArb, (now, off, span) => {
        const fixAt = now - off;
        expect(fixAgeS(fixAt, now + span)!).toBeGreaterThanOrEqual(fixAgeS(fixAt, now)!);
      }),
    );
  });

  it('grows by the elapsed whole seconds once the fix is in the past', () => {
    fc.assert(
      fc.property(nowArb, spanMsArb, spanMsArb, (now, off, span) => {
        const fixAt = now - off;
        const before = fixAgeS(fixAt, now)!;
        const after = fixAgeS(fixAt, now + span)!;
        // Flooring can shift the difference by at most one second either way.
        expect(Math.abs(after - before - span / 1000)).toBeLessThan(1);
      }),
    );
  });
});

describe('draft-restored coordinates', () => {
  // Fix timestamps are never persisted, so coordinates from a draft arrive with fixAt = null.
  it('never yield a fix age', () => {
    fc.assert(
      fc.property(nowArb, (now) => {
        expect(fixAgeS(null, now)).toBeNull();
        expect(formatFixAge(null, now)).toBe('');
      }),
    );
  });

  it('show "manual" and never a fix age when typed by hand', () => {
    fc.assert(
      fc.property(nowArb, fixAtOrNullArb, (now, fixAt) => {
        expect(formatFixAge(fixAt, now, true)).toBe('manual');
      }),
    );
  });
});

// A fresh fix is always tried first (R3.4), so confirm/disabled only apply once it has failed.
describe('broadcast after the fresh fix failed', () => {
  it('no coordinates always disables broadcast', () => {
    fc.assert(
      fc.property(nowArb, fixAtOrNullArb, (now, fixAt) => {
        expect(decideBroadcast(false, fixAt, now, true)).toBe('disabled');
      }),
    );
  });

  it('manual coordinates (no fix time) always require confirmation', () => {
    fc.assert(
      fc.property(nowArb, (now) => {
        expect(decideBroadcast(true, null, now, true)).toBe('confirm');
      }),
    );
  });

  it('older coordinates (stale fix) always require confirmation', () => {
    fc.assert(
      fc.property(nowArb, staleOffsetMsArb, (now, off) => {
        expect(decideBroadcast(true, now - off, now, true)).toBe('confirm');
      }),
    );
  });
});

describe('refresh at Transmit', () => {
  it('is needed exactly when there is no fix or the age is over 120 s', () => {
    fc.assert(
      fc.property(nowArb, fc.option(fixOffsetMsArb, { nil: null }), (now, off) => {
        const fixAt = off === null ? null : now - off;
        // Oracle from the offset, independent of fixAgeS: stale means 121 s or more in the past.
        const expected = off === null || off >= (FIX_STALE_S + 1) * 1000;
        expect(needsFreshFix(fixAt, now)).toBe(expected);
        expect(decideBroadcast(true, fixAt, now)).toBe(expected ? 'refresh' : 'send');
      }),
    );
  });

  it('is always needed for a stale fix or no fix', () => {
    fc.assert(
      fc.property(nowArb, staleOffsetMsArb, (now, off) => {
        expect(needsFreshFix(now - off, now)).toBe(true);
        expect(needsFreshFix(null, now)).toBe(true);
      }),
    );
  });

  it('is never needed for a fix up to 120 s old', () => {
    fc.assert(
      fc.property(nowArb, freshOffsetMsArb, (now, off) => {
        expect(needsFreshFix(now - off, now)).toBe(false);
        expect(decideBroadcast(true, now - off, now)).toBe('send');
      }),
    );
  });

  it('is never needed at exactly 120 s', () => {
    fc.assert(
      fc.property(nowArb, fc.integer({ min: 0, max: 999 }), (now, ms) => {
        const fixAt = now - 120_000 - ms;
        expect(fixAgeS(fixAt, now)).toBe(120);
        expect(needsFreshFix(fixAt, now)).toBe(false);
      }),
    );
  });
});

describe('typed coordinates (R3.10)', () => {
  it('are never refreshed from GPS: with coordinates, manual always gives confirm', () => {
    fc.assert(
      fc.property(fixAtOrNullArb, nowArb, fc.boolean(), (fixAt, now, failed) => {
        expect(decideBroadcast(true, fixAt, now, failed, true)).toBe('confirm');
      }),
    );
  });

  it('never give refresh or send while coordinates are present', () => {
    fc.assert(
      fc.property(fixAtOrNullArb, nowArb, fc.boolean(), (fixAt, now, failed) => {
        expect(['refresh', 'send']).not.toContain(decideBroadcast(true, fixAt, now, failed, true));
      }),
    );
  });
});

describe('constants', () => {
  it('the fresh-fix timeout is 10000 ms and the stale threshold is 120 s', () => {
    expect(FIX_TIMEOUT_MS).toBe(10_000);
    expect(FIX_STALE_S).toBe(120);
  });
});
