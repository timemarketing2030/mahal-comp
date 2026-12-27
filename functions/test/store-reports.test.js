import test from 'node:test';
import assert from 'node:assert/strict';
import { sallaDay, gaDays, pullDays, aggregateStore, readScope, reportUrl, storeReports } from '../src/store-reports.js';
import { discover, authorizeUrl } from '../src/csbot-mcp.js';

const call = async (t, a) => {
  assert.equal(a.from_date, a.to_date);
  if (t === 'reports_conversion_funnel') return { totals: { visits: 1337, add_to_cart: 47, cart_views: 41, checkouts: 23, orders: 8 } };
  if (a.dimension === 'source') return { rows: [{ label: 'google', visits: 470, purchases: 5, sales: 1016.5 }, { label: 'direct', visits: 732, purchases: 3, sales: 994.84 }], next_offset: null };
  if (a.dimension === 'campaign') return a.offset ? { rows: [{ label: 'y', visits: 2, purchases: 1, sales: 9, details: { source: 'snapchat' } }], next_offset: null }
    : { rows: [{ label: '24', visits: 33, purchases: 2, sales: 371.5, details: { source: 'google' } }, { label: 'ig', visits: 4, purchases: 0, sales: 0, details: { source: 'ig' } }, { label: 'z', visits: 9, purchases: 9, sales: 9, details: { source: 'newsletter' } }], next_offset: 100 };
  if (a.dimension === 'city') return { rows: [{ label: 'جدة', sales: 328.03 }], next_offset: null };
  throw new Error('طريقة الدفع واقعة');
};
test('يوم من تقارير المتجر: القمع والمصادر والحملات بكل صفحاتها، وجزء واقع مابيوقعش اليوم', async () => {
  const d = await sallaDay(call, '2026-12-26');
  assert.deepEqual([d.visits, d.addToCart, d.cartViews, d.checkouts, d.orders], [1337, 47, 41, 23, 8]);
  assert.equal(d.plats.google.sales, 371.5); assert.equal(d.plats.meta.visits, 4); assert.equal(d.plats.snap.orders, 1);
  assert.equal(d.cities[0].name, 'جدة'); assert.equal('pays' in d, false);
  await assert.rejects(sallaDay(async () => ({}), '2026-12-26'), /فاضي/);
  await assert.rejects(sallaDay(async t => { if (t === 'reports_conversion_funnel') return { totals: { visits: 1 } }; throw Object.assign(new Error('x'), { status: 401 }); }, '2026-12-26'));
});
test('أناليتكس: يوم من غير بيانات = أصفار، والمدفوع بس بيتحسب على المنصة', async () => {
  const row = (d, m) => ({ dimensionValues: d.map(value => ({ value })), metricValues: m.map(v => ({ value: String(v) })) });
  const run = async b => { const k = b.dimensions.map(x => x.name).join(); return { rows: k === 'date' ? [row(['20261226'], [100, 9, 5, 2])] : k.includes('city') ? [row(['20261226', 'Riyadh'], [300])]
    : [row(['20261226', 'google', 'cpc'], [40, 1, 200]), row(['20261226', 'google', 'organic'], [30, 1, 100]), row(['20261226', '(direct)', '(none)'], [30, 0, 0])] }; };
  const d = await gaDays(run, '2026-12-25', '2026-12-26');
  assert.equal(d['2026-12-25'].visits, 0); assert.equal(d['2026-12-26'].visits, 100); assert.equal(d['2026-12-26'].cartViews, null);
  assert.deepEqual(d['2026-12-26'].plats.google, { visits: 40, orders: 1, sales: 200 }); assert.deepEqual(d['2026-12-26'].sources[0], { name: 'google', visits: 70, orders: 2, sales: 300 });
});
test('الأيام المطلوبة: آخر 3 دايمًا، وبعدها الناقص أو اللي من مصدر تاني', () => {
  const have = { '2026-12-27': 'store', '2026-12-26': 'store', '2026-12-25': 'store', '2026-12-24': 'store', '2026-12-23': 'ga' };
  assert.deepEqual(pullDays(have, 'store', '2026-12-27', 5), ['2026-12-27', '2026-12-26', '2026-12-25', '2026-12-23', '2026-12-22']);
});
test('التجميع: مجموع الفترة ونسبها، وبره الفترة مابيتحسبش، ومفيش أيام = null', () => {
  const x = { src: 'store', visits: 100, addToCart: 10, cartViews: 8, checkouts: 5, orders: 2, sources: [{ name: 'google', visits: 60, orders: 2, sales: 50 }], plats: { snap: { visits: 3, orders: 1, sales: 20 } } };
  const r = aggregateStore({ '2026-12-25': x, '2026-12-26': x, '2026-12-01': x }, '2026-12-25', '2026-12-26');
  assert.equal(r.visits, 200); assert.equal(r.rates.orders, 2); assert.equal(r.sources[0].sales, 100); assert.deepEqual(r.plats, [{ platform: 'snap', visits: 6, orders: 2, sales: 40 }]); assert.equal(r.days, 2);
  assert.equal(aggregateStore({}, '2026-12-25', '2026-12-26'), null);
});
test('الربط: أقل صلاحية، وللمتجر اللي ليه موصّل بس', async () => {
  assert.equal(readScope(['reports.read', 'orders.read_write', 'offline_access']), 'reports.read offline_access'); assert.equal(readScope(['mcp:full']), '');
  assert.ok(reportUrl({ channels: [{ type: 'salla', status: 'live' }] })); assert.equal(reportUrl({ channels: [{ type: 'salla', status: 'off' }, { type: 'woocommerce' }] }), null);
  assert.ok(!authorizeUrl({ authorization_endpoint: 'https://a/x', scopes: ['mcp:full'], resource: 'r' }, { clientId: 'c', redirectUri: 'u', state: 's', challenge: 'h', scope: '' }).includes('scope='));
  const f = async u => { const ok = { 'https://m.test/.well-known/oauth-protected-resource/mcp': { authorization_servers: ['https://id.test/realm'] }, 'https://id.test/realm/.well-known/openid-configuration': { authorization_endpoint: 'https://id.test/a', token_endpoint: 'https://id.test/t' } }[u];
    return { ok: !!ok, status: ok ? 200 : 404, text: async () => JSON.stringify(ok || {}) }; };
  assert.equal((await discover('https://m.test/mcp', f)).authorization_endpoint, 'https://id.test/a');
});

// قاعدة وهمية صغيرة للمستندات اللي السحب بيلمسها
function fakeDb(seed) {
  const D = new Map(Object.entries(seed)), doc = p => ({ path: p, get: async () => ({ exists: D.has(p), data: () => D.get(p) }), set: async (x, o) => { D.set(p, o?.merge ? { ...D.get(p), ...x } : x); }, delete: async () => { D.delete(p); } });
  const collection = p => ({ doc: id => doc(`${p}/${id}`), select: () => collection(p), get: async () => ({ docs: [...D].filter(([k]) => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')).map(([k, v]) => ({ id: k.slice(p.length + 1), data: () => v })) }), add: async () => {} });
  return { D, doc, collection, runTransaction: fn => fn({ get: r => r.get(), set: (r, x, o) => r.set(x, o) }) };
}
const make = (db, ga) => { const sent = []; return { sent, r: storeReports({ db, WS: 'w', redirect: 'https://x/r', today: () => '2026-12-27', ga, notifyAdmins: async m => { sent.push(m); } }) }; };
test('السحب من غير ربط: أناليتكس، ومابيكتبش فوق يوم من تقارير المتجر، والقفل بيمنع سحبين', async () => {
  const db = fakeDb({ 'w/brands/b': {}, 'w/brands/b/m/ads/store/2026-12-26': { src: 'store', visits: 777 } });
  const { r } = make(db, async () => async () => ({ rows: [] }));
  assert.equal((await r.sync('b')).src, 'ga'); assert.equal(db.D.get('w/brands/b/m/ads/store/2026-12-26').visits, 777); assert.equal(db.D.get('w/brands/b/m/ads/store/2026-12-27').src, 'ga');
  db.D.set('w/brands/b/m/ads/storeState/main', { busyUntil: Date.now() + 1e5 }); assert.deepEqual(await r.sync('b'), { busy: true });
  assert.deepEqual(await make(fakeDb({ 'w/brands/b': {} }), async () => null).r.sync('b'), { linked: false });
});
test('الربط انتهى: الحالة بتقول مش متوصل، والتنبيه مرة واحدة', async () => {
  const db = fakeDb({ 'w/brands/b': {}, 'w/secrets/b_storereports': { access_token: 'a', exp: 1, url: 'https://m.test/mcp' } }), { r, sent } = make(db, async () => null);
  assert.equal((await r.sync('b')).ok, false); await r.sync('b'); assert.equal(sent.length, 1); assert.equal((await r.status('b')).connected, false);
});
