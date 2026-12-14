import { h, debounce, uniqueId } from '../utils/dom.js';
import { icon } from '../icons.js';
import { getState, setState, subscribe } from '../state/store.js';
import { isAdmin, logout } from '../services/auth.js';
import { navigate } from '../router.js';
import { searchLocations } from '../services/locations.js';
import { searchLocal } from '../data/places.js';
import { initials } from '../utils/format.js';
import { getAvatar } from '../utils/avatar.js';

const NAV = [
  { path: '/', label: 'Home', icon: 'globe' },
  { path: '/map', label: 'Weather Map', icon: 'map' },
  { path: '/locations', label: 'Locations', icon: 'pin' },
  { path: '/checklists', label: 'Checklists', icon: 'list' },
  { path: '/resources', label: 'Resources', icon: 'life' },
  { path: '/dashboard', label: 'Dashboard', icon: 'chart' },
  { path: '/admin', label: 'Admin', icon: 'shield', admin: true },
];

export function buildShell() {
  const sidebar = h('nav', { class: 'sidebar', 'aria-label': 'Primary', 'data-open': String(getState().sidebarOpen) });
  const title = h('p', { class: 'topbar__title', id: 'page-title' });
  const crumbs = h('ol', { class: 'crumbs' });
  const actions = h('div', { class: 'topbar__actions' });
  const main = h('main', { class: 'main', id: 'main', tabindex: '-1' });

  const back = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Go back', onClick: () => history.back() }, icon('back'));
  const topbar = h('header', { class: 'topbar' }, back,
    h('div', { class: 'topbar__titles' }, h('nav', { 'aria-label': 'Breadcrumb' }, crumbs), title), actions);

  const app = h('div', { class: 'app' }, sidebar,
    h('div', { class: 'workspace' }, topbar, main,
      h('footer', { class: 'disclaimer', text: 'Advisory information only. Always follow official IMD / NDMA / local authority warnings.' })));

  function renderSidebar() {
    const s = getState();
    sidebar.dataset.open = String(s.sidebarOpen);
    const links = NAV.filter((n) => !n.admin || isAdmin(s.user)).map((n) =>
      h('a', { class: 'nav-link', href: `#${n.path}`, dataset: { path: n.path }, title: n.label }, icon(n.icon), h('span', { text: n.label })));
    sidebar.replaceChildren(
      h('div', { class: 'sidebar__brand' }, h('span', { class: 'sidebar__logo', 'data-float': 'soft', style: { opacity: 1 } }, icon('globe', 28)), h('span', { text: 'Prepared India' })),
      ...links, h('div', { class: 'sidebar__spacer' }),
      h('button', { class: 'sidebar__toggle', type: 'button', 'aria-expanded': String(s.sidebarOpen), 'aria-label': 'Toggle sidebar width',
        onClick: () => setState({ sidebarOpen: !getState().sidebarOpen }) }, icon('menu'), h('span', { text: s.sidebarOpen ? 'Collapse' : '' })));
  }

  function renderActions() {
    const s = getState();
    const modeBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-pressed': String(s.mapMode === '2d'),
      'aria-label': s.mapMode === '2d' ? 'Switch to 3D globe' : 'Switch to 2D map', title: s.mapMode === '2d' ? '3D globe' : '2D map',
      onClick: () => setState({ mapMode: getState().mapMode === '2d' ? '3d' : '2d' }) }, icon(s.mapMode === '2d' ? 'cube' : 'flat'));
    const themeBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': s.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
      onClick: () => setState({ theme: getState().theme === 'dark' ? 'light' : 'dark' }) }, icon(s.theme === 'dark' ? 'sun' : 'moon'));
    const labels = { auto: 'Auto', full: 'High', low: 'Low' };
    const nextFx = { auto: 'full', full: 'low', low: 'auto' }[s.fx] || 'auto';
    const fxBtn = h('button', { class: 'icon-btn icon-btn--fx', type: 'button', 'aria-pressed': String(s.fxLive === 'full'),
      title: `Visual quality: ${labels[s.fx]}${s.fx === 'auto' ? ` (now ${s.tier})` : ''}. Click for ${labels[nextFx]}.`,
      'aria-label': `Visual quality: ${labels[s.fx]}. Switch to ${labels[nextFx]}`,
      onClick: () => setState({ fx: nextFx }) }, icon('sparkle'), h('span', { class: 'fx-tag', 'aria-hidden': 'true', text: labels[s.fx] }));
    actions.replaceChildren(searchBox(), fxBtn, modeBtn, themeBtn, s.user ? avatarMenu(s.user) : h('a', { class: 'btn btn--primary', href: '#/login', text: 'Sign in' }));
  }

  const unsub = subscribe((s, patch) => {
    if ('sidebarOpen' in patch || 'user' in patch) renderSidebar();
    if ('theme' in patch || 'user' in patch || 'mapMode' in patch || 'fxLive' in patch || 'fx' in patch || 'tier' in patch) {
      renderActions();
    }
    markActive();
  });
  let currentPath = '/';
  function markActive() {
    sidebar.querySelectorAll('.nav-link').forEach((a) => {
      if (a.dataset.path === currentPath) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }
  renderSidebar();
  renderActions();

  return {
    app, main,
    setRoute(route, path) {
      currentPath = path;
      app.classList.toggle('app--bare', !!route.bare);
      title.textContent = route.title;
      crumbs.replaceChildren(h('li', {}, h('a', { href: '#/', text: 'Home' })), ...route.crumbs.map((c) => h('li', { 'aria-current': 'page', text: c })));
      markActive();
    },
    destroy: unsub,
  };
}

function searchBox() {
  const listId = uniqueId('search-list');
  const input = h('input', { type: 'search', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': listId,
    'aria-label': 'Search a state or district', placeholder: 'Search state or district…', autocomplete: 'off' });
  const list = h('ul', { class: 'search__list', id: listId, role: 'listbox', hidden: true });
  const wrap = h('div', { class: 'search' }, h('span', { class: 'search__icon' }, icon('search', 18)), input, list);
  let items = [], active = -1, ctrl;

  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); active = -1; input.removeAttribute('aria-activedescendant'); };
  const open = () => { list.hidden = false; input.setAttribute('aria-expanded', 'true'); };
  function paint() {
    if (!items.length) { list.replaceChildren(h('li', { class: 'search__empty', text: input.value.trim().length < 2 ? 'Type at least 2 letters' : 'No matching place found' })); return; }
    list.replaceChildren(...items.map((it, i) => h('li', { class: 'search__opt', role: 'option', id: `${listId}-${i}`, 'aria-selected': String(i === active),
      onMousedown: (e) => { e.preventDefault(); choose(it); } },
      h('span', { text: it.name }), h('small', { text: it.type === 'district' ? it.stateName || 'District' : it.type === 'city' ? it.stateName || 'City' : it.type === 'union_territory' ? 'Union Territory' : 'State' }))));
    if (active >= 0) input.setAttribute('aria-activedescendant', `${listId}-${active}`);
  }
  function choose(it) {
    input.value = ''; close();
    setState({ picked: { kind: it.type, ...it, from: 'search', at: Date.now() } });
    if (!['/', '/map'].includes(location.hash.replace(/^#/, '').split('?')[0])) navigate('/');
  }
  const run = debounce(async () => {
    const q = input.value.trim();
    ctrl?.abort();
    if (q.length < 2) { items = []; paint(); return; }
    ctrl = new AbortController();
    try {
      const remote = await searchLocations(q, ctrl.signal);
      if (input.value.trim() !== q) return;
      items = [...remote.map((r) => ({ ...r, remote: true })), ...items.filter((x) => !remote.some((r) => r.name === x.name))]
        .filter((x, i, a) => a.findIndex((y) => y.name === x.name && y.type === x.type) === i).slice(0, 10);
      active = items.length ? 0 : -1; paint();
    } catch (e) { if (e.name !== 'AbortError') paint(); }   // the offline results already on screen stay
  }, 220);
  input.addEventListener('input', () => {
    open();
    const q = input.value.trim();
    items = searchLocal(q); active = items.length ? 0 : -1; paint();   // instant, offline
    if (q.length >= 2) run();
  });
  input.addEventListener('focus', () => { if (input.value) open(); });
  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); open(); active = Math.min(items.length - 1, active + 1); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); paint(); }
    else if (e.key === 'Enter' && items[active]) { e.preventDefault(); choose(items[active]); }
    else if (e.key === 'Escape') { close(); input.blur(); }
  });
  return wrap;
}

function avatarMenu(user) {
  const menu = h('div', { class: 'menu', role: 'menu', hidden: true });
  const btn = h('button', { class: 'avatar', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': `Account menu for ${user.name}`, text: initials(user.name) });
  const av = getAvatar(user.id || user._id); if (av) { btn.style.backgroundImage = `url(${av})`; btn.style.backgroundSize = 'cover'; btn.style.color = 'transparent'; }
  const wrap = h('div', { class: 'menu-wrap' }, btn, menu);
  const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', String(!menu.hidden));
    if (!menu.hidden) menu.querySelector('a,button')?.focus();
  });
  menu.append(h('div', { class: 'menu__who', text: user.email }),
    h('a', { href: '#/dashboard', role: 'menuitem', text: 'My dashboard', onClick: close }),
    h('a', { href: '#/account', role: 'menuitem', text: 'My account', onClick: close }),
    ...(isAdmin(user) ? [h('a', { href: '#/admin', role: 'menuitem', text: 'Admin panel', onClick: close })] : []),
    h('button', { type: 'button', role: 'menuitem', text: 'Sign out', onClick: async () => { close(); await logout(); navigate('/'); } }));
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { close(); btn.focus(); } });
  const outside = (e) => { if (!wrap.isConnected) document.removeEventListener('click', outside); else if (!wrap.contains(e.target)) close(); };
  document.addEventListener('click', outside);
  return wrap;
}
