// البلوجرز: الحسابات والاستيراد والباك أب بأرقام وهمية بالكامل
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as M from '../src/influencers-model.js';
import { normalizeSallaOrder } from '../src/normalize/salla.js';
import { normalizeWooOrder } from '../src/normalize/woocommerce.js';

test('نسخة المتصفح ونسخة السيرفر من الموديل زي بعض حرف بحرف', () => {
  const a = readFileSync(new URL('../src/influencers-model.js', import.meta.url), 'utf8');
  const b = readFileSync(new URL('../../src/modules/influencers/model.js', import.meta.url), 'utf8');
  assert.equal(a, b);
});

test('الحجم من أكبر منصة', () => {
  assert.equal(M.tierOf({ platforms: { tiktok: { followers: 9000 } } }).id, 'nano');
  assert.equal(M.tierOf({ platforms: { tiktok: { followers: 9000 }, instagram: { followers: '120,000' } } }).id, 'macro');
  assert.equal(M.tierOf({ platforms: {} }), null);
});

const stats = { codes: { LULU10: { orders: 3, revenue: 1200 } } };
const c = { id: 'c1', personName: 'لولو', stage: 'published', fee: 1000, shipCost: 25, couponCode: 'lulu10', commissionPct: 10,
  products: [{ sku: 'A', qty: 2, cost: 50 }], results: {}, paid: true, paidAt: '2026-12-11' };

test('التكلفة الكاملة = الأجر + المنتجات + الشحن + العمولة على مبيعات الكود', () => {
  assert.equal(M.productsCost(c), 100);
  assert.equal(M.collabCost(c, stats), 1000 + 100 + 25 + 120);
  assert.equal(M.roi(c, stats), Math.round(1200 / 1245 * 100) / 100);
  assert.equal(M.collabCost({ ...c, stage: 'cancelled' }, stats), 0);
});

test('النتايج المكتوبة بالإيد بتغلب الكود', () => {
  assert.deepEqual(M.couponResult(c, stats), { orders: 3, revenue: 1200, source: 'orders' });
  assert.equal(M.couponResult({ ...c, results: { revenue: 500 } }, stats).revenue, 500);
  assert.equal(M.couponResult({ ...c, results: { revenue: 500 } }, stats).source, 'manual');
});

test('مبيعات الأكواد من الطلبات: الملغي مابيتحسبش، والكود مابيتعدّش مرتين في نفس الطلب', () => {
  const out = M.couponStatsFrom([
    { status: 'delivered', total: 300, coupons: ['LULU10', 'lulu10'], createdAt: '2026-12-11T10:00:00Z' },
    { status: 'cancelled', total: 999, coupons: ['LULU10'] },
    { status: 'new', total: 200, coupons: ['OTHER'] },
    { status: 'shipped', total: 100, coupons: ['LULU10'], createdAt: '2026-12-12T10:00:00Z' },
  ], ['lulu10']);
  assert.deepEqual(out, { LULU10: { orders: 2, revenue: 400, first: '2026-12-11', last: '2026-12-12' } });
});

test('المتأخر واللوحة', () => {
  const list = [c, { id: 'c2', stage: 'shipped', dueDate: '2026-12-01', fee: 300 }, { id: 'c3', stage: 'waiting', dueDate: '2026-12-30' }];
  assert.deepEqual(list.filter(x => M.isOverdue(x, '2026-12-20')).map(x => x.id), ['c2']);
  const d = M.dashboard([{ id: 'p1', name: 'لولو', status: 'active' }], list.map(x => ({ ...x, personId: 'p1' })), stats, { ym: '2026-12', today: '2026-12-20' });
  assert.equal(d.spend, 1245 + 300);
  assert.equal(d.unpaid.length, 1);
  assert.equal(d.overdue.length, 1);
  assert.equal(d.top[0].p.name, 'لولو');
});

test('المصروف في الحسابات: المدفوع بس، والإلغاء بيمسحه', () => {
  const e = M.expenseFor(c, stats);
  assert.equal(e.id, 'inf_c1');
  assert.equal(e.data.amount, 1245); assert.equal(e.data.category, 'marketing'); assert.equal(e.data.date, '2026-12-11');
  assert.equal(M.expenseFor({ ...c, stage: 'cancelled' }, stats).data.deleted, true);
  assert.equal(M.expenseFor({ ...c, paid: false }, stats).data.deleted, true);
});

test('الاستيراد من شيت البلوجرز (نفس شكل الشيت القديم) من غير تكرار', () => {
  const text = 'قائمة البلوقرات\nم,الاسم,حساب تيك توك,رابط الحساب,رقم الجوال,المدينة,عدد المتابعين,حالة التحقق,ملاحظات\n'
    + '1,لولو,@its.lulee,https://www.tiktok.com/@its.lulee,0500000001,عنيزة,,بانتظار التحقق,\n'
    + '2,نجلاء,@blogger\\_najla,https://www.tiktok.com/@blogger\\_najla,0500000002,غير محددة,,بانتظار التحقق,المدينة غير مذكورة\n'
    + '3,تكرار,@its.lulee,,,,,,\n'
    + '4,موجودة,@old,,0500000009,,,,\n';
  const r = M.parseImport(text, [{ platforms: {}, contact: '+966 500000009' }]);
  assert.equal(r.error, null);
  assert.equal(r.people.length, 2); assert.equal(r.dupes, 2);
  assert.deepEqual(r.people[1].platforms, { tiktok: { user: 'blogger_najla', followers: null } });
  assert.equal(r.people[1].city, ''); assert.equal(r.people[1].notes, '');
  assert.equal(r.people[0].contactVia, 'whatsapp'); assert.equal(r.people[0].verify, 'pending');
  // لصق من إكسل (تاب)
  const tsv = M.parseImport('الاسم\tانستجرام\tالمتابعين\nسارة\thttps://instagram.com/sara.x/\t12000');
  assert.deepEqual(tsv.people[0].platforms, { instagram: { user: 'sara.x', followers: 12000 } });
  assert.ok(M.parseImport('a,b\n1,2').error);
});

test('الباك أب: تابين والصفوف على قد العناوين', () => {
  const tabs = M.backupTabs([{ id: 'p1', name: 'لولو', status: 'active', verify: 'ok', platforms: { tiktok: { user: 'x', followers: 10 } } }, { id: 'p2', deleted: true }],
    [{ ...c, personId: 'p1' }], stats);
  assert.deepEqual(tabs.map(t => t.tab), ['البلوجرز', 'التعاونات']);
  for (const t of tabs) { assert.equal(t.rows.length, 1); assert.equal(t.rows[0].length, t.header.length); }
});

test('الطلب الموحّد فيه أكواد الخصم (سلة وووكومرس)', async () => {
  const s = await normalizeSallaOrder({ id: 1, status: { slug: 'completed' }, amounts: { total: { amount: 100 }, discounts: [{ code: 'lulu10', discount: 10 }] }, items: [], customer: {} }, { brandId: 'b' });
  assert.deepEqual(s.coupons, ['LULU10']);
  const w = await normalizeWooOrder({ id: 2, status: 'processing', total: '50', coupon_lines: [{ code: 'najla' }], line_items: [], billing: {} }, { brandId: 'b', metaMap: {} });
  assert.deepEqual(w.coupons, ['NAJLA']);
});

test('المنطقة والتفاعل والنجاح', () => {
  assert.equal(M.regionOf({ city: 'عنيزة، بريدة' }), 'القصيم');
  assert.equal(M.regionOf({ city: 'جدة' }), 'مكة المكرمة');
  assert.equal(M.regionOf({ city: 'جدة', region: 'الرياض' }), 'الرياض');
  const cs = [{ id: 'x', personId: 'p', stage: 'done', results: { views: 1000, likes: 40, comments: 10 } }];
  assert.equal(M.engagementOf({ id: 'p', engagement: 9 }, cs), 5);
  assert.equal(M.engagementOf({ id: 'q', engagement: 9 }, cs), 9);
  assert.equal(M.successOf({ count: 1, rating: 5 }).id, 'great');
  assert.equal(M.successOf({ count: 0 }), null);
});

test('الترشيح: اللي نجح معانا ومن نفس المنطقة فوق، والمستبعد والوهمي مايظهروش، واللي روّج للمنتج وفشل بينزل', () => {
  const people = [
    { id: 'a', name: 'ناجحة', city: 'عنيزة', verify: 'ok', status: 'active', rates: { reel: 500 } },
    { id: 'b', name: 'جديدة', city: 'جدة', verify: 'pending', status: 'candidate', rates: { reel: 3000 } },
    { id: 'c', name: 'وهمي', verify: 'fake' }, { id: 'd', name: 'مستبعد', status: 'excluded' },
    { id: 'e', name: 'فشلت', city: 'بريدة', verify: 'ok', status: 'active' },
  ];
  const collabs = [
    { id: '1', personId: 'a', stage: 'done', rating: 5, fee: 500, couponCode: 'A', products: [{ sku: 'OUD1', name: 'عود' }], dueDate: '2026-11-01' },
    { id: '2', personId: 'e', stage: 'done', rating: 2, fee: 500, products: [{ sku: 'OUD1', name: 'عود' }], dueDate: '2026-11-05' },
  ];
  const st = { codes: { A: { orders: 5, revenue: 2000 } } };
  const r = M.recommend(people, collabs, st, { product: { sku: 'oud1', name: 'عود' }, region: 'القصيم', budget: 1000 });
  assert.equal(r[0].p.id, 'a');
  assert.ok(!r.some(x => ['c', 'd'].includes(x.p.id)));
  assert.ok(r.find(x => x.p.id === 'e').warn.some(w => w.includes('روّج للمنتج ده')));
  assert.ok(r.find(x => x.p.id === 'b').warn.some(w => w.includes('فوق الميزانية')));
  // اقتراح منتجات: اللي ماروّجش له، والأول اللي باع مع غيره
  const sug = M.suggestProducts('e', collabs.concat({ id: '3', personId: 'a', stage: 'done', couponCode: 'A', products: [{ sku: 'DHN', name: 'دهن' }] }),
    [{ sku: 'OUD1', name: 'عود' }, { sku: 'NEW', name: 'جديد' }, { sku: 'DHN', name: 'دهن' }], st);
  assert.deepEqual(sug.map(x => x.sku), ['DHN', 'NEW']);
});

test('ربط التعاون بحملة إعلانات: تجميع التكلفة ومبيعات الأكواد لكل حملة', () => {
  const stats = { codes: { LULU10: { orders: 3, revenue: 900 } } };
  const rows = M.byAdCampaign([
    { personName: 'لولو', fee: 500, couponCode: 'lulu10', adCampaign: { id: 'c1', name: 'رمضان', platform: 'meta' }, adUsable: true },
    { personName: 'سارة', fee: 300, adCampaign: { id: 'c1', name: 'رمضان', platform: 'meta' } },
    { personName: 'ملغي', fee: 999, stage: 'cancelled', adCampaign: { id: 'c1' } },
    { personName: 'لوحده', fee: 100 },
  ], stats);
  assert.equal(rows.length, 1);
  assert.deepEqual({ count: rows[0].count, cost: rows[0].cost, revenue: rows[0].revenue, orders: rows[0].orders, usable: rows[0].usable }, { count: 2, cost: 800, revenue: 900, orders: 3, usable: 1 });
  assert.deepEqual(rows[0].people, ['لولو', 'سارة']);
});
