// Transmit screen: pick a card type, fill it in, one huge button.
import { BLOOD_TYPES, LIMITS, encodeCard, normalizeCard, validateCard, type Card, type CardType } from '../codec/card';
import { PAYLOAD_CHARS } from '../codec/frame';
import { h, reducedMotion } from './dom';
import { drawWaveform } from './effects';
import { broadcast, idFor, on, readJSON, settings, setSetting, stopBroadcast, tx, unlockAudio, writeJSON } from './state';
import { decideBroadcast, fixAgeS, formatFixAge, FIX_TIMEOUT_MS } from '../lib/geo';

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

const NO_COORDS = 'Get a GPS fix or type coordinates to send a location.';

// Fix freshness, memory only: never saved to drafts or localStorage (R3.6).
// Coordinates restored from drafts therefore start with no fix time and no age.
/** When the current coordinates came from GPS (ms), or null: no fix, typed, or restored. */
let fixAt: number | null = null;
/** True once latitude or longitude has been typed by hand. */
let manual = false;
/** Counts edits to latitude/longitude, so a GPS answer that arrives after the user typed is dropped. */
let editSeq = 0;
/** True while BROADCAST waits for a fresh fix, so a double tap can't start two requests. */
let fixing = false;
/** Status line text from the Location broadcast flow (fresh fix, failure reason). */
let txNote = '';
/** Showing the "send these coordinates anyway?" box (R3.8). */
let confirming = false;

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
      // R3.9: no coordinates disables broadcast.
      if (drafts.L.la.trim() === '' || drafts.L.lo.trim() === '') return NO_COORDS;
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

/** Why a GPS request failed. `no-gps`: the browser has no geolocation API at all. */
export type FixFailure = 'denied' | 'timeout' | 'unavailable' | 'no-gps';
export type FixResult = { ok: true; pos: GeolocationPosition } | { ok: false; reason: FixFailure };

/** Ask for a fresh GPS fix (never a cached one). Always resolves, never rejects. */
function requestFix(timeoutMs: number): Promise<FixResult> {
  if (!('geolocation' in navigator)) return Promise.resolve<FixResult>({ ok: false, reason: 'no-gps' });
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ ok: true, pos }),
      (err) =>
        resolve({
          ok: false,
          reason: err.code === err.PERMISSION_DENIED ? 'denied' : err.code === err.TIMEOUT ? 'timeout' : 'unavailable',
        }),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    );
  });
}

/**
 * Fresh fix for BROADCAST: never waits longer than FIX_TIMEOUT_MS. Has its own timer as well as
 * the geolocation timeout, because some browsers ignore that (or don't count the permission prompt).
 */
function freshFixForBroadcast(): Promise<FixResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cap = new Promise<FixResult>((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, reason: 'timeout' }), FIX_TIMEOUT_MS);
  });
  return Promise.race([requestFix(FIX_TIMEOUT_MS), cap]).finally(() => clearTimeout(timer));
}

/** The GPS failure reason in plain words, with the way out (R3.7). */
function fixFailureText(reason: FixFailure, timeoutMs: number): string {
  switch (reason) {
    case 'denied':
      return 'Location is blocked, allow it in settings. Or type the coordinates.';
    case 'timeout':
      return `No GPS fix in ${Math.round(timeoutMs / 1000)} s. Try near a window, or type the coordinates.`;
    case 'unavailable':
      return 'GPS unavailable here. Try near a window, or type the coordinates.';
    case 'no-gps':
      return 'This device has no GPS access. Type the coordinates.';
  }
}

/** Age shown in the confirm box: "fix 3 min ago", "fix 40 s ago", "manual". */
function coordsAgeLabel(now: number): string {
  if (manual) return 'manual';
  const age = fixAgeS(fixAt, now);
  if (age === null) return 'saved earlier, age unknown';
  return age < 60 ? `fix ${age} s ago` : `fix ${Math.floor(age / 60)} min ago`;
}

/** How long the form's own fix request (on open and GET GPS FIX) may take. */
const FORM_FIX_TIMEOUT_MS = 20_000;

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
      syncAgeTimer();
      return;
    }
    el.append(typePicker(), ...fields());
    const card = currentCard();
    const status = h('p.status', { role: 'status', 'aria-live': 'polite' });
    if (drafts.type === 'L' && txNote) status.textContent = txNote;
    else if (tx.error) status.textContent = tx.error;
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
        disabled: typeof card === 'string' || fixing,
        onclick: onBroadcast,
      },
      'BROADCAST INTO THE DEAD AIR',
    );
    el.append(
      h('p.meta', h('span', typeof card === 'string' ? card : meta)),
      btn,
      ...(drafts.type === 'L' && confirming ? [confirmBox()] : []),
      status,
      h(
        'button.toggle',
        { 'aria-pressed': String(settings.ultrasound), onclick: () => setSetting('ultrasound', !settings.ultrasound) },
        h('span', settings.ultrasound ? 'Ultrasound: near-silent, for quiet places' : 'Audible: the full modem screech'),
        h('span.state', settings.ultrasound ? 'QUIET' : 'LOUD'),
      ),
    );
    syncAgeTimer();
  };

  // ---------- fix age (R3.5): only the age text updates, so inputs keep focus ----------
  let ageTimer: ReturnType<typeof setInterval> | null = null;
  const updateAge = () => {
    const age = el.querySelector('.fix-age');
    if (age) age.textContent = formatFixAge(fixAt, Date.now(), manual);
  };
  const stopAgeTimer = () => {
    if (ageTimer) clearInterval(ageTimer);
    ageTimer = null;
  };
  const syncAgeTimer = () => {
    if (drafts.type === 'L' && !tx.busy) ageTimer ??= setInterval(updateAge, 1000);
    else stopAgeTimer();
  };
  /** Typing coordinates makes them manual: no GPS fix time any more. */
  const markManual = () => {
    manual = true;
    fixAt = null;
    editSeq++;
    updateAge();
    // The open confirm box described the old coordinates; ask again on the next tap.
    if (confirming) {
      confirming = false;
      el.querySelector('[role=alertdialog]')?.remove();
    }
  };

  // ---------- BROADCAST for Location: fresh fix first (R3.4), then confirm or disabled ----------
  const send = (c: Card) => {
    txNote = '';
    confirming = false;
    broadcast(c);
  };

  const onBroadcast = async () => {
    const c = currentCard();
    if (drafts.type !== 'L') {
      if (typeof c !== 'string') broadcast(c);
      return;
    }
    if (fixing) return;
    confirming = false;
    // R3.10: typed coordinates are never replaced by GPS here; they go straight to confirm.
    let decision = decideBroadcast(typeof c !== 'string', fixAt, Date.now(), false, manual);
    if (decision === 'send') {
      if (typeof c !== 'string') send(c);
      return;
    }
    if (decision === 'refresh') {
      // Still inside the tap: unlock audio now, the broadcast starts after the GPS wait.
      unlockAudio();
      fixing = true;
      txNote = 'Getting a fresh GPS fix…';
      render();
      const seq = editSeq;
      const res = await freshFixForBroadcast();
      fixing = false;
      // The user moved to another tab or card type while waiting: don't broadcast.
      if (current !== render || drafts.type !== 'L' || tx.busy) {
        txNote = '';
        return rerender();
      }
      if (res.ok && seq === editSeq) {
        drafts.L.la = res.pos.coords.latitude.toFixed(5);
        drafts.L.lo = res.pos.coords.longitude.toFixed(5);
        fixAt = Date.now();
        manual = false;
        gpsStatus = `GPS fix, accurate to about ${Math.round(res.pos.coords.accuracy)} m.`;
        saveDrafts();
        const fresh = currentCard();
        if (typeof fresh !== 'string') return send(fresh);
        txNote = fresh;
        return render();
      }
      txNote = '';
      // The reason shows once, under GET GPS FIX. A fix that arrived after the user typed
      // is dropped (R3.10): their coordinates stay, and they confirm them instead.
      if (!res.ok) gpsStatus = fixFailureText(res.reason, FIX_TIMEOUT_MS);
      decision = decideBroadcast(typeof currentCard() !== 'string', fixAt, Date.now(), true, manual);
    }
    if (decision === 'confirm') {
      confirming = true;
      render();
      const box = el.querySelector<HTMLElement>('[role=alertdialog]');
      box?.focus();
      // Keep SEND ANYWAY and CANCEL clear of the fixed bottom tab bar.
      box?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    } else {
      // disabled (R3.9): the button is already disabled because currentCard() has no coordinates.
      txNote = NO_COORDS;
      render();
    }
  };

  // R3.8: inline confirmation before sending manual or older coordinates.
  const confirmBox = () => {
    const sendAnyway = () => {
      const c = currentCard();
      confirming = false;
      if (typeof c !== 'string') send(c);
      else render();
    };
    const cancel = () => {
      confirming = false;
      render();
      el.querySelector<HTMLButtonElement>('button.big')?.focus();
    };
    return h(
      'div.help',
      {
        role: 'alertdialog',
        'aria-labelledby': 'confirm-q',
        'aria-describedby': 'confirm-coords',
        tabindex: '-1',
        onkeydown: (e: KeyboardEvent) => {
          if (e.key === 'Escape') cancel();
        },
      },
      h('p', { id: 'confirm-q' }, h('strong', `Send these coordinates? (${coordsAgeLabel(Date.now())})`)),
      h('p.small', { id: 'confirm-coords', style: 'margin-top:4px' }, `${drafts.L.la}, ${drafts.L.lo}`),
      h('div.actions', { style: 'margin-top:12px' }, h('button', { onclick: sendAnyway }, 'SEND ANYWAY'), h('button.ghost', { onclick: cancel }, 'CANCEL')),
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
              txNote = '';
              confirming = false;
              saveDrafts();
              render();
              // R3.2: every time the Location form is shown, fill in from a fresh fix, even over a saved draft.
              if (t === 'L') getFix(true);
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
    if (btn) btn.disabled = typeof card === 'string' || fixing;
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
            input('LATITUDE', d.la, (v) => { d.la = v; markManual(); }, { inputMode: 'decimal', maxLength: 12 }),
            input('LONGITUDE', d.lo, (v) => { d.lo = v; markManual(); }, { inputMode: 'decimal', maxLength: 12 }),
          ),
          // Not a live region: it changes every second. Updated in place by the age timer.
          h('p.dim.small.fix-age', formatFixAge(fixAt, Date.now(), manual)),
          h('button.ghost', { onclick: () => getFix(false) }, 'GET GPS FIX'),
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

  /**
   * `auto`: the form asked on its own (R3.2), not the user via GET GPS FIX. An automatic fix
   * never replaces typed coordinates, and no fix replaces coordinates typed while it was pending (R3.10).
   */
  const getFix = async (auto: boolean) => {
    if (auto && manual) return;
    const seq = editSeq;
    if ('geolocation' in navigator) {
      gpsStatus = 'Getting a GPS fix… (outdoors is faster)';
      render();
    }
    const res = await requestFix(FORM_FIX_TIMEOUT_MS);
    if (seq !== editSeq) {
      gpsStatus = 'Kept the coordinates you typed.';
    } else if (res.ok) {
      drafts.L.la = res.pos.coords.latitude.toFixed(5);
      drafts.L.lo = res.pos.coords.longitude.toFixed(5);
      fixAt = Date.now();
      manual = false;
      // New coordinates: an open confirm box no longer describes them.
      confirming = false;
      gpsStatus = `GPS fix, accurate to about ${Math.round(res.pos.coords.accuracy)} m.`;
      saveDrafts();
    } else {
      gpsStatus = fixFailureText(res.reason, FORM_FIX_TIMEOUT_MS);
    }
    rerender();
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
  // R3.2: opening Transmit with Location already selected also asks for a fresh fix.
  if (drafts.type === 'L' && !tx.busy) getFix(true);
  return {
    el,
    cleanup: () => {
      if (current === render) current = null;
      stopAgeTimer();
      offs.forEach((f) => f());
    },
  };
}
