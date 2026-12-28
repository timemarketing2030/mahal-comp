import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../src/redirects.js';
import { checkPairs, hostsOf, probe } from '../src/redirects-check.js';

const H = ['shop.test'], lookup = async () => [{ address: '93.184.216.34' }];
const site = map => ({ lookup, fetchFn: async u => { const x = map[decodeURI(new URL(u).pathname)] ?? 404; return Array.isArray(x) ? new Response(null, { status: x[0], headers: { location: x[1] } }) : new Response('x', { status: x }); } });
const one = async (map, from = '/old', to = '/new') => (await checkPairs([{ from, to }], H, site(map)))[0].check;

test('الحكم على كل حالة', async () => {
  assert.equal((await one({ '/new': 200 })).verdict, 'ready');
  assert.equal((await one({ '/new': 200, '/old': 410 })).verdict, 'ready');
  assert.equal((await one({ '/new': 200, '/old': 200 })).verdict, 'oldOk');
  assert.equal((await one({})).verdict, 'newBad');
  assert.equal((await one({ '/new': 200, '/old': [301, '/new/'], '/new/': 200 })).verdict, 'done');
  assert.equal((await one({ '/new': 200, '/old': [302, '/new'] })).verdict, 'temp');
  assert.equal((await one({ '/new': 200, '/': 200, '/old': [301, '/'] })).verdict, 'other');
  assert.equal((await one({ '/new': 200, '/old': 403 })).verdict, 'blocked');
  assert.equal((await one({ '/new': 200, '/old': [301, '/old'] })).verdict, 'down');
  assert.equal((await one({ '/new': [301, '/ar/new'], '/ar/new': 200, '/old': [301, '/new'] })).verdict, 'done');
});
test('مابيفتحش بره موقع البراند ولا عنوان داخلي', async () => {
  let n = 0; const io = { lookup, fetchFn: async () => { n++; return new Response(null, { status: 301, headers: { location: 'http://169.254.169.254/x' } }); } };
  const r = await probe('https://shop.test/a', H, io); assert.equal(n, 1); assert.match(r.final, /169\.254/);
  assert.equal((await probe('https://shop.test/a', H, { ...io, lookup: async () => [{ address: '10.0.0.1' }] })).error, 'dns'); assert.equal(n, 1);
  for (const from of ['https://evil.test/a', 'https://shop.test.evil.com/a', 'https://notshop.test/a', 'https://shop.test:8080/a', 'javascript:1', '']) assert.throws(() => R.cleanPair({ from, to: '/new' }, H));
  await assert.rejects(checkPairs([{ from: '/a', to: '/b' }], [], io), /مش معروف/);
});
test('التنضيف والتكرار والسلسلة', () => {
  assert.throws(() => R.cleanPair({ from: 'https://www.shop.test/a/', to: '/a' }, H), /نفس الصفحة/);
  assert.throws(() => R.cleanPair({ from: '/', to: '/a' }, H), /الرئيسية/);
  const p = (from, to) => R.cleanPair({ from, to }, H), rows = [p('/a', '/b')];
  assert.match(R.clash(p('/a/', '/c'), rows), /موجود/); assert.match(R.clash(p('/x', '/a'), rows), /متحوّل/); assert.match(R.clash(p('/b', '/c'), rows), /بيتحوّل/); assert.equal(R.clash(p('/x', '/b'), rows), null);
});
test('الملفات', () => {
  const r = { ...R.cleanPair({ from: 'https://shop.test/ar/عود,قديم/', to: 'https://shop.test/ar/oud/p123' }, H), check: { verdict: 'ready' } };
  assert.equal(R.rankMathCsv([r]), 'source,matching,destination,type,status\r\n"ar/عود,قديم",exact,https://shop.test/ar/oud/p123,301,active\r\n');
  assert.equal(R.sallaRows([r]), '/ar/عود,قديم/\tمنتج\thttps://shop.test/ar/oud/p123');
  assert.ok(R.exportable(r)); assert.ok(!R.exportable({ ...r, removed: true })); assert.ok(!R.exportable({ ...r, check: { verdict: 'newBad' } }));
  assert.deepEqual(hostsOf({ modules: { seo: { gscSite: 'sc-domain:shop.test' } } }, 'https://shop.test/'), H);
});
