// Tiny DOM helper: h('button.big', { onclick }, 'TEXT').
type Attrs = Record<string, unknown>;
type Child = Node | string | number | null | undefined | false;

type TagName<S extends string> = S extends `${infer T}.${string}` ? T : S;
type ElementFor<S extends string> = TagName<S> extends keyof HTMLElementTagNameMap ? HTMLElementTagNameMap[TagName<S>] : HTMLElement;

export function h<S extends string>(tag: S, attrs?: Attrs | Child, ...children: Child[]): ElementFor<S> {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name) as ElementFor<S>;
  if (classes.length) el.className = classes.join(' ');
  if (attrs instanceof Node || typeof attrs !== 'object' || attrs === null) {
    children.unshift(attrs as Child);
  } else {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v as EventListener);
      else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
      else if (k in el && k !== 'list' && k !== 'role') (el as unknown as Record<string, unknown>)[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const SVG = 'http://www.w3.org/2000/svg';
const ICONS: Record<'M' | 'L' | 'N', string> = {
  M: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  L: 'M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 4a3 3 0 1 1 0 6 3 3 0 0 1 0-6z',
  N: 'M3 10v4h3l6 5V5L6 10zm13-2a6 6 0 0 1 0 8M18.5 5.5a9.5 9.5 0 0 1 0 13',
};

export function typeIcon(t: 'M' | 'L' | 'N'): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', ICONS[t]);
  if (t === 'N') {
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', 'currentColor');
    p.setAttribute('stroke-width', '2');
    p.setAttribute('stroke-linejoin', 'round');
  } else {
    p.setAttribute('fill', 'currentColor');
    if (t === 'L') p.setAttribute('fill-rule', 'evenodd');
  }
  svg.append(p);
  return svg;
}
