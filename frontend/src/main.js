import './styles/main.css';
import { h } from './utils/dom.js';
import { getState } from './state/store.js';
import { restoreSession, wireAuthLost } from './services/auth.js';
import { buildShell } from './components/shell.js';
import { startRouter, navigate } from './router.js';

async function boot() {
  document.documentElement.dataset.theme = getState().theme;
  const root = document.getElementById('app');
  const shell = buildShell();
  root.replaceChildren(
    h('a', { class: 'skip-link', href: '#main', onClick: (e) => { e.preventDefault(); shell.main.focus(); }, text: 'Skip to content' }),
    h('div', { id: 'live', class: 'sr-only', role: 'status', 'aria-live': 'polite' }),
    shell.app,
  );
  wireAuthLost(navigate);
  const router = startRouter({ outlet: shell.main, onChange: (route, path) => shell.setRoute(route, path) });
  // Restore the session first so guarded routes decide correctly on first load.
  await restoreSession().catch(() => null);
  await router.run();
}
boot();
