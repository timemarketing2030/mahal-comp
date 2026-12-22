import { test } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import * as P from '../src/products.js';
import { fitImage, whiteBorder, pickImage, sourcesFor, aiFor, geminiWhiteBg } from '../src/prep-media.js';

const block = (bg, w = 300, h = 200) => sharp({ create: { width: w, height: h, channels: 3, background: bg } })
  .composite([{ input: { create: { width: Math.round(w / 3), height: Math.round(h / 2), channels: 3, background: '#aa2200' } }, gravity: 'center' }]).png().toBuffer();

test('imageSpec: افتراضي لكل منصة والإعداد بيغيّره في حدود', () => {
  assert.deepEqual(P.imageSpec('amazon'), { w: 2000, h: 2000, fill: 0.85, ai: 'main' });
  assert.equal(P.imageSpec('trendyol').h, 1800);
  assert.equal(P.imageSpec('salla'), null);
  const s = P.imageSpec('noon', { imageSpec: { w: 99999, fill: 0.2, ai: 'all' } });
  assert.deepEqual(s, { w: 3000, h: 1800, fill: 0.5, ai: 'all' });
});

test('imagesReady + prepProblems: الصور لازم تتجهز لمقاس المنصة', () => {
  const sp = P.imageSpec('amazon');
  const it = { sku: 'A1', name: 'x', price: 10, images: ['https://a/1.jpg'], perChannel: { amazon: { name: 'x' } } };
  assert.equal(P.imagesReady(it, 'amazon'), false);
  assert.ok(P.prepProblems(it, 'amazon').some(p => p.includes('2000×2000')));
  it.perChannel.amazon = { name: 'x', images: ['u2', 'u1'], imagesFixed: ['u1', 'u2'], imagesFor: P.specSig(sp) };
  assert.equal(P.imagesReady(it, 'amazon'), true);
  it.perChannel.amazon.images = ['u1', 'https://a/1.jpg'];
  assert.equal(P.imagesReady(it, 'amazon'), false);
  it.perChannel.amazon = { images: ['u1'], imagesFixed: ['u1'], imagesFor: '1x1@1' };
  assert.equal(P.imagesReady(it, 'amazon'), false, 'المقاس اتغير');
  assert.equal(P.imagesReady(it, 'salla'), true);
});

test('sourcesFor: المعالجة بترجع لأصلها، والحد الأقصى', () => {
  const it = { images: ['o1', 'o2', 'o3'], perChannel: { noon: { images: ['f2', 'o3'], imagesFixed: ['f1', 'f2'], imagesFrom: ['o1', 'o2'] } } };
  assert.deepEqual(sourcesFor(it, 'noon'), ['o2', 'o3']);
  assert.deepEqual(sourcesFor({ images: ['a', 'b', 'c'] }, 'noon', { maxImages: 2 }), ['a', 'b']);
  assert.equal(aiFor('main', 0), true); assert.equal(aiFor('main', 1), false); assert.equal(aiFor('all', 3), true); assert.equal(aiFor('off', 0), false);
});

test('fitImage: مقاس المنصة بالظبط، JPG، خلفية بيضا، المنتج في النص', async () => {
  const sp = P.imageSpec('noon');
  const r = await fitImage(await block('#ffffff'), sp);
  const m = await sharp(r.buf).metadata();
  assert.equal(m.format, 'jpeg'); assert.equal(m.width, 1320); assert.equal(m.height, 1800);
  assert.equal(r.white, true);
  // الهامش الأبيض اتشال: المنتج (100×100) بقى عرضه ~ fill من المساحة
  const t = await sharp(r.buf).trim({ background: '#ffffff', threshold: 20 }).toBuffer({ resolveWithObject: true });
  assert.ok(t.info.width > 1320 * 0.75, 'المنتج اتكبّر لحد fill');
});

test('fitImage: الشفاف بيبقى أبيض، والخلفية الملونة بتتعرف', async () => {
  const png = await sharp({ create: { width: 200, height: 200, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: { create: { width: 80, height: 120, channels: 4, background: '#0044aa' } }, gravity: 'center' }]).png().toBuffer();
  const a = await fitImage(png, P.imageSpec('amazon'));
  assert.equal(a.white, true);
  assert.equal(await whiteBorder(await block('#336699')), false);
});

test('geminiWhiteBg: بيبعت الصورة ويقرا الصورة الأخيرة من الرد', async () => {
  const out = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#ffffff' } }).png().toBuffer();
  let sent;
  const fetchImpl = async (url, o) => { sent = { url, body: JSON.parse(o.body), key: o.headers['x-goog-api-key'] };
    return { ok: true, json: async () => ({ candidates: [{ content: { parts: [{ thought: true, inlineData: { data: 'eA==' } }, { text: 'done' }, { inlineData: { mimeType: 'image/png', data: out.toString('base64') } }] } }] }) }; };
  const b = await geminiWhiteBg(await block('#336699'), { apiKey: 'k', model: 'm-img', fetchImpl });
  assert.ok(b.equals(out));
  assert.match(sent.url, /models\/m-img:generateContent/);
  assert.equal(sent.key, 'k');
  assert.equal(sent.body.contents[0].parts[1].inlineData.mimeType, 'image/png');
  await assert.rejects(geminiWhiteBg(Buffer.alloc(1), { apiKey: '' }), e => e.status === 401);
  const bad = async () => ({ ok: false, status: 429, json: async () => ({ error: { message: 'quota' } }) });
  await assert.rejects(geminiWhiteBg(await block('#fff'), { apiKey: 'k', fetchImpl: bad }), e => e.status === 429);
  assert.equal(pickImage({ candidates: [{ content: { parts: [{ text: 'no' }] } }] }), null);
});
