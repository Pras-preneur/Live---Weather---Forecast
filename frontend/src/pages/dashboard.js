import { h, mount } from '../utils/dom.js';
import { getState } from '../state/store.js';
import { progressSummary, activity } from '../services/checklists.js';
import { profile, setHome, removeLocation } from '../services/me.js';
import { loadAllLocations } from '../services/locations.js';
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
    h('div', { class: 'row' }, ring(sum.score, { size: 120 }),
      h('div', { class: 'stack' }, h('strong', { class: 'dash-band', text: sum.band }),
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

  mount(root, h('div', { class: 'page-head' }, h('h1', { text: `Hello, ${name}` }), h('p', { text: 'Your preparedness at a glance.' })),
    h('div', { class: 'grid dash-grid' }, scoreCard, hazardCard, nextCard, placesCard, actCard));
  return root;
}
