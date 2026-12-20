// رحلة المنتج: المراحل والأدوار والخطوات والنقل من النظام القديم، ببيانات وهمية
import test from 'node:test';
import assert from 'node:assert/strict';
import * as J from '../src/journey.js';
import { mapProduct, mapRequest, prefixesFrom, templatesFrom } from '../src/journey-legacy.js';
import { readFileSync } from 'node:fs';

const cfg = J.normalize({
  people: { request: ['boss@x.com'], pricing: ['boss@x.com'], suggest: ['sug@x.com'], research: ['seo@x.com'], desc: ['w@x.com'], images: ['d@x.com'], store: ['st@x.com'], seo: ['seo@x.com'], review: ['sug@x.com'], approve: ['boss@x.com'] },
  prefixes: { 'دهن العود': 'Dhn_' },
  templates: { 'دهن العود': [{ n: '1', label: 'المقدمة' }, { n: '2', label: 'الرائحة' }] },
});
const W = e => ({ email: e, name: e.split('@')[0] });
const MGR = { email: 'm@x.com', isMgr: true };

test('نسخة السيرفر = نسخة الواجهة', () => {
  assert.equal(readFileSync(new URL('../src/journey.js', import.meta.url), 'utf8'), readFileSync(new URL('../../src/modules/products/journey.js', import.meta.url), 'utf8'));
});

test('الطلب: الاقتراحات والبحث مع بعض، والتسعير بعدهم', () => {
  const q = { code: 'REQ-001', steps: {}, data: {} };
  assert.deepEqual(J.openSteps(cfg, q, 'request').map(s => s.id), ['suggest', 'research']);
  assert.throws(() => J.act(cfg, W('w@x.com'), { kind: 'req', step: 'suggest', op: 'done', values: {} }, q), /مش دورك/);
  assert.throws(() => J.act(cfg, W('sug@x.com'), { kind: 'req', step: 'suggest', op: 'done', values: {} }, q), /ناقص: المنتجات المقترحة/);
  const r = J.act(cfg, W('sug@x.com'), { kind: 'req', step: 'suggest', op: 'done', values: { 'j:suggestions': [{ name: 'دهن كمبودي', link: 'https://a', offer: '' }, { name: '' }] } }, q);
  assert.equal(r.patch['data.suggestions'].length, 1);
  assert.equal(r.patch['steps.suggest'].done, true);
  const q2 = J.applyPatch(q, r.patch);
  assert.deepEqual(J.openSteps(cfg, q2, 'request').map(s => s.id), ['research']);
  const q3 = J.applyPatch(q2, J.act(cfg, W('seo@x.com'), { kind: 'req', step: 'research', op: 'done', values: { 'j:keywords': 'دهن عود، دهن كمبودي' } }, q2).patch);
  assert.deepEqual(q3.data.keywords, ['دهن عود', 'دهن كمبودي']);
  assert.deepEqual(J.openSteps(cfg, q3, 'request').map(s => s.id), ['pricing']);
});

test('بداية منتج: كود جديد بالبادئة، والتكلفة لازم', () => {
  const req = { code: 'REQ-002', category: 'دهن العود' };
  assert.throws(() => J.startProduct(cfg, req, { id: 'L1', name: 'دهن', price: 300 }, { skus: [] }), /التكلفة/);
  const { sku, item } = J.startProduct(cfg, req, { id: 'L1', name: 'دهن كمبودي', price: 300, salePrice: 250, notes: 'x' }, { skus: ['Dhn_007', 'Dhn_012', 'Oud_099'], cost: 90, by: 'boss@x.com' });
  assert.equal(sku, 'Dhn_013');
  assert.equal(item.status, 'journey');
  assert.equal(item.salePrice, 250);
  assert.equal(item.journey.req, 'REQ-002');
  assert.equal(J.nextSku('Oud_', []), 'Oud_001');
  assert.throws(() => J.startProduct(cfg, { code: 'R', category: 'غريب' }, { id: 'L', name: 'x', price: 1 }, { skus: [], cost: 1 }), /مفيش بادئة/);
  assert.equal(J.nextReqCode(['REQ-009', 'REQ-010', 'X']), 'REQ-011');
});

test('المنتج: الوصف والصور والمتجر والسيو مع بعض، والمراجعة بعد الوصف والسيو، والاعتماد في الآخر', () => {
  let it = J.startProduct(cfg, { code: 'R', category: 'دهن العود' }, { id: 'L', name: 'دهن', price: 100 }, { skus: [], cost: 10 }).item;
  assert.deepEqual(J.openSteps(cfg, it, 'product').map(s => s.id), ['desc', 'images', 'store', 'seo']);
  // الوصف بيتبني من القالب على السيرفر
  const d = J.act(cfg, W('w@x.com'), { kind: 'item', step: 'desc', op: 'done', values: { description: { sections: { 1: 'أول\n\nتاني', 2: '<b>عود</b>' }, html: '<script>x</script>' } } }, it);
  assert.match(d.patch.description, /<h3>المقدمة<\/h3><p>أول<\/p><p>تاني<\/p>/);
  assert.match(d.patch.description, /&lt;b&gt;عود/);
  assert.doesNotMatch(d.patch.description, /script/);
  it = J.applyPatch(it, d.patch);
  assert.throws(() => J.act(cfg, W('w@x.com'), { kind: 'item', step: 'desc', op: 'save', values: { subtitle: 'x' } }, it), /خلصت/);
  for (const [who, step, values] of [['d@x.com', 'images', { images: ['https://i/1.jpg'] }], ['st@x.com', 'store', {}], ['seo@x.com', 'seo', { seoTitle: 'ع', seoDesc: 'و', tags: 'أ، ب' }]])
    it = J.applyPatch(it, J.act(cfg, W(who), { kind: 'item', step, op: 'done', values }, it).patch);
  assert.deepEqual(it.tags, ['أ', 'ب']);
  assert.deepEqual(J.openSteps(cfg, it, 'product').map(s => s.id), ['review']);
  // المراجع يرجّع السيو بملاحظة
  assert.throws(() => J.act(cfg, W('sug@x.com'), { kind: 'item', step: 'review', op: 'return', to: 'seo', note: '' }, it), /الملاحظة/);
  it = J.applyPatch(it, J.act(cfg, W('sug@x.com'), { kind: 'item', step: 'review', op: 'return', to: 'seo', note: 'العنوان طويل' }, it).patch);
  assert.equal(it.journey.steps.seo.returned.note, 'العنوان طويل');
  assert.deepEqual(J.openSteps(cfg, it, 'product').map(s => s.id), ['seo']);
  assert.match(J.whereIs(cfg, it).label, /السيو \(seo\)/);
  it = J.applyPatch(it, J.act(cfg, W('seo@x.com'), { kind: 'item', step: 'seo', op: 'done', values: { seoTitle: 'أقصر' } }, it).patch);
  it = J.applyPatch(it, J.act(cfg, W('sug@x.com'), { kind: 'item', step: 'review', op: 'done', values: {} }, it).patch);
  assert.throws(() => J.act(cfg, W('sug@x.com'), { kind: 'item', step: 'approve', op: 'done' }, it), /مش دورك/);
  const ap = J.act(cfg, W('boss@x.com'), { kind: 'item', step: 'approve', op: 'done' }, it);
  assert.equal(ap.patch.status, 'ready');
  it = J.applyPatch(it, ap.patch);
  assert.equal(J.whereIs(cfg, it).label, '✅ جاهز للرفع');
  assert.throws(() => J.act(cfg, MGR, { kind: 'item', step: 'desc', op: 'save', values: {} }, it), /خلص الرحلة/);
});

test('المعتمد يرجّع الوصف ← المراجعة كمان بترجع', () => {
  const it = { status: 'journey', journey: { steps: { desc: { done: true }, images: { done: true }, store: { done: true }, seo: { done: true }, review: { done: true } } } };
  const r = J.act(cfg, W('boss@x.com'), { kind: 'item', step: 'approve', op: 'return', to: 'desc', note: 'الوصف ناقص الحجم' }, it);
  assert.equal(r.patch['journey.steps.desc'].done, false);
  assert.equal(r.patch['journey.steps.review'].done, false);
  assert.equal(r.patch['journey.steps.images'], undefined);
});

test('مطلوب مني', () => {
  const items = [{ id: 'a', status: 'journey', journey: { steps: {}, startedAt: '2026-12-01' } }, { id: 'b', status: 'ready', journey: { steps: {} } }, { id: 'c', status: 'journey', journey: { pending: true, steps: {} } }];
  const reqs = [{ id: 'REQ-1', steps: {}, data: {} }];
  assert.deepEqual(J.myTasks(cfg, W('seo@x.com'), reqs, items).map(t => t.kind + ':' + t.step.id).sort(), ['item:seo', 'req:research']);
  assert.deepEqual(J.dutiesOf(cfg, 'SEO@x.com'), ['research', 'seo']);
});

test('النظام القديم ← الرحلة الجديدة', () => {
  assert.deepEqual(prefixesFrom([{ path: 'دهن العود', prefix: 'Dhn', active: true }, { path: 'قديم', prefix: 'Old_', active: false }]), { 'دهن العود': 'Dhn_' });
  const products = [{ sku: 'Dhn_001', cat: 'دهن العود', aly: { form: [{ n: 1, key: '✏️ المقدمة', type: 'كتابة' }, { n: 2, key: '🔒 الاسم', type: 'ثابت' }, { n: 3, key: 'الرائحة', type: 'كتابة' }] } }];
  const tpl = templatesFrom(products);
  assert.deepEqual(tpl['دهن العود'].map(x => x.label), ['المقدمة', 'الرائحة']);
  const { item, cost } = mapProduct({ sku: 'Dhn_001', pname: 'دهن', cat: 'دهن العود', stage: 'x', cost: '90', before: '300', after: '250', weight: '3 مل',
    aly: { status: 'تم', fields: { 1: 'مقدمة', 3: 'ريحة' } }, chr: { final: 'x', seo: { 1: 'عنوان', 3: 'وصف', 4: 'أ، ب' } }, abd: { review: 'مطلوب تعديل', note: 'قصّر' }, din: { status: 'تم' }, ahm: { folder: 'F1' } }, { templates: tpl });
  assert.equal(cost, 90);
  assert.equal(item.price, 300); assert.equal(item.salePrice, 250);
  assert.equal(item.status, 'journey');
  assert.equal(item.journey.steps.seo.done, false);
  assert.equal(item.journey.steps.seo.returned.note, 'قصّر');
  assert.match(item.description, /<h3>الرائحة<\/h3><p>ريحة<\/p>/);
  assert.deepEqual(item.tags, ['أ', 'ب']);
  assert.equal(item.journey.data.size, '3 مل');
  assert.deepEqual(J.openSteps(cfg, item, 'product').map(s => s.id), ['images', 'seo']);
  const ok = mapProduct({ sku: 'Dhn_002', approve: '✅ معتمد' }, { existing: { status: 'live', links: { salla: { ref: '1' } } } }).item;
  assert.equal(ok.status, 'live');
  assert.equal(mapProduct({ sku: 'Dhn_003', approve: '✅ معتمد' }).item.status, 'ready');
  assert.equal(mapProduct({ sku: 'Dhn_004' }).item.journey.pending, true);
  const { doc, cost: rc } = mapRequest({ code: 'REQ-5', name: 'دهن', path: 'دهن العود', abd: { status: 'تم', items: [{ n: 'كمبودي', l: 'https://a', o: '' }] }, chr: { kws: [{ w: 'دهن' }, 'عود'] }, items: [{ name: 'بند', cost: '50', before: '200', after: '150' }] });
  assert.equal(doc.steps.suggest.done, true); assert.equal(doc.steps.research, undefined);
  assert.deepEqual(doc.data.keywords, ['دهن', 'عود']);
  assert.equal(doc.lines[0].salePrice, 150); assert.deepEqual(rc, { L1: 50 });
});
