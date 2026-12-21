import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteOf, periods, shape, seoReport, errorText } from '../src/seo.js';

test('siteOf: كل أشكال كتابة الخاصية', () => {
  assert.equal(siteOf('example.com'), 'sc-domain:example.com');
  assert.equal(siteOf('www.Example.com/'), 'sc-domain:example.com');
  assert.equal(siteOf('sc-domain:Example.com'), 'sc-domain:example.com');
  assert.equal(siteOf('https://Example.com'), 'https://example.com/');
  assert.equal(siteOf('https://example.com/blog'), 'https://example.com/blog/');
  assert.equal(siteOf(''), '');
  assert.equal(siteOf('مش رابط'), '');
});

test('periods: الفترة بتخلص قبل النهارده بـ 3 أيام والمقارنة بنفس الطول', () => {
  assert.deepEqual(periods(7, '2026-12-21'), { days: 7, from: '2026-12-12', to: '2026-12-18', pFrom: '2026-12-05', pTo: '2026-12-11' });
  assert.equal(periods(999, '2026-12-21').days, 28);
});

test('shape: نسبة النقر بالمية والترتيب لرقم عشري واحد', () => {
  assert.deepEqual(shape({ clicks: 5, impressions: 200, ctr: 0.025, position: 7.4567 }), { clicks: 5, impressions: 200, ctr: 2.5, position: 7.5 });
  assert.deepEqual(shape(), { clicks: 0, impressions: 0, ctr: 0, position: 0 });
});

test('seoReport: بيبعت 7 طلبات ويرتّب الأيام', async () => {
  const calls = [];
  const fetchFn = async (url, opt) => {
    const b = JSON.parse(opt.body); calls.push({ url, b, auth: opt.headers.Authorization });
    const dim = b.dimensions?.[0];
    const rows = !dim ? [{ clicks: b.startDate === '2026-12-12' ? 10 : 5, impressions: 100, ctr: 0.1, position: 3 }]
      : dim === 'date' ? [{ keys: ['2026-12-13'], clicks: 2 }, { keys: ['2026-12-12'], clicks: 1 }]
      : [{ keys: [dim + '-1'], clicks: 3, impressions: 30, ctr: 0.1, position: 2 }];
    return { ok: true, status: 200, json: async () => ({ rows }) };
  };
  const r = await seoReport({ site: 'sc-domain:example.com', days: 7, token: 'T', today: '2026-12-21', fetchFn });
  assert.equal(calls.length, 7);
  assert.ok(calls[0].url.includes(encodeURIComponent('sc-domain:example.com')));
  assert.equal(calls[0].auth, 'Bearer T');
  assert.equal(r.totals.clicks, 10); assert.equal(r.prev.clicks, 5);
  assert.deepEqual(r.byDate.map(x => x.date), ['2026-12-12', '2026-12-13']);
  assert.equal(r.queries[0].key, 'query-1');
});

test('errorText: رسالة واضحة لكل سبب', () => {
  assert.match(errorText({ status: 403, message: 'User does not have sufficient permission' }, 'sc-domain:x.com', 'a@b.com'), /a@b\.com/);
  assert.match(errorText({ status: 403, message: 'Search Console API has not been used in project' }, 's', 'e'), /مش متفعّل/);
  assert.match(errorText({ status: 404, message: '' }, 'sc-domain:x.com', 'e'), /مش موجودة/);
});

import { gaPropertyOf, gaReport, gaErrorText } from '../src/seo.js';

test('gaPropertyOf: رقم أو properties/ أو لينك أناليتكس', () => {
  assert.equal(gaPropertyOf('123456789'), 'properties/123456789');
  assert.equal(gaPropertyOf('properties/123456789'), 'properties/123456789');
  assert.equal(gaPropertyOf('https://analytics.google.com/analytics/web/#/p123456789/reports/intelligenthome'), 'properties/123456789');
  assert.equal(gaPropertyOf('G-ABC123'), '');
  assert.equal(gaPropertyOf(''), '');
});

test('gaReport: القنوات والبحث العضوي وصفحات الدخول، والفترة لحد امبارح', async () => {
  const calls = [];
  const fetchFn = async (url, opt) => {
    const b = JSON.parse(opt.body); calls.push({ url, b });
    const prev = b.dateRanges[0].startDate < '2026-12-10';
    const rows = b.dimensions[0].name === 'landingPage'
      ? [{ dimensionValues: [{ value: '/blog/x' }], metricValues: [{ value: '40' }, { value: '30' }, { value: '2' }, { value: '500' }] }]
      : [{ dimensionValues: [{ value: 'Organic Search' }], metricValues: [{ value: prev ? '50' : '100' }, { value: '80' }, { value: '5' }, { value: '1000' }] },
         { dimensionValues: [{ value: 'Paid Search' }], metricValues: [{ value: '300' }, { value: '200' }, { value: '9' }, { value: '3000' }] }];
    return { ok: true, status: 200, json: async () => ({ rows }) };
  };
  const r = await gaReport({ property: 'properties/1', days: 7, token: 'T', today: '2026-12-21', fetchFn });
  assert.equal(calls.length, 3);
  assert.ok(calls[0].url.endsWith('properties/1:runReport'));
  assert.equal(r.from, '2026-12-14'); assert.equal(r.to, '2026-12-20');
  assert.equal(r.organic.sessions, 100); assert.equal(r.prevOrganic.sessions, 50);
  assert.equal(r.total.sessions, 400);
  assert.equal(r.channels[0].key, 'Paid Search');
  assert.equal(r.pages[0].key, '/blog/x');
  assert.equal(calls[2].b.dimensionFilter.filter.stringFilter.value, 'Organic Search');
});

test('gaErrorText: الصلاحية والرقم الغلط', () => {
  assert.match(gaErrorText({ status: 403, message: 'no permission' }, 'properties/1', 'a@b.com'), /a@b\.com/);
  assert.match(gaErrorText({ status: 400, message: '' }, 'properties/1', 'e'), /غلط/);
});
