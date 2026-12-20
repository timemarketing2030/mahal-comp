import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metaRowsToDays, snapStatsToDays, googleRowsToDays, tiktokRowsToDays, tzOffset, authUrl, REDIRECT } from '../src/ads-oauth.js';

test('ميتا: صف لكل حملة في اليوم، والشراء من omni_purchase قبل purchase', () => {
  const d = metaRowsToDays([
    { date_start: '2026-12-19', campaign_id: '9', campaign_name: 'عود', spend: '100.5',
      actions: [{ action_type: 'purchase', value: '1' }, { action_type: 'omni_purchase', value: '3' }],
      action_values: [{ action_type: 'omni_purchase', value: '900' }] },
    { date_start: '2026-12-20', campaign_id: '9', campaign_name: 'عود', spend: '0' },
  ], 'SAR');
  assert.deepEqual(d['2026-12-19'], [{ campaignId: '9', name: 'عود', spend: 100.5, purchases: 3, value: 900, currency: 'SAR' }]);
  assert.equal(d['2026-12-20'][0].spend, 0);
});

test('سناب: الصرف بالميكرو، والأيام الفاضية بتتشال', () => {
  const body = { timeseries_stats: [{ timeseries_stat: { breakdown_stats: { campaign: [{ id: 'c1', timeseries: [
    { start_time: '2026-12-19T00:00:00.000+03:00', stats: { spend: 25_500_000, conversion_purchases: 2, conversion_purchases_value: 400_000_000 } },
    { start_time: '2026-12-20T00:00:00.000+03:00', stats: { spend: 0, conversion_purchases: 0 } },
  ] }] } } }] };
  const d = snapStatsToDays(body, { c1: 'بخور' }, 'SAR');
  assert.deepEqual(d, { '2026-12-19': [{ campaignId: 'c1', name: 'بخور', spend: 25.5, purchases: 2, value: 400, currency: 'SAR' }] });
});

test('فرق التوقيت ورابط الموافقة', () => {
  assert.equal(tzOffset('Asia/Riyadh'), '+03:00');
  assert.equal(tzOffset('UTC'), '+00:00');
  const u = new URL(authUrl('meta', 'abc'));
  assert.equal(u.searchParams.get('redirect_uri'), REDIRECT);
  assert.equal(u.searchParams.get('state'), 'abc');
  assert.ok(u.searchParams.get('config_id'));
  assert.equal(new URL(authUrl('tiktok', 'x')).searchParams.get('app_id'), '7721391221194162183');
  assert.throws(() => authUrl('nope', 'x'));
});

test('جوجل: التكلفة بالميكرو والتحويلات من المقاييس', () => {
  const d = googleRowsToDays([
    { segments: { date: '2026-12-19' }, campaign: { id: '55', name: 'اجمل' }, metrics: { costMicros: '813500000', conversions: 4.5, conversionsValue: 1200 } },
    { segments: { date: '2026-12-19' }, campaign: { id: '56', name: 'موقوفة' }, metrics: { costMicros: '0', conversions: 0 } },
  ], 'SAR');
  assert.deepEqual(d, { '2026-12-19': [{ campaignId: '55', name: 'اجمل', spend: 813.5, purchases: 4.5, value: 1200, currency: 'SAR' }] });
  const u = new URL(authUrl('google', 's'));
  assert.equal(u.searchParams.get('access_type'), 'offline');
  assert.equal(u.searchParams.get('scope'), 'https://www.googleapis.com/auth/adwords');
});

test('tiktok report rows → days', () => {
  const d = tiktokRowsToDays([
    { dimensions: { campaign_id: 7, stat_time_day: '2026-12-19 00:00:00' }, metrics: { campaign_name: 'X', spend: '100', complete_payment: '4', complete_payment_roas: '2.5' } },
    { dimensions: { campaign_id: 8, stat_time_day: '2026-12-19 00:00:00' }, metrics: { spend: '0', complete_payment: '0' } },
  ], 'SAR');
  assert.deepEqual(d, { '2026-12-19': [{ campaignId: '7', name: 'X', spend: 100, purchases: 4, value: 250, currency: 'SAR' }] });
});
