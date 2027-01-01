// قسم المنتجات على السيرفر: سحب منتجات كل منصة لنسخة جوه المنصة (m/products/remote)،
// والرفع من الكتالوج (m/products/items + m/products/costs) للمنصة: إنشاء أو تحديث الحقول اللي اتغيرت بس.
// سلة بتعدّي من وسيط Apps Script (قفل الـ IP)، فالوسيط لازم يسمح بـ POST products و PUT products/{id}.
import { landImages } from './task-land.js';
import { sallaGet, relayCall } from './salla-http.js';
import { driveCall } from './gdrive.js';
import { relay, salla } from './salla-issue.js';
import { resolveSecret } from './sync.js';
import * as P from './products.js';
import { WOO_UA, hostGuard } from './woo-http.js';
import { loadRules } from './rules.js';
import { trendyolProducts, trendyolProduct, trendyolPriceStock, trendyolCreate, noonSession, noonCatalogCsv, parseCsv, amazonListingsTsv, parseTsv, amazonFbaStock, amazonListing, amazonPatchOffer, amazonPutListing, amazonMarketOf, noonUpsertProduct, noonUpsertPrice, noonUpdateStock } from './marketplaces.js';

// السحب (المقارنة والمخزون) من كل دول، والرفع على اللي ليها toChannel (نون قراءة بس لحد دلوقتي)
// المنصات وقدراتها من مكان واحد (P.CAPS): منصة جديدة = سطر هناك + مصدر سحب ومرسِل هنا
export const SUPPORTED = P.PRODUCT_CHANNELS;
export const PUSH = P.PUSH_CHANNELS;
export const AUTO_PULL = P.PRODUCT_CHANNELS.filter(c => P.CAPS[c].auto);
// تكلفة نسخة المنصة بتتحفظ مع تكاليف الكتالوج (مقفولة على مدير القسم والحسابات) مش في نسخة المنصة اللي أي حد في القسم يقراها
export const REMOTE_COST = 'remote__';
// رسالة الخطأ + الحقول اللي المنصة رفضتها (من غيرها «invalid_fields» مابتقولش إيه الغلط)
const errMsg = b => {
  if (!b) return '';
  const f = b.error?.fields ? Object.entries(b.error.fields).map(([k, v]) => `${k}: ${[].concat(v).join(' ')}`).join(' · ').slice(0, 400) : '';
  return [b.error?.message || b.message, f].filter(Boolean).join(' — ') || JSON.stringify(b.error || b).slice(0, 240);
};

export async function loadSettings(db, B) {
  return (await db.doc(`${B}/m/products/config/settings`).get()).data() || {};
}
export const chOpts = (settings, type, s = null) => ({ taxPct: 0, ...(type === 'salla' ? { taxPct: 15 } : {}), ...(type === 'amazon' && s ? { country: (s.marketplaces || ['SA'])[0], ...amazonMarketOf(s) } : {}), ...(settings.channels?.[type] || {}) });

export async function channelOf(db, WS, brand, type) {
  const ch = (brand.channels || []).find(c => c.type === type && c.status === 'live' && c.secretKey);
  if (!ch) throw new Error('البراند مش متربط بالمنصة دي.');
  const s = await resolveSecret((await db.doc(`${WS}/secrets/${ch.secretKey}`).get()).data());
  return { ch, s };
}

// كل منتجات المنصة (صفحة صفحة)
async function* pages(type, s) {
  if (type === 'salla') {
    for (let page = 1; page <= 80; page++) {
      const r = await sallaGet(`https://api.salla.dev/admin/v2/products?per_page=50&page=${page}`, s.accessToken);
      if (r.status !== 200) throw new Error(`سلة ردت ${r.status} ${errMsg(r.body)}`);
      const list = r.body?.data || [];
      if (list.length) yield list;
      if (!list.length || page >= (r.body?.pagination?.totalPages || 1)) return;
    }
  } else if (type === 'woocommerce') {
    for (let page = 1; page <= 40; page++) {
      const r = await fetch(`${s.url}/wp-json/wc/v3/products?per_page=100&page=${page}`, { headers: wooH(s), signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`ووكومرس رد ${r.status}`);
      const list = await r.json();
      if (list.length) yield list;
      if (!list.length || page >= (+r.headers.get('x-wp-totalpages') || 1)) return;
    }
  }
}
// ترينديول: كل محتوى ممكن يبقى فيه كذا باركود، وكل باركود منتج لوحده في المقارنة
async function* trendyolPages(s) {
  for (let page = 0; page < 100; page++) {
    const b = await trendyolProducts(s, page, 100);
    const list = (b.content || []).flatMap(c => (c.variants || []).map(v => ({ ...c, variants: undefined, _v: v })));
    if (list.length) yield list;
    if (!(b.content || []).length || page + 1 >= (b.totalPages || 1)) return;
  }
}
// نون: مفيش قايمة منتجات في الـ API، فبنطلب تقرير الكتالوج (بياخد دقيقة أو اتنين)
async function* noonPages(s, opts) {
  const ses = await noonSession(s);
  const rows = parseCsv(await noonCatalogCsv(ses, opts.country || 'sa', Date.now() + 220e3));
  const list = rows.filter(r => r.partner_sku || r.partnersku || r.sku_partner || r.seller_sku);
  for (let i = 0; i < list.length; i += 500) yield list.slice(i, i + 500);
}
// أمازون: تقرير كل المنتجات + مخزون FBA للي أمازون شايلاه
async function* amazonPages(s) {
  const rows = parseTsv(await amazonListingsTsv(s, Date.now() + 200e3)).filter(r => r['seller-sku']);
  if (rows.some(r => !/^(default|merchant)?$/i.test(r['fulfillment-channel'] || ''))) {
    const fba = await amazonFbaStock(s).catch(e => { console.warn('amazon fba', e.message); return new Map(); });
    for (const r of rows) if (fba.has(r['seller-sku'])) r._fba = fba.get(r['seller-sku']);
  }
  for (let i = 0; i < rows.length; i += 500) yield rows.slice(i, i + 500);
}
const SOURCES = { trendyol: s => trendyolPages(s), noon: (s, o) => noonPages(s, o), amazon: s => amazonPages(s) };
const wooH = s => ({ Authorization: 'Basic ' + Buffer.from(`${s.consumerKey}:${s.consumerSecret}`).toString('base64'), 'User-Agent': WOO_UA, 'Content-Type': 'application/json' });

// سحب منتجات منصة واحدة لنسخة المنصة. اللي اتشال من المنصة بيتشال من النسخة.
// شجرة أقسام المتجر (رئيسي وفرعي) عشان الشاشات تعرض القسم الرئيسي وتدخل منه. لو المتجر ماردّش بنكمّل من غيرها.
export const flatCats = (list, parent = null, out = []) => { for (const c of list || []) { if (c?.id == null) continue; out.push({ id: String(c.id), name: String(c.name || '').trim(), parent: +c.parent_id ? String(c.parent_id) : +c.parent ? String(c.parent) : parent }); flatCats(c.items || c.sub_categories, String(c.id), out); } return out; };
async function categoryTree(type, s) {
  const out = [];
  if (type === 'salla') {
    for (let page = 1; page <= 20; page++) {
      const r = await sallaGet(`https://api.salla.dev/admin/v2/categories?with=items&per_page=50&page=${page}`, s.accessToken);
      if (r.status !== 200) throw new Error(`سلة ردت ${r.status}`);
      flatCats(r.body?.data, null, out);
      if (!(r.body?.data || []).length || page >= (r.body?.pagination?.totalPages || 1)) break;
    }
  } else if (type === 'woocommerce') {
    for (let page = 1; page <= 20; page++) {
      const r = await fetch(`${s.url}/wp-json/wc/v3/products/categories?per_page=100&page=${page}`, { headers: wooH(s), signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Error(`ووكومرس رد ${r.status}`);
      const list = await r.json(); flatCats(list, null, out);
      if (!list.length || page >= (+r.headers.get('x-wp-totalpages') || 1)) break;
    }
  }
  return [...new Map(out.map(c => [c.id, c])).values()];
}

export async function pullChannel(db, WS, brandId, type) {
  const B = `${WS}/brands/${brandId}`;
  const brand = (await db.doc(B).get()).data();
  const settings = await loadSettings(db, B);
  const { s } = await channelOf(db, WS, brand, type);
  const opts = chOpts(settings, type, s);
  const C = `${B}/m/products/remote`;
  const seen = new Set();
  const list = [];
  const src = SOURCES[type] ? SOURCES[type](s, opts) : pages(type, s);
  for await (const page of src) for (const p of page) {
    const d = P.fromChannel[type](p, opts);
    const id = `${type}_${d.ref}`;
    seen.add(id); list.push({ id, ...d });
  }
  const now = new Date().toISOString();
  const old = await db.collection(C).where('channel', '==', type).select().get();
  const ops = [...list.map(d => ['set', d.id, { ...d, pulledAt: now }]), ...old.docs.filter(x => !seen.has(x.id)).map(x => ['del', x.id])];
  for (let i = 0; i < ops.length; i += 200) {
    const batch = db.batch();
    for (const [op, id, d] of ops.slice(i, i + 200)) {
      if (op === 'set') { const { cost, ...rest } = d; batch.set(db.doc(`${C}/${id}`), rest); batch.set(db.doc(`${B}/m/products/costs/${REMOTE_COST}${id}`), { cost: cost ?? null }); }
      else { batch.delete(db.doc(`${C}/${id}`)); batch.delete(db.doc(`${B}/m/products/costs/${REMOTE_COST}${id}`)); }
    }
    await batch.commit();
  }
  await db.doc(`${B}/m/products/config/pull_${type}`).set({ at: now, count: list.length });
  if (['salla', 'woocommerce'].includes(type)) await categoryTree(type, s).then(cats => cats.length && db.doc(`${B}/m/products/config/cats_${type}`).set({ list: cats.slice(0, 3000), at: now })).catch(e => console.warn('categoryTree', brandId, type, e.message));
  return { channel: type, count: list.length, removed: ops.filter(o => o[0] === 'del').length, list };
}

// الكتالوج كامل مع التكلفة (التكلفة في مجموعة لوحدها عشان مش أي حد يشوفها)
export async function loadCatalog(db, B, ids = null) {
  const [items, costs] = await Promise.all([db.collection(`${B}/m/products/items`).get(), db.collection(`${B}/m/products/costs`).get()]);
  const cost = new Map(costs.docs.filter(d => !d.id.startsWith(REMOTE_COST)).map(d => [d.id, d.data().cost]));
  const want = ids ? new Set(ids) : null;
  return items.docs.filter(d => !want || want.has(d.id)).map(d => ({ id: d.id, ...d.data(), cost: cost.get(d.id) ?? null })).filter(x => !x.deleted);
}

// الرفع: dryRun يرجّع الخطة بس. بيسحب منتجات المنصة الأول عشان المقارنة تبقى على آخر حاجة.
export async function pushChannel(db, WS, brandId, type, ids, { dryRun = true, by = null, only = null, noPull = false } = {}) {
  if (!PUSH.includes(type)) throw new Error(P.NO_PUSH[type] || 'الرفع على المنصة دي لسه مش مدعوم.');
  const B = `${WS}/brands/${brandId}`;
  const brand = (await db.doc(B).get()).data();
  const settings = await loadSettings(db, B);
  const { s } = await channelOf(db, WS, brand, type);
  const opts = { ...chOpts(settings, type, s), brandName: brand.name };
  // قاعدة البراند: المنتج الجديد يترفع ظاهر للعملاء ولا مخفي (قواعد الشغل ← المنتجات)
  const hidden = (await loadRules(db, WS, brandId)).uploadVisible === 'hidden';
  // قاعدة الربح بتاعة البراند (شحن + عمولة + تسويق) عشان «ربح بالسالب» يتحسب صح
  const rule = P.profitRule(brand);
  // noPull: من آخر نسخة اتسحبت (للتحديثات السريعة زي المخزون) بدل سحب المنصة كلها
  const pulled = noPull ? { list: (await db.collection(`${B}/m/products/remote`).where('channel', '==', type).get()).docs.map(d => d.data()) } : await pullChannel(db, WS, brandId, type);
  const all = await loadCatalog(db, B);
  const want = new Set(ids);
  const items = all.filter(x => want.has(x.id));
  const { rows } = P.match(items, pulled.list, type);
  // «وزن تاني»: محتاج المنتج الأساسي ونسخته على المنصة
  const bySku = new Map(all.map(x => [P.skuKey(x.sku), x]));
  const parentOf = item => {
    if (!P.isVariant(item, type)) return null;
    const pi = bySku.get(P.skuKey(item.variantOf)) || null;
    return { item: pi, remote: pi ? P.match([pi], pulled.list, type).rows[0].remote : null };
  };
  const tree = (await db.doc(`${B}/m/products/config/cats_${type}`).get()).data()?.list || [];
  const cats = P.categoryIndex(pulled.list, opts.categoryMap, tree);
  // بصمة اللي اترفع، عشان التعديل ده مايفضلش «مستني الرفع». المنصات اللي بنحدّث سعرها بس: السعر بس
  const srcOf = (item, action) => { if (only) return {}; const sig = P.srcSig(item); return { perChannel: { [type]: { src: action === 'create' || P.CAPS[type]?.primary ? sig : { price: sig.price } } } }; };
  const plan = rows.map(({ item, remote }) => {
    const categoryId = item.category ? P.categoryIdOf(cats, item.category) : null;
    // + قسم من رقم الكود (زي نوع العود: Oud_001-005=رقم القسم في إعداد الأقسام)
    const ids = [categoryId, ...P.skuCategories(opts.categoryMap, item.sku)].filter(Boolean);
    const p = P.planPush(type, item, remote, { ...opts, defaults: [opts.defaults, P.categoryDefaults(opts.catDefaults, item.category)].filter(Boolean).join('\n'), categoryId: ids.length ? ids : null, brandRef: opts.brandRef, hidden, rule, parent: parentOf(item), optionName: opts.optionName, only });
    if (item.category && !categoryId && ['create', 'update'].includes(p.action)) p.warn = [p.warn, `القسم «${item.category}» مش لاقيه على المنصة`].filter(Boolean).join(' · ');
    return { id: item.id, sku: item.sku, name: item.name, ...p };
  });
  if (dryRun) return { dryRun: true, channel: type, plan: plan.map(({ payload, variant, ...x }) => x) };

  if (type === 'noon') opts._remote = new Map(pulled.list.map(r => [String(r.ref), r]));
  const send = await senderFor(type, s, opts);
  for (const p of plan) {
    if (p.action === 'variant') {
      // خيار جوه المنتج الأساسي: الخيار ← قيمته ← كود وسعر الـ variant
      try {
        if (!send.variant) throw new Error('المنصة دي مافيهاش خيارات.');
        const v = await send.variant(p.ref, p.variant, p.payload);
        if (v.warn) p.warn = [p.warn, v.warn].filter(Boolean).join(' · ');
        p.ok = true;
        const res = await send.get(p.ref).catch(() => null);
        if (res?.id != null) {
          const d = P.fromChannel[type](res, opts);
          const { cost: rc, ...rd } = d;
          await db.doc(`${B}/m/products/remote/${type}_${d.ref}`).set({ ...rd, pulledAt: new Date().toISOString() });
        }
        await db.doc(`${B}/m/products/items/${p.id}`).set({ links: { [type]: { ref: String(p.ref), variant: v.id, pushedAt: new Date().toISOString(), by } }, ...srcOf(rows.find(r => r.item.id === p.id).item, 'create') }, { merge: true });
      } catch (e) { p.ok = false; p.error = e.message; }
      continue;
    }
    if (!['create', 'update'].includes(p.action)) continue;
    try {
      // الوسوم: الأسماء ← أرقامها على المنصة (والناقص يتعمل). اللي ماتضافش بيطلع تنبيه ومابيوقفش الرفع
      let tagIds = null;
      if (Array.isArray(p.payload.tags) && send.tagIds) {
        const t = await send.tagIds(p.payload.tags);
        tagIds = t.ids.length ? t.ids : null;
        if (t.bad.length) p.warn = [p.warn, 'وسوم ماتضافتش (ضيفها بإيدك): ' + t.bad.join('، ')].filter(Boolean).join(' · ');
      }
      delete p.payload.tags;
      if (tagIds && p.action === 'update') p.payload.tags = tagIds;
      // إخفاء/إظهار بس على منصة ليها أمر حالة لوحده: مابيتبعتش أي حقل تاني
      const statusOnly = send.status && p.statusTo && (p.changes || []).every(d => d.field === 'status');
      let res = statusOnly ? { id: p.ref } : await send(p.action, p.ref, p.payload);
      if (tagIds && p.action === 'create' && res.id != null) {
        res = await send('update', res.id, { name: p.payload.name, price: p.payload.price, tags: tagIds })
          .catch(e => { p.warn = [p.warn, 'الوسوم ماتحطتش: ' + e.message].filter(Boolean).join(' · '); return res; });
      }
      const ref = String(res.id ?? p.ref);
      const item = rows.find(r => r.item.id === p.id).item;
      // سلة: الصور واحدة واحدة من الوسيط (من الدرايف أو من الرابط)، وبعدها القديمة تتمسح، وبعدها الحالة
      if (p.images && send.images) {
        const r = await send.images(ref, p.images, item.name);
        if (r.failed) p.warn = [p.warn, `${r.failed} صورة ماترفعتش${r.error ? ': ' + r.error : ''}`].filter(Boolean).join(' · ');
        if (p.action === 'create' && !hidden && item.status !== 'hidden') p.statusTo = 'sale';
      }
      // سلة بتتجاهل «مخفي» وقت الإنشاء وبتنزّل المنتج ظاهر، فالإخفاء لازم يتبعت بأمر لوحده بعد الإنشاء
      if (p.action === 'create' && send.status && (hidden || item.status === 'hidden')) p.statusTo = 'hidden';
      if (p.statusTo && send.status) await send.status(ref, p.statusTo);
      if ((p.images || p.statusTo) && send.get) res = await send.get(ref).catch(() => res);
      // المنصات اللي الإضافة فيها بتاخد وقت (مراجعة/طابور) بترجّع النسخة الموحّدة على طول (_unified)
      const d = res?._unified || P.fromChannel[type](res, opts);
      if (res?._warn) p.warn = [p.warn, res._warn].filter(Boolean).join(' · ');
      p.ok = true; p.ref = d.ref;
      const { cost: rc, ...rd } = d;
      await db.doc(`${B}/m/products/remote/${type}_${d.ref}`).set({ ...rd, pulledAt: new Date().toISOString() });
      await db.doc(`${B}/m/products/costs/${REMOTE_COST}${type}_${d.ref}`).set({ cost: rc ?? null });
      await db.doc(`${B}/m/products/items/${p.id}`).set({ links: { [type]: { ref: d.ref, url: d.url || null, pushedAt: new Date().toISOString(), by, imagesSig: P.imagesSig(item.images) } }, ...srcOf(item, p.action) }, { merge: true });
    } catch (e) { p.ok = false; p.error = e.message; }
  }
  return { dryRun: false, channel: type, plan: plan.map(({ payload, variant, ...x }) => x) };
}

const same = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();
// io = { call(method, path, body), get(ref), variants() }. بيرجّع { id, warn? }
export async function pushVariant(io, ref, v, payload) {
  let id = v.id, warn = '';
  if (!id) {
    const optOf = async () => ((await io.get(ref)).options || []).find(o => same(o.name, v.option));
    let opt = await optOf();
    if (!opt) await io.call('POST', `products/${ref}/options`, { name: v.option, display_type: 'text', values: [{ name: v.baseValue, is_default: true }, { name: v.value }] });
    else {
      // خيار موجود: نكمّل القيم الناقصة بس
      for (const name of [v.baseValue, v.value]) if (!(opt.values || []).some(x => same(x.name, name))) await io.call('POST', `products/options/${opt.id}`, { name });
    }
    opt = await optOf();
    const valId = name => (opt?.values || []).find(x => same(x.name, name))?.id;
    const mine = valId(v.value), base = valId(v.baseValue);
    if (mine == null) throw new Error('الخيار اتعمل بس قيمته مش راجعة من المنصة. راجعه من لوحة المنصة.');
    const list = await io.variants();
    const has = (x, val) => (x.related_option_values || []).map(String).includes(String(val));
    const target = list.find(x => has(x, mine));
    if (!target) throw new Error('المنصة ماعملتش variant للقيمة الجديدة.');
    id = String(target.id);
    // الـ variant بتاع الحجم الأساسي: كوده وسعره زي المنتج الأساسي (لو لسه من غير كود)
    const b = base != null ? list.find(x => has(x, base)) : null;
    if (b && !b.sku) {
      await io.call('PUT', `products/variants/${b.id}`, { ...v.basePayload, sku: v.baseSku })
        .catch(() => io.call('PUT', `products/variants/${b.id}`, (({ sku, ...rest }) => rest)(v.basePayload)))
        .catch(e => { warn = `خيار الحجم الأساسي (${v.baseValue}) سعره ماتحطش: ${e.message}. راجعه من لوحة المنصة.`; });
    }
  }
  await io.call('PUT', `products/variants/${id}`, payload);
  return { id: String(id), ...(warn ? { warn } : {}) };
}

// المرسِل لأي منصة: send(action, ref, payload) + send.get(ref)
export const senderFor = async (type, s, opts = {}) => type === 'salla' ? sallaSender(s) : type === 'trendyol' ? trendyolSender(s) : type === 'amazon' ? amazonSender(s, opts) : type === 'noon' ? noonSender(s, opts) : wooSender(s);

async function sallaSender(s) {
  const r = await relay();
  const call = async (method, path, payload) => {
    const out = await salla(r, s.accessToken, method, path, payload);
    if (out.status === 403 && /relay|مسموح|allowed/i.test(errMsg(out.body))) throw new Error('وسيط سلة مش سامح برفع المنتجات لسه (محتاج تحديث).');
    if (out.status < 200 || out.status >= 300) throw new Error(`سلة ردت ${out.status}: ${errMsg(out.body)}`);
    return out.body?.data || {};
  };
  const send = (action, ref, payload) => call(action === 'create' ? 'POST' : 'PUT', action === 'create' ? 'products' : `products/${ref}`, payload);
  send.status = (ref, status) => call('POST', `products/${ref}/status`, { status });
  // وسم بالاسم: يدوّر عليه، ولو مش موجود يعمله (POST products/tags لازم يبقى مسموح في الوسيط)
  send.tagIds = async names => {
    const ids = [], bad = [];
    for (const name of names.slice(0, 20)) {
      try {
        const g = await sallaGet(`https://api.salla.dev/admin/v2/products/tags?keyword=${encodeURIComponent(name)}`, s.accessToken);
        let hit = (g.body?.data || []).find(t => String(t.name).trim() === name);
        if (!hit) hit = await call('POST', 'products/tags', { name });
        if (hit?.id != null) ids.push(hit.id); else bad.push(name);
      } catch { bad.push(name); }
    }
    return { ids, bad };
  };
  send.get = async ref => { const g = await sallaGet(`https://api.salla.dev/admin/v2/products/${ref}`, s.accessToken); return g.status === 200 ? g.body?.data || {} : {}; };
  // «وزن تاني» كخيار: يتأكد إن الخيار موجود وفيه القيمتين (الأساسي + الجديد)، وبعدين يحط الكود والسعر على الـ variant.
  // سلة بتعمل variant لكل قيمة لوحدها؛ السعر لازم يتحط بعد الخيارات (docs.salla.dev/product-options/create).
  send.variant = (ref, v, payload) => pushVariant({ call, get: send.get, variants: async () => { const g = await sallaGet(`https://api.salla.dev/admin/v2/products/${ref}/variants`, s.accessToken); return g.body?.data || []; } }, ref, v, payload);
  // الرفع بالملف (multipart) لازم من الوسيط: هو اللي بيجيب الصورة من الدرايف أو من الرابط ويبعتها لسلة
  send.images = async (ref, { add = [], remove = [], alts = [] }, name) => {
    let ok = 0, failed = 0, error = '';
    for (const [i, url] of add.slice(0, 10).entries()) {
      try {
        const r = await relayCall({ action: 'sallaImage', token: s.accessToken, productId: String(ref), fileId: P.driveIdOf(url), url, isDefault: i === 0, sort: i + 1, alt: alts[i] || name || '' });
        if (r?.ok === false || (r?.status && (r.status < 200 || r.status >= 300))) throw new Error(r?.error || errMsg(r?.body) || String(r?.status));
        ok++;
      } catch (e) { failed++; error = e.message; }
    }
    // القديمة تتمسح بس لو الجديدة اترفعت كلها
    if (!failed && ok) for (const id of remove) await call('DELETE', `products/images/${id}`).catch(e => { error = e.message; });
    return { ok, failed, error };
  };
  return send;
}
// نسخة المنصة لمنتج لسه متضاف (تحت المراجعة) لحد السحب الجاي
const pendingRow = (type, ref, it, extra = {}) => ({ ref: String(ref), channel: type, sku: it.sku || null, name: it.name || '', category: null, categories: [], price: it.price ?? null, salePrice: it.salePrice ?? null,
  cost: null, qty: it.qty ?? null, weight: null, subtitle: null, description: it.description || '', seoTitle: null, seoDesc: null, seoSlug: null, tags: null, images: it.images || [],
  status: 'hidden', rawStatus: 'pending', url: null, adminUrl: null, ...extra });
const imgUrl = u => P.wooSrc(u);
// ترينديول: تحديث السعر والمخزون للموجود (الباركود = ref)، والإضافة الجديدة بالتصنيف والماركة والخصائص (بتروح للمراجعة عند ترينديول)
function trendyolSender(s) {
  const send = async (action, ref, payload) => {
    if (action === 'create') {
      const item = { ...payload, images: (payload.images || []).map(i => ({ url: imgUrl(i.url) })) };
      const r = await trendyolCreate(s, item);
      return { _unified: pendingRow('trendyol', item.barcode, { sku: item.stockCode, name: item.title, qty: item.quantity, description: item.description, images: payload.images.map(i => i.url) }, { rawStatus: r.done ? 'pending approval' : 'queued' }),
        _warn: r.done ? 'اتبعت لترينديول وتحت المراجعة عندهم (بيظهر بعد الموافقة)' : 'ترينديول لسه بتعالج الطلب؛ هيبان في السحب الجاي' };
    }
    const r = await trendyolPriceStock(s, [{ barcode: String(ref), ...payload }]);
    const p = await trendyolProduct(s, ref).catch(() => null);
    if (!p) throw new Error('ترينديول استلمت التحديث بس المنتج مارجعش في القراية.');
    if (!r.done) p._pending = true;
    return p;
  };
  send.get = ref => trendyolProduct(s, ref);
  return send;
}
// أمازون: تحديث السعر والكمية للموجود بس (الكود = ref). محتاج Merchant Token من إعدادات المنتجات.
// أمازون بتطبّق التحديث خلال دقايق، فبنرجّع اللي اتبعت فوق آخر قراية لحد السحب الجاي.
function amazonSender(s, opts) {
  const seller = String(opts.sellerId || '').trim();
  const send = async (action, ref, payload) => {
    if (!seller) throw new Error('اكتب Merchant Token بتاع أمازون في المنتجات ← أمازون ← ⚙️ إعداداتها الأول.');
    if (action === 'create') {
      const sku = String(payload._sku);
      const { _sku, ...body } = payload;
      const r = await amazonPutListing(s, seller, sku, body);
      if (r.status === 'INVALID' || r.errors.length) throw new Error('أمازون رفضت: ' + r.errors.join(' | ').slice(0, 400));
      const at = body.attributes;
      return { _unified: pendingRow('amazon', sku, { sku, name: at.item_name?.[0]?.value || '', price: at.purchasable_offer?.[0]?.our_price?.[0]?.schedule?.[0]?.value_with_tax ?? null, qty: at.fulfillment_availability?.[0]?.quantity ?? null },
        { asin: at.merchant_suggested_asin?.[0]?.value || null, fba: false, managedStock: false, rawStatus: 'submitted' }),
        _warn: ['أمازون استلمت المنتج وبتعالجه (بياخد من دقايق لساعات)', ...r.warnings.slice(0, 2)].join(' · ') };
    }
    await amazonPatchOffer(s, seller, ref, payload);
    const row = await amazonListing(s, seller, ref).catch(() => ({ 'seller-sku': ref }));
    if (payload.price != null) row.price = payload.price;
    if (payload.quantity != null && /^(default|merchant)?$/i.test(row['fulfillment-channel'] || '')) row.quantity = payload.quantity;
    return row;
  };
  send.get = ref => amazonListing(s, seller, ref);
  return send;
}
// نون: السعر (pricing) للموجود، والمخزون لو بتشحن بنفسك (كود مستودع في الإعدادات)، والإضافة = المحتوى وبعده السعر
async function noonSender(s, opts) {
  const ses = await noonSession(s);
  const country = opts.noonCountry || 'sa', wh = String(opts.warehouseCode || '').trim();
  const send = async (action, ref, payload) => {
    if (action === 'create') {
      const prod = { ...payload.product, images: (payload.product.images || []).map(i => ({ ...i, url: imgUrl(i.url) })) };
      const sku = prod.skus[0].partner_sku;
      const c = await noonUpsertProduct(ses, prod);
      if (payload.price?.price != null) await noonUpsertPrice(ses, [{ sku, price: payload.price.price, msrp: payload.price.msrp }], country);
      if (wh && payload.price?.quantity != null) await noonUpdateStock(ses, [{ sku, qty: payload.price.quantity }], wh);
      return { _unified: pendingRow('noon', sku, { sku, name: prod.attributes?.product_title?.values?.[0]?.value || '', price: payload.price?.msrp ?? null, salePrice: payload.price?.price ?? null }, { noonSku: c.skuParent, managedStock: !wh }),
        _warn: [c.warn, 'نون بتراجع المحتوى قبل ما يظهر'].filter(Boolean).join(' · ') };
    }
    if (payload.price != null || payload.msrp != null) await noonUpsertPrice(ses, [{ sku: ref, price: payload.price, msrp: payload.msrp }], country);
    if (payload.quantity != null && wh) await noonUpdateStock(ses, [{ sku: ref, qty: payload.quantity }], wh);
    return { _unified: { ...(await send.last(ref)), ...(payload.msrp != null ? { price: payload.msrp } : {}), ...(payload.price != null ? { salePrice: payload.msrp != null && payload.price < payload.msrp ? payload.price : null } : {}), ...(payload.quantity != null && wh ? { qty: payload.quantity } : {}) } };
  };
  // نون مالهاش قراية لمنتج واحد سريعة، فبناخد آخر نسخة اتسحبت ونحدّث عليها
  send.last = async ref => (opts._remote?.get?.(String(ref))) || pendingRow('noon', ref, { sku: ref }, { status: 'live', rawStatus: null });
  return send;
}
function wooSender(s) {
  const guard = hostGuard();
  const send = async (action, ref, payload) => {
    const r = await guard(await fetch(`${s.url}/wp-json/wc/v3/products${action === 'create' ? '' : '/' + ref}`, { method: action === 'create' ? 'POST' : 'PUT', headers: wooH(s), body: JSON.stringify(payload), signal: AbortSignal.timeout(60000) }));
    const body = await r.json().catch(() => null);
    if (r.status === 401 || r.status === 403) throw new Error('ووكومرس رفض الكتابة: المفتاح لازم يبقى «قراءة وكتابة».');
    if (!r.ok) throw new Error(`ووكومرس رد ${r.status}: ${errMsg(body)}`);
    return body || {};
  };
  send.get = async ref => { const r = await guard(await fetch(`${s.url}/wp-json/wc/v3/products/${ref}`, { headers: wooH(s), signal: AbortSignal.timeout(30000) })); return r.ok ? await r.json() : {}; };
  return send;
}

// ─────────── الصور من فولدر المنتج على الدرايف ───────────
// فولدر الصور = إعداد القسم (imagesRoot) أو فولدر «صور المنتجات» بتاع البراند. جواه فولدر لكل منتج اسمه بيبدأ بالكود
// (ولو جواه فولدر صور/pic بياخد منه). الوسيط بيخلي الصور «أي حد معاه اللينك» عشان تظهر وسلة/ووكومرس يقروها.
export async function imagesRoot(db, B, brand) {
  if (brand?.storage?.drive) return brand.storage.products.id; // البراند رابط درايفه
  const st = await loadSettings(db, B);
  const raw = st.imagesRoot || brand?.storage?.products?.id || brand?.storage?.products?.url || '';
  return (String(raw).match(/[-\w]{25,}/) || [])[0] || null;
}
export async function fetchDriveImages(db, WS, brandId, ids) {
  const B = `${WS}/brands/${brandId}`;
  const brand = (await db.doc(B).get()).data();
  const root = await imagesRoot(db, B, brand);
  if (!root) throw new Error('مفيش فولدر صور للبراند: اعمل فولدرات الدرايف من الإدارة أو حط فولدر الصور في إعدادات المنتجات.');
  const items = await loadCatalog(db, B, ids);
  const out = [];
  for (const it of items) {
    try {
      const r = await driveCall(brandId, { action: 'driveImages', root, sku: it.sku, name: it.name || '' });
      if (!r?.ok) throw new Error(r?.error || 'الوسيط ماردّش');
      const files = (r.files || []).slice(0, 10);
      const update = { imagesFolder: r.folder || null, imageFiles: files.map(f => ({ id: f.id, name: f.name })) };
      if (files.length) { update.images = files.map(f => P.driveImageUrl(f.id)); const pc = P.keepSrc({ ...it, images: update.images }, P.srcSig(it), P.liveChannels(brand)); if (pc) update.perChannel = pc; }
      await db.doc(`${B}/m/products/items/${it.id}`).set(update, { merge: true });
      out.push({ id: it.id, sku: it.sku, count: files.length, folder: r.folder || null });
    } catch (e) { out.push({ id: it.id, sku: it.sku, count: 0, error: e.message }); }
  }
  return out;
}
export async function uploadDriveImage(db, WS, brandId, id, fileName, data) {
  const B = `${WS}/brands/${brandId}`;
  const brand = (await db.doc(B).get()).data();
  const root = await imagesRoot(db, B, brand);
  if (!root) throw new Error('مفيش فولدر صور للبراند.');
  const [it] = await loadCatalog(db, B, [id]);
  if (!it) throw new Error('المنتج مش موجود.');
  const r = await driveCall(brandId, { action: 'driveUpload', root, sku: it.sku, name: it.name || '', fileName, data });
  if (!r?.ok) throw new Error(r?.error || 'الوسيط ماردّش');
  const url = P.driveImageUrl(r.file.id);
  const images = [...(it.images || []), url];
  const pc = P.keepSrc({ ...it, images }, P.srcSig(it), P.liveChannels(brand));
  await db.doc(`${B}/m/products/items/${id}`).set({ ...(pc ? { perChannel: pc } : {}), images, imagesFolder: r.folder || it.imagesFolder || null, imageFiles: [...(it.imageFiles || []), { id: r.file.id, name: r.file.name }] }, { merge: true });
  return { url, images, folder: r.folder || null };
}

// تعديل قايمة صور المنتج من غير ما نضيّع فرق المحتوى على المنصات
export async function setProductImages(db, WS, brandId, id, change, files = []) {
  const B = `${WS}/brands/${brandId}`, brand = (await db.doc(B).get()).data(), ref = db.doc(`${B}/m/products/items/${id}`);
  return db.runTransaction(async tx => {
    const it = (await tx.get(ref)).data(); if (!it || it.deleted) throw new Error('المنتج مش موجود.');
    const prev = it.images || [], images = change(prev), pc = P.keepSrc({ ...it, images }, P.srcSig(it), P.liveChannels(brand)), have = images.map(x => P.driveIdOf(typeof x === 'string' ? x : x?.url)).filter(Boolean);
    tx.set(ref, { ...(pc ? { perChannel: pc } : {}), images, ...(it.imageFiles || have.length ? { imageFiles: have.map(i => [...(it.imageFiles || []), ...files].find(f => f.id === i) || { id: i, name: '' }) } : {}) }, { merge: true });
    return { sku: it.sku || id, prev, images };
  });
}
// صور مهمة معتمدة ← فولدر المنتج على الدرايف وقايمة صوره. mode: add يزوّد، swap يبدّل. read(f) = محتوى الملف
export async function landProductImages(db, WS, brandId, id, files, mode, read) {
  const B = `${WS}/brands/${brandId}`, brand = (await db.doc(B).get()).data(), root = await imagesRoot(db, B, brand);
  const [it] = await loadCatalog(db, B, [id]); if (!it) throw new Error('المنتج مش موجود.');
  const added = [], up = []; let folder = null;
  for (const f of files) {
    if (!root) { added.push(f.url); continue; } // براند من غير فولدر صور: لينك المنصة نفسه
    if (f.size > 25 * 1024 * 1024) throw new Error(`«${f.name}» أكبر من 25 ميجا، صغّرها الأول.`);
    const r = await driveCall(brandId, { action: 'driveUpload', root, sku: it.sku, name: it.name || '', fileName: f.name, data: (await read(f).catch(e => { console.warn('land read', e.message); throw new Error(`مقدرناش نقرا «${f.name}» من المهمة. جرّب تاني.`); })).toString('base64') });
    if (!r?.ok) throw new Error(r?.error || 'الدرايف ماردّش، جرّب تاني.');
    added.push(P.driveImageUrl(r.file.id)); up.push({ id: r.file.id, name: r.file.name }); folder ||= r.folder || null;
  }
  const r = await setProductImages(db, WS, brandId, id, x => landImages(x, added, mode), up);
  if (folder) await db.doc(`${B}/m/products/items/${id}`).set({ imagesFolder: folder }, { merge: true });
  return { sku: r.sku, added, prev: mode === 'swap' ? r.prev : null };
}

// ملف Google Doc في فولدر المنتج (الوصف / السيو / جاهز للرفع). بيرجّع {url} أو بيرمي خطأ.
export async function writeDriveDoc(db, WS, brandId, it, title, html) {
  const B = `${WS}/brands/${brandId}`;
  const brand = (await db.doc(B).get()).data();
  const root = await imagesRoot(db, B, brand);
  if (!root) throw new Error('مفيش فولدر منتجات للبراند على الدرايف.');
  const r = await driveCall(brandId, { action: 'driveDoc', root, sku: it.sku || it.id, name: it.name || '', title, html });
  if (!r?.ok) throw new Error(r?.error || 'الوسيط ماردّش');
  return { url: r.url, folder: r.folder || null };
}
