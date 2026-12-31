// الحسابات: صافي الربح ببيانات وهمية بالكامل
import test from 'node:test';
import assert from 'node:assert/strict';
import { summarize, combine, expensesForDay, orderCogs, costIndex, productCostDoc, riyadhDay } from '../src/accounting.js';
import * as acc from '../src/accounting.js';

const costs = [
  { channel: 'salla', ref: '1', sku: 'A1', cost: 40 },
  { channel: 'salla', ref: '2', sku: 'B2', cost: 10 },
  { channel: 'woocommerce', ref: '9', sku: 'W9', cost: null },
];
const order = (id, at, status, total, items, extra = {}) => ({ id, channel: 'salla', status, createdAt: at, total, tax: total * 0.15 / 1.15, shippingCharged: 0, items, ...extra });

test('اليوم بتوقيت الرياض', () => {
  assert.equal(riyadhDay('2026-12-01T22:30:00Z'), '2026-12-02');
  assert.equal(riyadhDay('2026-12-01T20:00:00Z'), '2026-12-01');
});

test('تكلفة الطلب: بالمنتج ثم بالـ SKU، والناقص بيتعد', () => {
  const idx = costIndex(costs);
  const r = orderCogs({ channel: 'salla', items: [{ productRef: '1', qty: 2 }, { productRef: '77', sku: 'b2', qty: 1 }, { productRef: '88', sku: 'X', name: 'مجهول', qty: 3 }] }, idx);
  assert.equal(r.cogs, 90);
  assert.equal(r.missing.length, 1);
  assert.equal(r.missing[0].qty, 3);
});

test('المصاريف: مرة واحدة في يومها، والشهري متوزّع على الأيام', () => {
  const ex = [
    { date: '2026-12-05', amount: 100, category: 'packaging' },
    { date: '2026-11-01', amount: 3100, category: 'rent', recurring: 'monthly' },
    { date: '2026-12-05', amount: 999, category: 'other', deleted: true },
    { date: '2026-10-01', amount: 500, category: 'subscriptions', recurring: 'monthly', until: '2026-11' },
  ];
  assert.deepEqual(expensesForDay(ex, '2026-12-05'), { packaging: 100, rent: 100 });
  assert.deepEqual(expensesForDay(ex, '2026-12-06'), { rent: 100 });
  assert.equal(Math.round(expensesForDay(ex, '2026-11-10').subscriptions * 30), 500);
});

test('صافي الربح يوم بيوم والإجمالي', () => {
  const orders = [
    order('o1', '2026-12-01T09:00:00Z', 'new', 115, [{ productRef: '1', qty: 1 }]),
    order('o2', '2026-12-01T10:00:00Z', 'shipped', 230, [{ productRef: '2', qty: 2 }]),
    order('o3', '2026-12-01T11:00:00Z', 'cancelled', 999, [{ productRef: '1', qty: 9 }]),
    order('o4', '2026-12-02T11:00:00Z', 'refunded', 115, [{ productRef: '1', qty: 1 }]),
    order('o5', '2026-12-02T12:00:00Z', 'delivered', 115, [{ productRef: '55', name: 'من غير تكلفة', qty: 1 }]),
    order('o6', '2026-11-30T12:00:00Z', 'new', 115, [{ productRef: '1', qty: 1 }]), // برّه الفترة
  ];
  const adsDays = { '2026-12-01': { plat: { google: { spend: 50 }, snap: { spend: 20, clicks: 4 } } } };
  const expenses = [{ date: '2026-12-02', amount: 30, category: 'packaging' }];
  const s = summarize({ orders, costs, adsDays, expenses, settings: { shipCostPerOrder: 15, payFeePct: 2 }, from: '2026-12-01', to: '2026-12-02' });
  const [d1, d2] = s.days;
  assert.equal(d1.orders, 2);
  assert.equal(d1.revenue, 300);          // 345 من غير الضريبة
  assert.equal(d1.cogs, 60);
  assert.equal(d1.shipping, 30);
  assert.equal(d1.fees, 6.9);
  assert.equal(d1.ads, 70);
  assert.equal(d1.net, 133.1);
  assert.equal(d2.refundOrders, 1);
  assert.equal(d2.orders, 1);
  assert.equal(d2.missingItems, 1);
  assert.equal(d2.expenses, 30);
  assert.equal(s.totals.orders, 3);
  assert.equal(s.totals.net, r2(133.1 + (100 - 0 - 15 - 2.3 - 0 - 30)));
  assert.equal(s.missing[0].name, 'من غير تكلفة');
  assert.ok(s.totals.margin > 0);
});

test('المجمّع بيجمع البراندات يوم بيوم', () => {
  const a = { days: [{ date: '2026-12-01', orders: 1, revenue: 100, net: 20, expByCat: { rent: 5 } }] };
  const b = { days: [{ date: '2026-12-01', orders: 2, revenue: 50, net: -10, expByCat: { rent: 1 } }, { date: '2026-12-02', orders: 1, revenue: 10, net: 1, expByCat: {} }] };
  const c = combine([a, b]);
  assert.equal(c.days.length, 2);
  assert.equal(c.days[0].revenue, 150);
  assert.equal(c.days[0].expByCat.rent, 6);
  assert.equal(c.totals.net, 11);
});

test('تكلفة المنتجات من سلة وووكومرس', () => {
  assert.deepEqual(productCostDoc.salla({ id: 5, sku: 'Oud_1', name: 'عود', price: { amount: 100 }, cost_price: 60.456 }).cost, 60.46);
  assert.equal(productCostDoc.salla({ id: 5, price: { amount: 100 }, cost_price: null }).cost, null);
  assert.equal(productCostDoc.woocommerce({ id: 7, price: '80', meta_data: [{ key: '_wc_cog_cost', value: '33' }] }).cost, 33);
  assert.equal(productCostDoc.woocommerce({ id: 7, price: '80', meta_data: [] }).cost, null);
});

function r2(v) { return Math.round(v * 100) / 100; }

import { parsePricing, sheetIdOf, mergeCost, toNum } from '../src/accounting.js';

test('شيت التسعير: بالحرف أو باسم العنوان', () => {
  const rows = [['تسعير المنتجات'], ['الاسم', 'كود المنتج', 'سعر الشراء', 'سعر البيع'], ['عود', 'Oud_001', '١٢٠٫٥', '200'], ['فاضي', '', '5'], ['دهن', 'Oil_2', '35 ر.س', ''], ['غلط', 'X', 'مش رقم']];
  const a = parsePricing(rows, { skuCol: 'كود المنتج', costCol: 'سعر الشراء', nameCol: 'الاسم' });
  assert.deepEqual(a, [{ sku: 'Oud_001', cost: 120.5, name: 'عود' }, { sku: 'Oil_2', cost: 35, name: 'دهن' }]);
  const b = parsePricing(rows, { skuCol: 'B', costCol: 'C' });
  assert.equal(b.find(x => x.sku === 'Oud_001').cost, 120.5);
  assert.throws(() => parsePricing(rows, { skuCol: 'SKU', costCol: 'C' }), /SKU/);
  assert.equal(toNum('1,250.75'), 1250.75);
});

test('لينك الشيت وترتيب مصادر التكلفة', () => {
  assert.equal(sheetIdOf('https://docs.google.com/spreadsheets/d/1-YQC_ZatJRKpRGz5L8TYARpky3-t81jSTEwVkgHh4PY/edit#gid=5'), '1-YQC_ZatJRKpRGz5L8TYARpky3-t81jSTEwVkgHh4PY');
  assert.deepEqual(mergeCost({ cost: 50, source: 'salla' }, { cost: 40, source: 'manual' }, 45), { cost: 40, source: 'manual' });
  assert.deepEqual(mergeCost({ cost: 50, source: 'salla' }, null, 45), { cost: 45, source: 'sheet' });
  assert.deepEqual(mergeCost({ cost: 50, source: 'salla' }, { cost: 45, source: 'sheet' }, null), { cost: 50, source: 'salla' });
  assert.deepEqual(mergeCost({ cost: null, source: 'woocommerce' }, null, null), { cost: null, source: 'woocommerce' });
});

import { productsCosts } from '../src/accounting.js';
test('نظام المنتجات: التكلفة بالكود، والمصدر بيغلب الشيت والمنصة', () => {
  const list = productsCosts([{ id: 'Oud_001', data: { sku: 'Oud_001', pname: 'عود', cost: '120.5' } }, { id: 'Dhn_2', data: { cost: 0 } }, { id: 'Prf_3', data: { cost: 40 } }]);
  assert.deepEqual(list, [{ sku: 'Oud_001', cost: 120.5, name: 'عود' }, { sku: 'Prf_3', cost: 40, name: '' }]);
  assert.deepEqual(mergeCost({ cost: 50, source: 'salla' }, { cost: 45, source: 'sheet' }, { cost: 30, source: 'products' }), { cost: 30, source: 'products' });
  assert.deepEqual(mergeCost({ cost: 50, source: 'salla' }, { cost: 9, source: 'manual' }, { cost: 30, source: 'products' }), { cost: 9, source: 'manual' });
});

test('الشحن: المدفوع من العميل مش إيراد، والمجاني تكلفته علينا', () => {
  const o = (id, ship) => ({ id, channel: 'salla', status: 'new', createdAt: '2026-12-03T09:00:00Z', total: 115 + ship, tax: 15, shippingCharged: ship, items: [] });
  const s = summarize({ orders: [o('a', 0), o('b', 25)], settings: { shipCostPerOrder: 25 }, from: '2026-12-03', to: '2026-12-03' });
  assert.equal(s.totals.revenue, 200);
  assert.equal(s.totals.shipping, 25);
  assert.equal(s.totals.freeShip, 1);
  const all = summarize({ orders: [o('a', 0), o('b', 25)], settings: { shipCostPerOrder: 25, shipMode: 'all' }, from: '2026-12-03', to: '2026-12-03' });
  assert.equal(all.totals.revenue, 225);
  assert.equal(all.totals.shipping, 50);
});

test('عمولة كل طريقة دفع وتكلفة كل شركة شحن من الإعدادات', () => {
  const o = (id, pm, courier, ship = 0) => ({ id, channel: 'salla', status: 'new', createdAt: '2026-12-03T09:00:00Z', total: 115 + ship, tax: 15, shippingCharged: ship, items: [], checks: { paymentMethod: pm }, shipping: { provider: courier } });
  const fees = { payments: { tabby: { pct: 6, fixed: 1 }, mada: { pct: 1 } }, couriers: { 'سحاب': 18 } };
  const s = summarize({ orders: [o('a', 'tabby', 'سحاب'), o('b', 'mada', 'أرامكس'), o('c', 'cod', 'سحاب', 25)], settings: { shipCostPerOrder: 25, payFeePct: 2 }, fees, from: '2026-12-03', to: '2026-12-03' });
  assert.equal(s.totals.fees, r2(115 * 0.06 + 1 + 1.15 + 140 * 0.02));
  assert.equal(s.totals.shipping, 18 + 25);
  assert.deepEqual(s.seen.payments, { tabby: 1, mada: 1, cod: 1 });
  assert.deepEqual(s.seen.couriers, { 'سحاب': 2, 'أرامكس': 1 });
});

test('سلة: المنتج بالاسم لما مفيش رقم منتج، والطلب من غير منتجات بيتعد', () => {
  const costs2 = [{ channel: 'salla', ref: '9', name: 'مسك  روز ', cost: 30 }];
  const orders = [
    { channel: 'salla', status: 'new', createdAt: '2026-12-03T09:00:00Z', total: 115, tax: 15, items: [{ name: 'مسك روز', qty: 2, productRef: null }] },
    { channel: 'salla', status: 'new', createdAt: '2026-12-03T09:00:00Z', total: 115, tax: 15, items: [] },
  ];
  const s = summarize({ orders, costs: costs2, from: '2026-12-03', to: '2026-12-03' });
  assert.equal(s.totals.cogs, 60);
  assert.equal(s.noItems, 1);
});

test('الاشتراك السنوي بيتوزّع على 12 شهر', () => {
  const ex = [{ date: '2026-01-10', amount: 990 * 31 / 31, category: 'platform', recurring: 'yearly' }];
  assert.equal(Math.round(expensesForDay(ex, '2026-12-05').platform * 31 * 12), 990);
  assert.deepEqual(expensesForDay(ex, '2025-12-05'), {});
});

test('التحويل البنكي مالوش عمولة إلا لو اتحددت', () => {
  const o = { channel: 'salla', status: 'new', createdAt: '2026-12-03T09:00:00Z', total: 100, tax: 0, items: [], checks: { paymentMethod: 'bank' } };
  assert.equal(summarize({ orders: [o], settings: { payFeePct: 4 }, from: '2026-12-03', to: '2026-12-03' }).totals.fees, 0);
  assert.equal(summarize({ orders: [o], settings: { payFeePct: 4 }, fees: { payments: { bank: { pct: 1, fixed: 0 } } }, from: '2026-12-03', to: '2026-12-03' }).totals.fees, 1);
});

test('المنتجات الوهمية بتتشال من الحسابات', () => {
  const mk = (name, total) => ({ channel: 'salla', status: 'shipped', createdAt: '2026-12-03T09:00:00Z', total, tax: 0, items: [{ name, qty: 1 }], checks: { paymentMethod: 'mada' } });
  const s = summarize({ orders: [mk('أمازون', 1.15), mk(' أمازون ', 1.15), mk('عود', 100)], settings: { excludeProducts: 'أمازون، تجربة', shipCostPerOrder: 25, payFeePct: 4 }, from: '2026-12-03', to: '2026-12-03' });
  assert.equal(s.excluded, 2);
  assert.equal(s.totals.orders, 1);
  assert.equal(s.totals.revenue, 100);
  assert.equal(s.missing.length, 1);
});

test('الاسم بيتطابق مع اختلاف الهمزة والتطويل', () => {
  const mk = name => ({ channel: 'salla', status: 'shipped', createdAt: '2026-12-03T09:00:00Z', total: 1.15, tax: 0, items: [{ name, qty: 1 }] });
  const s = summarize({ orders: [mk('امازون'), mk('أمـازون\u200f')], settings: { excludeProducts: 'أمازون' }, from: '2026-12-03', to: '2026-12-03' });
  assert.equal(s.excluded, 2);
});

test('الإعداد مكتوب بين علامات تنصيص ويرجع القايمة', () => {
  const mk = name => ({ channel: 'salla', status: 'shipped', createdAt: '2026-12-03T09:00:00Z', total: 1.15, tax: 0, items: [{ name, qty: 1 }] });
  const s = summarize({ orders: [mk('أمازون'), mk('مسك')], settings: { excludeProducts: '«أمازون»' }, from: '2026-12-03', to: '2026-12-03' });
  assert.equal(s.excluded, 1);
  assert.equal(s.totals.orders, 1);
  assert.deepEqual(s.excludeList, ['امازون']);
});

import { campaignCounts, adsFromAccounts, mergeAds, adsCoverage } from '../src/accounting.js';
test('اختيار الحملات: بالكود وبكلمة في الاسم والاستبعاد', () => {
  const c = (campaignId, name) => ({ campaignId, name });
  assert.equal(campaignCounts(c('1', 'متجر - عود'), {}), true);
  assert.equal(campaignCounts(c('1', 'متجر - عود'), { match: 'تصنيع' }), false);
  assert.equal(campaignCounts(c('2', 'حملة التصنيع B2B'), { match: 'تصنيع، مصنع' }), true);
  assert.equal(campaignCounts(c('3', 'أي حاجة'), { include: ['3'] }), true);
  assert.equal(campaignCounts(c('3', 'التصنيع'), { match: 'تصنيع', exclude: ['3'] }), false);
});
test('صرف الحملات بيتقسم على البراند والأجزاء وبيتحول من الدولار', () => {
  const days = { snap_9: { '2026-12-01': { currency: 'USD', campaigns: [{ campaignId: 'a', name: 'متجر', spend: 10 }, { campaignId: 'b', name: 'تصنيع', spend: 4 }] } } };
  const store = adsFromAccounts([{ platform: 'snap', accountId: '9', match: 'متجر', segment: 'store' }], days, {}, 'SAR');
  assert.equal(store.byDay['2026-12-01'].snap, 37.5);
  const mfg = adsFromAccounts([{ platform: 'snap', accountId: '9', match: 'تصنيع', segment: 'mfg' }, { platform: 'snap', accountId: '9', segment: 'store' }], days, {}, 'SAR', 'mfg');
  assert.equal(mfg.byDay['2026-12-01'].snap, 15);
  const merged = mergeAds({ '2026-12-01': { plat: { snap: { spend: 99 }, meta: { spend: 5 } } } }, store.byDay, ['snap']);
  assert.equal(merged['2026-12-01'].plat.snap.spend, 37.5);
  assert.equal(merged['2026-12-01'].plat.meta.spend, 5);
});
test('ميتا بالـ API بتشيل خانتين فيسبوك اليدويتين، أو تنزل على خانة واحدة بـ as', () => {
  const manual = { '2026-12-01': { plat: { fbnew: { spend: 100 }, fbre: { spend: 50 }, snap: { spend: 7 } } } };
  const days = { meta_1: { '2026-12-01': { currency: 'SAR', campaigns: [{ campaignId: 'x', name: 'متجر', spend: 120 }] } } };
  const all = adsFromAccounts([{ platform: 'meta', accountId: '1' }], days);
  const m1 = mergeAds(manual, all.byDay, ['meta']);
  const sum = d => Object.values(d.plat).reduce((s, p) => s + (+p.spend || 0), 0);
  assert.equal(sum(m1['2026-12-01']), 127);
  const one = adsFromAccounts([{ platform: 'meta', accountId: '1', as: 'fbnew' }], days);
  const m2 = mergeAds(manual, one.byDay, ['fbnew']);
  assert.equal(sum(m2['2026-12-01']), 177);
});

test('mergeAds keeps a manual override over the API number', () => {
  const m = mergeAds({ '2026-12-01': { plat: { snap: { spend: 40, override: true } } } }, { '2026-12-01': { snap: 70 } }, ['snap']);
  assert.equal(m['2026-12-01'].plat.snap.spend, 40);
  const n = mergeAds({ '2026-12-01': { plat: { snap: { spend: 40 } } } }, { '2026-12-01': { snap: 70 } }, ['snap']);
  assert.equal(n['2026-12-01'].plat.snap.spend, 70);
});

test('الأيام اللي الربط ماسحبهاش بتفضل على ملف الشهر بدل صفر، وبتطلع في الناقص', () => {
  const src = [{ platform: 'google', accountId: '1' }, { platform: 'meta', accountId: '2' }];
  const days = { google_1: { '2026-12-02': { campaigns: [{ campaignId: 'a', name: 'x', spend: 30 }] }, '2026-12-03': { campaigns: [] } },
    meta_2: { '2026-12-02': { campaigns: [] } } };
  const c = adsCoverage(src, days, '2026-12-01', '2026-12-04', '2026-12-04');
  assert.deepEqual(c.gaps, [{ platform: 'google', days: ['2026-12-01'] }, { platform: 'meta', days: ['2026-12-01', '2026-12-03'] }]);
  const sheet = Object.fromEntries(['01', '02', '03'].map(d => ['2026-12-' + d, { plat: { google: { spend: 100 }, fbnew: { spend: 10 } } }]));
  const m = mergeAds(sheet, adsFromAccounts(src, days).byDay, ['google', 'meta'], c.pulled);
  const sum = d => acc.adsSpend(m['2026-12-' + d]);
  assert.equal(sum('01'), 110); // قبل أول سحب: الملف
  assert.equal(sum('02'), 30);  // اتسحب: الربط
  assert.equal(sum('03'), 10);  // جوجل اتسحب وصرفه صفر، وميتا واقفة فخانتها من الملف
});

test('الرواتب: الموظف على براندين بيتوزّع بالنسب، والشهري بيتوزّع على أيام الشهر', () => {
  const pr = [
    { name: 'أ', amount: 3000, from: '2026-11', split: { a: 50, b: 50 } },
    { name: 'ب', amount: 1000, from: '2026-12', split: { a: 1, b: 3 } }, // نسب مش 100 → بالتناسب
    { name: 'ج', amount: 900, from: '2026-10', until: '2026-11', split: { a: 100 } }, // وقف قبل ديسمبر
    { name: 'د', amount: 500, from: '2026-12', split: { a: 100 }, deleted: true },
  ];
  assert.deepEqual(acc.payrollByBrand(pr, '2026-12'), { a: 1750, b: 2250 });
  assert.deepEqual(acc.payrollByBrand(pr, '2026-11'), { a: 2400, b: 1500 });
  const ex = acc.payrollExpenses(pr, 'a');
  assert.equal(ex.length, 3);
  const day = acc.expensesForDay(ex, '2026-12-05');
  assert.ok(Math.abs(day.salaries * 31 - 1750) < 0.01);
  assert.equal(acc.payrollShare({ split: {} }, 'a'), 0);
});

test('قواعد القنوات: عمولة أمازون وشحنه، وربط منتج القناة بمنتج سلة، والصافي حسب القناة', () => {
  const day = '2026-12-10', at = '2026-12-10T10:00:00+03:00';
  const orders = [
    { channel: 'salla', status: 'completed', createdAt: at, total: 115, tax: 15, shippingCharged: 0, payment: { method: 'mada' }, items: [{ productRef: '1', qty: 1, name: 'دهن عود' }] },
    { channel: 'amazon', status: 'shipped', createdAt: at, total: 110, tax: 0, shippingCharged: 10, payment: { provider: 'amazon', method: 'Other' }, checks: { paymentMethod: 'Other' },
      items: [{ productRef: 'B0X', sku: 'BM-1', qty: 1, name: 'Dehn Oud' }] },
  ];
  const costs = [
    { id: 'salla_1', channel: 'salla', ref: '1', cost: 40, name: 'دهن عود' },
    { id: 'amazon_B0X', channel: 'amazon', ref: 'B0X', sku: 'BM-1', name: 'Dehn Oud', linkTo: 'salla_1' },
  ];
  const fees = { payments: { mada: { pct: 1, fixed: 1 } }, channels: { amazon: { ship: 18 } } };
  const s = summarize({ orders, costs, fees, settings: { payFeePct: 4, shipCostPerOrder: 25 }, from: day, to: day });
  const a = s.byChannel.amazon, sa = s.byChannel.salla;
  assert.equal(a.revenue, 110);          // الشحن اللي العميل دفعه لأمازون إيراد لينا
  assert.equal(a.cogs, 40);              // من ربط منتج سلة
  assert.equal(a.shipping, 18);          // أرامكس على كل طلب
  assert.equal(a.fees, 16.5);            // 15% افتراضي أمازون
  assert.equal(a.gross, 35.5);
  assert.equal(sa.revenue, 100); assert.equal(sa.fees, 2.15); assert.equal(sa.shipping, 25);
  assert.equal(s.totals.revenue, 210);
  // من غير قاعدة شحن: الشحن المدفوع بيعدّي زي الأول
  const s2 = summarize({ orders: [orders[1]], costs, fees: {}, settings: { payFeePct: 4 }, from: day, to: day });
  assert.equal(s2.byChannel.amazon.revenue, 100); assert.equal(s2.byChannel.amazon.shipping, 0);
  // أقل عمولة
  assert.equal(acc.channelFee({ total: 3 }, acc.channelRule({ channel: 'amazon' }, {})), 1);
});

test('الرواتب بالجنيه: بتتحوّل لعملة البراند بسعر الجنيه، ومن غير سعر مابتدخلش', () => {
  const pr = [{ name: 'م', amount: 13500, currency: 'EGP', from: '2026-12', split: { a: 100 } }, { name: 'س', amount: 2000, from: '2026-12', split: { a: 100 } }];
  assert.deepEqual(acc.payrollExpenses(pr, 'a', { currency: 'SAR', perSar: { EGP: 13.5 } }).map(e => e.amount), [1000, 2000]);
  assert.deepEqual(acc.payrollExpenses(pr, 'a', { currency: 'SAR' }).map(e => e.amount), [2000]);
  assert.equal(acc.payrollConvert(100, 'SAR', 'EGP', { EGP: 13.5 }), 1350);
});

test('مبيعات السيلز: «اشترى» برقم الطلب أو كوبون موظف بيروح سطر «sales» باسم الموظف، والباقي على المنصة', () => {
  const base = { createdAt: '2026-12-10T10:00:00Z', status: 'completed', channel: 'salla', tax: 0, items: [] };
  const orders = [
    { ...base, number: '111111', total: 100 },
    { ...base, number: '222222', total: 200, coupons: ['ali10'] },
    { ...base, number: '333333', total: 300 },
  ];
  const attrib = [{ id: 'o_111111', by: 'sara@x.com', name: 'سارة' }, { id: 'c_ALI10', by: 'ali@x.com', name: 'علي' }];
  const r = acc.summarize({ orders, attrib, from: '2026-12-10', to: '2026-12-10' });
  assert.equal(r.byChannel.sales.orders, 2);
  assert.equal(r.byChannel.salla.orders, 1);
  assert.equal(r.byRep['sara@x.com'].sold, 1);
  assert.equal(r.byRep['ali@x.com'].coupon, 1);
  assert.equal(r.byRep['ali@x.com'].revenue, 200);
  assert.equal(r.totals.orders, 3);
});

test('أرباح الأقسام: سيلز متأكد ← بلوجر ← إعلانات ← سيو (أول مرة وأورجانيك) ← المتجر، وتكلفة كل قسم', () => {
  const base = { status: 'completed', channel: 'salla', tax: 0, items: [] };
  const at = d => `2026-12-${String(d).padStart(2, "0")}T10:00:00Z`;
  const orders = [
    { ...base, createdAt: at(10), number: '1', total: 100, customer: { phoneHash: 'A' } },              // سيلز: بعد التواصل ونفس العميل
    { ...base, createdAt: at(5), number: '2', total: 100, customer: { phoneHash: 'B' } },               // اتعلّم «اشترى» بس الطلب قبل التواصل ← مش سيلز
    { ...base, createdAt: at(10), number: '3', total: 100, customer: { phoneHash: 'X' } },              // رقم عميل مختلف ← مش سيلز
    { ...base, createdAt: at(11), number: '4', total: 200, coupons: ['NOURA'], customer: { phoneHash: 'C' } },
    { ...base, createdAt: at(12), number: '5', total: 300, attribution: { source: 'Google Ads', medium: 'G ads search', campaign: 'x' }, customer: { phoneHash: 'D' } },
    { ...base, createdAt: at(13), number: '6', total: 50, attribution: { source: 'chatgpt com' }, customer: { phoneHash: 'E' } },   // سيو
    { ...base, createdAt: at(14), number: '7', total: 60, attribution: { source: 'google' }, customer: { phoneHash: 'OLD' } },      // أورجانيك بس عميل قديم ← المتجر
  ];
  const attrib = [
    { id: 'o_1', by: 's@x', name: 'سارة', orderAt: '2026-12-09', phoneHash: 'A' },
    { id: 'o_2', by: 's@x', name: 'سارة', orderAt: '2026-12-08', phoneHash: 'B' },
    { id: 'o_3', by: 's@x', name: 'سارة', orderAt: '2026-12-09', phoneHash: 'A' },
  ];
  const expenses = [{ amount: 90, date: '2026-12-11', category: 'marketing', by: 'influencers' }];
  const r = acc.summarize({ orders, attrib, expenses, infCoupons: [{ code: 'noura', personId: 'p1', name: 'نورة' }], priorCustomers: ['OLD'],
    adsDays: { '2026-12-12': { plat: { meta: { spend: 120 } } } }, from: '2026-12-01', to: '2026-12-31' });
  const S = r.bySource;
  assert.equal(S.sales.orders, 1);
  assert.equal(S.influencers.orders, 1); assert.equal(S.influencers.cost, 90); assert.equal(S.influencers.net, 110);
  assert.equal(S.ads.orders, 1); assert.equal(S.ads.cost, 120); assert.equal(S.ads.net, 180);
  assert.equal(S.seo.orders, 1);
  assert.equal(S.store.orders, 3);
  assert.equal(r.byInf.p1.revenue, 200);
});

test('تكلفة ووكومرس: خانة ووكومرس نفسه الأول، والصفر يعني مش مكتوبة، ونفس الحساب في المنتجات', async () => {
  const P = await import('../src/products.js');
  const core = v => ({ id: 1, name: 'x', price: '57', cost_of_goods_sold: { values: [{ defined_value: v || null, effective_value: v }], total_value: v } });
  const cases = [[core(33), 33], [core(0), null], [{ ...core(0), meta_data: [{ key: '_wc_cog_cost', value: '20' }] }, 20], [{ ...core(33), meta_data: [{ key: '_wc_cog_cost', value: '20' }] }, 33],
    [{ id: 1, name: 'x', price: '5', meta_data: [{ key: '_purchase_price', value: '' }] }, null]];
  for (const [p, want] of cases) { assert.equal(productCostDoc.woocommerce(p).cost, want); assert.equal(P.fromChannel.woocommerce(p).cost, want); }
});

test('المقاس من غير تكلفة بياخد تكلفة منتجه الأساسي', () => {
  const p = { id: 7, name: 'عطر', price: '80', cost_of_goods_sold: { total_value: 30 } };
  const v = (id, c) => acc.variationCostDoc({ id, price: '80', attributes: [{ option: '50 مل' }], cost_of_goods_sold: { total_value: c } }, p);
  const idx = costIndex([productCostDoc.woocommerce(p), v(71, 0), v(72, 45)]);
  const cogs = ref => orderCogs({ channel: 'woocommerce', items: [{ productRef: ref, qty: 2, name: '-' }] }, idx).cogs;
  assert.equal(cogs('71'), 60); assert.equal(cogs('72'), 90); assert.equal(v(72, 45).name, 'عطر - 50 مل');
});

test('البكج ومكوناته: التكلفة مرة واحدة', () => {
  const c = (ref, cost) => ({ channel: 'woocommerce', ref, cost });
  const items = [{ productRef: '1', qty: 1, name: 'بكج', bundle: 'pack' }, { productRef: '2', qty: 1, name: 'أ', bundle: 'part' }, { productRef: '3', qty: 1, name: 'ب', bundle: 'part' }, { productRef: '4', qty: 2, name: 'ج' }];
  const run = costs => orderCogs({ channel: 'woocommerce', items }, costIndex(costs));
  assert.equal(run([c('1', 150), c('2', 80), c('3', 70), c('4', 10)]).cogs, 170);
  const noPack = run([c('2', 80), c('3', 70), c('4', 10)]);
  assert.equal(noPack.cogs, 170); assert.equal(noPack.missing.length, 0);
});
