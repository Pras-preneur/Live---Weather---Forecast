import test from 'node:test';
import assert from 'node:assert/strict';
import { layerColor, textOn, compass, fmt, timeAgo, dayLabel, hourLabel, glyph, LAYERS } from '../src/utils/weather.js';

test('temperature colour ramp is monotonic hot=red, cold=blue', () => {
  const cold = layerColor('temperature', 0).match(/\d+/g).map(Number), hot = layerColor('temperature', 50).match(/\d+/g).map(Number);
  assert.ok(cold[2] > cold[0]); assert.ok(hot[0] > hot[2]);
  assert.equal(layerColor('temperature', null), 'rgb(120,130,150)');
});
test('every layer has legend stops inside its ramp', () => { for (const [k, l] of Object.entries(LAYERS)) { assert.ok(l.legend.length >= 4); for (const v of l.legend) assert.match(layerColor(k, v), /^rgb\(\d+,\d+,\d+\)$/); } });
test('text colour is readable on light and dark fills', () => { assert.equal(textOn('rgb(250,200,50)'), '#07101f'); assert.equal(textOn('rgb(20,30,90)'), '#ffffff'); });
test('formatters', () => {
  assert.equal(fmt(null, '°C'), '—'); assert.equal(fmt(12.34, '°C'), '12°C'); assert.equal(fmt(1.26, ' mm', 1), '1.3 mm');
  assert.equal(compass(90), 'E'); assert.equal(compass(350), 'N'); assert.equal(compass(null), '');
  assert.equal(hourLabel('2026-11-09T15:00'), '15:00'); assert.match(dayLabel('2026-11-09'), /Mon/); assert.equal(glyph('storm'), '⛈️'); assert.equal(glyph('???'), '☁️');
});
test('timeAgo', () => { const now = Date.parse('2026-11-09T10:00:00Z'); assert.equal(timeAgo('2026-11-09T09:59:40Z', now), 'just now'); assert.equal(timeAgo('2026-11-09T09:30:00Z', now), '30 min ago'); assert.equal(timeAgo('2026-11-09T07:00:00Z', now), '3 h ago'); });
