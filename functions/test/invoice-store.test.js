import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { cleanInvoice, invoiceErrors, taxReady, splitTax, zatcaTlv } from '../src/invoice-model.js';
import { issueInvoice, composeInvoice, invoiceSetup } from '../src/invoice-store.js';

// قاعدة وهمية: مسار ← بيانات
function fake(init = {}) {
  const S = new Map(Object.entries(init));
  const doc = p => ({ path: p, get: async () => ({ exists: S.has(p), data: () => S.get(p) }), set: async d => { S.set(p, d); }, collection: c => ({ doc: id => doc(`${p}/${c}/${id}`) }),
    update: async d => { const x = structuredClone(S.get(p) || {}); for (const [k, v] of Object.entries(d)) { const ks = k.split('.'), l = ks.pop(); ks.reduce((o, i) => (o[i] ||= {}), x)[l] = v; } S.set(p, x); } });
  return { S, doc, runTransaction: async f => f({ get: r => r.get(), set: (r, d) => { S.set(r.path, d); } }) };
}
const VAT = '300000000000003', inv = cleanInvoice({ name: 'متجر تجريبي', vat: VAT });
const order = ref => ({ ref, number: ref, currency: 'SAR', total: 115, tax: 15, taxPct: 15, shipping: 0, fees: 0, discount: 0, subTotal: 100, ship: { tracking: '1' }, items: [{ name: 'أ', qty: 1, price: 100, total: 100, img: 'data:x' }] });
const PX = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

test('الرقم الضريبي: 15 رقم بيبدأ وينتهي بـ 3، والأرقام العربي بتتحوّل', () => {
  assert.equal(cleanInvoice({ vat: '٣٠٠٠٠٠٠٠٠٠٠٠٠٠٣' }).vat, VAT);
  assert.equal(invoiceErrors(cleanInvoice({ name: 'س', vat: '123' })).length, 1);
  assert.ok(taxReady(inv)); assert.ok(!taxReady(cleanInvoice({ name: 'س' })));
});
test('QR: خمس خانات TLV بطول البايتات', () => {
  const b = Buffer.from(zatcaTlv({ name: 'متجر', vat: VAT, at: '2026-12-30T10:00:00.000Z', total: 115, tax: 15 }), 'base64'), out = []; let p = 0;
  while (p < b.length) { out.push([b[p], b.subarray(p + 2, p + 2 + b[p + 1]).toString()]); p += 2 + b[p + 1]; }
  assert.deepEqual(out, [[1, 'متجر'], [2, VAT], [3, '2026-12-30T10:00:00Z'], [4, '115.00'], [5, '15.00']]);
});
test('متجر مابيفصلش الضريبة: بتطلع من جوه السعر والإجمالي مابيتغيرش، وبره السعودية مابنألفش ضريبة', () => {
  const i = { total: 104, tax: 0, shipping: 25, fees: 0, discount: 10, items: [{ price: 89, total: 89 }] }, x = splitTax(i);
  assert.equal(x.total, 104); assert.equal(x.tax, 13.57);
  assert.equal(Math.round((x.subTotal - x.discount + x.shipping + x.tax) * 100), 10400);
  const y = splitTax({ total: 133, tax: 0, shipping: 25, fees: 0, discount: 0, items: [{ price: 79, total: 79 }, { price: 29, total: 29 }] }); // السطور لازم تجمع على الإجمالي الفرعي
  assert.deepEqual([y.subTotal, y.shipping, y.tax], [93.92, 21.74, 17.34]);
  assert.equal(x.items[0].withTax, 89); assert.equal(splitTax({ ...i, abroad: true }).tax, 0);
});
test('الرقم مسلسل، والطلب مابياخدش رقمين ولا بيتغيّر بعد ما يطلع', async () => {
  const db = fake(), a = await issueInvoice(db, 'w', 'b', inv, order('10'), 'x'), c = await issueInvoice(db, 'w', 'b', inv, order('11'), 'x');
  const again = await issueInvoice(db, 'w', 'b', cleanInvoice({ name: 'اسم تاني', vat: VAT }), { ...order('10'), total: 999 }, 'x');
  assert.deepEqual([a.number, c.number, again.number, again.total, again.seller.name], ['INV-000001', 'INV-000002', 'INV-000001', 115, 'متجر تجريبي']);
  assert.ok(!JSON.stringify(db.S.get('w/brands/b/taxInvoices/woocommerce_10')).includes('data:x'));
  assert.equal((await issueInvoice(db, 'w', 'b', cleanInvoice({}), order('12'))).kind, 'plain'); assert.equal(db.S.get('w/brands/b/taxInvoices/_counter').n, 2);
});
test('شكل البراند: صورة أو PDF بيتركب عليه، والملف الغلط بيترفض، والشيل بيترجع', async () => {
  const d = await PDFDocument.create(); d.addPage([595, 842]).drawText('x'); const pdf = Buffer.from(await d.save());
  for (const tpl of [{ type: 'pdf', buf: pdf }, { type: 'png', buf: Buffer.from(PX, 'base64') }]) assert.equal((await PDFDocument.load(await composeInvoice([PX, PX], tpl))).getPageCount(), 2);
  class HttpsError extends Error { constructor(c, m) { super(m); } } const db = fake({ 'w/brands/b': {} }), s = invoiceSetup({ db, WS: 'w', HttpsError, log: async () => {} });
  await assert.rejects(s.invoiceTemplate('b', { file: Buffer.from('<html>').toString('base64') }), /PDF/);
  await s.invoiceTemplate('b', { name: 'ورق.pdf', file: pdf.toString('base64') });
  await s.invoiceSave('b', { invoice: { name: 'س', vat: VAT } }); assert.equal(db.S.get('w/brands/b').invoice.template.name, 'ورق.pdf');
  await s.invoiceTemplate('b', { remove: true }); assert.equal(db.S.get('w/brands/b').invoice.template, null);
  assert.equal((await s.invoiceTemplate('b', { restore: true })).template.name, 'ورق.pdf');
  assert.ok((await s.invoicePreview('b', { pages: [PX] })).pdf);
  await assert.rejects(s.invoiceSave('b', { invoice: { name: 'س', vat: '12' } }), /15/);
});
test('السوشيال والموقع: لينك أو @اسم بيبقوا الاسم بس', () => {
  const o = cleanInvoice({ site: 'https://www.example.com/', instagram: 'https://www.instagram.com/shop.sa/?hl=ar', tiktok: '@shop.sa', x: 'shop' });
  assert.deepEqual([o.site, o.instagram, o.tiktok, o.x, o.snapchat], ['example.com', 'shop.sa', 'shop.sa', 'shop', '']);
});
