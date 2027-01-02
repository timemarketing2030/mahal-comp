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

const SEO_OK = { seoTitle: 'دهن عود كمبودي فاخر أصلي بثبات عالي للرجال والنساء', seoSlug: 'دهن-عود-كمبودي', seoDesc: 'و'.repeat(130), tags: 'أ، ب، ج', 'j:alt': 'صورة 1\nصورة 2\nصورة 3', 'j:schema': '{"@type":"Product"}', 'j:links': [{ w: 'أول', u: 'https://x.com/a' }] };
test('المنتج: الوصف والصور والمتجر والسيو مع بعض، والمراجعة بعد الوصف والسيو، والاعتماد في الآخر', () => {
  let it = J.startProduct(cfg, { code: 'R', category: 'دهن العود' }, { id: 'L', name: 'دهن', price: 100 }, { skus: [], cost: 10 }).item;
  assert.deepEqual(J.openSteps(cfg, it, 'product').map(s => s.id), ['desc', 'images', 'store', 'seo']);
  // الوصف بيتبني من القالب على السيرفر
  const d = J.act(cfg, W('w@x.com'), { kind: 'item', step: 'desc', op: 'done', values: { description: { sections: { 1: 'أول\n\nتاني', 2: '<b>عود</b>' }, html: '<script>x</script>' } } }, it);
  assert.match(d.patch.description, /المقدمة<\/td><td[^>]*>أول<br><br>تاني/);
  assert.match(d.patch.description, /&lt;b&gt;عود/);
  assert.doesNotMatch(d.patch.description, /script/);
  it = J.applyPatch(it, d.patch);
  // «قبل الاعتماد»: صاحب المرحلة يعدّل شغله اللي خلص (حفظ بس)، وغيره لأ
  assert.equal(J.act(cfg, W('w@x.com'), { kind: 'item', step: 'desc', op: 'save', values: { subtitle: 'x' } }, it).patch.subtitle, 'x');
  assert.throws(() => J.act(cfg, W('w@x.com'), { kind: 'item', step: 'desc', op: 'done', values: {} }, it), /خلصت/);
  assert.throws(() => J.act(cfg, W('d@x.com'), { kind: 'item', step: 'desc', op: 'save', values: { subtitle: 'x' } }, it), /مش دورك/);
  for (const [who, step, values] of [['d@x.com', 'images', { images: ['https://i/1.jpg'] }], ['st@x.com', 'store', {}], ['seo@x.com', 'seo', SEO_OK]])
    it = J.applyPatch(it, J.act(cfg, W(who), { kind: 'item', step, op: 'done', values }, it).patch);
  assert.deepEqual(it.tags, ['أ', 'ب', 'ج']);
  assert.match(it.description, /<a href="https:\/\/x\.com\/a" style="[^"]*">أول<\/a>/);
  assert.deepEqual(J.openSteps(cfg, it, 'product').map(s => s.id), ['review']);
  // المراجع يرجّع السيو بملاحظة
  assert.throws(() => J.act(cfg, W('sug@x.com'), { kind: 'item', step: 'review', op: 'return', to: 'seo', note: '' }, it), /الملاحظة/);
  it = J.applyPatch(it, J.act(cfg, W('sug@x.com'), { kind: 'item', step: 'review', op: 'return', to: 'seo', note: 'العنوان طويل' }, it).patch);
  assert.equal(it.journey.steps.seo.returned.note, 'العنوان طويل');
  assert.deepEqual(J.openSteps(cfg, it, 'product').map(s => s.id), ['seo']);
  assert.match(J.whereIs(cfg, it).label, /السيو \(seo\)/);
  it = J.applyPatch(it, J.act(cfg, W('seo@x.com'), { kind: 'item', step: 'seo', op: 'done', values: { seoTitle: 'عنوان أقصر شوية بس لسه في الحدود المظبوطة' } }, it).patch);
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
  assert.match(item.description, /الرائحة<\/td><td[^>]*>ريحة/);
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

test('قواعد الوصف والسيو (زي القديم): الجملة 150–160 حرف بالاسم والوزن، والسيو بالحدود، والهيبرة', async () => {
  const C = await import('../src/checks.js');
  const R = C.rulesOf({});
  const tpl = [{ n: '5', label: 'الميزة' }, { n: '6', label: 'مناسب لـ (الجملة)' }, { n: '7', label: 'الضمان (الجملة)' }, { n: '8', label: '✍️ الجملة' }, { n: '19', label: 'مناسب لـ' }, { n: '20', label: 'مناسب لـ' }];
  const ctx = { name: 'دهن عود كمبودي', qty: '3 جرام', keywords: ['دهن عود — الأساسية', 'عود كمبودي'] };
  // لسه مكتبش: الحساب بيظهر كتنبيه، والعدد ناقص
  let r = C.descChecks(R, tpl, { 5: 'ثبات طويل', 6: 'المناسبات', 7: 'ضمان الأصالة' }, ctx);
  assert.ok(r.rows.some(x => x[0] === 'حساب الحروف' && x[2]));
  assert.ok(r.rows.some(x => x[0] === 'عدد الحروف' && !x[2]));
  const body = 'برائحة خشبية دافئة وثبات طويل يدوم معك طوال اليوم، مثالي للمناسبات والسهرات الراقية والهدايا الفاخرة، مع ضمان الأصالة الكاملة لكل عبوة';
  r = C.descChecks(R, tpl, { 5: 'ثبات طويل', 6: 'المناسبات', 7: 'ضمان الأصالة', 8: body }, ctx);
  const s = r.sentence;
  assert.ok(s.sentence.startsWith('دهن عود كمبودي 3 جرام برائحة'));
  assert.ok(s.sentence.endsWith('.'));
  assert.equal(s.len, s.sentence.length);
  const cnt = r.rows.find(x => x[0] === 'عدد الحروف');
  assert.equal(cnt[2], s.len >= 150 && s.len <= 160, cnt[1]);
  // نقطة وسط الجملة مرفوضة
  r = C.descChecks(R, tpl, { 5: 'ثبات طويل', 6: 'المناسبات', 7: 'ضمان الأصالة', 8: 'جملة أولى. وجملة تانية فيها ثبات طويل للمناسبات وضمان الأصالة' }, ctx);
  assert.ok(r.rows.some(x => x[0] === 'نقط وسط الجملة' && !x[2]));
  // الوصف: خانات (الجملة) مابتظهرش، والجملة بالاسم، ونفس العنوان ورا بعض قايمة
  const J2 = await import('../src/journey.js');
  const html = J2.composeSections(tpl, { 5: 'ثبات طويل', 6: 'x', 7: 'y', 8: body, 19: 'الرجال', 20: 'النساء' }, { rules: R, ...ctx, links: [{ w: 'السهرات', u: 'https://s.sa/a' }] });
  assert.match(html, /^<div[^>]*><h2[^>]*>دهن عود كمبودي<\/h2><p[^>]*>دهن عود كمبودي 3 جرام/);
  assert.doesNotMatch(html, /الميزة|\(الجملة\)/);
  assert.match(html, /🎯 مناسب لـ<\/h3><ul[^>]*><li>✅ الرجال<\/li><li>✅ النساء<\/li><\/ul>/);
  assert.match(html, /<a href="https:\/\/s\.sa\/a" style="[^"]*">السهرات<\/a>/);
  // السيو
  const seo = C.seoChecks(R, { title: 'دهن عود كمبودي فاخر أصلي بثبات عالي جداً', slug: 'دهن عود', desc: 'قصير', tags: ['أ'], alt: 'a\nb\nc', schema: 'x' }, ctx.keywords);
  const by = k => seo.find(x => x[0] === k);
  assert.ok(by('عنوان الصفحة')[2]);
  assert.match(by('الرابط')[1], /مسافات/);
  assert.match(by('وصف الصفحة')[1], /زوّد/);
  assert.ok(!by('الوسوم')[2]);
  assert.ok(by('Alt الصور')[2]);
  assert.ok(!C.seoChecks(R, { title: 'عنوان طويل كفاية بس مافيهوش ولا كلمة من المطلوب' }, ctx.keywords)[0][2]);
  // الهيبرة: الكلمة لازم تبقى في الوصف واللينك https
  assert.ok(!C.linkChecks(R, [], 'نص')[0][2]);
  assert.ok(C.linkChecks(R, [{ w: 'نص', u: 'https://a.b' }], 'نص الوصف').every(x => x[2]));
  assert.ok(!C.linkChecks(R, [{ w: 'مش موجود', u: 'https://a.b' }], 'نص الوصف')[0][2]);
  // إعداد البراند بيغيّر الأرقام
  assert.equal(C.rulesOf({ rules: { seo: { titleMax: 70 } } }).seo.titleMax, 70);
  assert.equal(C.rulesOf({ rules: { seo: { titleMax: 70 } } }).seo.titleMin, 30);
});

test('checks.js نفس الملف في الواجهة والسيرفر', () => {
  assert.equal(readFileSync(new URL('../src/checks.js', import.meta.url), 'utf8'), readFileSync(new URL('../../src/modules/products/checks.js', import.meta.url), 'utf8'));
});

test('ملفات الدرايف بعد كل مرحلة', () => {
  const doc = { sku: 'Oud_099', name: 'عود تجربة', subtitle: 'فرعي', description: '<p>وصف</p>', seoTitle: 'عنوان', seoSlug: 'oud', seoDesc: 'وصف <صفحة>', tags: ['a', 'b'],
    journey: { data: { alt: 'صورة 1', schema: '{"@type":"Product"}', links: [{ w: 'عود', u: 'https://x.com' }] } } };
  assert.equal(J.driveFiles('desc', doc)[0].title, 'Oud_099 — ✍️ الوصف');
  assert.match(J.driveFiles('desc', doc)[0].html, /<p>وصف<\/p>/);
  assert.match(J.driveFiles('seo', doc)[0].html, /وصف &lt;صفحة&gt;/);
  const fin = J.driveFiles('approve', doc)[0];
  assert.equal(fin.key, 'final'); assert.match(fin.html, /📋|السيو/); assert.match(fin.html, /https:\/\/x.com/);
  assert.deepEqual(J.driveFiles('images', doc), []);
});

test('الوصف اتعدّل بعد ما السيو خلص ← السيو يرجع لصاحبه والاعتماد يستنى (زي «🔁 الوصف اتعدّل» في القديم)', () => {
  let it = J.startProduct(cfg, { code: 'R', category: 'دهن العود' }, { id: 'L', name: 'دهن', price: 100 }, { skus: [], cost: 10 }).item;
  const desc = s => ({ description: { sections: { 1: s, 2: 'عود' } } });
  it = J.applyPatch(it, J.act(cfg, W('w@x.com'), { kind: 'item', step: 'desc', op: 'done', values: desc('أول جملة') }, it).patch);
  for (const [who, step, values] of [['d@x.com', 'images', { images: ['https://i/1.jpg'] }], ['st@x.com', 'store', {}], ['seo@x.com', 'seo', SEO_OK]])
    it = J.applyPatch(it, J.act(cfg, W(who), { kind: 'item', step, op: 'done', values }, it).patch);
  assert.ok(it.journey.steps.seo.descSig);
  // المراجع يرجّع الوصف؛ الكاتب يحفظ من غير تغيير ← السيو فاضل خلصان
  it = J.applyPatch(it, J.act(cfg, W('sug@x.com'), { kind: 'item', step: 'review', op: 'return', to: 'desc', note: 'راجع' }, it).patch);
  const same = J.act(cfg, W('w@x.com'), { kind: 'item', step: 'desc', op: 'done', values: desc('أول جملة') }, it);
  assert.equal(same.patch['journey.steps.seo'], undefined);
  // يغيّر الوصف ← السيو يرجع بملاحظة
  const ch = J.act(cfg, W('w@x.com'), { kind: 'item', step: 'desc', op: 'done', values: desc('أول جملة جديدة') }, it);
  assert.equal(ch.patch['journey.steps.seo'].done, false);
  assert.match(ch.patch['journey.steps.seo'].returned.note, /الوصف اتعدّل/);
  it = J.applyPatch(it, ch.patch);
  assert.deepEqual(J.openSteps(cfg, it, 'product').map(s => s.id), ['seo']);
});

test('السيو قبل الوصف: الهيبرة ماتوقفش «خلصت»، وبترجع لصاحبها لما الوصف يخلص من غير الكلمة', () => {
  const start = () => J.startProduct(cfg, { code: 'R', category: 'دهن العود' }, { id: 'L', name: 'دهن', price: 100 }, { skus: [], cost: 10 }).item;
  const desc = s => ({ description: { sections: { 1: s, 2: 'عود' } } });
  const seo = w => ({ ...SEO_OK, 'j:links': [{ w, u: 'https://x.com/a' }] });
  let it = start();
  // الوصف لسه ماتكتبش: الكلمة مش فيه، والتشيك تنبيه مش قفل
  const rows = J.stepChecks(cfg, J.stepById(cfg, 'seo'), J.applyPatch(it, J.act(cfg, W('seo@x.com'), { kind: 'item', step: 'seo', op: 'save', values: seo('كلمة مش موجودة') }, it).patch));
  assert.ok(rows.every(r => r[2]) && rows.some(r => /لسه ماخلصش/.test(r[1])));
  it = J.applyPatch(it, J.act(cfg, W('w@x.com'), { kind: 'item', step: 'desc', op: 'save', values: desc('أول جملة') }, it).patch);
  it = J.applyPatch(it, J.act(cfg, W('seo@x.com'), { kind: 'item', step: 'seo', op: 'done', values: seo('كلمة مش موجودة') }, it).patch);
  assert.ok(it.journey.steps.seo.done);
  // الكاتب يخلّص من غير ما يغيّر حاجة ← السيو يرجع عشان اللينك مالوش مكان
  const fin = J.act(cfg, W('w@x.com'), { kind: 'item', step: 'desc', op: 'done', values: desc('أول جملة') }, it);
  assert.equal(fin.patch['journey.steps.seo'].done, false);
  assert.match(fin.patch['journey.steps.seo'].returned.note, /الوصف خلص/);
  it = J.applyPatch(it, fin.patch);
  // بعد ما الوصف خلص: الكلمة اللي مش فيه بتقفل برسالة بتقول «وصف المنتج»
  assert.throws(() => J.act(cfg, W('seo@x.com'), { kind: 'item', step: 'seo', op: 'done', values: seo('كلمة مش موجودة') }, it), /وصف المنتج/);
  // لو الكلمة موجودة في الوصف من الأول، السيو يفضل خلصان
  let ok = start();
  ok = J.applyPatch(ok, J.act(cfg, W('w@x.com'), { kind: 'item', step: 'desc', op: 'save', values: desc('أول جملة') }, ok).patch);
  ok = J.applyPatch(ok, J.act(cfg, W('seo@x.com'), { kind: 'item', step: 'seo', op: 'done', values: seo('أول جملة') }, ok).patch);
  assert.equal(J.act(cfg, W('w@x.com'), { kind: 'item', step: 'desc', op: 'done', values: desc('أول جملة') }, ok).patch['journey.steps.seo'], undefined);
});

test('الهيبرة بتتخطى العناوين، والاعتماد بيعيد التشيك، وملفات المنتجات اللي خلصت', async () => {
  const C = await import('../src/checks.js');
  const out = C.linkify('<h2>عود مروكي</h2><p>أفضل عود مروكي</p>', [{ w: 'عود مروكي', u: 'https://x.com/a' }]);
  assert.match(out, /<h2>عود مروكي<\/h2><p>أفضل <a href="https:\/\/x.com\/a">عود مروكي<\/a>/);
  const steps = Object.fromEntries(['desc', 'images', 'store', 'seo', 'review'].map(k => [k, { done: true }]));
  const it = { sku: 'X_1', name: 'منتج', status: 'journey', category: 'غير', description: '<p>وصف</p>', images: ['a'], journey: { steps, data: {} } };
  assert.throws(() => J.act(cfg, W('boss@x.com'), { kind: 'item', step: 'approve', op: 'done' }, it), /السيو: /);
  assert.deepEqual(J.driveFilesDue(it).map(f => f.key), ['desc', 'seo']);
  assert.deepEqual(J.driveFilesDue({ ...it, status: 'ready' }).map(f => f.key), ['desc', 'seo', 'final']);
});

test('إشعار الشغل الجديد، تذكير الواقف، والنوتات التلقائي', () => {
  const it0 = { sku: 'X_2', name: 'منتج', status: 'journey', category: 'غير', journey: { steps: {}, data: {} } };
  const opened = J.newlyOpen(cfg, null, it0, 'product').map(s => s.id);
  assert.ok(opened.includes('desc') && opened.includes('images'));
  const plan = J.notifyPlan(cfg, J.newlyOpen(cfg, null, it0, 'product'), it0, 'w@x.com');
  assert.ok(plan.every(p => !p.to.includes('w@x.com')) && plan.some(p => p.to.includes('d@x.com') && /جالك شغل/.test(p.title)));
  const it1 = { ...it0, journey: { steps: { desc: { done: true }, seo: { done: true } }, data: {} } };
  assert.deepEqual(J.newlyOpen(cfg, it0, it1, 'product').map(s => s.id), ['review']);
  const back = { ...it1, journey: { steps: { desc: { done: false, returned: { note: 'عدّل' } }, seo: { done: true } }, data: {} } };
  const rp = J.notifyPlan(cfg, J.newlyOpen(cfg, it1, back, 'product'), back, 'sug@x.com');
  assert.match(rp[0].title, /رجع لك/); assert.match(rp[0].body, /عدّل/);
  assert.deepEqual(J.newlyOpen(cfg, it0, { ...it0, journey: { ...it0.journey, pending: true } }, 'product'), []);
  const old = { ...it0, journey: { steps: {}, data: {}, startedAt: new Date(Date.now() - 5 * 864e5).toISOString() } };
  const rem = J.remindPlan(cfg, [], [old]);
  assert.ok(rem.some(r => r.to[0] === 'w@x.com' && /واقفة/.test(r.title)));
  assert.deepEqual(J.remindPlan({ ...cfg, rules: { ...cfg.rules, staleDays: 0 } }, [], [old]), []);
  const pc = J.normalize({ templates: { 'عطور': [{ n: '1', label: 'المقدمة' }, { n: '2', label: 'القلب' }, { n: '3', label: 'القاعدة' }], 'عود': [{ n: '1', label: 'الوصف' }] } });
  const src = [{ sku: 'P_1', name: 'عطر مستوحى من سوفاج 50مل', journey: { req: 'R1', data: { fragNotes: { top: 'برغموت', heart: 'فلفل', base: 'عنبر' } } } }, { sku: 'P_2', name: 'عطر كوكو', journey: { data: { fragNotes: { top: 'ياسمين' } } } }];
  assert.equal(J.notesMatch(pc, { name: 'مجموعة سوفاج 100مل', category: 'عطور' }, src).from, 'P_1');
  assert.equal(J.notesMatch(pc, { name: 'مجموعة سوفاج', category: 'عود' }, src), null);
  assert.equal(J.notesMatch(pc, { name: 'عطر جديد خالص', category: 'عطور' }, src), null);
});

test('المواصفات جدول واحد، وملفات القديم مابتتكررش', () => {
  const tpl = [{ n: '1', label: 'النوع' }, { n: '2', label: 'المقدمة' }, { n: '3', label: 'القلب' }, { n: '4', label: 'الثبات' }];
  const html = J.composeSections(tpl, { 1: 'دو بارفيوم', 2: 'برغموت', 3: 'ورد', 4: 'عالي' }, {});
  assert.equal((html.match(/المواصفات/g) || []).length, 1);
  assert.match(html, /النوع[\s\S]*الثبات[\s\S]*النوتات العطرية/);
  assert.deepEqual(J.legacyFileLinks({ journey: { data: { legacyFiles: { desc: 'abc', seo: null } } } }), { desc: 'https://docs.google.com/document/d/abc/edit' });
});

test('خصائص التسعير، وزن تاني، تعديل المراجع، وملخص الصبح', () => {
  const c = J.normalize({ ...cfg, props: [{ label: 'الجنس', options: ['رجالي', 'نسائي'], cats: ['العطور'], required: true }, { label: 'x.y', options: [] }] });
  assert.deepEqual(J.propsFor(c, 'العطور › مستوحى').map(p => p.label), ['الجنس', 'x y']);
  assert.deepEqual(J.propsFor(c, 'دهن العود').map(p => p.label), ['x y']);
  assert.deepEqual(J.lineProps(c, 'العطور', { 'الجنس': 'أطفال' }), {});
  assert.deepEqual(J.propsMissing(c, 'العطور', {}), ['الجنس']);
  const c2 = { ...c, prefixes: { '*': 'Gen_' }, requireCost: false };
  assert.throws(() => J.startProduct(c2, { code: 'R1', category: 'العطور' }, { id: 'L1', name: 'عطر', price: 100 }, { skus: [], by: 'a@x' }), /حدد: الجنس/);
  const st = J.startProduct(c2, { code: 'R1', category: 'العطور' }, { id: 'L1', name: 'عطر', price: 100, props: { 'الجنس': 'رجالي' }, size: '100 مل', sizeOf: 'Prf_001' }, { skus: [], by: 'a@x' });
  assert.deepEqual(st.item.journey.data.props, { 'الجنس': 'رجالي' });
  assert.equal(st.item.journey.data.sizeOf, 'Prf_001');

  // المراجع بيعدّل خانة سيو وقت المراجعة: نفس القواعد، ومن غير ما المرحلة ترجع
  const d = new Date().toISOString();
  const doc = { id: 'i1', sku: 'S1', name: 'منتج', status: 'journey', seoTitle: 'عنوان', seoSlug: 'slug', seoDesc: 'وصف', tags: [], journey: { steps: { desc: { done: true, at: d }, seo: { done: true, at: d } }, data: { alt: 'a\nb\nc', schema: 'Product schema' } } };
  const cR = J.normalize({ people: { review: ['r@x'], seo: ['s@x'] }, rules: { seo: { titleMin: 5, titleMax: 60, descMin: 0, descMax: 500, tagsMin: 0, altMin: 0 }, minLinks: 0 } });
  const rv = { email: 'r@x', name: 'مراجع' };
  assert.throws(() => J.act(cR, { email: 's@x' }, { kind: 'item', step: 'review', op: 'fix', target: 'seo', values: { seoTitle: 'عنوان جديد' } }, doc), /مش دورك/);
  assert.throws(() => J.act(cR, rv, { kind: 'item', step: 'review', op: 'fix', target: 'images', values: {} }, doc), /مش من اللي بتراجعها/);
  assert.throws(() => J.act(cR, rv, { kind: 'item', step: 'review', op: 'fix', target: 'seo', values: { seoTitle: 'قص' } }, doc), /القواعد/);
  const fx = J.act(cR, rv, { kind: 'item', step: 'review', op: 'fix', target: 'seo', values: { seoTitle: 'عنوان جديد مظبوط' } }, doc);
  assert.equal(fx.patch.seoTitle, 'عنوان جديد مظبوط');
  assert.equal(fx.patch['journey.steps.seo.fixedBy'], 'مراجع');
  assert.ok(!('journey.steps.seo' in fx.patch));
  // بعد ما المراجعة خلصت: المراجع يعدّل السيو بس (مش الوصف)، ولحد الاعتماد النهائي
  const docR = { ...doc, journey: { ...doc.journey, steps: { ...doc.journey.steps, review: { done: true, at: d } } } };
  const fl = J.act(cR, rv, { kind: 'item', step: 'review', op: 'fix', target: 'seo', values: { seoTitle: 'عنوان بعد المراجعة' } }, docR);
  assert.equal(fl.patch.seoTitle, 'عنوان بعد المراجعة');
  assert.ok(!('journey.steps.review' in fl.patch));
  assert.throws(() => J.act(cR, rv, { kind: 'item', step: 'review', op: 'fix', target: 'desc', values: { description: 'وصف' } }, docR), /على السيو بس/);
  const docD = { ...docR, journey: { ...docR.journey, steps: { ...docR.journey.steps, approve: { done: true, at: d } } } };
  assert.throws(() => J.act(cR, rv, { kind: 'item', step: 'review', op: 'fix', target: 'seo', values: { seoTitle: 'عنوان بعد الاعتماد' } }, docD), /على السيو بس|وقت دوره/);
  // المعتمد النهائي كمان بيعدّل السيو بنفسه من مرحلة الاعتماد، ومدير النظام بييجي له إشعار باللي اتعدّل
  const cA = J.normalize({ people: { approve: ['boss@x'], seo: ['s@x'] }, rules: { seo: { titleMin: 5, titleMax: 60, descMin: 0, descMax: 500, tagsMin: 0, altMin: 0 }, minLinks: 0 } });
  const bs = { email: 'boss@x', name: 'المعتمد' };
  assert.throws(() => J.act(cA, bs, { kind: 'item', step: 'approve', op: 'fix', target: 'seo', values: { seoTitle: 'عنوان من المعتمد' } }, doc), /وقت دوره/);
  const docA = { ...doc, journey: { ...doc.journey, steps: Object.fromEntries(['desc', 'images', 'store', 'seo', 'review'].map(k => [k, { done: true, at: d }])) } };
  const fa = J.act(cA, bs, { kind: 'item', step: 'approve', op: 'fix', target: 'seo', values: { seoTitle: 'عنوان من المعتمد' } }, docA);
  assert.equal(fa.patch.seoTitle, 'عنوان من المعتمد'); assert.match(fa.log, /بنفسه/); assert.ok(!('journey.steps.seo' in fa.patch));
  const fn = J.fixNotice(cA, doc, 'seo', bs, { seoTitle: 'x' }, ['Admin@x', 'boss@x']);
  assert.deepEqual(fn[0].to, ['admin@x']); assert.match(fn[0].title, /المعتمد عدّل «السيو»/); assert.match(fn[0].body, /S1/); assert.match(fn[0].body, /اللي اتعدّل/);
  assert.deepEqual(J.fixNotice(cA, doc, 'seo', bs, {}, ['boss@x']), []);

  // ملخص الصبح
  const old = new Date(Date.now() - 5 * 864e5).toISOString();
  const cD = J.normalize({ people: { images: ['p@x'] }, names: { 'p@x': 'أحمد' } });
  const items = [{ id: 'a', sku: 'A', status: 'journey', journey: { steps: { desc: { done: true, at: old }, seo: { done: true, at: old }, store: { done: true, at: old } }, data: {}, startedAt: old } }, { id: 'b', sku: 'B', status: 'ready' }];
  const dg = J.digestPlan(cD, [], items);
  assert.match(dg.title, /واقفة/); assert.match(dg.body, /الصور: 1 واقف.*عند أحمد/); assert.match(dg.body, /1 منتج جاهز للرفع/);
  assert.equal(J.digestPlan(J.normalize({ rules: { staleDays: 0 } }), [], items), null);
  assert.equal(J.digestPlan(cD, [], []), null);
  assert.deepEqual(J.digestTo([{ email: 'o@x', isOwner: true }, { email: 'A@x', isAdmin: true }, { email: 'm@x', brands: { b: { manager: true } } }, { email: 'pm@x', brands: { b: { modules: { products: 'manager' } } } }, { email: 'v@x', brands: { b: { modules: { products: 'viewer' } } } }], 'b'), ['a@x', 'm@x', 'pm@x']);
});

test('وزن تاني: خيار جوه المنتج الأساسي، رحلته اعتماد بس', () => {
  const req = { code: 'R', category: 'دهن العود', lines: [{ id: 'L1', sku: 'Dhn_001', size: 'ربع تولة' }] };
  assert.throws(() => J.startProduct(cfg, req, { id: 'L2', name: 'دهن', price: 100, sizeOf: 'Dhn_001' }, { skus: ['Dhn_001'], cost: 10 }), /اكتب الحجم/);
  const { item } = J.startProduct(cfg, req, { id: 'L2', name: 'دهن', price: 100, size: 'نص تولة', sizeOf: 'Dhn_001' }, { skus: ['Dhn_001'], cost: 10 });
  assert.equal(item.variantOf, 'Dhn_001');
  assert.equal(item.baseSize, 'ربع تولة');
  assert.equal(item.size, 'نص تولة');
  assert.deepEqual(J.openSteps(cfg, item, 'product').map(s => s.id), ['approve']);
  const r = J.act(cfg, W('boss@x.com'), { kind: 'item', step: 'approve', op: 'done', values: {} }, item);
  assert.equal(r.patch.status, 'ready');
});

test('الطلب: صاحب البحث يعدّل الكلمات المفتاحية بعد ما المرحلة خلصت، من غير ما التسعير يتفتح تاني', () => {
  const q = { code: 'REQ-9', steps: { suggest: { done: true }, research: { done: true }, pricing: { done: true } }, data: { keywords: ['عود'] } };
  const r = J.act(cfg, W('seo@x.com'), { kind: 'req', step: 'research', op: 'save', values: { 'j:keywords': ['عود', 'عود كمبودي'] } }, q);
  assert.deepEqual(r.patch['data.keywords'], ['عود', 'عود كمبودي']);
  assert.equal(r.patch['steps.pricing'], undefined);
  assert.throws(() => J.act(cfg, W('w@x.com'), { kind: 'req', step: 'research', op: 'save', values: {} }, q), /مش دورك/);
  assert.throws(() => J.act(cfg, W('seo@x.com'), { kind: 'req', step: 'research', op: 'save', values: {} }, { ...q, closed: true }), /اتقفل/);
});

test('اللي رجّع مرحلة بييجي له إشعار لما صاحبها يخلّصها تاني', () => {
  const base = { sku: 'X_3', name: 'منتج', status: 'journey', journey: { data: {} } };
  const before = { ...base, journey: { ...base.journey, steps: { desc: { done: false, returned: { note: 'الاسم مكرر', by: 'Boss@x.com', byName: 'المدير' } } } } };
  const after = { ...base, journey: { ...base.journey, steps: { desc: { done: true, by: 'w@x.com', byName: 'الكاتبة' } } } };
  const plan = J.fixedPlan(cfg, before, after, 'desc', 'w@x.com');
  assert.deepEqual(plan[0].to, ['boss@x.com']);
  assert.match(plan[0].title, /اتعدّل اللي رجّعته/); assert.match(plan[0].body, /الاسم مكرر/); assert.match(plan[0].body, /الكاتبة/);
  // المنصة هي اللي رجّعت، أو اللي رجّع هو اللي خلّص، أو المرحلة ماكانتش راجعة، أو لسه ماخلصتش: مفيش إشعار
  const sys = { ...before, journey: { ...before.journey, steps: { desc: { done: false, returned: { note: 'x', by: 'system' } } } } };
  assert.deepEqual(J.fixedPlan(cfg, sys, after, 'desc', 'w@x.com'), []);
  assert.deepEqual(J.fixedPlan(cfg, before, after, 'desc', 'boss@x.com'), []);
  assert.deepEqual(J.fixedPlan(cfg, { ...base, journey: { ...base.journey, steps: {} } }, after, 'desc', 'w@x.com'), []);
  assert.deepEqual(J.fixedPlan(cfg, before, before, 'desc', 'w@x.com'), []);
});

test('طلب مقفول ومنه منتج لسه في الرحلة: الكلمات المفتاحية تتعدّل (حفظ بس)', () => {
  const q = { code: 'REQ-9', closed: true, steps: { suggest: { done: true }, research: { done: true } }, data: { keywords: ['بديل جادور'] } };
  const a = { kind: 'req', step: 'research', op: 'save', values: { 'j:keywords': ['بديل ميس'] } };
  assert.deepEqual(J.act(cfg, W('seo@x.com'), a, q, { inUse: true }).patch['data.keywords'], ['بديل ميس']);
  assert.throws(() => J.act(cfg, W('seo@x.com'), a, q), /اتقفل/);
  assert.throws(() => J.act(cfg, W('seo@x.com'), { ...a, op: 'done' }, q, { inUse: true }), /اتقفل/);
  assert.throws(() => J.act(cfg, W('w@x.com'), a, q, { inUse: true }), /مش دورك/);
  assert.equal(J.reqInUse('REQ-9', [{ status: 'journey', journey: { req: 'REQ-9' } }]), true);
  assert.equal(J.reqInUse('REQ-9', [{ status: 'live', journey: { req: 'REQ-9' } }, { status: 'journey', deleted: true, journey: { req: 'REQ-9' } }]), false);
  const all = [q, { code: 'REQ-8', data: { keywords: ['بديل جادور '] } }, { code: 'REQ-7', data: { keywords: ['حاجة تانية'] } }];
  assert.deepEqual(J.sameKeywords(q, all).map(r => r.code), ['REQ-8']);
  assert.deepEqual(J.sameKeywords({ code: 'X', data: {} }, [{ code: 'Y', data: {} }]), []);
});

test('مرحلة رجعت: بيتسجّل اللي اتغيّر، أو إنها خلصت زي ما هي', () => {
  const c = J.normalize({ people: { seo: ['s@x'], review: ['rv@x'] }, rules: { seo: { titleMin: 1, titleMax: 60, descMin: 0, descMax: 500, tagsMin: 0, altMin: 0 }, minLinks: 0 } });
  const doc = { sku: 'S', status: 'journey', seoTitle: 'جادور', seoSlug: 'j', seoDesc: 'وصف', tags: [], journey: { steps: { desc: { done: true }, seo: { done: true } }, data: { schema: '{"@type":"Product"}', alt: 'صورة ١\nصورة ٢\nصورة ٣' } } };
  const back = J.applyPatch(doc, J.act(c, { email: 'rv@x', name: 'المراجع' }, { kind: 'item', step: 'review', op: 'return', to: 'seo', note: 'ده ميس مش جادور' }, doc).patch);
  const done = v => J.applyPatch(back, J.act(c, { email: 's@x', name: 'السيو' }, { kind: 'item', step: 'seo', op: 'done', values: v }, back).patch);
  const same = done({ seoTitle: 'جادور' }), ok = done({ seoTitle: 'ميس' });
  assert.deepEqual(same.journey.steps.seo.back.changed, []);
  assert.match(J.fixedPlan(c, back, same, 'seo', 's@x')[0].title, /من غير ما يتغيّر/);
  assert.equal(ok.journey.steps.seo.back.changed.length, 1);
  assert.match(J.fixedPlan(c, back, ok, 'seo', 's@x')[0].body, /اللي اتغيّر/);
  assert.equal(J.changedSince(J.stepById(c, 'seo'), { note: 'قديمة' }, doc), null);
});

test('إضافة مباشرة: المنتج يبدأ والكلمات المفتاحية بس بتفضل عند صاحبها، ومن غير تنبيه تسعير', () => {
  const line = { id: 'L1', name: 'دهن مباشر', price: 200 };
  const { sku, item } = J.startProduct(cfg, { code: 'REQ-009', category: 'دهن العود' }, line, { skus: [], cost: 50, by: 'boss@x.com' });
  const q = J.directRequest(cfg, { code: 'REQ-009', name: line.name, category: 'دهن العود', line: { ...line, sku } }, W('boss@x.com'));
  assert.deepEqual(J.openSteps(cfg, item, 'product').map(s => s.id), ['desc', 'images', 'store', 'seo']);
  assert.deepEqual(J.myTasks(cfg, W('seo@x.com'), [q], []).map(t => t.step.id), ['research']);
  assert.deepEqual(J.myTasks(cfg, W('sug@x.com'), [q], []), []);
  const q2 = J.applyPatch(q, J.act(cfg, W('seo@x.com'), { kind: 'req', step: 'research', op: 'done', values: { 'j:keywords': 'دهن' } }, q).patch);
  assert.deepEqual(J.myTasks(cfg, null, [q2], [], { all: true }), []);
  assert.deepEqual(J.newlyOpen(cfg, q, q2, 'request'), []);
});

test('تحديث منتج حالي: المختار بس يرجع لصاحبه، وبعد الاعتماد يرجع لحالته', () => {
  const boss = W('boss@x.com'), it = { sku: 'Dhn_1', name: 'دهن', category: 'دهن العود', price: 100, salePrice: null, images: ['a'], status: 'live', links: { salla: { ref: '1' } } };
  assert.throws(() => J.startUpdate(cfg, it, { steps: {} }, boss), /اختار إيه/);
  assert.throws(() => J.startUpdate(cfg, it, { steps: { approve: '' } }, boss), /ماينفعش/);
  assert.throws(() => J.startUpdate(cfg, { ...it, status: 'journey' }, { steps: { images: '' } }, boss), /في الرحلة/);
  assert.throws(() => J.startUpdate(cfg, it, { price: 100, salePrice: 120 }, boss), /أقل من السعر/);
  assert.throws(() => J.startUpdate(cfg, { ...it, variantOf: 'Dhn_0' }, { steps: { images: '' } }, boss), /وزن تاني/);
  const p = J.startUpdate(cfg, it, { price: '90', salePrice: '' }, boss);
  assert.deepEqual([p.patch, p.steps, p.needReq], [{ price: 90 }, [], false]);
  // صور بس: مفيش طلب كلمات، والوصف والسيو القدام مايقفلوش الاعتماد
  const r = J.startUpdate(cfg, it, { steps: { images: 'خلفية بيضا' } }, boss); assert.equal(r.needReq, false);
  let d = J.applyPatch(it, r.patch);
  assert.deepEqual(J.openSteps(cfg, d, 'product').map(s => s.id), ['images']);
  assert.match(J.notifyPlan(cfg, J.newlyOpen(cfg, null, d, 'product'), d, boss.email)[0].title, /تحديث مطلوب: الصور/);
  d = J.applyPatch(d, J.act(cfg, W('d@x.com'), { kind: 'item', step: 'images', op: 'done', values: { images: ['b'] } }, d).patch);
  assert.deepEqual(J.openSteps(cfg, d, 'product').map(s => s.id), ['approve']);
  d = J.applyPatch(d, J.act(cfg, MGR, { kind: 'item', step: 'approve', op: 'done', values: {} }, d).patch);
  assert.equal(d.status, 'live'); assert.equal(J.updating(d), null);
  // السيو: المراجعة بترجع معاه، ومحتاج كلمات مفتاحية
  const s = J.startUpdate(cfg, it, { steps: { seo: '' } }, boss); assert.equal(s.needReq, true);
  const e = J.applyPatch(it, s.patch); assert.equal(J.isDone(e, 'review'), false); assert.equal(J.isDone(e, 'desc'), true);
});

test('الطلب واقف عند مين ومن إمتى: مراحله، وبعدها مراحل منتجاته متجمّعة', () => {
  const q = { code: 'REQ-9', createdAt: '2026-12-20T00:00:00Z', steps: { research: { done: true, at: '2026-12-27T00:00:00Z' } }, data: {} };
  const w = J.reqWaits(cfg, q, []);
  assert.deepEqual(w.map(x => [x.step.id, x.people, x.since]), [['suggest', ['sug@x.com'], '2026-12-20T00:00:00Z']]); // البحث خلص امبارح: الاقتراحات لسه مستنية من يوم 20
  assert.equal(J.myTasks(cfg, W('sug@x.com'), [q], [])[0].since, '2026-12-20T00:00:00Z');
  const back = { ...q, steps: { ...q.steps, suggest: { done: false, returned: { at: '2026-12-26T00:00:00Z', note: 'x' } } } };
  assert.equal(J.reqWaits(cfg, back, [])[0].since, '2026-12-26T00:00:00Z');
  const priced = { ...q, steps: { suggest: { done: true, at: '2026-12-21T00:00:00Z' }, research: { done: true, at: '2026-12-22T00:00:00Z' } }, lines: [{ id: 'L1', sku: 'A' }] };
  const it = (id, at, x = {}) => ({ id, status: 'journey', journey: { req: 'REQ-9', startedAt: at, steps: {} }, ...x });
  const p = J.reqWaits(cfg, priced, [it('a', '2026-12-24T00:00:00Z'), it('b', '2026-12-23T00:00:00Z'), it('c', '2026-12-01T00:00:00Z', { status: 'ready' }), { ...it('d', '2026-12-01T00:00:00Z'), journey: { req: 'REQ-1', steps: {} } }]);
  const d = p.find(x => x.step.id === 'desc');
  assert.deepEqual([d.items.map(i => i.id), d.since], [['b', 'a'], '2026-12-23T00:00:00Z']);
  assert.ok(!p.some(x => x.step.on === 'request'));
});

test('منتج كلماته غير كلمات الطلب: يرجع للكلمات بس، والوصف والسيو يستنوها', () => {
  const boss = W('boss@x.com'), req = { code: 'R', category: 'دهن العود', data: { keywords: ['كلمة الطلب'] } };
  const start = x => J.startProduct(cfg, req, { id: 'L', name: 'دهن', price: 100, ...x }, { skus: [], cost: 10, by: boss.email }).item;
  const open = d => J.openSteps(cfg, d, 'product').map(s => s.id);
  let it = start({});
  assert.deepEqual(J.keywordsFor(cfg, it, req), ['كلمة الطلب']);
  assert.throws(() => J.act(cfg, W('seo@x.com'), { kind: 'item', step: 'kw_research', op: 'done', values: {} }, it), /كلمات الطلب/);
  // متعلّم من التسعير: بيبدأ على الكلمات على طول
  assert.deepEqual(open(start({ ownKw: true })), ['kw_research', 'kw_suggest', 'images', 'store']);
  // الوصف خلص والمراجعة لأ، وبعدها اتبعت للكلمات: الوصف بيرجع، والصور زي ما هي
  it = J.applyPatch(it, { 'journey.steps.desc': { done: true, by: 'w@x.com', at: '2027-01-01' }, 'journey.steps.images': { done: true } });
  const ask = J.askKeywords(cfg, it, boss, 'ده مسك مش عود'), a = J.applyPatch(it, ask.patch);
  assert.deepEqual(open(a), ['kw_research', 'kw_suggest', 'store']);
  assert.equal(J.isDone(a, 'images'), true); assert.equal(J.isDone(a, 'desc'), false);
  const plan = J.notifyPlan(cfg, J.newlyOpen(cfg, it, a, 'product'), a, boss.email);
  assert.deepEqual(plan.map(p => p.to[0]), ['seo@x.com', 'sug@x.com']); assert.match(plan[0].body, /مسك مش عود/);
  assert.throws(() => J.askKeywords(cfg, a, boss), /مستني كلماته/);
  assert.throws(() => J.act(cfg, W('w@x.com'), { kind: 'item', step: 'desc', op: 'save', values: {} }, a), /مستنية/);
  assert.throws(() => J.act(cfg, MGR, { kind: 'item', step: 'desc', op: 'done', values: { description: { sections: { 1: 'س' } } } }, a, { req }), /لسه ماجتش/);
  // إلغاء: كل حاجة ترجع زي ما كانت
  const c = J.applyPatch(a, J.cancelKeywords(cfg, a, boss).patch);
  assert.deepEqual(open(c), open(it)); assert.equal(J.isDone(c, 'desc'), true); assert.deepEqual(J.keywordsFor(cfg, c, req), ['كلمة الطلب']);
  // كل واحد بيكتب خانته هو، والاتنين بيتجمعوا من غير تكرار
  assert.throws(() => J.act(cfg, W('seo@x.com'), { kind: 'item', step: 'kw_research', op: 'done', values: {} }, a), /ناقص/);
  assert.throws(() => J.act(cfg, W('w@x.com'), { kind: 'item', step: 'kw_research', op: 'done', values: {} }, a), /مش دورك/);
  const b = J.applyPatch(a, J.act(cfg, W('seo@x.com'), { kind: 'item', step: 'kw_research', op: 'done', values: { 'j:keywords': 'مسك أبيض، مسك' } }, a).patch);
  assert.deepEqual(open(b), ['kw_suggest', 'store']);
  const d = J.applyPatch(b, J.act(cfg, W('sug@x.com'), { kind: 'item', step: 'kw_suggest', op: 'done', values: { 'j:keywords_suggest': 'مسك\nمسك الطهارة' } }, b).patch);
  assert.deepEqual(J.keywordsFor(cfg, d, req), ['مسك أبيض', 'مسك', 'مسك الطهارة']);
  assert.deepEqual(open(d), ['desc', 'store', 'seo']);
  assert.deepEqual(J.newlyOpen(cfg, b, d, 'product').map(s => s.id), ['desc', 'seo']);
  // طلب كلمات تاني وإلغاؤه: يرجع لكلماته هو مش كلمات الطلب
  const e = J.applyPatch(d, J.askKeywords(cfg, d, boss).patch); assert.equal(J.kwPending(cfg, e), true);
  const f = J.applyPatch(e, J.cancelKeywords(cfg, e, boss).patch); assert.equal(J.kwPending(cfg, f), false); assert.equal(J.keywordsFor(cfg, f, req).length, 3);
  // نفس الشخص على المرحلتين: مرة واحدة · والوزن التاني والمنتج اللي خلص لأ
  assert.deepEqual(J.kwTargets(J.normalize({ people: { research: ['a@x.com'], suggest: ['a@x.com'] } })).map(s => s.id), ['kw_research']);
  assert.match(J.kwBlock(cfg, { ...it, variantOf: 'X' }), /وزن تاني/); assert.match(J.kwBlock(cfg, { ...it, status: 'live' }), /خلص الرحلة/);
});
