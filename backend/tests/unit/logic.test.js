import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stripDangerousKeys, cleanString } from '../../src/middleware/sanitize.js';
import { escapeRegex, parsePagination, paginationMeta, normalizeStateCode } from '../../src/utils/http.js';
import {
  prioritizeChecklists, computeProgress, preparednessScore, exportChecklists, urgencyFor,
} from '../../src/services/checklist.service.js';
import { TtlCache } from '../../src/services/cache.service.js';
import { changedFields } from '../../src/utils/diff.js';
import { buildChecklistDocs } from '../../src/seeds/data/checklists.js';

const lists = buildChecklistDocs().map((c, i) => ({ ...c, _id: `id${i}`, version: 1 }));

test('sanitize: drops $ and dotted keys at any depth, keeps safe data', () => {
  const out = stripDangerousKeys({ email: { $ne: null }, a: { 'b.c': 1, ok: [{ $where: 'x', v: 2 }] }, __proto__: { x: 1 } });
  assert.deepEqual(out, { email: {}, a: { ok: [{ v: 2 }] } });
});

test('sanitize: strips HTML/script but leaves ordinary text', () => {
  assert.equal(cleanString('<script>alert(1)</script>Hello <b>world</b>'), 'Hello world');
  assert.equal(cleanString('<img src=x onerror="alert(1)">'), '');
  assert.equal(cleanString('Keep temp < 40 and > 10'), 'Keep temp < 40 and > 10');
  assert.equal(cleanString('javascript:alert(1)'), 'alert(1)');
});

test('http utils', () => {
  assert.equal(new RegExp(escapeRegex('a.*(b)')).test('a.*(b)'), true);
  assert.deepEqual(parsePagination({ page: '3', limit: '500' }), { page: 3, limit: 100, skip: 200 });
  assert.deepEqual(parsePagination({ page: '-2', limit: 'x' }), { page: 1, limit: 20, skip: 0 });
  assert.deepEqual(paginationMeta({ page: 2, limit: 10 }, 25), { page: 2, limit: 10, total: 25, totalPages: 3, hasNext: true, hasPrev: true });
  assert.equal(normalizeStateCode('ka'), 'IN-KA');
  assert.equal(normalizeStateCode('IN-od'), 'IN-OD');
});

test('prioritize: highest risk hazard first, phases in order, critical items first', () => {
  const groups = prioritizeChecklists(lists, [{ hazard: 'heatwave', level: 'Moderate' }, { hazard: 'flood', level: 'Severe' }]);
  assert.equal(groups.length, 6);
  assert.deepEqual(groups.slice(0, 2).map((g) => [g.hazard, g.urgency]), [['flood', 'act_now'], ['heatwave', 'prepare']]);
  assert.equal(groups[2].level, null);
  assert.equal(groups[2].urgency, 'awareness');
  assert.deepEqual(groups[0].checklists.map((c) => c.phase), ['before', 'during', 'after']);
  const items = groups[0].checklists[0].items;
  assert.equal(items[0].priority, 'critical');
  assert.ok(items.filter((i) => i.priority === 'critical').every((i) => i.recommended));
  assert.ok(groups[1].checklists[0].items.every((i) => !i.recommended), 'Moderate risk: nothing flagged');
  assert.equal(urgencyFor('High'), 'act_now');
});

test('progress: ignores unknown keys and weights by priority', () => {
  const c = { items: [{ key: 'a', priority: 'critical' }, { key: 'b', priority: 'medium' }, { key: 'x', priority: 'high', isActive: false }] };
  const r = computeProgress(c, ['a', 'zzz', 'x']);
  assert.equal(r.totalItems, 2);
  assert.equal(r.completedCount, 1);
  assert.equal(r.percentComplete, 50);
  assert.equal(r.weightedPercent, 75);
  assert.deepEqual(r.validKeys, ['a']);
});

test('preparedness score: bands and per-hazard breakdown', () => {
  const flood = lists.filter((c) => c.hazard === 'flood');
  const empty = preparednessScore(flood, new Map());
  assert.equal(empty.score, 0);
  assert.equal(empty.band, 'Needs attention');
  const all = new Map(flood.map((c) => [c._id, c.items.map((i) => i.key)]));
  const full = preparednessScore(flood, all);
  assert.equal(full.score, 100);
  assert.equal(full.band, 'Well prepared');
  assert.equal(full.pendingItems, 0);
  assert.equal(full.byHazard[0].percent, 100);
});

test('export: md/csv/json include all phases and the disclaimer; csv blocks formula injection', () => {
  const flood = lists.filter((c) => c.hazard === 'flood');
  const md = exportChecklists('Flood', flood, 'md');
  assert.match(md, /## Before[\s\S]*## During[\s\S]*## After/);
  assert.match(md, /Always follow official IMD \/ NDMA/);
  const csv = exportChecklists('Flood', [{ phase: 'before', items: [{ key: 'k', text: '=HYPERLINK("x")', priority: 'high' }] }], 'csv');
  assert.match(csv, /'=HYPERLINK/);
  const parsed = JSON.parse(exportChecklists('Flood', flood, 'json'));
  assert.equal(parsed.phases.length, 3);
});

test('TTL cache: expiry, prefix invalidation, eviction, wrap', async () => {
  const c = new TtlCache({ maxEntries: 2 });
  c.set('a', 1, 60);
  c.set('b', 2, 60);
  c.get('a'); // a is now most recent
  c.set('c', 3, 60); // evicts b
  assert.equal(c.get('b'), undefined);
  assert.equal(c.get('a'), 1);
  c.set('x:1', 1, -1);
  assert.equal(c.get('x:1'), undefined, 'expired');
  c.set('p:1', 1, 60);
  c.delPrefix('p:');
  assert.equal(c.get('p:1'), undefined);
  let calls = 0;
  const f = async () => ++calls;
  await c.wrap('w', 60, f);
  await c.wrap('w', 60, f);
  assert.equal(calls, 1);
});

test('audit diff lists changed top-level fields only', () => {
  assert.deepEqual(changedFields({ a: 1, b: [1], updatedAt: 1 }, { a: 1, b: [2], c: 3, updatedAt: 2 }), ['b', 'c']);
});
