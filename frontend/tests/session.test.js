import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeNext } from '../src/utils/session.js';

test('safeNext only allows in-app paths', () => {
  assert.equal(safeNext('/dashboard'), '/dashboard');
  assert.equal(safeNext('/checklists?hazard=flood'), '/checklists?hazard=flood');
  assert.equal(safeNext('https://evil.example'), '/');
  assert.equal(safeNext('//evil.example'), '/');
  assert.equal(safeNext('javascript:alert(1)'), '/');
  assert.equal(safeNext(undefined), '/');
  assert.equal(safeNext('/login'), '/');
  assert.equal(safeNext('/reset?token=x'), '/');
});
