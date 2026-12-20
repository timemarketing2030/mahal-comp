import test from 'node:test';
import assert from 'node:assert/strict';
import { adsAggregate, salesAggregate, totals } from '../src/ads-dash.js';

test('ads dashboard: spend by platform/campaign + real roas from orders', () => {
  const days = { meta_1: { '2026-12-19': { currency: 'SAR', campaigns: [{ campaignId: 'a', name: 'A', spend: 100, purchases: 2, value: 300 }, { campaignId: 'x', name: 'B2B', spend: 50 }] } },
    snap_2: { '2026-12-19': { currency: 'USD', campaigns: [{ campaignId: 's', name: 'S', spend: 20, purchases: 1, value: 40 }] }, '2026-12-01': { campaigns: [{ campaignId: 's', spend: 999 }] } } };
  const ads = adsAggregate({ sources: [{ platform: 'meta', accountId: '1', exclude: ['x'] }, { platform: 'snap', accountId: '2' }], days, accounts: {}, currency: 'SAR', from: '2026-12-10', to: '2026-12-20' });
  assert.equal(ads.byDay['2026-12-19'].spend, 175); // 100 + 20×3.75، والحملة المستبعدة مش محسوبة
  assert.equal(ads.platforms[0].platform, 'meta'); assert.equal(ads.platforms[0].roas, 3);
  assert.equal(ads.campaigns.length, 2);
  const sales = salesAggregate([
    { createdAt: '2026-12-19T10:00:00Z', status: 'new', total: 350, channel: 'salla' },
    { createdAt: '2026-12-18T22:30:00Z', status: 'shipped', total: 100, channel: 'amazon' }, // 01:30 الرياض يوم 19
    { createdAt: '2026-12-19T11:00:00Z', status: 'cancelled', total: 999, channel: 'salla' }], '2026-12-19', '2026-12-19');
  assert.equal(sales.byDay['2026-12-19'].orders, 2); assert.equal(sales.byDay['2026-12-19'].revenue, 450);
  const t = totals(ads, sales);
  assert.equal(t.spend, 175); assert.equal(t.roas, 2.57); assert.equal(t.costPerOrder, 87.5);
});

import { applyOverrides } from '../src/ads-dash.js';
test('manual override beats API spend for that day only', () => {
  const ads = { byDay: { '2026-12-01': { spend: 150, purchases: 2, value: 400, plat: { meta: { spend: 100, purchases: 2, value: 400 }, snap: { spend: 50 } } } },
    platforms: [{ platform: 'meta', spend: 100, purchases: 2, value: 400 }, { platform: 'snap', spend: 50, purchases: 0, value: 0 }], campaigns: [] };
  const out = applyOverrides(ads, { '2026-12-01': { plat: { meta: { spend: 80, override: true, byName: 'x' }, snap: { spend: 999 } } } }, '2026-12-01', '2026-12-01');
  assert.equal(out.byDay['2026-12-01'].spend, 130);
  assert.equal(out.platforms.find(p => p.platform === 'meta').spend, 80);
  assert.equal(out.platforms.find(p => p.platform === 'snap').spend, 50);
  assert.equal(out.edits.length, 1);
});
