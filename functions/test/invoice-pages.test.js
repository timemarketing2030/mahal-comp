import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName } from 'pdf-lib';
import { addInvoice, keepPages } from '../src/invoice-pages.js';
import { channelRules } from '../src/channel-issue-model.js';

// زي ملف أمازون: النص جوه Form XObject، والعلامة على أول صفحة في كل نسخة بس
async function file(marks) {
  const d = await PDFDocument.create();
  for (const m of marks) {
    const p = d.addPage([597.6, 842.4]), text = `BT /F1 9 Tf 1 0 0 1 34 471 Tm (${m || 'Page'}) Tj ET`;
    const form = d.context.register(d.context.flateStream(text, { Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 597, 842], Resources: {} }));
    p.node.set(PDFName.of('Contents'), d.context.register(d.context.flateStream('q /Xf1 Do Q')));
    p.node.setXObject(PDFName.of('Xf1'), form);
  }
  return PDFDocument.load(await d.save());
}
const EN = 'English version of Tax Invoice X', AR = 'Arabic version of Tax Invoice X';
const run = async (marks, mode) => { const out = await PDFDocument.create(); await addInvoice(out, await file(marks), mode); return PDFDocument.load(await out.save()); };

test('النسخة العربي بس بتتحدد من العلامة، ومن غير علامة كل الصفحات بتفضل', async () => {
  assert.deepEqual(keepPages(await file([EN, '', AR, ''])), [2, 3]);
  assert.deepEqual(keepPages(await file([AR, '', '', EN])), [0, 1, 2]);
  assert.deepEqual(keepPages(await file(['', '', ''])), [0, 1, 2]);
  assert.deepEqual(keepPages(await file(['', AR])), [0, 1]);
  assert.deepEqual(keepPages(await file([EN, ''])), [0, 1]);
});

test('أمازون بيطبع ورقة واحدة للطلب، والقاعدة بترجّع الملف كله', async () => {
  const one = await run([EN, '', AR, ''], 'one');
  assert.equal(one.getPageCount(), 1); assert.ok(one.getPage(0).getWidth() > one.getPage(0).getHeight());
  assert.equal((await run([EN, '', '', AR, '', ''], 'one')).getPageCount(), 2);
  assert.equal((await run([EN, '', AR, ''], 'ar')).getPageCount(), 2);
  assert.equal((await run([EN, '', AR, ''], 'all')).getPageCount(), 4);
  assert.equal(channelRules({}, 'amazon').invoicePages, 'one');
  assert.equal(channelRules({ channels: { amazon: { invoicePages: 'all' } } }, 'amazon').invoicePages, 'all');
  assert.equal(channelRules({}, 'noon').invoicePages, 'all');
});
