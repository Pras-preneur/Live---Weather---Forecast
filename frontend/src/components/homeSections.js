import { h, mount, prefersReducedMotion } from '../utils/dom.js';
import { overview } from '../services/weather.js';
import { flagsFromOverview } from '../utils/alertsFlags.js';
import { icon } from '../icons.js';

const FEATURES = [
  ['globe', 'Interactive 3D globe', 'Spin to any state or district and see its hazards, with a 2D map when you prefer it.'],
  ['cloud', 'Live weather', 'Current conditions and a 7-day outlook from Open-Meteo, cached so it stays fast.'],
  ['sparkle', 'AI risk scoring', 'Machine-learning scores for flood, heatwave, cyclone and more, explained in plain language.'],
  ['list', 'Practical checklists', 'Before, during and after steps for each hazard, saved to your account as you tick them off.'],
  ['bell', 'Plain-language alerts', 'Heat, heavy rain and strong wind flagged for the places you care about.'],
  ['life', 'Emergency resources', 'Helplines and agencies, including 112 and the NDMA control room on 1078.'],
];
const STEPS = [
  ['1', 'Pick a place', 'Search, click the globe, or use your location.'],
  ['2', 'See the risk', 'Live weather and AI hazard scores for the next five days.'],
  ['3', 'Get prepared', 'Work through the checklist and track your preparedness score.'],
];

export function createSections() {
  const ticker = h('div', { class: 'ticker2 glass', role: 'region', 'aria-label': 'Live conditions' },
    h('span', { class: 'ticker2__label', text: 'Live' }), h('div', { class: 'ticker2__track', 'aria-live': 'off' }, h('span', { class: 'ticker2__item', text: 'Checking conditions across India…' })));
  const features = h('section', { class: 'sec', 'aria-labelledby': 'feat-h' }, h('h2', { id: 'feat-h', class: 'sec__h reveal', text: 'Everything you need before the weather turns' }),
    h('div', { class: 'grid3' }, FEATURES.map(([ic, t, d], i) => h('article', { class: 'glass feat reveal', style: { '--i': i } }, h('span', { class: 'feat__ic', 'aria-hidden': 'true' }, icon(ic)), h('h3', { text: t }), h('p', { class: 'muted', text: d })))));
  const how = h('section', { class: 'sec', 'aria-labelledby': 'how-h' }, h('h2', { id: 'how-h', class: 'sec__h reveal', text: 'How it works' }),
    h('ol', { class: 'steps' }, STEPS.map(([n, t, d], i) => h('li', { class: 'glass step reveal', style: { '--i': i } }, h('span', { class: 'step__n', text: n }), h('div', {}, h('h3', { text: t }), h('p', { class: 'muted', text: d }))))));
  const footer = h('footer', { class: 'foot' },
    h('div', { class: 'foot__grid' },
      h('div', {}, h('strong', { class: 'foot__brand', text: 'Weather Impact Preparedness' }), h('p', { class: 'muted', text: 'Plan ahead for floods, heatwaves, cyclones and more across India.' })),
      h('nav', { 'aria-label': 'Footer' }, ['/map|Weather map', '/checklists|Checklists', '/resources|Resources', '/about|About'].map((x) => { const [p, t] = x.split('|'); return h('a', { href: `#${p}`, text: t }); })),
      h('div', {}, h('p', { class: 'foot__emerg', text: 'Emergency: call 112. NDMA control room: 1078.' }))),
    h('div', { class: 'foot__legal' },
      h('p', { class: 'foot__disc', text: 'Advisory information only. Always follow official IMD / NDMA / local authority warnings.' }),
      h('p', { class: 'foot__disc', text: 'Risk scores come from models trained on simulated data and are indicative only.' })));
  const el = h('div', { class: 'home-more' }, ticker, features, how, footer);

  let alive = true, io = null;
  const track = ticker.querySelector('.ticker2__track');
  overview().then((d) => {
    if (!alive) return; const flags = flagsFromOverview(d?.places || []);
    const items = flags.length ? flags.map((f) => h('span', { class: `ticker2__item lvl${f.level}`, text: f.text })) : [h('span', { class: 'ticker2__item', text: 'No extreme conditions flagged right now. Conditions only, not official warnings.' })];
    const loop = flags.length > 1 && !prefersReducedMotion();
    mount(track, items, loop ? items.map((n) => { const c = n.cloneNode(true); c.setAttribute('aria-hidden', 'true'); return c; }) : null); track.classList.toggle('is-scrolling', loop);
  }).catch(() => { if (alive) mount(track, h('span', { class: 'ticker2__item', text: 'Live conditions are unavailable right now.' })); });

  function start() {
    const items = el.querySelectorAll('.reveal');
    if (!('IntersectionObserver' in window) || prefersReducedMotion()) { items.forEach((n) => n.classList.add('in')); return; }
    io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.15 });
    items.forEach((n) => io.observe(n));
  }
  return { el, start, sections: [features, how], destroy() { alive = false; io?.disconnect(); } };
}
