import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { storeLines } from '../../src/modules/admin-fulfillment-link.js';

const SRC = new URL('../../src/', import.meta.url);
const files = readdirSync(SRC, { recursive: true }).filter(f => f.endsWith('.js'));

test('صفحات الموافقة بتتفتح من open-link.js بس، عشان كل زرار ربط يسأل: هنا ولا متصفح تاني', () => {
  const bad = files.filter(f => !f.endsWith('open-link.js') && /location\.href\s*=\s*(r\.url|\(await)/.test(readFileSync(new URL(f.replaceAll('\\', '/'), SRC), 'utf8')));
  assert.deepEqual(bad, []);
});
test('وصلة التجهيز: السطر باسم المتجر الفعلي وحالته', () => {
  const at = '2026-01-01T00:00:00Z', one = c => storeLines({ channels: [{ type: 'woocommerce', ...c }] })[0];
  assert.match(one({ status: 'live', lastSync: at }).title, /ووكومرس/);
  assert.deepEqual([one({ status: 'live', lastSync: at }).ok, one({ status: 'live' }).ok, one({ status: 'pending' }).ok, one({ status: 'live', lastSync: at, syncError: 'HTTP 403' }).ok], [true, null, null, false]);
  assert.deepEqual(storeLines({ channels: [{ type: 'salla', status: 'live' }, { type: 'moyasar', status: 'live' }, { type: 'woocommerce', status: 'off' }] }), []);
  assert.deepEqual(storeLines({}), []);
});
