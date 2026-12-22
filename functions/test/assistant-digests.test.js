import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productsDigest, csbotDigest, TOOLS } from '../src/assistant.js';

const now = Date.parse('2026-12-22T12:00:00Z');
const where = (cfg, d) => d.status === 'ready' ? { label: '✅ جاهز للرفع', steps: [] } : { label: '⏳ الوصف (منى)', steps: ['desc'] };
const since = d => d.at;

test('productsDigest: مراحل وواقف ونفد', () => {
  const r = productsDigest({}, [
    { id: 'a', name: 'عود 1', status: 'journey', at: '2026-12-15T00:00:00Z' },
    { id: 'b', name: 'عود 2', status: 'journey', at: '2026-12-21T00:00:00Z' },
    { id: 'c', name: 'دهن', status: 'ready', qty: 0 },
    { id: 'd', name: 'محذوف', deleted: true },
  ], [{ id: 'r1', name: 'طلب', closed: false, at: '2026-12-20T00:00:00Z' }, { id: 'r2', closed: true }], { where, since, now });
  assert.equal(r.products, 3);
  assert.deepEqual(r.byStage[0], { stage: '⏳ الوصف (منى)', count: 2 });
  assert.equal(r.stuckCount, 1);
  assert.equal(r.stuck[0].name, 'عود 1');
  assert.equal(r.stuck[0].days, 7);
  assert.equal(r.openRequests, 1);
  assert.deepEqual(r.outOfStock, ['دهن']);
});

test('csbotDigest: ترتيب ومن غير بيانات العميل', () => {
  const r = csbotDigest([
    { reasonLabel: 'شكوى', priority: 1, status: 'open', createdAt: '2026-12-22T10:00:00Z', summary: 'العميل رقمه 0551234567 وايميله a@b.com' },
    { reasonLabel: 'دفع', priority: 3, status: 'assigned', assigneeName: 'دينا', createdAt: '2026-12-22T08:00:00Z', dueAt: '2026-12-22T09:00:00Z', customerName: 'فلان' },
  ], [{ question: 'فين طلبي؟', count: 2 }, { question: 'فيه شحن مجاني؟', count: 9 }], null, now);
  assert.equal(r.openEscalations, 2);
  assert.equal(r.overdue, 1);
  assert.equal(r.unassigned, 1);
  assert.equal(r.escalations[0].with, 'دينا');
  assert.ok(!JSON.stringify(r).includes('0551234567'));
  assert.ok(!JSON.stringify(r).includes('a@b.com'));
  assert.ok(!JSON.stringify(r).includes('فلان'));
  assert.equal(r.topQuestions[0].times, 9);
});

test('الأدوات الجديدة متسجلة', () => {
  const n = TOOLS.map(t => t.name);
  assert.ok(n.includes('products_status') && n.includes('csbot_status'));
});
