import { h, mount, announce } from '../utils/dom.js';
import { getState } from '../state/store.js';
import { listChecklists, myProgress, setItem } from '../services/checklists.js';
import { API_BASE_FOR_LINKS } from '../services/links.js';
import { skeleton, toast, ring, riskChip, emptyState } from '../components/misc.js';
import { hazardLabel, titleCase } from '../utils/format.js';

const PHASE = { before: 'Before', during: 'During', after: 'After' };
const PHASE_HI = { before: 'पहले', during: 'दौरान', after: 'बाद में' };
const FORMATS = ['md', 'txt', 'csv', 'json'];

/** Risk query for ordering, from the latest analysis done on the map page (if any). */
function riskParam() {
  const a = getState().analysis;
  if (!a?.hazards?.length) return undefined;
  return a.hazards.map((x) => `${x.hazard}:${x.level}`).join(',');
}

export async function render() {
  const user = getState().user;
  const root = h('div', { class: 'page' });
  const local = new Map(); // checklistId -> Set(keys) (signed-out, this visit only)
  const done = new Map(); // checklistId -> Set(keys)
  let lang = (() => { try { return localStorage.getItem('wip.lang') === 'hi' ? 'hi' : 'en'; } catch { return 'en'; } })();
  let groups = [];
  const opened = new Set(); // hazards the reader has opened; survives a language change

  const t = (en, hi) => (lang === 'hi' ? hi : en);

  const langSel = h('select', { id: 'cl-lang', 'aria-label': 'Language', onChange: (e) => { lang = e.target.value; try { localStorage.setItem('wip.lang', lang); } catch { /* not remembered */ } paint(); } },
    h('option', { value: 'en', text: 'English', selected: lang === 'en' }), h('option', { value: 'hi', text: 'हिन्दी', selected: lang === 'hi' }));

  function pctOf(c) {
    const items = c.items.filter((i) => i.isActive !== false);
    const s = done.get(String(c._id)) || new Set();
    return items.length ? (items.filter((i) => s.has(i.key)).length / items.length) * 100 : 0;
  }
  const hazardPct = (g) => {
    const items = g.checklists.flatMap((c) => c.items.map((i) => [String(c._id), i.key]));
    return items.length ? (items.filter(([id, k]) => done.get(id)?.has(k)).length / items.length) * 100 : 0;
  };

  async function toggle(c, item, input, row) {
    const id = String(c._id); const set = done.get(id) || new Set(); done.set(id, set);
    const want = input.checked;
    want ? set.add(item.key) : set.delete(item.key);
    paintProgress(c);
    if (!user) return;
    input.disabled = true;
    try { await setItem(id, item.key, want); announce(`${want ? 'Checked' : 'Unchecked'}: ${item.text}`); }
    catch (e) {
      want ? set.delete(item.key) : set.add(item.key); input.checked = !want; paintProgress(c);
      toast(e.status === 401 ? 'Please sign in again to save progress.' : `Couldn’t save: ${e.message}`, 'error');
    } finally { input.disabled = false; }
  }

  const ringHosts = new Map(); // hazard -> el
  const phaseHosts = new Map(); // checklistId -> el
  function paintProgress(c) {
    const g = groups.find((x) => x.hazard === c.hazard);
    const ph = phaseHosts.get(String(c._id)); if (ph) ph.textContent = `${Math.round(pctOf(c))}%`;
    const host = ringHosts.get(c.hazard); if (host && g) mount(host, ring(hazardPct(g), { size: 64 }));
  }

  function itemRow(c, item) {
    const id = `i-${c._id}-${item.key}`;
    const input = h('input', { type: 'checkbox', id, checked: (done.get(String(c._id)) || new Set()).has(item.key) });
    const row = h('li', { class: `cl-item${item.recommended ? ' cl-item--rec' : ''}` });
    input.addEventListener('change', () => toggle(c, item, input, row));
    const text = lang === 'hi' && item.textHi ? item.textHi : item.text;
    row.append(input, h('label', { for: id }, h('span', { lang: lang === 'hi' && item.textHi ? 'hi' : 'en', text }),
      h('span', { class: 'cl-tags' },
        item.recommended ? h('span', { class: 'chip chip--high' }, h('span', { 'aria-hidden': 'true', text: '!' }), t('Do first', 'पहले करें')) : null,
        h('span', { class: `chip cl-pri cl-pri--${item.priority}`, text: titleCase(item.priority) }))));
    return row;
  }

  function hazardCard(g) {
    const act = g.urgency === 'act_now';
    const rh = h('div', { class: 'cl-ring' }); ringHosts.set(g.hazard, rh); mount(rh, ring(hazardPct(g), { size: 64 }));
    return h('details', { class: 'glass cl-hazard', open: opened.has(g.hazard), id: `hz-${g.hazard}`, onToggle: (e) => { if (e.target.open) opened.add(g.hazard); else opened.delete(g.hazard); } },
      h('summary', {}, rh,
        h('div', { class: 'cl-head' }, h('h2', { text: hazardLabel(g.hazard) }), h('div', { class: 'row' }, riskChip(g.level), act ? h('strong', { class: 'cl-act', text: t('Act now: start with the items marked “Do first”.', 'अभी कदम उठाएँ: “पहले करें” वाले काम से शुरू करें।') }) : null))),
      h('div', { class: 'cl-body' },
        g.checklists.map((c) => {
          const pct = h('span', { class: 'cl-pct', text: `${Math.round(pctOf(c))}%` }); phaseHosts.set(String(c._id), pct);
          return h('section', { class: 'cl-phase', 'aria-labelledby': `h-${c._id}` },
            h('h3', { id: `h-${c._id}` }, lang === 'hi' ? PHASE_HI[c.phase] : PHASE[c.phase], ' ', h('small', { class: 'muted' }, t('done: ', 'पूर्ण: '), pct)),
            c.description ? h('p', { class: 'card__sub', text: c.description }) : null,
            h('ul', { class: 'cl-list' }, c.items.filter((i) => i.isActive !== false).map((i) => itemRow(c, i))));
        }),
        h('div', { class: 'row cl-export' }, h('span', { class: 'card__sub', text: t('Export:', 'डाउनलोड:') }),
          FORMATS.map((f) => h('a', { class: 'btn btn--ghost', href: `${API_BASE_FOR_LINKS}/checklists/${g.hazard}/export?format=${f}&lang=${lang}`, target: '_blank', rel: 'noopener noreferrer' }, `.${f}`, h('span', { class: 'sr-only', text: ` ${hazardLabel(g.hazard)} checklist` }))))));
  }

  function paint() {
    ringHosts.clear(); phaseHosts.clear();
    const risk = riskParam();
    mount(root,
      h('div', { class: 'page-head' }, h('h1', { text: t('Preparedness checklists', 'तैयारी चेकलिस्ट') }),
        h('p', { text: risk ? t('Ordered by the latest risk estimate for the place you looked at on the map.', 'मानचित्र पर देखे गए स्थान के ताज़ा जोखिम के अनुसार क्रमबद्ध।') : t('Pick a place on the map to order these by your local risk. Until then they are listed alphabetically.', 'स्थानीय जोखिम के अनुसार क्रम पाने के लिए मानचित्र पर स्थान चुनें।') })),
      h('div', { class: 'filters' }, h('div', { class: 'field' }, h('label', { for: 'cl-lang', text: t('Language', 'भाषा') }), langSel),
        user ? null : h('p', { class: 'chip chip--warn', role: 'note' }, h('a', { href: '#/login', text: t('Sign in', 'साइन इन करें') }), ' ', t('to save your progress. Ticks below are kept only until you leave this page.', 'ताकि प्रगति सहेजी जाए। अभी की टिक इस पेज तक ही रहेंगी।'))),
      groups.length ? h('div', { class: 'stack' }, groups.map(hazardCard)) : h('div', { class: 'glass' }, emptyState('No checklists yet', 'Checklists will appear here once they are published.')),
      h('p', { class: 'card__sub', text: 'Advisory information only. Always follow official IMD / NDMA / local authority warnings.' }));
    langSel.value = lang;
  }

  mount(root, h('div', { class: 'page-head' }, h('h1', { text: 'Preparedness checklists' })), h('div', { class: 'stack', role: 'status', 'aria-label': 'Loading checklists' }, skeleton(), skeleton('80%'), skeleton('60%')));
  const [g, p] = await Promise.all([listChecklists(riskParam()), user ? myProgress().catch(() => []) : []]);
  groups = g;
  for (const row of p) done.set(String(row.checklistId), new Set(row.completedItemKeys));
  paint();
  const want = new URLSearchParams(location.hash.split('?')[1] || '').get('hazard');
  if (want) document.getElementById(`hz-${want}`)?.setAttribute('open', '');
  return root;
}
