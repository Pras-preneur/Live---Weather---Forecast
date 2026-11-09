import { h, mount, announce } from '../utils/dom.js';
import { explain } from '../services/analysis.js';
import { skeleton } from './misc.js';

const DISCLAIMER = 'Advisory information only. Always follow official IMD / NDMA / local authority warnings.';

function list(title, items) {
  return h('section', { class: 'explain__sec' }, h('h3', { text: title }), h('ul', { class: 'explain__list' }, items.map((t) => h('li', { text: t }))));
}

/** On-demand "Explain in plain language" panel. getPlace() returns the currently picked place. */
export function explainPanel(getPlace) {
  let ctrl = null; let seq = 0;
  const out = h('div', { class: 'explain__out', 'aria-live': 'polite' });
  const sel = h('select', { id: 'explain-lang', 'aria-label': 'Language' }, h('option', { value: 'en', text: 'English' }), h('option', { value: 'hi', text: 'हिन्दी' }));
  const btn = h('button', { class: 'btn', type: 'button', onClick: run, text: 'Explain in plain language' });

  async function run() {
    const place = getPlace(); if (!place) return;
    const my = ++seq; ctrl?.abort(); ctrl = new AbortController();
    btn.disabled = true;
    mount(out, h('div', { class: 'stack', role: 'status', 'aria-label': 'Writing explanation' }, skeleton(), skeleton('90%'), skeleton('70%')));
    try {
      const r = await explain(place, sel.value, ctrl.signal);
      if (my !== seq) return;
      const ai = r.source === 'nemotron';
      mount(out,
        h('p', { class: 'explain__summary', lang: r.language === 'hi' ? 'hi' : 'en', text: r.summary }),
        h('div', { lang: r.language === 'hi' ? 'hi' : 'en' }, list(r.language === 'hi' ? 'इसका मतलब' : 'What this means', r.whatThisMeans || []), list(r.language === 'hi' ? 'क्या करें' : 'What to do', r.whatToDo || [])),
        h('div', { class: 'row' }, h('span', { class: ai ? 'chip chip--ok' : 'chip', 'data-source': r.source, text: ai ? 'Written by NVIDIA Nemotron' : 'Standard explanation (AI writer unavailable)' })),
        h('p', { class: 'card__sub', text: r.disclaimer || DISCLAIMER }));
      announce('Explanation ready');
    } catch (e) {
      if (my !== seq || e.name === 'AbortError') return;
      mount(out, h('p', { class: 'muted', role: 'alert', text: e.status === 429 ? 'Please wait a minute before asking again.' : e.status === 503 ? 'The explanation service is unavailable right now. The risk levels above still apply.' : e.message }));
    } finally { if (my === seq) btn.disabled = false; }
  }

  return h('section', { class: 'explain', 'aria-label': 'Plain-language explanation' },
    h('div', { class: 'row' }, h('label', { class: 'sr-only', for: 'explain-lang', text: 'Language' }), sel, btn), out);
}
