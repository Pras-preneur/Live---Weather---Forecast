import { h, mount, announce } from '../utils/dom.js';
import { getState, setState, subscribe } from '../state/store.js';
import { loadAllLocations, nearestLocation, lat as latOf, lon as lonOf } from '../services/locations.js';
import { forecast, overview } from '../services/weather.js';
import { analyze } from '../services/analysis.js';
import { riskPanel } from '../components/risk.js';
import { explainPanel } from '../components/explain.js';
import { createFlatMap } from '../map/flatmap.js';
import { createIndiaMap } from '../map/india3d.js';
import { dailyChart, hourlyChart } from '../components/charts.js';
import { skeleton, toast } from '../components/misc.js';
import { weatherIcon } from '../icons.js';
import { LAYERS, layerColor, textOn, glyph, fmt, compass, timeAgo } from '../utils/weather.js';
import { hazardLabel } from '../utils/format.js';

const LEVEL_SYMBOL = { Moderate: '▲', High: '◆', Severe: '⬣' };

export async function render() {
  let layer = 'temperature', ov = null, ctl = null, alive = true, fseq = 0, ctrl = null, view3d = true, allLocs = [];
  const mapHost = h('div', { class: 'wmap__canvas' });
  const legend = h('div', { class: 'wmap__legend', 'aria-hidden': 'true' });
  const status = h('div', { class: 'card__sub', role: 'status', 'aria-live': 'polite' });
  const riskBox = h('section', { class: 'glass card', 'aria-live': 'polite' });
  const panel = h('aside', { class: 'wpanel', 'aria-label': 'Weather for the selected place', 'aria-live': 'polite' });

  const layerBtns = Object.entries(LAYERS).map(([k, l]) => h('button', { type: 'button', 'aria-pressed': String(k === layer), text: l.label, onClick: () => { layer = k; layerBtns.forEach((b, i) => b.setAttribute('aria-pressed', String(Object.keys(LAYERS)[i] === k))); paintLayer(); } }));
  const locBtn = h('button', { class: 'btn', type: 'button', onClick: useMyLocation, text: 'Use my location' });
  const refresh = h('button', { class: 'btn btn--ghost', type: 'button', onClick: () => { loadOverview(); loadPanel(); }, text: 'Refresh' });
  const viewBtns = [['3d', '3D relief'], ['flat', 'Flat map']].map(([k, label]) => h('button', { type: 'button', 'aria-pressed': String((k === '3d') === view3d), 'data-view': k, text: label, onClick: () => { view3d = k === '3d'; viewBtns.forEach((b) => b.setAttribute('aria-pressed', String((b.dataset.view === '3d') === view3d))); mountMap(); } }));
  const controls = h('div', { class: 'wmap__controls' }, h('div', { class: 'seg', role: 'group', 'aria-label': 'Map layer' }, layerBtns), h('div', { class: 'seg', role: 'group', 'aria-label': 'Map view' }, viewBtns), locBtn, refresh);

  const root = h('div', { class: 'page wpage' },
    h('div', { class: 'page-head' }, h('h1', { text: 'Weather map & forecast' }),
      h('p', { text: 'Current conditions across Indian states and UTs, plus a 7-day forecast for any place you pick. Forecast data: Open-Meteo. Not an official warning service.' })),
    h('div', { class: 'wlayout' }, h('section', { class: 'glass wmap', 'aria-label': 'Map' }, controls, mapHost, legend, status), panel));

  // ---- map layer
  function paintLayer() {
    if (!ctl) return;
    const L = LAYERS[layer];
    if (!ov) { ctl.setOverlay([]); return; }
    ctl.setOverlay(ov.places.map((p) => { const v = p[L.key]; const color = layerColor(layer, v); return { lat: p.lat, lon: p.lon, color, text: v == null ? '–' : fmt(v, '', layer === 'rain' ? 1 : 0), textColor: textOn(color), label: `${p.name}: ${fmt(v, ` ${L.unit}`, layer === 'rain' ? 1 : 0)}` }; }));
    mount(legend, h('span', { text: `${L.label} (${L.unit})` }), ...L.legend.map((v) => h('span', { class: 'swatch', style: { background: layerColor(layer, v) } }, h('b', { style: { color: textOn(layerColor(layer, v)) }, text: String(v) }))));
    status.textContent = ov.stale ? `Provider unavailable; showing saved data from ${timeAgo(ov.fetchedAt)}.` : `Updated ${timeAgo(ov.fetchedAt)}${ov.cached ? ' (cached)' : ''}. Numbers are shown on the map so colour is never the only signal.`;
  }
  async function loadOverview() {
    status.textContent = 'Loading current weather…';
    try { ov = await overview(); if (alive) paintLayer(); }
    catch (e) { if (alive) { ov = null; paintLayer(); status.textContent = `Couldn’t load map weather: ${e.message}`; } }
  }

  // ---- details panel
  const stat = (label, value) => h('div', { class: 'stat' }, h('dt', { text: label }), h('dd', { text: value }));
  function paintPanel(p, d, errMsg) {
    if (!p) return mount(panel, h('div', { class: 'glass card' }, h('h2', { text: 'Pick a place' }), h('p', { class: 'muted', text: 'Click the map, search for a state or district, or use your location.' })));
    if (errMsg) return mount(panel, h('div', { class: 'glass card', role: 'alert' }, h('h2', { text: p.name || 'Selected point' }), h('p', { class: 'muted', text: errMsg }), h('button', { class: 'btn', type: 'button', onClick: loadPanel, text: 'Try again' })));
    if (!d) return mount(panel, h('div', { class: 'glass card stack', role: 'status', 'aria-label': 'Loading forecast' }, skeleton('50%', 22), skeleton('100%', 70), skeleton('100%', 150)));
    const c = d.current;
    mount(panel,
      h('section', { class: 'glass card' },
        h('h2', { text: p.name || `${Number(p.lat).toFixed(2)}°N, ${Number(p.lon).toFixed(2)}°E` }),
        d.stale ? h('div', { class: 'form-note', text: `Weather provider is unavailable. Showing saved data from ${timeAgo(d.fetchedAt)}.` }) : null,
        h('div', { class: 'wnow' }, h('span', { class: 'wnow__icon', 'aria-hidden': 'true' }, weatherIcon(c.icon, 44)), h('div', {}, h('div', { class: 'wnow__temp', text: fmt(c.temperatureC, '°C') }), h('div', { class: 'card__sub', text: c.summary }))),
        h('dl', { class: 'stats' }, stat('Feels like', fmt(c.apparentTemperatureC, '°C')), stat('Humidity', fmt(c.humidityPct, '%')), stat('Wind', `${fmt(c.windSpeedKmh, ' km/h')} ${compass(c.windDirectionDeg)}`), stat('Gusts', fmt(c.windGustKmh, ' km/h')), stat('Rain now', fmt(c.precipitationMm, ' mm', 1)), stat('Pressure', fmt(c.pressureHpa, ' hPa'))),
        h('div', { class: 'card__sub', text: `Updated ${timeAgo(d.fetchedAt)} · ${d.source}` })),
      riskBox,
      h('section', { class: 'glass card' }, h('h2', { text: 'Heads-up (next 5 days)' }),
        d.alerts.length ? h('ul', { class: 'alerts' }, d.alerts.map((a) => h('li', {}, h('span', { class: `chip chip--${a.level.toLowerCase()}` }, h('span', { 'aria-hidden': 'true', text: LEVEL_SYMBOL[a.level] || '●' }), a.level), ' ', h('strong', { text: hazardLabel(a.hazard) }), h('div', { class: 'card__sub', text: `${a.date}: ${a.message}` }))))
          : h('p', { class: 'muted', text: 'No unusual heat, rain or wind in the forecast.' }),
        h('p', { class: 'card__sub', text: 'Indicative thresholds from the forecast, not official IMD warnings. Always check mausam.imd.gov.in and local authority alerts.' }),
        h('a', { class: 'btn', href: '#/checklists', text: 'Open checklists' })),
      h('section', { class: 'glass card' }, dailyChart(d.daily)),
      h('section', { class: 'glass card' }, hourlyChart(d.hourly)));
    announce(`Weather loaded for ${p.name || 'selected point'}`);
  }
  let aseq = 0, actrl = null;
  async function loadRisk(p) {
    actrl?.abort(); const my = ++aseq; actrl = new AbortController();
    mount(riskBox, h('h2', { text: 'Hazard risk' }), h('div', { class: 'stack', role: 'status', 'aria-label': 'Loading risk' }, skeleton(), skeleton('80%'), skeleton('60%')));
    try { const a = await analyze(p, actrl.signal); if (alive && my === aseq) { mount(riskBox, h('h2', { text: 'Hazard risk' }), riskPanel(a.analysis), explainPanel(() => p), h('a', { class: 'btn btn--primary', href: '#/checklists', text: 'Prepare: open checklists' })); setState({ analysis: a.analysis }); } }
    catch (e) { if (alive && my === aseq && e.name !== 'AbortError') mount(riskBox, h('h2', { text: 'Hazard risk' }), h('p', { class: 'muted', role: 'alert', text: e.status === 503 ? 'Risk analysis is unavailable right now. Weather and checklists still work.' : e.message })); }
  }
  async function loadPanel() {
    const p = getState().picked; ctrl?.abort();
    if (!p || !Number.isFinite(p.lat)) return paintPanel(null);
    const my = ++fseq; ctrl = new AbortController(); paintPanel(p, null); loadRisk(p);
    try { const d = await forecast(p.lat, p.lon, ctrl.signal); if (alive && my === fseq) paintPanel(p, d); }
    catch (e) { if (alive && my === fseq && e.name !== 'AbortError') paintPanel(p, null, e.message); }
  }

  function useMyLocation() {
    if (!navigator.geolocation) return toast('Your browser can’t share its location. Use the search box instead.', 'error');
    locBtn.disabled = true; locBtn.textContent = 'Locating…';
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      try {
        const [near] = await nearestLocation(coords.latitude, coords.longitude, 'district');
        setState({ picked: { kind: near.type, ...near, lat: near.lat, lon: near.lon } });
      } catch (e) { setState({ picked: { kind: 'point', lat: coords.latitude, lon: coords.longitude } }); toast(e.status === 404 ? 'You appear to be outside India; showing your exact point.' : 'Couldn’t match a district; showing your exact point.'); }
      locBtn.disabled = false; locBtn.textContent = 'Use my location';
    }, (err) => { locBtn.disabled = false; locBtn.textContent = 'Use my location'; toast(err.code === 1 ? 'Location permission was denied. Search for a place instead.' : 'Couldn’t get your location. Search for a place instead.', 'error'); }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  }

  const unsub = subscribe((s, patch) => { if ('picked' in patch) { ctl?.setPicked(s.picked); loadPanel(); } });
  const onPickMap = ({ lat, lon, item }) => setState({ picked: item ? { kind: item.type, ...item } : { kind: 'point', lat, lon } });
  function mountMap() {
    ctl?.destroy(); mapHost.replaceChildren();
    ctl = (view3d && createIndiaMap(mapHost, { locations: allLocs, onPick: onPickMap, onFail: () => { if (!alive) return; view3d = false; viewBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view !== '3d'))); mountMap(); toast('The 3D view isn’t available on this device, so the flat map is shown.'); } }))
      || createFlatMap(mapHost, { locations: allLocs, onPick: onPickMap });
    if (getState().picked) ctl.setPicked(getState().picked);
    paintLayer();
  }
  mountMap();
  paintPanel(getState().picked); loadOverview(); loadPanel();
  loadAllLocations().then(({ states, districts }) => { if (alive) { allLocs = [...states, ...districts].map((l) => ({ ...l, lat: latOf(l), lon: lonOf(l) })); ctl.setLocations(allLocs); } }).catch(() => {});

  return { el: root, destroy() { alive = false; ctrl?.abort(); actrl?.abort(); unsub(); ctl?.destroy(); } };
}
