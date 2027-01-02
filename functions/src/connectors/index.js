// اختبار الربط لكل منصة: بياخد المفاتيح، يكلّم الـ API فعلًا، ويرجّع اللي لقاه.
// لو المفاتيح غلط بيرمي خطأ برسالة عربي واضحة. المفاتيح نفسها مابترجعش للمتصفح أبدًا.

import { sallaGet } from '../salla-http.js';
import { trendyolOrders, parseNoonKey, noonSession, noonCanExportOrders, spGet, AMAZON } from '../marketplaces.js';
import { moyasarGet, tabbyGet, TABBY_HOSTS, otoGet } from '../ledgers.js';
import { aramexTest } from '../aramex.js';
import { logestechsTest, courierName } from '../logestechs.js';
import { natTest } from '../national-address.js';
import { newSiteKey, siteHost } from '../custom-site.js';
import { vendorList, remoteIdOf } from '../hungerstation.js';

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
  // ترينديول: من لوحة البائع ← Account Details ← Integration Details (Seller ID + API Key + API Secret)
  async trendyol({ sellerId, apiKey, apiSecret, storeFront }) {
    if (!sellerId || !apiKey || !apiSecret) fail('محتاج Seller ID و API Key و API Secret.');
    if (!/^\d+$/.test(String(sellerId).trim())) fail('الـ Seller ID أرقام بس.');
    const s = { sellerId: String(sellerId).trim(), apiKey: apiKey.trim(), apiSecret: apiSecret.trim(), storeFront: (storeFront || 'SA').trim().toUpperCase() };
    if (!['SA', 'AE', 'KW', 'DE', 'GR', 'SK', 'RO', 'CZ', 'BG', 'TR'].includes(s.storeFront)) fail('كود السوق غلط (SA أو AE أو KW).');
    if (s.storeFront === 'TR') delete s.storeFront; // سوق تركيا مابيحتاجش storeFrontCode
    const now = Date.now();
    const b = await trendyolOrders(s, { start: now - 14 * 864e5, end: now, size: 1 });
    return { secret: s, info: { account: `ترينديول ${s.storeFront || 'TR'} · ${s.sellerId}`, orders: b.totalElements ?? null } };
  },

  // نون: noon partners ← User & Access ← Project users ← API user ← ملف المفاتيح (JSON).
  // FBN (نون بتشحن): الطلبات من تقرير الطلبات (Impex). FBPI (البائع بيشحن): من قايمة طلبات المستودع لو كوده موجود.
  async noon({ keyJson, warehouseCode }) {
    if (!keyJson) fail('الزق محتوى ملف مفاتيح نون (JSON) كله.');
    const k = parseNoonKey(keyJson);
    const ses = await noonSession(k);
    const who = await ses.get('/identity/v1/whoami');
    const wh = String(warehouseCode || '').trim();
    let orders = null;
    if (wh) {
      const r = await ses.post('/fbpi/v1/fbpi-orders/list', { warehouse_code: wh, created_after: new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 19) + 'Z' });
      if (r.status !== 200) fail(`نون رفضت كود المستودع ${wh} (${r.status}): ${String(r.body?.message || '').slice(0, 150)}`);
      orders = (r.body?.orders || []).length;
    }
    if (who.status !== 200) fail(`نون رفضت الجلسة (${who.status}).`);
    if (!wh && (await noonCanExportOrders(ses)) === false) fail('حساب نون ده مافيهوش تقرير الطلبات (FBN). لو انت اللي بتشحن اكتب كود مستودع FBPI.');
    return { secret: { ...k, warehouseCode: wh || null }, info: { account: `نون · ${who.body?.username || who.body?.email || k.projectCode}`, orders, mode: wh ? 'FBPI' : 'FBN' } };
  },
  // أمازون: تطبيق «Mahal Comp» ← LWA credentials (Client ID + Secret) + «Authorize» من نفس الصفحة (Refresh token)
  async amazon({ clientId, clientSecret, refreshToken, country }) {
    if (!clientId || !clientSecret || !refreshToken) fail('محتاج Client identifier و Client secret و Refresh token.');
    if (!/^amzn1\.application-oa2-client\./.test(clientId.trim())) fail('الـ Client identifier بيبدأ بـ amzn1.application-oa2-client.');
    if (!/^Atzr\|/.test(refreshToken.trim())) fail('الـ Refresh token بيبدأ بـ Atzr|');
    const c = (country || 'SA').trim().toUpperCase();
    if (!AMAZON.marketplaces[c]) fail('السوق لازم SA أو AE أو EG.');
    const s = { clientId: clientId.trim(), clientSecret: clientSecret.trim(), refreshToken: refreshToken.trim(), marketplaces: [c] };
    const parts = await spGet({ ...s }, s, '/sellers/v1/marketplaceParticipations');
    const mine = (parts || []).filter(x => x.participation?.isParticipating).map(x => x.marketplace?.countryCode).filter(Boolean);
    if (mine.length && !mine.includes(c)) fail(`الحساب ده مش بايع على أمازون ${c} (بيبيع على: ${mine.join('، ')}).`);
    return { secret: s, info: { account: `أمازون ${c}`, markets: mine.slice(0, 20) } };
  },

  // ميسر: لوحة ميسر ← Settings ← API Keys ← Secret key (sk_live_…). بيقرا المدفوعات وعمولة كل عملية والتسويات.
  async moyasar({ secretKey }) {
    const k = String(secretKey || '').trim();
    if (!k) fail('محتاج المفتاح السري (Secret key).');
    if (/^pk_/.test(k)) fail('ده المفتاح العام (pk_). محتاج المفتاح السري اللي بيبدأ بـ sk_live_.');
    if (!/^sk_(live|test)_/.test(k)) fail('المفتاح السري بتاع ميسر بيبدأ بـ sk_live_.');
    const b = await moyasarGet({ secretKey: k }, '/payments', { page: '1' });
    return { secret: { secretKey: k }, info: { account: k.startsWith('sk_test_') ? 'ميسر (تجريبي)' : 'ميسر', payments: b.meta?.total_count ?? null, test: k.startsWith('sk_test_') } };
  },
  // تابي: لوحة تابي للتاجر ← Settings ← API keys ← Secret key (sk_…). بيجرّب سيرفر السعودية الأول وبعدين الإمارات.
  async tabby({ secretKey }) {
    const k = String(secretKey || '').trim();
    if (!k) fail('محتاج المفتاح السري (Secret key).');
    if (/^pk_/.test(k)) fail('ده المفتاح العام (pk_). محتاج المفتاح السري اللي بيبدأ بـ sk_.');
    if (!/^sk_/.test(k)) fail('المفتاح السري بتاع تابي بيبدأ بـ sk_.');
    let last;
    for (const base of TABBY_HOSTS) {
      try {
        const b = await tabbyGet({ base, secretKey: k }, { limit: '1' });
        return { secret: { secretKey: k, base }, info: { account: `تابي ${base.endsWith('.sa') ? 'السعودية' : 'الإمارات'}${k.startsWith('sk_test_') ? ' (تجريبي)' : ''}`, payments: b.pagination?.total_count ?? null } };
      } catch (e) { last = e; }
    }
    throw last;
  },
  // OTO: لوحة OTO ← Settings ← API Integrations ← Connect ← Refresh token (دايم).
  async oto({ refreshToken }) {
    const t = String(refreshToken || '').trim();
    if (!t) fail('محتاج الـ Refresh token من لوحة OTO.');
    const s = { refreshToken: t };
    const today = new Date().toISOString().slice(0, 10), from = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const b = await otoGet(s, '/shipmentTransactions', { perPage: '100', page: '1', minDate: from, maxDate: today });
    const carriers = [...new Set((b.shipments || []).map(x => x.deliveryCompanyName).filter(Boolean))];
    return { secret: s, info: { account: 'OTO', shipments30d: (b.shipments || []).length, carriers: carriers.slice(0, 20) } };
  },
  // العنوان الوطني (سبل): نقطة العنوان على الخريطة وقت الإصدار
  async national_address(f) {
    const apiKey = String(f.apiKey || '').trim();
    if (!apiKey) fail('محتاج مفتاح الـ API.');
    await natTest(apiKey);
    return { secret: { apiKey }, info: { account: 'العنوان الوطني' } };
  },
  // أرامكس المباشر (عقد البراند): بيانات Shipping API من مدير الحساب في أرامكس
  async aramex(f) {
    const s = { username: String(f.username || '').trim(), password: String(f.password || ''), accountNumber: String(f.accountNumber || '').trim(), accountPin: String(f.accountPin || '').trim(),
      accountEntity: String(f.accountEntity || '').trim().toUpperCase(), accountCountryCode: String(f.accountCountryCode || 'SA').trim().toUpperCase(),
      domType: String(f.domType || 'CDS').trim().toUpperCase(), intlType: String(f.intlType || 'EPX').trim().toUpperCase(), reportId: Number(f.reportId) || 9729 };
    const groups = { DOM: 'المحلي', EXP: 'الدولي', DOMESTIC: 'المحلي', EXPRESS: 'الدولي' };
    for (const [k, l] of [['domType', 'نوع الشحن المحلي'], ['intlType', 'نوع الشحن الدولي']])
      if (groups[s[k]]) fail(`«${l}»: ${s[k]} ده اسم المجموعة (Product Group) مش النوع. اكتب النوع من العقد (زي ${k === 'domType' ? 'CDS' : 'EPX'}) أو سيبها فاضية.`);
    const t = await aramexTest(s);
    return { secret: s, info: { account: `أرامكس (${s.accountEntity})`, products: `محلي DOM/${s.domType} · دولي EXP/${s.intlType}`, cities: t.cities } };
  },
  // موقع برمجة خاصة: المنصة بتعمل المفتاح، والموقع بيوقّع بيه كل طلب. waiting = لسه ماجاش منه نداء
  async custom_site({ url }, { siteUrl } = {}) {
    const host = siteHost(url);
    if (!host) fail('اكتب لينك الموقع، زي example.com');
    const key = newSiteKey();
    return { secret: { webhookSecret: key }, reveal: key, info: { account: host, hook: siteUrl, waiting: true } };
  },
  // هنقرستيشن: المنصة متسجّلة عندهم مرة واحدة، فالبراند بيكتب رقم فرعه بس. waiting = مستنيين هنقرستيشن تشغّل الفرع، وأول طلب بيخليها «متوصلة»
  async hungerstation({ vendors }, { brand, hungerReady } = {}) {
    const list = vendorList(vendors);
    if (!list.length) fail('اكتب رقم الفرع في هنقرستيشن.');
    if (list.length > 50 || list.some(v => !/^[A-Za-z0-9]{2,20}$/.test(v))) fail('رقم الفرع حروف إنجليزي وأرقام بس، وبين كل فرع والتاني فاصلة.');
    if (!hungerReady) fail('المنصة لسه مستنية موافقة هنقرستيشن على التسجيل. كلّم مدير النظام.');
    return { secret: { vendors: list }, info: { account: `هنقرستيشن · ${list.join('، ')}`, vendors: list, remoteIds: list.map(v => remoteIdOf(brand.id, v)), waiting: true } };
  },
  // سحاب وأي شركة على نظام Logestechs: مفتاح ووكومرس من لوحة الشركة
  async logestechs(f) {
    const s = await logestechsTest(f.apiKey);
    return { secret: s, info: { account: courierName(s) + (s.sender ? ` (${s.sender})` : ''), companyId: s.companyId, currency: s.currency || null } };
  },
  // Fastlo: مالهاش API عام للتجار. الشحنات اللي بتطلع عن طريق OTO بتيجي بتكلفتها من ربط OTO نفسه، فالربط هنا «عن طريق OTO».
  async fastlo(_fields, { brand } = {}) {
    const oto = (brand?.channels || []).find(c => c.type === 'oto' && c.status === 'live');
    if (!oto) fail('Fastlo مالهاش API مفتوح للتجار. لو شحناتك بتطلع عن طريق OTO: اربط OTO الأول، وبعدين ارجع دوس هنا. لو بتشحن معاهم مباشر: اطلب من مدير حسابك في Fastlo مفاتيح API وابعتلنا التوثيق بتاعهم.');
    const seen = (oto.info?.carriers || []).filter(c => /fast\s*lo|فاستلو/i.test(c));
    return { secret: { via: 'oto' }, info: { account: 'عن طريق OTO', via: 'oto', seenInOto: seen.length > 0 } };
  },
};
