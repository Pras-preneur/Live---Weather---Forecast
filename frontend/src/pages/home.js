import { h, mount, prefersReducedMotion } from '../utils/dom.js';
import { getState, setState, subscribe } from '../state/store.js';
import { loadAllLocations, lat as latOf, lon as lonOf } from '../services/locations.js';
import { currentWeather } from '../services/weather.js';
import { createFlatMap } from '../map/flatmap.js';
import { skeleton } from '../components/misc.js';
import { analyze } from '../services/analysis.js';
import { riskPanel } from '../components/risk.js';
import { HAZARDS, hazardLabel, titleCase } from '../utils/format.js';
import { glyph, fmt, compass, timeAgo } from '../utils/weather.js';
import { icon, weatherIcon } from '../icons.js';
import { INDIA_CENTER } from '../utils/geo.js';
import { createHero } from '../components/hero.js';
import { createSections } from '../components/homeSections.js';

const TIPS = [
  'In any emergency call 112 – India’s single emergency number.',
  'NDMA national control room helpline: 1078.',
  'Keep an emergency kit ready: water, torch, power bank, first-aid, documents in a waterproof bag.',
  'Know your nearest shelter and evacuation route before a storm is forecast.',
  'Never walk or drive through flood water – 15 cm can knock you down.',
  'Heatwave: drink water often, avoid the midday sun, check on elderly neighbours.',
];

export async function render({ navigate }) {
  const reduced = prefersReducedMotion();
  const canvasHost = h('div', { class: 'stage__canvas' });
  const note = h('div', { class: 'fallback-note', 'aria-live': 'polite' });
  const left = h('div'), right = h('div');
  const tip = h('div', { class: 'ticker glass', 'aria-label': 'Safety reminder' });
  const stateSel = h('select', { id: 'jump', 'aria-label': 'Jump to a state or union territory' }, h('option', { value: '', text: 'Jump to state…' }));
  const hud = h('div', { class: 'stage__hud glass', style: { padding: '6px 10px' } }, stateSel, note);
  const stage = h('section', { class: 'stage force-dark', 'aria-label': 'Interactive map of India' }, canvasHost,
    h('div', { class: 'hero' }, h('h2', { text: 'Explore the live map' }), h('p', { text: 'Pick a place on the globe to see its hazards and what to prepare.' })),
    h('div', { class: 'cards-layer' }, left, h('div'), right), tip, hud);
  stage.hidden = getState().mapMode === '3d';   // with the 3D Earth the hero IS the map; this section is only the 2D fallback

  // ONE Earth: the hero's. It flies in on scroll and then becomes the interactive globe; its cards are this page's cards.
  const hero = createHero({ left, right, dockItems: [tip, hud], onPick: (e) => onPick(e), onEarthChange: () => { if (alive) mountMap(); } });
  const more = createSections();
  const page = h('div', { class: 'home' }, hero.el, stage, more.el);
  let mapSeq = 0, ctl = null, locations = [], states = [], alive = true, tipTimer = 0, tipIdx = 0, wseq = 0;

  // ----- cards
  const pickedCard = () => {
    const p = getState().picked;
    if (!p) return h('section', { class: 'glass card' }, h('h2', { text: 'Selected place' }), h('p', { class: 'muted', text: 'Click the globe, use the search bar, or choose a state below.' }));
    const tags = p.hazardTags || [];
    return h('section', { class: 'glass card picked', 'aria-live': 'polite' }, h('h2', { text: 'Selected place' }),
      h('div', { class: 'picked__name', text: p.name || 'Unmapped point' }),
      h('div', { class: 'card__sub', text: p.name ? [titleCase(p.kind || p.type || ''), p.stateName].filter(Boolean).join(' · ') : 'Outside the places in our database' }),
      h('div', { class: 'card__sub', text: `${Number(p.lat).toFixed(2)}°N, ${Number(p.lon).toFixed(2)}°E` }),
      tags.length ? h('div', { class: 'row' }, tags.map((t) => h('span', { class: 'chip', text: hazardLabel(t) }))) : null,
      riskSlot,
      h('div', { class: 'row' }, h('a', { class: 'btn btn--primary', href: '#/checklists', text: 'Checklists' }), h('a', { class: 'btn', href: '#/map', text: 'Weather map' })));
  };
  const exposureCard = () => {
    const counts = Object.fromEntries(HAZARDS.map((x) => [x, 0]));
    for (const s of states) for (const t of s.hazardTags || []) if (t in counts) counts[t]++;
    const max = Math.max(1, ...Object.values(counts));
    return h('section', { class: 'glass card' }, h('h2', { text: 'Hazard exposure by state' }),
      states.length ? h('div', {}, h('div', { class: 'bars', role: 'img', 'aria-label': HAZARDS.map((x) => `${hazardLabel(x)}: ${counts[x]} states`).join(', ') },
        HAZARDS.map((x) => h('i', { style: { height: `${(counts[x] / max) * 100}%` }, title: `${hazardLabel(x)}: ${counts[x]}` }))),
        h('div', { class: 'card__sub', text: 'Indicative tags, number of states and UTs per hazard (not live risk).' }),
        h('div', { class: 'row card__sub' }, HAZARDS.map((x) => h('span', { text: `${hazardLabel(x)} ${counts[x]}` }))))
        : h('div', { class: 'stack' }, skeleton(), skeleton('80%'), skeleton('60%')));
  };
  const riskSlot = h('div', { 'aria-live': 'polite' });
  const weatherCard = h('section', { class: 'glass card', 'aria-live': 'polite' });
  const prepCard = () => {
    const u = getState().user;
    return h('section', { class: 'glass card' }, h('h2', { text: 'Your preparedness' }),
      u ? h('p', { class: 'muted', text: `Hi ${u.name.split(' ')[0]} – your score and saved places live on your dashboard.` }) : h('p', { class: 'muted', text: 'Sign in to save places and track your checklist progress.' }),
      h('a', { class: 'btn btn--primary', href: u ? '#/dashboard' : '#/login', text: u ? 'Open dashboard' : 'Sign in' }));
  };

  function paintWeather(state, data) {
    const p = getState().picked;
    let body;
    if (state === 'loading') body = h('div', { class: 'stack' }, skeleton('50%', 28), skeleton(), skeleton('70%'));
    else if (state === 'none') body = h('p', { class: 'muted', text: 'Select a place to see its current weather.' });
    else if (state === 'error') body = h('p', { class: 'muted', role: 'alert', text: 'Weather is unavailable right now. Please try again shortly.' });
    else {
      const c = data.current;
      body = h('div', { class: 'stack' },
        h('div', { class: 'wnow' }, h('span', { class: 'wnow__icon', 'aria-hidden': 'true' }, weatherIcon(c.icon, 44)), h('div', {}, h('div', { class: 'wnow__temp', text: fmt(c.temperatureC, '°C') }), h('div', { class: 'card__sub', text: c.summary }))),
        h('div', { class: 'card__sub', text: `Feels ${fmt(c.apparentTemperatureC, '°C')} · Humidity ${fmt(c.humidityPct, '%')} · Wind ${fmt(c.windSpeedKmh, ' km/h')} ${compass(c.windDirectionDeg)}` }),
        data.stale ? h('div', { class: 'card__sub', text: `Saved data from ${timeAgo(data.fetchedAt)} (provider unavailable)` }) : null,
        h('a', { class: 'btn', href: '#/map', text: '7-day forecast' }));
    }
    mount(weatherCard, h('h2', { text: 'Current weather' }), body, p?.name && state === 'ok' ? h('div', { class: 'card__sub', text: p.name }) : null);
  }
  let aseq = 0, actrl = null;
  async function loadRisk() {
    const p = getState().picked; actrl?.abort(); const my = ++aseq;
    if (!p || !Number.isFinite(p.lat)) return mount(riskSlot);
    actrl = new AbortController();
    mount(riskSlot, h('div', { class: 'stack', role: 'status', 'aria-label': 'Loading risk' }, skeleton('40%'), skeleton(), skeleton('70%')));
    try { const a = await analyze(p, actrl.signal); if (alive && my === aseq) mount(riskSlot, h('h3', { class: 'card__sub', text: 'Top risks (next 5 days)' }), riskPanel(a.analysis, { compact: true })); if (alive && my === aseq) setState({ analysis: a.analysis }); }
    catch (e) { if (alive && my === aseq && e.name !== 'AbortError') mount(riskSlot, h('p', { class: 'card__sub', text: e.status === 503 ? 'Risk analysis is unavailable right now.' : 'Couldn’t analyse this place.' })); }
  }
  async function loadWeather() {
    const p = getState().picked;
    if (!p) return paintWeather('none');
    const my = ++wseq; paintWeather('loading');
    try { const d = await currentWeather(p.lat, p.lon); if (my === wseq && alive) paintWeather(d ? 'ok' : 'error', d); }
    catch { if (my === wseq && alive) paintWeather('error'); }
  }
  function paintCards() { mount(left, pickedCard(), exposureCard()); mount(right, weatherCard, prepCard()); }

  // ----- map controller
  function onPick({ lat, lon, item }) {
    setState({ picked: item ? { kind: item.type, ...item } : { kind: 'point', lat, lon } });
  }
  /** Cards, tip and state menu live in the hero around the 3D Earth, or in the 2D map section as a fallback. */
  function placeCards(in3d) {
    if (in3d) { hero.cardsEl.replaceChildren(left, h('div', { class: 'hero3d__mid' }), right); hero.dockEl.replaceChildren(tip, hud); stage.hidden = true; }
    else { stage.querySelector('.cards-layer').replaceChildren(left, h('div'), right); stage.append(tip, hud); stage.hidden = false; }
  }
  function mountMap() {
    const my = ++mapSeq;
    ctl?.destroy(); ctl = null; canvasHost.replaceChildren(); note.textContent = '';
    const want3d = getState().mapMode === '3d', kind = hero.kind();
    if (want3d && kind === 'webgl') { ctl = hero.api; placeCards(true); hero.setEnabled(true); }
    else if (want3d && kind === null) { placeCards(true); hero.setEnabled(true); return; }       // the Earth is still loading: onEarthChange calls us again
    else {
      if (want3d) note.textContent = 'The 3D Earth isn’t available on this device, showing the 2D map.';
      placeCards(false); hero.setEnabled(false);
      if (alive && my === mapSeq) ctl = createFlatMap(canvasHost, { locations, onPick });
    }
    ctl?.setLocations?.(locations);
    const p = getState().picked;
    if (ctl && p) ctl.setPicked(p);
    else if (ctl && !p && ctl !== hero.api) ctl.focus?.(INDIA_CENTER.lat, INDIA_CENTER.lon, { instant: true });
  }

  stateSel.addEventListener('change', () => {
    const s = states.find((x) => x.code === stateSel.value);
    if (s) setState({ picked: { kind: s.type, ...s } });
  });

  let lastMode = getState().mapMode, lastPickKey = '';
  const unsub = subscribe((s, patch) => {
    if ('mapMode' in patch && s.mapMode !== lastMode) { lastMode = s.mapMode; mountMap(); }
    if ('picked' in patch || 'user' in patch) {
      paintCards();
      const key = `${s.picked?.lat},${s.picked?.lon}`;
      if ('picked' in patch && key !== lastPickKey) {
        lastPickKey = key; loadWeather(); loadRisk();
        if (s.picked?.from === 'search') hero.scrollToEarth();
        if (s.picked && ctl) { ctl.setPicked(s.picked); ctl.focus?.(s.picked.lat, s.picked.lon, { zoom: s.picked.type === 'district' ? 2.2 : 2.7 }); }
        else ctl?.setPicked(null);
      }
    }
  });

  paintCards(); paintWeather('none');
  const showTip = () => { tip.textContent = TIPS[tipIdx % TIPS.length]; };
  showTip();
  if (!reduced) tipTimer = setInterval(() => { tipIdx++; showTip(); }, 9000);

  // Initial: draw map immediately with no markers, then fill in once locations arrive.
  mountMap();
  loadAllLocations().then(({ states: st, districts }) => {
    if (!alive) return;
    states = st; locations = [...st, ...districts].map((l) => ({ ...l, lat: latOf(l), lon: lonOf(l) }));
    stateSel.append(...states.slice().sort((a, b) => a.name.localeCompare(b.name)).map((s) => h('option', { value: s.code, text: s.name })));
    ctl?.setLocations(locations); paintCards();
  }).catch(() => { if (alive) note.textContent = 'Couldn’t load places – check your connection and refresh.'; });

  hero.start(); more.start();
  { const pk = getState().picked; if (pk?.from === 'search' && Date.now() - (pk.at || 0) < 4000) setTimeout(() => alive && hero.scrollToEarth(), 350); }
  return { el: page, destroy() { alive = false; hero.destroy(); more.destroy(); actrl?.abort(); clearInterval(tipTimer); unsub(); ctl?.destroy(); } };
}
