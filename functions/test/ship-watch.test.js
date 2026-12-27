// مراقبة ميعاد الشحن: المراحل، كل تنبيه مرة واحدة، والنسبة
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shipStage, shipPlan, addShipped, lateStats, warnHours, leftText, healthOf, shipNote } from '../src/ship-watch-model.js';
import { runShipWatch, shipTo, amazonHealth } from '../src/ship-watch.js';
import { normalizeAmazonOrder } from '../src/normalize/marketplaces.js';
import { channelRules } from '../src/channel-issue-model.js';

const T = Date.parse('2026-12-27T12:00:00Z'), H = 36e5, iso = h => new Date(T + h * H).toISOString();

test('ميعاد أمازون بيتحفظ في الطلب الموحّد، ومن غيره null', () => {
  assert.equal(normalizeAmazonOrder({ AmazonOrderId: '1', LatestShipDate: '2026-12-28T20:59:59Z' }, { brandId: 'b' }).shipDue, '2026-12-28T20:59:59.000Z');
  assert.equal(normalizeAmazonOrder({ AmazonOrderId: '1' }, { brandId: 'b' }).shipDue, null);
});
test('المراحل حسب قاعدة المنصة', () => {
  assert.deepEqual([13, 11, 3, -1].map(h => shipStage(iso(h), T, 12)), [null, 'warn', 'urgent', 'missed']);
  assert.equal(shipStage(iso(-1), T, 0), null); assert.equal(shipStage(null, T, 12), null);
  assert.equal(shipStage(iso(3.5), T, 6), 'warn'); // نص ساعات التنبيه لو أقل من 8
  assert.deepEqual([warnHours(channelRules({}, 'amazon')), warnHours({ shipWarn: 'off' }), warnHours(channelRules({ channels: { amazon: { shipWarn: '24' } } }, 'amazon'))], [12, 0, 24]);
  assert.equal(leftText(iso(5), T), 'فاضل 5 ساعات'); assert.equal(leftText(iso(-50), T), 'فات من يومين');
});
test('كل مرحلة مرة واحدة، واللي اتأكد شحنه بيخرج، والقديم جدًا من غير تنبيه', () => {
  const os = [{ number: 'a', shipDue: iso(10) }, { number: 'b', shipDue: iso(2) }, { number: 'c', shipDue: iso(1) }, { number: 'old', shipDue: iso(-100) }];
  const p = shipPlan({}, os, { now: T, warn: 12, rows: new Map([['c', { confirmed: 'x' }], ['b', { tracking: '9' }]]) });
  assert.deepEqual(p.fresh, ['warn', 'urgent']); assert.deepEqual(Object.keys(p.entries), ['a', 'b', 'old']); assert.equal(p.lists.missed.length, 0);
  assert.match(shipNote('urgent', p.lists.urgent, 'أمازون').body, /البوليصة طالعة والشحن لسه ماتأكدش/);
  assert.deepEqual(shipPlan(p.entries, os, { now: T + 60e3, warn: 12 }).fresh, ['urgent']); // c مابقاش متأكد
  assert.deepEqual(shipPlan(p.entries, os.slice(0, 2), { now: T + 60e3, warn: 12 }).fresh, []);
});
test('نسبة التأخير في 30 يوم من غير تكرار', () => {
  let log = addShipped([], [{ number: '1', due: iso(1), at: iso(0) }, { number: '2', due: iso(-1), at: iso(0) }], T);
  log = addShipped(log, [{ number: '1', due: iso(1), at: iso(0) }], T);
  assert.deepEqual(lateStats(log, T), { n: 2, late: 1, rate: 0.5 }); assert.equal(lateStats(log, T + 31 * 24 * H).rate, null);
});

const EP = n => ({ email: n });
test('مين يوصله: القرب للفريق، والباقي معاهم المالك ومدير البراند', () => {
  const ms = [{ ...EP('own'), isOwner: true }, { ...EP('adm'), isAdmin: true }, { ...EP('f'), brands: { b: { modules: { fulfillment: 'fulfillment' } } } }, { ...EP('v'), brands: { b: { modules: { fulfillment: 'viewer' } } } }, { ...EP('m'), brands: { b: { manager: true, modules: {} } } }, { ...EP('x'), brands: { z: { manager: true } } }];
  const t = shipTo(ms, 'b', null);
  assert.deepEqual(t.warn, ['f']); assert.deepEqual([...t.all].sort(), ['adm', 'f', 'm', 'own']);
  assert.deepEqual(shipTo(ms.slice(0, 2), 'b', null).warn.sort(), ['adm', 'own']); // مفيش فريق
});

test('تقرير أمازون: بيتطلب، بيتقري، والصلاحية الناقصة مابتوقفش المراقبة', async () => {
  const sec = { marketplaces: ['SA'] }, mk = 'A17E79C6D8DWNP', rep = { performanceMetrics: [{ marketplaceId: mk, lateShipmentRate: { rate: 0.25, orderCount: 8, lateShipmentCount: 2, status: 'BAD', targetValue: 0.04 }, accountHealthRating: { ahrStatus: 'WARNED' } }] };
  const api = { spCall: async (_s, _a, m) => m === 'POST' ? { reportId: 'r1' } : { processingStatus: 'DONE', reportDocumentId: 'd' }, amazonReportText: async () => JSON.stringify(rep) };
  const a = await amazonHealth(sec, {}, T, api); assert.equal(a.report.id, 'r1');
  const b = await amazonHealth(sec, a, T, api); assert.equal(b.report, null); assert.equal(b.official.late.rate, 0.25);
  assert.deepEqual(await amazonHealth(sec, { official: b.official }, T + H, api), {});
  const no = await amazonHealth(sec, {}, T, { spCall: async () => { throw new Error('أمازون رفضت (403)'); } }); assert.match(no.officialError.text, /Selling Partner Insights/);
  assert.equal(healthOf({ performanceMetrics: [] }, mk), null);
});

function memDb(D) {
  let id = 0; const get = (o, f) => f.split('.').reduce((x, k) => x?.[k], o);
  const ref = path => ({ path, id: path.split('/').pop(), get: async () => ({ exists: path in D, id: path.split('/').pop(), ref: ref(path), data: () => D[path] && structuredClone(D[path]) }), set: async (v, o) => { D[path] = o?.merge ? { ...D[path], ...v } : structuredClone(v); } });
  const col = (path, fs = []) => ({ doc: x => ref(`${path}/${x || 'n' + ++id}`), where: (f, op, v) => col(path, [...fs, x => op === 'in' ? v.includes(get(x, f)) : get(x, f) === v]), orderBy: () => col(path, fs), limit: () => col(path, fs),
    get: async () => ({ docs: await Promise.all(Object.keys(D).filter(k => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/') && fs.every(f => f(D[k]))).map(k => ref(k).get())) }) });
  return { doc: ref, collection: p => col(p), batch: () => { const l = []; return { set: (r, v) => l.push(() => r.set(v)), delete: r => l.push(() => { delete D[r.path]; }), commit: async () => { for (const f of l) await f(); } }; } };
}
test('دورة كاملة: ميعاد ناقص بيتجاب، تنبيه، تصعيد، ثم الشحن بيتأكد فالجرس يفضى والسجل يتكتب', async () => {
  const W = 'workspaces/mahal', B = `${W}/brands/b`, D = { [`${W}/secrets/s`]: { marketplaces: ['SA'] },
    [`${B}/orders/amazon_1`]: { channel: 'amazon', number: '1', status: 'new', ext: { amazon: { fulfillment: 'MFN' } } }, [`${B}/orders/amazon_2`]: { channel: 'amazon', number: '2', status: 'new', shipDue: iso(1), ext: { amazon: { fulfillment: 'AFN' } } } };
  const db = memDb(D), ms = [{ email: 'own', isOwner: true }, { email: 'f', brands: { b: { modules: { fulfillment: 'fulfillment' } } } }];
  const brand = h => ({ channels: [{ type: 'amazon', status: 'live', secretKey: 's', lastSync: iso(h) }, { type: 'salla', status: 'live' }] });
  const api = { spGet: async () => ({ LatestShipDate: iso(10) }), spCall: async () => { throw new Error('(403)'); } };
  const bell = () => Object.entries(D).filter(([k]) => k.startsWith(`${W}/notifications/`)).map(([, v]) => `${v.key.split(':').pop()}>${v.to}`).sort();
  await runShipWatch(db, 'b', brand(0), ms, T, api);
  assert.equal(D[`${B}/orders/amazon_1`].shipDue, iso(10)); assert.deepEqual(bell(), ['warn>f']);
  await runShipWatch(db, 'b', brand(0), ms, T + 60e3, api); assert.equal(bell().length, 1);
  await runShipWatch(db, 'b', brand(7), ms, T + 7 * H, api); assert.deepEqual(bell(), ['urgent>f', 'urgent>own']);
  D[`${B}/bundles/x`] = { channel: 'amazon', orders: [{ ref: '1', tracking: '5', confirmed: iso(8) }] };
  await runShipWatch(db, 'b', brand(8), ms, T + 8 * H, api); assert.deepEqual(bell(), []);
  const st = D[`${B}/m/fulfillment/status/ship_amazon`]; assert.deepEqual(st.log, [{ n: '1', due: iso(10), at: iso(8), late: false }]); assert.deepEqual(st.entries, {});
  await runShipWatch(db, 'b', brand(8), ms, T + 11 * H, api); assert.deepEqual(bell(), ['blind>f', 'blind>own']);
  await runShipWatch(db, 'b', brand(11), ms, T + 11 * H, api); assert.deepEqual(bell(), []);
});
