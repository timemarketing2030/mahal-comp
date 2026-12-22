// قسم المنتجات: التحويل من/إلى المنصات والمقارنة وخطة الرفع ببيانات وهمية
import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../src/products.js';

const sallaP = {
  id: 111, sku: 'Oud_001', name: 'عود تجربة', status: 'sale', price: { amount: 100 }, regular_price: { amount: 100 }, sale_price: { amount: 80 },
  cost_price: '40', quantity: 0, unlimited_quantity: true, weight: 0.1, subtitle: 'فرعي', description: '<p>وصف  طويل</p>',
  metadata: { title: 'سيو', description: 'وصف سيو', url: 'oud' }, categories: [{ id: 5, name: 'عود' }], images: [{ url: 'https://x/1.jpg' }],
  urls: { customer: 'https://store/p1' },
};

test('سلة ← المنتج الموحّد: السعر بالضريبة والكمية المفتوحة', () => {
  const d = P.fromChannel.salla(sallaP, { taxPct: 15 });
  assert.equal(d.ref, '111');
  assert.equal(d.price, 115);
  assert.equal(d.salePrice, 92);
  assert.equal(d.cost, 40);
  assert.equal(d.qty, null);
  assert.equal(d.category, 'عود');
  assert.equal(d.status, 'live');
  assert.deepEqual(d.images, ['https://x/1.jpg']);
});

test('المنتج الموحّد ← سلة: السعر من غير ضريبة وإنشاء بالصور والماركة', () => {
  const it = { sku: 'A', name: 'منتج', price: 115, salePrice: 92, cost: 40, qty: null, images: ['https://x/1.jpg'], status: 'live' };
  const b = P.toChannel.salla(it, { taxPct: 15, create: true, brandRef: '77', categoryId: '5' });
  assert.equal(b.price, 100);
  assert.equal(b.sale_price, 80);
  assert.equal(b.unlimited_quantity, true);
  assert.equal(b.brand_id, 77);
  assert.deepEqual(b.categories, [5]);
  assert.equal(b.status, 'sale');
  assert.equal(b.images, undefined); // الصور بتترفع بعد الإنشاء من الوسيط
  assert.deepEqual(P.planPush('salla', { ...it, weight: 0.1 }, null, { taxPct: 15 }).images, { add: ['https://x/1.jpg'], remove: [] });
  assert.equal(P.toChannel.salla(it, { create: true, hidden: true }).status, 'hidden');
});

test('ووكومرس في الاتجاهين', () => {
  const w = { id: 9, sku: 'B', name: 'بخور', regular_price: '50', sale_price: '', manage_stock: true, stock_quantity: 3, status: 'publish', stock_status: 'instock',
    short_description: '<p>قصير</p>', description: 'x', categories: [{ id: 2, name: 'بخور' }], images: [{ src: 'https://y' }], meta_data: [{ key: '_wc_cog_cost', value: '20' }] };
  const d = P.fromChannel.woocommerce(w);
  assert.equal(d.price, 50); assert.equal(d.salePrice, null); assert.equal(d.qty, 3); assert.equal(d.cost, 20); assert.equal(d.subtitle, 'قصير');
  const b = P.toChannel.woocommerce({ ...d, qty: null, status: 'hidden' }, { create: true });
  assert.equal(b.regular_price, '50'); assert.equal(b.manage_stock, false); assert.equal(b.status, 'draft');
});

test('المقارنة: الوصف من غير HTML، والفاضي في الكتالوج مش فرق', () => {
  const remote = P.fromChannel.salla(sallaP, { taxPct: 15 });
  const local = { sku: 'Oud_001', name: 'عود تجربة', price: 115, salePrice: 92, description: 'وصف طويل', cost: null, qty: 5, status: 'live' };
  const d = P.diff(local, remote);
  assert.deepEqual(d.map(x => x.field), ['qty']);
});

test('الربط بالرابط ثم بالكود، واللي على المنصة بس', () => {
  const remotes = [{ ref: '1', sku: 'A' }, { ref: '2', sku: 'b' }, { ref: '3', sku: 'C' }];
  const items = [{ id: 'x', sku: 'zz', links: { salla: { ref: '1' } } }, { id: 'y', sku: 'B ' }, { id: 'z', sku: 'Q' }];
  const m = P.match(items, remotes, 'salla');
  assert.deepEqual(m.rows.map(r => r.remote?.ref ?? null), ['1', '2', null]);
  assert.deepEqual(m.onlyRemote.map(r => r.ref), ['3']);
});

test('خطة الرفع: إنشاء، تحديث الحقول المتغيرة بس، زي ما هو، وناقص', () => {
  const remote = P.fromChannel.salla(sallaP, { taxPct: 15 });
  const base = { sku: 'Oud_001', name: 'عود تجربة', price: 115, salePrice: 92, cost: 40, images: ['https://x/1.jpg'], status: 'live' };
  assert.equal(P.planPush('salla', base, remote, { taxPct: 15 }).action, 'same');
  const up = P.planPush('salla', { ...base, cost: 45 }, remote, { taxPct: 15 });
  assert.equal(up.action, 'update');
  assert.deepEqual(Object.keys(up.payload).sort(), ['cost_price', 'name', 'price']);
  assert.equal(up.payload.cost_price, 45);
  const cr = P.planPush('salla', { ...base, sku: 'NEW', weight: 0.1 }, null, { taxPct: 15 });
  assert.equal(cr.action, 'create');
  const bad = P.planPush('salla', { sku: 'N', name: 'x', price: 50, cost: 60 }, null, {});
  assert.equal(bad.action, 'blocked');
  assert.ok(bad.problems.includes('ربح بالسالب'));
  assert.ok(bad.problems.includes('مفيش صور'));
});

test('الاستيراد: منتج جديد، والفاضي ما يمسحش الموجود', () => {
  const remote = P.fromChannel.salla({ ...sallaP, cost_price: null }, { taxPct: 15 });
  const n = P.importRow(remote);
  assert.equal(n.sku, 'Oud_001'); assert.equal(n.links.salla.ref, '111'); assert.equal(n.price, 115);
  const e = P.importRow(remote, { sku: 'Oud_001', cost: 40, name: 'قديم' });
  assert.equal(e.cost, 40); assert.equal(e.name, 'عود تجربة');
  const only = P.importRow(remote, { sku: 'Oud_001', name: 'قديم', price: 1 }, ['price']);
  assert.equal(only.name, 'قديم'); assert.equal(only.price, 115);
});

test('أرقام القسم بالاسم ومن الإعدادات', () => {
  const m = P.categoryIndex([{ categories: [{ id: '5', name: 'عود' }] }], 'دهن العود=9\nعطور = 12');
  assert.equal(m.get('عود'), '5'); assert.equal(m.get('دهن العود'), '9'); assert.equal(m.get('عطور'), '12');
});

test('نسخة الواجهة من منطق المنتجات زي نسخة السيرفر بالظبط', async () => {
  const { readFile } = await import('node:fs/promises');
  const a = await readFile(new URL('../src/products.js', import.meta.url), 'utf8');
  const b = await readFile(new URL('../../src/modules/products/model.js', import.meta.url), 'utf8');
  assert.equal(b, a, 'انسخ functions/src/products.js لـ src/modules/products/model.js');
});

test('سلة الحقيقية: السعر قبل الخصم من regular_price، والخصم صفر = مفيش، والقسم من أي قسم من أقسامه', () => {
  const real = { id: 5, sku: 'Oud_027', price: { amount: 100 }, regular_price: { amount: 133.39 }, sale_price: { amount: 100 }, promotion: { sub_title: '30 جرام' },
    status: 'sale', unlimited_quantity: true, quantity: null, weight: 30, weight_type: 'g', cost_price: '62.44',
    images: [{ url: 'b', main: false, sort: 2 }, { url: 'a', main: true, sort: 1 }], skus: [{ id: 9, sku: 'Oud_027_30' }],
    categories: [{ id: 1, name: 'العود' }, { id: 2, name: 'عود كينام صيني' }] };
  const d = P.fromChannel.salla(real, { taxPct: 15 });
  assert.equal(d.price, 153.4); assert.equal(d.salePrice, 115); assert.equal(d.weight, 0.03); assert.equal(d.subtitle, '30 جرام');
  assert.deepEqual(d.images, ['a', 'b']); assert.deepEqual(d.variants, [{ id: '9', sku: 'Oud_027_30', price: null, salePrice: null }]);
  assert.equal(P.fromChannel.salla({ ...real, sale_price: { amount: 0 }, price: { amount: 133.39 } }, { taxPct: 15 }).salePrice, null);
  assert.deepEqual(P.diff({ category: 'عود كينام صيني' }, d), []);
  // تغيير القسم بيضيف على أقسامه، والإخفاء أمر لوحده
  const up = P.planPush('salla', { sku: 'Oud_027', name: d.name || 'x', price: 153.4, salePrice: 115, category: 'جديد', status: 'hidden' }, { ...d, name: d.name || 'x' }, { taxPct: 15, categoryId: '3' });
  assert.equal(up.action, 'update'); assert.deepEqual(up.payload.categories, [1, 2, 3]); assert.equal(up.statusTo, 'hidden'); assert.equal(up.payload.status, undefined);
});

test('الصور: بصمة لكل منصة، ووكومرس بيبعت الروابط، وسلة ترفع الجديد وتمسح القديم', () => {
  const remote = { channel: 'salla', ref: '1', sku: 'A', name: 'x', price: 115, images: ['https://cdn/1.png'], imageIds: ['11'] };
  const it = { sku: 'A', name: 'x', price: 115, images: ['https://cdn/1.png'], status: 'live' };
  assert.equal(P.planPush('salla', it, remote, { taxPct: 15 }).action, 'same');
  const imp = P.importRow(remote, it);
  assert.equal(imp.links.salla.imagesSig, P.imagesSig(['https://cdn/1.png']));
  const changed = { ...imp, images: [P.driveImageUrl('1AbCdEfGhIjKlMnOpQrStUvWx'), 'https://cdn/1.png'] };
  const up = P.planPush('salla', changed, remote, { taxPct: 15 });
  assert.equal(up.action, 'update'); assert.deepEqual(up.images.remove, ['11']); assert.equal(up.images.add.length, 2);
  assert.equal(P.driveIdOf(changed.images[0]), '1AbCdEfGhIjKlMnOpQrStUvWx');
  const w = P.planPush('woocommerce', changed, { ...remote, channel: 'woocommerce' }, {});
  assert.equal(w.payload.images[0].src, changed.images[0] + '#image.jpg');
  assert.equal(w.payload.images[1].src, 'https://cdn/1.png');
});

test('رفع سلة: الوسوم والرابط والوزن من الاسم والحقول الثابتة وعنوان الشحن المجاني', () => {
  const it = { sku: 'Oud_003', name: 'عود كمبودي 250 جرام', price: 115, tags: 'عود، #بخور, عود', seoSlug: 'https://s.com/%D8%B9%D9%88%D8%AF/', images: ['https://i/1.jpg'], freeShip: 'نعم', status: 'live' };
  const p = P.planPush('salla', it, null, { taxPct: 15, defaults: 'mahly_category_id=814202285\nbad key=1\nname=x', freeShipTitle: 'توصيل مجاني' });
  assert.equal(p.action, 'create');
  assert.deepEqual(p.payload.tags, ['عود', 'بخور']);
  assert.equal(p.payload.metadata_url, 'عود');
  assert.equal(p.payload.weight, 0.25);
  assert.equal(p.payload.mahly_category_id, 814202285);
  assert.equal(p.payload.name, 'عود كمبودي 250 جرام');
  assert.equal(p.payload.promotion_title, 'توصيل مجاني');
  assert.equal(P.weightFromName('دهن ١ كيلو'), 1);
  // تحديث: الوسوم بس اللي اتغيرت
  const remote = P.fromChannel.salla({ id: 9, sku: 'Oud_003', name: it.name, price: { amount: 100 }, regular_price: { amount: 100 }, sale_price: { amount: 0 }, unlimited_quantity: true, status: 'sale', tags: [{ id: 1, name: 'عود' }], metadata: { url: 'عود' }, images: [{ url: 'https://i/1.jpg' }] }, { taxPct: 15 });
  const u = P.planPush('salla', { ...it, freeShip: null }, remote, { taxPct: 15 });
  assert.equal(u.action, 'update');
  assert.deepEqual(u.changes.map(c => c.field), ['tags']);
  assert.deepEqual(Object.keys(u.payload).sort(), ['name', 'price', 'tags']);
  // قايمة المنصة مافيهاش وسوم خالص ← مش فرق
  assert.equal(P.planPush('salla', it, { ...remote, tags: null }, { taxPct: 15 }).action, 'same');
});

test('القسم بمسار «الأب › الابن» بيتعرف بآخر جزء', () => {
  const idx = P.categoryIndex([{ categories: [{ id: '7', name: 'العود' }] }]);
  assert.equal(P.categoryIdOf(idx, 'العود › العود'), '7');
  assert.equal(P.categoryIdOf(idx, 'غريب'), null);
  assert.equal(P.sameValue('category', 'العود › العود', 'العود', { categories: [{ id: '7', name: 'العود' }] }), true);
  assert.equal(P.sameValue('category', 'دهن › كمبودي', 'العود'), false);
});

test('حقول ثابتة حسب القسم (تصنيف جوجل): بالاسم كله أو أوله', () => {
  const txt = 'العود: google_taxonomy_id=1881351659\nعطور: google_taxonomy_id=5\nسطر غلط';
  assert.equal(P.categoryDefaults(txt, 'العود › عود مروكي'), 'google_taxonomy_id=1881351659');
  assert.equal(P.categoryDefaults(txt, 'دهن العود'), '');
  assert.equal(P.categoryDefaults(txt, ''), '');
  const it = { sku: 'A_1', name: 'عود 50 جرام', price: 115, cost: 10, category: 'العود', images: ['a'], description: 'x' };
  const p = P.planPush('salla', it, null, { taxPct: 15, defaults: ['manufacture_country_id=1', P.categoryDefaults(txt, it.category)].join('\n') });
  assert.equal(p.payload.google_taxonomy_id, 1881351659); assert.equal(p.payload.manufacture_country_id, 1);
});

const twoCh = { id: 'b', channels: [{ type: 'salla', status: 'on' }, { type: 'noon', status: 'live' }] };
test('يترفع فين: المختار بس بيظهر على المنصة، واللي ماتحددش بيروح للمتجر الأساسي', () => {
  const a = { id: 'a', status: 'ready' }, b = { id: 'b', status: 'ready', targets: { salla: false, noon: true } }, c = { id: 'c', status: 'draft', targets: { noon: true } };
  const prep = { id: 'p', status: 'live', perChannel: { noon: { prep: { done: true } } } };
  const ids = ch => P.pendingOn([a, b, c, prep], ch, twoCh).map(x => x.id);
  assert.deepEqual(ids('salla'), ['a', 'p']); assert.deepEqual(ids('noon'), ['b', 'p']);
  assert.deepEqual(P.pendingOn([{ ...b, links: { noon: { ref: '1' } } }, { ...b, listed: { noon: 'x' } }], 'noon', twoCh), []);
  // منصة واحدة بس: مفيش حاجة تتختار
  assert.equal(P.wantsOn(a, 'noon', { channels: [{ type: 'noon', status: 'on' }] }), true);
});

test('تعديل بعد التجهيز: الاسم والوصف والصور بيرجّعوا المنتج لرحلة المنصة، والسعر لأ', () => {
  const it = { name: 'عود', description: '<p>قديم</p>', images: ['a'], price: 10 };
  const before = P.srcSig(it), pc = P.keepSrc({ ...it, price: 20 }, before, ['noon']);
  assert.equal(P.keepSrc({ ...it, qty: 3 }, before, ['noon']), undefined);
  assert.deepEqual(P.editedSince({ ...it, price: 20, perChannel: pc }, 'noon'), []); // السعر مايرجّعش لرحلة المنصة
  assert.deepEqual(P.editedSince({ ...it, price: 20, perChannel: pc }, 'noon', P.SRC_FIELDS), ['price']);
  const next = { ...it, description: 'جديد', images: ['a', 'b'] };
  next.perChannel = P.keepSrc(next, before, ['noon']);
  assert.deepEqual(P.editedSince(next, 'noon'), ['description', 'images']);
  assert.deepEqual(P.editedSince(next, 'amazon'), []);
  // تعديل تاني قبل ما يتظبط: البصمة الأولى تفضل
  const again = { ...next, name: 'عود فاخر' }; again.perChannel = P.keepSrc(again, P.srcSig(next), ['noon']);
  assert.deepEqual(P.editedSince(again, 'noon'), ['name', 'description', 'images']);
  // اتظبط: مفيش تعديل مستني
  again.perChannel.noon = { ...again.perChannel.noon, src: P.srcSig(again) };
  assert.deepEqual(P.editedSince(again, 'noon'), []);
});

test('حالة المنتج على المنصة: مستني، تعديل، فرق، مخفي، ومش متحدد', () => {
  const base = { id: 'a', sku: 'A_1', name: 'عود', description: 'قديم', images: ['x'], price: 10, status: 'ready' };
  const st = (it, remote, ch, opts = {}) => P.channelState(P.match([it], remote ? [remote] : [], ch, opts).rows[0], ch, twoCh, opts);
  const rem = (channel, x = {}) => ({ channel, ref: '1', sku: 'A_1', name: 'عود', description: 'قديم', images: ['x'], price: 10, status: 'live', ...x });
  assert.equal(st(base, null, 'salla').s, 'wait'); assert.equal(st(base, null, 'noon').s, '');
  assert.equal(st({ ...base, targets: { noon: true } }, null, 'noon').s, 'prep');
  assert.equal(st({ ...base, targets: { noon: true }, perChannel: { noon: { prep: { done: true } } } }, null, 'noon').s, 'wait');
  assert.equal(st({ ...base, status: 'journey' }, null, 'salla').s, '');
  assert.equal(st(base, rem('salla'), 'salla').s, 'up'); assert.equal(st(base, rem('salla', { status: 'hidden' }), 'salla').s, 'hidden');
  assert.equal(st(base, rem('salla', { price: 12 }), 'salla').s, 'diff'); // فرق قديم مش من تعديل عندنا
  const ed = { ...base, price: 15, description: 'جديد', targets: { salla: true, noon: true } }; ed.perChannel = P.keepSrc(ed, P.srcSig(base), ['salla', 'noon']);
  assert.deepEqual(st(ed, rem('salla'), 'salla'), { s: 'edit', fields: ['description', 'price'] });
  assert.deepEqual(st(ed, rem('noon'), 'noon'), { s: 'edit', fields: ['description', 'price'], fix: true });
  assert.equal(st({ ...ed, targets: { salla: false, noon: true } }, rem('salla'), 'salla').s, 'up'); // اتشالت منه: مابنستناش تعديل عليها
  // اتاخد السعر بس من المنصة: تعديل الوصف يفضل مستني
  const took = { ...ed, price: 10 }; took.perChannel = P.tookFrom(took, 'salla', ['price'], P.srcSig(base));
  assert.deepEqual(st(took, rem('salla'), 'salla').fields, ['description']);
  assert.deepEqual(P.waitingOn([base, ed], [], 'salla', twoCh).length, 2);
});

test('إخفاء بس: الخطة فيها الحالة لوحدها حتى لو فيه فروق تانية', () => {
  const it = { sku: 'A_1', name: 'عود', price: 20, status: 'live', images: ['x'], perChannel: { salla: { off: true } } }, r = { channel: 'salla', ref: '1', sku: 'A_1', name: 'عود', price: 10, status: 'live' };
  const p = P.planPush('salla', it, r, { only: ['status'] });
  assert.equal(p.statusTo, 'hidden'); assert.deepEqual(p.changes.map(c => c.field), ['status']); assert.equal(p.images, undefined);
  assert.equal(P.planPush('salla', it, r, { only: ['qty'] }).statusTo, undefined);
});
