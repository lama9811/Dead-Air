// Distance and compass direction between two points. No map tiles offline, so we say
// "312 m north-east" instead.

export interface LatLon {
  la: number;
  lo: number;
}

const R = 6_371_000; // Earth radius, m
const rad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in metres (haversine). */
export function distanceM(a: LatLon, b: LatLon): number {
  const dLa = rad(b.la - a.la);
  const dLo = rad(b.lo - a.lo);
  const h = Math.sin(dLa / 2) ** 2 + Math.cos(rad(a.la)) * Math.cos(rad(b.la)) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Initial bearing from a to b in degrees, 0 = north, clockwise. */
export function bearingDeg(a: LatLon, b: LatLon): number {
  const y = Math.sin(rad(b.lo - a.lo)) * Math.cos(rad(b.la));
  const x = Math.cos(rad(a.la)) * Math.sin(rad(b.la)) - Math.sin(rad(a.la)) * Math.cos(rad(b.la)) * Math.cos(rad(b.lo - a.lo));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];

export function compass(deg: number): string {
  return POINTS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  if (m < 10_000) return `${(m / 1000).toFixed(1)} km`;
  return `${Math.round(m / 1000)} km`;
}

/** "312 m north-east", or "right here" within 10 m. */
export function describeOffset(from: LatLon, to: LatLon): string {
  const d = distanceM(from, to);
  if (d < 10) return 'right here';
  return `${formatDistance(d)} ${compass(bearingDeg(from, to))}`;
}

// --- GPS fix freshness (Location cards). All pure: the caller passes `now` in. ---

/** A fix older than this (seconds) is stale and is refreshed at Transmit. */
export const FIX_STALE_S = 120;

/** Longest we wait for a fresh GPS fix before falling back, in ms. */
export const FIX_TIMEOUT_MS = 10_000;

/**
 * Whole seconds since the fix, never negative. `fixAt` is the fix time in ms, or null when
 * there is no GPS fix (nothing yet, typed by hand, or restored from a draft), which has no age.
 */
export function fixAgeS(fixAt: number | null, now: number): number | null {
  if (fixAt === null) return null;
  return Math.max(0, Math.floor((now - fixAt) / 1000));
}

/** "fix 12 s ago", "manual" for typed coordinates, or "" when there is no age to show. */
export function formatFixAge(fixAt: number | null, now: number, manual = false): string {
  if (manual) return 'manual';
  const age = fixAgeS(fixAt, now);
  return age === null ? '' : `fix ${age} s ago`;
}

/** True at Transmit when there is no fix or it is older than 120 s. Exactly 120 s is fresh enough. */
export function needsFreshFix(fixAt: number | null, now: number): boolean {
  const age = fixAgeS(fixAt, now);
  return age === null || age > FIX_STALE_S;
}

/**
 * What Transmit does for a Location card:
 * - `send`: current fix, broadcast as is.
 * - `refresh`: request a fresh fix (10 s timeout).
 * - `confirm`: the fresh fix failed and coordinates exist (manual or older), so ask the user.
 * - `disabled`: the fresh fix failed and there are no coordinates.
 *
 * Coordinates the user typed (`manual`) are never swapped for GPS at Transmit (R3.10): the
 * user may be pointing at another place, and sending their own position instead would both
 * leak where they are and lose the place they meant. They go straight to `confirm`.
 */
export type BroadcastDecision = 'send' | 'refresh' | 'confirm' | 'disabled';

export function decideBroadcast(
  hasCoords: boolean,
  fixAt: number | null,
  now: number,
  freshFixFailed = false,
  manual = false,
): BroadcastDecision {
  if (manual && hasCoords) return 'confirm';
  if (!freshFixFailed) return needsFreshFix(fixAt, now) ? 'refresh' : 'send';
  return hasCoords ? 'confirm' : 'disabled';
}
