// Broadcast a list of frames: handshake screech, then each frame's data tones in order.
import { init, encode, play, type Mode } from './ggwave';
import { playHandshake, type Playback } from './handshake';

/** Silence between frames so the receiver's decoder resets cleanly. */
const GAP_MS = 400;

export type TxPhase = 'handshake' | 'data' | 'done' | 'stopped';

export interface TxProgress {
  phase: TxPhase;
  /** 1-based part currently playing (0 during handshake) */
  part: number;
  total: number;
}

export interface Transmission {
  done: Promise<TxPhase>;
  stop(): void;
  /** Analyser on the output, for the waveform. */
  analyser: AnalyserNode;
}

export async function transmit(frames: string[], mode: Mode, onProgress: (p: TxProgress) => void): Promise<Transmission> {
  const ac = await init();
  const analyser = ac.createAnalyser();
  analyser.fftSize = 2048;
  analyser.connect(ac.destination);

  // Encode everything up front so a bad frame fails before any sound plays.
  const buffers: AudioBuffer[] = [];
  for (const f of frames) buffers.push(await encode(f, mode));

  let current: Playback | null = null;
  let stopped = false;
  let wake: (() => void) | null = null;
  const total = frames.length;

  const run = async (): Promise<TxPhase> => {
    try {
      // The screech is the show in audible mode; ultrasound mode stays near-silent.
      if (mode === 'audible') {
        onProgress({ phase: 'handshake', part: 0, total });
        current = playHandshake(ac, analyser);
        await current.done;
      }
      for (let i = 0; i < total; i++) {
        if (stopped) return 'stopped';
        await new Promise<void>((r) => {
          wake = r;
          setTimeout(r, GAP_MS);
        });
        if (stopped) return 'stopped';
        onProgress({ phase: 'data', part: i + 1, total });
        current = play(ac, buffers[i], analyser);
        await current.done;
      }
      if (stopped) return 'stopped';
      onProgress({ phase: 'done', part: total, total });
      return 'done';
    } finally {
      analyser.disconnect();
    }
  };

  return {
    analyser,
    done: run(),
    stop() {
      stopped = true;
      current?.stop();
      wake?.();
      onProgress({ phase: 'stopped', part: 0, total });
    },
  };
}
