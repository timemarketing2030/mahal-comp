// يومية المبيعات (الفرع وتطبيقات التوصيل) وحسابها في صافي الربح
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../src/daily-model.js';
import { summarize } from '../src/accounting.js';
import { CONNECTORS, CONNECT_FIELDS } from '../../src/connectors/index.js';

const DAY = '2027-01-02', run = o => summarize({ from: DAY, to: DAY, ...o });
const e = (source, orders, total, x = {}) => ({ date: DAY, branch: 'main', source, orders, total, ...x });

test('كل تطبيق توصيل ليه موصّل: خانة ربط، أو المطلوب عشان يتربط', () => {
  for (const id of D.DAILY_APPS) { assert.equal(CONNECTORS[id].kind, 'sales'); assert.ok(CONNECTORS[id].wait || CONNECT_FIELDS[id]); assert.equal(CONNECTORS[id].for, 'daysales'); }
});

test('الأرقام المكتوبة: عربي وفواصل، والفاضي مش صفر، والغلط بيترفض', () => {
  assert.deepEqual(D.cleanEntry({ orders: '١٢', total: '1,250٫5' }), { orders: 12, total: 1250.5 });
  assert.equal(D.cleanEntry({ orders: '', total: ' ' }), null);
  assert.deepEqual(D.cleanEntry({ orders: '', total: '300' }), { orders: 0, total: 300 });
  for (const x of [{ orders: '3', total: '' }, { orders: '-1', total: '5' }, { orders: '1.5', total: '5' }, { orders: '1', total: 'abc' }]) assert.throws(() => D.cleanEntry(x));
  assert.equal(D.pct('', 15), 15); assert.equal(D.pct('0', 15), 0); assert.equal(D.pct(140, 15), 15);
});

test('الإيراد من غير الضريبة، والعمولة على الإجمالي، وتكلفة الأكل نسبة', () => {
  const s = run({ daily: [e('branch', 10, 1150), e('jahez', 5, 575)], settings: { dailyCostPct: '30', payFeePct: 1 }, fees: { channels: { jahez: { pct: 20, fixed: 1 } } } });
  assert.equal(s.totals.orders, 15);
  assert.equal(s.totals.revenue, 1500);
  assert.equal(s.totals.cogs, 450);
  assert.equal(s.totals.fees, 11.5 + 115 + 5);
  assert.equal(s.totals.net, 918.5);
  assert.equal(s.byChannel.jahez.gross, 500 - 150 - 120);
  assert.equal(s.bySource.store.revenue, 1500);
  assert.deepEqual(s.daily, { orders: 15, revenue: 1500, skipped: 0, noFee: [], noCost: false });
});

test('عمولة أو تكلفة مش مكتوبة = تنبيه، مش رقم بالتخمين', () => {
  const s = run({ daily: [e('ninja', 2, 115)], fees: { channels: { ninja: { pct: null } } } });
  assert.equal(s.totals.fees, 0); assert.deepEqual(s.daily.noFee, ['ninja']); assert.equal(s.daily.noCost, true);
  assert.equal(run({ daily: [e('branch', 1, 100)], taxPct: 0 }).totals.revenue, 100);
});

test('يوم جاله طلبات من الربط المباشر مايتحسبش مرتين، والممسوح وبرّه الفترة مابيتحسبوش', () => {
  const order = { channel: 'jahez', status: 'completed', createdAt: DAY + 'T10:00:00Z', total: 115, tax: 15, items: [] };
  const s = run({ orders: [order], daily: [e('jahez', 9, 900), e('hungerstation', 1, 115), e('branch', 1, 115, { deleted: true }), e('branch', 1, 115, { date: '2027-01-03' })] });
  assert.equal(s.totals.revenue, 200); assert.equal(s.daily.skipped, 1); assert.equal(s.totals.orders, 2);
});

test('تجميع الأيام للفرع أو للكل', () => {
  const list = [e('branch', 1, 10), e('jahez', 2, 20.1), e('branch', 3, 30, { branch: 'b2' }), e('ninja', 1, 5, { date: '2027-01-01' }), e('ninja', 1, 5, { deleted: true })];
  assert.deepEqual(D.daysOf(list).map(d => [d.date, d.orders, d.total]), [[DAY, 6, 60.1], ['2027-01-01', 1, 5]]);
  assert.equal(D.daysOf(list, 'b2')[0].total, 30);
  assert.ok(D.isLive({ channels: [{ type: 'jahez', status: 'live' }] }, 'jahez')); assert.ok(!D.isLive({ channels: [{ type: 'jahez', status: 'pending' }] }, 'jahez'));
});
