// «الموظف المثالي»: حساب الدرجة بأرقام وهمية بالكامل
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_RULES, mergeRules, starRolesOf, scoreMonth, winners, attendanceFromSessions, workDaysIn, combineCentral } from '../../src/modules/star/rules.js';
import { brandSuccess } from '../../src/modules/star/brand-success.js';

const R = mergeRules({});

test('الدمج: تعديل وزن مقياس مايمسحش الباقي، و off بيشيله', () => {
  const r = mergeRules({ weights: { manager: 20 }, roles: { sales: { metrics: [{ id: 'orders', weight: 30 }, { id: 'quotaDays', off: true }] } } });
  assert.equal(r.weights.manager, 20);
  assert.equal(r.weights.role, 70);
  const ids = r.roles.sales.metrics.map(m => m.id);
  assert.deepEqual(ids, ['orders', 'revenue', 'contacts', 'stars']);
  assert.equal(r.roles.sales.metrics[0].weight, 30);
  assert.equal(r.roles.sales.metrics[0].label, 'بيعات مؤكدة');
  assert.equal(DEFAULT_RULES.roles.sales.metrics.length, 5); // الافتراضي ماتغيرش
});

test('أدوار المسابقة من صلاحيات الأقسام', () => {
  const m = { brands: { b1: { modules: { sales: 'agent', content: 'viewer' } } } };
  assert.deepEqual(starRolesOf(R, m, 'b1'), ['sales']);
  assert.deepEqual(starRolesOf(R, { brands: { b1: { modules: { products: 'writer', fulfillment: 'fulfillment' } } } }, 'b1'), ['products', 'fulfillment']);
  assert.deepEqual(starRolesOf(R, { brands: { b1: { modules: { ads: 'manager', sales: 'agent' } } } }, 'b1'), ['brandManager']);
  assert.deepEqual(starRolesOf(R, { isAdmin: true }, 'b1'), []);
});

test('الدرجة: 70 أرقام + 15 حضور + 15 مدير، والإنجاز مقفول عند 120%', () => {
  const people = [{ email: 'a@x', name: 'أ', roles: ['sales'] }];
  const full = {
    numbers: { 'a@x': { sales: { orders: 50, revenue: 20000, contacts: 600, stars: 4.5, quotaDays: 22 } } },
    targets: { 'a@x': { sales: { orders: 50, revenue: 20000, contacts: 600 } } },
    attendance: { 'a@x': { presentDays: 22, onTimeDays: 22, noticeReply: 90 } },
    manager: { 'a@x': { stars: 5 } },
  };
  const [row] = scoreMonth(R, people, full, { workDays: 22, final: true });
  assert.equal(row.score, 100);
  assert.equal(row.eligible, true);
  // ضعف التارجت في البيعات مايعدّيش 70 في جزء الدور
  full.numbers['a@x'].sales.orders = 200;
  assert.equal(scoreMonth(R, people, full, { workDays: 22 })[0].rolePart, 70);
});

test('الأرقام الناقصة بتتشال والأوزان بتتظبط، والخصومات بتتطرح', () => {
  const people = [{ email: 'a@x', roles: ['fulfillment'] }, { email: 'b@x', roles: ['fulfillment'] }];
  const input = {
    numbers: { 'a@x': { fulfillment: { orders: 300, sameDayPct: 95 } }, 'b@x': { fulfillment: { orders: 100, sameDayPct: 95 } } },
    penalties: { 'b@x': { fulfillment: { errors: 2 } } },
  };
  const rows = scoreMonth(R, people, input, { workDays: 22 });
  const a = rows.find(r => r.email === 'a@x'), b = rows.find(r => r.email === 'b@x');
  // متوسط الفريق 200: أ 150% ← 120%، ب 50%
  assert.equal(a.partial, true);
  assert.ok(a.score > b.score);
  assert.equal(b.penaltyPoints, 10);
  assert.equal(rows[0].email, 'a@x');
  assert.equal(rows[0].rank, 1);
});

test('الأقل أحسن (دقايق الرد) وشرط أيام الشغل والمخالفة', () => {
  const people = [{ email: 'c@x', roles: ['content'] }, { email: 'd@x', roles: ['content'] }, { email: 'e@x', roles: ['content'] }];
  const input = {
    numbers: { 'c@x': { content: { replyMin: 60 } }, 'd@x': { content: { replyMin: 240 } }, 'e@x': { content: { replyMin: 30 } } },
    attendance: { 'c@x': { presentDays: 20 }, 'd@x': { presentDays: 10 }, 'e@x': { presentDays: 22 } },
    violations: { 'e@x': 'كوبون فوق الحد' },
  };
  const rows = scoreMonth(R, people, input, { workDays: 22, final: true });
  const by = Object.fromEntries(rows.map(r => [r.email, r]));
  assert.ok(by['c@x'].rolePart > by['d@x'].rolePart);
  assert.equal(by['d@x'].eligible, false);
  assert.equal(by['e@x'].eligible, false);
  const w = winners(rows);
  assert.equal(w.star.email, 'c@x');
  assert.equal(w.roles.content.email, 'c@x');
});

test('مدير القسم ياخد متوسط درجة فريقه', () => {
  const people = [{ email: 'm@x', roles: ['brandManager'] }, { email: 'a@x', roles: ['sales'] }];
  const input = { numbers: { 'm@x': { brandManager: { approveHours: 12 } }, 'a@x': { sales: { stars: 4.5 } } } };
  const rows = scoreMonth(R, people, input, { workDays: 22 });
  const m = rows.find(r => r.email === 'm@x');
  assert.equal(m.roles[0].metrics.find(x => x.id === 'teamAvg').value, 100);
  assert.equal(m.rolePart, 70);
});

test('الحضور من سجل الجلسات: أول دخول في اليوم بتوقيت البراند', () => {
  const sessions = [
    { email: 'A@x', start: '2026-12-05T06:30:00Z' }, // السبت 9:30 ← في الميعاد
    { email: 'a@x', start: '2026-12-05T09:00:00Z' }, // نفس اليوم، مايتحسبش تاني
    { email: 'a@x', start: '2026-12-06T08:00:00Z' }, // الأحد 11:00 ← متأخر
    { email: 'a@x', start: '2026-12-11T06:00:00Z' }, // الجمعة ← مش يوم شغل
    { email: 'a@x', start: '2026-11-30T06:00:00Z' }, // شهر تاني
  ];
  assert.deepEqual(attendanceFromSessions(R, sessions, '2026-12'), { 'a@x': { presentDays: 2, onTimeDays: 1 } });
});

test('أيام الشغل في الشهر', () => {
  assert.equal(workDaysIn(R, '2026-11', new Date('2026-12-20T00:00:00Z')), 26); // نوفمبر 2026: 30 يوم منهم 4 جمعات
  assert.equal(workDaysIn(R, '2026-12', new Date('2026-12-03T10:00:00Z')), 3);
  assert.equal(workDaysIn(R, '2027-01', new Date('2026-12-20T00:00:00Z')), 0);
});

test('قرار اسلام: 6 أيام من 9 لـ 5 بتوقيت مصر، والمكافأة', async () => {
  const { localParts, rewardText } = await import('../../src/modules/star/rules.js');
  assert.equal(R.shiftStart, '09:00');
  assert.equal(R.tz, 'Africa/Cairo');
  assert.deepEqual(localParts('2026-12-20T07:30:00Z'), { ymd: '2026-12-20', min: 9 * 60 + 30 }); // شتا +2
  assert.deepEqual(localParts('2026-07-01T06:30:00Z'), { ymd: '2026-07-01', min: 9 * 60 + 30 }); // صيفي +3
  assert.deepEqual(localParts('2026-12-31T22:30:00Z'), { ymd: '2027-01-01', min: 30 });
  assert.equal(rewardText(R.reward), 'شهادة الموظف المثالي');
  assert.equal(rewardText({ money: 500, leaveDays: 1, certificate: true }), '500 ر.س + 1 يوم إجازة + شهادة الموظف المثالي');
  // 8:59 مصر في الميعاد، 9:01 متأخر
  const a = attendanceFromSessions(R, [{ email: 'x@x', start: '2026-12-05T06:59:00Z' }, { email: 'x@x', start: '2026-12-06T07:01:00Z' }], '2026-12');
  assert.deepEqual(a['x@x'], { presentDays: 2, onTimeDays: 1 });
});

test('اللي مالوش دور في البراند (أو دوره في قسم مقفول) مابيتقيّمش عليه', () => {
  const R = mergeRules({});
  const brand = { id: 'b1', modules: { sales: { enabled: true }, content: { enabled: false } } };
  assert.deepEqual(starRolesOf(R, { brands: { b1: { modules: { content: 'member' } } } }, brand), []);
  assert.deepEqual(starRolesOf(R, { brands: { b1: { modules: {} } } }, brand), []);
  assert.deepEqual(starRolesOf(R, { brands: { b2: { modules: { sales: 'agent' } } } }, brand), []);
  assert.deepEqual(starRolesOf(R, { brands: { b1: { modules: { sales: 'agent', content: 'member' } } } }, brand), ['sales']);
});

test('الترتيب المركزي: كل واحد على المطلوب منه بنسبة الإنجاز، وأدواره موزونة بحجم الشغل', () => {
  const R = mergeRules({});
  const a = { id: 'a', name: 'أ' }, b = { id: 'b', name: 'ب' };
  // س: تجهيز في البراند أ (مطلوب 10 وخلّصهم) · ص: تجهيز في أ (100 من 100) ومحتوى في ب (50%)
  const pa = [{ email: 's', name: 'س', roles: ['fulfillment'] }, { email: 'p', name: 'ص', roles: ['fulfillment'] }];
  const pb = [{ email: 'p', name: 'ص', roles: ['content'] }];
  const inA = { numbers: { s: { fulfillment: { orders: 10, sameDayPct: 95, accuracyPct: 100 } }, p: { fulfillment: { orders: 10, sameDayPct: 95, accuracyPct: 100 } } } };
  const inB = { numbers: { p: { content: { onTimePct: 45, stars: 2, ideas: 2, replyMin: 240 } } } };
  const rowsA = scoreMonth(R, pa, inA), rowsB = scoreMonth(R, pb, inB);
  let rows = combineCentral(R, [{ brand: a, rules: R, rows: rowsA }, { brand: b, rules: R, rows: rowsB }]);
  const s = rows.find(r => r.email === 's'), p = rows.find(r => r.email === 'p');
  assert.equal(s.score, 100); // خلّص المطلوب منه = 100% مهما كان العدد صغير
  assert.equal(p.roles.length, 2);
  assert.deepEqual(p.roles.map(r => r.brandName), ['أ', 'ب']);
  assert.equal(Math.round(p.score), 75); // (100% + 50%) / 2
  assert.equal(rows[0].email, 's');
  // حجم الشغل: التجهيز ضعف المحتوى ← (2×100 + 1×50)/3
  rows = combineCentral(R, [{ brand: a, rules: R, rows: rowsA, loads: { p: { fulfillment: 2 } } }, { brand: b, rules: R, rows: rowsB }]);
  assert.equal(Math.round(rows.find(r => r.email === 'p').score), 83);
  // مخالفة في أي براند تخرجه، وأيام الشغل من القواعد العامة
  const rowsV = scoreMonth(R, pb, { ...inB, violations: { p: 'غياب' } });
  rows = combineCentral({ ...R, minDays: 18 }, [{ brand: a, rules: R, rows: rowsA }, { brand: b, rules: R, rows: rowsV }], { final: true });
  assert.equal(rows.find(r => r.email === 'p').eligible, false);
  assert.equal(rows.find(r => r.email === 's').eligible, true);
});

test('الأيام قبل بداية تسجيل الدخول بتتحسب التزام للكل (لما الفريق يتبعت)', () => {
  const R = mergeRules({ tz: 'Africa/Cairo', shiftStart: '09:00', workDays: [6, 0, 1, 2, 3, 4] });
  // أول دخول في الشهر يوم 21 (الاتنين)، والنهارده 21
  const ses = [{ email: 'a@x', start: '2026-12-21T12:00:00Z' }];
  const a = attendanceFromSessions(R, ses, '2026-12', { people: ['a@x', 'b@x'], today: new Date('2026-12-21T15:00:00Z') });
  // أيام الشغل من 1 لـ 20 ديسمبر (من غير الجمعة) = 17
  assert.deepEqual(a['b@x'], { presentDays: 17, onTimeDays: 17 });
  assert.deepEqual(a['a@x'], { presentDays: 18, onTimeDays: 17 });
  // من غير people الحساب زي ما هو
  assert.deepEqual(attendanceFromSessions(R, ses, '2026-12'), { 'a@x': { presentDays: 1, onTimeDays: 0 } });
});

test('مدير البراند مابيتقيّمش على الإدارة، ولو ليه دور تاني بيتقيّم عليه', () => {
  const roles = b1 => starRolesOf(R, { brands: { b1 } }, 'b1');
  assert.deepEqual(roles({ manager: true, modules: {} }), []);
  assert.deepEqual(roles({ manager: true, modules: { ads: 'manager', content: 'manager' } }), []);
  assert.deepEqual(roles({ manager: true, modules: { ads: 'manager', fulfillment: 'fulfillment' } }), ['fulfillment']);
  assert.deepEqual(roles({ modules: { ads: 'manager' } }), ['brandManager']); // مدير قسم: زي ما هو
});

test('نجاح البراند: المبيعات قدام التارجت + الربح + الفريق، والناقص بيتشال', () => {
  const brand = { id: 'b1', name: 'ب', modules: { ads: { monthTarget: '31000' } } };
  const rows = [{ email: 'a', score: 80, roles: [{ brandId: 'b1' }] }, { email: 'm', score: 10, roles: [{ brandId: 'b1' }] }, { email: 'z', score: 0, roles: [{ brandId: 'b2' }] }];
  const base = { brand, rows, managers: ['m'], to: '2026-12-10', marginTarget: 10 };
  const s = brandSuccess({ ...base, sum: { totals: { revenue: 5000, net: 250 } } }); // المطلوب لحد يوم 10 = 10000
  assert.deepEqual(s.parts.map(p => Math.round(p.ratio * 100)), [50, 50, 80]);
  assert.equal(s.score, 60);
  assert.equal(s.partial, false);
  assert.equal(brandSuccess({ ...base, sum: { totals: { revenue: 20000, net: -900 } } }).score, 60); // 100 و0 و80
  const no = brandSuccess({ ...base, brand: { id: 'b1', name: 'ب' }, sum: null });
  assert.equal(no.score, 80); assert.equal(no.partial, true);
});
