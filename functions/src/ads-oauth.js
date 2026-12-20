// ربط منصات الإعلانات بضغطة (OAuth) وسحب صرف الحملات يوميًا.
// التطبيقات اتسجلت مرة واحدة باسم Mahal Comp. المعرّفات العامة هنا، والسيكرت في secrets/_oauthapp_<platform>
// (المدير بيلزقه من شاشة الإدارة، والقواعد مانعة قرايته من المتصفح). التوكن بعد الموافقة في secrets/_adtoken_<platform>.
// الصرف بيتكتب في adAccounts/<platform>_<accountId>/days/<date> {campaigns:[{campaignId,name,spend,purchases,value,currency}]}
// ومع كل سحب lastSync على الحساب، فقسم الحسابات بياخد رقم الحملات بدل الإدخال اليدوي.

export const REDIRECT = 'https://europe-west1-ajdad-products.cloudfunctions.net/hooks/oauth';
const GRAPH = 'https://graph.facebook.com/v21.0';
const SNAP_ADS = 'https://adsapi.snapchat.com/v1';
const SNAP_AUTH = 'https://accounts.snapchat.com/login/oauth2';
const GADS = 'https://googleads.googleapis.com/v26';
const GTOKEN = 'https://oauth2.googleapis.com/token';
const TT = 'https://business-api.tiktok.com/open_api/v1.3';

export const AD_PLATFORMS = {
  meta: { name: 'ميتا (فيسبوك وإنستجرام)', clientId: '1086951151082694', configId: '1166382832818002', ready: true },
  snap: { name: 'سناب شات', clientId: 'ab955e5f-399c-4652-bb98-97023b6fef05', ready: true },
  // تيك توك: التطبيق «Mahal Comp» اتسجل 2026-12-20 وواتوافق عليه نفس اليوم.
  tiktok: { name: 'تيك توك', clientId: '7721391221194162183', ready: true },
  // جوجل: من 2026 الوصول بيتحدد من مشروع Cloud بتاع OAuth (ajdad-products) مش من توكن المطوّر، فالتوكن بقى اختياري.
  google: { name: 'جوجل', clientId: '476262795068-efqfv6km3332csanjte5ka6ha9pb9jvu.apps.googleusercontent.com', ready: true },
};

export function authUrl(platform, state) {
  const p = AD_PLATFORMS[platform];
  if (platform === 'meta') return `https://www.facebook.com/v21.0/dialog/oauth?${new URLSearchParams({
    client_id: p.clientId, redirect_uri: REDIRECT, state, config_id: p.configId, response_type: 'code', override_default_response_type: 'true' })}`;
  if (platform === 'snap') return `${SNAP_AUTH}/authorize?${new URLSearchParams({
    client_id: p.clientId, redirect_uri: REDIRECT, response_type: 'code', scope: 'snapchat-marketing-api', state })}`;
  if (platform === 'google') return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: p.clientId, redirect_uri: REDIRECT, response_type: 'code', scope: 'https://www.googleapis.com/auth/adwords',
    access_type: 'offline', prompt: 'consent', state })}`;
  if (platform === 'tiktok' && p.clientId) return `https://business-api.tiktok.com/portal/auth?${new URLSearchParams({ app_id: p.clientId, state, redirect_uri: REDIRECT })}`;
  throw new Error('المنصة دي لسه ماتجهزتش.');
}

async function json(r) {
  const t = await r.text();
  let b; try { b = JSON.parse(t); } catch { b = { raw: t.slice(0, 200) }; }
  if (!r.ok) throw new Error(b?.error?.message || b?.error_description || b?.debug_message || b?.request_status || `HTTP ${r.status}`);
  return b;
}

// تيك توك بيرجّع 200 دايمًا وفيه code؛ غير 0 يبقى غلط
function ttOk(b) { if (b?.code !== 0) throw new Error(b?.message || 'TikTok error ' + b?.code); return b.data || {}; }

// الكود ← توكن
export async function exchange(platform, code, clientSecret) {
  const p = AD_PLATFORMS[platform];
  if (platform === 'meta') {
    const b = await json(await fetch(`${GRAPH}/oauth/access_token?${new URLSearchParams({ client_id: p.clientId, client_secret: clientSecret, redirect_uri: REDIRECT, code })}`));
    return { accessToken: b.access_token, refreshToken: null, expiresAt: b.expires_in ? Date.now() + b.expires_in * 1e3 : null };
  }
  if (platform === 'snap') return snapToken({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT }, p.clientId, clientSecret);
  if (platform === 'google') return googleToken({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT }, clientSecret);
  if (platform === 'tiktok') { // توكن تيك توك مابيخلصش لحد ما المعلن يلغي الصلاحية
    const b = ttOk(await json(await fetch(`${TT}/oauth2/access_token/`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ app_id: p.clientId, secret: clientSecret, auth_code: code }) })));
    return { accessToken: b.access_token, refreshToken: null, expiresAt: null, advertiserIds: (b.advertiser_ids || []).map(String) };
  }
  throw new Error('unsupported');
}
async function snapToken(params, clientId, clientSecret) {
  const b = await json(await fetch(`${SNAP_AUTH}/access_token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, client_id: clientId, client_secret: clientSecret }) }));
  return { accessToken: b.access_token, refreshToken: b.refresh_token || params.refresh_token || null, expiresAt: Date.now() + (b.expires_in || 1800) * 1e3 };
}
async function googleToken(params, clientSecret) {
  const b = await json(await fetch(GTOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...params, client_id: AD_PLATFORMS.google.clientId, client_secret: clientSecret }) }));
  return { accessToken: b.access_token, refreshToken: b.refresh_token || params.refresh_token || null, expiresAt: Date.now() + (b.expires_in || 3600) * 1e3 };
}
// توكن شغال (سناب بيخلص كل نص ساعة وجوجل كل ساعة فبنجدده)
export async function freshToken(platform, tok, clientSecret) {
  if (platform === 'google' && tok.refreshToken && (!tok.expiresAt || tok.expiresAt < Date.now() + 120e3))
    return { ...tok, ...(await googleToken({ grant_type: 'refresh_token', refresh_token: tok.refreshToken }, clientSecret)), refreshed: true };
  if (platform === 'snap' && tok.refreshToken && (!tok.expiresAt || tok.expiresAt < Date.now() + 120e3))
    return { ...tok, ...(await snapToken({ grant_type: 'refresh_token', refresh_token: tok.refreshToken }, AD_PLATFORMS.snap.clientId, clientSecret)), refreshed: true };
  return tok;
}

// الحسابات الإعلانية اللي التوكن واصل لها: [{accountId, name, currency, timezone}]
export async function listAccounts(platform, token, app = {}) {
  if (platform === 'meta') {
    const b = await json(await fetch(`${GRAPH}/me/adaccounts?${new URLSearchParams({ fields: 'account_id,name,currency,timezone_name', limit: '200', access_token: token })}`));
    return (b.data || []).map(a => ({ accountId: String(a.account_id), name: a.name || a.account_id, currency: a.currency || null, timezone: a.timezone_name || null }));
  }
  if (platform === 'snap') {
    const b = await json(await fetch(`${SNAP_ADS}/me/organizations?with_ad_accounts=true`, { headers: { authorization: `Bearer ${token}` } }));
    return (b.organizations || []).flatMap(o => o.organization?.ad_accounts || [])
      .map(a => ({ accountId: String(a.id), name: a.name || a.id, currency: a.currency || null, timezone: a.timezone || null }));
  }
  if (platform === 'google') {
    const H = gHeaders(token, app);
    const b = await json(await fetch(`${GADS}/customers:listAccessibleCustomers`, { headers: H }));
    const out = [], seen = new Set(), errs = [];
    if (!(b.resourceNames || []).length) throw new Error('حساب جوجل ده مالوش حسابات إعلانية (listAccessibleCustomers فاضي)');
    const add = (a) => { if (!seen.has(a.accountId)) { seen.add(a.accountId); out.push(a); } };
    for (const rn of b.resourceNames || []) {
      const id = rn.split('/')[1];
      try {
        const r = await gSearch(id, 'SELECT customer.descriptive_name, customer.currency_code, customer.time_zone, customer.manager FROM customer', H);
        const c = r[0]?.customer || {};
        if (!c.manager) { add({ accountId: id, name: c.descriptiveName || id, currency: c.currencyCode || null, timezone: c.timeZone || null }); continue; }
        // حساب مدير (MCC): الحسابات اللي تحته بتتقري بـ login-customer-id بتاعه
        const kids = await gSearch(id, "SELECT customer_client.id, customer_client.descriptive_name, customer_client.currency_code, customer_client.time_zone, customer_client.manager, customer_client.status FROM customer_client WHERE customer_client.manager = FALSE AND customer_client.status = 'ENABLED'", { ...H, 'login-customer-id': id });
        for (const k of kids) { const x = k.customerClient || {};
          add({ accountId: String(x.id), name: x.descriptiveName || String(x.id), currency: x.currencyCode || null, timezone: x.timeZone || null, loginCustomerId: id }); }
      } catch (e) { errs.push(`${id}: ${e.message}`); /* حساب مقفول أو مالوش صلاحية */ }
    }
    if (!out.length && errs.length) throw new Error(errs.slice(0, 3).join(' | ').slice(0, 900));
    return out;
  }
  if (platform === 'tiktok') {
    const b = ttOk(await json(await fetch(`${TT}/oauth2/advertiser/get/?${new URLSearchParams({ app_id: AD_PLATFORMS.tiktok.clientId, secret: app.clientSecret || '' })}`, { headers: { 'Access-Token': token } })));
    const ids = (b.list || []).map(a => String(a.advertiser_id));
    if (!ids.length) return [];
    const info = ttOk(await json(await fetch(`${TT}/advertiser/info/?${new URLSearchParams({ advertiser_ids: JSON.stringify(ids), fields: JSON.stringify(['advertiser_id', 'name', 'currency', 'timezone']) })}`, { headers: { 'Access-Token': token } })));
    const byId = Object.fromEntries((info.list || []).map(a => [String(a.advertiser_id), a]));
    return (b.list || []).map(a => { const x = byId[String(a.advertiser_id)] || {};
      return { accountId: String(a.advertiser_id), name: x.name || a.advertiser_name || String(a.advertiser_id), currency: x.currency || null, timezone: x.timezone || null }; });
  }
  return [];
}

// صفوف تقرير تيك توك (campaign × stat_time_day) ← { date: [campaign] }. القيمة = العائد × الصرف.
export function tiktokRowsToDays(rows = [], currency = null) {
  const days = {};
  for (const r of rows) {
    const d = r.dimensions || {}, m = r.metrics || {}, date = String(d.stat_time_day || '').slice(0, 10), spend = +m.spend || 0;
    if (!date || !(spend || +m.complete_payment)) continue;
    (days[date] ||= []).push({ campaignId: String(d.campaign_id), name: m.campaign_name || '', spend,
      purchases: +m.complete_payment || 0, value: Math.round(spend * (+m.complete_payment_roas || 0) * 100) / 100, currency });
  }
  return days;
}

const PURCHASE = ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase'];
const pick = (list = [], types) => { for (const t of types) { const x = list.find(a => a.action_type === t); if (x) return +x.value || 0; } return 0; };
// صفوف insights بتاعة ميتا ← { date: [campaign] }
export function metaRowsToDays(rows = [], currency = null) {
  const days = {};
  for (const r of rows) (days[r.date_start] ||= []).push({ campaignId: String(r.campaign_id), name: r.campaign_name || '', spend: +r.spend || 0,
    purchases: pick(r.actions, PURCHASE), value: pick(r.action_values, PURCHASE), currency });
  return days;
}
// إحصائيات سناب (breakdown=campaign) ← { date: [campaign] }. الصرف بالميكرو.
export function snapStatsToDays(body, names = {}, currency = null) {
  const days = {};
  for (const ts of body?.timeseries_stats || []) for (const c of ts.timeseries_stat?.breakdown_stats?.campaign || []) for (const t of c.timeseries || []) {
    const date = String(t.start_time || '').slice(0, 10), s = t.stats || {};
    if (!date || !(+s.spend || +s.conversion_purchases)) continue;
    (days[date] ||= []).push({ campaignId: String(c.id), name: names[c.id] || '', spend: (+s.spend || 0) / 1e6,
      purchases: +s.conversion_purchases || 0, value: (+s.conversion_purchases_value || 0) / 1e6, currency });
  }
  return days;
}
// فرق التوقيت بتاع منطقة زمنية بصيغة +03:00 (سناب عايز الأوقات بتوقيت الحساب وعلى رأس الساعة)
export function tzOffset(tz, at = new Date()) {
  try {
    const n = new Intl.DateTimeFormat('en-US', { timeZone: tz || 'UTC', timeZoneName: 'longOffset' }).formatToParts(at).find(p => p.type === 'timeZoneName')?.value || 'GMT';
    const m = n.match(/GMT([+-]\d{2}):?(\d{2})?/); return m ? `${m[1]}:${m[2] || '00'}` : '+00:00';
  } catch { return '+00:00'; }
}
const addDay = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);

// صرف الحملات بين تاريخين (شاملين) ← { date: [campaign] }
const gHeaders = (token, app = {}, login) => ({ authorization: `Bearer ${token}`, 'content-type': 'application/json',
  ...(app.developerToken ? { 'developer-token': app.developerToken } : {}), ...(login ? { 'login-customer-id': String(login) } : {}) });
async function gSearch(customerId, query, H) {
  const rows = [];
  let pageToken;
  for (let i = 0; i < 50; i++) {
    const b = await json(await fetch(`${GADS}/customers/${customerId}/googleAds:search`, { method: 'POST', headers: H, body: JSON.stringify({ query, pageToken }) }));
    rows.push(...(b.results || []));
    if (!(pageToken = b.nextPageToken)) break;
  }
  return rows;
}
// صفوف جوجل (campaign × segments.date) ← { date: [campaign] }. التكلفة بالميكرو.
export function googleRowsToDays(rows = [], currency = null) {
  const days = {};
  for (const r of rows) {
    const date = r.segments?.date, m = r.metrics || {};
    if (!date || !(+m.costMicros || +m.conversions)) continue;
    (days[date] ||= []).push({ campaignId: String(r.campaign?.id), name: r.campaign?.name || '', spend: (+m.costMicros || 0) / 1e6,
      purchases: +m.conversions || 0, value: +m.conversionsValue || 0, currency });
  }
  return days;
}

export async function fetchDays(platform, token, acct, from, to, app = {}) {
  if (platform === 'google') {
    const rows = await gSearch(acct.accountId, `SELECT segments.date, campaign.id, campaign.name, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date BETWEEN '${from}' AND '${to}'`, gHeaders(token, app, acct.loginCustomerId));
    return googleRowsToDays(rows, acct.currency);
  }
  if (platform === 'meta') {
    const days = {};
    let url = `${GRAPH}/act_${acct.accountId}/insights?${new URLSearchParams({ level: 'campaign', time_increment: '1', limit: '500',
      fields: 'campaign_id,campaign_name,spend,actions,action_values', time_range: JSON.stringify({ since: from, until: to }), access_token: token })}`;
    for (let i = 0; url && i < 20; i++) {
      const b = await json(await fetch(url));
      for (const [d, list] of Object.entries(metaRowsToDays(b.data, acct.currency))) (days[d] ||= []).push(...list);
      url = b.paging?.next || null;
    }
    return days;
  }
  if (platform === 'snap') {
    const H = { authorization: `Bearer ${token}` };
    const camps = await json(await fetch(`${SNAP_ADS}/adaccounts/${acct.accountId}/campaigns`, { headers: H }));
    const names = Object.fromEntries((camps.campaigns || []).map(x => [x.campaign?.id, x.campaign?.name]));
    const off = tzOffset(acct.timezone);
    const q = new URLSearchParams({ granularity: 'DAY', breakdown: 'campaign', fields: 'spend,conversion_purchases,conversion_purchases_value',
      start_time: `${from}T00:00:00.000${off}`, end_time: `${addDay(to, 1)}T00:00:00.000${off}` });
    return snapStatsToDays(await json(await fetch(`${SNAP_ADS}/adaccounts/${acct.accountId}/stats?${q}`, { headers: H })), names, acct.currency);
  }
  if (platform === 'tiktok') {
    const rows = [];
    for (let page = 1; page <= 20; page++) {
      const q = new URLSearchParams({ advertiser_id: acct.accountId, report_type: 'BASIC', data_level: 'AUCTION_CAMPAIGN',
        dimensions: JSON.stringify(['campaign_id', 'stat_time_day']), metrics: JSON.stringify(['campaign_name', 'spend', 'complete_payment', 'complete_payment_roas']),
        start_date: from, end_date: to, page: String(page), page_size: '1000' });
      const b = ttOk(await json(await fetch(`${TT}/report/integrated/get/?${q}`, { headers: { 'Access-Token': token } })));
      rows.push(...(b.list || []));
      if (page >= (b.page_info?.total_page || 1)) break;
    }
    return tiktokRowsToDays(rows, acct.currency);
  }
  return {};
}
