import test from 'node:test';
import assert from 'node:assert/strict';
import { HAZARDS, hazardLabel } from '../src/utils/format.js';
test('hazard labels cover all six hazards', () => { assert.equal(HAZARDS.length, 6); assert.equal(hazardLabel('heavy_rainfall'), 'Heavy Rainfall'); });
