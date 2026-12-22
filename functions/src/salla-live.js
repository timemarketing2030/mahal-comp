// طلب سلة الواحد من سلة نفسها ← الطلب الموحّد، بطريقة واحدة لكل المصادر (السحب السريع، تنبيه سلة).
// التنبيه نفسه مابنعتمدش على محتواه: بناخد منه رقم الطلب بس، ونسأل سلة عن حالته دلوقتي. فلو اتنين وصلوا بترتيب مقلوب النتيجة صح.
import { timingSafeEqual } from 'node:crypto';
import { normalizeSallaOrder } from './normalize/salla.js';
import { transactionsFor } from './normalize/order.js';

const API = 'https://api.salla.dev/admin/v2/';

// التنبيه ده عن إيه؟ {kind: authorize | order | other, orderId}
export function sallaEvent(body = {}) {
  const ev = String(body.event || ''), d = body.data || {};
  if (ev === 'app.store.authorize') return { kind: 'authorize', orderId: null };
  // order.status.updated: رقم الطلب جوه data.order (وdata.id رقم الحركة)، وshipment.*: في data.order_id
  const id = d.order?.id ?? d.order_id ?? (/^order\./.test(ev) && !/^order\.status\./.test(ev) ? d.id : null);
  if (/^(order|shipment)\./.test(ev) && /^\d+$/.test(String(id ?? ''))) return { kind: 'order', orderId: String(id) };
  return { kind: 'other', orderId: null };
}

// get(url) ← {status, body}. row = سطر الطلب من القايمة لو معانا (فيه المنتجات اللي التفاصيل مابتجيبهاش).
export async function fetchSallaOrder(get, id, row = null) {
  const [r, s, it] = await Promise.all([get(`${API}orders/${id}`), get(`${API}orders/${id}/shipments`).catch(() => null),
    row?.items?.length ? null : get(`${API}orders/items?order_id=${id}`).catch(() => null)]);
  if (r.status === 404) return null;
  if (r.status !== 200 || !r.body?.data) throw new Error('HTTP ' + r.status);
  const det = r.body.data;
  if (!det.items?.length) det.items = row?.items?.length ? row.items : (it?.status === 200 && it.body?.data) || [];
  // شركة الشحن ورقم البوليصة والعنوان مش في التفاصيل، بييجوا من شحنة الطلب
  if (s?.status === 200 && Array.isArray(s.body?.data) && s.body.data.length) det.shipments = s.body.data;
  return det;
}

export async function saveSallaOrder(db, WS, brandId, ch, det, batch) {
  const n = await normalizeSallaOrder(det, { brandId, metaMap: ch?.metaMap || {} });
  n.syncedAt = new Date().toISOString();
  if (!n.items.length) delete n.items; // سلة ماردّتش بالمنتجات: مانمسحش اللي عندنا
  batch.set(db.doc(`${WS}/brands/${brandId}/orders/${n.id}`), n, { merge: true });
  for (const t of transactionsFor({ items: [], ...n })) batch.set(db.doc(`${WS}/brands/${brandId}/transactions/${t.id}`), t, { merge: true });
  return n;
}

// سلة بتأكد نفسها بطريقتين حسب إعداد التطبيق: توقيع للرسالة، أو نفس السر في Authorization (strategy = Token)
export function sallaVerified(get, s, sig) {
  if (!s?.webhookSecret) return false;
  if (sig(get('x-salla-signature'))) return true;
  if (!/^token$/i.test(get('x-salla-security-strategy') || '')) return false;
  const a = Buffer.from(String(get('authorization') || '').replace(/^Bearer\s+/i, '')), b = Buffer.from(String(s.webhookSecret));
  return a.length === b.length && timingSafeEqual(a, b);
}

// نسخة من التنبيه للوحة القديمة طول ما هي لسه شغالة، بالحرف زي ما سلة بعتته. فشلها مابيأثرش على المنصة.
export async function forwardHook(url, rawBody, headers = {}) {
  if (!url) return null;
  try {
    const r = await fetch(url, { method: 'POST', redirect: 'follow', signal: AbortSignal.timeout(25000), body: rawBody,
      headers: { 'Content-Type': 'application/json', ...headers } });
    return r.ok ? { ok: true } : { ok: false, error: 'HTTP ' + r.status };
  } catch (e) { return { ok: false, error: e.name === 'TimeoutError' ? 'اتأخرت في الرد' : 'مفيش رد' }; } // رسالة الخطأ ممكن يبقى فيها اللينك السري
}
export const FORWARD_URL = /^https:\/\/script\.google\.com\/(a\/)?macros\/[\w./-]+\/exec(\?[\w=&%.~-]*)?$/;

// ─── صحة الوصلة: آخر قراية ناجحة من سلة وآخر تنبيه وميعاد انتهاء المفتاح (من غير أي سر) ───
export const healthRef = (db, WS, brandId) => db.doc(`${WS}/brands/${brandId}/m/fulfillment/status/salla`);
const T = v => (v ? Date.parse(v) : 0) || 0;
export const STALL_MS = 30 * 60e3;
// بنكتب بس لما الحالة تتغيّر أو كل 10 دقايق، مش كل دقيقتين
export function healthPatch(prev = {}, { ok, error }, now = Date.now()) {
  const at = new Date(now).toISOString();
  if (ok) return !prev.error && now - T(prev.okAt) < 10 * 60e3 ? null : { okAt: at, error: null, failSince: null };
  if (!prev.failSince) return { error: String(error || '').slice(0, 200), failSince: at };
  return prev.error === String(error || '').slice(0, 200) ? null : { error: String(error || '').slice(0, 200) };
}
export const stalled = (h = {}, now = Date.now()) => !!h.failSince && now - T(h.failSince) >= STALL_MS;
