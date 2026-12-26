import test from 'node:test';
import assert from 'node:assert/strict';
import { purgeRows, bundleForBackup, purgePlatformPii, PII_DAYS } from '../src/platform-pii.js';

const now = Date.parse('2026-12-26T00:00:00Z'), old = new Date(now - (PII_DAYS + 1) * 864e5).toISOString(), fresh = new Date(now - 864e5).toISOString();
const rows = () => [{ ref: '1', at: old, customer: 'عميل', city: 'Jeddah', tracking: 't', labelUrl: 'u', invoice: true }, { ref: '2', at: fresh, customer: 'عميل', labelUrl: 'u' }];

test('بيانات المستلم بتتمسح بعد المدة بس، والتتبع والمدينة بيفضلوا', () => {
  const r = purgeRows(rows(), new Date(now - PII_DAYS * 864e5));
  assert.equal(r.n, 1);
  assert.deepEqual(r.out[0], { ref: '1', at: old, city: 'Jeddah', tracking: 't', invoice: null, piiPurged: true });
  assert.equal(r.out[1].customer, 'عميل');
  assert.equal(purgeRows(r.out, new Date(now - PII_DAYS * 864e5)).n, 0);
});

test('الباك أب: تجميعة أمازون من غير اسم المستلم، وسلة زي ما هي', () => {
  assert.ok(bundleForBackup({ channel: 'amazon', orders: rows() }).orders.every(o => !('customer' in o) && !('labelUrl' in o)));
  const s = { channel: 'salla', orders: rows() };
  assert.equal(bundleForBackup(s), s);
});

test('المسح اليومي: بيشيل الفاتورة القديمة ويحدّث التجميعة', async () => {
  const D = { orders: rows() }, deleted = [], ref = {};
  const db = {
    collection: p => p.endsWith('/bundles') ? { where: () => ({ get: async () => ({ docs: [{ ref, data: () => D }] }) }) } : { get: async () => ({ docs: [{ id: 'b' }] }) },
    doc: p => ({ delete: async () => deleted.push(p) }),
    runTransaction: f => f({ get: async () => ({ data: () => D }), update: (_, x) => Object.assign(D, x) }),
  };
  assert.equal(await purgePlatformPii(db, 'w', now), 1);
  assert.deepEqual(deleted, ['w/brands/b/channelInvoices/amazon_1']);
  assert.ok(!D.orders[0].customer && D.orders[1].customer);
  assert.equal(await purgePlatformPii(db, 'w', now), 0);
});
