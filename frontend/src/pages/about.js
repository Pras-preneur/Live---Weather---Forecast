import { pageHead, revealOnScroll } from '../animations/pageMotion.js';
import { h, mount, uniqueId } from '../utils/dom.js';
import { flowPackets } from '../animations/pageMotion.js';
import { createZigEarth } from '../components/zigEarth.js';
import { STORY, MISSION, PRINCIPLES, NODES, EDGES, SOURCES, TEAM, CREDITS, FAQ } from '../data/about.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };
const W = 200, HT = 70;
function anchors(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? [[a.x + W, a.y + HT / 2], [b.x, b.y + HT / 2], 'h'] : [[a.x, a.y + HT / 2], [b.x + W, b.y + HT / 2], 'h'];
  return dy >= 0 ? [[a.x + W / 2, a.y + HT], [b.x + W / 2, b.y], 'v'] : [[a.x + W / 2, a.y], [b.x + W / 2, b.y + HT], 'v'];
}
const curve = ([x1, y1], [x2, y2], dir) => (dir === 'h' ? `M${x1},${y1} C${(x1 + x2) / 2},${y1} ${(x1 + x2) / 2},${y2} ${x2},${y2}` : `M${x1},${y1} C${x1},${(y1 + y2) / 2} ${x2},${(y1 + y2) / 2} ${x2},${y2}`);

function diagram() {
  const info = h('p', { class: 'arch__info', role: 'status', 'aria-live': 'polite', text: 'Select a part of the system to see what it does.' });
  const svg = s('svg', { viewBox: '0 0 760 330', class: 'arch__svg', role: 'group', 'aria-label': 'System architecture diagram' });
  const by = Object.fromEntries(NODES.map((n) => [n.id, n]));
  const edgeEls = EDGES.map(([a, b]) => { const [p1, p2, dir] = anchors(by[a], by[b]); const g = s('g', { class: 'arch__edge', 'data-a': a, 'data-b': b }, s('path', { d: curve(p1, p2, dir), class: 'arch__line' }), s('path', { d: curve(p1, p2, dir), class: 'arch__flow' })); svg.append(g); return g; });
  const select = (id) => { const n = by[id]; info.textContent = `${n.label}: ${n.desc}`; svg.querySelectorAll('.arch__node').forEach((e) => e.classList.toggle('is-on', e.dataset.id === id)); edgeEls.forEach((e) => e.classList.toggle('is-on', e.dataset.a === id || e.dataset.b === id)); };
  for (const n of NODES) {
    const t1 = s('text', { x: n.x + W / 2, y: n.y + 30, 'text-anchor': 'middle', class: 'arch__t' }); t1.textContent = n.label;
    const t2 = s('text', { x: n.x + W / 2, y: n.y + 50, 'text-anchor': 'middle', class: 'arch__s' }); t2.textContent = n.sub;
    const g = s('g', { class: 'arch__node', 'data-id': n.id, tabindex: '0', role: 'button', 'aria-label': `${n.label}, ${n.sub}. ${n.desc}` }, s('rect', { x: n.x, y: n.y, width: W, height: HT, rx: 16 }), t1, t2);
    g.addEventListener('click', () => select(n.id)); g.addEventListener('focus', () => select(n.id)); g.addEventListener('mouseenter', () => select(n.id));
    g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(n.id); } });
    svg.append(g);
  }
  const box = h('div', { class: 'glass arch' }, svg, info);
  box.dispose = () => {}; box.startFlow = () => { box.dispose(); box.dispose = flowPackets(svg, [...svg.querySelectorAll('.arch__line')]); };
  return box;
}

function faq() {
  return h('div', { class: 'faq' }, FAQ.map(([q, a]) => {
    const id = uniqueId('faq'), panel = h('div', { class: 'faq__panel', id, role: 'region', 'aria-labelledby': `${id}-b` }, h('div', {}, h('p', { text: a })));
    const btn = h('button', { class: 'faq__q', type: 'button', id: `${id}-b`, 'aria-expanded': 'false', 'aria-controls': id }, h('span', { text: q }), h('i', { 'aria-hidden': 'true' }));
    btn.addEventListener('click', () => { const open = btn.getAttribute('aria-expanded') === 'true'; btn.setAttribute('aria-expanded', String(!open)); panel.parentElement.classList.toggle('is-open', !open); });
    return h('div', { class: 'faq__item glass' }, btn, panel);
  }));
}

export async function render() {
  const root = h('div', { class: 'page about' });
  const archBox = diagram();
  const sec = (id, title, ...kids) => h('section', { class: 'about__sec', 'aria-labelledby': id }, h('h2', { id, class: 'about__h reveal', text: title }), ...kids);
  mount(root,
    pageHead('ABOUT // SYSTEM BRIEF', 'About', 'Why we built this, how it works and where the data comes from.'),
    sec('ab-story', 'Our story', ...STORY.map((p) => h('p', { class: 'about__p reveal', text: p }))),
    sec('ab-mission', 'Mission', h('blockquote', { class: 'glass about__mission reveal', text: MISSION }),
      h('div', { class: 'about__grid' }, PRINCIPLES.map(([t, d], i) => h('article', { class: 'glass card reveal', style: { '--i': i } }, h('h3', { text: t }), h('p', { class: 'muted', text: d }))))),
    sec('ab-arch', 'How it fits together', archBox),
    sec('ab-data', 'Data sources', h('ul', { class: 'about__list' }, SOURCES.map(([t, d, u]) => h('li', { class: 'glass reveal' }, u ? h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', text: t }) : h('strong', { text: t }), h('span', { class: 'muted', text: d }))))),
    sec('ab-team', 'Team and credits', h('div', { class: 'about__grid' }, TEAM.map(([n, r]) => h('article', { class: 'glass card reveal' }, h('h3', { text: n }), h('p', { class: 'muted', text: r })))),
      h('p', { class: 'muted about__credits', text: `Built with ${CREDITS.join(', ')}.` })),
    sec('ab-faq', 'Frequently asked questions', faq()),
    h('p', { class: 'foot__disc', text: 'Advisory information only. Always follow official IMD / NDMA / local authority warnings.' }));
  const zig = createZigEarth([...root.querySelectorAll('.about__sec')]); root.prepend(zig.el); zig.start();
  // reveal on scroll
  const items = root.querySelectorAll('.reveal'); let io = null;
  if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) { io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.12 }); items.forEach((n) => io.observe(n)); } else items.forEach((n) => n.classList.add('in'));
  archBox.startFlow();
  return { el: root, destroy() { io?.disconnect(); zig.destroy(); archBox.dispose(); } };
}
