import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statusMap, statusRows } from '../src/salla-status.js';

test('منتج منشور بصورة ولينك', () => {
  const m = statusMap([{ ref: '938243682', sku: 'Oud_008', status: 'live', url: 'https://x/p938243682', images: ['https://img/1.png', 'https://img/2.png'] }]);
  assert.deepEqual(m, { Oud_008: { id: 938243682, status: 'منشور', url: 'https://x/p938243682', img: 'https://img/1.png' } });
});

test('مخفي أو خلصان = مسودة، ومن غير صورة = ""', () => {
  const m = statusMap([{ ref: 1, sku: 'A_1', status: 'hidden' }, { ref: 2, sku: 'A_2', status: 'out', images: [] }]);
  assert.equal(m.A_1.status, 'مسودة'); assert.equal(m.A_2.status, 'مسودة'); assert.equal(m.A_2.img, ''); assert.equal(m.A_1.url, '');
});

test('الخيارات تتسجل تحت بيانات المنتج الأب', () => {
  const m = statusMap([{ ref: 5, sku: '', status: 'live', url: 'u', variants: [{ sku: 'Msk_001' }, { sku: 'Msk_002' }, { sku: '' }] }]);
  assert.deepEqual(Object.keys(m), ['Msk_001', 'Msk_002']);
  assert.equal(m.Msk_002.id, 5);
});

test('SKU مكرر: المنشور يكسب', () => {
  const m = statusMap([{ ref: 9, sku: 'X_1', status: 'live' }, { ref: 10, sku: 'X_1', status: 'hidden' }]);
  assert.equal(m.X_1.id, 9);
});

test('صف من غير رقم سلة يتجاهل', () => { assert.deepEqual(statusRows({ sku: 'Z_1', status: 'live' }), []); });

test('rawStatus من سلة يكسب: sale حتى لو خلصان = منشور', () => {
  const m = statusMap([{ ref: 3, sku: 'B_1', status: 'out', rawStatus: 'sale' }, { ref: 4, sku: 'B_2', status: 'out', rawStatus: 'out' }]);
  assert.equal(m.B_1.status, 'منشور'); assert.equal(m.B_2.status, 'مسودة');
});
