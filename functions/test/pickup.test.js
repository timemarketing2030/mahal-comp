// استلام من الفرع: مدفوع أو غير مدفوع، بيدخل التجميعة مع الإصدار من غير بوليصة ومن غير أي كتابة في سلة.
import test from 'node:test';
import assert from 'node:assert/strict';
import { issueOnSalla, payState } from '../src/salla-issue.js';
import { addToBundle, bundledRefs } from '../src/bundles.js';
import { packView } from '../src/packing.js';
import { sweepPickups, dropPickup } from '../src/pickups.js';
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
  assert.match(r.plan[0].msg, /دخل التجميعة/); assert.equal(r.plan[0].skip, true);
  assert.equal(r.plan[1].flipped, true); assert.equal(r.plan[1].ok, false);
});
test('سطر التجميعة وشاشة المجهز: علامة الاستلام والمبلغ لغير المدفوع بس', async () => {
  let saved; const q = { where: () => q, limit: () => q, get: async () => ({ docs: saved ? [{ data: () => saved }] : [] }), doc: id => ({ id, set: async x => { saved = x; } }) };
  const db = { collection: () => ({ ...q, get: q.get }), runTransaction: fn => fn({ get: r => r.get(), set: (r, x) => r.set(x) }) };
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
  const query = (c, fs = []) => ({ doc: id => ref(`${c}/${id}`), limit: () => query(c, fs), where: (f, op, v) => query(c, [...fs, d => (op === 'in' ? v.includes(d[f]) : op === '>=' ? d[f] >= v : d[f] === v)]),
    get: async () => ({ docs: Object.keys(D).filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/') && fs.every(f => f(D[k]))).map(snap) }) });
  const tx = { get: r => r.get(), set: (r, x) => { D[r.path] = x; }, update: (r, x) => { Object.assign(D[r.path], x); }, create: (r, x) => { assert.ok(!D[r.path]); D[r.path] = x; } };
  return { D, doc: ref, collection: c => query(c), runTransaction: fn => fn(tx) };
}
const now = new Date().toISOString();
const world = (x = {}) => {
  const D = { 'w/brands/b/orders/salla_1002': { channel: 'salla', number: '2', externalId: '1002', rawStatus: 'under_review', status: 'new', createdAt: now, checks: { pickup: true }, items: [], ...x } };
  const db = store(D), calls = [], salla = { slug: 'under_review', fail: false, extra: {} };
  const call = async (m, p, body) => { calls.push([m, p, body?.slug]); if (p.endsWith('/shipments')) return { status: 200, body: { data: salla.ships || [{ type: 'pickup' }] } }; if (m === 'post') { if (salla.fail) return { status: 422, body: { error: { message: 'مرفوض' } } }; salla.slug = body.slug; return { status: 200, body: {} }; }
    return { status: 200, body: { data: { ...order('2'), status: { slug: salla.slug }, ...salla.extra } } }; };
  const plan = async (_d, _w, _b, os) => ({ plan: os.map(o => ({ ref: o.ref, id: 1002, status: 'under_review', pickup: true, paid: true, due: 0, ...salla.plan })) });
  const bundle = () => D[Object.keys(D).find(k => k.includes('/bundles/'))];
  return { D, db, calls, salla, call, bundle, sweep: () => sweepPickups(db, 'w', 'b', { rules: RULE_DEFAULTS, call, plan }), posts: () => calls.filter(c => c[0] === 'post') };
};
test('الاستلام بيدخل التجميعة لوحده مرة واحدة، وحالته في سلة «تم التنفيذ» مرة واحدة', async () => {
  const w = world(); assert.deepEqual(await w.sweep(), ['2']);
  assert.deepEqual(w.posts(), [['post', 'orders/1002/status', 'completed']]); assert.equal(w.D['w/brands/b/orders/salla_1002'].rawStatus, 'completed'); assert.ok(w.bundle().orders[0].doneAt);
  w.D['w/brands/b/orders/salla_1002'].rawStatus = 'under_review'; // نسخة قديمة وصلت متأخر
  assert.deepEqual(await w.sweep(), []); assert.equal(w.bundle().orders.length, 1); assert.equal(w.posts().length, 1);
});
test('اللي محتاج قرار أو القاعدة «يستنى» مابيدخلش', async () => {
  const w = world(); w.salla.plan = { ok: false, skip: true }; assert.deepEqual(await w.sweep(), []); assert.equal(w.bundle(), undefined);
  assert.deepEqual(await sweepPickups(w.db, 'w', 'b', { rules: { ...RULE_DEFAULTS, pickup: 'hold' }, call: w.call }), []);
});
test('سلة رفضت تغيير الحالة: الطلب في التجميعة والخطأ ظاهر، ومابنعيدش غير بعد 10 دقايق', async () => {
  const w = world(); w.salla.fail = true; await w.sweep(); await w.sweep();
  assert.match(w.bundle().orders[0].statusError, /مرفوض/); assert.equal(w.posts().length, 1);
  w.salla.fail = false; w.bundle().orders[0].tryAt = new Date(Date.now() - 11 * 60e3).toISOString(); await w.sweep();
  assert.ok(w.bundle().orders[0].doneAt); assert.equal(w.bundle().orders[0].statusError, undefined);
});
test('شيله من التجميعة: حالته بترجع، ومابيدخلش تاني لحد ما الوقف يتفك', async () => {
  const w = world(), who = { email: 'a@x' }; await w.sweep(); const id = w.bundle().id;
  await dropPickup(w.db, 'w', 'b', id, '2', who, { call: w.call });
  assert.equal(w.salla.slug, 'under_review'); assert.equal(w.bundle().orders.length, 0); assert.deepEqual(await w.sweep(), []);
  delete w.D['w/brands/b/m/fulfillment/notes/2']; assert.deepEqual(await w.sweep(), ['2']); assert.equal(w.salla.slug, 'completed');
  w.salla.fail = true; await assert.rejects(dropPickup(w.db, 'w', 'b', id, '2', who, { call: w.call }), /فسيبناه/);
  assert.equal(w.bundle().orders.length, 1); assert.equal(w.D['w/brands/b/m/fulfillment/notes/2'], undefined);
  w.bundle().status = 'sent'; await assert.rejects(dropPickup(w.db, 'w', 'b', id, '2', who, { call: w.call }), /اتبعتت/);
});
test('اتلغى في سلة وهو مستني: بيتشال من المفتوحة بس. وغير المدفوع لو اتدفع بيتحدّث', async () => {
  const w = world(); w.salla.plan = { paid: false, due: 90 }; w.salla.extra = { payment_method: 'cod' }; await w.sweep(); assert.equal(w.bundle().orders[0].due, 90);
  w.salla.extra = {}; w.bundle().orders[0].tryAt = new Date(Date.now() - 31 * 60e3).toISOString(); await w.sweep(); assert.deepEqual([w.bundle().orders[0].paid, w.bundle().orders[0].due], [true, 0]);
  w.D['w/brands/b/orders/salla_1002'].rawStatus = 'canceled'; await w.sweep(); assert.equal(w.bundle().orders.length, 0);
});
test('اللي دخل قبل التغيير التلقائي (من غير was): حالته بتتغيّر طول ما التجميعة مفتوحة، واللي اتبعتت مابتتلمسش', async () => {
  const w = world(); await w.sweep(); const old = () => { const { was, tryAt, doneAt, ...r } = w.bundle().orders[0]; w.bundle().orders = [r]; w.salla.slug = 'under_review'; w.calls.length = 0; };
  old(); await w.sweep(); assert.equal(w.posts().length, 1); assert.deepEqual([w.bundle().orders[0].was, !!w.bundle().orders[0].doneAt], ['under_review', true]);
  old(); w.bundle().status = 'sent'; await w.sweep(); assert.equal(w.posts().length, 0);
});

// زي طلب حقيقي: الاستلام معمول شركة شحن في المتجر (type: shipment وpickable: false)
const NAMED = [{ type: 'shipment', courier_name: 'الاستلام من الفرع', tracking_number: null, ship_to: { type: 'address', country_code: 'SA', city: 'Unayzah', short_address: 'AAAA1111' } }];
test('استلام معمول كشركة شحن ودفع عند الاستلام: جاهز للتجميعة غير مدفوع، مش «مايتصدرش»', async () => {
  const keep = SHIPS[1003]; SHIPS[1003] = NAMED; ORDERS[2].features = { pickable: false };
  try { const r = await run(['3'], { dryRun: false }), p = r.plan[0];
    assert.deepEqual([p.step, p.ok, p.pickup, p.paid, p.due], ['pickup', true, true, false, 100]); assert.equal(r.calls.filter(c => c.method !== 'get').length, 0);
  } finally { SHIPS[1003] = keep; ORDERS[2].features = { pickable: true }; }
  const n = await normalizeSallaOrder({ ...order('3', { payment_method: 'cod' }), shipments: NAMED }, { brandId: 'b' });
  assert.equal(n.checks.pickup, true);
  for (const name of ['سمسا', 'أرامكس', 'Aramex Pickup Point']) assert.equal(pickupShip({ type: 'shipment', courier_name: name }), false);
});
test('المحفوظ عندنا pickup: false واسم الشركة استلام: بيدخل التجميعة لوحده ومايتعاملش كتوصيل', async () => {
  const w = world({ checks: { pickup: false, cod: true, courier: 'الاستلام من الفرع' } }); w.salla.ships = NAMED; w.salla.plan = { paid: false, due: 47.61 }; w.salla.extra = { payment_method: 'cod' };
  assert.deepEqual(await w.sweep(), ['2']); assert.deepEqual(w.posts().map(c => c[2]), ['completed']);
  w.bundle().orders[0].tryAt = new Date(Date.now() - 31 * 60e3).toISOString(); await w.sweep();
  assert.deepEqual([w.bundle().orders.length, w.bundle().orders[0].pickup, w.bundle().orders[0].due], [1, true, 47.61]); assert.equal(w.posts().length, 1);
});

// ===== استلام اتقلب توصيل =====
const ago = m => new Date(Date.now() - m * 60e3).toISOString();
const flip = async (ships, slug) => { const w = world(); await w.sweep(); w.D['w/brands/b/orders/salla_1002'].checks.pickup = false; w.salla.ships = ships; if (slug) w.salla.slug = slug;
  w.bundle().orders[0].tryAt = ago(11); w.calls.length = 0; return w; };
test('اتقلب توصيل واتصدر: سطر واحد مكان الاستلام، والسطر المكرر القديم بيتشال لوحده', async () => {
  const w = world(); await w.sweep();
  await addToBundle(w.db, 'w', 'b', 'salla', [{ ref: '2', id: 1002, courier: 'سمسا', total: 130 }], 'x');
  assert.deepEqual(w.bundle().orders.map(o => [o.ref, o.pickup, o.courier, o.total]), [['2', undefined, 'سمسا', 130]]);
  w.bundle().orders.unshift({ ref: '2', id: 1002, pickup: true, paid: true, was: 'under_review', doneAt: now }); w.calls.length = 0;
  await w.sweep(); assert.deepEqual(w.bundle().orders.map(o => o.courier), ['سمسا']); assert.equal(w.posts().length, 0);
});
test('اتقلب توصيل وليه بوليصة من سلة: سطره بيبقى توصيل بشركته ورقمها', async () => {
  const w = await flip([{ type: 'shipment', courier_name: 'سمسا', tracking_number: '291767985343', status: 'created' }]); await w.sweep();
  const [o] = w.bundle().orders; assert.deepEqual([o.pickup, o.courier, o.tracking, o.due], [undefined, 'سمسا', '291767985343', undefined]); assert.equal(w.posts().length, 0);
});
test('اتقلب توصيل ورجع للمراجعة: بيخرج من التجميعة من غير كتابة في سلة', async () => {
  const w = await flip([{ type: 'shipment', courier_name: 'سمسا' }], 'under_review'); w.D['w/brands/b/orders/salla_1002'].rawStatus = 'under_review'; await w.sweep();
  assert.equal(w.bundle().orders.length, 0); assert.equal(w.posts().length, 0);
});
test('اتقلب توصيل وهو «تم التنفيذ» من غير بوليصة: بنستنى لفّة وبعدها حالته بترجع ويخرج', async () => {
  const w = await flip([{ type: 'shipment', courier_name: 'سمسا' }]); await w.sweep(); assert.equal(w.posts().length, 0); assert.ok(w.bundle().orders[0].movedAt);
  await w.sweep(); assert.equal(w.bundle().orders.length, 1);
  w.bundle().orders[0].tryAt = ago(11); await w.sweep(); assert.deepEqual(w.posts(), [['post', 'orders/1002/status', 'under_review']]); assert.equal(w.bundle().orders.length, 0);
});
test('الشحنة لسه استلام أو سلة ماردتش بشحنات: مابنلمسوش', async () => {
  for (const ships of [[{ type: 'pickup' }], []]) { const w = await flip(ships); await w.sweep(); assert.equal(w.bundle().orders[0].pickup, true); assert.equal(w.posts().length, 0); }
});
