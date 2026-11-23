// Collects frames as they arrive from the air and turns them into cards.
// Pure: time is passed in, so tests control the clock.
import { parseFrame } from './frame';
import { decodeCard, type Card } from './card';

export type ReceiveEvent =
  | { kind: 'rejected' }
  | { kind: 'duplicate'; id: string }
  | { kind: 'progress'; id: string; total: number; received: number[] }
  | { kind: 'complete'; id: string; card: Card }
  | { kind: 'invalid-card'; id: string };

export interface StaleMessage {
  id: string;
  total: number;
  missing: number[];
}

interface Pending {
  total: number;
  parts: Map<number, string>;
  lastSeen: number;
}

export const MISSING_TIMEOUT_MS = 30_000;
const MAX_PENDING = 16;
const MAX_DONE = 256;

export class Reassembler {
  private pending = new Map<string, Pending>();
  private done = new Set<string>();

  constructor(private timeoutMs = MISSING_TIMEOUT_MS) {}

  push(text: string, now: number): ReceiveEvent {
    const f = parseFrame(text);
    if (!f) return { kind: 'rejected' };
    if (this.done.has(f.id)) return { kind: 'duplicate', id: f.id };

    let p = this.pending.get(f.id);
    if (p && p.total !== f.total) return { kind: 'rejected' };
    if (!p) {
      p = { total: f.total, parts: new Map(), lastSeen: now };
      this.pending.set(f.id, p);
      this.evictOldPending();
    }
    if (p.parts.has(f.part)) {
      p.lastSeen = now;
      return { kind: 'duplicate', id: f.id };
    }
    p.parts.set(f.part, f.payload);
    p.lastSeen = now;

    if (p.parts.size < p.total) {
      return { kind: 'progress', id: f.id, total: p.total, received: [...p.parts.keys()].sort((a, b) => a - b) };
    }

    this.pending.delete(f.id);
    let json = '';
    for (let i = 1; i <= p.total; i++) json += p.parts.get(i);
    const card = decodeCard(json);
    if (!card) return { kind: 'invalid-card', id: f.id };
    this.markDone(f.id);
    return { kind: 'complete', id: f.id, card };
  }

  /** Messages that have heard nothing for timeoutMs and still miss parts. */
  stale(now: number): StaleMessage[] {
    const out: StaleMessage[] = [];
    for (const [id, p] of this.pending) {
      if (now - p.lastSeen <= this.timeoutMs) continue;
      const missing: number[] = [];
      for (let i = 1; i <= p.total; i++) if (!p.parts.has(i)) missing.push(i);
      out.push({ id, total: p.total, missing });
    }
    return out;
  }

  /** Stop tracking a message (user dismissed it). */
  forget(id: string): void {
    this.pending.delete(id);
  }

  /** Mark an id as already handled, e.g. one this phone sent or already has in its inbox. */
  markDone(id: string): void {
    this.done.add(id);
    if (this.done.size > MAX_DONE) this.done.delete(this.done.values().next().value!);
  }

  /** Allow an id to be received again (e.g. the user deleted that card). */
  unmarkDone(id: string): void {
    this.done.delete(id);
  }

  private evictOldPending() {
    while (this.pending.size > MAX_PENDING) {
      let oldest: string | null = null;
      let t = Infinity;
      for (const [id, p] of this.pending) if (p.lastSeen < t) (t = p.lastSeen), (oldest = id);
      this.pending.delete(oldest!);
    }
  }
}
