// زرار «املى» من صفحة الطلب: الرسالة بتتقبل من عنوان المنصة بس وللبراند المفتوح بس، والكود اللي في المفضلة بيشتغل لوحده
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { canFill, fillCode, readFill } from '../../src/modules/order-fill.js';

const ORIGIN = 'https://sellercentral.amazon.sa', N = '402-1234567-1234567';
const msg = (d = {}, origin = ORIGIN) => ({ origin, data: { mahalFill: 1, channel: 'amazon', brand: 'b1', number: N, text: 'عميل تجريبي\nشارع تجريبي', ...d } });

test('بتتقبل من المنصة وللبراند ده بس', () => {
  assert.deepEqual(readFill(msg(), 'b1'), { channel: 'amazon', number: N, text: 'عميل تجريبي\nشارع تجريبي' });
  for (const [e, b] of [[msg({}, 'https://evil.example'), 'b1'], [msg({}, 'https://sellercentral.amazon.sa.evil.example'), 'b1'], [msg(), 'b2'], [msg({ number: 'x' + N }), 'b1'], [msg({ number: 5 }), 'b1'],
    [msg({ text: ' ' }), 'b1'], [msg({ text: 'x'.repeat(1501) }), 'b1'], [msg({ channel: 'noon' }), 'b1'], [msg({ channel: '__proto__' }), 'b1'], [{ origin: ORIGIN, data: null }, 'b1']]) assert.equal(readFill(e, b), null);
  assert.equal(canFill('amazon'), true); assert.equal(canFill('noon'), false);
});

function page({ opener = null, path = '/orders-v3/order/' + N, addr = 'Test Name\nStreet 1' } = {}) {
  const out = { opened: null, sent: [], bars: [] }, on = [];
  const els = { address: addr, name: 'Test Name', phone: '0500000000' };
  const w = { closed: false, postMessage: (m, o) => out.sent.push([m, o]) };
  const g = { location: { pathname: path, origin: ORIGIN }, opener, setTimeout: f => { f(); return 1; }, clearTimeout() {}, setInterval: f => { f(); return 1; }, clearInterval() {}, encodeURIComponent, RegExp, close: () => { out.closed = true; },
    addEventListener: (t, f) => on.push(f), removeEventListener() {}, open: u => { out.opened = u; return w; },
    document: { getElementById: () => null, createElement: () => { const e = { style: {}, remove() {} }; out.bars.push(e); return e; }, body: { appendChild() {} },
      querySelector: s => { const k = s.includes('address') ? 'address' : s.includes('recipient') ? 'name' : 'phone'; return els[k] ? { innerText: els[k] } : null; } } };
  const code = fillCode({ channel: 'amazon', brandId: 'b1', base: 'https://app.example/mahal/?x=1#/b1/fulfillment' });
  assert.match(code, /^javascript:/);
  if (opener) opener.postMessage = (m, o) => { out.sent.push([m, o]); on.forEach(f => f({ origin: o, source: opener, data: { mahalGot: m.number } })); };
  vm.runInNewContext(decodeURIComponent(code.slice(11)), g);
  return out;
}

test('الزرار بيفتح المنصة وبيبعت لعنوانها بس، والعنوان مش في اللينك', () => {
  const x = page();
  assert.equal(x.opened, 'https://app.example/mahal/#/b1/fulfillment/' + encodeURIComponent('fill:amazon:' + N));
  assert.equal(x.sent[0][1], 'https://app.example');
  assert.deepEqual(readFill({ origin: ORIGIN, data: { ...x.sent[0][0] } }, 'b1'), { channel: 'amazon', number: N, text: 'Test Name\nStreet 1\n0500000000' });
});
test('لو الصفحة مفتوحة من اللوحة بترجّع لها وتقفل من غير تاب جديد', () => { const x = page({ opener: {} }); assert.equal(x.opened, null); assert.equal(x.closed, true); });
test('بره صفحة الطلب أو قبل ما العنوان يظهر: رسالة ومابيبعتش', () => { for (const o of [{ path: '/orders-v3' }, { addr: '' }]) { const x = page(o); assert.equal(x.opened, null); assert.equal(x.sent.length, 0); assert.ok(x.bars.length); } });
