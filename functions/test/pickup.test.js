// استلام من الفرع: مدفوع أو غير مدفوع، بيدخل التجميعة مع الإصدار من غير بوليصة ومن غير أي كتابة في سلة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { issueOnSalla, payState } from '../src/salla-issue.js';
import { addToBundle, bundledRefs } from '../src/bundles.js';
import { packView } from '../src/packing.js';
import { sweepPickups, actPickup } from '../src/pickups.js';
import { pickupView } from '../src/pickup-view.js';
import { RULE_DEFAULTS } from '../src/rules.js';
import { normalizeSallaOrder, pickupShip } from '../src/normalize/salla.js';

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
  assert.match(r.plan[0].msg, /عند المحل/); assert.equal(r.plan[0].skip, true);
  assert.equal(r.plan[1].flipped, true); assert.equal(r.plan[1].ok, false);
});
test('سطر التجميعة وشاشة المجهز: علامة الاستلام والمبلغ لغير المدفوع بس', async () => {
  let saved; const q = { where: () => q, limit: () => q, get: async () => ({ docs: saved ? [{ data: () => saved }] : [] }), doc: id => ({ id, set: async x => { saved = x; } }) };
  const none = { where: () => none, get: async () => ({ docs: [] }) }, db = { collection: p => (p.endsWith('/pickups') ? none : q), runTransaction: fn => fn({ get: r => r.get(), set: (r, x) => r.set(x) }) };
  await addToBundle(db, 'w', 'b', 'salla', [{ ref: '2', id: 1, total: 500, pickup: true, paid: true, due: 0 }, { ref: '3', id: 2, total: 100, pickup: true, paid: false, due: 100 }, { ref: '1', id: 3, total: 500, courier: 'سحاب' }], 'x');
  const v = packView('b1', saved).orders;
  assert.deepEqual(v.map(o => [o.pickup, o.paid, o.due]), [[true, true, 0], [true, false, 100], [undefined, undefined, undefined]]);
  assert.ok(!/500/.test(JSON.stringify(v)));
  assert.deepEqual([...await bundledRefs(db, 'w', 'b')], ['2', '3', '1']);
});

// ===== الدخول التلقائي والإزالة =====
function store(D) {
  const snap = p => ({ id: p.split('/').pop(), exists: !!D[p], ref: ref(p), data: () => (D[p] ? structuredClone(D[p]) : undefined) });
  const ref = p => ({ id: p.split('/').pop(), path: p, get: async () => snap(p), delete: async () => { delete D[p]; }, update: async x => { Object.assign(D[p], x); },
    set: async (x, o) => { D[p] = o?.merge ? { ...D[p], ...x } : x; } });
  const query = (c, fs = []) => ({ doc: id => ref(`${c}/${id}`), limit: () => query(c, fs), where: (f, op, v) => query(c, [...fs, d => d[f] == null ? false : (op === 'in' ? v.includes(d[f]) : op === '>=' ? d[f] >= v : d[f] === v)]),
    get: async () => ({ docs: Object.keys(D).filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/') && fs.every(f => f(D[k]))).map(snap) }) });
  const tx = { get: r => r.get(), set: (r, x) => { D[r.path] = x; }, update: (r, x) => { Object.assign(D[r.path], x); }, create: (r, x) => { assert.ok(!D[r.path]); D[r.path] = x; } };
  return { D, doc: ref, collection: c => query(c), runTransaction: fn => fn(tx) };
}
const now = new Date().toISOString(), ago = m => new Date(Date.now() - m * 60e3).toISOString(), OD = 'w/brands/b/orders/salla_1002', PD = 'w/brands/b/pickups/2', BD = 'w/brands/b/bundles/x';
const who = { email: 'p@x', name: 'مجهز' };
const world = (x = {}) => {
  const D = { [OD]: { channel: 'salla', number: '2', externalId: '1002', rawStatus: 'under_review', status: 'new', createdAt: now, checks: { pickup: true }, items: [{ name: 'أ', quantity: 1 }], ...x } };
  const db = store(D), calls = [], salla = { slug: 'under_review', fail: false, extra: {} };
  const call = async (m, p, body) => { calls.push([m, p, body?.slug]); if (p.endsWith('/shipments')) return { status: 200, body: { data: salla.ships || [{ type: 'pickup' }] } }; if (m === 'post') { if (salla.fail) return { status: 422, body: { error: { message: 'مرفوض' } } }; salla.slug = body.slug; return { status: 200, body: {} }; }
    return { status: 200, body: { data: { ...order('2'), status: { slug: salla.slug }, ...salla.extra } } }; };
  const plan = async (_d, _w, _b, os) => ({ plan: os.map(o => ({ ref: o.ref, id: 1002, items: o.items, status: 'under_review', pickup: true, paid: true, due: 0, ...salla.plan })) });
  return { D, db, calls, salla, call, pick: () => D[PD], sweep: () => sweepPickups(db, 'w', 'b', { rules: RULE_DEFAULTS, call, plan }), posts: () => calls.filter(c => c[0] === 'post').map(c => c[2]), act: (a, o) => actPickup(db, 'w', 'b', a, '2', who, { call, ...o }) };
};
const UNPAID = w => { w.salla.plan = { paid: false, due: 47.61 }; w.salla.extra = { payment_method: 'cod', total: { amount: 47.61 } }; return w; };

test('الاستلام بيظهر للمحل لوحده مرة واحدة، وحالته في سلة مابتتغيّرش لحد ما العميل يستلم', async () => {
  const w = world(); assert.deepEqual((await w.sweep()).map(p => p.ref), ['2']); assert.deepEqual(await w.sweep(), []);
  assert.deepEqual([w.pick().state, w.pick().open, w.posts().length, w.D[OD].rawStatus], ['wait', true, 0, 'under_review']);
  assert.ok(!Object.keys(w.D).some(k => k.includes('/bundles/'))); assert.ok((await bundledRefs(w.db, 'w', 'b')).has('2'));
  assert.deepEqual(await w.act('done'), { ok: true, closed: true, error: null });
  assert.deepEqual([w.posts(), w.D[OD].rawStatus, w.pick().state, w.pick().doneBy, !!w.pick().closedAt], [['completed'], 'completed', 'done', 'مجهز', true]);
  assert.equal((await w.act('done')).already, true); await w.sweep(); assert.equal(w.posts().length, 1);
});
test('غير المدفوع: مايتقفلش من غير تأكيد التحصيل، والمبلغ بيتسجّل', async () => {
  const w = UNPAID(world({ checks: { pickup: false, cod: true, courier: 'الاستلام من الفرع' } })); w.salla.ships = [{ type: 'shipment', courier_name: 'الاستلام من الفرع' }]; await w.sweep();
  assert.deepEqual([w.pick().paid, w.pick().due], [false, 47.61]); await assert.rejects(w.act('done'), /غير مدفوع/); assert.equal(w.posts().length, 0);
  await w.act('done', { collected: true }); assert.deepEqual([w.pick().collected, w.posts()], [47.61, ['completed']]);
});
test('ما استلمش: بيفضل مستني من غير أي كتابة في سلة، وينفع يستلم بعدها', async () => {
  const w = world(); await w.sweep(); await w.act('missed'); assert.deepEqual([w.pick().state, w.pick().open, w.pick().missedBy, w.posts().length], ['missed', true, 'مجهز', 0]);
  await w.act('done'); assert.equal(w.pick().state, 'done');
});
test('سلة رفضت القفل: التسليم متسجّل وبيتجرّب تاني لوحده', async () => {
  const w = world(); await w.sweep(); w.salla.fail = true; assert.equal((await w.act('done')).closed, false); assert.match(w.pick().statusError, /مرفوض/); assert.equal(w.pick().state, 'done');
  w.salla.fail = false; await w.sweep(); assert.equal(w.salla.slug, 'under_review'); w.pick().tryAt = ago(11); await w.sweep(); assert.deepEqual([w.salla.slug, w.pick().statusError, !!w.pick().closedAt], ['completed', null, true]);
});
test('رجّعه بعد التسليم: حالة سلة بترجع الأول، ولو رفضت مابيتغيّرش', async () => {
  const w = world(); await w.sweep(); await w.act('done'); w.salla.fail = true; await assert.rejects(w.act('back'), /مارضيتش/); assert.equal(w.pick().state, 'done');
  w.salla.fail = false; await w.act('back'); assert.deepEqual([w.salla.slug, w.D[OD].rawStatus, w.pick().state, w.pick().open], ['under_review', 'under_review', 'wait', true]);
});
test('اتلغى في سلة: بيخرج من المحل، ولو اتلغى قبل الضغطة مايتسلّمش', async () => {
  const w = world(); await w.sweep(); w.salla.slug = 'canceled'; await assert.rejects(w.act('done'), /اتلغى/); assert.equal(w.pick().state, 'wait');
  w.D[OD].rawStatus = 'canceled'; await w.sweep(); assert.equal(w.pick(), undefined);
});
test('غير المدفوع لو اتدفع بيتحدّث، واللي اتقلب توصيل بيخرج، ولسه استلام مابيتلمسش', async () => {
  const w = UNPAID(world()); await w.sweep(); w.salla.extra = {}; w.pick().tryAt = ago(31); await w.sweep(); assert.deepEqual([w.pick().paid, w.pick().due], [true, 0]);
  w.D[OD].checks.pickup = false; w.pick().tryAt = ago(11); w.salla.ships = []; await w.sweep(); assert.ok(w.pick());
  w.pick().tryAt = ago(11); w.salla.ships = [{ type: 'shipment', courier_name: 'سمسا' }]; await w.sweep(); assert.equal(w.pick(), undefined); assert.equal(w.posts().length, 0);
});
test('شيله من المحل: بيقف بملاحظة ومابيرجعش لوحده لحد ما الوقف يتفك', async () => {
  const w = world(); await w.sweep(); await w.act('drop'); const n = 'w/brands/b/m/fulfillment/notes/2'; assert.equal(w.pick(), undefined); assert.equal(w.D[n].hold, true); assert.deepEqual(await w.sweep(), []);
  delete w.D[n]; assert.equal((await w.sweep()).length, 1);
});
test('اللي محتاج قرار أو القاعدة «يستنى» مابيظهرش', async () => {
  const w = world(); w.salla.plan = { ok: false, skip: true }; assert.deepEqual(await w.sweep(), []); assert.equal(w.pick(), undefined);
  assert.deepEqual(await sweepPickups(w.db, 'w', 'b', { rules: { ...RULE_DEFAULTS, pickup: 'hold' }, call: w.call }), []);
});
test('اللي كان مستني جوه تجميعة مفتوحة بينتقل للمحل، والمبعوتة مابتتلمسش', async () => {
  const w = world({ rawStatus: 'completed' }), row = { ref: '2', id: 1002, pickup: true, paid: true, was: 'under_review', doneAt: now, at: now }; w.salla.slug = 'completed';
  w.D[BD] = { status: 'open', channel: 'salla', createdAt: new Date(), orders: [{ ref: '1', courier: 'سحاب' }, row] }; w.D[BD + '2'] = { status: 'sent', channel: 'salla', createdAt: new Date(), orders: [{ ...row, ref: '7' }] };
  await w.sweep(); assert.deepEqual([w.D[BD].orders.map(o => o.ref), w.D[BD + '2'].orders.length, w.pick().state, w.pick().was], [['1'], 1, 'wait', 'under_review']);
  await w.act('done'); assert.deepEqual([w.posts().length, w.pick().state, !!w.pick().closedAt], [0, 'done', true]);
});
test('اللي بيوصل للشاشة من غير إجمالي ولا لينك المتجر', () => {
  const v = JSON.stringify(pickupView({ ref: '2', total: 500, admin: 'https://x', paid: true, due: 0, doneEmail: 'p@x', items: [{ name: 'أ', qty: 2 }] })); assert.ok(!/500|https|p@x/.test(v));
});

// زي طلب حقيقي: الاستلام معمول شركة شحن في المتجر (type: shipment وpickable: false)
const NAMED = [{ type: 'shipment', courier_name: 'الاستلام من الفرع', tracking_number: null, ship_to: { type: 'address', country_code: 'SA', city: 'Unayzah', short_address: 'AAAA1111' } }];
test('استلام معمول كشركة شحن ودفع عند الاستلام: جاهز للمحل غير مدفوع، مش «مايتصدرش»', async () => {
  const keep = SHIPS[1003]; SHIPS[1003] = NAMED; ORDERS[2].features = { pickable: false };
  try { const r = await run(['3'], { dryRun: false }), p = r.plan[0];
    assert.deepEqual([p.step, p.ok, p.pickup, p.paid, p.due], ['pickup', true, true, false, 100]); assert.equal(r.calls.filter(c => c.method !== 'get').length, 0);
  } finally { SHIPS[1003] = keep; ORDERS[2].features = { pickable: true }; }
  const n = await normalizeSallaOrder({ ...order('3', { payment_method: 'cod' }), shipments: NAMED }, { brandId: 'b' });
  assert.equal(n.checks.pickup, true);
  for (const name of ['سمسا', 'أرامكس', 'Aramex Pickup Point']) assert.equal(pickupShip({ type: 'shipment', courier_name: name }), false);
});
