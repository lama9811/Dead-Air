// Cards and their compact JSON form. Pure logic: no audio, no DOM.

export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
export type BloodType = (typeof BLOOD_TYPES)[number];

/** Max length (UTF-16 units) of each text field. */
export const LIMITS = { field: 60, notice: 280 } as const;

export interface MedicalCard {
  t: 'M';
  /** name */ n?: string;
  /** blood type */ b?: BloodType;
  /** allergies */ a?: string;
  /** medications */ m?: string;
  /** emergency contact */ c?: string;
}

export interface LocationCard {
  t: 'L';
  /** latitude, 5 decimals (~1 m) */ la: number;
  /** longitude, 5 decimals */ lo: number;
  /** label */ l?: string;
}

export interface NoticeCard {
  t: 'N';
  /** free text */ x: string;
}

export type Card = MedicalCard | LocationCard | NoticeCard;
export type CardType = Card['t'];

// Canonical key order per type, so encoding is deterministic.
const KEYS: Record<CardType, readonly string[]> = {
  M: ['t', 'n', 'b', 'a', 'm', 'c'],
  L: ['t', 'la', 'lo', 'l'],
  N: ['t', 'x'],
};

const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

/** Trim text, drop empty optional fields, round coordinates. Use on form input before sending. */
export function normalizeCard(card: Card): Card {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(card)) {
    if (typeof v === 'string') {
      const s = v.trim();
      if (s !== '' || k === 'x') out[k] = s;
    } else if (typeof v === 'number') {
      out[k] = round5(v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out as unknown as Card;
}

/** Card → compact JSON, pure printable ASCII (non-ASCII is \u-escaped). */
export function encodeCard(card: Card): string {
  const ordered: Record<string, unknown> = {};
  for (const k of KEYS[card.t]) {
    const v = (card as unknown as Record<string, unknown>)[k];
    if (v !== undefined) ordered[k] = v;
  }
  return JSON.stringify(ordered).replace(/[^\x20-\x7e]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
}

const isText = (v: unknown, max: number) => typeof v === 'string' && v.length > 0 && v.length <= max;
const optText = (v: unknown) => v === undefined || isText(v, LIMITS.field);
const isCoord = (v: unknown, max: number) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max && round5(v) === v;

/** Strict validation: returns the card if every field is well-formed, else null. */
export function validateCard(v: unknown): Card | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const t = o.t;
  if (t !== 'M' && t !== 'L' && t !== 'N') return null;
  if (Object.keys(o).some((k) => !KEYS[t].includes(k))) return null;
  switch (t) {
    case 'M':
      if (o.b !== undefined && !(BLOOD_TYPES as readonly unknown[]).includes(o.b)) return null;
      if (![o.n, o.a, o.m, o.c].every(optText)) return null;
      break;
    case 'L':
      if (!isCoord(o.la, 90) || !isCoord(o.lo, 180) || !optText(o.l)) return null;
      break;
    case 'N':
      if (!isText(o.x, LIMITS.notice)) return null;
      break;
  }
  return o as unknown as Card;
}

/** Compact JSON → card, or null if it is not a valid card. */
export function decodeCard(json: string): Card | null {
  try {
    return validateCard(JSON.parse(json));
  } catch {
    return null;
  }
}
