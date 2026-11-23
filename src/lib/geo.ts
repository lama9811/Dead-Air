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
