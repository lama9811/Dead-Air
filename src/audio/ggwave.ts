// Thin wrapper around the ggwave WebAssembly module: send text as sound, listen for text.
// Verified on day 1: one transmission carries at most 140 bytes.
import ggwaveFactory from 'ggwave';

export const MAX_FRAME_BYTES = 140;

export type Mode = 'audible' | 'ultrasound';

/* eslint-disable @typescript-eslint/no-explicit-any */
type GG = any;

let ggPromise: Promise<GG> | null = null;
function loadGG(): Promise<GG> {
  ggPromise ??= (ggwaveFactory as unknown as () => Promise<GG>)().then((gg) => {
    gg.disableLog();
    return gg;
  });
  return ggPromise;
}

let ctx: AudioContext | null = null;
let gg: GG = null;
let instance: unknown = null;

/** Must be called from a user tap (iOS only unlocks audio inside a gesture). */
export async function init(): Promise<AudioContext> {
  if (!ctx) {
    ctx = new AudioContext({ sampleRate: 48000 });
    gg = await loadGG();
    const p = gg.getDefaultParameters();
    p.sampleRateInp = ctx.sampleRate;
    p.sampleRateOut = ctx.sampleRate;
    instance = gg.init(p);
  }
  if (ctx.state === 'suspended') await ctx.resume();
  return ctx;
}

function protocolFor(mode: Mode): unknown {
  return mode === 'ultrasound'
    ? gg.ProtocolId.GGWAVE_PROTOCOL_ULTRASOUND_NORMAL
    : gg.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_NORMAL;
}

/** Encode text into an AudioBuffer of data tones. */
export async function encode(text: string, mode: Mode = 'audible', volume = 25): Promise<AudioBuffer> {
  const ac = await init();
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > MAX_FRAME_BYTES) throw new Error(`Frame is ${bytes} bytes; limit is ${MAX_FRAME_BYTES}`);
  // encode() returns a view into wasm memory that the next call overwrites: copy it out now.
  const view: Int8Array = gg.encode(instance, text, protocolFor(mode), volume);
  const samples = new Float32Array(new Int8Array(view).buffer);
  const buf = ac.createBuffer(1, samples.length, ac.sampleRate);
  buf.getChannelData(0).set(samples);
  return buf;
}

/** Play text as sound; resolves when playback ends. */
export async function send(text: string, mode: Mode = 'audible', output?: AudioNode): Promise<void> {
  const ac = await init();
  const buf = await encode(text, mode);
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.connect(output ?? ac.destination);
  await new Promise<void>((resolve) => {
    src.onended = () => resolve();
    src.start();
  });
}

export interface Listener {
  stop(): void;
  /** Analyser tapped off the mic, for drawing waveforms. */
  analyser: AnalyserNode;
}

export class MicPermissionError extends Error {}

/** Start decoding the microphone. Calls onMessage for every decoded transmission. */
export async function listen(onMessage: (text: string) => void): Promise<Listener> {
  const ac = await init();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        // Phone voice processing mangles tones; turn it all off.
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
      },
    });
  } catch (e) {
    throw new MicPermissionError((e as Error).message);
  }

  const source = ac.createMediaStreamSource(stream);
  const analyser = ac.createAnalyser();
  analyser.fftSize = 2048;
  // ScriptProcessorNode is deprecated but is what ggwave's own demo uses and works on iOS Safari.
  const processor = ac.createScriptProcessor(1024, 1, 1);
  const decoder = new TextDecoder();

  processor.onaudioprocess = (e) => {
    const input = e.inputBuffer.getChannelData(0);
    const res: Int8Array = gg.decode(instance, new Int8Array(new Float32Array(input).buffer));
    if (res && res.length > 0) onMessage(decoder.decode(new Uint8Array(res)));
  };

  source.connect(analyser);
  source.connect(processor);
  // Must reach the destination or some browsers never fire onaudioprocess. Output is silent.
  processor.connect(ac.destination);

  return {
    analyser,
    stop() {
      processor.disconnect();
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}
