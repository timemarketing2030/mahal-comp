import test from 'node:test';
import assert from 'node:assert/strict';
import { factoryHandlers, receiversOf } from '../src/factory.js';
import { batchRows, isLate, isMade, isOutside, leftOf, needRows, pickItems, splitBatch } from '../src/factory-model.js';
import { packingHandlers } from '../src/packing.js';
import { actPickup } from '../src/pickups.js';
import { modulesFor, stockOnly, deskOf } from '../../src/core/permissions.js';

class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
const WS = 'w', P = 'w/brands/b', auth = e => ({ token: { email: e, email_verified: true } });
function fakeDb(D) {
  const put = (p, x) => { for (const [k, v] of Object.entries(x)) { const ks = k.split('.'), l = ks.pop(); let o = D[p]; for (const s of ks) o = o[s] ||= {}; o[l] = v; } };
  const snap = p => ({ id: p.split('/').pop(), ref: ref(p), data: () => (D[p] ? structuredClone(D[p]) : undefined) });
  const ref = p => ({ id: p.split('/').pop(), path: p, get: async () => snap(p), update: async x => { assert.ok(D[p], p); put(p, x); }, set: async x => { D[p] = x; } });
  const query = (c, fs = []) => ({ doc: id => ref(`${c}/${id}`), limit: () => query(c, fs), add: async x => { (D.events ||= []).push(x); },
    where: (f, op, v) => query(c, [...fs, d => { const x = f.split('.').reduce((o, k) => o?.[k], d); return x == null ? false : op === '>=' ? x >= v : x === v; }]),
    get: async () => ({ docs: Object.keys(D).filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/') && fs.every(f => f(D[k]))).map(snap) }) });
  return { doc: ref, collection: c => query(c), runTransaction: fn => fn({ get: r => r.get(), set: (r, x) => { D[r.path] = x; }, update: (r, x) => put(r.path, x) }) };
}
const M = (email, modules, x = {}) => ({ email, name: email.split('@')[0], brands: { b: { modules, ...x } } });
const TEAM = [{ ...M('boss@x', {}), isAdmin: true }, M('k@x', { stock: 'keeper' }), M('p@x', { packing: 'packer' }), M('f@x', { factory: 'receiver' }), M('v@x', { factory: 'viewer' }), M('m@x', {}, { manager: true })];
const DESK = { cats: [{ id: 'c1', name: 'مخمريات', parent: null }, { id: 'c2', name: 'فرع', parent: 'c1' }, { id: 'c9', name: 'براند تاني', parent: null }], rows: [{ ref: '10', name: 'أ', in: [['c1', 'c2']], variants: [], image: 'https://x/a.png' }, { ref: '11', name: 'ب', in: [['c9', null]], variants: [{ id: '5', name: '50 مل' }] }] };
function world(team = TEAM) {
  const D = { [P]: { modules: { factory: { enabled: true }, packing: { enabled: true } } }, ...Object.fromEntries(team.map(m => [`w/members/${m.email}`, m])),
    [`${P}/bundles/s1`]: { status: 'sent', sentAt: new Date(), channel: 'salla', pack: { status: 'new', by: 'm@x', to: ['p@x'], ticks: {} }, orders: [{ ref: '1', id: 11, customer: 'عميل سري', total: 500, items: [{ name: 'أ', qty: 3 }, { name: 'ب', qty: 1 }] }, { ref: '2', id: 12, items: [{ name: 'أ', qty: 2 }] }] },
    [`${P}/pickups/9`]: { ref: '9', id: 19, open: true, state: 'wait', paid: true, items: [{ name: 'ج', qty: 1 }] },
    [`${P}/orders/salla_11`]: { channel: 'salla', number: '1', rawStatus: 'completed', items: [] } };
  const db = fakeDb(D), sent = [], cleared = [], deps = { db, WS, HttpsError, notify: async (to, p) => { sent.push({ to, ...p }); }, clear: async k => { cleared.push(k); }, members: async () => team, files: {}, desk: async () => DESK };
  const f = factoryHandlers(deps), k = packingHandlers(deps);
  return { D, db, sent, cleared, fac: (e, x) => f(auth(e), { brandId: 'b', ...x }), pack: (e, x) => k(auth(e), { brandId: 'b', ...x }), job: id => D[`${P}/m/factory/jobs/${id}`] };
}
const all = [{ k: 0, qty: 3 }, { k: 1, qty: 1 }];

test('اختيار المنتجات: العدد مايزيدش عن الطلب ولا عن اللي لسه مارحش المصنع، والاسم من الطلب', () => {
  const items = [{ name: 'أ', qty: 3 }, { name: 'ب', qty: 1 }], jobs = [{ items: [{ k: 0, qty: 2 }] }];
  assert.deepEqual(leftOf(items, jobs), [1, 1]);
  assert.deepEqual(pickItems(items, [{ k: 0, qty: 1, name: 'مزوّر' }], jobs), [{ k: 0, name: 'أ', qty: 1, of: 3, done: false }]);
  for (const [w, re] of [[[{ k: 0, qty: 2 }], /الباقي منه في الطلب 1/], [[], /واحد على الأقل/], [[{ k: 5, qty: 1 }], /مش في الطلب/], [[{ k: 0, qty: 0.5 }], /عدد صحيح/], [[{ k: 1, qty: 1 }, { k: 1, qty: 1 }], /مش في الطلب/]]) assert.throws(() => pickItems(items, w, jobs), re);
});
test('المجهز يبعت جزء من الطلب، والمصنع بيشوفه من غير اسم العميل ولا سعر، والطلب مايتعلّمش «جهز» لحد ما يستلمه', async () => {
  const w = world(), r = await w.fac('p@x', { action: 'send', id: 's1', ref: '1', items: [{ k: 0, qty: 2 }], note: 'بسرعة' });
  assert.deepEqual([r.to, w.sent[0].to, w.sent[0].link], [['f'], ['f@x'], '#/b/factory']);
  const seen = await w.fac('f@x', {}); assert.deepEqual([seen.jobs[0].items[0].qty, seen.jobs[0].items[0].of, seen.jobs[0].note], [2, 3, 'بسرعة']); assert.ok(!/سري|500/.test(JSON.stringify(seen)));
  assert.equal((await w.pack('p@x', {})).bundles[0].orders[0].factory[0].status, 'new');
  assert.deepEqual([(await w.pack('p@x', { action: 'count' })).orders, (await w.fac('f@x', { action: 'count' })).fresh], [1, 1]);
  await assert.rejects(w.pack('p@x', { action: 'tick', id: 's1', ref: '1', on: true }), /في التصنيع والتعبئة/);
  await assert.rejects(w.fac('p@x', { action: 'send', id: 's1', ref: '1', items: all }), /الباقي منه/);
  await w.fac('f@x', { action: 'start', id: r.id, due: '2027-01-02' }); assert.deepEqual([w.job(r.id).status, w.job(r.id).due], ['making', '2027-01-02']);
  await assert.rejects(w.fac('p@x', { action: 'got', id: r.id }), /لوحده/);
  await w.fac('f@x', { action: 'ready', id: r.id }); assert.deepEqual([...w.sent.at(-1).to], ['p@x']); assert.equal(w.sent.at(-1).link, '#/b/packing');
  const back = (await w.pack('p@x', {})).bundles[0].orders[0]; assert.ok(back.made.at && !back.factory); assert.equal((await w.pack('p@x', { action: 'count' })).factoryReady, 1);
  assert.equal((await w.pack('p@x', { action: 'tick', id: 's1', ref: '1', on: true })).ok, true);
  assert.ok(w.cleared.includes('factoryReady:b:s1_1')); assert.equal((await w.fac('f@x', {})).jobs[0].status, 'ready');
  await assert.rejects(w.fac('f@x', { action: 'ready', id: r.id, on: false }), /جهّز الطلب/);
});
test('«جهزت الباقي»: اللي في المصنع بيفضل، والتجميعة ماتتقفلش لحد ما يرجع ويتعلّم', async () => {
  const w = world(), b = () => w.D[`${P}/bundles/s1`].pack, { id } = await w.fac('p@x', { action: 'send', id: 's1', ref: '1', items: all });
  assert.deepEqual((await w.pack('p@x', { action: 'done', id: 's1' })).held, ['1']);
  assert.deepEqual([b().status, Object.keys(b().ticks)], ['new', ['2']]);
  await w.fac('f@x', { action: 'ready', id });
  assert.equal((await w.pack('p@x', { action: 'tick', id: 's1', ref: '1', on: true })).done, true); assert.equal(b().status, 'done');
});
test('التجميعة القديمة اللي منها طلب في المصنع بتفضل ظاهرة للمجهز', async () => {
  const w = world(), b = w.D[`${P}/bundles/s1`], { id } = await w.fac('p@x', { action: 'send', id: 's1', ref: '1', items: all }); b.sentAt = new Date(Date.now() - 40 * 864e5);
  assert.equal((await w.pack('p@x', {})).bundles.length, 1);
  await w.fac('f@x', { action: 'ready', id }); assert.equal((await w.pack('p@x', {})).bundles.length, 1);
});
test('الترجيع والتراجع: المصنع بيتبلّغ يوقف، ومايقدرش يكمّل على اللي اترجع', async () => {
  const w = world(), { id } = await w.fac('p@x', { action: 'send', id: 's1', ref: '1', items: all });
  await w.fac('f@x', { action: 'item', id, k: 0 }); assert.equal(w.job(id).status, 'making');
  await w.fac('f@x', { action: 'ready', id }); await w.fac('f@x', { action: 'ready', id, on: false }); assert.deepEqual([w.job(id).status, w.job(id).items.map(i => i.done)], ['making', [true, false]]);
  await w.fac('p@x', { action: 'back', id }); assert.match(w.sent.at(-1).title, /وقّف/); assert.equal(w.job(id).open, false);
  await assert.rejects(w.fac('f@x', { action: 'ready', id }), /رجّع/);
  await w.fac('p@x', { action: 'back', id, on: false }); assert.deepEqual([w.job(id).status, w.job(id).open], ['making', true]);
});
test('استلام من الفرع: ينفع يتبعت، ومايتسلّمش للعميل وهو في المصنع. واللي اتلغى في المتجر بيتعلّم', async () => {
  const w = world(), { id } = await w.fac('p@x', { action: 'send', ref: '9', items: [{ k: 0, qty: 1 }] });
  assert.equal((await w.pack('p@x', {})).pickups[0].factory.length, 1);
  await assert.rejects(actPickup(w.db, WS, 'b', 'done', '9', { email: 'p@x' }, { call: async () => ({ status: 200, body: {} }) }), /في التصنيع/);
  assert.equal(w.D[`${P}/pickups/9`].open, true);
  w.D[`${P}/orders/salla_19`] = { channel: 'salla', number: '9', rawStatus: 'canceled' };
  assert.equal((await w.fac('f@x', {})).jobs.find(j => j.id === id).cancelled, true);
});
test('الصلاحيات: المصنع مايبعتش ولا يستلم، والمجهز مايعلّمش «خلص»، والمشاهد قراية بس، والقسم المقفول مابيبعتش', async () => {
  const w = world(), x = { action: 'send', id: 's1', ref: '1', items: all };
  await assert.rejects(w.fac('f@x', x), /لمجهز المحل/); const { id } = await w.fac('p@x', x);
  for (const e of ['p@x', 'v@x']) await assert.rejects(w.fac(e, { action: 'ready', id }), { code: 'permission-denied' });
  await assert.rejects(w.fac('p@x', {}), { code: 'permission-denied' }); assert.equal((await w.fac('v@x', {})).jobs.length, 1);
  w.D[P].modules.factory.enabled = false; await assert.rejects(w.fac('p@x', { ...x, ref: '2', items: [{ k: 0, qty: 1 }] }), /مش مفعّل/); assert.equal((await w.pack('p@x', {})).factory.on, false);
});
test('مين بيوصله: مستلم الطلبات، ولو مفيش يبقى مدير البراند. ومدير البراند ينفع ياخد الدور', () => {
  assert.deepEqual(receiversOf(TEAM, 'b').map(m => m.email), ['f@x']); assert.deepEqual(receiversOf(TEAM.filter(m => m.email !== 'f@x'), 'b').map(m => m.email), ['m@x']);
  const both = M('ali@x', { factory: 'receiver' }, { manager: true, focus: ['content'] }); assert.deepEqual(receiversOf([TEAM[2], both], 'b').map(m => m.email), ['ali@x']);
  const b = { id: 'b', channels: [{ type: 'salla', status: 'live' }], modules: { factory: { enabled: true }, packing: { enabled: true } } }, ids = m => modulesFor(m, b).map(x => x.id);
  assert.ok(ids(both).includes('factory')); assert.ok(!ids({ ...both, brands: { b: { ...both.brands.b, modules: {} } } }).includes('factory'));
  assert.equal(stockOnly(TEAM[3], [b]), b); assert.equal(deskOf(TEAM[3], b), 'factory');
});
test('المطلوب تصنيعه بيجمع نفس المنتج، والمتأخر = فات ميعاده أو يومين من غير ميعاد', () => {
  const now = Date.now(), at = h => new Date(now - h * 36e5).toISOString(), j = (id, ref, x = {}) => ({ id, ref, status: 'new', at: at(1), items: [{ k: 0, name: 'أ', qty: 2 }], ...x });
  const rows = needRows([j('1', '1'), j('2', '2', { items: [{ k: 0, name: 'أ', qty: 3 }, { k: 1, name: 'ب', qty: 1, done: true }, { k: 2, name: 'أ', qty: 1, opts: [{ name: 'حجم', values: ['50'] }] }] }), j('3', '3', { status: 'ready' }), j('4', '4', { cancelled: true })]);
  assert.deepEqual(rows.map(r => [r.name, r.qty, r.refs]), [['أ', 5, ['1', '2']], ['أ', 1, ['2']]]);
  assert.deepEqual([isLate(j('1', '1')), isLate(j('1', '1', { at: at(50) })), isLate(j('1', '1', { at: at(50), due: '2999-01-01' })), isLate(j('1', '1', { due: '2020-01-01' })), isLate(j('1', '1', { due: '2020-01-01', status: 'ready' }))], [false, true, false, true, false]);
});

test('للمخزون من غير طلب عميل: مسؤول المخزون يطلب، والمصنع يخلّص فبتستناه يزوّد الكمية، ومفيش طلبين لنفس المنتج', async () => {
  const w = world(), x = { action: 'make', ref: '10', qty: 20, note: 'آخر قطعة' }, { id } = await w.fac('k@x', x);
  assert.deepEqual([w.job(id).stock, w.job(id).items[0].name, w.job(id).items[0].qty, w.sent[0].to], [true, 'أ', 20, ['f@x']]);
  await assert.rejects(w.fac('k@x', x), /مطلوب من المصنع خلاص/); await assert.rejects(w.fac('k@x', { ...x, ref: '11', qty: 0 }), /عدد صحيح/); await assert.rejects(w.fac('k@x', { ...x, ref: '99' }), /مش في القايمة/);
  await w.fac('k@x', { ...x, ref: '11', vid: '5' }); await assert.rejects(w.fac('f@x', x), { code: 'permission-denied' });
  await assert.rejects(w.fac('k@x', { action: 'got', id }), /لسه/); await assert.rejects(w.fac('f@x', { action: 'back', id }), { code: 'permission-denied' });
  await w.fac('f@x', { action: 'ready', id }); assert.deepEqual([w.job(id).open, w.sent.at(-1).to, w.sent.at(-1).link], [true, ['k@x'], '#/b/stock']); assert.equal((await w.fac('k@x', { action: 'count' })).stockReady, 1);
  await w.fac('k@x', { action: 'got', id }); assert.equal(w.job(id).open, false); await w.fac('k@x', { action: 'got', id, on: false }); assert.deepEqual([w.job(id).status, w.job(id).open], ['ready', true]);
  assert.equal((await w.fac('k@x', { action: 'stock' })).jobs.length, 2); assert.deepEqual(needRows((await w.fac('f@x', {})).jobs).map(r => [r.name, r.stock, r.refs]), [['ب', 20, []]]);
});
test('اللي بنصنعه: القسم بفروعه، والمنتج لوحده بيغلب، واللي مش معروف الزرار بيفضل عليه', async () => {
  const w = world(), [a, b] = DESK.rows; assert.equal(isMade(a, null), null); assert.deepEqual((await w.pack('p@x', {})).factory.not, []);
  await w.fac('k@x', { action: 'madeSet', cats: ['c1', 'مزوّر'] }); const cfg = () => w.D[`${P}/m/factory/config/made`];
  assert.deepEqual([cfg().cats, isMade(a, cfg()), isMade(b, cfg()), (await w.pack('p@x', {})).factory.not], [['c1'], true, false, ['ب']]);
  assert.deepEqual([isOutside({ name: 'ب' }, ['ب']), isOutside({ name: 'x', our: 'ب · K1' }, ['ب']), isOutside({ name: 'جديد' }, ['ب'])], [true, true, false]);
  await w.fac('f@x', { action: 'madeSet', ref: '11', made: true }); await w.fac('f@x', { action: 'madeSet', ref: '10', made: false }); assert.deepEqual([isMade(a, cfg()), isMade(b, cfg()), cfg().not], [false, true, ['ا']]);
  await w.fac('f@x', { action: 'madeSet', ref: '10', made: null }); assert.equal(isMade(a, cfg()), true);
  assert.equal((await w.fac('f@x', { action: 'made' })).cats[0].n, 1); await assert.rejects(w.fac('p@x', { action: 'madeSet', cats: [] }), { code: 'permission-denied' });
});
test('الخامات الناقصة: بتوصل لمدير النظام، واللي سجّلها يعرف لما تتطلب، والمحل مايشوفهاش', async () => {
  const w = world(), { id } = await w.fac('f@x', { action: 'matNew', name: 'زجاجات', qty: '200', urgent: true }); assert.deepEqual([w.sent[0].to, /مستعجلة/.test(w.sent[0].title)], [['boss@x'], true]);
  assert.equal((await w.fac('boss@x', { action: 'count' })).mats, 1); await w.fac('boss@x', { action: 'matSet', id, status: 'ordered' });
  assert.deepEqual([w.sent.at(-1).to, w.cleared.at(-1), (await w.fac('f@x', {})).mats[0].status], [['f@x'], `factoryMat:b:${id}`, 'ordered']);
  await w.fac('f@x', { action: 'matSet', id, status: 'came' }); assert.equal((await w.fac('f@x', {})).mats[0].open, false);
  for (const e of ['p@x', 'k@x', 'v@x']) await assert.rejects(w.fac(e, { action: 'matNew', name: 'x' }), { code: 'permission-denied' }); await assert.rejects(w.fac('f@x', { action: 'matNew', name: ' ' }), /اسم الخامة/);
});

test('التجميعة مرة واحدة: المطلوب بيتجمع بالعدد، واللي في المحل بيكفّي أول الطلبات', () => {
  const orders = [{ ref: '1', items: [{ name: 'أ', qty: 3 }, { name: 'ب', qty: 1 }] }, { ref: '2', items: [{ name: 'أ', qty: 2 }], factory: [{ items: [{ k: 0, qty: 1 }] }] }, { ref: '3', ready: true, items: [{ name: 'أ', qty: 9 }] }];
  const [a, ...rest] = batchRows(orders, ['ب']); assert.deepEqual([a.max, a.at.map(x => x.n), rest.length], [4, [3, 1], 0]);
  assert.deepEqual(splitBatch([{ row: a, qty: 4 }]), [{ ref: '1', items: [{ k: 0, qty: 3 }] }, { ref: '2', items: [{ k: 0, qty: 1 }] }]);
  assert.deepEqual(splitBatch([{ row: a, qty: 2 }]), [{ ref: '1', items: [{ k: 0, qty: 1 }] }, { ref: '2', items: [{ k: 0, qty: 1 }] }]);
  assert.deepEqual(splitBatch([{ row: a, qty: 1 }]), [{ ref: '2', items: [{ k: 0, qty: 1 }] }]);
});
test('إرسال التجميعة: طلبية لكل طلب وإشعار واحد، والتراجع بيسيب اللي المصنع بدأ فيه', async () => {
  const w = world(), orders = [{ ref: '1', items: [{ k: 0, qty: 3 }] }, { ref: '2', items: [{ k: 0, qty: 2 }] }], jobs = () => Object.entries(w.D).filter(([k]) => k.includes('/factory/jobs/'));
  await assert.rejects(w.fac('f@x', { action: 'sendAll', id: 's1', orders }), /لمجهز المحل/);
  await assert.rejects(w.fac('p@x', { action: 'sendAll', id: 's1', orders: [orders[0], { ref: '2', items: [{ k: 0, qty: 9 }] }] }), /الباقي منه/); assert.equal(jobs().length, 0);
  await assert.rejects(w.fac('p@x', { action: 'sendAll', id: 's1', orders: [orders[0], orders[0]] }), /ناقص/);
  const r = await w.fac('p@x', { action: 'sendAll', id: 's1', orders }); assert.deepEqual([r.orders, r.pieces, w.sent.length, w.sent[0].body], [2, 5, 1, 'أ × 5']);
  const [one, two] = ['1', '2'].map(x => jobs().find(([, j]) => j.ref === x)[0].split('/').pop());
  await w.fac('f@x', { action: 'start', id: one }); assert.ok(w.cleared.includes(`factory:b:${r.batch}`));
  assert.deepEqual(await w.fac('p@x', { action: 'backAll', batch: r.batch }), { ok: true, back: 1, kept: 1 }); assert.deepEqual([w.job(one).open, w.job(two).open], [true, false]);
  await w.fac('f@x', { action: 'ready', id: one }); assert.ok((await w.pack('p@x', {})).bundles[0].orders.find(o => o.ref === '1').made);
});

test('المجهز يطلب كذا منتج بالعدد من غير طلب: طلبية لكل مقاس وإشعار واحد، والتراجع بيلغيهم', async () => {
  const w = world(), items = [{ ref: '10', qty: 20 }, { ref: '11', vid: '5', qty: 3 }], jobs = () => Object.entries(w.D).filter(([k]) => k.includes('/factory/jobs/')).map(([k, j]) => ({ id: k.split('/').pop(), ...j }));
  const p = await w.fac('p@x', { action: 'products' }); assert.deepEqual([p.to, p.rows.map(r => [r.ref, r.made, r.variants.length])], [['f'], [['10', null, 0], ['11', null, 1]]]);
  await assert.rejects(w.fac('f@x', { action: 'products' }), /لمجهز المحل/); await assert.rejects(w.fac('v@x', { action: 'makeAll', items }), /لمجهز المحل/);
  await assert.rejects(w.fac('p@x', { action: 'makeAll', items: [items[0], { ref: '11', qty: 1 }] }), /اختار مقاس/); await assert.rejects(w.fac('p@x', { action: 'makeAll', items: [{ ref: '10', qty: 1.5 }] }), /عدد صحيح/); assert.equal(jobs().length, 0);
  const r = await w.fac('p@x', { action: 'makeAll', items, note: 'للعرض' }); assert.deepEqual([r.kinds, r.pieces, jobs().length, w.sent.length, w.sent[0].title], [2, 23, 2, 1, '🏭 مطلوب تصنيع للمخزون: 23 قطعة']);
  assert.deepEqual((await w.fac('p@x', { action: 'products' })).open.map(x => x.qty), [20, 3]); assert.equal((await w.pack('p@x', {})).factory.jobs.length, 2);
  await assert.rejects(w.fac('p@x', { action: 'makeAll', items: [items[0]] }), /مطلوب من المصنع خلاص/);
  const one = jobs().find(j => j.pid === '10').id; await w.fac('f@x', { action: 'start', id: one });
  assert.deepEqual(await w.fac('p@x', { action: 'backAll', batch: r.batch }), { ok: true, back: 1, kept: 1 });
  await w.fac('f@x', { action: 'ready', id: one }); assert.equal(w.job(one).open, true); await assert.rejects(w.fac('p@x', { action: 'got', id: one }), /لمسؤول المخزون/);
});
