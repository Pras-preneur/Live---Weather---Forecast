import { h } from '../utils/dom.js';

const KEY = 'wip.intro';
export const introSeen = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return true; } };
const markSeen = () => { try { sessionStorage.setItem(KEY, '1'); } catch { /* ignore */ } };
export const introWanted = () => !introSeen() && !matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The opening film (public/media/journey.*, 14.5 s): a straight drive along a road while the weather and seasons keep
 * changing (summer, monsoon, autumn, winter, spring). It fades to black and the sign-in page fades in.
 *
 *   const intro = playIntro();
 *   await intro.covered;   // resolves just before the end: start the router now, the page is hidden under the film
 *   intro.finish();        // fades the film away
 *   intro.skip();          // user pressed Skip / Esc / clicked
 */
export function playIntro() {
  markSeen();
  const video = h('video', { class: 'intro__video', muted: '', playsinline: '', preload: 'auto', 'aria-hidden': 'true', tabindex: '-1' },
    h('source', { src: '/media/journey.webm', type: 'video/webm; codecs=vp9' }), h('source', { src: '/media/journey.mp4', type: 'video/mp4' }));
  video.muted = true;
  const caption = h('p', { class: 'intro__cap on', 'aria-live': 'off', text: 'Summer' });
  const SEASONS = ['Summer', 'Monsoon', 'Autumn', 'Winter', 'Spring'];   // each lasts 2.9 s in the film
  const skipBtn = h('button', { class: 'intro__skip', type: 'button', onClick: () => skip() }, 'Skip');
  const el = h('div', { class: 'intro', role: 'dialog', 'aria-label': 'Opening animation', 'aria-modal': 'true' }, video, caption, skipBtn);
  document.body.append(el);
  document.documentElement.classList.add('is-intro');
  skipBtn.focus({ preventScroll: true });

  let doneCover, doneAll; const covered = new Promise((r) => { doneCover = r; }), ended = new Promise((r) => { doneAll = r; });
  let closed = false;
  const failTimer = setTimeout(() => skip(), 20000);           // never trap the visitor if the film cannot play
  const capTimers = [];

  video.addEventListener('timeupdate', () => {
    const name = SEASONS[Math.min(4, Math.floor((video.currentTime + 0.3) / 2.9))]; if (caption.textContent !== name) caption.textContent = name; if (video.duration && video.currentTime >= video.duration - 0.8) doneCover(); });
  video.addEventListener('ended', () => { doneCover(); finish(); });
  video.addEventListener('error', () => skip());
  video.querySelectorAll('source').forEach((s, i, all) => s.addEventListener('error', () => { if (i === all.length - 1) skip(); }));
  video.play?.().catch(() => skip());                             // autoplay refused: go straight in

  function finish() {
    if (closed) return; closed = true; clearTimeout(failTimer); capTimers.forEach(clearTimeout); doneCover();
    removeEventListener('keydown', onKey);
    document.documentElement.classList.remove('is-intro');
    const out = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 700, easing: 'ease', fill: 'forwards' });
    out.onfinish = () => { video.pause(); el.remove(); doneAll(); };
  }
  function skip() { if (closed) return; doneCover(); finish(); }
  const onKey = (e) => { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); skip(); } };
  addEventListener('keydown', onKey);
  el.addEventListener('click', (e) => { if (e.target !== skipBtn) skip(); });
  return { covered, ended, finish, skip };
}
