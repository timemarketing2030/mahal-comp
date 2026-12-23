// العنوان الوطني: النقطة من العنوان المختصر، والتأكد إنه نفس عنوان الطلب. ببيانات وهمية.
import test from 'node:test';
import assert from 'node:assert/strict';
import { locate, natTest } from '../src/national-address.js';

const to = { short_address: 'abcd 1234', postal_code: '11111', additional_number: '2222' };
const api = (addr, geo, status = 200) => { const urls = []; const f = async u => { urls.push(u); return { ok: status < 300, status, json: async () => ({ success: true, Addresses: /GeoCode/.test(u) ? geo : addr }) }; }; return { f, urls }; };
const A = { PostCode: '11111', AdditionalNumber: '2222' }, G = [{ Latitude: '29.9', Longitude: '40.2' }];

test('النقطة من العنوان المختصر، ومابنبعتش غيره', async () => {
  const x = api([A], G); assert.deepEqual(await locate('KEY', to, x.f), { lat: 29.9, lng: 40.2 });
  assert.match(x.urls[0], /shortaddress=ABCD1234/); assert.doesNotMatch(x.urls.join(), /11111|2222/);
  const y = api([{ ...A, ...G[0] }], []); await locate('KEY', to, y.f); assert.equal(y.urls.length, 1);
});
test('عنوان مختلف أو ناقص أو بره السعودية: مفيش نقطة، والسبب نهائي', async () => {
  const no = (addr, geo, t = to) => assert.rejects(locate('KEY', t, api(addr, geo).f), e => e.final === true);
  await no([{ ...A, PostCode: '99999' }], G); await no([], G); await no([A], [{ Latitude: '0', Longitude: '0' }]);
  await no([A], G, { ...to, short_address: '' }); await no([A], G, { short_address: 'ABCD1234' });
});
test('عطل الخدمة أو المفتاح: سبب مؤقت من غير ما المفتاح يظهر', async () => {
  for (const s of [401, 403, 500]) await assert.rejects(locate('KEY', to, api([], [], s).f), e => !e.final && !/KEY/.test(e.message));
  await assert.rejects(locate('KEY', to, async u => { throw new Error(u); }), e => !e.final && !/KEY/.test(e.message));
  await natTest('KEY', api([], G).f); await assert.rejects(natTest('KEY', api([], []).f));
});
test('الباقة المجانية (طلب كل 5 ثواني): بيستنى ويعيد بعد 429، وبيقف بعد مرتين', async () => {
  const ok = api([A], G); let n = 0;
  const limited = async u => (n++ % 2 ? ok.f(u) : { ok: false, status: 429, json: async () => ({}) });
  assert.deepEqual(await locate('KEY', to, limited, 1), { lat: 29.9, lng: 40.2 }); assert.equal(n, 4);
  let m = 0; await assert.rejects(locate('KEY', to, async () => { m++; return { ok: false, status: 429, json: async () => ({}) }; }, 1), e => !e.final); assert.equal(m, 3);
});
