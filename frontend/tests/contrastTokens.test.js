import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

/** WCAG AA audit of the design tokens: text pairs need 4.5:1, UI/graphic accents 3:1. Parses tokens.css so the check follows the real values. */
const css = fs.readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');
const block = (re) => { const m = css.match(re); return m ? m[1] : ''; };
const tokens = (b) => Object.fromEntries([...b.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,6})\b/g)].map((m) => [m[1], m[2]]));
const dark = tokens(block(/(:root,\s*\[data-theme='dark'\][^{]*\{[^}]*\})/));
const light = tokens(block(/(?:^|\n)(\[data-theme='light'\]\s*\{[^}]*\})/));
const lum = (hex) => { let h = hex.slice(1); if (h.length === 3) h = [...h].map((c) => c + c).join(''); const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('ratio helper matches known values', () => { assert.ok(Math.abs(ratio('#000000', '#ffffff') - 21) < 0.01); assert.ok(Math.abs(ratio('#777777', '#ffffff') - 4.48) < 0.05); });

const force = tokens(block(/(\.force-dark\s*\{[^}]*\})/));
for (const [name, t, bgs, textOn] of [['dark', { ...dark, ...force }, ['bg-0', 'bg-1', 'bg-2', 'surface', 'surface-2'], ['text', 'text-dim', 'text-faint', 'cyan', 'gold', 'gold-soft', 'hud']], ['light', light, ['bg-0', 'bg-1', 'bg-2', 'surface', 'surface-2'], ['text', 'text-dim', 'text-faint', 'cyan', 'gold', 'gold-soft', 'hud']]]) {
  test(`${name}: text tokens reach 4.5:1 on every background token`, () => {
    for (const bg of bgs) for (const fg of textOn) { if (!t[bg] || !t[fg]) continue; const r = ratio(t[fg], t[bg]); assert.ok(r >= 4.5, `${name} ${fg} on ${bg} = ${r.toFixed(2)}`); }
  });
}

test('the audit really parsed both themes', () => { for (const t of [dark, light]) { assert.ok(t.text && t['text-dim'] && t['bg-0'] && t.hud, 'tokens missing'); } assert.ok(force['bg-0']); });
