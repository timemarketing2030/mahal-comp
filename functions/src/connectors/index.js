// اختبار الربط لكل منصة: بياخد المفاتيح، يكلّم الـ API فعلًا، ويرجّع اللي لقاه.
// لو المفاتيح غلط بيرمي خطأ برسالة عربي واضحة. المفاتيح نفسها مابترجعش للمتصفح أبدًا.

import { sallaGet } from '../salla-http.js';

const fail = msg => { const e = new Error(msg); e.userMessage = msg; throw e; };

async function getJson(url, opts = {}) {
  let r;
  try { r = await fetch(url, { ...opts, signal: AbortSignal.timeout(20000) }); }
  catch { fail('مقدرتش أوصل للمنصة. اتأكد من اللينك وإن الموقع شغال.'); }
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = null; }
  return { status: r.status, headers: r.headers, body };
}

export const TESTERS = {
  // ووكومرس: لينك المتجر + Consumer key + Consumer secret (من WooCommerce ← Settings ← Advanced ← REST API)
  async woocommerce({ url, consumerKey, consumerSecret }) {
    if (!url || !consumerKey || !consumerSecret) fail('محتاج لينك المتجر والمفتاحين.');
    let base = url.trim().replace(/\/+$/, '');
    if (!/^https?:\/\//.test(base)) base = 'https://' + base;
    if (!/^ck_/.test(consumerKey.trim()) || !/^cs_/.test(consumerSecret.trim())) fail('المفتاح الأول بيبدأ بـ ck_ والتاني بـ cs_.');
    const auth = 'Basic ' + Buffer.from(`${consumerKey.trim()}:${consumerSecret.trim()}`).toString('base64');
    const o = await getJson(`${base}/wp-json/wc/v3/orders?per_page=1`, { headers: { Authorization: auth } });
    if (o.status === 401 || o.status === 403) fail('المتجر رفض المفاتيح. اتأكد إنها صح وإن صلاحيتها Read أو Read/Write.');
    if (o.status === 404) fail('مش لاقي ووكومرس على اللينك ده.');
    if (o.status !== 200) fail(`المتجر رد بخطأ (${o.status}).`);
    const s = await getJson(`${base}/wp-json/wc/v3/system_status`, { headers: { Authorization: auth } });
    const env = s.body?.environment || {};
    const plugins = (s.body?.active_plugins || []).map(p => p.plugin?.split('/')[0]).filter(Boolean);
    return {
      secret: { url: base, consumerKey: consumerKey.trim(), consumerSecret: consumerSecret.trim() },
      info: {
        account: base.replace(/^https?:\/\//, ''),
        orders: +o.headers.get('x-wp-total') || 0,
        version: env.version || null,
        plugins: plugins.slice(0, 80),
      },
    };
  },

  // سلة: Access token من تطبيق سلة متثبت على المتجر (بوابة شركاء سلة)
  async salla({ accessToken }) {
    if (!accessToken) fail('محتاج الـ Access token.');
    let s;
    try { s = await sallaGet('https://api.salla.dev/admin/v2/store/info', accessToken.trim()); }
    catch (e) { fail('مقدرتش أوصل لسلة: ' + e.message); }
    if (s.status === 401) fail('سلة رفضت التوكن (غلط أو انتهى).' + (s.body?.error?.message ? ' — ' + String(s.body.error.message).slice(0, 120) : ''));
    if (s.status !== 200) fail(`سلة ردت بخطأ (${s.status}).`);
    const o = await sallaGet('https://api.salla.dev/admin/v2/orders?per_page=1', accessToken.trim());
    return {
      secret: { accessToken: accessToken.trim() },
      info: {
        account: s.body?.data?.domain || s.body?.data?.name || 'سلة',
        storeId: s.body?.data?.id || null,
        orders: o.body?.pagination?.total ?? null,
      },
    };
  },
};
