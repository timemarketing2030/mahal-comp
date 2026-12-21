import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseBudgets, goalsCfg, settledRoas, monthPlan, yearRows } from '../../src/modules/ads/goals-model.js';

test('parseBudgets: اسم=عائد:ميزانية مترتبين بالعائد', () => {
  assert.deepEqual(parseBudgets('أداء عالي=3:30000|عادي=2:20,000'), [{ name: 'عادي', roas: 2, budget: 20000 }, { name: 'أداء عالي', roas: 3, budget: 30000 }]);
  assert.deepEqual(parseBudgets(''), []);
});

test('goalsCfg: أيام الثبات الافتراضي 2', () => {
  assert.equal(goalsCfg({}).settle, 2);
  assert.equal(goalsCfg({ settleDays: '0' }).settle, 0);
  assert.equal(goalsCfg({ monthTarget: '٨٠٠٠٠' }).target, 80000);
});

test('settledRoas: الأيام بعد الحد مابتدخلش', () => {
  const byDay = { '2026-12-01': { spend: 100 }, '2026-12-02': { spend: 100 }, '2026-12-03': { spend: 100 } };
  const sales = { '2026-12-01': { revenue: 300 }, '2026-12-02': { revenue: 100 }, '2026-12-03': { revenue: 0 } };
  const r = settledRoas(byDay, sales, '2026-12-01', '2026-12-03', '2026-12-01');
  assert.equal(r.roas, 3); assert.equal(r.unsettled, 2); assert.equal(r.days, 1);
});

test('monthPlan: السيناريو حسب العائد الثابت والمسموح في اليوم', () => {
  const byDay = {}, salesByDay = {};
  for (let i = 1; i <= 10; i++) { const d = `2026-12-${String(i).padStart(2, '0')}`; byDay[d] = { spend: 500 }; salesByDay[d] = { revenue: 1600 }; }
  const p = monthPlan({ byDay, salesByDay }, goalsCfg({ monthTarget: 80000, targetRoas: 3.5, budgets: 'عادي=2:20000|أداء عالي=3:30000' }), '2026-12-10');
  assert.equal(p.active.name, 'أداء عالي'); // العائد الثابت 3.2
  assert.equal(p.budget.spent, 5000);
  assert.equal(p.budget.perDay, Math.round(((30000 - 4500) / 22) * 100) / 100);
  assert.equal(p.target.sales, 16000);
  assert.equal(p.target.status, 'behind');
  assert.equal(p.roas.status, 'behind');
});

test('yearRows: تجميع بالشهر', () => {
  const rows = yearRows([{ byDay: { '2026-01-05': { spend: 10 } }, salesByDay: { '2026-01-05': { revenue: 40, orders: 2 } } }, { byDay: { '2026-07-01': { spend: 5 } }, salesByDay: {} }]);
  assert.deepEqual(rows.map(r => [r.month, r.roas]), [['2026-01', 4], ['2026-07', 0]]);
});

test('التارجت لكل شهر: رقم واحد أو شهور، والشهر الناقص ياخد اللي قبله', async () => {
  const { targetFor } = await import('../../src/modules/ads/goals-model.js');
  assert.equal(targetFor('80000', '2027-03'), 80000);
  const t = '2026-12=80000|2027-02=95000';
  assert.equal(targetFor(t, '2026-12'), 80000);
  assert.equal(targetFor(t, '2027-01'), 80000);
  assert.equal(targetFor(t, '2027-02'), 95000);
  assert.equal(targetFor(t, '2026-11'), null);
  assert.equal(targetFor('70000|2027-01=90000', '2026-11'), 70000);
  assert.equal(goalsCfg({ monthTarget: t }, '2027-03').target, 95000);
});
