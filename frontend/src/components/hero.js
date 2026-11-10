import { h, mount, hasWebGL, prefersReducedMotion } from '../utils/dom.js';
import { getState, setState, subscribe } from '../state/store.js';
import { currentWeather } from '../services/weather.js';
import { glyph, fmt } from '../utils/weather.js';
import { icon } from '../icons.js';
import { mulberry32 } from '../utils/geo.js';
import { sceneAt, progressOf, smoothTo, layout } from '../animations/scrollScene.js';
import { PINS } from '../three/heroEarth.js';
import { cachedCloud } from '../three/cloudTexture.js';
import figureUrl from '../assets/figure.webp';

/**
 * Cinematic home hero with ONE Earth. The Earth starts above the figure's palm, flies to the camera as you
 * scroll, turns to India, and then IS the app's globe: drag to turn it, click to pick a place. The glass cards
 * around it (supplied by the page) show that place's weather, risk and checklists.
 * Native scrolling is never hijacked: progress is read from the scroller and smoothed (Lenis-like inertia).
 * Layers (back to front): stars, cloud banks, backdrop, rays, ground shadow, figure, Earth, glints, hit area, text, cards.
 */
const DISCLAIMER = 'Advisory information only. Always follow official IMD / NDMA / local authority warnings.';

export function createHero({ onPick = () => {}, onEarthChange = () => {}, left, right, dockItems = [] } = {}) {
  const reducedMotion = prefersReducedMotion();
  const isStatic = () => reducedMotion || document.documentElement.dataset.fx === 'static';
  const isLow = () => document.documentElement.dataset.fx === 'low';

  // ---------- DOM
  const stars = h('canvas', { class: 'hero3d__stars', 'aria-hidden': 'true' });
  const earthHost = h('div', { class: 'hero3d__earth' });
  const hit = h('div', { class: 'hero3d__hit', 'aria-hidden': 'true' });
  const bob = h('div', { class: 'hero3d__bob' }, h('img', { src: figureUrl, alt: 'Illustration of a blue-skinned figure seated on a rock, lifting the Earth in an open palm', decoding: 'async', fetchpriority: 'high', draggable: 'false' }));
  const figure = h('div', { class: 'hero3d__figure' }, bob);
  const shadow = h('div', { class: 'hero3d__shadow', 'aria-hidden': 'true' });
  const rays = h('div', { class: 'hero3d__rays', 'aria-hidden': 'true' });
  const clouds = h('div', { class: 'hero3d__clouds2', 'aria-hidden': 'true' }, h('i', { class: 'hero3d__cl hero3d__cl--a' }), h('i', { class: 'hero3d__cl hero3d__cl--b' }));
  clouds.children[0].style.backgroundImage = `url(${cachedCloud({ seed: 5, density: 0.5 })})`;
  clouds.children[1].style.backgroundImage = `url(${cachedCloud({ seed: 11, density: 0.62, scale: 3 })})`;
  const bg = h('div', { class: 'hero3d__bg', 'aria-hidden': 'true' }, h('i', { class: 'hero3d__glow' }), h('i', { class: 'hero3d__clouds' }), h('i', { class: 'hero3d__streak' }), h('i', { class: 'hero3d__vignette' }));
  const glints = h('div', { class: 'hero3d__glints', 'aria-hidden': 'true' });
  const status = h('p', { class: 'hero3d__status', role: 'status', 'aria-live': 'polite' });
  const locBtn = h('button', { class: 'btn btn--primary hero3d__cta', type: 'button' }, icon('pin'), h('span', { text: 'Check my location' }));
  const exploreBtn = h('button', { class: 'btn hero3d__cta2', type: 'button', text: 'Explore the live map' });
  const title = h('div', { class: 'hero3d__title' },
    h('p', { class: 'hero3d__eyebrow', text: 'Weather Impact Preparedness · India' }),
    h('h1', { text: 'Know what the weather will do before it reaches you.' }),
    h('p', { class: 'hero3d__lead', text: 'Live forecasts, AI-assisted hazard risk and practical checklists for floods, heatwaves, cyclones and more.' }),
    h('div', { class: 'row hero3d__actions' }, locBtn, exploreBtn), status);
  const cue = h('div', { class: 'hero3d__cue', 'aria-hidden': 'true' }, h('span', { text: 'Scroll' }), h('i'));
  const note = h('p', { class: 'hero3d__note', text: DISCLAIMER });
  const cardsEl = h('div', { class: 'cards-layer hero3d__cards', hidden: true }, left || h('div'), h('div', { class: 'hero3d__mid' }), right || h('div'));
  const dockEl = h('div', { class: 'hero3d__dock' }, dockItems);
  // zoom controls: the keyboard / no-wheel route to the same zoom as wheel, pinch and double-click
  const zoomLabel = h('output', { class: 'hero3d__zoomval', 'aria-live': 'off', text: '100%' });
  const zbtn = (label, text, fn) => h('button', { class: 'hero3d__zbtn', type: 'button', 'aria-label': label, title: label, text, onClick: fn });
  const zoomEl = h('div', { class: 'hero3d__zoom glass', role: 'group', 'aria-label': 'Zoom the Earth', hidden: true },
    zbtn('Zoom out', '−', () => earth?.zoomBy?.(1 / 1.45)), zoomLabel, zbtn('Zoom in', '+', () => earth?.zoomBy?.(1.45)), zbtn('Reset zoom', '⟲', () => earth?.setZoom?.(1)),
    h('span', { class: 'hero3d__zhint', text: 'Drag to rotate · scroll to zoom' }));
  const labels = new Map(PINS.map((p) => [p.id, h('span', { class: 'pinlabel', 'aria-hidden': 'true' }, h('b', { text: p.name }), h('em', { text: '' }))]));
  const pin = h('div', { class: 'hero3d__pin' }, bg, stars, clouds, rays, shadow, figure, earthHost, glints, hit, title, cue, cardsEl, dockEl, zoomEl, ...labels.values(), note);
  const el = h('section', { class: 'hero3d force-dark', 'aria-label': 'Introduction and interactive Earth' }, pin);

  // ---------- state
  let W = 1, H = 1, target = 0, disp = 0, earth = null, eSeq = 0, alive = true, visible = true, raf = 0, last = 0, clock = 0, scroller = null, wxLoaded = false;
  let mx = 0, my = 0, tmx = 0, tmy = 0, cardsEnabled = true, interactAllowed = true, ready = null;
  const pend = { locations: null, picked: undefined, focus: null };

  function paintGlints() {
    const n = isStatic() ? 0 : isLow() ? 8 : 20; const rnd = mulberry32(11);
    mount(glints, Array.from({ length: n }, () => h('i', { style: { left: `${rnd() * 100}%`, top: `${rnd() * 100}%`, '--s': `${2 + rnd() * 4}px`, '--d': `${4 + rnd() * 6}s`, '--w': `${-rnd() * 8}s` } })));
  }
  /** A dense, static star field (twinkles via CSS). More stars than the sky behind it. */
  function paintStars() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2); stars.width = Math.round(W * dpr); stars.height = Math.round(H * dpr);
    const g = stars.getContext('2d'); g.clearRect(0, 0, stars.width, stars.height); g.scale(dpr, dpr); const rnd = mulberry32(23);
    const n = Math.min(isLow() ? 320 : 900, Math.round((W * H) / (isLow() ? 1800 : 900)));
    for (let i = 0; i < n; i++) {
      const x = rnd() * W, y = rnd() * H, r = rnd() < 0.1 ? 1.7 + rnd() * 1.1 : 0.6 + rnd() * 1.0, a = 0.5 + rnd() * 0.5, warm = rnd() < 0.15;
      g.fillStyle = warm ? `rgba(255,244,225,${a})` : `rgba(255,255,255,${a})`; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
      if (r > 1.6) { g.fillStyle = `rgba(255,255,255,${a * 0.14})`; g.beginPath(); g.arc(x, y, r * 3.4, 0, 6.2832); g.fill(); }
    }
  }

  function applyPending() {
    if (!earth) return;
    if (pend.locations) earth.setLocations(pend.locations);
    if (pend.picked !== undefined) earth.setPicked(pend.picked);
    if (pend.focus) { earth.focus(pend.focus[0], pend.focus[1]); pend.focus = null; }
  }
  async function buildEarth() {
    const my = ++eSeq; earth?.destroy(); earth = null; earthHost.replaceChildren();
    const opts = { low: isLow(), onPins, onFail: () => buildEarth(), onPick, inputEl: hit, onZoom: (z) => { zoomLabel.textContent = `${Math.round(z * 100)}%`; } };
    const mod = await import('../three/heroEarth.js');
    if (!alive || my !== eSeq) return;
    if (!isStatic() && hasWebGL()) {
      try { const e = await mod.createHeroEarth(earthHost, opts); if (!alive || my !== eSeq) { e.destroy(); return; } earth = e; }
      catch { earth = null; }
    }
    if (!earth) earth = mod.createCssEarth(earthHost, opts);
    el.dataset.earth = earth.kind; earth.resize(W, H); applyPending(); render(0); onEarthChange(earth.kind);
  }

  function onPins(list) {
    for (const p of list) {
      const l = labels.get(p.id); if (!l) continue;
      l.classList.toggle('is-on', !!p.show); if (p.show) l.style.transform = `translate3d(${p.x + 10}px, ${p.y - 12}px, 0)`;
    }
  }

  function measure() {
    const vh = scroller ? scroller.clientHeight : window.innerHeight;
    W = pin.clientWidth || el.clientWidth || window.innerWidth; H = vh;
    (el.parentElement || el).style.setProperty('--vh', `${vh}px`);
    el.style.setProperty('--run', isStatic() ? '0px' : `${Math.round(vh * (cardsEnabled ? 3.4 : 1.6))}px`);
    const L = layout(W, H);
    Object.assign(figure.style, { left: `${L.fig.left}px`, top: `${L.fig.top}px`, width: `${L.fig.w}px`, height: `${L.fig.h}px` });
    Object.assign(shadow.style, { left: `${L.shadow.x - L.shadow.w / 2}px`, top: `${L.shadow.y - L.shadow.h / 2}px`, width: `${L.shadow.w}px`, height: `${L.shadow.h}px` });
    paintStars(); earth?.resize(W, H);
  }

  const readScroll = () => (scroller ? progressOf(scroller.scrollTop, el.offsetTop, el.offsetHeight, H) : 0);

  function render(dt) {
    clock += dt;
    const p = isStatic() ? 0 : disp; const s = sceneAt(p, W, H);
    const bobY = isStatic() ? 0 : Math.sin(clock * 1.15) * 9;           // the figure floats; the Earth in his palm floats with him
    const k = s.figure.opacity;
    const ik = cardsEnabled && interactAllowed && earth?.kind === 'webgl' ? s.interactive : 0;
    earth?.update({ ...s.earth, y: s.earth.y + bobY * k, outline: s.outline, pins: s.pins, interactive: ik }, dt);
    figure.style.opacity = k;
    figure.style.transform = `translate3d(${-mx * 14}px, ${s.figure.ty - my * 8 + bobY}px, 0) scale(${s.figure.scale})`;
    shadow.style.opacity = (0.95 * k).toFixed(3); shadow.style.transform = `translate3d(${-mx * 8}px, 0, 0) scale(${(1 - bobY / 70).toFixed(3)})`;
    title.style.opacity = s.title.opacity; title.style.transform = `translate3d(0, ${s.title.ty}px, 0)`;
    title.style.visibility = s.title.opacity < 0.02 ? 'hidden' : 'visible';
    cue.style.opacity = s.cue.opacity; rays.style.opacity = s.rays;
    rays.style.setProperty('--rx', `${s.earth.x}px`); rays.style.setProperty('--ry', `${s.earth.y}px`);
    const c = cardsEnabled ? s.cards : 0;
    cardsEl.style.setProperty('--c', c.toFixed(3)); cardsEl.hidden = c < 0.02; dockEl.style.opacity = c; dockEl.style.pointerEvents = c > 0.5 ? 'auto' : 'none'; dockEl.hidden = c < 0.02;
    hit.classList.toggle('is-live', ik > 0.6);
    zoomEl.hidden = ik < 0.6; zoomEl.style.opacity = Math.min(1, ik);
    el.style.setProperty('--mx', mx.toFixed(3)); el.style.setProperty('--my', my.toFixed(3));
    el.classList.toggle('is-late', p > 0.5);
    if (s.pins > 0.1 && !wxLoaded) loadWeather();
  }

  function loadWeather() {
    wxLoaded = true;
    PINS.forEach(async (p) => {
      try { const d = await currentWeather(p.lat, p.lon); if (!alive || !d?.current) return; const l = labels.get(p.id); if (l) l.querySelector('em').textContent = ` ${fmt(d.current.temperatureC, '°')}`; }
      catch { /* labels keep just the city name */ }
    });
  }

  function tick(now) {
    raf = 0; if (!alive) return;
    const dt = Math.min(0.05, (now - (last || now)) / 1000); last = now;
    target = readScroll(); mx = smoothTo(mx, tmx, dt, 0.18); my = smoothTo(my, tmy, dt, 0.18);
    disp = isStatic() ? target : smoothTo(disp, target, dt, 0.1);
    render(dt);
    const idle = !isStatic() && visible;                               // the figure floats and the Earth drifts while visible
    if (visible && (idle || disp !== target || mx !== tmx || my !== tmy)) { if (isLow()) setTimeout(() => { raf = requestAnimationFrame(tick); }, 33); else raf = requestAnimationFrame(tick); }
    else last = 0;
  }
  const wake = () => { if (!raf && alive && visible) raf = requestAnimationFrame(tick); };

  // ---------- input
  const onScroll = () => wake();
  const onPointer = (e) => { const r = pin.getBoundingClientRect(); tmx = ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * 2; tmy = ((e.clientY - r.top) / Math.max(1, r.height) - 0.5) * 2; wake(); };
  const onTilt = (e) => { if (e.gamma == null) return; tmx = Math.max(-1, Math.min(1, e.gamma / 30)); tmy = Math.max(-1, Math.min(1, (e.beta - 45) / 30)); wake(); };
  function scrollToEarth(smooth = true) {
    if (!scroller) return;
    const top = el.offsetTop + Math.max(0, el.offsetHeight - H) * 0.72;
    scroller.scrollTo({ top, behavior: smooth && !reducedMotion ? 'smooth' : 'auto' });
  }
  locBtn.addEventListener('click', () => {
    if (!navigator.geolocation) { status.textContent = 'Location is not available in this browser. Use the search bar or the state menu instead.'; return; }
    status.textContent = 'Finding your location…';
    navigator.geolocation.getCurrentPosition(
      (pos) => { status.textContent = ''; setState({ picked: { kind: 'point', lat: pos.coords.latitude, lon: pos.coords.longitude } }); scrollToEarth(); },
      () => { status.textContent = 'We couldn’t get your location. You can allow it in the browser, or search for a place instead.'; },
      { timeout: 9000, maximumAge: 300000 });
  });
  exploreBtn.addEventListener('click', () => scrollToEarth());

  let ro, io, unsub;
  function start() {
    scroller = el.closest('.main');
    if (!scroller) { requestAnimationFrame(() => { if (alive && !scroller) start(); }); return; }
    scroller.addEventListener('scroll', onScroll, { passive: true });
    ro = new ResizeObserver(() => { measure(); wake(); }); ro.observe(scroller);
    io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) wake(); }, { threshold: 0 }); io.observe(el);
    measure(); paintGlints(); buildEarth().then(wake);
    el.addEventListener('pointermove', onPointer, { passive: true });
    window.addEventListener('deviceorientation', onTilt, { passive: true });
    unsub = subscribe((s, patch) => { if ('fxLive' in patch || 'fx' in patch) { paintGlints(); measure(); buildEarth().then(wake); } });
    wake();
  }

  // The same controller surface the old stage globe had, so the page code does not care which Earth it is talking to.
  const api = {
    setLocations: (l) => { pend.locations = l; earth?.setLocations?.(l); },
    setPicked: (p) => { pend.picked = p; earth?.setPicked?.(p); },
    focus: (lat, lon) => { pend.focus = [lat, lon]; if (earth) { earth.focus?.(lat, lon); pend.focus = null; } },
    destroy() {},
  };
  return {
    el, start, api, cardsEl, dockEl,
    kind: () => earth?.kind || null,
    is3d: () => earth?.kind === 'webgl',
    setEnabled(on) { if (cardsEnabled === !!on) return; cardsEnabled = !!on; interactAllowed = !!on; measure(); wake(); },
    scrollToEarth,
    destroy() { alive = false; cancelAnimationFrame(raf); scroller?.removeEventListener('scroll', onScroll); window.removeEventListener('deviceorientation', onTilt); ro?.disconnect(); io?.disconnect(); unsub?.(); eSeq++; earth?.destroy(); },
  };
}
