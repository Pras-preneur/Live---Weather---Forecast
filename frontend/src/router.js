import { getState } from './state/store.js';
import { isAdmin } from './services/auth.js';
import { announce } from './utils/dom.js';
import { hasEntered } from './utils/session.js';

/** Hash router with lazy pages and guards. Page modules export `render(ctx)` -> Node | { el, destroy }. */
export const ROUTES = [
  { path: '/', title: 'Home', crumbs: [], load: () => import('./pages/home.js'), stage: true },
  { path: '/map', title: 'Weather Map', crumbs: ['Weather Map'], load: () => import('./pages/map.js') },
  { path: '/locations', title: 'Locations & Weather', crumbs: ['Locations'], load: () => import('./pages/locations.js') },
  { path: '/checklists', title: 'Checklists', crumbs: ['Checklists'], load: () => import('./pages/checklists.js') },
  { path: '/resources', title: 'Emergency Resources', crumbs: ['Resources'], load: () => import('./pages/resources.js') },
  { path: '/dashboard', title: 'My Dashboard', crumbs: ['Dashboard'], auth: true, load: () => import('./pages/dashboard.js') },
  { path: '/account', title: 'My Account', crumbs: ['Account'], auth: true, load: () => import('./pages/account.js') },
  { path: '/about', title: 'About', crumbs: ['About'], load: () => import('./pages/about.js') },
  { path: '/admin', title: 'Admin Panel', crumbs: ['Admin'], auth: true, admin: true, load: () => import('./pages/admin.js') },
  { path: '/login', title: 'Sign in', crumbs: ['Sign in'], guestOnly: true, bare: true, load: () => import('./pages/auth.js').then((m) => m.make('login')) },
  { path: '/register', title: 'Create account', crumbs: ['Create account'], guestOnly: true, bare: true, load: () => import('./pages/auth.js').then((m) => m.make('register')) },
  { path: '/forgot', title: 'Forgot password', crumbs: ['Forgot password'], guestOnly: true, bare: true, load: () => import('./pages/auth.js').then((m) => m.make('forgot')) },
  { path: '/reset', title: 'Reset password', crumbs: ['Reset password'], guestOnly: true, bare: true, load: () => import('./pages/auth.js').then((m) => m.make('reset')) },
];
const NOT_FOUND = { path: '*', title: 'Page not found', crumbs: ['Not found'], load: () => import('./pages/notfound.js') };

export function parseHash(hash = location.hash) {
  const raw = hash.replace(/^#/, '') || '/';
  const [p, q = ''] = raw.split('?');
  return { path: p.startsWith('/') ? p : `/${p}`, query: Object.fromEntries(new URLSearchParams(q)) };
}

export function resolve(path) {
  return ROUTES.find((r) => r.path === path) || NOT_FOUND;
}

/** Decide whether a route may be shown; returns a redirect path or null. */
export function guard(route, user) {
  if (route.auth && !user) return '/login';
  if (route.admin && !isAdmin(user)) return user ? '/' : '/login';
  if (route.guestOnly && user) return '/';
  return null;
}

export const navigate = (path) => {
  if (location.hash.replace(/^#/, '') === path) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = path;
};

export function startRouter({ outlet, onChange }) {
  let current = null;
  let token = 0;

  async function run() {
    const my = ++token;
    const { path, query } = parseHash();
    const route = resolve(path);
    // First arrival at the bare site address by someone who is not signed in: show the entry (sign-in) screen once.
    if (!getState().user && path === '/' && !location.hash && !hasEntered()) return navigate('/login');
    const redirect = guard(route, getState().user);
    if (redirect) return navigate(redirect === '/login' && route.auth ? `/login?next=${encodeURIComponent(path)}` : redirect);

    current?.destroy?.();
    current = null;
    onChange?.(route, path);
    document.title = `${route.title} · Weather Preparedness`;
    outlet.dataset.loading = 'true';
    try {
      const mod = await route.load();
      if (my !== token) return;
      const result = await mod.render({ query, route, navigate });
      if (my !== token) {
        result?.destroy?.();
        return;
      }
      const el = result instanceof Node ? result : result.el;
      current = result instanceof Node ? null : result;
      outlet.replaceChildren(el);
      if (el.classList) { el.classList.remove('page-enter'); void el.offsetWidth; el.classList.add('page-enter'); }
      outlet.scrollTop = 0;
      announce(`${route.title} page loaded`);
    } catch (err) {
      if (my !== token) return;
      const { errorView } = await import('./components/misc.js');
      outlet.replaceChildren(errorView(err, run));
    } finally {
      if (my === token) delete outlet.dataset.loading;
    }
  }

  window.addEventListener('hashchange', run);
  return { run, stop: () => window.removeEventListener('hashchange', run) };
}
