// عملاء API لمنصات البيع اللي مالهاش ربط بضغطة جاهز (ترينديول، نون) + أمازون SP-API.
// المفاتيح بتيجي من secrets على السيرفر بس، ومابترجعش للمتصفح.
import { createSign, randomUUID } from 'node:crypto';
import { gunzipSync } from 'node:zlib';

const UA = 'MahalComp/1.0';
const fail = msg => { const e = new Error(msg); e.userMessage = msg; throw e; };
async function call(url, opts = {}) {
  let r;
  try { r = await fetch(url, { ...opts, signal: AbortSignal.timeout(30000) }); }
  catch (e) { throw new Error('مقدرتش أوصل للمنصة: ' + (e.cause?.code || e.message)); }
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  return { status: r.status, headers: r.headers, body };
}

// ─── ترينديول ───
// Basic auth بـ API Key/Secret، وUser-Agent إجباري «<sellerId> - SelfIntegration»، وstoreFrontCode للخليج (SA/AE/KW).
export const TRENDYOL_BASE = 'https://apigw.trendyol.com/integration';
export function trendyolHeaders(s) {
  return {
    Authorization: 'Basic ' + Buffer.from(`${s.apiKey}:${s.apiSecret}`).toString('base64'),
    'User-Agent': `${s.sellerId} - SelfIntegration`,
    ...(s.storeFront ? { storeFrontCode: s.storeFront } : {}),
    Accept: 'application/json',
  };
}
export async function trendyolOrders(s, { start, end, page = 0, size = 200 }) {
  const q = new URLSearchParams({ startDate: String(start), endDate: String(end), page: String(page), size: String(size),
    orderByField: 'PackageLastModifiedDate', orderByDirection: 'ASC' });
  const r = await call(`${TRENDYOL_BASE}/order/sellers/${s.sellerId}/v2/orders?${q}`, { headers: trendyolHeaders(s) });
  if (r.status === 401) fail('ترينديول رفضت المفاتيح (API Key أو Secret غلط، أو Seller ID مش بتاعهم).');
  if (r.status === 403) fail('ترينديول قفلت الطلب (403). اتأكد من Seller ID وإن الحساب حساب البائع الرئيسي.');
  if (r.status !== 200) fail(`ترينديول ردت بخطأ (${r.status}): ${String(r.body?.errors?.[0]?.message || r.body?.message || '').slice(0, 150)}`);
  return r.body;
}

// ─── نون ───
// ملف مفاتيح JSON (key_id + private_key + project_code) ← JWT RS256 ← login ← كوكي جلسة.
export const NOON_BASE = 'https://noon-api-gateway.noon.partners';
export function parseNoonKey(raw) {
  let k = raw;
  if (typeof raw === 'string') { try { k = JSON.parse(raw); } catch { fail('ملف مفاتيح نون لازم يتلزق زي ما هو (JSON).'); } }
  const out = { keyId: k.key_id || k.keyId, privateKey: k.private_key || k.privateKey, projectCode: k.project_code || k.projectCode };
  if (!out.keyId || !out.privateKey || !out.projectCode) fail('ملف نون ناقص: لازم يكون فيه key_id و private_key و project_code.');
  return out;
}
export function noonJwt(k, now = Date.now()) {
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b64({ alg: 'RS256', typ: 'JWT' });
  const body = b64({ sub: k.keyId, iat: Math.floor(now / 1000), jti: randomUUID() });
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(k.privateKey.replace(/\\n/g, '\n'), 'base64url');
  return `${head}.${body}.${sig}`;
}
export async function noonSession(k) {
  const r = await call(`${NOON_BASE}/identity/public/v1/api/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
    body: JSON.stringify({ token: noonJwt(k), default_project_code: k.projectCode }),
  });
  if (r.status === 401 || r.status === 403) fail('نون رفضت ملف المفاتيح. اعمل API user جديد ونزّل ملف جديد.');
  if (r.status >= 300) fail(`نون ردت بخطأ وقت الدخول (${r.status}): ${String(r.body?.message || '').slice(0, 150)}`);
  const cookie = (r.headers.getSetCookie?.() || [r.headers.get('set-cookie')]).filter(Boolean).map(c => c.split(';')[0]).join('; ');
  if (!cookie) fail('نون مارجّعتش جلسة دخول.');
  // نون بتطلب X-Project (كود المشروع) في كل طلب بعد الدخول (الكتالوج بيرفض من غيره)
  const hd = { Cookie: cookie, 'User-Agent': UA, 'X-Project': k.projectCode };
  return { cookie, get: (p) => call(NOON_BASE + p, { headers: hd }),
    post: (p, b) => call(NOON_BASE + p, { method: 'POST', headers: { ...hd, 'Content-Type': 'application/json' }, body: JSON.stringify(b) }) };
}

// ─── أمازون SP-API ───
// تطبيق خاص (Private developer): أمازون مابتدّيش صفحة موافقة للتطبيقات الخاصة، فالبائع بيعمل «Authorize»
// لنفسه من Solution Provider Portal وبياخد Refresh token، وبيلزقه مع Client ID/Secret مرة واحدة.
export const AMAZON = {
  appId: 'amzn1.sp.solution.c1c96dda-29d2-4dc9-b1b5-7083116e9d8d', // «Mahal Comp»
  endpoint: 'https://sellingpartnerapi-eu.amazon.com', // السعودية والإمارات ومصر في منطقة أوروبا
  marketplaces: { SA: 'A17E79C6D8DWNP', AE: 'A2VIGQ35RCS4UG', EG: 'ARBP9OOSHTCHU' },
};
async function lwa(params) {
  const r = await call('https://api.amazon.com/auth/o2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params) });
  if (r.status !== 200) fail('أمازون رفضت: ' + String(r.body?.error_description || r.body?.error || r.status).slice(0, 200));
  return r.body;
}
export async function amazonAccess(s, app) {
  if (s.accessToken && s.expiresAt > Date.now()) return s.accessToken;
  const b = await lwa({ grant_type: 'refresh_token', refresh_token: s.refreshToken, client_id: app.clientId, client_secret: app.clientSecret });
  s.accessToken = b.access_token; s.expiresAt = Date.now() + (b.expires_in || 3600) * 1000 - 60e3;
  return s.accessToken;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
// GET على SP-API مع إعادة المحاولة لو أمازون قالت «براحة» (429)
export async function spGet(s, app, path, q = {}) {
  for (let i = 0; i < 4; i++) {
    const token = await amazonAccess(s, app);
    const r = await call(`${AMAZON.endpoint}${path}?${new URLSearchParams(q)}`, { headers: { 'x-amz-access-token': token, 'User-Agent': UA, Accept: 'application/json' } });
    if (r.status === 429) { await sleep(2000 * (i + 1)); continue; }
    if (r.status === 403) fail('أمازون رفضت الطلب (403): ' + String(r.body?.errors?.[0]?.message || '').slice(0, 150));
    if (r.status !== 200) fail(`أمازون ردت بخطأ (${r.status}): ${String(r.body?.errors?.[0]?.message || '').slice(0, 150)}`);
    return r.body.payload ?? r.body;
  }
  fail('أمازون بتقول «براحة» (429). هيكمّل في السحب الجاي.');
}

// POST على SP-API (تأكيد الشحن): أمازون بترد 204 من غير body لما تنجح
export async function spPost(s, app, path, body) {
  for (let i = 0; i < 4; i++) {
    const token = await amazonAccess(s, app);
    const r = await call(`${AMAZON.endpoint}${path}`, { method: 'POST', headers: { 'x-amz-access-token': token, 'User-Agent': UA, Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (r.status === 429) { await sleep(2000 * (i + 1)); continue; }
    if (r.status >= 200 && r.status < 300) return r.body || {};
    const msg = String(r.body?.errors?.map(e => [e.message, e.details].filter(Boolean).join(' ')).join(' | ') || r.body || '').slice(0, 220);
    if (r.status === 403) fail('أمازون رفضت تأكيد الشحن (403): غالبًا تطبيق SP-API ناقصه صلاحية «Inventory and Order Tracking». ' + msg);
    fail(`أمازون رفضت تأكيد الشحن (${r.status}): ${msg}`);
  }
  fail('أمازون بتقول «براحة» (429). جرّب تأكيد الشحن كمان شوية.');
}
// أي طلب على SP-API (PATCH/PUT/POST/GET) بنفس إعادة المحاولة. بيرجّع الرد كامل والغلطة برسالة أمازون.
export async function spCall(s, app, method, path, q = null, body = null, what = 'الطلب') {
  for (let i = 0; i < 4; i++) {
    const token = await amazonAccess(s, app);
    const url = `${AMAZON.endpoint}${path}${q ? '?' + new URLSearchParams(q) : ''}`;
    const r = await call(url, { method, headers: { 'x-amz-access-token': token, 'User-Agent': UA, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (r.status === 429) { await sleep(2000 * (i + 1)); continue; }
    if (r.status >= 200 && r.status < 300) return r.body || {};
    const msg = String(r.body?.errors?.map(e => [e.message, e.details].filter(Boolean).join(' ')).join(' | ') || r.body || '').slice(0, 220);
    if (r.status === 403) fail(`أمازون رفضت ${what} (403): غالبًا تطبيق SP-API ناقصه صلاحية (Product Listing / Pricing / Amazon Fulfillment). ${msg}`);
    fail(`أمازون رفضت ${what} (${r.status}): ${msg}`);
  }
  fail('أمازون بتقول «براحة» (429). هيكمّل في المرة الجاية.');
}
const amazonMarket = s => AMAZON.marketplaces[(s.marketplaces || ['SA'])[0]] || AMAZON.marketplaces.SA;
export const AMAZON_CURRENCY = { SA: 'SAR', AE: 'AED', EG: 'EGP' };

// منتجات أمازون: تقرير «كل منتجاتي» (Reports API 2021-06-30). أمازون بتجهزه في دقيقة أو اتنين، والملف ممكن يبقى مضغوط.
export const AMAZON_LISTINGS_REPORT = 'GET_MERCHANT_LISTINGS_ALL_DATA';
export async function amazonListingsTsv(s, deadline = Date.now() + 200e3) {
  const R = '/reports/2021-06-30';
  const { reportId } = await spCall(s, s, 'POST', `${R}/reports`, null, { reportType: AMAZON_LISTINGS_REPORT, marketplaceIds: [amazonMarket(s)] }, 'طلب تقرير المنتجات');
  if (!reportId) fail('أمازون مارجّعتش رقم التقرير.');
  let rep;
  for (;;) {
    await sleep(8000);
    rep = await spCall(s, s, 'GET', `${R}/reports/${reportId}`, null, null, 'حالة تقرير المنتجات');
    if (rep.processingStatus === 'DONE') break;
    if (['CANCELLED', 'FATAL'].includes(rep.processingStatus)) {
      if (rep.processingStatus === 'CANCELLED') return ''; // أمازون بتلغيه لو مفيش منتجات
      fail('أمازون فشلت تعمل تقرير المنتجات.');
    }
    if (Date.now() > deadline) fail('تقرير منتجات أمازون لسه بيتجهز. جرّب السحب كمان دقيقتين.');
  }
  const doc = await spCall(s, s, 'GET', `${R}/documents/${rep.reportDocumentId}`, null, null, 'ملف تقرير المنتجات');
  let res;
  try { res = await fetch(doc.url, { signal: AbortSignal.timeout(60000) }); } catch (e) { fail('مقدرتش أنزّل ملف تقرير أمازون: ' + (e.cause?.code || e.message)); }
  if (!res.ok) fail(`ملف تقرير أمازون رد ${res.status}`);
  let buf = Buffer.from(await res.arrayBuffer());
  if (String(doc.compressionAlgorithm || '').toUpperCase() === 'GZIP') buf = gunzipSync(buf);
  return new TextDecoder('utf-8').decode(buf);
}
// التقرير بالتاب (TSV): أول سطر أسامي الأعمدة
export function parseTsv(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim() !== '');
  const head = (lines.shift() || '').split('\t').map(h => h.trim().toLowerCase());
  return lines.map(l => { const c = l.split('\t'); return Object.fromEntries(head.map((h, i) => [h, (c[i] ?? '').trim()])); });
}
// مخزون FBA (في مخازن أمازون): الكود ← الكمية الجاهزة للبيع
export async function amazonFbaStock(s) {
  const out = new Map();
  const mk = amazonMarket(s);
  let next = null;
  for (let i = 0; i < 50; i++) {
    const q = { granularityType: 'Marketplace', granularityId: mk, marketplaceIds: mk, details: 'true', ...(next ? { nextToken: next } : {}) };
    const b = await spCall(s, s, 'GET', '/fba/inventory/v1/summaries', q, null, 'مخزون FBA');
    for (const x of b.payload?.inventorySummaries || []) if (x.sellerSku) out.set(String(x.sellerSku), Number(x.inventoryDetails?.fulfillableQuantity ?? x.totalQuantity ?? 0));
    next = b.pagination?.nextToken || null;
    if (!next) break;
  }
  return out;
}
// منتج واحد من Listings Items API (2021-08-01) في شكل صف التقرير، عشان fromChannel.amazon يقراه
export async function amazonListing(s, sellerId, sku) {
  const b = await spCall(s, s, 'GET', `/listings/2021-08-01/items/${encodeURIComponent(sellerId)}/${encodeURIComponent(sku)}`,
    { marketplaceIds: amazonMarket(s), includedData: 'summaries,offers,fulfillmentAvailability' }, null, 'قراية المنتج');
  const sm = (b.summaries || [])[0] || {}, of = (b.offers || []).find(o => o.offerType === 'B2C') || (b.offers || [])[0] || {}, fa = (b.fulfillmentAvailability || [])[0] || {};
  return { 'seller-sku': b.sku || sku, 'item-name': sm.itemName || '', price: of.price?.amount ?? '', quantity: fa.quantity ?? '', asin1: sm.asin || '',
    'image-url': sm.mainImage?.link || '', status: (sm.status || []).includes('BUYABLE') ? 'Active' : 'Inactive', 'fulfillment-channel': fa.fulfillmentChannelCode || 'DEFAULT' };
}
// تحديث السعر والكمية لمنتج موجود (patchListingsItem). أمازون بترد ACCEPTED وبتطبّق خلال دقايق.
export function amazonOfferPatches({ price, quantity }, marketplaceId, currency) {
  const out = [];
  if (price != null) out.push({ op: 'merge', path: '/attributes/purchasable_offer', value: [{ marketplace_id: marketplaceId, currency, audience: 'ALL', our_price: [{ schedule: [{ value_with_tax: +price }] }] }] });
  if (quantity != null) out.push({ op: 'replace', path: '/attributes/fulfillment_availability', value: [{ fulfillment_channel_code: 'DEFAULT', quantity: Math.max(0, Math.round(+quantity)) }] });
  return out;
}
export async function amazonPatchOffer(s, sellerId, sku, payload) {
  const mk = amazonMarket(s), cur = AMAZON_CURRENCY[(s.marketplaces || ['SA'])[0]] || 'SAR';
  const patches = amazonOfferPatches(payload, mk, cur);
  if (!patches.length) return { status: 'SKIPPED' };
  const b = await spCall(s, s, 'PATCH', `/listings/2021-08-01/items/${encodeURIComponent(sellerId)}/${encodeURIComponent(sku)}`, { marketplaceIds: mk },
    { productType: 'PRODUCT', patches }, 'تحديث المنتج');
  const errs = (b.issues || []).filter(x => x.severity === 'ERROR');
  if (b.status === 'INVALID' || errs.length) fail('أمازون رفضت التحديث: ' + errs.map(x => x.message).join(' | ').slice(0, 220));
  return b;
}

// جسم confirmShipment (Orders v0): كل منتجات الطلب في طرد واحد برقم تتبع الناقل.
// أرامكس مش مضمونة في قايمة CarrierCode بتاعة أمازون، فبنبعت Other + الاسم (أمازون بتقبل ده في كل الأسواق).
export function amazonShipmentBody({ marketplaceId, items, tracking, carrier = 'Aramex', method = 'Standard', shipDate = new Date() }) {
  const list = (items || []).filter(i => i.OrderItemId && Number(i.QuantityOrdered) - Number(i.QuantityShipped || 0) > 0)
    .map(i => ({ orderItemId: String(i.OrderItemId), quantity: Number(i.QuantityOrdered) - Number(i.QuantityShipped || 0) }));
  if (!list.length) fail('مفيش منتجات في الطلب لسه ماتشحنتش (يمكن اتأكد قبل كده).');
  if (!tracking) fail('ناقص رقم التتبع');
  return { marketplaceId, packageDetail: { packageReferenceId: '1', carrierCode: 'Other', carrierName: carrier, shippingMethod: method,
    trackingNumber: String(tracking), shipDate: new Date(shipDate).toISOString(), orderItems: list } };
}

// نون FBN (نون هي اللي بتشحن): مافيش قايمة طلبات في الـ API، فبنطلب تقرير الطلبات (Impex) ونستنى الملف.
// نون بتسمح بحوالي 20 تقرير كل نص ساعة، فبنطلب تقرير واحد في كل سحب.
export const NOON_ORDERS_EXPORT = 'noon_noonoms_ordersexport';
// وقت الربط: نتأكد إن الحساب يقدر يطلب تقرير الطلبات (FBN) قبل ما نقول «اتربط»
export async function noonCanExportOrders(ses) {
  const r = await ses.get('/impex/v1/export/category/list');
  if (r.status === 403) fail('مستخدم الـ API في نون مالوش صلاحية التقارير. من User Access ← Manage Role ادّيله Project Viewer على الأقل.');
  if (r.status !== 200) return null; // مش هنوقف الربط عشان قايمة التقارير بس
  const list = r.body?.export_categories || r.body?.categories || [];
  return list.some(c => (c.export_category_code || c.code) === NOON_ORDERS_EXPORT);
}
// تقرير من نون (Impex): نطلبه ونستنى الملف. params حسب نوع التقرير.
export async function noonExportCsv(ses, code, params, deadline) {
  const c = await ses.post('/impex/v1/export/create', { export_category_code: code, params });
  if (c.status === 403) throw new Error('مستخدم الـ API في نون مالوش صلاحية التقارير (User Access ← Manage Role).');
  if (c.status !== 200 || !c.body?.export_code) throw new Error(`نون رفضت طلب التقرير ${code} (${c.status}): ${String(c.body?.error?.message || c.body?.message || JSON.stringify(c.body)).slice(0, 160)}`);
  const exportCode = c.body.export_code;
  while (Date.now() < deadline) {
    await new Promise(r => setTimeout(r, 4000));
    const st = await ses.post('/impex/v1/export/status', { export_code: exportCode });
    const s = String(st.body?.export_status || st.body?.status || '').toUpperCase();
    if (['RUNNING', 'QUEUED', 'PENDING', 'REQUESTED', 'EXPORTING', 'IN_PROGRESS', ''].includes(s)) continue;
    if (!['COMPLETE', 'COMPLETED', 'SUCCESS', 'PROCESSED', 'DONE'].includes(s) || !st.body?.download_url) throw new Error(`تقرير نون ماكملش (${s})`);
    const r = await fetch(st.body.download_url, { signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw new Error(`تنزيل تقرير نون فشل (${r.status})`);
    return await r.text();
  }
  throw new Error('تقرير نون اتأخر، جرّب تاني كمان شوية');
}
export async function noonOrdersCsv(ses, from, to, deadline) {
  const day = d => d.toISOString().slice(0, 10);
  return noonExportCsv(ses, NOON_ORDERS_EXPORT, { from_date: day(from), to_date: day(to) }, deadline);
}
// تقرير الكتالوج (المنتجات بأسعارها ومخزونها). بنملا params من وصف التقرير نفسه: الدولة بس.
export const NOON_CATALOG_EXPORT = 'noon_catalog_catalogexport';
export function noonCatalogParams(spec, country = 'sa') {
  const keys = Object.keys(spec && typeof spec === 'object' && !Array.isArray(spec) ? spec : {});
  const out = {};
  for (const k of keys) if (/country/i.test(k)) out[k] = String(country).toLowerCase();
  if (!keys.length) out.country_code = String(country).toLowerCase();
  return out;
}
export async function noonCatalogCsv(ses, country, deadline) {
  const r = await ses.get('/impex/v1/export/category/list');
  const list = r.status === 200 ? (r.body?.export_categories || r.body?.categories || []) : [];
  const cat = list.find(c => (c.export_category_code || c.code) === NOON_CATALOG_EXPORT);
  if (r.status === 200 && list.length && !cat) throw new Error('تقرير الكتالوج مش متاح في حساب نون ده.');
  return noonExportCsv(ses, NOON_CATALOG_EXPORT, noonCatalogParams(cat?.params, country), deadline);
}

// ─── منتجات ترينديول ───
// المنتجات المعتمدة (v2): كل محتوى جواه variants (باركود، مخزون، سعر). أقصى 100 في الصفحة.
export async function trendyolProducts(s, page = 0, size = 100) {
  const q = new URLSearchParams({ page: String(page), size: String(size) });
  const r = await call(`${TRENDYOL_BASE}/product/sellers/${s.sellerId}/products/approved?${q}`, { headers: { ...trendyolHeaders(s), 'Accept-Language': 'ar' } });
  if (r.status === 401) fail('ترينديول رفضت المفاتيح.');
  if (r.status !== 200) fail(`ترينديول ردت بخطأ في المنتجات (${r.status}): ${String(r.body?.errors?.[0]?.message || r.body?.message || '').slice(0, 150)}`);
  return r.body;
}
export async function trendyolProduct(s, barcode) {
  const q = new URLSearchParams({ barcode: String(barcode), page: '0', size: '1' });
  const r = await call(`${TRENDYOL_BASE}/product/sellers/${s.sellerId}/products/approved?${q}`, { headers: { ...trendyolHeaders(s), 'Accept-Language': 'ar' } });
  const c = r.status === 200 ? (r.body?.content || [])[0] : null;
  const v = c?.variants?.find(x => String(x.barcode) === String(barcode));
  return c && v ? { ...c, _v: v } : null;
}
// تحديث السعر والمخزون (طابور عند ترينديول): بنستنى نتيجة الدفعة لحد 20 ثانية
export async function trendyolPriceStock(s, items) {
  const r = await call(`${TRENDYOL_BASE}/inventory/sellers/${s.sellerId}/products/price-and-inventory`, {
    method: 'POST', headers: { ...trendyolHeaders(s), 'Content-Type': 'application/json' }, body: JSON.stringify({ items }),
  });
  if (r.status === 401 || r.status === 403) fail('ترينديول رفضت التحديث (المفاتيح أو الصلاحية).');
  if (r.status >= 300 || !r.body?.batchRequestId) fail(`ترينديول رفضت التحديث (${r.status}): ${String(r.body?.errors?.[0]?.message || r.body?.message || '').slice(0, 150)}`);
  const id = r.body.batchRequestId;
  for (let i = 0; i < 5; i++) {
    await new Promise(res => setTimeout(res, 4000));
    const b = await call(`${TRENDYOL_BASE}/product/sellers/${s.sellerId}/products/batch-requests/${id}`, { headers: trendyolHeaders(s) });
    if (b.status !== 200) continue;
    const bad = (b.body?.items || []).filter(x => String(x.status).toUpperCase() === 'FAILED');
    if (bad.length) fail('ترينديول رفضت: ' + bad.map(x => [].concat(x.failureReasons || []).join(' ')).join(' | ').slice(0, 200));
    if (String(b.body?.status).toUpperCase() === 'COMPLETED') return { batchRequestId: id, done: true };
  }
  return { batchRequestId: id, done: false };
}

// CSV بسيط (فيه علامات تنصيص وفواصل جوه الخانات)
export function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  const t = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(v => v !== '')) rows.push(row); row = []; }
    else cell += ch;
  }
  row.push(cell); if (row.some(v => v !== '')) rows.push(row);
  const head = (rows.shift() || []).map(h => h.trim().toLowerCase());
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}
