// Day-1 proof: send HELLO from one device, see it appear on another.
import { send, listen, MAX_FRAME_BYTES, MicError, type Listener } from './audio/ggwave';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const msg = $<HTMLTextAreaElement>('msg');
const count = $('count');
const sendBtn = $<HTMLButtonElement>('send');
const listenBtn = $<HTMLButtonElement>('listen');
const status = $('status');
const log = $('log');
const scope = $<HTMLCanvasElement>('scope');

let listener: Listener | null = null;

function setStatus(text: string, error = false) {
  status.textContent = text;
  status.classList.toggle('error', error);
}

function bytes(s: string) {
  return new TextEncoder().encode(s).length;
}

msg.addEventListener('input', () => {
  const n = bytes(msg.value);
  count.textContent = `${n} / ${MAX_FRAME_BYTES} bytes`;
  sendBtn.disabled = n === 0 || n > MAX_FRAME_BYTES;
});

sendBtn.addEventListener('click', async () => {
  sendBtn.disabled = true;
  setStatus('Transmitting…');
  const t0 = performance.now();
  try {
    await send(msg.value);
    setStatus(`Sent in ${((performance.now() - t0) / 1000).toFixed(1)} s.`);
  } catch (e) {
    setStatus(`Send failed: ${(e as Error).message}`, true);
  } finally {
    sendBtn.disabled = false;
  }
});

listenBtn.addEventListener('click', async () => {
  if (listener) {
    listener.stop();
    listener = null;
    listenBtn.textContent = 'LISTEN';
    setStatus('Stopped listening.');
    return;
  }
  if (!window.isSecureContext) {
    setStatus('Microphone needs https:// or localhost. Open the https URL instead.', true);
    return;
  }
  try {
    listener = await listen((text) => {
      const li = document.createElement('li');
      const time = document.createElement('time');
      time.textContent = new Date().toLocaleTimeString();
      li.append(time, text);
      log.prepend(li);
      setStatus(`Received ${bytes(text)} bytes.`);
    });
    listenBtn.textContent = 'STOP LISTENING';
    setStatus('Listening…');
    drawScope(listener.analyser);
  } catch (e) {
    if (e instanceof MicError) {
      // One sentence per kind, same meaning as the Listen screen help (R2.5–R2.10).
      switch (e.kind) {
        case 'denied':
          setStatus('Microphone blocked: allow it in your browser’s site settings and in your phone’s settings for the browser, then reload and tap LISTEN again.', true);
          break;
        case 'not-found':
          setStatus('No microphone found: check that a microphone is connected and switched on, then tap LISTEN again.', true);
          break;
        case 'not-readable':
          setStatus('Microphone busy: close calls, voice recorders and other apps using it, then tap LISTEN again.', true);
          break;
        case 'unsupported':
          setStatus('This browser cannot use the microphone here: open the https:// address in Safari, Chrome or Firefox.', true);
          break;
        case 'unknown':
          setStatus(`Could not start listening, tap LISTEN to try again: ${e.browserMessage}`, true);
          break;
      }
    } else {
      setStatus(`Listen failed: ${(e as Error).message}`, true);
    }
  }
});

function drawScope(analyser: AnalyserNode) {
  const g = scope.getContext('2d')!;
  const data = new Uint8Array(analyser.fftSize);
  const tick = () => {
    if (!listener) return g.clearRect(0, 0, scope.width, scope.height);
    analyser.getByteTimeDomainData(data);
    g.clearRect(0, 0, scope.width, scope.height);
    g.strokeStyle = '#33ff66';
    g.beginPath();
    for (let i = 0; i < data.length; i++) {
      const x = (i / data.length) * scope.width;
      const y = (data[i] / 255) * scope.height;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
    requestAnimationFrame(tick);
  };
  tick();
}
