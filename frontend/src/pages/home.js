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
import { createZigEarth } from '../components/zigEarth.js';
import { listChecklists } from '../services/checklists.js';
import { getLang, setLang, tr } from '../utils/lang.js';

const TIPS = [
  'In any emergency call 112 – India’s single emergency number.',
  'NDMA national control room helpline: 1078.',
  'Keep an emergency kit ready: water, torch, power bank, first-aid, documents in a waterproof bag.',
  'Know your nearest shelter and evacuation route before a storm is forecast.',
  'Never walk or drive through flood water – 15 cm can knock you down.',
  'Heatwave: drink water often, avoid the midday sun, check on elderly neighbours.',
];

const PLACE_KEY = 'wip.place';
const savedPlace = () => { try { const p = JSON.parse(localStorage.getItem(PLACE_KEY)); return p && Number.isFinite(p.lat) && Number.isFinite(p.lon) ? p : null; } catch { return null; } };
/** Kept on this device only. A GPS point is rounded to about 1 km. */
function rememberPlace(p) {
  if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) return;
  const { kind, type, code, name, stateName } = p;
  try { localStorage.setItem(PLACE_KEY, JSON.stringify({ kind, type, code, name, stateName, lat: Number(p.lat.toFixed(2)), lon: Number(p.lon.toFixed(2)) })); } catch { /* not remembered */ }
}
const LEVEL_HI = { low: 'कम', moderate: 'मध्यम', high: 'अधिक', severe: 'गंभीर' };
const HAZARD_HI = { flood: 'बाढ़', heatwave: 'लू', cyclone: 'चक्रवात', drought: 'सूखा', heavy_rainfall: 'भारी बारिश', landslide: 'भूस्खलन' };
const rank = (i) => (i.recommended ? 0 : 10) + ({ critical: 1, high: 2, medium: 3, low: 4 }[i.priority] ?? 5);

/** The three most important actions for one hazard: what to do now if risk is high, otherwise how to get ready. */
async function nextSteps(hazard, level) {
  const groups = await listChecklists(`${hazard}:${level}`);
  const group = groups.find((g) => g.hazard === hazard);
  if (!group) return null;
  const phase = level === 'High' || level === 'Severe' ? 'during' : 'before';
  const list = group.checklists.find((c) => c.phase === phase) || group.checklists[0];
  const items = (list?.items || []).filter((i) => i.isActive !== false).sort((a, b) => rank(a) - rank(b)).slice(0, 3);
  if (!items.length) return null;
  const name = tr(hazardLabel(hazard), HAZARD_HI[hazard] || hazardLabel(hazard));
  return h('div', { class: 'quick__steps' },
    h('h3', { text: phase === 'during' ? tr(`What to do now: ${name}`, `अभी क्या करें: ${name}`) : tr(`Get ready: ${name}`, `तैयारी करें: ${name}`) }),
    h('ol', {}, items.map((i) => h('li', { text: getLang() === 'hi' && i.textHi ? i.textHi : i.text }))),
    h('a', { href: `#/checklists?hazard=${hazard}`, text: tr('See the full checklist', 'पूरी चेकलिस्ट देखें') }));
}

/** Send the result to family: the phone's share sheet where there is one, plus WhatsApp and SMS links. */
function shareRow(text) {
  const enc = encodeURIComponent(text);
  return h('div', { class: 'row quick__share' },
    navigator.share ? h('button', { class: 'btn', type: 'button', text: tr('Share', 'साझा करें'), onClick: () => navigator.share({ text }).catch(() => {}) }) : null,
    h('a', { class: 'btn', href: `https://wa.me/?text=${enc}`, target: '_blank', rel: 'noopener noreferrer', text: 'WhatsApp' }),
    h('a', { class: 'btn', href: `sms:?&body=${enc}`, text: 'SMS' }));
}

export async function render({ navigate }) {
  if (!getState().picked) { const p = savedPlace(); if (p) setState({ picked: p }); }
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
  const zig = createZigEarth(more.sections, { fadeIn: true });
  // ----- quick check: helplines, location and risk before any of the visuals
  const quickStatus = h('p', { class: 'card__sub', 'aria-live': 'polite', text: tr('Use your location, or pick a state.', 'अपना स्थान इस्तेमाल करें, या राज्य चुनें।') });
  const quickRisk = h('div', { 'aria-live': 'polite' });
  const quickSel = h('select', { class: 'quick__select', 'aria-label': 'State or union territory' }, h('option', { value: '', text: tr('Pick a state…', 'राज्य चुनें…') }));
  quickSel.addEventListener('change', () => { const s = states.find((x) => x.code === quickSel.value); if (s) setState({ picked: { kind: s.type, ...s } }); });
  const locate = () => {
    if (!navigator.geolocation) return void (quickStatus.textContent = tr('Location is not available here. Pick a state instead.', 'यहाँ स्थान उपलब्ध नहीं है। राज्य चुनें।'));
    quickStatus.textContent = tr('Finding your location…', 'आपका स्थान खोजा जा रहा है…');
    navigator.geolocation.getCurrentPosition(
      (pos) => { if (alive) setState({ picked: { kind: 'point', lat: pos.coords.latitude, lon: pos.coords.longitude } }); },
      () => { quickStatus.textContent = tr('Couldn’t get your location. Pick a state instead.', 'आपका स्थान नहीं मिला। राज्य चुनें।'); },
      { timeout: 10000 });
  };
  const quick = h('section', { class: 'glass quick', 'aria-labelledby': 'quick-h' },
    h('div', { class: 'quick__head' }, h('h2', { id: 'quick-h', text: tr('Risk and alerts near you', 'आपके आसपास जोखिम और चेतावनी') }),
      h('button', { class: 'btn quick__lang', type: 'button', lang: getLang() === 'hi' ? 'en' : 'hi', text: tr('हिन्दी', 'English'), onClick: () => { setLang(getLang() === 'hi' ? 'en' : 'hi'); navigate('/'); } })),
    h('div', { class: 'row' }, h('a', { class: 'btn btn--sos', href: 'tel:112', text: tr('Emergency 112', 'आपातकाल 112') }), h('a', { class: 'btn', href: 'tel:1078', text: 'NDMA 1078' }),
      h('button', { class: 'btn', type: 'button', onClick: locate, text: tr('Use my location', 'मेरा स्थान') }), quickSel,
      h('a', { class: 'btn', href: '#/checklists', text: tr('Checklists', 'चेकलिस्ट') }), h('a', { class: 'btn', href: '#/resources', text: tr('Helplines', 'हेल्पलाइन') })),
    quickStatus, quickRisk,
    h('p', { class: 'card__sub', text: tr('Advisory only. Always follow official IMD / NDMA / local authority warnings.', 'केवल सलाह के लिए। हमेशा IMD / NDMA / स्थानीय प्रशासन की आधिकारिक चेतावनी मानें।') }));
  const showQuick = (a, place) => {
    const where = a.location?.name || place.name || 'your location';
    const level = a.analysis.overall.level;
    quickStatus.textContent = '';
    const alerts = (a.weather?.alerts || []).slice(0, 3);
    const hazard = a.analysis.overall.hazard;
    const time = new Date().toLocaleTimeString(getLang() === 'hi' ? 'hi-IN' : 'en-IN', { hour: 'numeric', minute: '2-digit' });
    const near = where.startsWith('Near ');
    const headline = tr(`${level} risk ${near ? '' : 'in '}${where}`, `${where}: ${LEVEL_HI[level.toLowerCase()] || level} जोखिम`);
    const steps = h('div');
    mount(quickRisk,
      h('p', { class: `quick__level quick__level--${level.toLowerCase()}`, text: headline }),
      h('p', { class: 'card__sub quick__time' }, tr(`Checked at ${time}`, `${time} पर जाँचा गया`), ' · ',
        h('button', { class: 'quick__forget', type: 'button', text: tr('Forget my place', 'मेरा स्थान हटाएँ'), onClick: () => { try { localStorage.removeItem(PLACE_KEY); } catch { /* nothing saved */ } setState({ picked: null }); quickSel.value = ''; mount(quickRisk); quickStatus.textContent = tr('Saved place removed.', 'सहेजा गया स्थान हटा दिया गया।'); } })),
      h('ul', { class: 'quick__alerts' }, alerts.length ? alerts.map((x) => h('li', { text: `${x.date}: ${x.message}` })) : h('li', { text: tr('No heat, rain or wind thresholds crossed in the forecast.', 'पूर्वानुमान में गर्मी, बारिश या हवा की कोई सीमा पार नहीं हुई।') })),
      steps,
      shareRow(`${headline} (${tr('estimate, checked at', 'अनुमान, समय')} ${time}). ${tr('Emergency 112, NDMA 1078. Not an official warning.', 'आपातकाल 112, NDMA 1078. यह आधिकारिक चेतावनी नहीं है।')}`),
      riskPanel(a.analysis, { compact: true }));
    if (hazard) nextSteps(hazard, level).then((el) => { if (alive && el && steps.isConnected) mount(steps, el); }).catch(() => { /* the risk result still stands on its own */ });
  };
  const page = h('div', { class: 'home' }, quick, zig.el, hero.el, stage, more.el);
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
    mount(quickRisk);
    if (!p || !Number.isFinite(p.lat)) return mount(riskSlot);
    rememberPlace(p);
    quickStatus.textContent = tr('Checking risk…', 'जोखिम जाँचा जा रहा है…');
    actrl = new AbortController();
    mount(riskSlot, h('div', { class: 'stack', role: 'status', 'aria-label': 'Loading risk' }, skeleton('40%'), skeleton(), skeleton('70%')));
    try { const a = await analyze(p, actrl.signal); if (alive && my === aseq) mount(riskSlot, h('h3', { class: 'card__sub', text: 'Top risks (next 5 days)' }), riskPanel(a.analysis, { compact: true })); if (alive && my === aseq) { showQuick(a, p); setState({ analysis: a.analysis }); } }
    catch (e) { if (alive && my === aseq && e.name !== 'AbortError') quickStatus.textContent = tr('Risk analysis is unavailable. Call 112 in an emergency.', 'जोखिम विश्लेषण अभी उपलब्ध नहीं है। आपात स्थिति में 112 पर कॉल करें।');
      if (alive && my === aseq && e.name !== 'AbortError') mount(riskSlot, h('p', { class: 'card__sub', text: e.status === 503 ? 'Risk analysis is unavailable right now.' : 'Couldn’t analyse this place.' })); }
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
    quickSel.append(...states.slice().sort((a, b) => a.name.localeCompare(b.name)).map((s) => h('option', { value: s.code, text: s.name })));
    if (getState().picked?.code) quickSel.value = getState().picked.code;
    ctl?.setLocations(locations); paintCards();
  }).catch(() => { if (alive) note.textContent = 'Couldn’t load places – check your connection and refresh.'; });

  hero.start(); more.start(); zig.start();
  if (getState().picked) { loadWeather(); loadRisk(); } // coming back to Home with a place already chosen
  { const pk = getState().picked; if (pk?.from === 'search' && Date.now() - (pk.at || 0) < 4000) setTimeout(() => alive && hero.scrollToEarth(), 350); }
  return { el: page, destroy() { alive = false; hero.destroy(); more.destroy(); zig.destroy(); actrl?.abort(); clearInterval(tipTimer); unsub(); ctl?.destroy(); } };
}
