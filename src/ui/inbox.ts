// Inbox: saved cards as "ghost transmissions". Tap one for details, relay, read aloud.
import { cardSpeech, cardSummary, TYPE_NAMES } from '../codec/describe';
import type { InboxEntry } from '../store/inbox';
import { describeOffset, type LatLon } from '../lib/geo';
import { h, typeIcon } from './dom';
import { renderCard, timeLabel } from './cardView';
import { broadcast, canSpeak, deleteCard, inbox, on, speak, tx } from './state';

let here: LatLon | null = null;
let hereStatus = '';

export function inboxScreen(goTransmit: () => void): { el: HTMLElement; cleanup: () => void } {
  const el = h('section.form', { 'aria-labelledby': 'inbox-title' });
  let open: string | null = null;
  let confirmDelete: string | null = null;

  const render = () => {
    const list = inbox.all();
    el.replaceChildren(h('h2', { id: 'inbox-title' }, `GHOST TRANSMISSIONS (${list.length})`));
    if (!list.length) {
      el.append(h('p.empty', 'No ghosts yet.', h('br'), 'Go to LISTEN to catch transmissions.'));
      return;
    }
    const ul = h('ul.ghosts');
    for (const e of list) ul.append(row(e));
    el.append(ul, h('p.dim.small', 'Saved on this phone only. They stay after a reload, even offline.'));
  };

  const row = (e: InboxEntry) => {
    const expanded = open === e.id;
    const li = h('li');
    li.append(
      h(
        `button.ghost-row.${e.card.t}`,
        {
          'aria-expanded': String(expanded),
          onclick: () => {
            open = expanded ? null : e.id;
            confirmDelete = null;
            render();
            if (open && e.card.t === 'L' && !here) locate();
          },
        },
        typeIcon(e.card.t),
        h('span.sum', h('span.visually-hidden', `${TYPE_NAMES[e.card.t]}: `), cardSummary(e.card)),
        h('span.when', `${TYPE_NAMES[e.card.t]} · ${timeLabel(e.receivedAt)}`),
      ),
    );
    if (expanded) li.append(details(e));
    return li;
  };

  const details = (e: InboxEntry) => {
    const wrap = h('div.form', { style: 'margin-top:8px' }, renderCard(e.card, { at: e.receivedAt, id: e.id }));
    if (e.card.t === 'L') {
      const target = e.card;
      wrap.append(
        here
          ? h('p.dir', { role: 'status' }, `${describeOffset(here, target)} from you`)
          : h('button.ghost', { onclick: locate }, hereStatus || 'SHOW DIRECTION FROM ME'),
      );
    }
    const actions = h('div.actions');
    actions.append(
      h(
        'button.wide',
        {
          disabled: tx.busy,
          onclick: () => {
            // Relay with the same id, so phones that already have it ignore the echo.
            goTransmit();
            broadcast(e.card, { id: e.id, relay: true });
          },
        },
        'RELAY',
      ),
    );
    if (canSpeak()) actions.append(h('button.ghost', { onclick: () => speak(cardSpeech(e.card)) }, 'READ ALOUD'));
    actions.append(
      h(
        'button.danger',
        {
          onclick: () => {
            if (confirmDelete === e.id) {
              deleteCard(e.id);
              open = null;
              confirmDelete = null;
            } else confirmDelete = e.id;
            render();
          },
        },
        confirmDelete === e.id ? 'TAP AGAIN TO DELETE' : 'DELETE',
      ),
    );
    if (!canSpeak()) actions.lastElementChild?.classList.add('wide');
    wrap.append(actions);
    return wrap;
  };

  const locate = () => {
    if (!('geolocation' in navigator)) {
      hereStatus = 'NO GPS ON THIS DEVICE';
      return render();
    }
    hereStatus = 'GETTING GPS FIX…';
    render();
    navigator.geolocation.getCurrentPosition(
      (p) => {
        here = { la: p.coords.latitude, lo: p.coords.longitude };
        render();
      },
      () => {
        hereStatus = 'NO GPS FIX. TAP TO RETRY';
        render();
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 30_000 },
    );
  };

  const offs = [inbox.onChange(render), on('tx', render)];
  render();
  return { el, cleanup: () => offs.forEach((f) => f()) };
}
