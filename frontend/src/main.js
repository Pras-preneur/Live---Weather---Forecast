import './styles/main.css';
import { h } from './utils/dom.js';
import { getState, setState, subscribe } from './state/store.js';
import { restoreSession, wireAuthLost } from './services/auth.js';
import { buildShell } from './components/shell.js';
import { startRouter, navigate } from './router.js';
import { startSpace } from './three/space.js';
import { createQuality } from './three/quality.js';
import { watchFloat } from './animations/float.js';
import { getItem } from './utils/storage.js';
import { startMicro } from './animations/micro.js';
import { playPreloader } from './components/preloader.js';
import { playBootIntro, bootSeen } from './components/bootIntro.js';

async function boot() {
  document.documentElement.dataset.theme = getState().theme;
  const root = document.getElementById('app');
  // Animated orbital background (behind #app on every page)
  const skyHost = h('div', { class: 'sky', 'aria-hidden': 'true' });
  document.body.prepend(skyHost);
  const setFx = (mode) => { document.documentElement.dataset.fx = mode; setState({ fxLive: mode }); };
  // Adaptive quality: detect the device, honour the saved Auto / High / Low choice, step down if frames stay slow.
  const saved = getState().fx;
  const quality = createQuality({ setting: saved === 'full' ? 'high' : saved });
  const publishTier = (tier) => { document.documentElement.dataset.quality = tier; setState({ tier }); };
  publishTier(quality.tier());
  quality.onChange(publishTier);
  const sky = startSpace(skyHost, { quality, onModeChange: setFx });
  setFx(sky.mode());
  sky.setEnabled(getState().theme === 'dark');
  subscribe((s, patch) => {
    if ('theme' in patch) sky.setEnabled(s.theme === 'dark');
    if ('fx' in patch) quality.setSetting(s.fx === 'full' ? 'high' : s.fx);
  });
  // Scene 0: the loading intro. Its progress is REAL: each unit of start-up work registers as a weighted task.
  // ?intro shows the detailed loading screen. Otherwise a short opening animation plays once per session,
  // and never when offline or with reduced motion: someone checking a warning must not be held up.
  const pre = new URLSearchParams(location.search).has('intro')
    ? playPreloader({ reduced: !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, tier: quality.tier() })
    : { task: () => ({ done() {} }), track: (_label, _weight, p) => p };
  const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || navigator.onLine === false;
  if (!calm && !bootSeen() && !new URLSearchParams(location.search).has('intro')) {
    try { playBootIntro({ tier: quality.tier() }); } catch { document.documentElement.dataset.intro = 'done'; }
  }
  const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(r, ms))]);
  pre.track('Loading type', 1, withTimeout(document.fonts?.ready ?? Promise.resolve(), 2500));
  pre.track('Warming media', 1, withTimeout(Promise.all(['/media/solar-loop.jpg', '/media/solar-hero.jpg'].map((u) => new Promise((r) => { const i = new Image(); i.onload = i.onerror = r; i.src = u; }))), 4000));
  const sessionTask = pre.task('Restoring session', 2), routeTask = pre.task('Building interface', 3);
  const shell = buildShell();
  root.replaceChildren(
    h('a', { class: 'skip-link', href: '#main', onClick: (e) => { e.preventDefault(); shell.main.focus(); }, text: 'Skip to content' }),
    h('div', { id: 'live', class: 'sr-only', role: 'status', 'aria-live': 'polite' }),
    shell.app,
  );
  // Offline notice with the two numbers that work without any data connection.
  const offlineBar = h('div', { class: 'offline-bar', role: 'alert' }, 'You are offline. Saved helplines and checklists still open. Emergency: ',
    h('a', { href: 'tel:112', text: '112' }), ' · NDMA: ', h('a', { href: 'tel:1078', text: '1078' }));
  const showOnline = () => { offlineBar.hidden = navigator.onLine !== false; };
  document.body.append(offlineBar);
  addEventListener('online', showOnline); addEventListener('offline', showOnline); showOnline();
  if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  watchFloat(root);
  startMicro(document);
  wireAuthLost(navigate);
  const router = startRouter({ outlet: shell.main, onChange: (route, path) => shell.setRoute(route, path) });
  // Restore the session first so guarded routes decide correctly on first load.
  await restoreSession().catch(() => null);
  sessionTask.done();
  await router.run();
  routeTask.done();
}
boot();
