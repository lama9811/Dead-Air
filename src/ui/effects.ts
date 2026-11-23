// Spooky visuals: waveform, radar sweep with static, and terminal type-out.
// All of them respect "reduce motion".
import { reducedMotion } from './dom';

const FG = '#33ff66';

function fit(canvas: HTMLCanvasElement) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const w = Math.round(canvas.clientWidth * dpr);
  const hgt = Math.round(canvas.clientHeight * dpr);
  if (canvas.width !== w || canvas.height !== hgt) {
    canvas.width = w;
    canvas.height = hgt;
  }
  return dpr;
}

/** Draw the live waveform of an analyser until `alive()` turns false. */
export function drawWaveform(canvas: HTMLCanvasElement, analyser: AnalyserNode, alive: () => boolean) {
  const g = canvas.getContext('2d')!;
  const data = new Uint8Array(analyser.fftSize);
  let seen = false;
  const tick = () => {
    // The canvas is usually attached right after this is called; wait for it.
    if (canvas.isConnected) seen = true;
    else if (seen) return;
    else return void requestAnimationFrame(tick);
    if (!alive()) return g.clearRect(0, 0, canvas.width, canvas.height);
    const dpr = fit(canvas);
    analyser.getByteTimeDomainData(data);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.strokeStyle = FG;
    g.lineWidth = 2 * dpr;
    g.shadowColor = FG;
    g.shadowBlur = 8 * dpr;
    g.beginPath();
    for (let i = 0; i < data.length; i++) {
      const x = (i / (data.length - 1)) * canvas.width;
      // Exaggerate so quiet tones still visibly jump.
      const v = (data[i] - 128) / 128;
      const y = canvas.height / 2 + Math.max(-1, Math.min(1, v * 3)) * (canvas.height / 2 - 4);
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/**
 * Loudest of ggwave's two bands (~1.8–6.5 kHz audible, 15–20 kHz ultrasound), 0..1.
 * Used only for the "tuning in" visual.
 */
export function signalLevel(analyser: AnalyserNode, freq: Uint8Array<ArrayBuffer>): number {
  analyser.getByteFrequencyData(freq);
  const hzPerBin = analyser.context.sampleRate / analyser.fftSize;
  const band = (lo: number, hi: number) => {
    let sum = 0;
    let n = 0;
    for (let i = Math.floor(lo / hzPerBin); i < Math.min(freq.length, Math.floor(hi / hzPerBin)); i++) {
      sum += freq[i];
      n++;
    }
    return n ? sum / n : 0;
  };
  return Math.min(1, Math.max(band(1800, 6500), band(15000, 20000) * 1.5) / 140);
}

/**
 * Radar: slow sweep plus static. `level()` 0..1 drives how hard the static "tunes in".
 * Returns a stop function.
 */
export function drawRadar(canvas: HTMLCanvasElement, opts: { level: () => number; active: () => boolean }) {
  const g = canvas.getContext('2d')!;
  let angle = 0;
  let raf = 0;
  const still = reducedMotion();
  const tick = () => {
    if (!canvas.isConnected) {
      raf = requestAnimationFrame(tick);
      return;
    }
    const dpr = fit(canvas);
    const w = canvas.width;
    const r = w / 2;
    const level = opts.active() ? opts.level() : 0;
    g.clearRect(0, 0, w, w);
    g.save();
    g.translate(r, r);
    // rings
    g.strokeStyle = 'rgba(51,255,102,0.35)';
    g.lineWidth = 1.5 * dpr;
    for (const f of [0.33, 0.66, 0.97]) {
      g.beginPath();
      g.arc(0, 0, r * f, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(-r, 0);
    g.lineTo(r, 0);
    g.moveTo(0, -r);
    g.lineTo(0, r);
    g.stroke();
    if (opts.active()) {
      // sweep wedge
      const grad = g.createConicGradient?.(angle - 0.9, 0, 0);
      if (grad) {
        grad.addColorStop(0, 'rgba(51,255,102,0)');
        grad.addColorStop(0.14, 'rgba(51,255,102,0.45)');
        grad.addColorStop(0.1401, 'rgba(51,255,102,0)');
        g.fillStyle = grad;
        g.beginPath();
        g.arc(0, 0, r, 0, Math.PI * 2);
        g.fill();
      }
      // static: more and brighter as a signal tunes in
      const dots = still ? 0 : Math.round(60 + level * 900);
      g.fillStyle = FG;
      for (let i = 0; i < dots; i++) {
        const a = Math.random() * Math.PI * 2;
        const d = Math.sqrt(Math.random()) * r;
        g.globalAlpha = 0.15 + Math.random() * (0.25 + level * 0.6);
        g.fillRect(Math.cos(a) * d, Math.sin(a) * d, 2 * dpr, 2 * dpr);
      }
      g.globalAlpha = 1;
      if (level > 0.25) {
        g.beginPath();
        g.arc(0, 0, r * (0.15 + level * 0.25), 0, Math.PI * 2);
        g.fillStyle = `rgba(51,255,102,${0.15 + level * 0.3})`;
        g.fill();
      }
      if (!still) angle += 0.025;
    }
    g.restore();
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}

/**
 * Type text into `el` letter by letter like an old terminal. Screen readers get the full
 * text at once via aria-label; reduce-motion shows it instantly.
 */
export function typeOut(el: HTMLElement, text: string, cps = 45): Promise<void> {
  el.setAttribute('aria-label', text);
  if (reducedMotion()) {
    el.textContent = text;
    return Promise.resolve();
  }
  el.textContent = '';
  el.classList.add('typing');
  return new Promise((resolve) => {
    const t0 = performance.now();
    const step = (now: number) => {
      if (!el.isConnected) return resolve();
      const n = Math.min(text.length, Math.floor(((now - t0) / 1000) * cps));
      el.textContent = text.slice(0, n);
      if (n < text.length) requestAnimationFrame(step);
      else {
        el.classList.remove('typing');
        resolve();
      }
    };
    requestAnimationFrame(step);
  });
}
