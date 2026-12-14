import { h, mount, debounce } from '../utils/dom.js';
import { listResources, listCategories } from '../services/resources.js';
import { skeleton, emptyState } from '../components/misc.js';
import { HAZARDS, hazardLabel, titleCase } from '../utils/format.js';
import { icon } from '../icons.js';
import { getLang, setLang, tr } from '../utils/lang.js';
import { navigate } from '../router.js';

const CALL_HI = { 112: 'आपातकालीन सेवा (हर आपात स्थिति)', 1078: 'NDMA आपदा हेल्पलाइन', 1070: 'राज्य आपातकालीन संचालन केंद्र', 1077: 'ज़िला आपातकालीन संचालन केंद्र', 108: 'एम्बुलेंस', 101: 'अग्निशमन सेवा' };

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

/** Compact tap-to-call row for anything with a phone number. */
function callRow(r) {
  return h('a', { class: 'glass call', href: telHref(r.phone), 'aria-label': `Call ${r.title} on ${r.phone}` },
    h('strong', { class: 'call__num', text: r.phone }), h('span', { class: 'call__name', text: getLang() === 'hi' && CALL_HI[r.phone] ? CALL_HI[r.phone] : r.title }),
    r.verified ? null : h('span', { class: 'chip chip--warn', text: 'Not yet verified' }), icon('phone', 18));
}

/** Phone numbers first, then agencies and websites. */
function sections(data) {
  const calls = data.filter((r) => r.phone), sites = data.filter((r) => !r.phone);
  return [
    calls.length ? h('div', { class: 'calls' }, calls.map(callRow)) : null,
    sites.length ? h('h2', { class: 'res-h', text: tr('Agencies and websites', 'एजेंसियाँ और वेबसाइट') }) : null,
    sites.length ? h('div', { class: 'grid grid--auto' }, sites.map(card)) : null,
  ].filter(Boolean);
}

export async function render() {
  const results = h('div', { class: 'stack', 'aria-live': 'polite' });
  const state = { q: '', category: '', hazard: '' };
  const sel = (id, label, opts, key) => {
    const s = h('select', { id, onChange: (e) => { state[key] = e.target.value; load(); } }, h('option', { value: '', text: tr('All', 'सभी') }), opts.map(([v, t]) => h('option', { value: v, text: t })));
    return h('div', { class: 'field' }, h('label', { for: id, text: label }), s);
  };
  const q = h('input', { id: 'rq', type: 'search', placeholder: tr('e.g. NDMA, helpline', 'जैसे NDMA, हेल्पलाइन'), onInput: debounce((e) => { state.q = e.target.value.trim(); load(); }, 300) });
  const catSel = sel('rc', tr('Category', 'श्रेणी'), [], 'category');
  const filters = h('div', { class: 'filters' }, h('div', { class: 'field' }, h('label', { for: 'rq', text: tr('Search', 'खोजें') }), q), catSel, sel('rh', tr('Hazard', 'खतरा'), HAZARDS.map((x) => [x, hazardLabel(x)]), 'hazard'));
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
      mount(results, ...(data.length ? sections(data) : [h('div', { class: 'glass' }, emptyState('No resources match', 'Try clearing a filter or searching a different word.'))]));
    } catch (e) {
      if (my !== seq) return;
      mount(results, h('div', { class: 'glass', style: { gridColumn: '1/-1' }, role: 'alert' }, emptyState('Couldn’t load resources', e.message, h('button', { class: 'btn', type: 'button', onClick: load, text: 'Retry' }))));
    }
  }
  load();
  return h('div', { class: 'page' },
    h('div', { class: 'page-head' }, h('h1', { text: tr('Emergency resources', 'आपातकालीन संसाधन') }),
      h('button', { class: 'btn quick__lang', type: 'button', lang: getLang() === 'hi' ? 'en' : 'hi', text: tr('हिन्दी', 'English'), onClick: () => { setLang(getLang() === 'hi' ? 'en' : 'hi'); navigate('/resources'); } }),
      h('p', { text: tr('Official helplines and agencies. In an emergency call 112 (India’s single emergency number) – NDMA control room: 1078. Only entries we have checked are marked Verified.', 'आधिकारिक हेल्पलाइन और एजेंसियाँ। आपात स्थिति में 112 पर कॉल करें – NDMA नियंत्रण कक्ष: 1078. जिन प्रविष्टियों की हमने जाँच की है, केवल उन पर Verified लिखा है।') })),
    filters, results);
}
