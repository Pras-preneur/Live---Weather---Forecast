import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { detectMongoUri, detectDbName, dbNameFromUri, findEnvFiles, parseEnvKeys } from '../../src/config/envDetect.js';
import { maskHost, describeCluster, scrubSecrets, hostsFromUri } from '../../src/utils/mask.js';
import { buildLocationDocs } from '../../src/seeds/data/locations.js';
import { buildChecklistDocs } from '../../src/seeds/data/checklists.js';
import { buildResourceDocs } from '../../src/seeds/data/resources.js';

const SRV = 'mongodb+srv://alice:p%40ss@cluster0.ab12cd.mongodb.net/?retryWrites=true';

test('detects known URI variable names in priority order', () => {
  assert.deepEqual(detectMongoUri({ MONGO_URI: SRV }), { key: 'MONGO_URI', uri: SRV });
  assert.equal(detectMongoUri({ DB_URI: 'x', MONGODB_URI: SRV }).key, 'MONGODB_URI');
});

test('detects any variable whose value is a mongo URI', () => {
  assert.equal(detectMongoUri({ MY_ATLAS: SRV }).key, 'MY_ATLAS');
  assert.equal(detectMongoUri({ FOO: 'mongodb://localhost:27017/x' }).key, 'FOO');
  assert.equal(detectMongoUri({ FOO: 'postgres://x' }), null);
});

test('db name: explicit var > URI path > default', () => {
  assert.deepEqual(detectDbName({ MONGODB_DB: 'abc' }, SRV), { name: 'abc', source: 'MONGODB_DB' });
  assert.deepEqual(detectDbName({}, 'mongodb+srv://u:p@h.x.net/mydb?w=1'), { name: 'mydb', source: 'uri' });
  assert.deepEqual(detectDbName({}, SRV), { name: 'weather_preparedness', source: 'default' });
  assert.equal(dbNameFromUri('mongodb://h:27017/'), null);
});

test('finds root .env before backend/.env', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'envtest-'));
  const backend = path.join(root, 'backend');
  fs.mkdirSync(backend);
  fs.writeFileSync(path.join(backend, '.env'), 'A=1');
  assert.deepEqual(findEnvFiles(backend), [path.join(backend, '.env')]);
  fs.writeFileSync(path.join(root, '.env'), 'B=1');
  assert.deepEqual(findEnvFiles(backend), [path.join(root, '.env'), path.join(backend, '.env')]);
});

test('finds differently named *.env files (atlas-credentials.env) and ignores templates', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'envtest2-'));
  const backend = path.join(root, 'backend');
  fs.mkdirSync(backend);
  fs.writeFileSync(path.join(root, 'atlas-credentials.env'), 'MONGODB_URI=x');
  fs.writeFileSync(path.join(root, '.env.example'), 'A=1');
  fs.writeFileSync(path.join(root, 'notes.txt'), 'x');
  assert.deepEqual(findEnvFiles(backend), [path.join(root, 'atlas-credentials.env')]);
  fs.writeFileSync(path.join(root, '.env'), 'B=1');
  assert.deepEqual(findEnvFiles(backend), [path.join(root, '.env'), path.join(root, 'atlas-credentials.env')], '.env wins');
});

test('parseEnvKeys ignores comments and handles export', () => {
  const keys = parseEnvKeys('# c\nA=1\nexport B=2\n  C = 3\nnot a line\n');
  assert.deepEqual([...keys], ['A', 'B', 'C']);
});

test('masking never reveals credentials and hides the cluster id', () => {
  assert.equal(maskHost('cluster0.ab12cd.mongodb.net'), 'cluster0.*****.mongodb.net');
  assert.equal(describeCluster(SRV), 'cluster0.*****.mongodb.net');
  assert.ok(!describeCluster(SRV).includes('alice'));
  assert.deepEqual(hostsFromUri('mongodb://u:p@h1:27017,h2:27017/db'), ['h1:27017', 'h2:27017']);
  assert.equal(describeCluster('mongodb://u:p@h1.a.b:27017,h2:27017/db'), 'h1.*****.b:27017 (+1 more)');
  assert.equal(scrubSecrets(`failed ${SRV}`).includes('alice'), false);
});

test('seed data is well-formed', () => {
  const locs = buildLocationDocs();
  const states = locs.filter((l) => l.type === 'state' || l.type === 'union_territory');
  assert.equal(states.length, 36, '28 states + 8 UTs');
  assert.equal(new Set(locs.map((l) => l.code)).size, locs.length, 'unique location codes');
  for (const l of locs) {
    const [lon, lat] = l.point.coordinates;
    assert.ok(lon > 68 && lon < 98 && lat > 6 && lat < 36, `${l.code} inside India bbox`);
  }
  const districtStates = new Set(locs.filter((l) => l.type === 'district').map((l) => l.stateCode));
  assert.equal(districtStates.size, 36, 'every state/UT has at least one district');

  const lists = buildChecklistDocs();
  assert.equal(lists.length, 18, '6 hazards x 3 phases');
  const keys = lists.flatMap((c) => c.items.map((i) => i.key));
  assert.equal(new Set(keys).size, keys.length, 'unique item keys');

  const res = buildResourceDocs();
  assert.equal(new Set(res.map((r) => r.slug)).size, res.length);
  assert.ok(res.every((r) => !r.url || r.url.startsWith('https://')));
});
