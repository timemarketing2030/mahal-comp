import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { mergeBundles } from '../../src/modules/bundle-merge.js';

const pdf = async (...widths) => { const d = await PDFDocument.create(); widths.forEach(w => d.addPage([w, 100])); return Buffer.from(await d.save()).toString('base64'); };
const widths = async b64 => (await PDFDocument.load(b64)).getPages().map(p => p.getWidth());

test('كذا تجميعة بتطلع ملف واحد بنفس ترتيب القايمة، والناقص بيتقال باسم تجميعته', async () => {
  const files = { a: { pdf: await pdf(101, 102), pages: 2, missing: [] }, b: { pdf: await pdf(201), pages: 1, missing: ['55: البوليصة لسه ماطلعتش'] } }, steps = [];
  const r = await mergeBundles([{ id: 'b' }, { id: 'a' }], async x => files[x.id], (k, n) => steps.push(`${k}/${n}`));
  assert.deepEqual(await widths(r.pdf), [201, 101, 102]);
  assert.equal(r.pages, 3); assert.equal(r.bundles, 2);
  assert.deepEqual(r.missing, ['b · 55: البوليصة لسه ماطلعتش']);
  assert.deepEqual(steps, ['1/2', '2/2']);
});

test('تجميعة وقعت أو ملفها بايظ مابتوقفش الباقي', async () => {
  const good = await pdf(101), r = await mergeBundles([{ id: 'x' }, { id: 'y' }, { id: 'z' }], async b => { if (b.id === 'x') throw new Error('النت قطع'); return { pdf: b.id === 'y' ? Buffer.from('مش ملف').toString('base64') : good, missing: [] }; });
  assert.deepEqual(await widths(r.pdf), [101]);
  assert.equal(r.bundles, 1); assert.equal(r.missing.length, 2);
  assert.equal(r.missing[0], 'x · النت قطع'); assert.match(r.missing[1], /^y · /);
});

test('تجميعة واحدة: ملف السيرفر زي ما هو، ومفيش ملف = null', async () => {
  const one = { pdf: await pdf(101), name: '1 بوليصات سلة.pdf', pages: 1, missing: ['7: ناقص'] };
  assert.deepEqual(await mergeBundles([{ id: 'a' }], async () => one), { ...one, bundles: 1 });
  assert.equal((await mergeBundles([{ id: 'a' }], async () => ({ pdf: null, missing: [] }))).pdf, null);
});
