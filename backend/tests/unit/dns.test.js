import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSrvDnsError, useFallbackDns, resetDnsFallbackForTests, diagnoseConnectionError } from '../../src/config/db.js';

test('recognises the SRV lookup failure seen on some networks', () => {
  assert.equal(isSrvDnsError(new Error('querySrv ECONNREFUSED _mongodb._tcp.cluster0.abc.mongodb.net')), true);
  assert.equal(isSrvDnsError(new Error('bad auth : authentication failed')), false);
  assert.match(diagnoseConnectionError(new Error('querySrv ECONNREFUSED _mongodb._tcp.x.mongodb.net')), /8\.8\.8\.8/);
});

test('fallback DNS is applied once, with env override', () => {
  resetDnsFallbackForTests();
  let got; assert.deepEqual(useFallbackDns((l) => { got = l; }), ['8.8.8.8', '1.1.1.1', '9.9.9.9']); assert.deepEqual(got, ['8.8.8.8', '1.1.1.1', '9.9.9.9']);
  assert.equal(useFallbackDns(() => assert.fail('second call must not change DNS')), null);
  resetDnsFallbackForTests(); process.env.MONGO_DNS_SERVERS = '9.9.9.9, 8.8.4.4';
  assert.deepEqual(useFallbackDns(() => {}), ['9.9.9.9', '8.8.4.4']);
  delete process.env.MONGO_DNS_SERVERS; resetDnsFallbackForTests();
});
