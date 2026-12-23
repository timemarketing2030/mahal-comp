// استلام من الفرع: مدفوع أو غير مدفوع، بيدخل التجميعة مع الإصدار من غير بوليصة ومن غير أي كتابة في سلة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { issueOnSalla, payState } from '../src/salla-issue.js';
import { addToBundle, bundledRefs } from '../src/bundles.js';
import { packView } from '../src/packing.js';
import { RULE_DEFAULTS } from '../src/rules.js';

const order = (ref, x = {}) => ({ id: Number(ref) + 1000, reference_id: Number(ref), status: { slug: 'under_review', name: 'مراجعة' }, total: { amount: 100 }, payment_method: 'mada', features: {}, ...x });
const ORDERS = [order('1'), order('2', { features: { pickable: true } }), order('3', { features: { pickable: true }, payment_method: 'cod' }), order('4', { features: { pickable: true }, payment_method: 'bank' })];
const SHIPS = { 1001: [{ type: 'shipment', courier_name: 'سحاب', ship_to: { city: 'الرياض', short_address: 'AAAA1111', district: 'حي', address_line: 'شارع' } }], 1002: [{ type: 'pickup' }], 1003: [{ type: 'pickup' }], 1004: [{ type: 'pickup' }] };
async function run(refs, opts = {}, docs = {}) {
  const calls = [], real = globalThis.fetch;
  globalThis.fetch = async (_u, o) => { const b = JSON.parse(o.body), p = b.url.replace('https://api.salla.dev/admin/v2/', ''); calls.push({ method: b.method, path: p, payload: b.payload });
    const id = p.match(/^orders\/(\d+)/)?.[1];
    const data = p.startsWith('orders?keyword=') ? ORDERS.filter(x => String(x.reference_id) === p.split('=')[1]) : p.endsWith('/shipments') ? SHIPS[id] : p === 'orders/actions' ? [{ status: 'اتبعت' }] : [];
    return { status: 200, json: async () => ({ status: 200, body: { success: true, data } }) }; };
  const db = { doc: p => ({ get: async () => ({ data: () => p.endsWith('/b_salla') ? { accessToken: 't' } : docs[p.split('/').pop()] }) }) };
  try { return { calls, ...await issueOnSalla(db, 'w', 'b', refs.map(ref => ({ ref, courier: '', flags: '' })), { rules: { ...RULE_DEFAULTS }, relayInfo: { url: 'https://r', key: 'k' }, ...opts }) }; }
  finally { globalThis.fetch = real; }
}
test('مدفوع ولا غير مدفوع', () => {
  assert.deepEqual(payState(order('1')), { paid: true, due: 0 });
  assert.deepEqual(payState(order('1', { payment_method: 'cod' })), { paid: false, due: 100 });
  assert.deepEqual(payState(order('1', { is_pending_payment: true })), { paid: false, due: 100 });
  assert.deepEqual(payState(order('1', { payment_actions: { remaining_action: { has_remaining_amount: true, remaining_amount: { amount: 40 } } } })), { paid: false, due: 40 });
  assert.deepEqual(payState(order('1', { payment_method: 'bank' })), { paid: false, due: 100 });
  assert.deepEqual(payState(order('1', { payment_method: 'bank' }), RULE_DEFAULTS, true), { paid: true, due: 0 });
});
test('الإصدار: البوليصة لطلب الشحن بس، والاستلام بيدخل التجميعة، والتحويل البنكي لسه مستني', async () => {
  const r = await run(['1', '2', '3', '4'], { dryRun: false }), by = Object.fromEntries(r.plan.map(p => [p.ref, p]));
  assert.deepEqual(r.calls.filter(c => c.method !== 'get').map(c => [c.path, c.payload.filters.order_ids]), [['orders/actions', [1001]]]);
  assert.equal(by[1].step, 'issue'); assert.equal(by[1].pickup, undefined);
  assert.deepEqual([by[2].step, by[2].ok, by[2].paid], ['pickup', true, true]);
  assert.deepEqual([by[3].step, by[3].ok, by[3].paid, by[3].due], ['pickup', true, false, 100]);
  assert.equal(by[4].skip, true); assert.match(by[4].msg, /تحويل بنكي/);
});
test('استلام بس: مفيش أي كتابة في سلة، والتحويل البنكي بعد «اتأكد» بيدخل مدفوع', async () => {
  const r = await run(['2', '4'], { dryRun: false, bankOk: ['4'] });
  assert.equal(r.calls.filter(c => c.method !== 'get').length, 0); assert.ok(r.plan.every(p => p.ok && p.paid && p.step === 'pickup'));
});
test('اللي دخل تجميعة مابيرجعش للقايمة، واللي اتقلب استلام وقت التحويل بيقف', async () => {
  const r = await run(['2', '3'], { dryRun: false, bundled: new Set(['2']) }, { '_salla_ship_b_1003': { flipped: true } });
  assert.match(r.plan[0].msg, /دخل التجميعة/); assert.equal(r.plan[0].skip, true);
  assert.equal(r.plan[1].flipped, true); assert.equal(r.plan[1].ok, false);
});
test('سطر التجميعة وشاشة المجهز: علامة الاستلام والمبلغ لغير المدفوع بس', async () => {
  let saved; const q = { where: () => q, limit: () => q, get: async () => ({ docs: saved ? [{ data: () => saved }] : [] }), doc: id => ({ id, set: async x => { saved = x; } }) };
  const db = { collection: () => ({ ...q, get: q.get }) };
  await addToBundle(db, 'w', 'b', 'salla', [{ ref: '2', id: 1, total: 500, pickup: true, paid: true, due: 0 }, { ref: '3', id: 2, total: 100, pickup: true, paid: false, due: 100 }, { ref: '1', id: 3, total: 500, courier: 'سحاب' }], 'x');
  const v = packView('b1', saved).orders;
  assert.deepEqual(v.map(o => [o.pickup, o.paid, o.due]), [[true, true, 0], [true, false, 100], [undefined, undefined, undefined]]);
  assert.ok(!/500/.test(JSON.stringify(v)));
  assert.deepEqual([...await bundledRefs(db, 'w', 'b')], ['2', '3', '1']);
});
