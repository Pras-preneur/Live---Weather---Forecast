import './styles/main.css';
import { h } from './utils/dom.js';
import { getState, setState, subscribe } from './state/store.js';
import { restoreSession, wireAuthLost } from './services/auth.js';
import { buildShell } from './components/shell.js';
import { startRouter, navigate } from './router.js';
import { startSky } from './three/sky.js';
import { watchFloat } from './animations/float.js';
import { getItem } from './utils/storage.js';
import { startMicro } from './animations/micro.js';
import { cachedCloud as cloudDataUrl } from './three/cloudTexture.js';

async function boot() {
  document.documentElement.dataset.theme = getState().theme;
  const root = document.getElementById('app');
  // Animated space background (behind #app on every page)
  const skyHost = h('div', { class: 'sky', 'aria-hidden': 'true' });
  document.body.prepend(skyHost);
  // Drifting cloud banks above the stars (two depths; the far one is dropped in low-power mode by CSS)
  const clouds = h('div', { class: 'sky__clouds', 'aria-hidden': 'true' }, h('i', { class: 'sky__cloud sky__cloud--far' }), h('i', { class: 'sky__cloud sky__cloud--near' }));
  clouds.querySelector('.sky__cloud--far').style.backgroundImage = `url(${cloudDataUrl({ seed: 5, density: 0.5 })})`;
  clouds.querySelector('.sky__cloud--near').style.backgroundImage = `url(${cloudDataUrl({ seed: 17, density: 0.6, scale: 3 })})`;
  skyHost.append(clouds);
  const setFx = (mode) => { document.documentElement.dataset.fx = mode; setState({ fxLive: mode }); };
  const sky = startSky(skyHost, {
    saved: getItem('wip.fx'),
    onModeChange: (mode, remember) => { setFx(mode); if (remember) setState({ fx: mode }); },
  });
  setFx(sky.mode());
  sky.setEnabled(getState().theme === 'dark');
  subscribe((s, patch) => {
    if ('theme' in patch) sky.setEnabled(s.theme === 'dark');
    if ('fx' in patch && s.fx !== 'auto' && sky.mode() !== s.fx && sky.mode() !== 'static') sky.setMode(s.fx);
  });
  const shell = buildShell();
  root.replaceChildren(
    h('a', { class: 'skip-link', href: '#main', onClick: (e) => { e.preventDefault(); shell.main.focus(); }, text: 'Skip to content' }),
    h('div', { id: 'live', class: 'sr-only', role: 'status', 'aria-live': 'polite' }),
    shell.app,
  );
  watchFloat(root);
  startMicro(document);
  wireAuthLost(navigate);
  const router = startRouter({ outlet: shell.main, onChange: (route, path) => shell.setRoute(route, path) });
  // Restore the session first so guarded routes decide correctly on first load.
  await restoreSession().catch(() => null);
  await router.run();
}
boot();
