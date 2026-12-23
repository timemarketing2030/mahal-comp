// التجهيز من المنصة من غير اللوحة القديمة: تنبيه سلة، المفتاح، الملاحظات، ومفتاح قفل اللوحة. كله ببيانات وهمية.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sallaEvent, fetchSallaOrder, saveSallaOrder, sallaVerified, forwardHook, FORWARD_URL, healthPatch, stalled } from '../src/salla-live.js';
import { expMs, tokenState, tokenAction, renewToken, mirrorJson } from '../src/salla-token.js';
import { legacyOn, saveLink, setLegacy, linkStatus, sallaGuard } from '../src/salla-admin.js';
import { issueOnSalla, liveTracking, liveFlags } from '../src/salla-issue.js';
import { RULE_DEFAULTS } from '../src/rules.js';

const DAY = 864e5, NOW = Date.parse('2026-12-30T06:00:00Z');
// Firestore صغيرة في الذاكرة على قد اللي الكود بيستخدمه
function mem(init = {}) {
  const D = new Map(Object.entries(init));
  const put = (p, v, merge) => D.set(p, merge ? { ...(D.get(p) || {}), ...v } : v);
  const upd = (p, v) => { const cur = structuredClone(D.get(p)); for (const [k, x] of Object.entries(v)) { const ks = k.split('.'), last = ks.pop(); let o = cur; for (const s of ks) o = o[s] ||= {}; o[last] = x; } D.set(p, cur); };
  const snap = p => ({ id: p.split('/').pop(), exists: D.has(p), data: () => D.get(p), ref: doc(p) });
  const doc = p => ({ path: p, get: async () => snap(p), set: async (v, o) => put(p, v, o?.merge), update: async v => upd(p, v), delete: async () => D.delete(p), collection: c => col(p + '/' + c) });
  const col = (p, f = []) => ({ doc: id => doc(p + '/' + id), where: (k, op, v) => col(p, [...f, [k, op, v]]),
    get: async () => ({ docs: [...D.keys()].filter(k => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')).map(snap).filter(d => f.every(([k, op, v]) => op === 'in' ? v.includes(d.data()[k]) : d.data()[k] === v)) }) });
  return { D, doc, collection: col, batch: () => ({ set: (r, v, o) => put(r.path, v, o?.merge), commit: async () => {} }), runTransaction: fn => fn({ get: r => r.get(), update: (r, v) => upd(r.path, v) }) };
}

test('التنبيه: رقم الطلب من كل أشكال أحداث سلة، واللي مالوش طلب بيتساب', () => {
  assert.deepEqual(sallaEvent({ event: 'order.created', data: { id: 5 } }), { kind: 'order', orderId: '5' });
  assert.deepEqual(sallaEvent({ event: 'order.status.updated', data: { id: 99, order: { id: 5 } } }), { kind: 'order', orderId: '5' });
  assert.equal(sallaEvent({ event: 'order.status.updated', data: { id: 99 } }).kind, 'other'); // 99 رقم الحركة مش الطلب
  assert.equal(sallaEvent({ event: 'shipment.created', data: { id: 7, order_id: 5 } }).orderId, '5');
  assert.equal(sallaEvent({ event: 'app.store.authorize', data: {} }).kind, 'authorize');
  for (const event of ['product.updated', 'customer.created', 'app.updated', '']) assert.equal(sallaEvent({ event, data: { id: 5 } }).kind, 'other');
  assert.equal(sallaEvent({ event: 'order.created', data: { id: '5/../x' } }).kind, 'other');
});

const api = over => async url => { const u = url.split('/v2/')[1];
  if (u in over) { const v = over[u]; if (v instanceof Error) throw v; return v; }
  if (/shipments$/.test(u)) return { status: 200, body: { data: [{ type: 'shipment', courier_name: 'سحاب', tracking_number: 'T1', ship_to: { short_address: 'RRRD2929', country_code: 'SA' } }] } };
  if (/^orders\/items/.test(u)) return { status: 200, body: { data: [{ name: 'منتج', quantity: 2 }] } };
  return { status: 200, body: { data: { id: 5, reference_id: 77, status: { slug: 'in_progress' }, customer: { mobile_code: '+966', mobile: '500000000', first_name: 'س' }, amounts: { total: { amount: 50 } } } } }; };
test('الطلب بيتحفظ بشركة الشحن ورقم البوليصة، ومن غير رقم العميل', async () => {
  const db = mem(), batch = db.batch();
  await saveSallaOrder(db, 'w', 'b', {}, await fetchSallaOrder(api({}), 5), batch);
  const o = db.D.get('w/brands/b/orders/salla_5');
  assert.deepEqual([o.number, o.shipping.provider, o.shipping.tracking, o.items[0].qty, o.checks.addressIncomplete], ['77', 'سحاب', 'T1', 2, false]);
  assert.doesNotMatch(JSON.stringify(o), /500000000/);
});
test('سلة ماردّتش بالشحنة أو المنتجات: المتخزن مابيتمسحش، والطلب الممسوح بيرجع null', async () => {
  const db = mem({ 'w/brands/b/orders/salla_5': { items: [{ name: 'قديم' }] } });
  await saveSallaOrder(db, 'w', 'b', {}, await fetchSallaOrder(api({ 'orders/5/shipments': new Error('x'), 'orders/items?order_id=5': new Error('x') }), 5), db.batch());
  const o = db.D.get('w/brands/b/orders/salla_5');
  assert.equal(o.items[0].name, 'قديم'); assert.equal(o.checks.courier, undefined); assert.equal(o.checks.addressIncomplete, undefined);
  assert.equal(await fetchSallaOrder(api({ 'orders/5': { status: 404 } }), 5), null);
  await assert.rejects(fetchSallaOrder(api({ 'orders/5': { status: 500 } }), 5));
});
test('نسخة التنبيه: سكريبت جوجل بس، وفشلها مابيرميش ولا بيكشف الرابط', async t => {
  assert.ok(FORWARD_URL.test('https://script.google.com/macros/s/AB_c-1/exec?wh=zzz')); assert.ok(!FORWARD_URL.test('https://evil.com/exec')); assert.ok(!FORWARD_URL.test('https://script.google.com.evil.com/macros/s/a/exec'));
  assert.equal(await forwardHook('', 'x'), null);
  let sent; t.mock.method(globalThis, 'fetch', async (u, i) => { sent = i.body; return { ok: true }; });
  assert.deepEqual(await forwardHook('https://script.google.com/x', '{"a":1}'), { ok: true }); assert.equal(sent, '{"a":1}');
  t.mock.method(globalThis, 'fetch', async u => { throw new Error('failed ' + u); });
  assert.doesNotMatch(JSON.stringify(await forwardHook('https://script.google.com/x?wh=SECRET', '{}')), /SECRET/);
});
test('صحة الوصلة: كتابة كل 10 دقايق بس، والوقفة بعد نص ساعة', () => {
  const ok = healthPatch({}, { ok: true }, NOW);
  assert.equal(healthPatch(ok, { ok: true }, NOW + 2 * 60e3), null); assert.ok(healthPatch(ok, { ok: true }, NOW + 11 * 60e3));
  const bad = { ...ok, ...healthPatch(ok, { ok: false, error: 'HTTP 401' }, NOW) };
  assert.equal(healthPatch(bad, { ok: false, error: 'HTTP 401' }, NOW + 60e3), null);
  assert.equal(stalled(bad, NOW + 29 * 60e3), false); assert.equal(stalled(bad, NOW + 31 * 60e3), true);
  assert.equal(healthPatch(bad, { ok: true }, NOW + 60e3).failSince, null);
});

const own = x => ({ accessToken: 'A', refreshToken: 'R', expires: (NOW + 2 * DAY) / 1000, ...x }), app = { clientId: 'c', clientSecret: 's' };
test('المفتاح المشترك مابيتجدّدش من المنصة أبدًا، بس بينبّه', async () => {
  const shared = mem({ 'secrets/salla': { json: JSON.stringify({ access_token: 'A', refresh_token: 'R', expires: (NOW + 3 * DAY) / 1000 }) } });
  const s = await tokenState({ sharedDoc: 'secrets/salla' }, app, shared);
  assert.equal(s.owner, 'shared'); assert.equal(tokenAction(s, NOW), 'warn'); assert.equal(tokenAction(s, NOW - 5 * DAY), 'none');
  assert.equal(tokenAction(await tokenState(own(), app), NOW), 'renew'); assert.equal(tokenAction(await tokenState(own(), null), NOW), 'warn');
  assert.equal(tokenAction(await tokenState(own({ refreshFailed: 'x' }), app), NOW), 'warn'); assert.equal(expMs('2027-01-02T00:00:00Z'), Date.parse('2027-01-02')); assert.equal(expMs(null), null);
});
test('التجديد مرة واحدة بس حتى لو اتنين اشتغلوا، والنسخة المشتركة من غير مفتاح التجديد', async t => {
  let calls = 0; t.mock.method(globalThis, 'fetch', async () => { calls++; return { ok: true, status: 200, json: async () => ({ access_token: 'A2', refresh_token: 'R2', expires_in: 1209600 }) }; });
  const db = mem({ 's/x': own({ mirrorDoc: 'secrets/salla' }) }), sharedDb = mem();
  const r = await Promise.all([renewToken(db, db.doc('s/x'), app, { sharedDb, now: NOW }), renewToken(db, db.doc('s/x'), app, { sharedDb, now: NOW })]);
  assert.equal(calls, 1); assert.equal(r.filter(x => x.ok).length, 1);
  const s = db.D.get('s/x'); assert.deepEqual([s.accessToken, s.refreshToken, s.refreshFailed], ['A2', 'R2', null]); assert.equal(expMs(s.expires), NOW + 14 * DAY);
  const m = JSON.parse(sharedDb.D.get('secrets/salla').json); assert.equal(m.access_token, 'A2'); assert.equal('refresh_token' in m, false);
  assert.doesNotMatch(mirrorJson(own(), ''), /"R"/);
});
test('سلة ماردّتش على التجديد: مانعيدش بنفس المفتاح', async t => {
  let calls = 0; t.mock.method(globalThis, 'fetch', async () => { calls++; throw new Error('x'); });
  const db = mem({ 's/x': own() });
  assert.equal((await renewToken(db, db.doc('s/x'), app, { now: NOW })).ok, false); assert.equal((await renewToken(db, db.doc('s/x'), app, { now: NOW })).skipped, true); assert.equal(calls, 1);
});

const brand = x => ({ name: 'براند', channels: [{ type: 'salla', status: 'live', secretKey: 'b_salla' }], modules: { fulfillment: { enabled: true } }, ...x });
test('الحارس: تنبيه المفتاح مرة في اليوم ووقفة السحب مرة، وبيتشالوا لما تتحل', async () => {
  const H = 'w/brands/b/m/fulfillment/status/salla';
  const db = mem({ 'w/brands/b': brand(), 'w/secrets/b_salla': own(), 'w/members/a@x': { isAdmin: true }, 'w/members/z@x': {}, [H]: { failSince: new Date(NOW - 40 * 60e3).toISOString(), error: 'HTTP 401' } });
  const sent = [], cleared = [], o = { notify: async (to, p) => sent.push([to, p.key]), clear: async k => cleared.push(k), now: NOW };
  await sallaGuard(db, 'w', o); await sallaGuard(db, 'w', { ...o, now: NOW + 15 * 60e3 });
  assert.deepEqual(sent, [[['a@x'], 'salla-token:b'], [['a@x'], 'salla-stall:b']]);
  await sallaGuard(db, 'w', { ...o, now: NOW + DAY }); assert.equal(sent.length, 3);
  db.D.set('w/secrets/b_salla', own({ expires: (NOW + 14 * DAY) / 1000 })); db.D.set(H, { ...db.D.get(H), failSince: null });
  await sallaGuard(db, 'w', o); assert.deepEqual(cleared.sort(), ['salla-stall:b', 'salla-token:b']); assert.equal(sent.length, 3);
});
test('الإعدادات: الأسرار بتتسجّل ومابترجعش', async () => {
  const db = mem({ 'w/brands/b': brand(), 'w/secrets/b_salla': own() });
  await saveLink(db, 'w', 'b', { webhookSecret: 'WHS' }, 'a'); await saveLink(db, 'w', 'b', { clientId: 'CID', clientSecret: 'CSS' }, 'a');
  await saveLink(db, 'w', 'b', { forwardUrl: 'https://script.google.com/macros/s/x/exec?wh=FWD' }, 'a');
  assert.equal(db.D.get('w/secrets/b_salla').refreshToken, 'R');
  const s = await linkStatus(db, 'w', 'b', 'https://h/hooks');
  assert.deepEqual([s.webhookSecret, s.app, s.forward, s.token.owner, s.token.auto, s.hookUrl], [true, true, true, 'mahal', true, 'https://h/hooks/salla/b']);
  assert.doesNotMatch(JSON.stringify(s), /WHS|CID|CSS|FWD|"A"|"R"/);
  await assert.rejects(saveLink(db, 'w', 'b', { forwardUrl: 'https://evil.com/exec' }, 'a')); await assert.rejects(saveLink(db, 'w', 'b', { clientId: 'x' }, 'a'));
});
test('قفل اللوحة القديمة: ملاحظات المستني بتتنقل موقوفة، والرجوع بيشتغل', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('اللوحة واقفة'); });
  const N = 'w/brands/b/m/fulfillment/';
  const db = mem({ 'w/brands/b': brand(), 'w/secrets/_fulfillment_b': { url: 'https://script.google.com/x', key: 'k' }, 'w/brands/b/orders/salla_1': { channel: 'salla', rawStatus: 'under_review', number: '1' },
    'w/brands/b/orders/salla_2': { channel: 'salla', rawStatus: 'in_progress', number: '2' }, 'w/brands/b/orders/salla_3': { channel: 'salla', rawStatus: 'completed', number: '3' },
    [N + 'orders/1']: { 'ملاحظات': 'مستني قرار' }, [N + 'orders/3']: { 'ملاحظات': 'قديم' } });
  assert.deepEqual(await setLegacy(db, 'w', 'b', false, 'a'), { moved: 1 });
  assert.equal(legacyOn(db.D.get('w/brands/b')), false); assert.equal(db.D.get('w/brands/b').modules.fulfillment.enabled, true);
  assert.deepEqual([db.D.get(N + 'notes/1').hold, db.D.has(N + 'notes/2'), db.D.has(N + 'notes/3')], [true, false, false]);
  await setLegacy(db, 'w', 'b', true, 'a'); assert.equal(legacyOn(db.D.get('w/brands/b')), true); assert.equal(legacyOn({}), true);
});

// الإصدار من غير أي بيانات من اللوحة القديمة
async function plan(t, { ships, order = {}, o = {}, notes, saved, rules = RULE_DEFAULTS, fraudOk }) {
  const urls = []; const doc = p => ({ get: async () => ({ data: () => (/_salla$/.test(p) ? { accessToken: 't' } : /_salla_ship_/.test(p) ? saved : undefined) }) });
  t.mock.method(globalThis, 'fetch', async (_, i) => { const u = JSON.parse(i.body).url; urls.push(u);
    const data = /shipments/.test(u) ? ships : /histories/.test(u) ? [] : /orders\/9$/.test(u) ? { id: 9 } : [{ id: 9, reference_id: 1, status: { slug: 'under_review' }, payment_method: 'mada', total: { amount: 50 }, ...order }];
    return { status: 200, json: async () => ({ status: 200, body: { data } }) }; });
  const p = (await issueOnSalla({ doc }, 'w', 'b', [{ ref: '1', courier: '', flags: '', ...o }], { rules, relayInfo: { url: 'http://x', key: 'k' }, notes, fraudOk })).plan[0];
  return { p, urls };
}
const S = x => [{ type: 'shipment', courier_name: 'سحاب', ship_to: { short_address: 'RRRD2929', country_code: 'SA' }, ...x }];
test('الشركة من شحنة سلة: جاهز من غير اللوحة، وبتغلب المتخزن القديم، وبسؤال واحد', async t => {
  const a = await plan(t, { ships: S() }); assert.notEqual(a.p.ok, false); assert.equal(a.p.courier, 'سحاب'); assert.equal(a.urls.filter(u => /shipments/.test(u)).length, 1);
  assert.equal((await plan(t, { ships: S(), o: { courier: 'شركة قديمة' } })).p.courier, 'سحاب');
  assert.match((await plan(t, { ships: [] })).p.msg, /شركة الشحن مش ظاهرة/);
});
test('ملاحظة «وقّف» بتمنع الإصدار، والملاحظة العادية لأ', async t => {
  const h = await plan(t, { ships: S(), notes: new Map([['1', { text: 'مستني العميل', hold: true, byName: 'سارة' }]]) }); assert.equal(h.p.skip, true); assert.match(h.p.msg, /موقوف من المنصة: مستني العميل — سارة/);
  const n = await plan(t, { ships: S(), notes: new Map([['1', { text: 'غلّفه كويس', hold: false }]]) }); assert.notEqual(n.p.ok, false); assert.equal(n.p.note.text, 'غلّفه كويس');
});
test('طلب اتمسح من سلة بيخرج من القايمة، والعطل المؤقت مابيخرجوش', async t => {
  const run = async (status, id = '9') => {
    t.mock.method(globalThis, 'fetch', async (_, i) => ({ status: 200, json: async () => /orders\/9$/.test(JSON.parse(i.body).url) ? { status, body: { data: null } } : { status: 200, body: { data: [] } } }));
    const doc = p => ({ get: async () => ({ data: () => (/_salla$/.test(p) ? { accessToken: 't' } : undefined) }) });
    return (await issueOnSalla({ doc }, 'w', 'b', [{ ref: '1', id, courier: '', flags: '' }], { rules: RULE_DEFAULTS, relayInfo: { url: 'http://x', key: 'k' } })).plan[0];
  };
  const gone = await run(404); assert.deepEqual([gone.id, gone.status, gone.skip], ['9', 'deleted', true]); assert.match(gone.msg, /حالته في سلة/);
  for (const p of [await run(500), await run(401), await run(200), await run(404, null)]) { assert.equal(p.status, undefined); assert.match(p.msg, /مش لاقيه/); }
});
test('مدير النظام قبل تنبيه الاحتيال: الطلب ده بس بيبقى جاهز، وباقي القواعد زي ما هي', async t => {
  const order = { features: { has_suspicious_alert: true } };
  assert.notEqual((await plan(t, { ships: S(), order, fraudOk: ['1'] })).p.ok, false);
  assert.match((await plan(t, { ships: S(), order, fraudOk: ['2'] })).p.msg, /احتيال/);
  assert.match((await plan(t, { ships: S(), order: { ...order, payment_method: 'bank' }, fraudOk: ['1'] })).p.msg, /تحويل بنكي/);
});
test('الاحتيال والدولي والبوليصة الموجودة من سلة نفسها', async t => {
  assert.match((await plan(t, { ships: S(), order: { features: { has_suspicious_alert: true } } })).p.msg, /احتيال/);
  assert.match((await plan(t, { ships: S({ ship_to: { short_address: 'x', country_code: 'AE' } }) })).p.msg, /دولي/);
  assert.match((await plan(t, { ships: S({ tracking_number: 'T9' }) })).p.msg, /ليه بوليصة/);
  assert.equal(liveTracking(S({ tracking_number: 'T9', status: 'cancelled' })), ''); assert.equal(liveTracking(S({ tracking_number: '0' })), ''); assert.equal(liveTracking(null), '');
  assert.deepEqual(liveFlags({}, S()), []);
});
test('التأكد من سلة: التوقيع أو السر نفسه، ومن غير سر متسجل كله مرفوض', () => {
  const g = o => k => o[k], sig = v => v === 'good', s = { webhookSecret: 'abc' };
  assert.equal(sallaVerified(g({ 'x-salla-signature': 'good' }), s, sig), true); assert.equal(sallaVerified(g({ 'x-salla-signature': 'good' }), {}, sig), false);
  assert.equal(sallaVerified(g({ 'x-salla-security-strategy': 'Token', authorization: 'Bearer abc' }), s, sig), true);
  assert.equal(sallaVerified(g({ 'x-salla-security-strategy': 'Token', authorization: 'abd' }), s, sig), false);
  assert.equal(sallaVerified(g({ authorization: 'abc' }), s, sig), false); assert.equal(sallaVerified(g({}), s, sig), false);
});

test('رفض نقطة الخريطة: الطلب بيستنى لحد ما النقطة تتحدد في سلة، وبعدها بيرجع جاهز لوحده', async t => {
  const rules = { ...RULE_DEFAULTS, convertMatch: 'شركة أ', convertToId: '7', convertToName: 'سحاب' }, saved = { addressFail: true, noPoint: true };
  const at = p => [{ type: 'shipment', courier_name: 'شركة أ', ship_to: { country_id: 1, city_id: 2, short_address: 'ABCD1234', country_code: 'SA', ...p } }];
  const a = (await plan(t, { ships: at({ latitude: 0, longitude: 0 }), saved, rules })).p;
  assert.equal(a.skip, true); assert.match(a.msg, /نقطة على الخريطة.*ABCD1234/);
  const b = (await plan(t, { ships: at({ latitude: 29.9, longitude: 40.2 }), saved, rules })).p;
  assert.notEqual(b.ok, false); assert.equal(b.addressIssue, undefined);
  const c = (await plan(t, { ships: at({ latitude: 0, longitude: 0 }), rules })).p; assert.notEqual(c.ok, false); // أول محاولة: مابنمنعهاش
});

test('الإصدار الفعلي: نقطة العنوان بتتجاب من العنوان الوطني وبتتبعت مع التحويل، ولو ماتجابتش بيقف بالسبب', async t => {
  const rules = { ...RULE_DEFAULTS, convertMatch: 'شركة أ', convertToId: '7', convertToName: 'سحاب' };
  const run = async post => {
    const db = mem({ 'w/secrets/b_salla': { accessToken: 't' }, 'w/secrets/b_nat': { apiKey: 'KEY' }, 'w/brands/b': { channels: [{ type: 'national_address', status: 'live', secretKey: 'b_nat' }] } });
    let put = null; const acts = [];
    t.mock.method(globalThis, 'fetch', async (u, i) => {
      if (/address\.gov\.sa/.test(u)) return { ok: true, status: 200, json: async () => ({ success: true, Addresses: [{ PostCode: post, Latitude: '29.9', Longitude: '40.2' }] }) };
      const { url, method, payload } = JSON.parse(i.body); const R = (data, status = 200) => ({ status: 200, json: async () => ({ status, body: status < 300 ? { data } : data }) });
      if (method === 'put') { put = payload; return payload.ship_to.geo_coordinates ? R({ amounts: { total: { amount: 50 } } }) : R({ error: { message: 'alert.invalid_fields', fields: { 'ship_to.geo_coordinates': ['مطلوب'] } } }, 422); }
      if (/orders\/actions/.test(url)) { acts.push(payload); return R([{ status: 'ok' }]); }
      if (/shipments$/.test(url)) return R([{ type: 'shipment', courier_id: put?.ship_to.geo_coordinates ? 7 : 1, courier_name: put?.ship_to.geo_coordinates ? 'سحاب' : 'شركة أ', ship_to: { country_id: 1, city_id: 2, country_code: 'SA', short_address: 'ABCD1234', postal_code: '11111', latitude: 0, longitude: 0 } }]);
      if (/histories/.test(url)) return R([]);
      const o = { id: 9, reference_id: 1, status: { slug: 'under_review' }, payment_method: 'mada', total: { amount: 50 }, amounts: { shipping_cost: { amount: 24 } } };
      return R(/orders\/9$/.test(url) ? o : [o]);
    });
    const go = dryRun => issueOnSalla(db, 'w', 'b', [{ ref: '1', courier: '', flags: '' }], { dryRun, rules, relayInfo: { url: 'http://x', key: 'k' } });
    return { p: (await go(false)).plan[0], put, acts, go, db };
  };
  const a = await run('11111');
  assert.equal(a.p.ok, true, a.p.msg); assert.deepEqual(a.put.ship_to.geo_coordinates, { lat: 29.9, lng: 40.2 }); assert.equal(a.put.shipping_cost, 24); assert.equal(a.acts.length, 1);
  const b = await run('99999');
  assert.equal(b.p.ok, false); assert.match(b.p.msg, /مش مطابق.*نقطة على الخريطة/); assert.equal(b.acts.length, 0);
  assert.match((await b.go(true)).plan[0].msg, /مش مطابق/); assert.equal((await b.go(true)).plan[0].skip, true);
});
