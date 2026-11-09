import { h } from '../utils/dom.js';
import { hazardLabel } from '../utils/format.js';

const SYMBOL = { Low: '●', Moderate: '▲', High: '◆', Severe: '⬣' };
const ADVICE = { Low: 'No special action needed', Moderate: 'Be aware and review your checklist', High: 'Prepare now', Severe: 'Act now: follow official guidance' };

export const levelChip = (level) => h('span', { class: `chip chip--${level.toLowerCase()}` }, h('span', { 'aria-hidden': 'true', text: SYMBOL[level] || '●' }), level);

function factorText(f) {
  return f.value == null ? f.label : `${f.label}: ${f.value}${f.unit ? ` ${f.unit}` : ''}`;
}

/** Full per-hazard risk list with score bars, confidence and the factors behind each level. */
export function riskPanel(analysis, { compact = false } = {}) {
  const rows = (compact ? analysis.hazards.slice(0, 3) : analysis.hazards).map((hz) =>
    h('li', { class: 'risk-row' },
      h('div', { class: 'risk-row__head' }, h('strong', { text: hazardLabel(hz.hazard) }), levelChip(hz.level), hz.confidence !== 'High' ? h('span', { class: 'card__sub', text: `${hz.confidence} confidence` }) : null),
      h('div', { class: 'meter', role: 'img', 'aria-label': `${hazardLabel(hz.hazard)} risk score ${Math.round(hz.score * 100)} out of 100` }, h('i', { style: { width: `${Math.max(3, Math.round(hz.score * 100))}%` }, class: `meter--${hz.level.toLowerCase()}` })),
      compact ? null : h('div', { class: 'card__sub', text: ADVICE[hz.level] }),
      !compact && hz.factors.length ? h('ul', { class: 'factors' }, hz.factors.map((f) => h('li', { text: factorText(f) }))) : null,
      !compact && hz.notes.length ? h('div', { class: 'card__sub risk-note', text: hz.notes[0] }) : null));
  return h('div', { class: 'stack' }, h('ul', { class: 'risk-list' }, rows),
    h('p', { class: 'card__sub', text: `Statistical estimate for ${analysis.validFor}, from a model trained on simulated data (not yet validated against real events). Not an official warning.` }));
}
