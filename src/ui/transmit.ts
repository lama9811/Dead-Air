// Transmit screen: pick a card type, fill it in, one huge button.
import { BLOOD_TYPES, LIMITS, encodeCard, normalizeCard, validateCard, type Card, type CardType } from '../codec/card';
import { PAYLOAD_CHARS } from '../codec/frame';
import { h } from './dom';
import { drawWaveform } from './effects';
import { broadcast, idFor, on, readJSON, settings, setSetting, stopBroadcast, tx, writeJSON } from './state';

const DRAFT_KEY = 'deadair.drafts.v1';
interface Drafts {
  type: CardType;
  M: { n: string; b: string; a: string; m: string; c: string };
  L: { l: string; la: string; lo: string };
  N: { x: string };
}
const drafts: Drafts = {
  type: 'M',
  M: { n: '', b: '', a: '', m: '', c: '' },
  L: { l: '', la: '', lo: '' },
  N: { x: '' },
  ...readJSON<Partial<Drafts>>(DRAFT_KEY),
};
const saveDrafts = () => writeJSON(DRAFT_KEY, drafts);

/** Card from the current form, or an error message. */
function currentCard(): Card | string {
  switch (drafts.type) {
    case 'M': {
      const d = drafts.M;
      const card = normalizeCard({ t: 'M', n: d.n, b: (d.b || undefined) as never, a: d.a, m: d.m, c: d.c });
      return Object.keys(card).length > 1 ? card : 'Fill in at least one field.';
    }
    case 'L': {
      const la = Number(drafts.L.la);
      const lo = Number(drafts.L.lo);
      if (drafts.L.la.trim() === '' || drafts.L.lo.trim() === '') return 'Tap GET GPS FIX or type latitude and longitude.';
      const card = normalizeCard({ t: 'L', la, lo, l: drafts.L.l });
      return validateCard(card) ?? 'Latitude must be −90 to 90 and longitude −180 to 180.';
    }
    case 'N': {
      const card = normalizeCard({ t: 'N', x: drafts.N.x });
      return validateCard(card) ?? 'Type a message first.';
    }
  }
}

/** Rough air time: ggwave AUDIBLE_NORMAL measured ~13.5 s for 140 bytes, ~4.1 s for 37. */
function estimate(card: Card) {
  const json = encodeCard(card);
  const parts = Math.max(1, Math.ceil(json.length / PAYLOAD_CHARS));
  const frameBytes = (i: number) => 16 + Math.min(PAYLOAD_CHARS, json.length - i * PAYLOAD_CHARS);
  let s = settings.ultrasound ? 0 : 2.6;
  for (let i = 0; i < parts; i++) s += 0.4 + 0.85 + frameBytes(i) * 0.09;
  return { parts, seconds: Math.round(s) };
}

let gpsStatus = '';
/** Render of the transmit screen currently on display (GPS answers can arrive after a tab switch). */
let current: (() => void) | null = null;
const rerender = () => {
  if (drafts.type === 'L' && !tx.busy) current?.();
};

export function transmitScreen(): { el: HTMLElement; cleanup: () => void } {
  const el = h('section.form', { 'aria-labelledby': 'tx-title' });
  const offs: (() => void)[] = [];

  const render = () => {
    el.replaceChildren();
    el.append(h('h2', { id: 'tx-title' }, tx.relay && tx.busy ? 'RELAYING' : 'TRANSMIT'));
    if (tx.busy) {
      el.append(...broadcasting());
      return;
    }
    el.append(typePicker(), ...fields());
    const card = currentCard();
    const status = h('p.status', { role: 'status', 'aria-live': 'polite' });
    if (tx.error) status.textContent = tx.error;
    else if (tx.progress?.phase === 'done') status.textContent = `Sent ${tx.id} (${tx.progress.total} part${tx.progress.total > 1 ? 's' : ''}). Tap again to repeat it.`;
    else if (tx.progress?.phase === 'stopped') status.textContent = 'Broadcast stopped.';

    let meta = '';
    if (typeof card !== 'string') {
      const est = estimate(card);
      const again = tx.lastSent && idFor(card) === tx.lastSent.id;
      meta = `${est.parts} part${est.parts > 1 ? 's' : ''} · about ${est.seconds} s${again ? ' · same id, fills gaps' : ''}`;
    }
    const btn = h(
      `button.big${drafts.type === 'M' ? '.medical' : ''}`,
      {
        disabled: typeof card === 'string',
        onclick: () => {
          const c = currentCard();
          if (typeof c !== 'string') broadcast(c);
        },
      },
      'BROADCAST INTO THE DEAD AIR',
    );
    el.append(
      h('p.meta', h('span', typeof card === 'string' ? card : meta)),
      btn,
      status,
      h(
        'button.toggle',
        { 'aria-pressed': String(settings.ultrasound), onclick: () => setSetting('ultrasound', !settings.ultrasound) },
        h('span', settings.ultrasound ? 'Ultrasound: near-silent, for quiet places' : 'Audible: the full modem screech'),
        h('span.state', settings.ultrasound ? 'QUIET' : 'LOUD'),
      ),
    );
  };

  const typePicker = () => {
    const seg = h('div.seg', { role: 'radiogroup', 'aria-label': 'Card type' });
    for (const [t, label] of [['M', 'MEDICAL'], ['L', 'LOCATION'], ['N', 'NOTICE']] as const) {
      seg.append(
        h(
          `button${t === 'M' ? '.m' : ''}`,
          {
            role: 'radio',
            'aria-checked': String(drafts.type === t),
            onclick: () => {
              drafts.type = t;
              tx.progress = null;
              tx.error = null;
              saveDrafts();
              render();
              // R3.2: a new Location card fills in from GPS.
              if (t === 'L' && !drafts.L.la) getFix();
              (el.querySelector('[role=radio][aria-checked=true]') as HTMLElement | null)?.focus();
            },
          },
          label,
        ),
      );
    }
    return seg;
  };

  const input = (label: string, value: string, set: (v: string) => void, attrs: Record<string, unknown> = {}) =>
    h(
      'label',
      label,
      h('input', {
        value,
        maxLength: LIMITS.field,
        autocomplete: 'off',
        ...attrs,
        oninput: (e: Event) => {
          set((e.target as HTMLInputElement).value);
          saveDrafts();
          refreshMeta();
        },
      }),
    );

  // Update only the estimate/button, not the whole form (keeps focus and keyboard open).
  const refreshMeta = () => {
    const card = currentCard();
    const meta = el.querySelector('.meta span');
    const btn = el.querySelector<HTMLButtonElement>('button.big');
    if (meta) {
      if (typeof card === 'string') meta.textContent = card;
      else {
        const est = estimate(card);
        meta.textContent = `${est.parts} part${est.parts > 1 ? 's' : ''} · about ${est.seconds} s`;
      }
    }
    if (btn) btn.disabled = typeof card === 'string';
    const count = el.querySelector('.count');
    if (count) count.textContent = `${drafts.N.x.length} / ${LIMITS.notice}`;
  };

  const fields = (): HTMLElement[] => {
    el.classList.toggle('medical', drafts.type === 'M');
    switch (drafts.type) {
      case 'M': {
        const d = drafts.M;
        const select = h('select', {
          onchange: (e: Event) => {
            d.b = (e.target as HTMLSelectElement).value;
            saveDrafts();
            refreshMeta();
          },
        });
        select.append(h('option', { value: '' }, 'Unknown'), ...BLOOD_TYPES.map((b) => h('option', { value: b, selected: d.b === b }, b)));
        return [
          h('p.dim.small', 'Your medical card stays saved on this phone, ready to beam to a medic.'),
          input('NAME', d.n, (v) => (d.n = v), { autocomplete: 'name' }),
          h('label', 'BLOOD TYPE', select),
          input('ALLERGIES', d.a, (v) => (d.a = v)),
          input('MEDICATIONS', d.m, (v) => (d.m = v)),
          input('EMERGENCY CONTACT', d.c, (v) => (d.c = v), { inputMode: 'tel' }),
        ];
      }
      case 'L': {
        const d = drafts.L;
        return [
          input('LABEL', d.l, (v) => (d.l = v), { placeholder: 'e.g. Triage tent, east lot' }),
          h(
            'div.row',
            input('LATITUDE', d.la, (v) => (d.la = v), { inputMode: 'decimal', maxLength: 12 }),
            input('LONGITUDE', d.lo, (v) => (d.lo = v), { inputMode: 'decimal', maxLength: 12 }),
          ),
          h('button.ghost', { onclick: getFix }, 'GET GPS FIX'),
          h('p.dim.small', { role: 'status', 'aria-live': 'polite' }, gpsStatus || 'GPS works without a network.'),
        ];
      }
      case 'N': {
        const ta = h('textarea', {
          value: drafts.N.x,
          maxLength: LIMITS.notice,
          placeholder: 'WATER AT 3PM IN THE GYM',
          oninput: (e: Event) => {
            drafts.N.x = (e.target as HTMLTextAreaElement).value;
            saveDrafts();
            refreshMeta();
          },
        });
        return [h('label', 'NOTICE', ta), h('p.dim.small.count', `${drafts.N.x.length} / ${LIMITS.notice}`)];
      }
    }
  };

  const getFix = () => {
    if (!('geolocation' in navigator)) {
      gpsStatus = 'This device has no GPS access. Type the coordinates.';
      return render();
    }
    gpsStatus = 'Getting a GPS fix… (outdoors is faster)';
    render();
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        drafts.L.la = pos.coords.latitude.toFixed(5);
        drafts.L.lo = pos.coords.longitude.toFixed(5);
        gpsStatus = `GPS fix, accurate to about ${Math.round(pos.coords.accuracy)} m.`;
        saveDrafts();
        rerender();
      },
      (err) => {
        gpsStatus =
          err.code === err.PERMISSION_DENIED
            ? 'Location is blocked. Allow it in site settings, or type the coordinates.'
            : 'No GPS fix yet. Try near a window, or type the coordinates.';
        rerender();
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 60_000 },
    );
  };

  const broadcasting = (): HTMLElement[] => {
    const p = tx.progress;
    const total = p?.total ?? 1;
    const label = !p || p.phase === 'handshake' ? 'HANDSHAKE…' : `PART ${p.part} OF ${total}`;
    const bar = h('div.progress', { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': total, 'aria-valuenow': p?.part ?? 0, 'aria-label': 'Broadcast progress' });
    for (let i = 1; i <= total; i++) bar.append(h(`i${p && i < p.part ? '.on' : p && i === p.part ? '.now' : ''}`));
    const canvas = h('canvas.scope', { 'aria-hidden': 'true' });
    if (tx.active) drawWaveform(canvas, tx.active.analyser, () => !!tx.active);
    return [
      canvas,
      h('p', { role: 'status', 'aria-live': 'polite' }, h('strong', label), h('span.dim', ` · message ${tx.id}`)),
      bar,
      h('button.big', { disabled: true }, 'TRANSMITTING…'),
      h('button.danger', { onclick: stopBroadcast }, 'STOP'),
      h('p.dim.small', 'Hold the phones about 30 cm apart. Keep the room quiet if you can.'),
    ];
  };

  offs.push(on('tx', () => {
    // Re-render on phase changes only; the waveform animates itself.
    render();
  }));
  offs.push(on('settings', render));
  current = render;
  render();
  return {
    el,
    cleanup: () => {
      if (current === render) current = null;
      offs.forEach((f) => f());
    },
  };
}
