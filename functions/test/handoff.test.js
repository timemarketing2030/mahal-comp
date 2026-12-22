import test from 'node:test';
import assert from 'node:assert/strict';
import { handoffMap, handoffView, addressProblem, addressRejected, dropAddressFlags, handoffPeople, kindOf } from '../src/handoff.js';

const T = (order, what, x = {}) => ({ id: order + what, ref: { kind: 'handoff', order, what }, assigneeName: 'سارة', done: false, at: '2026-12-22T05:00:00Z', ...x });
test('المفتوحة بتغلب اللي خلصت، والملغية مابتتحسبش «تم»', () => {
  const m = handoffMap([T('1', 'address', { done: true, doneAt: '2026-12-22T06:00:00Z', note: 'اتعدل' }), T('1', 'gift'), T('2', 'address', { done: true, cancelled: true }), { id: 'x', ref: { id: 'p' } }]);
  assert.equal(handoffView(m.get('1')).status, 'open'); assert.equal(m.get('1').done.address.note, 'اتعدل');
  assert.equal(handoffView(m.get('2')), null); assert.equal(m.size, 2);
  assert.equal(handoffView(undefined), null); assert.equal(kindOf('constructor'), 'support');
});
test('«تم» على العنوان بيتأكد من سلة: ناقص أو استلام من الفرع بيترفض', () => {
  assert.match(addressProblem({}, []), /ناقص/);
  assert.match(addressProblem({}, [{ type: 'shipment', ship_to: { city: 'الرياض' } }]), /ناقص/);
  assert.match(addressProblem({ features: { pickable: true } }, []), /استلام من الفرع/);
  assert.match(addressProblem({}, [{ type: 'pickup' }]), /استلام من الفرع/);
  assert.equal(addressProblem({}, [{ type: 'return', ship_to: {} }, { type: 'shipment', ship_to: { short_address: 'RRRD2929' } }]), null);
});
test('علامات العنوان بس اللي بتتشال', () => assert.equal(dropAddressFlags('تنبيه احتيال عنوان ناقص استلام من الفرع إهداء'), 'تنبيه احتيال إهداء'));

// الإصدار نفسه بوسيط وهمي: الطلب بيقف وهو عند خدمة العملاء، وبيرجع جاهز لما العنوان يتعدل في سلة
import { issueOnSalla } from '../src/salla-issue.js';
import { RULE_DEFAULTS } from '../src/rules.js';
async function run(t, { order = {}, ships, tasks, hist = [], flags = '', opt = {} }) {
  const doc = path => ({ get: async () => ({ data: () => (/_salla$/.test(path) ? { accessToken: 't' } : undefined) }) });
  t.mock.method(globalThis, 'fetch', async (_, i) => { const u = JSON.parse(i.body).url;
    const data = /shipments/.test(u) ? ships : /histories/.test(u) ? hist : [{ id: 9, reference_id: 1, status: { slug: 'under_review' }, payment_method: 'mada', total: { amount: 50 }, urls: { admin: 'https://s.salla.sa/orders/9' }, ...order }];
    return { status: 200, json: async () => ({ status: 200, body: { data } }) }; });
  return (await issueOnSalla({ doc }, 'w', 'b', [{ ref: '1', courier: 'سحاب', flags }], { rules: RULE_DEFAULTS, handoffs: handoffMap(tasks), relayInfo: { url: 'http://x', key: 'k' }, ...opt })).plan[0];
}
const good = [{ type: 'shipment', courier_name: 'سحاب', ship_to: { short_address: 'RRRD2929' } }];
test('مفتوح = مايتصدرش حتى لو جاهز', async t => { const p = await run(t, { ships: good, tasks: [T('1', 'address')] }); assert.equal(p.skip, true); assert.match(p.msg, /عند خدمة العملاء \(سارة\)/); });
test('خلص والعنوان سليم في سلة = جاهز رغم العلامة القديمة', async t => { const p = await run(t, { flags: 'عنوان ناقص', ships: good, tasks: [T('1', 'address', { done: true })] }); assert.notEqual(p.ok, false); assert.equal(p.flags, ''); });
test('خلص والعنوان لسه ناقص = يفضل واقف', async t => { const p = await run(t, { flags: 'عنوان ناقص', ships: [], tasks: [T('1', 'address', { done: true })] }); assert.match(p.msg, /عنوان ناقص/); });
test('التحويل البنكي بعد «تم» لسه مستني المالك، وتأكيد المالك بيعدّي', async t => {
  const o = { ships: good, order: { payment_method: 'bank' } };
  assert.match((await run(t, { ...o, tasks: [T('1', 'transfer', { done: true })] })).msg, /مستني تأكيد المالك/);
  assert.notEqual((await run(t, { ...o, tasks: [T('1', 'transfer')], opt: { bankOk: ['1'] } })).ok, false);
});
test('طلب سليم جاهز من غير أي علامة عنوان', async t => { const p = await run(t, { ships: good, tasks: [] }); assert.notEqual(p.ok, false); assert.equal(p.addressIssue, undefined); });
test('المنصة بتكتشف العنوان الناقص من شحنة سلة حتى من غير علامة متخزنة', async t => {
  const p = await run(t, { ships: [{ type: 'shipment', courier_name: 'سحاب', ship_to: { city: 'الرياض' } }], tasks: [] }); assert.equal(p.skip, true); assert.match(p.msg, /عنوان ناقص/); });
test('رفض سلة للعنوان بيتعلّم، ولو خدمة العملاء خلصت بعده بيتشال', async t => {
  const hist = [{ note: 'حقل الكود الجغرافي للشحن مطلوب', created_at: { date: '2026-12-22 08:00:00.000000' } }];
  assert.match((await run(t, { ships: good, tasks: [], hist })).addressIssue, /رفضت/);
  assert.equal((await run(t, { ships: good, hist, tasks: [T('1', 'address', { done: true, doneAt: '2026-12-22T06:00:00Z' })] })).addressIssue, undefined);
  assert.equal(addressRejected(hist, '2026-12-22T04:00:00Z'), true);
  assert.equal(addressRejected([{ note: 'تم تعديل العنوان الوطني' }]), false);
});
test('المستلم والمتابع من قواعد البراند، والاسم الغلط بيرجع للاختيار بالدور', () => {
  const M = [{ email: 'a@x.com' }, { email: 'B@x.com' }], F = [{ email: 'f@x.com' }];
  assert.deepEqual(handoffPeople(M, { handoffTo: 'b@x.com', handoffWatch: 'a@x.com، z@x.com' }, F), { agents: [M[1]], watchers: ['a@x.com'] });
  assert.deepEqual(handoffPeople(M, { handoffTo: 'z@x.com' }, F), { agents: F, watchers: [] });
});
