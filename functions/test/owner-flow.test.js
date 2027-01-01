// «الصرف والعائد» في لوحة المالك: صفوف اليوم والشهر، والعائد، وعدد الطلبات
import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, combine } from '../src/accounting.js';

globalThis.document ??= { createElement: () => ({ append() {}, setAttribute() {}, style: {} }), createTextNode: t => t, getElementById: () => ({}), addEventListener() {}, head: { append() {} } };
globalThis.location ??= { search: '', hash: '' };
globalThis.addEventListener ??= () => {};
globalThis.window ??= globalThis;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.sessionStorage ??= globalThis.localStorage;
const { flowRows, countOrders, moveYm, lastDay, dayBefore } = await import('../../src/modules/owner-flow.js');

const order = (day, total, status = 'new') => ({ createdAt: day + 'T10:00:00Z', total, status, channel: 'salla', items: [] });
const sum = (orders, ads, from = '2026-12-01', to = '2026-12-31') => summarize({ orders, adsDays: Object.fromEntries(Object.entries(ads).map(([d, v]) => [d, { plat: { snap: { spend: v } } }])), from, to });
const at = { today: '2026-12-31', month: 'ديسمبر' };

test('النهارده وامبارح والشهر، لبراند والمجمّع، والعائد من المبيعات ÷ الإعلانات', () => {
  const a = sum([order('2026-12-31', 300), order('2026-12-30', 200), order('2026-12-30', 50, 'cancelled')], { '2026-12-31': 100, '2026-12-30': 100 });
  const b = sum([order('2026-12-31', 100)], { '2026-12-30': 50 });
  assert.deepEqual(flowRows(a, at).map(x => [x.label, x.ads, x.revenue, x.roas, x.orders]), [['النهارده', 100, 300, 3, 1], ['امبارح', 100, 200, 2, 1], ['ديسمبر', 200, 500, 2.5, 2]]);
  assert.deepEqual(flowRows(combine([a, b]), at).map(x => [x.ads, x.revenue, x.roas, x.orders]), [[100, 400, 4, 2], [150, 200, 1.33, 1], [250, 600, 2.4, 3]]);
  assert.equal(flowRows(b, at)[0].waiting, true); assert.equal(flowRows(a, at)[0].waiting, false);
});
test('أول يوم في الشهر: امبارح من الشهر اللي فات، والشهر القديم سطر واحد', () => {
  const jan = sum([order('2027-01-01', 90)], {}, '2027-01-01', '2027-01-01'), y = sum([order('2026-12-31', 70)], { '2026-12-31': 35 }, '2026-12-31', '2026-12-31');
  assert.deepEqual(flowRows(jan, { today: '2027-01-01', month: 'يناير', extra: y.days[0] }).map(x => [x.label, x.revenue, x.roas]), [['النهارده', 90, null], ['امبارح', 70, 2], ['يناير', 90, null]]);
  assert.deepEqual(flowRows(sum([], {}, '2026-11-01', '2026-11-30'), at).length, 1);
  assert.deepEqual([moveYm('2026-12', 1), moveYm('2027-01', -1), lastDay('2027-02'), dayBefore('2027-01-01')], ['2027-01', '2026-12', '2027-02-28', '2026-12-31']);
});
test('عدد طلبات براند من غير حسابات: من غير الملغي والمستني دفع، واليوم بتوقيت الرياض', () => {
  const os = [order('2026-12-31', 1), order('2026-12-29', 1), order('2026-12-31', 1, 'cancelled'), { ...order('2026-12-30', 1), createdAt: '2026-12-30T22:00:00Z' }];
  assert.deepEqual(countOrders(os, {}, '2026-12-31'), { today: 2, month: 3 });
});
test('البراند التجريبي مخفي عن المالك المتابع بس، وظاهر لمدير النظام ولأعضاء البراند', async () => {
  const { brandsFor } = await import('../../src/core/permissions.js');
  const bs = [{ id: 'a' }, { id: 'd', demo: true }], ids = m => brandsFor(m, bs).map(b => b.id).join();
  assert.equal(ids({ isOwner: true }), 'a'); assert.equal(ids({ isOwner: true, isAdmin: true }), 'a,d'); assert.equal(ids({ isAdmin: true }), 'a,d');
  assert.equal(ids({ brands: { d: { manager: true } } }), 'd');
});
test('فلتر اللوحة: الفترات وحدودها، والبراند من نفس الرد', async () => {
  const { rangeOf, pickSum } = await import('../../src/modules/owner-filter.js');
  const R = (period, today = '2026-12-31', x = {}) => { const r = rangeOf({ period, ...x }, today); return r.error ? 'خطأ' : r.from + ' ' + r.to; };
  assert.equal(R('today'), '2026-12-31 2026-12-31'); assert.equal(R('yesterday', '2027-01-01'), '2026-12-31 2026-12-31');
  assert.equal(R('week', '2027-01-03'), '2026-12-28 2027-01-03'); assert.equal(R('month'), '2026-12-01 2026-12-31'); assert.equal(R('last', '2027-01-05'), '2026-12-01 2026-12-31');
  const c = (from, to) => R('custom', '2026-12-31', { from, to });
  assert.equal(c('2026-12-10', '2026-12-05'), '2026-12-05 2026-12-10'); assert.equal(c('2026-12-30', '2027-02-01'), '2026-12-30 2026-12-31');
  assert.equal(c('', '2026-12-05'), 'خطأ'); assert.equal(c('2026-10-01', '2026-12-31'), '2026-10-01 2026-12-31'); assert.equal(c('2026-09-30', '2026-12-31'), 'خطأ');
  const a = { brandId: 'a' }, b = { brandId: 'b' }, all = {};
  assert.equal(pickSum({ brands: [a, b], combined: all }, 'all'), all); assert.equal(pickSum({ brands: [a], combined: null }, 'all'), a);
  assert.equal(pickSum({ brands: [a, b], combined: all }, 'b'), b); assert.equal(pickSum({ brands: [a], combined: null }, 'z'), null);
});
test('أول يوم في الشهر: صرف الإعلانات «لسه» لليوم والشهر لو امبارح كان فيه صرف', () => {
  const jan = sum([order('2027-01-01', 90)], {}, '2027-01-01', '2027-01-01'), y = sum([], { '2026-12-31': 35 }, '2026-12-31', '2026-12-31');
  assert.deepEqual(flowRows(jan, { today: '2027-01-01', month: 'يناير', extra: y.days[0] }).map(x => !!x.waiting), [true, false, true]);
});
