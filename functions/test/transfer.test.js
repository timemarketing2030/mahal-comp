// رسالة تأكيد التحويل للمالك، وإيصال التحويل من طلب سلة
import test from 'node:test';
import assert from 'node:assert/strict';
import { orderReceipt } from '../src/bundles.js';
import { issueOnSalla } from '../src/salla-issue.js';
import { RULE_DEFAULTS } from '../src/rules.js';

const ctx = { r: { url: 'https://relay', key: 'k' }, token: 't' };
async function run(receipt_image, file = {}) {
  const real = globalThis.fetch, got = [];
  globalThis.fetch = async u => { got.push(String(u)); if (u === ctx.r.url) return { status: 200, json: async () => ({ status: 200, body: { data: { receipt_image } } }) };
    return { ok: true, url: u, headers: new Headers({ 'content-type': 'image/webp' }), arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer, ...file }; };
  try { return { got, r: await orderReceipt(null, 'w', 'b', '1', { ctx }) }; } finally { globalThis.fetch = real; }
}
test('الإيصال بيرجع من ملفات سلة، ومن غيره null', async () => {
  assert.deepEqual((await run('https://cdn.files.salla.network/a.webp')).r, { data: 'AQID', type: 'image/webp' });
  assert.deepEqual((await run(null)).r, { data: null });
});
test('رابط من برّه سلة أو ملف مش صورة بيترفض', async () => {
  for (const u of ['https://evil.com/a.png', 'https://salla.sa.evil.com/a', 'http://cdn.salla.sa/a', 'https://evilsalla.sa/a']) await assert.rejects(run(u), /مش من سلة/);
  await assert.rejects(run('https://cdn.salla.sa/a', { url: 'https://evil.com/x' }), /مافتحش/);
  await assert.rejects(run('https://cdn.salla.sa/a', { headers: new Headers({ 'content-type': 'text/html' }) }), /مش صورة/);
});

test('طلب عمله الفريق: تأكيده منهم، و«تم» بتخليه جاهز. وطلب العميل لسه محتاج المالك', async () => {
  const real = globalThis.fetch; let source = 'merchant-dashboard';
  globalThis.fetch = async (_u, o) => { const p = JSON.parse(o.body).url.replace('https://api.salla.dev/admin/v2/', '');
    const data = p.startsWith('orders?') ? [{ id: 9, reference_id: 5, source, status: { slug: 'under_review' }, total: { amount: 100 }, payment_method: 'bank', features: {} }]
      : p.endsWith('/shipments') ? [{ type: 'shipment', courier_name: 'سحاب', ship_to: { city: 'الرياض', short_address: 'AAAA1111', district: 'حي', address_line: 'شارع' } }]
      : p.endsWith('/histories') ? [{ created_by: { name: 'غيره' } }, { created_by: { name: 'رحاب ' } }] : [];
    return { status: 200, json: async () => ({ status: 200, body: { data } }) }; };
  const db = { doc: p => ({ get: async () => ({ data: () => (p.endsWith('/b_salla') ? { accessToken: 't' } : undefined) }) }) };
  const run = async (done, rules = {}, decision) => (await issueOnSalla(db, 'w', 'b', [{ ref: '5', courier: '', flags: '' }], { rules: { ...RULE_DEFAULTS, ...rules }, relayInfo: ctx.r, handoffs: new Map(done ? [['5', { open: null, done: { [done]: { kind: done, doneAt: 'x', assigneeName: 'رحاب', decision } } }]] : []) })).plan[0];
  try {
    const a = await run(); assert.match(a.msg, /مستني تأكيدهم/); assert.deepEqual([a.teamMade, a.teamBy], [true, 'رحاب']);
    assert.notEqual((await run('teamTransfer')).skip, true);
    assert.match((await run('transfer')).msg, /مستني تأكيدهم/); // «الإيصال وصل» مش تأكيد
    assert.match((await run('teamTransfer', { bankTeam: 'owner' })).msg, /المالك/);
    // اختيار الفريق: «متأكد» جاهز، و«محتاج المالك» يرجع لتأكيد المالك ومايتصدرش
    assert.notEqual((await run('teamTransfer', {}, 'sure')).skip, true);
    const o = await run('teamTransfer', {}, 'owner'); assert.match(o.msg, /تأكيد المالك/); assert.deepEqual([o.skip, o.askedBy, o.teamMade], [true, 'رحاب', undefined]);
    source = 'store'; const c = await run('teamTransfer'); assert.match(c.msg, /المالك/); assert.equal(c.teamMade, undefined);
  } finally { globalThis.fetch = real; }
});
