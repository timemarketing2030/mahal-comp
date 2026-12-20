// تنبيهات ووكومرس الفورية (webhooks): بنسجّلها على المتجر بنفسنا بسر عشوائي، والسيرفر بيتأكد من التوقيع بيه.
// من غيرها الطلبات بتوصل بالسحب كل ربع ساعة بس. محتاجة مفتاح Read/Write (الربط بضغطة بيدّيه).
import { randomBytes } from 'node:crypto';

export const WOO_TOPICS = ['order.created', 'order.updated'];

export async function registerWooHooks({ url, consumerKey, consumerSecret }, deliveryUrl, { fetchFn = fetch } = {}) {
  const H = { Authorization: 'Basic ' + Buffer.from(`${consumerKey}:${consumerSecret}`).toString('base64'), 'Content-Type': 'application/json' };
  const api = (path, opts = {}) => fetchFn(`${url}/wp-json/wc/v3/${path}`, { ...opts, headers: H, signal: AbortSignal.timeout(20000) })
    .then(async r => ({ status: r.status, body: await r.json().catch(() => null) }));
  // اللي سجّلناه قبل كده على نفس اللينك بيتمسح عشان مايتكررش (والسر القديم يبطل)
  const old = await api('webhooks?per_page=100');
  if (old.status === 401 || old.status === 403) return { ok: false, error: 'مفتاح ووكومرس قراية بس: التنبيهات الفورية محتاجة Read/Write (اربط بضغطة).' };
  if (old.status !== 200) return { ok: false, error: `ووكومرس رد بخطأ (${old.status}) وأنا بسجّل التنبيهات.` };
  for (const w of (old.body || []).filter(w => w.delivery_url === deliveryUrl)) await api(`webhooks/${w.id}?force=true`, { method: 'DELETE' });
  const secret = randomBytes(24).toString('hex'), ids = [];
  for (const topic of WOO_TOPICS) {
    const r = await api('webhooks', { method: 'POST', body: JSON.stringify({ name: `Mahal Comp · ${topic}`, topic, delivery_url: deliveryUrl, secret, status: 'active' }) });
    if (r.status !== 201 && r.status !== 200) return { ok: false, error: `مقدرتش أسجّل تنبيه ${topic} (${r.status}${r.body?.message ? ': ' + String(r.body.message).slice(0, 120) : ''}).` };
    ids.push(r.body?.id);
  }
  return { ok: true, secret, ids };
}

// ووكومرس بيبعت «ping» (webhook_id=…) من غير توقيع أول ما التنبيه يتسجل: بنرد 200 عشان مايعتبرهوش فشل
export const isWooPing = req => !req.get('x-wc-webhook-signature') && /^webhook_id=\d+$/.test(String(req.rawBody || '').trim());
