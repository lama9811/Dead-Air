// App shell: header, the three screens, bottom tabs.
import { h } from './dom';
import { transmitScreen } from './transmit';
import { listenScreen } from './listen';
import { inboxScreen } from './inbox';
import { inbox, on, rx, tx } from './state';

type Tab = 'transmit' | 'listen' | 'inbox';
const TABS: [Tab, string][] = [
  ['transmit', 'TRANSMIT'],
  ['listen', 'LISTEN'],
  ['inbox', 'INBOX'],
];

export function mountApp(root: HTMLElement) {
  const net = h('span.net', { role: 'status' });
  const main = h('main', { id: 'main', tabindex: '-1' });
  const nav = h('nav.tabs', { role: 'tablist', 'aria-label': 'Screens' });
  root.append(
    h('div.app', h('header.top', h('h1.logo', 'DEAD AIR', h('span', { 'aria-hidden': 'true' }, '_')), net), main),
    nav,
    h('div.crt-overlay', { 'aria-hidden': 'true' }),
  );

  let current: Tab = (location.hash.slice(1) as Tab) || 'transmit';
  if (!TABS.some(([t]) => t === current)) current = 'transmit';
  let cleanup = () => {};
  let unseen = 0;

  const show = (tab: Tab, focus = false) => {
    cleanup();
    current = tab;
    if (tab === 'inbox') unseen = 0;
    history.replaceState(null, '', `#${tab}`);
    const screen = tab === 'transmit' ? transmitScreen() : tab === 'listen' ? listenScreen() : inboxScreen(() => show('transmit'));
    cleanup = screen.cleanup;
    main.replaceChildren(screen.el);
    renderTabs();
    if (focus) main.focus();
  };

  const renderTabs = () => {
    nav.replaceChildren(
      ...TABS.map(([t, label]) => {
        const live = (t === 'listen' && !!rx.listener) || (t === 'transmit' && tx.busy);
        const badge = t === 'inbox' && unseen > 0 ? h('span.badge', { 'aria-label': `${unseen} new` }, unseen) : null;
        return h(
          `button${live ? '.live' : ''}`,
          { role: 'tab', 'aria-selected': String(t === current), 'aria-controls': 'main', onclick: () => show(t, true) },
          label,
          badge,
        );
      }),
    );
  };

  const renderNet = () => {
    const offline = !navigator.onLine;
    net.textContent = rx.listener ? 'MIC LIVE' : offline ? 'NO NETWORK · OK' : 'NO NETWORK NEEDED';
  };

  on('card', () => {
    if (current !== 'inbox') unseen++;
    renderTabs();
  });
  on('rx', () => (renderTabs(), renderNet()));
  on('tx', renderTabs);
  inbox.onChange(renderTabs);
  addEventListener('online', renderNet);
  addEventListener('offline', renderNet);
  renderNet();
  show(current);
}
