import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetEmail, sendPasswordReset, mailConfigured, setTransportForTests } from '../../src/services/mail.service.js';

afterEach(() => { setTransportForTests(null); delete process.env.SMTP_HOST; });

test('mail is only configured when SMTP_HOST (or a test transport) exists', () => {
  assert.equal(mailConfigured(), false);
  process.env.SMTP_HOST = 'smtp.example.com'; assert.equal(mailConfigured(), true);
});

test('reset email carries the link, expiry and disclaimer', () => {
  const m = resetEmail({ name: 'Asha', url: 'https://x/#/reset?token=abc', ttlMinutes: 30 });
  assert.match(m.text, /Hi Asha/); assert.match(m.text, /token=abc/); assert.match(m.text, /30 minutes/); assert.match(m.text, /Always follow official IMD/);
});

test('sendPasswordReset hands the message to the transport and reports success', async () => {
  let sent; setTransportForTests({ sendMail: async (x) => { sent = x; } });
  assert.equal(await sendPasswordReset('a@b.in', { name: 'A', url: 'https://x/#/reset?token=t', ttlMinutes: 10 }), true);
  assert.equal(sent.to, 'a@b.in'); assert.match(sent.text, /token=t/);
});

test('delivery failure returns false and never throws', async () => {
  setTransportForTests({ sendMail: async () => { throw Object.assign(new Error('boom'), { code: 'ECONNECTION' }); } });
  assert.equal(await sendPasswordReset('a@b.in', { url: 'u', ttlMinutes: 1 }), false);
});
