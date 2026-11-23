// Renders a card. Used for the freshly received card (typed out) and inbox details.
import type { Card } from '../codec/card';
import { cardLines, TYPE_NAMES } from '../codec/describe';
import { h, typeIcon } from './dom';
import { typeOut } from './effects';

export function timeLabel(at: number): string {
  const d = new Date(at);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function renderCard(card: Card, opts: { at?: number; id?: string; typing?: boolean } = {}): HTMLElement {
  const head = h('div.head', typeIcon(card.t), h('span', `${TYPE_NAMES[card.t]} CARD`));
  const el = h(`article.card.${card.t}`, head);
  const typed: [HTMLElement, string][] = [];

  if (card.t === 'N') {
    const p = h('p.notice');
    typed.push([p, card.x]);
    el.append(p);
  } else {
    const dl = h('dl');
    for (const line of cardLines(card)) {
      const dd = h('dd');
      typed.push([dd, line.value]);
      dl.append(h('dt', line.label), dd);
    }
    el.append(dl);
  }
  if (opts.at) el.append(h('p.when', `${opts.id ? opts.id + ' · ' : ''}received ${timeLabel(opts.at)}`));

  if (opts.typing) {
    // One line after another, like a terminal printing.
    (async () => {
      for (const [node] of typed) node.textContent = '';
      for (const [node, text] of typed) await typeOut(node, text);
    })();
  } else {
    for (const [node, text] of typed) node.textContent = text;
  }
  return el;
}
