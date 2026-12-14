import { pageHead, revealOnScroll } from '../animations/pageMotion.js';
import { icon } from '../icons.js';
import { h, mount, prefersReducedMotion } from '../utils/dom.js';
import { getState } from '../state/store.js';
import { progressSummary, activity } from '../services/checklists.js';
import { profile, setHome, removeLocation } from '../services/me.js';
import { loadAllLocations, lat as latOf, lon as lonOf } from '../services/locations.js';
import { forecast } from '../services/weather.js';
import { analyze } from '../services/analysis.js';
import { columnChart, lineChart, riskBars, countUp } from '../components/dashCharts.js';
import { levelChip } from '../components/risk.js';
import { dayLabel } from '../utils/weather.js';
import { ring, skeleton, toast, emptyState } from '../components/misc.js';
import { hazardLabel } from '../utils/format.js';
import { timeAgo } from '../utils/weather.js';

const locId = (l) => String(l?.id || l?._id || '');

export async function render() {
  const root = h('div', { class: 'page' });
  mount(root, h('div', { class: 'page-head' }, h('h1', { text: 'Your dashboard' })), h('div', { class: 'stack', role: 'status', 'aria-label': 'Loading dashboard' }, skeleton(), skeleton('80%'), skeleton('60%')));

  const [sum, acts, me, locs] = await Promise.all([
    progressSummary(), activity(8).catch(() => []), profile(), loadAllLocations().catch(() => ({ states: [], districts: [] })),
  ]);
  const name = me.name || getState().user?.name || 'there';

  const scoreCard = h('section', { class: 'glass card dash-score', 'aria-labelledby': 'dash-score-h' },
    h('h2', { id: 'dash-score-h', text: 'Preparedness score' }),
    h('div', { class: 'row dash-score__row' }, ring(sum.score, { size: 140 }),
      h('div', { class: 'stack' }, h('span', { class: 'dash-big', 'aria-hidden': 'true' }), h('strong', { class: 'dash-band', text: sum.band }),
        h('span', { class: 'card__sub', text: `${sum.completedItems} of ${sum.totalItems} items done` }),
        h('span', { class: 'card__sub', text: `Scored on: ${sum.basis}. Critical items count more than optional ones.` }))));

  const hazardCard = h('section', { class: 'glass card', 'aria-labelledby': 'dash-hz-h' }, h('h2', { id: 'dash-hz-h', text: 'Progress by hazard' }),
    h('ul', { class: 'dash-bars' }, sum.byHazard.map((x) => h('li', {},
      h('div', { class: 'row' }, h('a', { href: `#/checklists?hazard=${x.hazard}`, text: hazardLabel(x.hazard) }), h('span', { class: 'card__sub', text: `${x.completed}/${x.total}` }), h('strong', { text: `${x.percent}%` })),
      h('div', { class: 'meter', role: 'img', 'aria-label': `${hazardLabel(x.hazard)} ${x.percent} percent` }, h('i', { style: { width: `${x.percent}%`, background: 'var(--cyan)' } }))))));

  const next = sum.checklists.filter((c) => c.percentComplete < 100).sort((a, b) => a.percentComplete - b.percentComplete).slice(0, 3);
  const nextCard = h('section', { class: 'glass card', 'aria-labelledby': 'dash-next-h' }, h('h2', { id: 'dash-next-h', text: 'Suggested next steps' }),
    next.length ? h('ul', { class: 'stack' }, next.map((c) => h('li', {}, h('a', { href: `#/checklists?hazard=${c.hazard}`, text: c.title }), h('span', { class: 'card__sub', text: `  ${Math.round(c.percentComplete)}% done` }))))
      : emptyState('All caught up', 'Every checklist in your score is complete. Review them again each season.'));

  // places
  const homeId = locId(me.profile?.homeLocation);
  const all = [...locs.states, ...locs.districts];
  const homeSel = h('select', { id: 'home-loc', onChange: async (e) => {
    try { await setHome(e.target.value || null); toast('Home location saved', 'success'); } catch (er) { toast(er.message, 'error'); }
  } }, h('option', { value: '', text: 'Not set' }), all.map((l) => h('option', { value: locId(l), text: `${l.name}${l.type === 'district' && l.stateName ? `, ${l.stateName}` : ''}`, selected: locId(l) === homeId })));
  const saved = h('ul', { class: 'stack' });
  const paintSaved = (list) => mount(saved, ...(list.length ? list.map((s) => h('li', { class: 'row' },
    h('span', { text: s.label || s.location?.name || 'Place' }), h('span', { class: 'card__sub', text: s.location?.name && s.label ? s.location.name : '' }),
    h('button', { class: 'btn btn--ghost btn--danger', type: 'button', 'aria-label': `Remove ${s.label || s.location?.name}`, onClick: async () => {
      try { await removeLocation(locId(s.location)); paintSaved(list.filter((x) => x !== s)); toast('Removed', 'success'); } catch (er) { toast(er.message, 'error'); }
    }, text: 'Remove' }))) : [h('li', { class: 'card__sub', text: 'No saved places yet. Save places from the map to see them here.' })]));
  paintSaved(me.profile?.savedLocations || []);
  const placesCard = h('section', { class: 'glass card', 'aria-labelledby': 'dash-pl-h' }, h('h2', { id: 'dash-pl-h', text: 'Places' }),
    h('div', { class: 'field' }, h('label', { for: 'home-loc', text: 'Home location' }), homeSel, h('span', { class: 'field__hint', text: 'Your score focuses on the hazards that affect your home location.' })),
    h('h3', { text: 'Saved places' }), saved);

  const actCard = h('section', { class: 'glass card', 'aria-labelledby': 'dash-act-h' }, h('h2', { id: 'dash-act-h', text: 'Recent activity' }),
    acts.length ? h('ul', { class: 'stack' }, acts.map((a) => h('li', { class: 'row' }, h('span', { text: a.message }), h('span', { class: 'card__sub', text: timeAgo(a.createdAt) }))))
      : emptyState('Nothing yet', 'Tick off a checklist item and it will show up here.'));


  const reduced = prefersReducedMotion();
  const doneLists = sum.checklists.filter((c) => c.percentComplete >= 100).length;
  const savedCount = (me.profile?.savedLocations || []).length;
  const kpi = (v, label, ic) => h('div', { class: 'glass kpi' }, h('span', { class: 'kpi__ic', 'aria-hidden': 'true' }, icon(ic, 20)), h('b', { class: 'kpi__v', text: String(v) }), h('span', { class: 'card__sub', text: label }));
  const kpis = h('div', { class: 'dash-kpis' }, kpi(`${sum.completedItems}/${sum.totalItems}`, 'items done', 'check'), kpi(`${doneLists}/${sum.checklists.length}`, 'checklists complete', 'list'), kpi(savedCount, 'saved places', 'pin'));
  const rings = h('section', { class: 'glass card', 'aria-labelledby': 'dash-rg-h' }, h('h2', { id: 'dash-rg-h', text: 'Readiness by hazard' }),
    h('div', { class: 'dash-rings' }, sum.byHazard.map((x) => h('a', { class: 'dash-ringlink', href: `#/checklists?hazard=${x.hazard}` }, ring(x.percent, { size: 78, label: '' }), h('span', { class: 'card__sub', text: hazardLabel(x.hazard) })))));

  // ---- live weather + risk for a chosen place
  const wxSlot = h('div', { class: 'dash-wx' });
  const placeOpts = [];
  const home = all.find((l) => locId(l) === homeId); if (home) placeOpts.push({ key: 'home', label: `Home: ${home.name}`, lat: latOf(home), lon: lonOf(home), name: home.name, code: home.code });
  for (const sv of me.profile?.savedLocations || []) { const l = sv.location; if (l && Number.isFinite(latOf(l))) placeOpts.push({ key: locId(l), label: sv.label || l.name, lat: latOf(l), lon: lonOf(l), name: l.name, code: l.code }); }
  const ctl = { abort: () => {} }; let wseq = 0, alive = true;
  async function loadWx(pl) {
    ctl.abort(); const ac = new AbortController(); ctl.abort = () => ac.abort(); const my = ++wseq;
    mount(wxSlot, h('div', { class: 'dash-wxgrid', 'aria-busy': 'true' }, [0, 1, 2, 3].map(() => h('div', { class: 'glass card' }, skeleton('40%'), skeleton('100%', 90), skeleton('70%')))));
    const [fc, an] = await Promise.allSettled([forecast(pl.lat, pl.lon, ac.signal), analyze(pl, ac.signal)]);
    if (!alive || my !== wseq) return;
    const card = (id, title, ...body) => h('section', { class: 'glass card', 'aria-labelledby': id }, h('h2', { id, text: title }), ...body);
    const fail = (t) => h('p', { class: 'muted', role: 'alert', text: t });
    const f = fc.status === 'fulfilled' ? fc.value : null, a = an.status === 'fulfilled' ? an.value.analysis : null;
    const days = (f?.daily || []).slice(0, 7), hours = (f?.hourly || []).slice(0, 48);
    mount(wxSlot, h('div', { class: 'dash-wxgrid' },
      card('dwx-risk', `Hazard risk · ${pl.name}`, a ? h('div', {}, riskBars(a.hazards.map((x) => ({ label: hazardLabel(x.hazard), score: x.score, level: x.level }))), h('p', { class: 'card__sub', text: `Model estimate for ${a.validFor}, trained on simulated data. Not an official warning.` })) : fail('Risk analysis is unavailable right now.')),
      card('dwx-rain', 'Rainfall, next 7 days', f ? columnChart(days.map((d) => ({ label: dayLabel(d.date).split(',')[0].slice(0, 3), value: Math.round((d.precipitationMm || 0) * 10) / 10 })), { unit: ' mm', ariaLabel: 'Daily rainfall in millimetres' }) : fail('Weather is unavailable right now.')),
      card('dwx-temp', 'Temperature, next 48 hours', hours.length > 1 ? lineChart(hours.map((x) => Math.round(x.temperatureC)), { unit: '°', labels: { 0: 'Now', [Math.floor(hours.length / 2)]: '+24h', [hours.length - 1]: '+48h' }, ariaLabel: 'Hourly temperature in degrees Celsius' }) : fail('Weather is unavailable right now.')),
      card('dwx-al', 'Alerts', (f?.alerts || []).length ? h('ul', { class: 'stack' }, f.alerts.map((x) => h('li', {}, levelChip(x.level), ` ${x.message}`))) : h('p', { class: 'muted', text: f ? 'No alerts for this place in the next few days.' : 'Alerts unavailable.' }), h('a', { class: 'btn btn--ghost', href: '#/locations', text: 'Explore more places' }))));
  }
  const placeSel = h('select', { id: 'dash-place', 'aria-label': 'Place for weather and risk', onChange: (e) => loadWx(placeOpts[Number(e.target.value)]) }, placeOpts.map((o, i) => h('option', { value: String(i), text: o.label })));
  const wxHead = h('div', { class: 'row dash-wxhead' }, h('h2', { class: 'dash-h2', text: 'Weather & risk' }), placeOpts.length ? placeSel : null);
  if (placeOpts.length) loadWx(placeOpts[0]);
  else mount(wxSlot, h('div', { class: 'glass card' }, emptyState('Choose a place', 'Set a home location or save a place and its live weather and hazard risk will appear here.', h('a', { class: 'btn btn--primary', href: '#/locations', text: 'Browse locations' }))));

  mount(root, pageHead('DASHBOARD // OPERATOR STATUS', `Hello, ${name}`, 'Your preparedness at a glance.'),
    h('div', { class: 'dash-top' }, scoreCard, h('div', { class: 'stack' }, kpis, rings)), wxHead, wxSlot,
    h('div', { class: 'grid dash-grid' }, hazardCard, nextCard, placesCard, actCard));
  countUp(root.querySelector('.dash-big'), sum.score, { reduced, suffix: '%' });
  const offRv = revealOnScroll(root, '.dash-top .glass, .dash-grid > .glass, .dash-top .stack > *');
  return { el: root, destroy() { alive = false; ctl.abort(); offRv(); } };
}
