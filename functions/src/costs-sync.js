// تكلفة المنتجات في جدول مركزي (brands/<b>/m/accounting/costs) لكل براند عليه متجر. المصادر بالترتيب:
// 1) تعديل المحاسب في المنصة (manual) 2) كتالوج المنتجات 3) نظام المنتجات القديم (productsCollection) 4) شيت التسعير 5) سعر التكلفة في سلة/ووكومرس.
// بتشتغل من زرار «حدّث» في الحسابات، ولوحدها كل 6 ساعات (syncCostsAuto). آخر نتيجة في m/accounting/config/costSync.
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore } from 'firebase-admin/firestore';
import * as acc from './accounting.js';
import { loadCatalog, pullChannel } from './products-sync.js';
import { resolveSecret } from './sync.js';
import { sallaGet } from './salla-http.js';
import { wooGet } from './woo-http.js';

const WS_PATH = 'workspaces/mahal';
export const costChannels = brand => (brand?.channels || []).filter(c => c.status === 'live' && c.secretKey && acc.productCostDoc[c.type]);

export async function syncBrandCosts(db, WS, brandId) {
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data();
  const cfg = brand?.modules?.accounting || {};
  const C = `${WS}/brands/${brandId}/m/accounting/costs`;
  const existing = new Map((await db.collection(C).get()).docs.map(d => [d.id, d.data()]));
  const out = { channels: {}, sheet: null, products: null, catalog: null, matched: 0 };

  // المصادر الخارجية بالكود
  const sheet = new Map();
  try {
    let n = 0;
    for (const it of await loadCatalog(db, `${WS}/brands/${brandId}`)) if (it.sku && it.cost != null && it.cost > 0) { sheet.set(String(it.sku).trim().toLowerCase(), { sku: it.sku, name: it.name, cost: it.cost, source: 'catalog' }); n++; }
    out.catalog = { rows: n, error: null };
  } catch (e) { out.catalog = { rows: 0, error: e.message }; }
  if (cfg.productsCollection) {
    try {
      const snap = await getFirestore().collection(String(cfg.productsCollection).trim()).get();
      const list = acc.productsCosts(snap.docs.map(d => ({ id: d.id, data: d.data() })), { skuField: cfg.productsSkuField || 'sku', costField: cfg.productsCostField || 'cost' });
      for (const x of list) if (!sheet.has(x.sku.toLowerCase())) sheet.set(x.sku.toLowerCase(), { ...x, source: 'products' });
      out.products = { rows: list.length, error: null };
    } catch (e) { out.products = { rows: 0, error: e.message }; }
  }
  if (cfg.pricingSheet) {
    try {
      const id = acc.sheetIdOf(cfg.pricingSheet);
      if (!id) throw new Error('لينك شيت التسعير غلط.');
      const rows = await readSheet(id, cfg.pricingTab);
      let n = 0;
      for (const x of acc.parsePricing(rows, { skuCol: cfg.pricingSkuCol, costCol: cfg.pricingCostCol, nameCol: cfg.pricingNameCol })) {
        n++; const k = x.sku.toLowerCase(); if (!sheet.has(k)) sheet.set(k, { ...x, source: 'sheet' });
      }
      out.sheet = { rows: n, error: null };
    } catch (e) { out.sheet = { rows: 0, error: e.message }; }
  }

  // المنتجات من المتاجر
  const seenSku = new Set(), writes = [];
  const add = d => {
    const key = String(d.sku || '').trim().toLowerCase(), ext = key ? sheet.get(key) : null;
    if (ext) { seenSku.add(key); out.matched++; }
    const m = acc.mergeCost(d, existing.get(d.id), ext);
    writes.push([d.id, { ...d, ...m, platformCost: d.cost }]);
    return m.cost;
  };
  for (const ch of costChannels(brand)) {
    let n = 0, withCost = 0, error = null;
    try {
      const s = await resolveSecret((await db.doc(`${WS}/secrets/${ch.secretKey}`).get()).data());
      for await (const page of productPages(ch.type, s)) for (const p of page) {
        n++; if (add(acc.productCostDoc[ch.type](p)) != null) withCost++;
        for (const v of p._variations || []) add(acc.variationCostDoc(v, p));
      }
    } catch (e) { error = e.message; }
    out.channels[ch.type] = { products: n, withCost, error };
  }
  // أكواد مش لاقيين منتجها في المتاجر (زي منتج متباع من أمازون): تتحط بالكود
  for (const [key, x] of sheet) {
    if (seenSku.has(key)) continue;
    const id = 'sku_' + key.replace(/[^a-z0-9_-]/gi, '_').slice(0, 80);
    const m = acc.mergeCost(null, existing.get(id), x);
    writes.push([id, { id, ref: null, channel: null, sku: x.sku, name: x.name || existing.get(id)?.name || x.sku, price: null, ...m }]);
  }
  // بنكتب اللي اتغيّر بس. تعديل المحاسب مابنكتبش فوقه.
  const now = new Date().toISOString();
  const changed = writes.map(([id, d]) => { if (d.source !== 'manual') return [id, d]; const { cost, source, ...rest } = d; return [id, rest]; })
    .filter(([id, d]) => { const o = existing.get(id); return !o || Object.keys(d).some(k => (o[k] ?? null) !== (d[k] ?? null)); });
  // منتج اتغيّر اسمه: القديم بيفضل متسجّل عشان الطلبات اللي جاية بالاسم بس تفضل لاقية تكلفتها
  for (const [id, d] of changed) { const names = acc.renamed(existing.get(id), d.name); if (names) d.oldNames = names; }
  for (let i = 0; i < changed.length; i += 400) {
    const batch = db.batch();
    for (const [id, d] of changed.slice(i, i + 400)) batch.set(db.doc(`${C}/${id}`), { ...d, syncedAt: now }, { merge: true });
    await batch.commit();
  }
  await db.doc(`${WS}/brands/${brandId}/m/accounting/config/costSync`).set({ at: now, ...out });
  return { ...out, brand, writes: writes.length, changed: changed.length };
}

// لوحدها كل 6 ساعات لكل براند عليه سلة أو ووكومرس. ووكومرس بيتسحب معاها لنسخة المنتجات كمان (سلة بتتسحب في pullSallaProducts).
export const syncCostsAuto = onSchedule({ region: 'europe-west1', schedule: 'every 6 hours', timeoutSeconds: 540, memory: '512MiB' }, async () => {
  const db = getFirestore('mahal');
  const brands = await db.collection(`${WS_PATH}/brands`).get();
  for (const b of brands.docs) {
    const chs = costChannels(b.data());
    if (!chs.length || b.data().archived) continue;
    if (chs.some(c => c.type === 'woocommerce')) await pullChannel(db, WS_PATH, b.id, 'woocommerce').catch(e => console.warn('syncCostsAuto pull', b.id, e.message));
    try { const r = await syncBrandCosts(db, WS_PATH, b.id); console.log('syncCostsAuto', b.id, JSON.stringify(r.channels), 'changed', r.changed); }
    catch (e) { console.warn('syncCostsAuto', b.id, e.message); }
  }
});

async function* productPages(type, s) {
  if (type === 'salla') {
    for (let page = 1; page <= 60; page++) {
      const r = await sallaGet(`https://api.salla.dev/admin/v2/products?per_page=50&page=${page}`, s.accessToken);
      if (r.status !== 200) throw new Error(`سلة ردت ${r.status}`);
      const list = r.body?.data || [];
      if (list.length) yield list;
      if (!list.length || page >= (r.body?.pagination?.totalPages || 1)) return;
    }
  } else if (type === 'woocommerce') {
    const H = { Authorization: 'Basic ' + Buffer.from(`${s.consumerKey}:${s.consumerSecret}`).toString('base64') };
    const api = `${s.url}/wp-json/wc/v3/products`;
    for (let page = 1; page <= 30; page++) {
      const { body: list, headers } = await wooGet(`${api}?per_page=100&page=${page}`, H);
      // الطلب بيتسجّل عليه رقم المقاس نفسه، فمحتاجين تكلفة كل مقاس
      for (const p of list) if (p.type === 'variable') p._variations = (await wooGet(`${api}/${p.id}/variations?per_page=100`, H)).body;
      if (list.length) yield list;
      if (!list.length || page >= (+headers.get('x-wp-totalpages') || 1)) return;
    }
  }
}

// قراية شيت جوجل بحساب السيرفر نفسه. الشيت لازم يتشارك «عرض» مع إيميل حساب السيرفر (بيظهر في القسم).
async function readSheet(id, tab) {
  const t = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token?scopes=https://www.googleapis.com/auth/spreadsheets.readonly',
    { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(10000) }).then(r => r.json());
  if (!t.access_token) throw new Error('مقدرتش آخد صلاحية قراية الشيت.');
  const range = encodeURIComponent(tab ? `'${String(tab).replace(/'/g, "''")}'` : 'A:ZZ');
  const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${id}/values/${range}?valueRenderOption=UNFORMATTED_VALUE`,
    { headers: { Authorization: 'Bearer ' + t.access_token }, signal: AbortSignal.timeout(30000) });
  const body = await r.json().catch(() => ({}));
  if (r.status === 403 || r.status === 404) throw new Error('السيرفر مش شايف الشيت: شاركه «عرض» مع ' + (await serverEmail()) + ' (' + (body.error?.message || r.status) + ').');
  if (!r.ok) throw new Error('جوجل شيت رد ' + r.status + ': ' + (body.error?.message || ''));
  return body.values || [];
}
export async function serverEmail() {
  try { return await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/email', { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(5000) }).then(r => r.text()); }
  catch { return 'حساب السيرفر'; }
}
