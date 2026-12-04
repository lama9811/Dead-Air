// Listen screen: radar sweep with static; cards type themselves out as they arrive.
import { h } from './dom';
import { drawRadar, signalLevel } from './effects';
import { renderCard } from './cardView';
import { canSpeak, dismissStale, on, rx, setSetting, settings, startListening, stopListening } from './state';

export function listenScreen(): { el: HTMLElement; cleanup: () => void } {
  const el = h('section.form', { 'aria-labelledby': 'rx-title' });
  const offs: (() => void)[] = [];

  // Radar persists across re-renders so the sweep doesn't jump.
  const canvas = h('canvas.radar', { 'aria-hidden': 'true' });
  const radarLabel = h('div.radar-label', { 'aria-hidden': 'true' });
  const radar = h('div.radar-wrap', canvas, radarLabel);
  let freq = new Uint8Array(1024);
  let level = 0;
  const stopRadar = drawRadar(canvas, {
    active: () => !!rx.listener,
    level: () => {
      const a = rx.listener?.analyser;
      if (!a) return 0;
      if (freq.length !== a.frequencyBinCount) freq = new Uint8Array(a.frequencyBinCount);
      // Smooth so the label doesn't flicker on and off.
      level = level * 0.85 + signalLevel(a, freq) * 0.15;
      const tuning = level > 0.3 || rx.incoming.size > 0;
      radar.classList.toggle('tuning', tuning);
      radarLabel.textContent = tuning ? 'TUNING IN' : 'SCANNING';
      return level;
    },
  });

  const status = h('div', { role: 'status', 'aria-live': 'polite' });
  const cardSlot = h('div', { 'aria-live': 'polite' });
  let shownCard: string | null = null;

  const render = () => {
    const listening = !!rx.listener;
    if (!listening) radarLabel.textContent = 'OFF AIR';
    else if (radarLabel.textContent === 'OFF AIR') radarLabel.textContent = 'SCANNING';

    const parts: (HTMLElement | string)[] = [];
    if (rx.error) parts.push(errorHelp());
    for (const m of rx.incoming.values()) {
      const stale = rx.stale.find((s) => s.id === m.id);
      if (stale) continue;
      const bar = h('div.progress', { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': m.total, 'aria-valuenow': m.received.length, 'aria-label': `Message ${m.id}` });
      for (let i = 1; i <= m.total; i++) bar.append(h(`i${m.received.includes(i) ? '.on' : ''}`));
      parts.push(h('div', h('p', h('strong', 'INCOMING '), `${m.id} · ${m.received.length} of ${m.total} parts received`), bar));
    }
    for (const s of rx.stale) {
      // R2.4: say which parts are missing and ask for a repeat.
      parts.push(
        h(
          'div.warn',
          h('p', `⚠ ${s.id}: missing part${s.missing.length > 1 ? 's' : ''} ${s.missing.join(', ')} of ${s.total}.`),
          h('p', 'Ask the sender to broadcast again. The gaps fill in by themselves.'),
          h('button.ghost', { style: 'margin-top:8px', onclick: () => dismissStale(s.id) }, 'DISMISS'),
        ),
      );
    }
    for (const id of rx.damaged) parts.push(h('p.warn', `⚠ ${id} arrived damaged and was rejected. Ask for a repeat.`));
    if (listening && !rx.incoming.size && !rx.stale.length && !rx.last) parts.push(h('p.dim', 'Listening for Dead Air transmissions… Hold this phone near the sender.'));
    if (!listening && !rx.error) parts.push(h('p.dim', 'Press LISTEN to catch messages. The microphone stays on this phone; nothing is uploaded.'));
    if (rx.rejected) parts.push(h('p.dim.small', `${rx.rejected} corrupted frame${rx.rejected > 1 ? 's' : ''} rejected (bad checksum or not Dead Air).`));
    status.replaceChildren(...parts);

    if (rx.last && shownCard !== rx.last.id) {
      const fresh = Date.now() - rx.last.at < 5000;
      shownCard = rx.last.id;
      const card = renderCard(rx.last.card, { at: rx.last.at, id: rx.last.id, typing: fresh });
      if (fresh) card.classList.add('shake');
      cardSlot.replaceChildren(h('h2', 'LAST TRANSMISSION'), card);
    }

    btn.textContent = rx.starting ? 'OPENING MICROPHONE…' : listening ? 'STOP LISTENING' : 'LISTEN';
    btn.className = listening ? 'big ghost' : 'big';
    btn.disabled = rx.starting;
    speakBtn.setAttribute('aria-pressed', String(settings.readAloud));
    speakState.textContent = settings.readAloud ? 'ON' : 'OFF';
  };

  // Exactly one help text per mic error kind (R2.5–R2.10).
  const errorHelp = () => {
    const e = rx.error!;
    const help = (title: string, ...body: HTMLElement[]) => h('div.help', { role: 'alert' }, h('p', h('strong', title)), ...body);
    switch (e.kind) {
      case 'denied':
        return help(
          'Microphone is blocked.',
          h('p', 'Dead Air needs the microphone to hear messages. To turn it on:'),
          h(
            'ol',
            h('li', 'In the browser: tap the icon left of the address bar › Permissions › Microphone › Allow.'),
            h('li', 'iPhone: Settings › Safari › Microphone › Allow. Android: Settings › Apps › your browser › Permissions › Microphone › Allow.'),
            h('li', 'Then reload this page and press LISTEN again.'),
          ),
        );
      case 'not-found':
        return help(
          'No microphone found.',
          h('p', 'Check that a microphone is connected and switched on. Unplug and plug in a headset, then press LISTEN again.'),
        );
      case 'not-readable':
        return help(
          'Microphone is busy.',
          h('p', 'Another app is using the microphone. Close calls, voice recorders and other apps that use it, then press LISTEN again.'),
        );
      case 'unsupported':
        return help(
          'This browser cannot use the microphone here.',
          h('p', 'Open the https:// address of Dead Air in Safari, Chrome or Firefox.'),
        );
      case 'unknown':
        return help('Could not start listening.', h('p', 'Press LISTEN to try again. If it keeps failing, reload the page.'), h('p.small', e.message));
    }
  };

  const btn = h('button.big', { onclick: () => (rx.listener ? stopListening() : startListening()) }, 'LISTEN');
  const speakState = h('span.state', 'OFF');
  const speakBtn = h(
    'button.toggle',
    { 'aria-pressed': 'false', onclick: () => setSetting('readAloud', !settings.readAloud), hidden: !canSpeak() },
    h('span', 'Read received cards aloud'),
    speakState,
  );

  el.append(h('h2', { id: 'rx-title' }, 'LISTEN'), radar, btn, status, cardSlot, speakBtn);
  offs.push(on('rx', render), on('settings', render));
  render();
  return {
    el,
    cleanup: () => {
      stopRadar();
      offs.forEach((f) => f());
    },
  };
}
