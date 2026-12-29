import test from 'node:test';
import assert from 'node:assert/strict';
import { brandStatus } from '../../src/modules/connect-status-model.js';

const find = (s, g, id) => s.groups.find(x => x.id === g).rows.find(r => r.id === id);
const EMPTY = { platforms: [], conns: [], oneup: [] };

test('براند جديد من غير أي ربط: كله ناقص ومفيش حاجة بتقع', () => {
  const s = brandStatus({ id: 'n', name: 'جديد' }, EMPTY);
  assert.equal(s.ok, 0); assert.equal(s.warn, 0); assert.equal(s.off, 3 + 5 + 4 + 2);
});
test('الحساب بيتحسب لبراندُه بس، و«مش محتاجه» مابيتحسبش', () => {
  const data = { oneup: [], conns: [{ accounts: [{ net: 'tiktok', name: '@a', brandId: 'a' }, { net: 'youtube', name: 'y', brandId: 'b', off: true }] }],
    platforms: [{ id: 'snap', status: 'live', accounts: [{ name: 's', brandId: 'b' }] }] };
  assert.equal(find(brandStatus({ id: 'a' }, data), 'social', 'tiktok').st, 'ok');
  const b = brandStatus({ id: 'b' }, data);
  assert.equal(find(b, 'social', 'tiktok').st, 'off'); assert.equal(find(b, 'social', 'youtube').st, 'off'); assert.equal(find(b, 'ads', 'snap').st, 'ok');
});
test('سناب عن طريق OneUp بيتحسب مربوط', () => {
  const r = find(brandStatus({ id: 'a' }, { ...EMPTY, oneup: [{ accounts: [{ network: 'SnapChat', name: 'x', brandId: 'a' }] }] }), 'social', 'snapchat');
  assert.equal(r.st, 'ok'); assert.match(r.text, /OneUp/);
});
test('القنوات: المربوطة والواقفة واللي فيها مشكلة، وجوجل من إعدادات السيو', () => {
  const s = brandStatus({ id: 'a', channels: [{ type: 'woocommerce', status: 'live' }, { type: 'moyasar', status: 'error' }, { type: 'oto', status: 'pending' }, { type: 'tabby', status: 'off' }], modules: { seo: { enabled: true, gscSite: 'x.com' } } }, EMPTY);
  assert.deepEqual(s.groups[0].rows.map(r => r.st), ['ok', 'warn', 'off']);
  assert.equal(find(s, 'google', 'gsc').st, 'ok'); assert.equal(find(s, 'google', 'ga').st, 'off');
});
test('خطأ السحب بيبان مشكلة، والقراية اللي فشلت مابتتقالش ناقص', () => {
  const s = brandStatus({ id: 'a' }, { platforms: [{ id: 'meta', status: 'live', accounts: [{ name: 'm', brandId: 'a', lastError: 'Missing Permissions' }] }], conns: null, oneup: [] });
  assert.equal(find(s, 'ads', 'meta').st, 'warn'); assert.equal(s.unknown, 5);
});
