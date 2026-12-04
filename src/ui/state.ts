// App state shared by the screens: the inbox, the listener, the current broadcast, settings.
// Screens subscribe with `on(...)` and re-render; this module owns all audio side effects.
import { encodeMessage } from '../codec/frame';
import { encodeCard, type Card } from '../codec/card';
import { newMessageId } from '../codec/id';
import { Reassembler, type StaleMessage } from '../codec/reassembler';
import { cardSpeech } from '../codec/describe';
import { Inbox } from '../store/inbox';
import { init as initAudio, listen, MicError, type Listener, type MicErrorKind, type Mode } from '../audio/ggwave';
import { transmit, type Transmission, type TxProgress } from '../audio/transmitter';

// ---------- events ----------
type Topic = 'rx' | 'tx' | 'settings' | 'card';
const bus = new EventTarget();
export function on(topic: Topic, fn: () => void): () => void {
  bus.addEventListener(topic, fn);
  return () => bus.removeEventListener(topic, fn);
}
const emit = (topic: Topic) => bus.dispatchEvent(new Event(topic));

// ---------- settings ----------
export interface Settings {
  ultrasound: boolean;
  readAloud: boolean;
}
const SETTINGS_KEY = 'deadair.settings.v1';
export const settings: Settings = { ultrasound: false, readAloud: false, ...readJSON<Partial<Settings>>(SETTINGS_KEY) };
export function setSetting<K extends keyof Settings>(k: K, v: Settings[K]) {
  settings[k] = v;
  writeJSON(SETTINGS_KEY, settings);
  emit('settings');
}
export const mode = (): Mode => (settings.ultrasound ? 'ultrasound' : 'audible');

// ---------- inbox ----------
export const inbox = new Inbox();

/** Delete from the inbox and allow the same message to be received again. */
export function deleteCard(id: string) {
  inbox.remove(id);
  reassembler.unmarkDone(id);
}

// ---------- receive ----------
export interface Incoming {
  id: string;
  total: number;
  received: number[];
}

/**
 * Why listening failed. `kind` is the MicError kind; failures that are not a MicError
 * (e.g. audio failed to load) are `unknown`. `message` is the browser's own text, unmodified.
 */
export interface RxError {
  kind: MicErrorKind;
  message: string;
}

export const rx = {
  listener: null as Listener | null,
  starting: false,
  error: null as RxError | null,
  incoming: new Map<string, Incoming>(),
  stale: [] as StaleMessage[],
  last: null as null | { id: string; card: Card; at: number },
  rejected: 0,
  damaged: [] as string[],
};

const reassembler = new Reassembler();
// Cards already in the inbox (and relays of them) are not shown again.
for (const e of inbox.all()) reassembler.markDone(e.id);

let staleTimer: ReturnType<typeof setInterval> | null = null;
let wakeLock: { release(): Promise<void> } | null = null;

export async function startListening() {
  if (rx.listener || rx.starting) return;
  rx.error = null;
  if (!window.isSecureContext) {
    rx.error = { kind: 'unsupported', message: 'The microphone only works over https:// or on localhost.' };
    emit('rx');
    return;
  }
  rx.starting = true;
  emit('rx');
  try {
    rx.listener = await listen(onHeard);
    staleTimer = setInterval(checkStale, 1000);
    try {
      wakeLock = await (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen') ?? null;
    } catch {
      // Wake lock is a nicety; ignore if refused.
    }
  } catch (e) {
    rx.error =
      e instanceof MicError
        ? { kind: e.kind, message: e.browserMessage }
        : { kind: 'unknown', message: e instanceof Error ? e.message : String(e) };
  } finally {
    rx.starting = false;
    emit('rx');
  }
}

export function stopListening() {
  rx.listener?.stop();
  rx.listener = null;
  if (staleTimer) clearInterval(staleTimer);
  staleTimer = null;
  wakeLock?.release().catch(() => {});
  wakeLock = null;
  emit('rx');
}

function onHeard(text: string) {
  const e = reassembler.push(text, Date.now());
  switch (e.kind) {
    case 'rejected':
      rx.rejected++;
      break;
    case 'duplicate':
      return;
    case 'progress':
      rx.incoming.set(e.id, { id: e.id, total: e.total, received: e.received });
      rx.stale = rx.stale.filter((s) => s.id !== e.id);
      break;
    case 'invalid-card':
      rx.incoming.delete(e.id);
      rx.damaged = [e.id, ...rx.damaged].slice(0, 3);
      break;
    case 'complete':
      rx.incoming.delete(e.id);
      rx.stale = rx.stale.filter((s) => s.id !== e.id);
      if (!inbox.add(e.id, e.card)) break;
      rx.last = { id: e.id, card: e.card, at: Date.now() };
      navigator.vibrate?.([80, 40, 80]);
      if (settings.readAloud) speak(cardSpeech(e.card));
      emit('card');
      break;
  }
  emit('rx');
}

function checkStale() {
  const stale = reassembler.stale(Date.now());
  const key = (s: StaleMessage[]) => JSON.stringify(s.map((m) => [m.id, m.missing]));
  if (key(stale) !== key(rx.stale)) {
    rx.stale = stale;
    emit('rx');
  }
}

export function dismissStale(id: string) {
  reassembler.forget(id);
  rx.incoming.delete(id);
  rx.stale = rx.stale.filter((s) => s.id !== id);
  emit('rx');
}

// ---------- transmit ----------
export const tx = {
  /** True from the tap until the broadcast ends, including while audio loads. */
  busy: false,
  active: null as Transmission | null,
  progress: null as TxProgress | null,
  id: null as string | null,
  relay: false,
  error: null as string | null,
  /** Last broadcast, so "broadcast again" reuses its id and receivers can fill missing parts. */
  lastSent: null as null | { json: string; id: string },
};

/** Id to use for a card: same as last time if the card is unchanged, so repeats combine. */
export function idFor(card: Card): string {
  const json = encodeCard(card);
  return tx.lastSent?.json === json ? tx.lastSent.id : newMessageId();
}

export async function broadcast(card: Card, opts: { id?: string; relay?: boolean } = {}) {
  if (tx.busy) return;
  const id = opts.id ?? idFor(card);
  tx.error = null;
  tx.id = id;
  tx.relay = !!opts.relay;
  let frames: string[];
  try {
    frames = encodeMessage(card, id);
  } catch (e) {
    tx.error = (e as Error).message;
    emit('tx');
    return;
  }
  // Our own microphone will hear this; don't treat it as incoming.
  reassembler.markDone(id);
  tx.lastSent = { json: encodeCard(card), id };
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  tx.busy = true;
  stopRequested = false;
  tx.progress = { phase: 'handshake', part: 0, total: frames.length };
  emit('tx');
  try {
    tx.active = await transmit(frames, mode(), (p) => {
      tx.progress = p;
      emit('tx');
    });
    if (stopRequested) tx.active.stop();
    emit('tx');
    await tx.active.done;
  } catch (e) {
    tx.error = `Broadcast failed: ${(e as Error).message}`;
  } finally {
    tx.active = null;
    tx.busy = false;
    emit('tx');
  }
}

/**
 * Call synchronously inside a tap when the broadcast itself will start later (after a GPS wait):
 * iOS only unlocks audio inside a gesture. Errors surface again when broadcast() runs.
 */
export function unlockAudio() {
  initAudio().catch(() => {});
}

let stopRequested = false;
export function stopBroadcast() {
  // STOP can be tapped while audio is still loading; honour it once it starts.
  stopRequested = true;
  tx.active?.stop();
}

// ---------- speech ----------
export function speak(text: string) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.95;
  speechSynthesis.speak(u);
}
export const canSpeak = () => 'speechSynthesis' in window;

// ---------- storage helpers ----------
export function readJSON<T>(key: string): T | undefined {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : undefined;
  } catch {
    return undefined;
  }
}
export function writeJSON(key: string, v: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // ignore
  }
}
