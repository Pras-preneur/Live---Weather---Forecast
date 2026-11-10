import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const css = fs.readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
function block(sel) { const i = css.indexOf(sel); const s = css.indexOf('{', i); return css.slice(s + 1, css.indexOf('}', s)); }
const vars = (b) => Object.fromEntries([...b.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const ratio = (a, b) => { const [x, y] = [lum(hex(a)), lum(hex(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

const themes = { dark: vars(block(':root,\n[data-theme=\'dark\']')), light: vars(block("[data-theme='light']")) };
const PAIRS = [['text', 'bg-0'], ['text', 'surface'], ['text-dim', 'bg-0'], ['text-dim', 'surface'], ['text-faint', 'bg-0'], ['text-faint', 'surface'],
  ['link', 'bg-0'], ['gold', 'bg-0'], ['gold', 'surface'], ['gold-soft', 'bg-0'], ['gold-soft', 'surface'], ['green', 'surface'], ['amber', 'surface'], ['red', 'surface'], ['on-primary', 'primary'], ['cyan', 'surface']];
for (const [name, v] of Object.entries(themes)) {
  for (const [fg, bg] of PAIRS) {
    test(`${name}: ${fg} on ${bg} >= 4.5`, () => { const r = ratio(v[fg], v[bg]); assert.ok(r >= 4.5, `${fg} ${v[fg]} on ${bg} ${v[bg]} = ${r.toFixed(2)}`); });
  }
}
