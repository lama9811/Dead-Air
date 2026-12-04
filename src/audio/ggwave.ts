// Thin wrapper around the ggwave WebAssembly module: send text as sound, listen for text.
// Verified on day 1: one transmission carries at most 140 bytes.
import ggwaveFactory from 'ggwave';
import { FRAME_LIMIT_BYTES } from '../codec/frame';
import type { Playback } from './handshake';

export const MAX_FRAME_BYTES = FRAME_LIMIT_BYTES;

export type Mode = 'audible' | 'ultrasound';

/** ggwave output volume, 0–100. 25 was verified laptop↔phone on day 1. */
const VOLUME = 25;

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
let ready: Promise<void> | null = null;

/**
 * Must be called from a user tap (iOS only unlocks audio inside a gesture).
 * Concurrent callers share one load; a failed load is retried on the next tap.
 */
export async function init(): Promise<AudioContext> {
  // Use the hardware's own rate (forcing 48 kHz breaks mics on 44.1 kHz devices); ggwave adapts.
  ctx ??= new AudioContext();
  // Resume synchronously, while still inside the tap, before any await.
  const resumed = ctx.state !== 'running' ? ctx.resume() : Promise.resolve();
  ready ??= loadGG().then(
    (g) => {
      gg = g;
      const p = gg.getDefaultParameters();
      p.sampleRateInp = ctx!.sampleRate;
      p.sampleRateOut = ctx!.sampleRate;
      instance = gg.init(p);
    },
    (e) => {
      ready = null;
      ggPromise = null;
      throw e;
    },
  );
  await Promise.all([ready, resumed]);
  return ctx;
}

function protocolFor(mode: Mode): unknown {
  return mode === 'ultrasound'
    ? gg.ProtocolId.GGWAVE_PROTOCOL_ULTRASOUND_NORMAL
    : gg.ProtocolId.GGWAVE_PROTOCOL_AUDIBLE_NORMAL;
}

/** Encode text into an AudioBuffer of data tones. */
export async function encode(text: string, mode: Mode = 'audible'): Promise<AudioBuffer> {
  const ac = await init();
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > MAX_FRAME_BYTES) throw new Error(`Frame is ${bytes} bytes; limit is ${MAX_FRAME_BYTES}`);
  // encode() returns a view into wasm memory that the next call overwrites: copy it out now.
  const view: Int8Array = gg.encode(instance, text, protocolFor(mode), VOLUME);
  const samples = new Float32Array(new Int8Array(view).buffer);
  const buf = ac.createBuffer(1, samples.length, ac.sampleRate);
  buf.getChannelData(0).set(samples);
  return buf;
}

/** Play a buffer; `done` resolves when it ends or is stopped. */
export function play(ac: AudioContext, buf: AudioBuffer, output: AudioNode): Playback {
  const src = ac.createBufferSource();
  src.buffer = buf;
  src.connect(output);
  let finish!: () => void;
  const done = new Promise<void>((resolve) => {
    let ended = false;
    finish = () => {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      src.onended = null;
      try {
        src.disconnect();
      } catch {
        // already disconnected
      }
      resolve();
    };
  });
  src.onended = () => finish();
  // Fallback: if the context is suspended/interrupted, onended may never fire.
  const timer = setTimeout(() => finish(), (buf.duration + 1) * 1000);
  src.start();
  return {
    done,
    stop: () => {
      try {
        src.stop();
      } catch {
        // already ended
      }
      finish();
    },
  };
}

/** Play text as sound; resolves when playback ends. Used by the day-1 proof page. */
export async function send(text: string, mode: Mode = 'audible', output?: AudioNode): Promise<void> {
  const ac = await init();
  await play(ac, await encode(text, mode), output ?? ac.destination).done;
}

export interface Listener {
  stop(): void;
  /** Analyser tapped off the mic, for drawing radar/static. */
  analyser: AnalyserNode;
}

export type MicErrorKind = 'denied' | 'not-found' | 'not-readable' | 'unsupported' | 'unknown';

export interface MicEnvironment {
  /** navigator.mediaDevices.getUserMedia exists. */
  hasGetUserMedia: boolean;
  /** window.isSecureContext. */
  secureContext: boolean;
}

/** Pure: map a getUserMedia error name and the environment to a mic error kind. */
export function micErrorKind(name: string | undefined, env: MicEnvironment): MicErrorKind {
  if (!env.hasGetUserMedia || !env.secureContext) return 'unsupported';
  switch (name) {
    case 'NotAllowedError':
      return 'denied';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'not-found';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'not-readable';
    default:
      return 'unknown';
  }
}

/** Microphone failure with a kind and the browser's original message. */
export class MicError extends Error {
  constructor(
    readonly kind: MicErrorKind,
    /** The browser's own message, unmodified. */
    readonly browserMessage: string,
  ) {
    super(browserMessage);
    this.name = 'MicError';
  }
}

function currentMicEnvironment(): MicEnvironment {
  return {
    hasGetUserMedia: typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia,
    secureContext: typeof isSecureContext === 'undefined' ? true : isSecureContext,
  };
}

/** Start decoding the microphone. Calls onMessage for every decoded transmission. */
export async function listen(onMessage: (text: string) => void): Promise<Listener> {
  const ac = await init();
  const env = currentMicEnvironment();
  if (!env.hasGetUserMedia || !env.secureContext) {
    throw new MicError('unsupported', 'This browser has no microphone access here.');
  }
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
    const err = e as { name?: unknown; message?: unknown } | null;
    const name = typeof err?.name === 'string' ? err.name : undefined;
    const message = typeof err?.message === 'string' ? err.message : String(e);
    throw new MicError(micErrorKind(name, env), message);
  }

  const source = ac.createMediaStreamSource(stream);
  const analyser = ac.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0.5;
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
      processor.onaudioprocess = null;
      processor.disconnect();
      source.disconnect();
      stream.getTracks().forEach((t) => t.stop());
    },
  };
}
