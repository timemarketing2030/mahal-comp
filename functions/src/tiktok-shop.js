// تيك توك شوب (Partner API نسخة 202309): ربط بضغطة (OAuth) + الطلبات + عمولات كل طلب من الماليات.
// تطبيق المطوّر واحد للمنصة كلها (App key + App secret + Service ID) محفوظ في secrets/_app_tiktok_shop،
// وكل براند بيوافق من حسابه ويتحفظ توكنه لوحده في secrets/<brand>_tiktok_shop.
import { createHmac } from 'node:crypto';

export const TTS = {
  api: 'https://open-api.tiktokglobalshop.com',
  auth: 'https://auth.tiktok-shops.com',
  authorize: 'https://services.tiktokshop.com/open/authorize',
};
const fail = msg => { const e = new Error(msg); e.userMessage = msg; throw e; };

// التوقيع: المسار + (المفاتيح مترتبة key+value من غير sign و access_token) + البودي، ملفوفين بالسيكرت من الناحيتين، HMAC-SHA256 hex
export function ttsSign(path, params, body, secret) {
  const keys = Object.keys(params).filter(k => k !== 'sign' && k !== 'access_token').sort();
  const base = path + keys.map(k => k + params[k]).join('') + (body ? (typeof body === 'string' ? body : JSON.stringify(body)) : '');
  return createHmac('sha256', secret).update(secret + base + secret).digest('hex');
}

export const ttsAuthUrl = (app, state) => `${TTS.authorize}?${new URLSearchParams({ service_id: app.serviceId, state })}`;

async function authCall(path, q) {
  let r;
  try { r = await fetch(`${TTS.auth}${path}?${new URLSearchParams(q)}`, { signal: AbortSignal.timeout(20000) }); }
  catch (e) { fail('مقدرتش أوصل لتيك توك شوب: ' + e.message); }
  const b = await r.json().catch(() => ({}));
  if (b.code !== 0 || !b.data?.access_token) fail('تيك توك شوب رفضت: ' + String(b.message || r.status).slice(0, 160));
  return b.data;
}
const tokenOut = d => ({ accessToken: d.access_token, accessExp: (+d.access_token_expire_in || 0) * 1000,
  refreshToken: d.refresh_token, refreshExp: (+d.refresh_token_expire_in || 0) * 1000, seller: d.seller_name || null, region: d.seller_base_region || null });
export const ttsExchange = (app, code) => authCall('/api/v2/token/get', { app_key: app.appKey, app_secret: app.appSecret, auth_code: code, grant_type: 'authorized_code' }).then(tokenOut);
export async function ttsAccess(s, app) {
  if (s.accessToken && s.accessExp > Date.now() + 60e3) return s.accessToken;
  if (s.refreshExp && s.refreshExp < Date.now()) fail('موافقة تيك توك شوب خلصت. دوس «🔗 اربط بضغطة» تاني.');
  Object.assign(s, await authCall('/api/v2/token/refresh', { app_key: app.appKey, app_secret: app.appSecret, refresh_token: s.refreshToken, grant_type: 'refresh_token' }).then(tokenOut));
  s._refreshed = true;
  return s.accessToken;
}

export async function ttsCall(s, app, method, path, query = {}, body = null) {
  const params = { ...query, app_key: app.appKey, timestamp: String(Math.floor(Date.now() / 1000)), ...(s.shopCipher ? { shop_cipher: s.shopCipher } : {}) };
  params.sign = ttsSign(path, params, body, app.appSecret);
  let r;
  try {
    r = await fetch(`${TTS.api}${path}?${new URLSearchParams(params)}`, { method,
      headers: { 'x-tts-access-token': await ttsAccess(s, app), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) });
  } catch (e) { fail('مقدرتش أوصل لتيك توك شوب: ' + e.message); }
  const b = await r.json().catch(() => ({}));
  if (b.code !== 0) fail(`تيك توك شوب ردت بخطأ (${b.code ?? r.status}): ${String(b.message || '').slice(0, 160)}`);
  return b.data || {};
}

// المتاجر اللي وافقت (لكل متجر cipher بيتبعت مع كل طلب)
export async function ttsShops(s, app) {
  const d = await ttsCall({ ...s, shopCipher: null }, app, 'GET', '/authorization/202309/shops');
  return (d.shops || []).map(x => ({ id: x.id, name: x.name, region: x.region, cipher: x.cipher, code: x.code }));
}

// عمولات طلب واحد من الماليات (بتظهر بعد ما الطلب يتسوّى)
export async function ttsOrderFees(s, app, orderId) {
  const d = await ttsCall(s, app, 'GET', `/finance/202309/orders/${orderId}/statement_transactions`);
  const tx = d.statement_transactions || [];
  if (!tx.length) return null;
  const abs = k => tx.reduce((a, t) => a + Math.abs(+t[k] || 0), 0);
  const sum = k => tx.reduce((a, t) => a + (+t[k] || 0), 0);
  return { fee: Math.round(abs('fee_amount') * 100) / 100, shipping: Math.round(abs('shipping_cost_amount') * 100) / 100,
    settled: Math.round(sum('settlement_amount') * 100) / 100, currency: d.currency || tx[0].currency || null };
}
