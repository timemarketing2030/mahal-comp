import test from 'node:test';
import assert from 'node:assert/strict';
import { wooPhone, wooKind, wooSale, wooCarts, wooSyncData, wooTool } from '../src/sales-woo.js';
import { applyOrders, applyProspects, syncDue, salesStore } from '../src/sales-write.js';
import { cleanAttr, syncMode, salesSource } from '../src/sales-db.js';
import { setStore, orderOk, orderNo, storeName } from '../../src/core/store-name.js';
import { reqId } from '../../src/modules/sales/ext-model.js';

const now = Date.parse('2027-01-10T09:00:00Z'), H = 36e5, D = 24 * H, gmt = t => new Date(t).toISOString().slice(0, 19);
const O = (id, status, ago, x = {}) => ({ id, number: String(id), status, date_created_gmt: gmt(now - ago), date_modified_gmt: gmt(now - ago), date_paid_gmt: null, date_completed_gmt: null, payment_method: 'moyasar', total: '250.00', currency: 'SAR', customer_id: 0,
  billing: { first_name: 'سعد', last_name: 'محمد', phone: '0512345678', country: 'SA', city: 'الرياض' }, line_items: [{ name: 'عطر', quantity: 2, image: { src: 'https://x.test/a.jpg' } }], payment_url: 'https://x.test/pay', ...x });
const paid = ago => ({ date_paid_gmt: gmt(now - ago) }), tel = p => ({ billing: { first_name: 'ع', phone: p, country: 'SA' } });

test('رقم العميل: السعودية ومصر والخليج، واللي مش مفهوم مابيدخلش', () => {
  assert.equal(wooPhone('0512345678', 'SA'), '966512345678'); assert.equal(wooPhone('+966 51 234 5678'), '966512345678'); assert.equal(wooPhone('٠٥١٢٣٤٥٦٧٨'), '966512345678');
  assert.equal(wooPhone('01012345678', 'EG'), '201012345678'); assert.equal(wooPhone('0501234567', 'AE'), '971501234567'); assert.equal(wooPhone('+97333123456', 'BH'), '97333123456');
  assert.equal(wooPhone('+966512345678', 'AE'), '966512345678'); assert.equal(wooPhone('', 'SA'), ''); assert.equal(wooPhone('123', 'SA'), '');
});
test('حالة الطلب: بيعة، سلة ماكملتش، ولا حاجة', () => {
  const k = (s, x) => wooKind(O(1, s, H, x));
  assert.deepEqual([k('processing'), k('completed'), k('delivered'), k('on-hold', { payment_method: 'cod' })], ['sale', 'sale', 'sale', 'sale']);
  assert.deepEqual([k('pending'), k('failed'), k('checkout-draft'), k('cancelled')], ['cart', 'cart', 'cart', 'cart']);
  assert.deepEqual([k('refunded'), k('cancelled', paid(H)), k('cancelled', { payment_method: 'cod' }), k('on-hold', { payment_method: 'bacs' })], [null, null, null, null]);
});
test('السلات: آخر محاولة للعميل بس، ومن غير اللي لسه بيدفع أو اشترى بعدها أو القديم', () => {
  const r = wooCarts([O(1, 'failed', 5 * H), O(2, 'cancelled', 2 * H), O(3, 'pending', 10 * 6e4, tel('0522222222')), O(4, 'pending', 5 * D, tel('0533333333')),
    O(5, 'failed', 5 * H, tel('0544444444')), O(6, 'processing', 4 * H, { ...tel('0544444444'), ...paid(4 * H) }), O(7, 'pending', H, tel(''))], [], now);
  assert.deepEqual(r.carts.map(k => k.id), ['woo_2']); assert.equal(r.carts[0].url, ''); assert.equal(r.carts[0].p, '966512345678'); assert.deepEqual(r.won, {});
});
test('السلة المفتوحة: نفس الطلب اتدفع بعدين، أو العميل عمل طلب تاني = اشترت', () => {
  const open = [{ id: 'woo_1', p: '966512345678', created: gmt(now - 20 * H) + 'Z' }, { id: 'woo_2', p: '966522222222', created: gmt(now - 20 * H) + 'Z' }];
  const r = wooCarts([O(1, 'processing', 20 * H, paid(H)), O(9, 'completed', H, { ...tel('0522222222'), ...paid(H) })], open, now);
  assert.deepEqual(r.won, { woo_1: '1', woo_2: '9' });
  // وقت البيعة = وقت الدفع، فالموظف اللي كلّمه بين السلة والدفع بتتحسبله
  assert.equal(Date.parse(wooSale(O(1, 'processing', 20 * H, paid(H))).at), now - H);
});

// متجر وهمي: بيفلتر ويقسّم زي ووكومرس
const shop = (orders, customers = []) => async (path, q = {}) => {
  let L = path === 'customers' ? customers : orders.slice();
  if (q.after) L = L.filter(o => o.date_created_gmt > q.after); if (q.modified_after) L = L.filter(o => o.date_modified_gmt > q.modified_after);
  if (q.search) L = L.filter(o => JSON.stringify(o).includes(q.search));
  if (path.startsWith('orders/')) { const o = orders.find(o => String(o.id) === path.slice(7)); if (!o) throw Object.assign(new Error('404'), { status: 404 }); return { body: o, pages: 1 }; }
  if (q.orderby === 'date') L.sort((a, b) => a.date_created_gmt.localeCompare(b.date_created_gmt));
  const n = +q.per_page, off = q.offset ? +q.offset : ((+q.page || 1) - 1) * n;
  return { body: L.slice(off, off + n), pages: Math.ceil(L.length / n) };
};
test('أول سحب: القديم على دفعات بالترتيب من غير مكالمات رضا قديمة، وبعده العملاء المسجلين', async () => {
  const old = Array.from({ length: 950 }, (_, i) => O(i + 1, 'completed', (1000 - i) * 12 * H, { ...tel('05' + String(10000000 + i)), date_completed_gmt: gmt(now - (1000 - i) * 12 * H) }));
  const W = shop([...old, O(2000, 'cancelled', 40 * D, tel('0599999999')), O(2001, 'failed', 3 * H)], [{ id: 1, first_name: 'هند', email: 'h@x.test', billing: { phone: '0588888888', country: 'SA' } }, { id: 2, billing: {} }]);
  let state = {}, seen = new Set(), pros = [], runs = 0, carts = [], order = [];
  do { const r = await wooSyncData(W, { state }, { now }); state = r.state; r.orders.forEach(o => { seen.add(o.ref); order.push(o.at); if (Date.parse(o.at) < now - 21 * D) assert.equal(o.delivered, false); }); pros.push(...r.prospects); carts.push(...r.carts); runs++; } while (state.more && runs < 20);
  assert.equal(seen.size, 950); assert.ok(runs <= 5); assert.deepEqual([...new Set(pros.map(x => x.p))], ['966599999999', '966588888888']); assert.ok(carts.some(k => k.id === 'woo_2001'));
  assert.equal(syncDue({ src: { more: true }, carts: new Date(now).toISOString(), fullDay: '2027-01-10' }, now), 'carts'); assert.equal(syncDue({ src: state, carts: new Date(now).toISOString(), fullDay: '2027-01-10' }, now), null);
});
test('متجر فاضي أو كله ملغي: السحب بيخلص من غير ما يقف', async () => {
  let r = await wooSyncData(shop([]), {}, { now }); assert.equal(r.state.ready, true);
  r = await wooSyncData(shop([]), { state: r.state }, { now }); assert.equal(r.state.more, false);
});
test('العملاء من غير طلب: جديد بس، بيتوزع، والموجود مابيتلمسش', async () => {
  const D = { customers: { 1: { rep: 'a@x' } }, owners: { 2: { rep: 'b@x' } } }, w = {};
  const S = { one: async (c, id) => D[c]?.[id] || null, set: (c, id, v) => { w[id] = v; }, commit: async () => {} };
  assert.equal(await applyProspects(S, { reps: { 'a@x': 'أ', 'b@x': 'ب' } }, [{ p: '1' }, { p: '2', n: 'هند' }, { p: '2', n: 'هند' }, { p: '' }], now), 1);
  assert.deepEqual([w[2].rep, w[2].st, w[2].o, 'next' in w[2]], ['b@x', 'new', 0, false]);
});
test('أدوات الموظف: رقم الطلب والعميل، والكوبون بيوقف لو المفتاح قراية بس', async () => {
  const W = shop([O(4171, 'processing', H, paid(H)), O(4172, 'pending', H, tel('0522222222'))]);
  const r = await wooTool(async (p, q) => W(p, { ...q, search: undefined }), 'customer', { q: '4171', kind: 'order' });
  assert.equal(r.customer.phone, '966512345678'); assert.deepEqual(r.orders.map(o => o.ref), ['4171']);
  assert.deepEqual(await wooTool(W, 'customer', { q: '9999', kind: 'order' }), { customer: null, orders: [] });
  await assert.rejects(wooTool(async () => { throw Object.assign(new Error('x'), { status: 401 }); }, 'coupon', { amount: 5 }), /قراية بس/);
  await assert.rejects(wooTool(W, 'coupon', { amount: 50 }), /أقصاه/);
});
test('المتجر بيتحدد من قنوات البراند، ورقم الطلب القصير مقبول في ووكومرس بس', () => {
  const woo = { channels: [{ type: 'woocommerce', status: 'live' }], modules: { sales: { enabled: true } } };
  assert.equal(salesSource(woo), 'woocommerce'); assert.equal(syncMode(woo), true); assert.equal(salesSource({ channels: [{ type: 'woocommerce', status: 'pending' }] }), null);
  setStore(woo); assert.ok(orderOk('4171')); assert.equal(storeName(), 'المتجر'); setStore({ channels: [{ type: 'salla', status: 'live' }] }); assert.ok(!orderOk('4171')); assert.ok(orderOk('302799589'));
});

test('رسايل اللي لسه مااشتراش: مفيش كلام عن شراء قديم، ومعلّم القديم زي ما هو', async () => {
  const { NEW_TPL, DEF_TPL, isProspect } = await import('../../src/modules/sales/templates.js');
  assert.ok(isProspect({ src: 'store', o: 0 }) && !isProspect({ src: 'store', o: 1 }) && !isProspect({ o: 0 }) && !isProspect(null));
  for (const t of NEW_TPL) assert.doesNotMatch(t.t, /مرة ثانية|اللي فاتت|أخذته|اشتقنا|نعيد/);
  assert.equal(NEW_TPL.filter(t => DEF_TPL.some(d => d.n === t.n)).length, 0);
});

test('متجر أرقام طلباته فيها حروف: بيتقبل زي ما هو، والأرقام لوحدها أو حروف كبيرة بترجّع المكتوب في المتجر', async () => {
  setStore({ channels: [{ type: 'woocommerce', status: 'live' }] });
  assert.equal(orderNo(' #AB٣٥ '), 'AB35'); for (const v of ['ab35', 'AB-2026_35', '35', '4171']) assert.ok(orderOk(v), v); for (const v of ['', 'ab', '5', 'a/35', 'سلة35']) assert.ok(!orderOk(orderNo(v)), v);
  assert.equal(reqId('ab-35', 'a@x.test'), 'req_ab_35_a_x_test'); assert.match(reqId('ab-35', 'a@x.test'), /^req_\w{1,190}$/);
  setStore({ channels: [{ type: 'salla', status: 'live' }] }); assert.equal(orderNo('#٣٠٢٧٩٩٥٨٩'), '302799589'); assert.ok(!orderOk('ab302799589'));
  const list = [O(2205, 'processing', H, { ...paid(H), number: 'ab35' }), O(2190, 'processing', D, { ...paid(D), number: 'ab34' }), O(35, 'processing', 2 * D, { number: 'ab7' })], seen = [];
  const W = async (p, q = {}) => { seen.push(p); if (p !== 'orders') { const o = list.find(x => 'orders/' + x.id === p); if (!o) throw Object.assign(new Error('x'), { status: 404 }); return { body: o }; } return { body: q.search && !/^\d{9}$/.test(q.search) ? [] : list, pages: 1 }; };
  for (const q of ['ab35', 'AB35', '35', '#ab35']) { const r = await wooTool(W, 'customer', { q, kind: 'order' }); assert.equal(r.ref, 'ab35', q); assert.ok(r.orders.some(o => o.ref === 'ab35')); }
  assert.deepEqual(await wooTool(W, 'customer', { q: 'ab99', kind: 'order' }), { customer: null, orders: [] });
  assert.deepEqual(cleanAttr([{ order: 'ab35', by: 'a@x.test' }, { order: '#302799589', by: 'a@x.test' }, { order: 'a/b35', by: 'a@x.test' }]).map(r => r.order), ['ab35', '302799589']);
});
test('عميل بطلبين في نفس اليوم بأرقام فيها حروف: مايتعدّش من جديد مع كل سحب', async () => {
  const db = { customers: { 966512345678: { rep: 'a@x.test', o: 2, s: 500, ls: '2027-01-09', lastOrder: 'ab35' } } };
  const S = { one: async (c, id) => db[c]?.[id] ? { id, ...db[c][id] } : null, where: async () => [], set: (c, id, v) => { (db[c] ||= {})[id] = { ...db[c][id], ...v }; }, update: (c, id, v) => { (db[c] ||= {})[id] = { ...db[c][id], ...v }; }, commit: async () => {}, drop: () => {} };
  const o = ref => ({ ref, p: '966512345678', date: '2027-01-09', at: '2027-01-09 10:00:00', total: 250, items: [] });
  await applyOrders(S, { reps: { 'a@x.test': { name: 'أ' } } }, [o('ab34'), o('ab35')], now);
  assert.equal(db.customers[966512345678].o, 2);
});
