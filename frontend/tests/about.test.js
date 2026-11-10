import test from 'node:test'; import assert from 'node:assert/strict';
import { NODES, EDGES, FAQ, SOURCES, STORY } from '../src/data/about.js';
test('edges reference real, unique nodes', () => { const ids = new Set(NODES.map((n) => n.id)); assert.equal(ids.size, NODES.length); for (const [a, b] of EDGES) { assert.ok(ids.has(a) && ids.has(b), `${a}-${b}`); assert.notEqual(a, b); } });
test('nodes fit the 760x330 canvas', () => { for (const n of NODES) { assert.ok(n.x >= 0 && n.x + 200 <= 760 && n.y >= 0 && n.y + 70 <= 330, n.id); } });
test('content has no empty strings; sources link only to https', () => { for (const [q, a] of FAQ) assert.ok(q && a); assert.ok(STORY.every(Boolean)); for (const [t, d, u] of SOURCES) { assert.ok(t && d); assert.ok(u === null || u.startsWith('https://')); } });
