// شركات الشحن اللي شغالة على نظام Logestechs (زي سحاب): إنشاء شحنة على حساب البراند وملف البوليصة.
// نفس الـ API اللي إضافة Logestechs للمتاجر بتستخدمه. البيانات لكل براند في secrets/<brand>_logestechs: apiKey, companyId, companyName, phone, sender, business.
// عنوان الشحن «من» هو عنوان الحساب نفسه عند الشركة. قايمة المدن كبيرة ومالهاش «هات الكل»، فالمدينة بتتأكد بالبحث باسمها.
import { cityNames } from './channel-issue-model.js';

const BASE = 'https://apisv5.logestechs.com/api/', WOO = 'secure/ecommerce/woocommerce/';
const fail = (msg, x = {}) => { throw Object.assign(new Error(msg), { userMessage: msg }, x); };
const S = v => String(v ?? '').trim();
// اسم الشركة زي ما الفريق بيقوله: الحساب بيرجّعه أحيانًا بالإنجليزي
export const courierName = s => { const n = S(s?.companyName); return !n || /sahab|سحاب/i.test(n) ? 'سحاب' : n; };

async function call(s, method, path, body = null, { create = false } = {}) {
  const who = courierName(s);
  let r, text;
  try {
    r = await fetch(BASE + path, { method, headers: { 'Content-Type': 'application/json', Accept: 'application/json', LanguageCode: 'ar', 'X-API-Key': s.apiKey, ...(s.companyId ? { 'company-id': String(s.companyId) } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(45000) });
    text = await r.text();
  } catch (e) { fail(`مقدرتش أوصل لـ${who}: ${e.message || e}`, { unknown: create }); } // ممكن يكون الطلب وصل
  let j = null; try { j = JSON.parse(text); } catch { /* مش JSON */ }
  if (r.ok && j && !j.error) return j;
  if (r.status === 401 || r.status === 403) fail(`${who} رفضت المفتاح (${r.status}). هات مفتاح ووكومرس من لوحة الشركة وحطه تاني في «القنوات والربط».`);
  const why = S(typeof j?.error === 'string' ? j.error : j?.error?.message || j?.message || j?.errors?.[0]?.message).slice(0, 240);
  // خطأ من عندهم وقت الإنشاء: مش مضمون إن الشحنة ماتعملتش
  fail(why ? `${who} رفضت: ${why}` : `${who} ردت بخطأ ${r.status}`, { unknown: create && (r.status >= 500 || (r.ok && !j)) });
}

// اختبار الربط: بيانات الحساب بنفس المفتاح
export async function logestechsTest(key) {
  const apiKey = S(key);
  if (!apiKey) fail('محتاج المفتاح من لوحة شركة الشحن.');
  const j = await call({ apiKey }, 'GET', WOO + 'company'), d = j.data || j, c = d.company || d, u = d.customer || {};
  const first = (...v) => S(v.find(x => S(x)));
  const s = { apiKey, companyId: first(c.id, c.companyId, c.company_id, d.companyId, d.company_id), companyName: first(c.name, c.companyName, d.companyName, d.company_name),
    phone: first(u.phone, d.customerPhone, d.customer_phone), sender: first(u.name, d.customerName, d.customer_name), business: first(u.businessName, d.businessName, u.name, d.customerName, d.customer_name),
    currency: first(d.currency, c.currency) };
  if (!s.companyId) fail('المفتاح اتقبل بس الشركة مارجعتش رقم الحساب. ابعت لدعم الشركة إن مفتاح ووكومرس محتاج يتفعّل على حسابك.');
  return s;
}

const norm = v => S(v).toLowerCase().replace(/\s+/g, ' ').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
// المدينة عند الشركة: مطابقة كاملة بالاسم اللي في الطلب أو أسماءها المعروفة، ومفيش تخمين. مش موجودة = near فيها أقرب أسماء
export async function logestechsCity(s, city) {
  const near = [];
  for (const q of cityNames(city)) {
    const j = await call(s, 'GET', `addresses/cities?search=${encodeURIComponent(q)}`), list = Array.isArray(j) ? j : j.data || [];
    const hit = list.find(x => [x.name, x.arabicName].some(n => norm(n) === norm(q)));
    if (hit) return { cityId: hit.cityId ?? hit.city_id ?? hit.id, regionId: hit.regionId ?? hit.region_id ?? null, villageId: hit.villageId ?? null, name: S(hit.arabicName || hit.name) };
    near.push(...list.map(x => S(x.arabicName || x.name)));
  }
  return { near: [...new Set(near)].filter(Boolean).slice(0, 6) };
}
export const cityError = (s, city, near = []) => `${courierName(s)} مش لاقية مدينة «${city}»` + (near.length ? `. أقرب أسماء عندها: ${near.join('، ')}` : '. اكتبها باسم تاني زي ما الشركة كاتباها');

export function shipBody(s, { ref, to, city, items, pieces = 1, weight = 0.5, desc = '', cod = 0 }) {
  const n = items.reduce((t, i) => t + (i.qty || 1), 0) || 1, { cityId, regionId, villageId } = city;
  return { pkg: { receiverName: to.name, receiverPhone: to.phone, receiverPhone2: '', cod: Number(cod) || 0, notes: '', serviceType: 'STANDARD', shipmentType: Number(cod) > 0 ? 'COD' : 'REGULAR', quantity: pieces,
    description: desc.slice(0, 2048), supplierInvoice: String(ref), senderPhone: s.phone || '', senderName: s.sender || '', businessSenderName: s.business || s.sender || '',
    items: items.map(i => ({ externalId: String(i.productRef || i.sku || ''), name: i.name || i.sku || '', price: Number(i.price) || 0, weight: +(weight / n).toFixed(3), quantity: i.qty || 1, sku: i.sku || '' })) },
  pkgUnitType: 'METRIC', destinationAddress: { addressLine1: to.line, cityId, regionId, ...(villageId ? { villageId } : {}) } };
}

export async function logestechsCreate(s, x) {
  const j = await call(s, 'POST', WOO + 'ship/request', shipBody(s, x), { create: true }), d = j.data && typeof j.data === 'object' ? j.data : j;
  const awb = S(d.barcode || d.pkgBarcode);
  // اتقبلت من غير رقم: ممكن تكون اتعملت، فمانعيدش على طول
  if (!awb) fail(`${courierName(s)} قبلت الطلب بس مارجعتش رقم بوليصة`, { unknown: true });
  return { awb, id: d.id ?? null, status: S(d.status), labelUrl: await logestechsLabel(s, awb).catch(() => null) };
}

// رابط ملف البوليصة (بيتطلب من جديد وقت الطباعة، لأن الرابط ممكن ينتهي)
export async function logestechsLabel(s, awb) {
  const j = await call(s, 'POST', `guests/${encodeURIComponent(s.companyId)}/packages/pdf`, { barcodes: [String(awb)] });
  const u = S(j.url || j.pdfUrl || j.pdf_url || j.fileUrl || j.data?.url);
  return /^https:\/\//.test(u) ? u : null;
}

// ===== إضافة الشركة على المتجر نفسه: نفس الطلب مايتبعتش مرتين (مرة من المتجر ومرة من هنا) =====
const DEAD = ['CANCELLED', 'ARCHIVED'];
// اللي الإضافة سجلته على الطلب: null = لسه، وإلا { awb } (فاضي = اتبعت من غير رقم)
export function storeShipment(meta) {
  const m = Object.fromEntries((meta || []).map(x => [x.key, x.value])), st = S(m._logestechs_order_status), awb = S(m._logestechs_order_barcode).replace(/^#/, '');
  return (st || awb) && !DEAD.includes(st) ? { awb } : null;
}
// بنسجّل البوليصة على طلب المتجر بنفس خانات الإضافة، فالإضافة ترفض تبعته تاني
export const storeMeta = (s, r) => Object.entries({ order_barcode: r.awb, order_id: r.id ?? '', order_status: r.status || 'PENDING_CUSTOMER_CARE_APPROVAL', shipment_status: r.status || 'PENDING_CUSTOMER_CARE_APPROVAL', order_type: 'LAST_MILE', company_name: s.companyName || courierName(s), api_company_id: s.companyId, codes_split: '1' })
  .map(([k, v]) => ({ key: '_logestechs_' + k, value: String(v) }));
