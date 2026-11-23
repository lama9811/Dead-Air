// Frames: one ggwave transmission each.
//   DA1|K7Q2|2/3|<payload slice>|9F
// marker+version | message id | part/total | slice of the card's compact JSON | CRC-8 of everything before "|9F"
import { crc8 } from './checksum';
import { encodeCard, decodeCard, type Card } from './card';

/** ggwave's measured per-transmission limit (day 1: 140 decodes, 141 fails). */
export const FRAME_LIMIT_BYTES = 140;
/**
 * Payload chars per frame (the PRD's "~110"). A full frame is then ≤ 128 bytes, under the
 * 140 limit, and a typical medical card still fits in one transmission.
 */
export const PAYLOAD_CHARS = 110;
export const MAX_PARTS = 99;

const MARKER = 'DA1';
const FRAME_RE = /^DA1\|([0-9A-Z]{4})\|([1-9]\d?)\/([1-9]\d?)\|([\x20-\x7e]*)\|([0-9A-F]{2})$/;

export interface Frame {
  id: string;
  part: number;
  total: number;
  payload: string;
}

export function formatFrame(f: Frame): string {
  const body = `${MARKER}|${f.id}|${f.part}/${f.total}|${f.payload}`;
  return `${body}|${crc8(body)}`;
}

/** Parse one received transmission. Null for noise, other apps, or a failed checksum. */
export function parseFrame(text: string): Frame | null {
  const m = FRAME_RE.exec(text);
  if (!m) return null;
  const body = text.slice(0, -3);
  if (crc8(body) !== m[5]) return null;
  const part = Number(m[2]);
  const total = Number(m[3]);
  if (part > total) return null;
  return { id: m[1], part, total, payload: m[4] };
}

/** Card → ordered list of frame strings. */
export function encodeMessage(card: Card, id: string): string[] {
  const json = encodeCard(card);
  const total = Math.max(1, Math.ceil(json.length / PAYLOAD_CHARS));
  if (total > MAX_PARTS) throw new Error(`Card needs ${total} parts; max is ${MAX_PARTS}`);
  return Array.from({ length: total }, (_, i) =>
    formatFrame({ id, part: i + 1, total, payload: json.slice(i * PAYLOAD_CHARS, (i + 1) * PAYLOAD_CHARS) }),
  );
}

/**
 * Rebuild a card from frames in any order, with duplicates. All frames must share one id
 * and every part must be present; otherwise null.
 */
export function rebuild(frames: string[]): Card | null {
  const parsed = frames.map(parseFrame);
  if (parsed.length === 0 || parsed.some((f) => !f)) return null;
  const { id, total } = parsed[0]!;
  const parts = new Map<number, string>();
  for (const f of parsed as Frame[]) {
    if (f.id !== id || f.total !== total) return null;
    parts.set(f.part, f.payload);
  }
  if (parts.size !== total) return null;
  let json = '';
  for (let p = 1; p <= total; p++) json += parts.get(p);
  return decodeCard(json);
}
