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

import { attribute, sourceOf } from '../src/ads-dash.js';
test('orders attributed to campaigns by utm_campaign, and grouped by source', () => {
  const camps = [{ campaignId: '111', name: 'Ajmal All Prod', spend: 100 }, { campaignId: '222', name: 'snap1', spend: 50 }];
  const orders = [
    { createdAt: '2026-12-01T10:00:00Z', status: 'new', total: 300, attribution: { source: 'Google Ads', medium: 'G ads search', campaign: 'ajmalallprod' } },
    { createdAt: '2026-12-01T11:00:00Z', status: 'new', total: 80, attribution: { source: 'snapchat', campaign: '222' } },
    { createdAt: '2026-12-01T12:00:00Z', status: 'new', total: 50 },
    { createdAt: '2026-12-01T12:00:00Z', status: 'cancelled', total: 999, attribution: { campaign: 'ajmalallprod' } }];
  const r = attribute(camps, orders, '2026-12-01', '2026-12-01');
  assert.equal(camps[0].orders, 1); assert.equal(camps[0].realRoas, 3);
  assert.equal(camps[1].revenue, 80);
  assert.equal(r.matched, 2);
  assert.deepEqual(r.sources.map(s => s.source), ['google', 'snap', 'direct']);
  assert.equal(sourceOf({ source: 'ig', medium: 'social' }), 'meta');
});

test('مبيعات خدمة العملاء بتتخصم من مبيعات الإعلانات وبتتعد لوحدها', () => {
  const orders = [
    { createdAt: '2026-12-10T10:00:00Z', status: 'completed', total: 100, number: '1' },
    { createdAt: '2026-12-10T11:00:00Z', status: 'completed', total: 300, number: '2' },
  ];
  const s = salesAggregate(orders, '2026-12-10', '2026-12-10', null, o => o.number === '2');
  assert.equal(s.byDay['2026-12-10'].revenue, 100);
  assert.equal(s.byDay['2026-12-10'].csRevenue, 300);
  const t = totals({ byDay: { '2026-12-10': { spend: 50, purchases: 0, value: 0 } } }, s);
  assert.equal(t.revenue, 100); assert.equal(t.csRevenue, 300); assert.equal(t.csOrders, 1); assert.equal(t.roas, 2);
});
