import test from 'node:test';
import assert from 'node:assert/strict';
import { wooGet, WOO_UA } from '../src/woo-http.js';
import { blockedByHost } from '../src/sync.js';

const fail = (body, status, headers = {}) => wooGet('https://shop.test/x', {}, async () => new Response(body, { status, headers })).then(() => assert.fail('المفروض يترفض'), e => e);
const row = e => [{ brandId: 'b1', type: 'woocommerce', error: 'السحب وقف: ' + e.message }];

test('ووكومرس: رفض الاستضافة بيرجع رقم الطلب للدعم وبيطلب نسخة جديدة', async () => {
  const e = await fail('<html>Forbidden</html>', 403, { 'x-hcdn-request-id': 'abc-edge1' });
  assert.equal(e.hostBlocked, true);
  assert.match(e.message, /^HTTP 403: حماية استضافة.*abc-edge1$/);
  assert.deepEqual(blockedByHost(row(e)), ['b1']);
});

test('ووكومرس: رفض المفتاح من المتجر نفسه مش رفض استضافة', async () => {
  const e = await fail(JSON.stringify({ code: 'woocommerce_rest_cannot_view' }), 403, { 'x-hcdn-request-id': 'abc' });
  assert.ok(!e.hostBlocked);
  assert.deepEqual(blockedByHost(row(e)), []);
  assert.equal((await fail('{}', 401)).message, 'HTTP 401');
});

test('ووكومرس: السيرفر بيعرّف نفسه وبيرجع البيانات', async () => {
  let h; const r = await wooGet('https://shop.test/x', { Authorization: 'Basic x' }, async (u, o) => { h = o.headers; return new Response('[1]', { headers: { 'x-wp-totalpages': '2' } }); });
  assert.deepEqual(r.body, [1]); assert.equal(r.headers.get('x-wp-totalpages'), '2');
  assert.equal(h['User-Agent'], WOO_UA); assert.equal(h.Authorization, 'Basic x');
});
