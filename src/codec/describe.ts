// Human-readable views of a card, shared by the screen and the read-aloud feature.
import type { Card } from './card';

export const TYPE_NAMES = { M: 'MEDICAL', L: 'LOCATION', N: 'NOTICE' } as const;

export interface Line {
  label: string;
  value: string;
}

export function cardLines(card: Card): Line[] {
  switch (card.t) {
    case 'M':
      return [
        ['NAME', card.n],
        ['BLOOD', card.b],
        ['ALLERGIES', card.a],
        ['MEDS', card.m],
        ['CONTACT', card.c],
      ]
        .filter(([, v]) => v)
        .map(([label, value]) => ({ label: label!, value: value! }));
    case 'L':
      return [
        ...(card.l ? [{ label: 'PLACE', value: card.l }] : []),
        { label: 'LAT', value: card.la.toFixed(5) },
        { label: 'LON', value: card.lo.toFixed(5) },
      ];
    case 'N':
      return [{ label: 'MESSAGE', value: card.x }];
  }
}

/** One-line summary for inbox rows. */
export function cardSummary(card: Card): string {
  switch (card.t) {
    case 'M':
      return [card.n, card.b, card.a && `allergic: ${card.a}`].filter(Boolean).join(' · ') || 'Medical card';
    case 'L':
      return card.l ?? `${card.la.toFixed(4)}, ${card.lo.toFixed(4)}`;
    case 'N':
      return card.x;
  }
}

/** Sentence for speech synthesis. */
export function cardSpeech(card: Card): string {
  const head = `${TYPE_NAMES[card.t].toLowerCase()} card.`;
  if (card.t === 'N') return `${head} ${card.x}`;
  const body = cardLines(card)
    .filter((l) => card.t !== 'L' || l.label === 'PLACE')
    .map((l) => `${l.label.toLowerCase()}: ${l.value}.`)
    .join(' ');
  return `${head} ${body}`.trim();
}
