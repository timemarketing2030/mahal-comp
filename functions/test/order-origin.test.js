// مصدر الطلب وطلبات خدمة العملاء على كارت التجهيز
import test from 'node:test';
import assert from 'node:assert/strict';
import { orderOrigin, sourceLabel } from '../src/order-origin.js';
import { sallaAttribution } from '../src/normalize/salla.js';
import { issueOnSalla } from '../src/salla-issue.js';
import { RULE_DEFAULTS } from '../src/rules.js';

const S = d => sourceLabel(sallaAttribution(d), ['NEW10']);
test('مصدر الطلب من تفاصيل سلة', () => {
  assert.equal(S({ type: 'coupon', utm_source: 'Google Ads', utm_campaign: 'newd', utm_medium: 'G ads pmax' }), 'إعلان جوجل (newd)');
  assert.equal(S({ type: 'google', utm_source: '' }), 'بحث جوجل');
  assert.equal(S({ type: 'direct' }), 'مباشر');
  assert.equal(S({ type: 'coupon' }), 'كوبون NEW10');
  assert.equal(S({ type: 'x', utm_source: 'snapchat', utm_medium: 'cpc' }), 'إعلان سناب');
  assert.equal(S({ type: 'x', utm_source: 'instagram', utm_medium: 'social' }), 'انستجرام');
  assert.equal(S({ type: 'some-site.com' }), 'some-site.com');
  assert.equal(sourceLabel(null), '');
});
test('خدمة العملاء: عمل الطلب، أو باعه بعد تواصل. ونسخة أمازون مش منهم', () => {
  assert.deepEqual(orderOrigin({ attribution: { source: 'merchant-dashboard' }, maker: 'رحاب' }), { source: 'لوحة المتجر', cs: { by: 'رحاب', via: 'made' } });
  assert.deepEqual(orderOrigin({ attribution: { source: 'direct' }, rep: { name: 'أحمد', via: 'sold' } }), { source: 'مباشر', cs: { by: 'أحمد', via: 'sold' } });
  assert.equal(orderOrigin({ made: true, mirror: true }).cs, null);
  assert.equal(orderOrigin({ attribution: { source: 'direct' } }).cs, null);
});
test('قايمة الإصدار بترجّع المصدر، ومين عمل الطلب، ومن غير نداء زيادة لو المصدر محفوظ', async () => {
  const real = globalThis.fetch; let source = 'store', calls = [];
  globalThis.fetch = async (_u, o) => { const p = JSON.parse(o.body).url.replace('https://api.salla.dev/admin/v2/', ''); calls.push(p);
    const data = p.startsWith('orders?') ? [{ id: 9, reference_id: 5, source, status: { slug: 'under_review' }, total: { amount: 100 }, payment_method: 'mada', features: {} }]
      : p.endsWith('/shipments') ? [{ type: 'shipment', courier_name: 'سحاب', ship_to: { city: 'الرياض', short_address: 'AAAA1111', district: 'حي', address_line: 'شارع' } }]
      : p.endsWith('/histories') ? [{ created_by: { name: 'رحاب ' } }] : { source_details: { type: 'google' } };
    return { status: 200, json: async () => ({ status: 200, body: { data } }) }; };
  const db = { doc: p => ({ get: async () => ({ data: () => (p.endsWith('/b_salla') ? { accessToken: 't' } : undefined) }) }) };
  const run = async o => { calls = []; return (await issueOnSalla(db, 'w', 'b', [{ ref: '5', courier: '', flags: '', ...o }], { origins: true, rules: RULE_DEFAULTS, relayInfo: { url: 'http://x', key: 'k' } })).plan[0]; };
  try {
    assert.equal((await run({ attribution: { source: 'direct' } })).origin.source, 'مباشر'); assert.ok(!calls.includes('orders/9'));
    assert.equal((await run({})).origin.source, 'بحث جوجل'); assert.ok(calls.includes('orders/9'));
    source = 'merchant-dashboard';
    const p = await run({}); assert.deepEqual(p.origin.cs, { by: 'رحاب', via: 'made' }); assert.equal(calls.filter(c => c.endsWith('/histories')).length, 1); assert.notEqual(p.skip, true);
  } finally { globalThis.fetch = real; }
});
