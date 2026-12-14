import { h, mount } from '../utils/dom.js';
import { getItem, setItem } from '../utils/storage.js';
import { setState } from '../state/store.js';
import { CITIES } from '../data/cities.js';
import { forecast } from '../services/weather.js';
import { analyze } from '../services/analysis.js';
import { riskPanel, levelChip } from '../components/risk.js';
import { sparkline, skeleton } from '../components/misc.js';
import { filterSort, topAlert, rain24 } from '../utils/locationsView.js';
import { glyph, fmt, dayLabel } from '../utils/weather.js';
import { icon, weatherIcon } from '../icons.js';
import { pageHead, revealOnScroll, enableTilt, sceneSpec, isNightIST } from '../animations/pageMotion.js';

const SAVED_KEY = 'wip.myLocations';
const loadSaved = () => { try { return new Set(JSON.parse(getItem(SAVED_KEY, '[]')) || []); } catch { return new Set(); } };
const MY_KEY = 'wip.myPlace';
const loadMine = () => { try { const p = JSON.parse(getItem(MY_KEY, 'null')); return p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? { id: 'me', name: 'Your location', state: 'Current position', lat: p.lat, lon: p.lon } : null; } catch { return null; } };
const sceneOf = (ic) => ({ rain: 'rain', drizzle: 'rain', storm: 'storm', snow: 'snow', clear: 'clear', partly: 'partly', fog: 'cloud', cloud: 'cloud' }[ic] || 'cloud');

export async function render({ navigate }) {
  let alive = true, saved = loadSaved(), mine = loadMine(), q = '', filter = 'all', sort = 'name', panelFor = null, lastFocus = null;
  const data = new Map();            // id -> { fc } | { error }
  const live = h('p', { class: 'sr-only', role: 'status', 'aria-live': 'polite' });

  // ---- controls
  const search = h('input', { type: 'search', placeholder: 'Search cities…', 'aria-label': 'Search cities', class: 'loc__search' });
  const sel = (label, opts, onchange) => { const s = h('select', { 'aria-label': label, onchange: (e) => onchange(e.target.value) }, opts.map(([v, t]) => h('option', { value: v, text: t }))); return s; };
  const fSel = sel('Filter', [['all', 'All cities'], ['saved', 'My locations'], ['alerts', 'With alerts']], (v) => { filter = v; paint(); });
  const sSel = sel('Sort by', [['name', 'Sort: name'], ['temp', 'Sort: hottest'], ['rain', 'Sort: rainfall'], ['risk', 'Sort: alert level']], (v) => { sort = v; paint(); });
  search.addEventListener('input', () => { q = search.value; paint(); });
  const locBtn = h('button', { class: 'btn', type: 'button' }, icon('pin'), h('span', { text: 'Add my location' }));
  const msg = h('p', { class: 'card__sub', role: 'status', 'aria-live': 'polite' });
  locBtn.addEventListener('click', () => {
    if (!navigator.geolocation) { msg.textContent = 'Location is not available in this browser.'; return; }
    msg.textContent = 'Finding your location…';
    navigator.geolocation.getCurrentPosition((p) => { msg.textContent = ''; setItem(MY_KEY, JSON.stringify({ lat: p.coords.latitude, lon: p.coords.longitude })); mine = loadMine(); loadOne(mine); paint(); },
      () => { msg.textContent = 'We couldn’t get your location. Allow it in the browser, or pick a city below.'; }, { timeout: 9000, maximumAge: 300000 });
  });

  const grid = h('div', { class: 'loc__grid' });
  const panel = h('aside', { class: 'loc__panel glass', role: 'dialog', 'aria-modal': 'false', 'aria-label': 'Place details', hidden: true, tabindex: '-1' });
  const root = h('div', { class: 'page loc' },
    pageHead('LOCATIONS // LIVE CONDITIONS', 'Locations & weather', 'Live conditions, a short forecast and alert level for major Indian cities.'),
    h('div', { class: 'loc__bar glass' }, h('label', { class: 'loc__searchwrap' }, icon('search'), search), fSel, sSel, locBtn), msg, live, grid, panel);

  const places = () => [...(mine ? [mine] : []), ...CITIES];

  // ---- data (small batches, aborted on leave)
  const ctl = new AbortController();
  async function loadOne(city) {
    if (data.has(city.id) && !data.get(city.id).error) return;
    try { const fc = await forecast(city.lat, city.lon, ctl.signal); if (alive) data.set(city.id, { fc }); }
    catch (e) { if (alive && e.name !== 'AbortError') data.set(city.id, { error: true }); }
    if (alive) paint();
  }
  (async () => { const list = places(); for (let i = 0; i < list.length; i += 4) await Promise.all(list.slice(i, i + 4).map(loadOne)); })();

  // ---- card
  function scene(ic) {
    const sp = sceneSpec(ic, isNightIST());
    const kids = [];
    if (sp.stars) kids.push(h('i', { class: 'ws__stars' }));
    if (sp.sun) kids.push(h('i', { class: 'ws__sun' }));
    if (sp.moon) kids.push(h('i', { class: 'ws__moon' }));
    for (let i = 0; i < sp.clouds; i++) kids.push(h('i', { class: `ws__cloud ws__cloud--${i % 3}` }));
    if (sp.fog) kids.push(h('i', { class: 'ws__fog' }));
    for (let i = 0; i < sp.drops; i++) kids.push(h('i', { class: 'ws__drop', style: { left: `${(i * 37) % 100}%`, '--d': `${((i * 13) % 7) / 10 + 0.55}s`, '--o': `${-((i * 29) % 10) / 10}s` } }));
    for (let i = 0; i < sp.flakes; i++) kids.push(h('i', { class: 'ws__flake', style: { left: `${(i * 41) % 100}%`, '--d': `${((i * 17) % 9) / 3 + 3}s`, '--o': `${-((i * 23) % 10) / 2}s` } }));
    if (sp.lightning) kids.push(h('i', { class: 'ws__bolt' }));
    return h('div', { class: `wscene ws--${sp.kind}${sp.night ? ' ws--night' : ''}`, 'aria-hidden': 'true' }, kids);
  }
  function card(city) {
    const d = data.get(city.id), fc = d?.fc;
    const el = h('article', { class: 'glass lcard hud-frame', 'data-tilt': '', style: { '--i': 0 } });
    const head = h('div', { class: 'lcard__head' }, h('div', {}, h('h2', { text: city.name }), h('div', { class: 'card__sub', text: city.state })),
      h('button', { class: `icon-btn lcard__save${saved.has(city.id) ? ' is-on' : ''}`, type: 'button', 'aria-pressed': String(saved.has(city.id)), 'aria-label': `${saved.has(city.id) ? 'Remove' : 'Add'} ${city.name} ${saved.has(city.id) ? 'from' : 'to'} my locations`, onclick: () => toggleSave(city) }, icon('star')));
    if (!fc) { mount(el, head, d?.error ? h('div', { class: 'stack' }, h('p', { class: 'muted', role: 'alert', text: 'Weather is unavailable for this place right now.' }), h('button', { class: 'btn', type: 'button', text: 'Retry', onclick: () => { data.delete(city.id); paint(); loadOne(city); } })) : h('div', { class: 'stack', 'aria-busy': 'true' }, skeleton('50%', 34), skeleton(), skeleton('70%'), skeleton('90%', 36))); return el; }
    const c = fc.current, a = topAlert(fc);
    const temps = (fc.hourly || []).slice(0, 24).map((x) => x.temperatureC).filter(Number.isFinite);
    el.append(scene(c.icon), head,
      h('div', { class: 'lcard__now' }, h('span', { class: 'lcard__temp', text: fmt(c.temperatureC, '°') }), h('div', {}, h('div', { class: 'lcard__sum' }, weatherIcon(c.icon, 20), h('span', { text: c.summary })), h('div', { class: 'card__sub', text: `Feels ${fmt(c.apparentTemperatureC, '°')}` }))),
      h('div', { class: 'lcard__stats' }, h('span', { title: 'Humidity' }, icon('drop', 14), fmt(c.humidityPct, '%')), h('span', { title: 'Wind' }, icon('wind', 14), fmt(c.windSpeedKmh, ' km/h')), h('span', { title: 'Rain, next 24 hours' }, icon('rain', 14), fmt(rain24(fc), ' mm', 0)),
        a ? h('span', { class: 'lcard__risk' }, levelChip(a.level)) : h('span', { class: 'chip chip--low', text: '● No alerts' })),
      h('div', { class: 'lcard__fc', 'aria-label': 'Next days' }, (fc.daily || []).slice(0, 5).map((x) => h('div', { title: x.summary }, h('small', { text: dayLabel(x.date).split(',')[0] }), h('span', { 'aria-hidden': 'true', class: 'wicon' }, weatherIcon(x.icon, 20)), h('b', { text: fmt(x.tempMaxC, '°') })))),
      temps.length > 1 ? h('div', { class: 'lcard__spark', title: 'Temperature, next 24 hours' }, sparkline(temps, { w: 240, hgt: 30 })) : null,
      h('button', { class: 'btn btn--primary lcard__more', type: 'button', onclick: (e) => openPanel(city, e.currentTarget) }, 'Details'));
    return el;
  }

  function toggleSave(city) {
    saved.has(city.id) ? saved.delete(city.id) : saved.add(city.id);
    setItem(SAVED_KEY, JSON.stringify([...saved])); live.textContent = `${city.name} ${saved.has(city.id) ? 'added to' : 'removed from'} my locations.`; paint();
  }

  function paint() {
    const items = places().map((city) => ({ city, fc: data.get(city.id)?.fc || null }));
    const list = filterSort(items, { q, filter, sort, saved });
    mount(grid, list.length ? list.map(({ city }, i) => { const n = card(city); n.style.setProperty('--i', i % 6); return n; })
      : h('div', { class: 'glass card empty' }, h('h3', { text: filter === 'saved' ? 'No saved locations yet' : 'No places match' }), h('p', { class: 'muted', text: filter === 'saved' ? 'Tap the star on a city to keep it here.' : 'Try a different search or filter.' })));
    if (panelFor) fillPanel(panelFor);
  }

  // ---- detail panel
  let rseq = 0;
  function openPanel(city, opener) { lastFocus = opener || null; panelFor = city; panel.hidden = false; document.body.classList.add('has-panel'); fillPanel(city, true); panel.focus(); }
  function closePanel() { panelFor = null; panel.hidden = true; document.body.classList.remove('has-panel'); lastFocus?.focus?.(); }
  function fillPanel(city, loadRisk = false) {
    const fc = data.get(city.id)?.fc; const riskSlot = panel.querySelector('.loc__risk') || h('div', { class: 'loc__risk' });
    mount(panel, h('div', { class: 'loc__phead' }, h('h2', { text: city.name }), h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close details', onclick: closePanel }, '✕')),
      h('p', { class: 'card__sub', text: city.state }),
      fc ? h('ul', { class: 'loc__days' }, (fc.daily || []).map((x) => h('li', {}, h('span', { text: dayLabel(x.date) }), h('span', { 'aria-hidden': 'true', class: 'wicon' }, weatherIcon(x.icon, 20)), h('span', { class: 'muted', text: x.summary }), h('b', { text: `${fmt(x.tempMaxC, '°')} / ${fmt(x.tempMinC, '°')}` }), h('span', { class: 'card__sub', text: `${fmt(x.precipitationMm, ' mm')}` }))))
         : h('p', { class: 'muted', text: 'Forecast not loaded.' }),
      (fc?.alerts || []).length ? h('div', { class: 'stack' }, h('h3', { class: 'card__sub', text: 'Alerts' }), fc.alerts.map((a) => h('p', { class: 'loc__alert' }, levelChip(a.level), ` ${a.message}`))) : null,
      h('h3', { class: 'card__sub', text: 'AI risk (next 5 days)' }), riskSlot,
      h('div', { class: 'row' }, h('a', { class: 'btn btn--primary', href: '#/checklists', text: 'Checklists' }),
        h('button', { class: 'btn', type: 'button', onclick: () => { setState({ picked: { kind: 'point', lat: city.lat, lon: city.lon, name: city.name, stateName: city.state } }); navigate('/'); } }, 'View on globe')),
      h('p', { class: 'card__sub', text: 'Advisory information only. Always follow official IMD / NDMA / local authority warnings.' }));
    if (loadRisk) { const my = ++rseq; mount(riskSlot, h('div', { class: 'stack', role: 'status' }, skeleton('40%'), skeleton(), skeleton('70%')));
      analyze({ lat: city.lat, lon: city.lon }, ctl.signal).then((r) => { if (alive && my === rseq && panelFor === city) mount(riskSlot, riskPanel(r.analysis, { compact: true })); })
        .catch((e) => { if (alive && my === rseq && e.name !== 'AbortError') mount(riskSlot, h('p', { class: 'card__sub', text: e.status === 503 ? 'Risk analysis is unavailable right now.' : 'Couldn’t analyse this place.' })); }); }
  }
  const onKey = (e) => { if (e.key === 'Escape' && panelFor) closePanel(); };
  document.addEventListener('keydown', onKey);

  // ---- 3D tilt with glare (pointer only; off in reduced motion / static)
  const offTilt = enableTilt(grid, 7), offRv = revealOnScroll(root, '.loc__bar');
  paint();
  return { el: root, destroy() { alive = false; offTilt(); offRv(); ctl.abort(); document.removeEventListener('keydown', onKey); document.body.classList.remove('has-panel'); } };
}
