// End to end through the real ggwave WebAssembly, without speakers: card → frames → tones
// (+ noise) → decoder → reassembled card. Proves the codec and ggwave agree.
import { describe, it, expect, beforeAll } from 'vitest';
import ggwaveFactory from 'ggwave';
import { encodeMessage } from '../src/codec/frame';
import { Reassembler } from '../src/codec/reassembler';
import type { Card } from '../src/codec/card';

/* eslint-disable @typescript-eslint/no-explicit-any */
let gg: any;
let tx: any;

beforeAll(async () => {
  gg = await (ggwaveFactory as unknown as () => Promise<any>)();
  gg.disableLog();
  const p = gg.getDefaultParameters();
  p.sampleRateInp = 48000;
  p.sampleRateOut = 48000;
  tx = gg.init(p);
});

function toTones(frame: string): Float32Array {
  const v = gg.encode(tx, frame, gg.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_NORMAL, 25);
  return new Float32Array(new Int8Array(v).buffer);
}

/** Deterministic pseudo-random noise so the test is repeatable. */
function noise(seed: number) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
}

function receive(signal: Float32Array, noiseLevel: number): string[] {
  const p = gg.getDefaultParameters();
  p.sampleRateInp = 48000;
  p.sampleRateOut = 48000;
  const rx = gg.init(p);
  const rnd = noise(42);
  const out: string[] = [];
  for (let i = 0; i < signal.length; i += 1024) {
    const chunk = new Float32Array(1024);
    for (let j = 0; j < 1024; j++) chunk[j] = (signal[i + j] ?? 0) * 0.5 + rnd() * noiseLevel;
    const r = gg.decode(rx, new Int8Array(chunk.buffer));
    if (r && r.length) out.push(new TextDecoder().decode(new Uint8Array(r)));
  }
  gg.free(rx);
  return out;
}

function concat(parts: Float32Array[], gapSamples: number): Float32Array {
  const len = parts.reduce((n, p) => n + p.length + gapSamples, 0);
  const out = new Float32Array(len);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length + gapSamples;
  }
  return out;
}

describe('over the air (simulated)', () => {
  const card: Card = { t: 'N', x: 'SHELTER UPDATE: water at 3pm in the gym. Roll call at 5pm. Medics in room 4. Bring your own cups, please.' + ' Generator fuel low, lights out at 10pm.' };

  it('a multi-part message survives the round trip through ggwave with room noise', () => {
    const frames = encodeMessage(card, 'K7Q2');
    expect(frames.length).toBeGreaterThanOrEqual(2);
    const signal = concat(frames.map(toTones), 48000 * 0.4);
    const heard = receive(signal, 0.05);
    const r = new Reassembler();
    const events = heard.map((h, i) => r.push(h, i));
    expect(events.at(-1)).toEqual({ kind: 'complete', id: 'K7Q2', card });
  }, 60_000);
});
