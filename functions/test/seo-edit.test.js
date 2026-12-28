import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seoPayload, seoOf, pluginOf, writeSeo, cleanSeo, catalogOf, canEditSeo, storeOf, changedSeo, keepSlug } from '../src/seo-edit.js';

const V = { title: 'عنوان جديد', desc: 'وصف جديد' };
const fake = (store, start, { reject422 = false, ignore = false } = {}) => {
  const p = structuredClone(start), sent = [];
  return { p, sent, read: async () => structuredClone(p), write: async (ref, b) => {
    sent.push(b);
    if (reject422 && !b.price) throw new Error('سلة ردت 422: price');
    if (ignore) return;
    if (store === 'salla') p.metadata = { ...p.metadata, title: b.metadata_title, description: b.metadata_description };
    else for (const m of b.meta_data || []) p.meta_data = [...p.meta_data.filter(x => x.key !== m.key), m];
    if (store !== 'salla') { if (b.slug) p.slug = b.slug; if (b.images) p.images = b.images.map(i => ({ ...p.images.find(x => x.id === i.id), ...i })); }
  } };
};

test('إضافة السيو بتتعرف من الموقع نفسه', () => {
  assert.equal(pluginOf(['wc/v3', 'rankmath/v1']), 'rankmath');
  assert.equal(pluginOf(['yoast/v1']), 'yoast');
  assert.equal(pluginOf(['wc/v3']), null); assert.equal(pluginOf(null), null);
});
test('الجسم فيه حقول السيو بس (لا سعر ولا مخزون ولا رابط)', () => {
  assert.deepEqual(Object.keys(seoPayload('salla', V)), ['metadata_title', 'metadata_description']);
  assert.deepEqual(seoPayload('woocommerce', V, 'rankmath'), { meta_data: [{ key: 'rank_math_title', value: V.title }, { key: 'rank_math_description', value: V.desc }] });
  assert.throws(() => seoPayload('woocommerce', V, null), /إضافة سيو/);
});
test('حفظ وترجيع لمنتج ماكانش ليه سيو', async () => {
  const io = fake('woocommerce', { id: 1, meta_data: [{ key: 'other', value: 'x' }] });
  const r = await writeSeo(io, { store: 'woocommerce', ref: '1', plugin: 'rankmath', values: V, before: { title: '', desc: '' } });
  assert.deepEqual([r.before.title, r.after.title, r.after.desc], ['', V.title, V.desc]);
  const u = await writeSeo(io, { store: 'woocommerce', ref: '1', plugin: 'rankmath', values: r.before, before: r.after });
  assert.equal(u.after.title + u.after.desc, '');
  assert.equal(io.p.meta_data.find(x => x.key === 'other').value, 'x');
});
test('اتغيّر على المتجر بعد الفتح: مابيكتبش فوقه', async () => {
  const io = fake('salla', { id: 1, metadata: { title: 'حد تاني', description: '' } });
  await assert.rejects(writeSeo(io, { store: 'salla', ref: '1', values: V, before: { title: 'قديم', desc: '' } }), /اتغيّر على المتجر/);
  assert.equal(io.sent.length, 0);
});
test('سلة طلبت الاسم والسعر: بيتبعتوا بنفس قيمهم', async () => {
  const io = fake('salla', { id: 1, name: 'عود', price: { amount: 80 }, regular_price: { amount: 100 }, metadata: {} }, { reject422: true });
  await writeSeo(io, { store: 'salla', ref: '1', values: V, before: { title: '', desc: '' } });
  assert.deepEqual(io.sent[1], { metadata_title: V.title, metadata_description: V.desc, name: 'عود', price: 100 });
});
test('المتجر قال تمام ومانفّذش: خطأ مش نجاح. ونفس القيم: من غير كتابة', async () => {
  await assert.rejects(writeSeo(fake('salla', { id: 1, metadata: {} }, { ignore: true }), { store: 'salla', ref: '1', values: V, before: { title: '', desc: '' } }), /مارجعتش/);
  const io = fake('salla', { id: 1, metadata: { title: V.title, description: V.desc } });
  assert.equal((await writeSeo(io, { store: 'salla', ref: '1', values: V, before: V })).same, true); assert.equal(io.sent.length, 0);
});
test('الأدوار والتنضيف والكتالوج', () => {
  assert.ok(canEditSeo('seo') && canEditSeo('manager') && !canEditSeo('viewer') && !canEditSeo(null));
  assert.deepEqual(cleanSeo({ title: ' <b>عود</b>\n  فاخر ', desc: null }), { title: 'عود فاخر', desc: '' });
  assert.deepEqual(catalogOf([{ id: 'a', links: { salla: { ref: '5' } } }, { id: 'b', links: { salla: { ref: '5' } }, deleted: true }, { id: 'c' }], 'salla', 5).map(x => x.id), ['a']);
  assert.equal(storeOf({ channels: [{ type: 'amazon' }, { type: 'woocommerce' }] }), 'woocommerce'); assert.equal(storeOf({}), null);
});
test('رابط الصفحة ووصف الصور: بيتبعت اللي اتغيّر بس، والصور كلها بترتيبها', async () => {
  const io = fake('woocommerce', { id: 1, slug: 'old', meta_data: [{ key: 'rank_math_title', value: 'ع' }], images: [{ id: 7, alt: 'قديم', src: 'a' }, { id: 8, alt: '', src: 'b' }] });
  const before = { title: 'ع', desc: '', slug: 'old', alts: { 7: 'قديم', 8: '' } };
  const r = await writeSeo(io, { store: 'woocommerce', ref: '1', plugin: 'rankmath', values: cleanSeo({ ...before, slug: 'عود جديد', alts: { 7: 'قديم', 8: 'زجاجة' } }), before });
  assert.deepEqual(io.sent, [{ slug: 'عود-جديد', images: [{ id: 7, alt: 'قديم' }, { id: 8, alt: 'زجاجة' }] }]);
  await writeSeo(io, { store: 'woocommerce', ref: '1', plugin: 'rankmath', values: cleanSeo(r.before), before: r.after });
  assert.equal(io.p.slug, 'old'); assert.equal(io.p.images[1].alt, '');
  await assert.rejects(writeSeo(io, { store: 'woocommerce', ref: '1', plugin: 'rankmath', values: { ...before, slug: '' }, before }), /فاضي/);
  assert.throws(() => seoPayload('salla', V, null, ['alts']), /سلة/);
});
test('رابط قديم بشكل غريب ومتلمسش: مابيتغيرش', () => {
  assert.deepEqual(changedSeo({ title: 'ع', desc: 'و', slug: 'old_slug%20x' }, keepSlug(cleanSeo({ title: 'ع', desc: 'و', slug: 'old_slug%20x' }), { slug: 'old_slug%20x' }, 'old_slug%20x')), []);
});
