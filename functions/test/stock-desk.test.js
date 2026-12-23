import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/products.js';
import { homeChannel, otherChannels, findItem, onChannel, channelQty, nextQty, deskRows, cleanIdea, ideaRequest, ideaRows, lowList, lowNews, catPlacer, cleanPrice, samePrice, priceRows } from '../src/stock-model.js';
import { changePrice } from '../src/stock-desk.js';
import { changeHome, changeStock } from '../src/stock-desk.js';
import { stockOnly } from '../../src/core/permissions.js';

const brand = { modules: {}, channels: [{ type: 'salla', status: 'live' }, { type: 'trendyol', status: 'live' }, { type: 'amazon', status: 'live' }] };
// سلة وهمية بنفس شكل الـ API
const fakeSalla = (p, { strict = false, stuck = false } = {}) => {
  const log = [];
  const send = async (a, ref, x) => { log.push(['PUT', x]); if (strict && !x.name) throw new Error('سلة ردت 422: name'); if (!stuck) { p.quantity = x.quantity; p.unlimited_quantity = false; if (x.quantity === 0) p.status = 'out'; } return p; };
  send.get = async () => structuredClone(p);
  send.status = async (ref, s) => { log.push(['status', s]); p.status = s; };
  send.variant = async (ref, v, x) => { log.push(['variant', v.id, x]); const k = p.skus.find(s => String(s.id) === v.id); k.stock_quantity = x.stock_quantity; k.unlimited_quantity = false; };
  return { send, log };
};
const base = () => ({ id: 1, name: 'عود', sku: 'Oud_1', status: 'sale', quantity: 5, unlimited_quantity: false, price: { amount: 80 }, regular_price: { amount: 100 }, sale_price: { amount: 80 }, skus: [] });

test('المخزون: الكمية الجديدة وحدودها', () => {
  assert.equal(nextQty(5, { mode: 'add', n: 3 }), 8); assert.equal(nextQty(5, { mode: 'add', n: -5 }), 0);
  assert.equal(nextQty(null, { mode: 'set', n: 4 }), 4); assert.equal(nextQty(5, { mode: 'out' }), 0);
  assert.throws(() => nextQty(5, { mode: 'add', n: -6 }), /مفيش غير 5/); assert.throws(() => nextQty(null, { mode: 'add', n: 1 }), /مفتوحة/);
  for (const n of [1.5, 'x', undefined, NaN, -1]) assert.throws(() => nextQty(5, { mode: 'set', n }));
});

test('المخزون: المتجر الأساسي والمنصات والربط، والصفر صفر على الكل، وFBA برّه', () => {
  assert.equal(homeChannel(brand), 'salla'); assert.deepEqual(otherChannels(brand), ['trendyol', 'amazon']);
  assert.equal(homeChannel({ channels: [{ type: 'amazon', status: 'live' }] }), null);
  const it = { id: 'a', sku: 'Oud_1', perChannel: { trendyol: { qty: 2 } } };
  assert.equal(channelQty(it, 9, 'trendyol'), 2); assert.equal(channelQty(it, 0, 'trendyol'), 0); assert.equal(channelQty(null, 9, 'amazon', { qtyMax: 4 }), 4);
  assert.equal(findItem([it], { ref: '1', sku: 'oud_1' }, 'salla').id, 'a');
  assert.equal(onChannel(it, null, [{ ref: 'x', channel: 'amazon', sku: 'Oud_1', managedStock: true }], 'amazon'), null);
  const v = deskRows({ brand, items: [{ ...it, qty: 7, cost: 3 }], settings: { stock: { shared: true } }, remotes: [{ ref: '1', channel: 'salla', sku: 'Oud_1', name: 'عود', price: 9, cost: 3, qty: 5, status: 'live', images: [] }, { ref: 'T', channel: 'trendyol', sku: 'oud_1', qty: 5 }] });
  assert.equal(v.rows[0].qty, 5); assert.equal(v.rows[0].pool, 7); assert.deepEqual(v.rows[0].on, ['trendyol']);
  assert.ok(!/cost|profit|margin/i.test(JSON.stringify(v)), 'مفيش تكلفة ولا ربح في الشاشة (سعر البيع بس)');
  const c = deskRows({ brand, remotes: [{ ref: '1', channel: 'salla', name: 'أ', category: 'عود', status: 'live' }, { ref: '2', channel: 'salla', name: 'ب', category: 'عود', status: 'hidden' }, { ref: '3', channel: 'salla', name: 'ج', categories: [{ id: '9', name: 'مباخر' }], status: 'out' }, { ref: '4', channel: 'salla', name: 'د', status: 'live' }] });
  assert.deepEqual(c.rows.map(r => [r.ref, r.cat]), [['1', 'عود'], ['3', 'مباخر'], ['4', null]], 'المخفي مابيظهرش، وكل منتج بقسمه');
});

test('المخزون: مقاسات سلة باسمها وكميتها', () => {
  const r = P.fromChannel.salla({ ...base(), options: [{ values: [{ id: 7, name: 'تولة' }] }], skus: [{ id: 3, sku: 'S', stock_quantity: 4, related_option_values: [7] }, { id: 4, unlimited_quantity: true }] });
  assert.equal(r.variants[0].name, 'تولة'); assert.equal(r.variants[0].qty, 4); assert.equal(r.variants[1].qty, null);
});

test('سلة: الفرق على كمية المتجر دلوقتي، والكمية بس اللي بتتبعت، ولو طلبت باقي الحقول بتتبعت زي ما هي', async () => {
  let f = fakeSalla(base()), r = await changeHome('salla', f.send, { ref: '1', mode: 'add', n: 2 });
  assert.equal(r.to, 7); assert.deepEqual(f.log, [['PUT', { quantity: 7, unlimited_quantity: false }]]);
  f = fakeSalla(base(), { strict: true }); await changeHome('salla', f.send, { ref: '1', mode: 'set', n: 9 });
  assert.deepEqual(f.log[1][1], { quantity: 9, unlimited_quantity: false, name: 'عود', price: 100, sale_price: 80 });
  f = fakeSalla({ ...base(), quantity: 0, status: 'out' }); r = await changeHome('salla', f.send, { ref: '1', mode: 'set', n: 3 });
  assert.deepEqual(f.log[1], ['status', 'sale']);
  await assert.rejects(changeHome('salla', fakeSalla(base(), { stuck: true }).send, { ref: '1', mode: 'set', n: 9 }), /ماثبّتش/);
});

test('سلة: «نفد» للمفتوح والمقاسات = حالة المنتج، والمخفي مابيظهرش، والمقاس لوحده', async () => {
  const p = { ...base(), quantity: null, unlimited_quantity: true }, f = fakeSalla(p);
  assert.equal((await changeHome('salla', f.send, { ref: '1', mode: 'out' })).state, 'out'); assert.equal(p.unlimited_quantity, true);
  const b = await changeHome('salla', f.send, { ref: '1', mode: 'back' }); assert.equal(b.state, 'sale'); assert.equal(b.to, null);
  await assert.rejects(changeHome('salla', fakeSalla({ ...p, status: 'hidden' }).send, { ref: '1', mode: 'out' }), /مخفي/);
  const g = fakeSalla({ ...base(), skus: [{ id: 3, sku: 'S', stock_quantity: 4 }] });
  assert.equal((await changeHome('salla', g.send, { ref: '1', vid: '3', mode: 'add', n: -1 })).to, 3);
  await assert.rejects(changeHome('salla', g.send, { ref: '1', mode: 'set', n: 1 }), /مقاسات/);
});

// Firestore وهمي صغير
const fakeDb = seed => {
  const D = new Map(Object.entries(seed)); let n = 0;
  const inc = (cur, v) => v && typeof v === 'object' && 'operand' in v ? (cur || 0) + v.operand : v;
  const snap = k => ({ id: k.split('/').pop(), exists: D.has(k), data: () => D.get(k) });
  const doc = k => ({ get: async () => snap(k), set: async v => D.set(k, v), update: async v => { const o = D.get(k); D.set(k, { ...o, ...Object.fromEntries(Object.entries(v).map(([a, b]) => [a, inc(o[a], b)])) }); }, delete: async () => D.delete(k) });
  return { D, doc, collection: c => ({ get: async () => ({ docs: [...D.keys()].filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).map(snap) }), add: async v => D.set(`${c}/${++n}`, v) }) };
};
const B = 'w/brands/b', who = { email: 'k@x', name: 'ك' };
const world = (p, { shared = false, itemQty = 5, bad = false } = {}) => {
  const db = fakeDb({ [B]: brand, [`${B}/m/products/config/settings`]: { stock: { shared }, channels: {} }, [`${B}/m/products/items/a`]: { sku: 'Oud_1', name: 'عود', price: 100, qty: itemQty },
    [`${B}/m/products/remote/salla_1`]: P.fromChannel.salla(p), [`${B}/m/products/remote/trendyol_T`]: { ref: 'T', channel: 'trendyol', sku: 'Oud_1', qty: 5, status: 'live' }, [`${B}/m/products/remote/amazon_A`]: { ref: 'A', channel: 'amazon', sku: 'Oud_1', qty: 5, managedStock: true } });
  const sent = [], s = fakeSalla(p);
  const deps = { channelOf: async () => ({ s: {} }), senderFor: async type => type === 'salla' ? s.send : async (a, ref, x) => { if (bad) throw new Error('وقعت'); sent.push([type, ref, x]); return { _unified: { ref, channel: type, sku: 'Oud_1', qty: 0, status: 'live' } }; } };
  return { db, deps, sent, run: x => changeStock(db, 'w', 'b', { ref: '1', ...x }, who, deps) };
};

test('التغيير بينزل على المتجر والكتالوج وباقي المنصات (من غير FBA) ويتسجل', async () => {
  const w = world(base()), r = await w.run({ mode: 'add', n: 3 });
  assert.deepEqual([r.from, r.to], [5, 8]); assert.deepEqual(w.sent, [['trendyol', 'T', { quantity: 8 }]]);
  assert.equal(w.db.D.get(`${B}/m/products/items/a`).qty, 8); assert.equal(w.db.D.get(`${B}/m/products/remote/trendyol_T`).qty, 8);
  assert.equal(w.db.D.get(`${B}/m/stock/moves/1`).by, 'k@x');
});

test('المخزون الواحد شغّال: الفرق على المخزون العام مش على المتجر', async () => {
  const w = world(base(), { shared: true, itemQty: 4 }), r = await w.run({ mode: 'add', n: 3 });
  assert.equal(r.to, 7); assert.equal(w.db.D.get(`${B}/m/products/items/a`).qty, 7);
});

test('منصة وقعت بترجع باسمها والباقي بيكمل، والمتجر لو وقع مفيش حاجة بتتغير', async () => {
  const r = await world(base(), { bad: true }).run({ mode: 'set', n: 2 });
  assert.equal(r.others[0].ok, false); assert.equal(r.to, 2);
  const w = world(base()); await assert.rejects(w.run({ mode: 'add', n: -9 }));
  assert.equal(w.db.D.get(`${B}/m/products/items/a`).qty, 5); assert.equal(w.sent.length, 0);
});

test('منتج مفتوح: «نفد» بيقفله على كل المنصات و«رجع متوفر» بيرجّع كمياتها القديمة', async () => {
  const w = world({ ...base(), quantity: null, unlimited_quantity: true }, { itemQty: null });
  await w.run({ mode: 'out' }); assert.deepEqual(w.sent.at(-1), ['trendyol', 'T', { quantity: 0 }]);
  assert.equal(w.db.D.get(`${B}/m/products/items/a`).qty, null);
  await w.run({ mode: 'back' }); assert.deepEqual(w.sent.at(-1), ['trendyol', 'T', { quantity: 5 }]);
  assert.ok(!w.db.D.has(`${B}/m/stock/out/salla_1`));
});

test('الرفع من الكتالوج مابيرجّعش منتج اتعلّم «نفد» متاح', () => {
  const it = { sku: 'A', name: 'جديد', price: 100, qty: null, status: 'live' }, remote = { ref: '1', channel: 'salla', sku: 'A', name: 'قديم', price: 100, qty: null, status: 'out' };
  assert.equal(P.planPush('salla', it, remote, {}).statusTo, undefined);
  assert.equal(P.planPush('salla', { ...it, qty: 5 }, remote, {}).statusTo, 'sale');
  assert.equal(P.planPush('salla', { ...it, status: 'hidden' }, remote, {}).statusTo, 'hidden');
});

test('اللي شغله المخزون بس بيفتح على شاشته', () => {
  const b = { id: 'b', modules: { stock: { enabled: true }, orders: { enabled: true } } }, m = mods => ({ brands: { b: { modules: mods } } });
  assert.equal(stockOnly(m({ stock: 'keeper' }), [b]), b); assert.equal(stockOnly(m({ stock: 'keeper', orders: 'viewer' }), [b]), null); assert.equal(stockOnly({ isAdmin: true }, [b]), null);
});

test('اقتراح منتج: اسم أو صورة، والسعر اختياري، وشكل الطلب اللي بيدخل الرحلة', () => {
  const img = 'data:image/jpeg;base64,AAAA';
  assert.deepEqual(cleanIdea({ name: ' مبخرة ' }), { name: 'مبخرة', notes: '', price: null, image: '' });
  assert.equal(cleanIdea({ image: img }).name, ''); assert.equal(cleanIdea({ name: 'x', price: '٤٥.5' }).price, 45.5);
  assert.throws(() => cleanIdea({}), /اسم المنتج أو/); assert.throws(() => cleanIdea({ name: 'x', price: 'غالي' }), /رقم/);
  assert.throws(() => cleanIdea({ image: 'https://evil/x.jpg' }), /مش مقروءة/); assert.throws(() => cleanIdea({ image: 'data:image/svg+xml;base64,AAAA' }), /مش مقروءة/);
  const q = ideaRequest({ name: '', by: 'k@x', byName: 'سعد', price: 45, notes: 'العملاء بيسألوا', image: 'https://img/1.jpg' });
  assert.match(q.name, /مقترح/); assert.match(q.notes, /سعد/); assert.match(q.notes, /45/); assert.match(q.notes, /\nالصورة: https:\/\/img\/1\.jpg$/);
  const all = [{ id: '1', by: 'k@x', at: '2026-01-01', status: 'approved' }, { id: '2', by: 'z@x', at: '2026-01-02', status: 'new' }, { id: '3', by: 'k@x', at: '2026-01-03', status: 'approving' }];
  assert.deepEqual(ideaRows(all, 'keeper', 'k@x').map(x => x.id), ['3', '1']); assert.equal(ideaRows(all, 'keeper', 'k@x')[0].status, 'new');
  assert.deepEqual(ideaRows(all, 'manager', 'm@x').map(x => x.id), ['3', '2', '1']);
});

test('المخزون: إشعار «قرب يخلص» للجديد بس', () => {
  const rows = [{ ref: '1', name: 'أ', qty: 3, status: 'live', variants: [] }, { ref: '2', name: 'ب', qty: 0, status: 'out', variants: [] }, { ref: '3', name: 'ج', qty: null, status: 'live', variants: [] }, { ref: '4', name: 'د', qty: 9, status: 'live', variants: [{ id: '7', name: 'تولة', qty: 1 }, { id: '8', name: 'ربع', qty: 0 }] }, { ref: '5', name: 'هـ', qty: 2, status: 'out', variants: [] }, { ref: '6', name: 'و', qty: 4, status: 'live', variants: [] }];
  const list = lowList(rows);
  assert.deepEqual(list.map(x => x.key), ['1', '4:7']);
  assert.equal(lowNews(['1', '4:7'], list), null);
  const n = lowNews(['1'], list);
  assert.equal(n.fresh.length, 1); assert.match(n.title, /منتج قرب يخلص/); assert.match(n.body, /د · تولة \(فاضل 1\)/);
  const many = lowNews([], Array.from({ length: 6 }, (_, i) => ({ key: String(i), name: 'م' + i, qty: 2 })));
  assert.match(many.title, /6 منتجات/); assert.match(many.body, /و3 غيرهم/);
});

test('المخزون: القسم الرئيسي والفرعي من شجرة المتجر', () => {
  const tree = [{ id: '1', name: 'منتجات', parent: null }, { id: '2', name: 'عطور', parent: '1' }, { id: '3', name: 'نسائي', parent: '2' }, { id: '9', name: 'عروض', parent: null }];
  const C = catPlacer(tree, [{ categories: [{ id: '5', name: 'مسك', parent: '1' }] }]);
  assert.deepEqual(C.place({ categories: [{ id: '3', name: 'نسائي', parent: '2' }, { id: '9', name: 'عروض' }] }), [['1', '2'], ['9', null]]);
  assert.deepEqual(C.place({ categories: [{ id: '1', name: 'منتجات' }, { id: '5', name: 'مسك', parent: '1' }] }), [['1', '5']], 'الرئيسي لوحده بيتشال لو المنتج في فرعي منه');
  assert.deepEqual(C.place({ categories: [{ id: '1', name: 'منتجات' }] }), [['1', null]]);
  assert.deepEqual(C.place({ category: 'قديم', categories: [] }), [['n:قديم', null]]);
  assert.deepEqual(C.place({ categories: [{ id: '70', name: 'يتيم', parent: '404' }] }), [['70', null]], 'أب مش معروف = قسم رئيسي');
  assert.deepEqual(C.place({}), []);
  const cats = Object.fromEntries(C.cats().map(c => [c.id, c]));
  assert.equal(cats['2'].parent, '1'); assert.equal(cats['5'].parent, '1'); assert.equal(cats['1'].parent, null); assert.equal(cats['3'], undefined); assert.equal(cats['n:قديم'].name, 'قديم');
  const v = deskRows({ brand: { channels: [{ type: 'salla', status: 'live' }] }, tree, remotes: [{ ref: '1', channel: 'salla', name: 'أ', status: 'live', categories: [{ id: '3', name: 'نسائي', parent: '2' }] }] });
  assert.deepEqual(v.rows[0].in, [['1', '2']]); assert.deepEqual(v.cats.map(c => c.name).sort(), ['عطور', 'منتجات']);
});

test('المخزون: طلب تعديل السعر (شامل الضريبة) والكتابة على المتجر', async () => {
  assert.deepEqual(cleanPrice({ price: '١٥٠', sale: ' 120.5 ', notes: ' x ' }), { price: 150, sale: 120.5, notes: 'x' });
  assert.deepEqual(cleanPrice({ price: 99 }), { price: 99, sale: null, notes: '' });
  assert.throws(() => cleanPrice({ sale: 5 }), /قبل الخصم/); assert.throws(() => cleanPrice({ price: 100, sale: 100 }), /أقل/); assert.throws(() => cleanPrice({ price: '-3' }), /رقم/);
  assert.ok(samePrice({ price: 99, sale: null }, { price: 99.005 })); assert.ok(!samePrice({ price: 99, sale: 80 }, { price: 99, sale: null }));
  const rows = priceRows([{ id: 'a', ref: 1, by: 'k@x', at: '1', status: 'approved', cost: 5 }, { id: 'b', ref: 2, by: 'o@x', at: '2', status: 'approving' }], 'keeper', 'k@x');
  assert.deepEqual(rows.map(r => [r.id, r.status]), [['a', 'approved']]); assert.equal(rows[0].cost, undefined);
  assert.equal(priceRows([{ id: 'b', ref: 2, by: 'o@x', at: '2', status: 'approving' }], 'manager', 'm@x')[0].status, 'new');
  const v = deskRows({ brand: { channels: [{ type: 'salla', status: 'live' }] }, remotes: [{ ref: '1', channel: 'salla', name: 'أ', status: 'live', price: 115, salePrice: 92, cost: 40 }] }).rows[0];
  assert.deepEqual([v.price, v.sale, v.cost], [115, 92, undefined]);
  // سلة بتخزن من غير ضريبة: 115 شامل = 100
  let p = { id: 7, name: 'أ', price: { amount: 100 }, regular_price: { amount: 100 }, sale_price: { amount: 0 }, status: 'sale' }; const sent = [];
  const send = Object.assign(async (a, ref, x) => { sent.push(x); p = { ...p, regular_price: { amount: x.price }, price: { amount: x.sale_price || x.price }, sale_price: { amount: x.sale_price } }; }, { get: async () => p });
  const now = await changePrice('salla', send, { taxPct: 15 }, '7', { price: 138, sale: 115 });
  assert.deepEqual(sent[0], { name: 'أ', price: 120, sale_price: 100 }); assert.deepEqual([now.price, now.salePrice], [138, 115]);
  await changePrice('salla', send, { taxPct: 15 }, '7', { price: 99, sale: null }); assert.equal(sent[1].sale_price, 0);
  const stuck = Object.assign(async () => {}, { get: async () => p });
  await assert.rejects(changePrice('salla', stuck, { taxPct: 15 }, '7', { price: 200, sale: null }), /ماثبّتش/);
});

test('المخزون: كمية لا نهائية على المتجر الأساسي', async () => {
  let p = { id: 1, name: 'عود', status: 'out', quantity: 0, unlimited_quantity: false, price: { amount: 80 }, skus: [] }; const log = [];
  const send = Object.assign(async (a, ref, x) => { log.push(x); if ('unlimited_quantity' in x) p.unlimited_quantity = x.unlimited_quantity; }, { get: async () => structuredClone(p), status: async (ref, s) => { p.status = s; } });
  const r = await changeHome('salla', send, { ref: '1', mode: 'open' });
  assert.deepEqual([r.from, r.to, p.status], [0, null, 'sale']); assert.deepEqual(log[0], { unlimited_quantity: true });
  const stuck = Object.assign(async () => {}, { get: async () => ({ ...p, unlimited_quantity: false, quantity: 4 }), status: async () => {} });
  await assert.rejects(changeHome('salla', stuck, { ref: '1', mode: 'open' }), /لا نهائية/);
  const woo = async (a, id, x) => ({ id, ...x });
  woo.get = async () => ({ id: 7, type: 'simple', manage_stock: true, stock_quantity: 3 });
  const w = await changeHome('woocommerce', woo, { ref: '7', mode: 'open' });
  assert.deepEqual([w.from, w.to, w.raw.manage_stock], [3, null, false]);
});
