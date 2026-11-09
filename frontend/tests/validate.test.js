import test from 'node:test';
import assert from 'node:assert/strict';
import { passwordError, emailError, nameError } from '../src/utils/validate.js';
import { titleCase, initials, formatTemp } from '../src/utils/format.js';

test('password rules mirror backend', () => {
  assert.ok(passwordError('short1')); assert.ok(passwordError('allletters')); assert.ok(passwordError('12345678'));
  assert.equal(passwordError('abcdefg1'), '');
});
test('email/name', () => { assert.equal(emailError('a@b.co'), ''); assert.ok(emailError('nope')); assert.ok(nameError('A')); assert.equal(nameError('Al'), ''); });
test('format', () => { assert.equal(titleCase('heavy_rainfall'), 'Heavy Rainfall'); assert.equal(initials('Asha Rao'), 'AR'); assert.equal(formatTemp(null), '—'); assert.equal(formatTemp(31.6), '32°C'); });
