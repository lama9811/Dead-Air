import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { cardArb, idArb } from './arbitraries';
import { encodeMessage } from '../src/codec/frame';
import { Reassembler } from '../src/codec/reassembler';

const long = { t: 'N' as const, x: 'ROLL CALL AT THE GYM. '.repeat(12).trim() };

describe('Reassembler', () => {
  it('reports progress then completes a multi-part message', () => {
    const r = new Reassembler();
    const frames = encodeMessage(long, 'K7Q2');
    expect(frames.length).toBeGreaterThanOrEqual(3);
    const events = frames.map((f, i) => r.push(f, i * 1000));
    expect(events[0]).toEqual({ kind: 'progress', id: 'K7Q2', total: frames.length, received: [1] });
    expect(events.at(-1)).toEqual({ kind: 'complete', id: 'K7Q2', card: long });
  });

  it('rejects noise and bad checksums', () => {
    const r = new Reassembler();
    expect(r.push('garbage', 0)).toEqual({ kind: 'rejected' });
    const [f] = encodeMessage({ t: 'N', x: 'hi' }, 'AAAA');
    expect(r.push(f.replace('hi', 'ho'), 0)).toEqual({ kind: 'rejected' });
  });

  it('keeps only one copy of a repeated frame', () => {
    const r = new Reassembler();
    const frames = encodeMessage(long, 'K7Q2');
    r.push(frames[0], 0);
    expect(r.push(frames[0], 1)).toEqual({ kind: 'duplicate', id: 'K7Q2' });
  });

  it('treats a whole repeated or relayed message as a duplicate once complete', () => {
    const r = new Reassembler();
    const [f] = encodeMessage({ t: 'N', x: 'hi' }, 'AAAA');
    expect(r.push(f, 0).kind).toBe('complete');
    expect(r.push(f, 5000)).toEqual({ kind: 'duplicate', id: 'AAAA' });
  });

  it('a message can be received again after unmarkDone (card deleted)', () => {
    const r = new Reassembler();
    const [f] = encodeMessage({ t: 'N', x: 'hi' }, 'AAAA');
    expect(r.push(f, 0).kind).toBe('complete');
    r.unmarkDone('AAAA');
    expect(r.push(f, 1).kind).toBe('complete');
  });

  it('after 30 s of silence lists the missing parts', () => {
    const r = new Reassembler();
    const frames = encodeMessage(long, 'K7Q2');
    r.push(frames[0], 0);
    r.push(frames[2], 1000);
    expect(r.stale(30_000)).toEqual([]);
    const missing = Array.from({ length: frames.length }, (_, i) => i + 1).filter((n) => n !== 1 && n !== 3);
    expect(r.stale(31_001)).toEqual([{ id: 'K7Q2', total: frames.length, missing }]);
  });

  it('a repeated part after a stale report completes the message', () => {
    const r = new Reassembler();
    const frames = encodeMessage(long, 'K7Q2');
    frames.slice(1).forEach((f) => r.push(f, 0));
    expect(r.stale(40_000)[0].missing).toEqual([1]);
    expect(r.push(frames[0], 41_000).kind).toBe('complete');
    expect(r.stale(100_000)).toEqual([]);
  });

  it('never mixes two senders', () => {
    fc.assert(
      fc.property(cardArb, cardArb, idArb, idArb, (a, b, ia, ib) => {
        fc.pre(ia !== ib);
        const r = new Reassembler();
        const fa = encodeMessage(a, ia);
        const fb = encodeMessage(b, ib);
        const out: Record<string, unknown> = {};
        const len = Math.max(fa.length, fb.length);
        for (let i = 0; i < len; i++) {
          for (const f of [fa[i], fb[i]]) {
            if (!f) continue;
            const e = r.push(f, i);
            if (e.kind === 'complete') out[e.id] = e.card;
          }
        }
        expect(out).toEqual({ [ia]: a, [ib]: b });
      }),
    );
  });
});
