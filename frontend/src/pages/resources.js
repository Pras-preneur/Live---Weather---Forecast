import { h, mount, debounce } from '../utils/dom.js';
import { listResources, listCategories } from '../services/resources.js';
import { skeleton, emptyState } from '../components/misc.js';
import { HAZARDS, hazardLabel, titleCase } from '../utils/format.js';
import { icon } from '../icons.js';

const safeHref = (u) => (/^https:\/\//i.test(u || '') ? u : null);
const telHref = (p) => `tel:${String(p).replace(/[^\d+]/g, '')}`;

function card(r) {
  const href = safeHref(r.url);
  return h('article', { class: 'glass res-card' },
    h('div', { class: 'res-meta' }, h('span', { class: 'chip', text: titleCase(r.category) }),
      r.verified ? h('span', { class: 'chip chip--ok' }, h('span', { 'aria-hidden': 'true', text: '✓' }), 'Verified') : h('span', { class: 'chip chip--warn' }, h('span', { 'aria-hidden': 'true', text: '!' }), 'Not yet verified')),
    h('h3', { text: r.title }), r.organization ? h('div', { class: 'card__sub', text: r.organization }) : null,
    r.description ? h('p', { class: 'muted', text: r.description }) : null,
    h('div', { class: 'row' },
      r.phone ? h('a', { class: 'btn btn--primary', href: telHref(r.phone), 'aria-label': `Call ${r.title} on ${r.phone}` }, icon('phone', 16), r.phone) : null,
      href ? h('a', { class: 'btn', href, target: '_blank', rel: 'noopener noreferrer' }, 'Official site', h('span', { class: 'sr-only', text: ' (opens in a new tab)' })) : null),
    r.lastVerifiedAt ? h('div', { class: 'card__sub', text: `Marked verified ${new Date(r.lastVerifiedAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}` }) : null);
}

export async function render() {
  const results = h('div', { class: 'grid grid--auto', 'aria-live': 'polite' });
  const state = { q: '', category: '', hazard: '' };
  const sel = (id, label, opts, key) => {
    const s = h('select', { id, onChange: (e) => { state[key] = e.target.value; load(); } }, h('option', { value: '', text: 'All' }), opts.map(([v, t]) => h('option', { value: v, text: t })));
    return h('div', { class: 'field' }, h('label', { for: id, text: label }), s);
  };
  const q = h('input', { id: 'rq', type: 'search', placeholder: 'e.g. NDMA, helpline', onInput: debounce((e) => { state.q = e.target.value.trim(); load(); }, 300) });
  const catSel = sel('rc', 'Category', [], 'category');
  const filters = h('div', { class: 'filters' }, h('div', { class: 'field' }, h('label', { for: 'rq', text: 'Search' }), q), catSel, sel('rh', 'Hazard', HAZARDS.map((x) => [x, hazardLabel(x)]), 'hazard'));
  listCategories().then((cats) => {
    const s = catSel.querySelector('select');
    for (const c of cats) s.append(h('option', { value: c.key, text: c.label || titleCase(c.key) }));
  }).catch(() => {});

  let seq = 0;
  async function load() {
    const my = ++seq;
    mount(results, ...Array.from({ length: 6 }, () => h('div', { class: 'glass res-card' }, skeleton('40%'), skeleton('80%', 20), skeleton('100%'), skeleton('60%'))));
    try {
      const data = await listResources({ q: state.q, category: state.category, hazard: state.hazard, limit: 100 });
      if (my !== seq) return;
      mount(results, ...(data.length ? data.map(card) : [h('div', { class: 'glass', style: { gridColumn: '1/-1' } }, emptyState('No resources match', 'Try clearing a filter or searching a different word.'))]));
    } catch (e) {
      if (my !== seq) return;
      mount(results, h('div', { class: 'glass', style: { gridColumn: '1/-1' }, role: 'alert' }, emptyState('Couldn’t load resources', e.message, h('button', { class: 'btn', type: 'button', onClick: load, text: 'Retry' }))));
    }
  }
  load();
  return h('div', { class: 'page' },
    h('div', { class: 'page-head' }, h('h1', { text: 'Emergency resources' }),
      h('p', { text: 'Official helplines and agencies. In an emergency call 112 (India’s single emergency number) – NDMA control room: 1078. Only entries we have checked are marked Verified.' })),
    filters, results);
}
