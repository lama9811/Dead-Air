// The dial-up "handshake" screech, synthesized from scratch with Web Audio (no recordings).
// Pure decoration: it carries no data. ~2.6 s long.
//
//   0.00–0.55  dial tone (350 + 440 Hz)
//   0.60–1.05  four dialing beeps (two-tone pairs)
//   1.10–1.55  answer tone (2100 Hz) with phase-flip clicks
//   1.55–2.20  carrier "bongs" alternating 980/1180 Hz over rising hiss
//   2.20–2.60  the screech: FM-warbled squares + band-passed static, then cut

export const HANDSHAKE_SECONDS = 2.6;

export interface Playback {
  done: Promise<void>;
  stop(): void;
}

export function playHandshake(ac: AudioContext, output: AudioNode, level = 0.18): Playback {
  const t0 = ac.currentTime + 0.05;
  const master = ac.createGain();
  master.gain.value = level;
  master.connect(output);
  const nodes: AudioScheduledSourceNode[] = [];

  const tone = (freq: number, start: number, end: number, type: OscillatorType = 'sine', gain = 0.5) => {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.value = freq;
    g.gain.setValueAtTime(0, t0 + start);
    g.gain.linearRampToValueAtTime(gain, t0 + start + 0.01);
    g.gain.setValueAtTime(gain, t0 + end - 0.01);
    g.gain.linearRampToValueAtTime(0, t0 + end);
    o.connect(g).connect(master);
    o.start(t0 + start);
    o.stop(t0 + end + 0.02);
    nodes.push(o);
    return o;
  };

  // Dial tone
  tone(350, 0, 0.55, 'sine', 0.35);
  tone(440, 0, 0.55, 'sine', 0.35);

  // Dialing: made-up two-tone pairs, not a real number
  const pairs: [number, number][] = [[770, 1336], [852, 1209], [697, 1477], [941, 1336]];
  pairs.forEach(([a, b], i) => {
    const s = 0.6 + i * 0.115;
    tone(a, s, s + 0.075, 'sine', 0.3);
    tone(b, s, s + 0.075, 'sine', 0.3);
  });

  // Answer tone with phase-flip clicks (a quick dip every 0.15 s)
  const ans = tone(2100, 1.1, 1.55, 'sine', 0.25);
  for (let t = 1.2; t < 1.55; t += 0.15) {
    ans.detune.setValueAtTime(1200, t0 + t);
    ans.detune.setValueAtTime(0, t0 + t + 0.008);
  }

  // Carrier bongs
  for (let i = 0; i < 6; i++) {
    const s = 1.58 + i * 0.105;
    tone(i % 2 ? 1180 : 980, s, s + 0.09, 'triangle', 0.3);
  }

  // Screech: two square waves warbled by fast LFOs
  for (const [base, lfoHz, depth] of [[1650, 37, 600], [2400, 53, 900]] as const) {
    const o = tone(base, 2.15, 2.6, 'square', 0.12);
    const lfo = ac.createOscillator();
    const lg = ac.createGain();
    lfo.frequency.value = lfoHz;
    lg.gain.value = depth;
    lfo.connect(lg).connect(o.frequency);
    lfo.start(t0 + 2.15);
    lfo.stop(t0 + 2.62);
    nodes.push(lfo);
  }

  // Hiss: white noise through a band-pass, swelling under the bongs and screech
  const len = Math.ceil(ac.sampleRate * 1.1);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource();
  src.buffer = buf;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.setValueAtTime(1800, t0 + 1.5);
  bp.frequency.linearRampToValueAtTime(3200, t0 + 2.6);
  bp.Q.value = 0.8;
  const ng = ac.createGain();
  ng.gain.setValueAtTime(0, t0 + 1.5);
  ng.gain.linearRampToValueAtTime(0.25, t0 + 2.1);
  ng.gain.linearRampToValueAtTime(0.5, t0 + 2.55);
  ng.gain.linearRampToValueAtTime(0, t0 + 2.6);
  src.connect(bp).connect(ng).connect(master);
  src.start(t0 + 1.5);
  src.stop(t0 + 2.62);
  nodes.push(src);

  const done = new Promise<void>((resolve) => {
    src.onended = () => {
      master.disconnect();
      resolve();
    };
  });
  return {
    done,
    stop() {
      for (const n of nodes) {
        try {
          n.stop();
        } catch {
          // not started yet
        }
      }
    },
  };
}
