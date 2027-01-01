// قراية قايمة سلة: كذا طلب مع بعض بنفس الترتيب، «براحة» بتتعاد، وآخر قايمة بتفضل في الذاكرة للعرض. بيانات وهمية.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inBatches, issueOnSalla, salla } from '../src/salla-issue.js';
import { lastPlan, readPlan } from '../../src/core/salla-plan.js';
import { RULE_DEFAULTS } from '../src/rules.js';

const wait = ms => new Promise(r => setTimeout(r, ms));
test('inBatches: نفس الترتيب ومفيش أكتر من n مع بعض', async () => {
  let on = 0, top = 0;
  const out = await inBatches([5, 1, 4, 1, 3, 1], 3, async x => { top = Math.max(top, ++on); await wait(x); on--; return x * 2; });
  assert.deepEqual(out, [10, 2, 8, 2, 6, 2]); assert.equal(top, 3);
  assert.deepEqual(await inBatches([], 4, async x => x), []);
});

const reply = (status, body) => ({ status: 200, json: async () => ({ status, body }) });
test('المعاينة: الطلبات بتتفحص مع بعض، والقايمة بنفس ترتيبها، و429 مابيخلّيش الطلب «مش لاقيه»', async t => {
  const real = globalThis.fetch, w = salla.wait; salla.wait = 1;
  t.after(() => { globalThis.fetch = real; salla.wait = w; });
  let on = 0, top = 0, busy = 2;
  globalThis.fetch = async (_, o) => {
    const p = JSON.parse(o.body), u = p.url.split('/v2/')[1]; assert.equal(p.method, 'get');
    top = Math.max(top, ++on); await wait(3); on--;
    if (u.includes('keyword=103') && busy-- > 0) return reply(429, {});
    const ref = /keyword=(\d+)/.exec(u)?.[1];
    if (ref) return reply(200, { data: [{ id: 'i' + ref, reference_id: ref, status: { slug: 'in_progress' }, total: { amount: 5 }, payment_method: 'mada' }] });
    if (/shipments$/.test(u)) return reply(200, { data: [{ type: 'shipment', courier_name: 'سحاب', ship_to: { short_address: 'RRRD2929', country_code: 'SA' } }] });
    return reply(200, { data: [] });
  };
  const doc = p => ({ get: async () => ({ exists: false, data: () => (/_salla$/.test(p) ? { accessToken: 't' } : undefined) }) });
  const refs = ['101', '102', '103', '104', '105', '106'];
  const r = await issueOnSalla({ doc }, 'w', 'b', refs.map(ref => ({ ref, flags: '' })), { rules: { ...RULE_DEFAULTS, convertMatch: '' }, relayInfo: { url: 'x', key: 'k' } });
  assert.deepEqual(r.plan.map(p => p.ref), refs);
  assert.ok(r.plan.every(p => p.id === 'i' + p.ref));
  assert.ok(top > 1 && top <= 8, 'top ' + top);
});

test('الكتابة على سلة مابتتعادش لوحدها حتى مع 429', async t => {
  const real = globalThis.fetch, w = salla.wait; let n = 0; salla.wait = 1;
  t.after(() => { globalThis.fetch = real; salla.wait = w; });
  globalThis.fetch = async () => (n++, reply(429, {}));
  assert.equal((await salla({ url: 'x' }, 't', 'post', 'orders/actions', {})).status, 429); assert.equal(n, 1);
});

test('آخر قايمة: مشاركة الرد اللي في الطريق، ولكل شخص وبراند لوحده، وبتخلص بعد نص ساعة', async () => {
  let n = 0; const store = { call: async (_, d) => { const k = ++n; await wait(k === 1 ? 10 : 1); return { plan: [k], b: d.brandId }; } };
  const a = readPlan(store, 'A@x', 'b1'), same = readPlan(store, 'a@x', 'b1', { join: true });
  assert.equal(a, same); assert.equal(n, 1);
  const newer = readPlan(store, 'a@x', 'b1'); // بعد إصدار: قراية جديدة، والقديمة لو وصلت بعدها ماتكتبش فوقها
  await Promise.all([a, newer]);
  assert.deepEqual(lastPlan('a@x', 'b1').value.plan, [2]);
  assert.equal(lastPlan('b@x', 'b1'), null); assert.equal(lastPlan('a@x', 'b2'), null);
  assert.equal(lastPlan('a@x', 'b1', Date.now() + 31 * 60e3), null);
  await assert.rejects(readPlan({ call: async () => { throw new Error('x'); } }, 'a@x', 'b1')); // الفشل مابيمسحش المعروض
  assert.ok(lastPlan('a@x', 'b1'));
});

test('المعاينة بتستخدم الطلب من القايمة المقروءة، والإصدار الفعلي بيسأل سلة عنه من جديد', async t => {
  const real = globalThis.fetch; t.after(() => { globalThis.fetch = real; });
  const seen = [];
  globalThis.fetch = async (_, o) => { const u = JSON.parse(o.body).url.split('/v2/')[1]; seen.push(u);
    if (/keyword/.test(u)) return reply(200, { data: [{ id: 'i1', reference_id: '201', status: { slug: 'canceled', name: 'ملغي' } }] });
    return reply(200, { data: /shipments$/.test(u) ? [{ type: 'shipment', courier_name: 'سحاب', ship_to: { short_address: 'RRRD2929', country_code: 'SA' } }] : [] }); };
  const doc = p => ({ get: async () => ({ exists: false, data: () => (/_salla$/.test(p) ? { accessToken: 't' } : undefined) }) });
  const known = new Map([['201', { id: 'i1', reference_id: '201', status: { slug: 'in_progress' }, total: { amount: 5 }, payment_method: 'mada' }]]);
  const go = dryRun => issueOnSalla({ doc }, 'w', 'b', [{ ref: '201', flags: '' }], { dryRun, known, rules: { ...RULE_DEFAULTS, convertMatch: '' }, relayInfo: { url: 'x', key: 'k' } });
  assert.equal((await go(true)).plan[0].status, 'in_progress'); assert.ok(!seen.some(u => /keyword/.test(u)));
  const r = await go(false); assert.ok(seen.some(u => /keyword/.test(u))); assert.equal(r.plan[0].skip, true); assert.equal(r.issued, 0); // اتلغى بعد القايمة = مايتصدرش
});
