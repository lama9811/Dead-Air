import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { nowArb, spanMsArb, fixOffsetMsArb, staleOffsetMsArb, freshOffsetMsArb } from './arbitraries';
import {
  fixAgeS,
  formatFixAge,
  needsFreshFix,
  decideBroadcast,
  FIX_TIMEOUT_MS,
  FIX_STALE_S,
} from '../src/lib/geo';

const NOW = 1_700_000_000_000;
const agoS = (s: number) => NOW - s * 1000;

describe('constants', () => {
  it('has the agreed timeout and staleness limits', () => {
    expect(FIX_TIMEOUT_MS).toBe(10000);
    expect(FIX_STALE_S).toBe(120);
  });
});

describe('fixAgeS', () => {
  it('returns whole seconds, rounded down', () => {
    expect(fixAgeS(agoS(12), NOW)).toBe(12);
    expect(fixAgeS(NOW - 12_999, NOW)).toBe(12);
    expect(fixAgeS(NOW - 999, NOW)).toBe(0);
  });

  it('is never negative when the fix time is in the future', () => {
    expect(fixAgeS(NOW + 5000, NOW)).toBe(0);
  });

  it('is null when there is no fix', () => {
    expect(fixAgeS(null, NOW)).toBeNull();
  });
});

describe('formatFixAge', () => {
  it('formats the age of a fix', () => {
    expect(formatFixAge(agoS(12), NOW)).toBe('fix 12 s ago');
  });

  it('says manual when manual is true, even with a fix time', () => {
    expect(formatFixAge(agoS(12), NOW, true)).toBe('manual');
    expect(formatFixAge(null, NOW, true)).toBe('manual');
  });

  it('is empty when there is no fix', () => {
    expect(formatFixAge(null, NOW)).toBe('');
  });
});

describe('needsFreshFix', () => {
  it('treats exactly 120 s as fresh and 121 s as stale', () => {
    expect(needsFreshFix(agoS(120), NOW)).toBe(false);
    expect(needsFreshFix(agoS(121), NOW)).toBe(true);
  });

  it('needs a fresh fix when there is none', () => {
    expect(needsFreshFix(null, NOW)).toBe(true);
  });
});

describe('decideBroadcast', () => {
  it('sends with a fresh fix', () => {
    expect(decideBroadcast(true, agoS(5), NOW)).toBe('send');
  });

  it('refreshes when the fix is stale or missing', () => {
    expect(decideBroadcast(true, agoS(121), NOW)).toBe('refresh');
    expect(decideBroadcast(true, null, NOW)).toBe('refresh');
    expect(decideBroadcast(false, null, NOW)).toBe('refresh');
  });

  it('asks for confirmation when the fresh fix failed but coordinates exist', () => {
    expect(decideBroadcast(true, agoS(121), NOW, true)).toBe('confirm');
  });

  it('is disabled when the fresh fix failed and there are no coordinates', () => {
    expect(decideBroadcast(false, null, NOW, true)).toBe('disabled');
  });

  // R3.10: typed coordinates are never swapped for GPS at Transmit.
  it('asks for confirmation for typed coordinates instead of refreshing', () => {
    expect(decideBroadcast(true, null, NOW, false, true)).toBe('confirm');
    expect(decideBroadcast(true, null, NOW, true, true)).toBe('confirm');
  });

  it('still refreshes when typed coordinates were cleared', () => {
    expect(decideBroadcast(false, null, NOW, false, true)).toBe('refresh');
    expect(decideBroadcast(false, null, NOW, true, true)).toBe('disabled');
  });
});

// ---- Property-based tests: GPS fix freshness (task 12.3) ----

describe('fix freshness properties', () => {
  it('PBT fix age is never negative', () => {
    // **Validates: Requirements 3.5**
    fc.assert(
      fc.property(nowArb, fixOffsetMsArb, (now, offset) => {
        const age = fixAgeS(now - offset, now);
        expect(age).not.toBeNull();
        expect(age as number).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('PBT fix age never shrinks as time moves forward', () => {
    // **Validates: Requirements 3.5**
    fc.assert(
      fc.property(nowArb, fixOffsetMsArb, spanMsArb, (now, offset, later) => {
        const fixAt = now - offset;
        expect(fixAgeS(fixAt, now + later) as number).toBeGreaterThanOrEqual(fixAgeS(fixAt, now) as number);
      }),
    );
  });

  it('PBT draft-restored coordinates (no fix time) never have an age', () => {
    // **Validates: Requirements 3.6**
    fc.assert(
      fc.property(nowArb, (now) => {
        expect(fixAgeS(null, now)).toBeNull();
        expect(formatFixAge(null, now)).toBe('');
        expect(formatFixAge(null, now)).not.toMatch(/^fix .* ago$/);
      }),
    );
  });

  it('PBT no coordinates always disables broadcast once the fresh fix failed', () => {
    // **Validates: Requirements 3.9**
    fc.assert(
      fc.property(fc.option(nowArb, { nil: null }), nowArb, (fixAt, now) => {
        expect(decideBroadcast(false, fixAt, now, true)).toBe('disabled');
      }),
    );
  });

  it('PBT manual coordinates always need confirmation once the fresh fix failed', () => {
    // **Validates: Requirements 3.8**
    fc.assert(
      fc.property(nowArb, (now) => {
        expect(decideBroadcast(true, null, now, true)).toBe('confirm');
      }),
    );
  });

  it('PBT older coordinates always need confirmation once the fresh fix failed', () => {
    // **Validates: Requirements 3.8**
    fc.assert(
      fc.property(nowArb, staleOffsetMsArb, (now, offset) => {
        expect(decideBroadcast(true, now - offset, now, true)).toBe('confirm');
      }),
    );
  });

  it('PBT refresh is needed exactly when there is no fix or the age is over 120 s', () => {
    // **Validates: Requirements 3.4**
    fc.assert(
      fc.property(nowArb, fc.option(fixOffsetMsArb, { nil: null }), (now, offset) => {
        const fixAt = offset === null ? null : now - offset;
        // Age is floor(ms / 1000), so "over 120 s" means at least 121 000 ms old.
        const expected = fixAt === null || now - fixAt >= 121_000;
        expect(needsFreshFix(fixAt, now)).toBe(expected);
      }),
    );
  });

  it('PBT an age of 120 s or less never needs a refresh, and over 120 s always does', () => {
    // **Validates: Requirements 3.4**
    fc.assert(
      fc.property(nowArb, freshOffsetMsArb, staleOffsetMsArb, (now, fresh, stale) => {
        expect(needsFreshFix(now - fresh, now)).toBe(false);
        expect(needsFreshFix(now - stale, now)).toBe(true);
      }),
    );
    // The boundary itself, to the millisecond.
    fc.assert(fc.property(nowArb, (now) => {
      expect(needsFreshFix(now - 120_000, now)).toBe(false);
      expect(needsFreshFix(now - 120_999, now)).toBe(false);
      expect(needsFreshFix(now - 121_000, now)).toBe(true);
    }));
  });

  it('PBT the fresh-fix timeout is 10000 ms', () => {
    // **Validates: Requirements 3.2**
    expect(FIX_TIMEOUT_MS).toBe(10000);
  });
});
