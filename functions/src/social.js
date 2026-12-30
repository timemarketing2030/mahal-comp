// السوشيال بربط مباشر (من غير أداة وسيطة): أرقام الحسابات ومنشوراتها وتعليقاتها ورسايلها في شكل واحد لكل المنصات.
// التطبيقات هي نفس تطبيقات «ربط الإعلانات» (Mahal Comp) والسيكرت بتاعها، بس بموافقة وتوكن لوحدهم لكل صفحة/قناة/حساب.
//   ميتا: صفحة فيسبوك + حساب إنستجرام المربوط بيها (Graph API بتوكن الصفحة). الرسائل محتاجة Advanced Access من مراجعة ميتا.
//   إنستجرام لوحده: نفس تطبيق ميتا بتكوين «Unified Login»: الدخول بحساب إنستجرام نفسه من غير صفحة فيسبوك، والتوكن للحساب مش لصفحة.
//   يوتيوب: YouTube Data API + YouTube Analytics API. مفيش رسائل خاصة في يوتيوب.
//   تيك توك: Accounts API في TikTok API for Business. الرسائل مش متاحة هنا.
//   سناب: الربط (Public Profile API) بموافقة خاصة منهم وللنشر بس دلوقتي؛ الأرقام من البروفايل العام.
// النشر نفسه في social-publish.js.
// مفيش هنا أي حاجة خاصة ببراند. التوكنات مابتخرجش من السيرفر ومابتتكتبش في أي رسالة خطأ.
import { AD_PLATFORMS, REDIRECT } from './ads-oauth.js';
import { fetchProfileStats, compact } from './video-stats.js';

const GRAPH = 'https://graph.facebook.com/v25.0';
const YT = 'https://www.googleapis.com/youtube/v3';
const YTA = 'https://youtubeanalytics.googleapis.com/v2/reports';
const GTOKEN = 'https://oauth2.googleapis.com/token';
const TT = 'https://business-api.tiktok.com/open_api/v1.3';

// app = تطبيق الإعلانات اللي بنستخدم معرّفه وسيكرته
export const CONNECT = {
  youtube: { name: 'يوتيوب', app: 'google', nets: ['youtube'] },
  meta: { name: 'فيسبوك وإنستجرام', app: 'meta', nets: ['facebook', 'instagram'], needsConfig: 'metaConfigId' },
  instagram: { name: 'إنستجرام (دخول بالحساب نفسه)', app: 'meta', nets: ['instagram'], needsConfig: 'igConfigId' },
  tiktok: { name: 'تيك توك', app: 'tiktok', nets: ['tiktok'] },
  snapchat: { name: 'سناب', app: 'snap', nets: ['snapchat'], needsFlag: 'snapReady' }, // مقفول لحد ما سناب يوافق على التطبيق
};
export const NET_AR = { facebook: 'فيسبوك', instagram: 'إنستجرام', tiktok: 'تيك توك', youtube: 'يوتيوب', snapchat: 'سناب' };
export const connOf = net => Object.keys(CONNECT).find(c => CONNECT[c].nets.includes(net)); // إنستجرام القديم من غير طريقة محفوظة = مربوط بصفحة
// الحساب اتربط بأنهي طريقة: إنستجرام ليه طريقتين (صفحة فيسبوك أو دخول الحساب نفسه)
export const connFor = a => CONNECT[a.conn]?.nets.includes(a.net) ? a.conn : connOf(a.net);
export const COMMENT_NETS = ['facebook', 'instagram', 'tiktok', 'youtube'];
export const MSG_NETS = ['facebook', 'instagram'];
export const DAYS = [7, 30, 90];
const YT_SCOPES = ['https://www.googleapis.com/auth/youtube.force-ssl', 'https://www.googleapis.com/auth/yt-analytics.readonly'];
const TT_SCOPES = ['user.info.basic', 'user.info.username', 'user.info.stats', 'user.info.profile', 'user.insights', 'video.list', 'video.insights', 'comment.list', 'comment.list.manage'];
export const META_PERMS = ['pages_show_list', 'pages_read_engagement', 'pages_read_user_content', 'pages_manage_engagement', 'pages_manage_metadata', 'read_insights', 'pages_messaging',
  'instagram_basic', 'instagram_manage_insights', 'instagram_manage_comments', 'instagram_manage_messages', 'business_management',
  'pages_manage_posts', 'instagram_content_publish']; // آخر اتنين للنشر
export const IG_PERMS = ['instagram_basic', 'instagram_content_publish', 'instagram_manage_comments', 'instagram_manage_insights', 'instagram_manage_messages'];
export const PERMS = { meta: META_PERMS, instagram: IG_PERMS };
const SNAP_AUTH = 'https://accounts.snapchat.com/login/oauth2';

// ttPublish: صلاحية النشر بتتطلب بعد ما تيك توك يوافق عليها للتطبيق بس، عشان طلبها قبل كده بيوقّع الربط كله
export function authUrl(conn, state, { configId, ttPublish } = {}) {
  const id = AD_PLATFORMS[CONNECT[conn].app].clientId;
  if (CONNECT[conn].app === 'meta') {
    if (!/^\d{6,30}$/.test(String(configId || ''))) throw new Error('اكتب رقم تكوين ميتا (Configuration ID) الأول.');
    return `https://www.facebook.com/v25.0/dialog/oauth?${new URLSearchParams({ client_id: id, redirect_uri: REDIRECT, state, config_id: configId, response_type: 'code', override_default_response_type: 'true',
      ...(conn === 'instagram' ? { prompt: 'login' } : {}) })}`; // prompt=login بيعرض «ادخل بإنستجرام» حتى لو فيسبوك مفتوح على المتصفح
  }
  if (conn === 'youtube') return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ client_id: id, redirect_uri: REDIRECT, response_type: 'code', scope: YT_SCOPES.join(' '), access_type: 'offline', prompt: 'consent select_account', state })}`;
  if (conn === 'snapchat') return `${SNAP_AUTH}/authorize?${new URLSearchParams({ client_id: id, redirect_uri: REDIRECT, response_type: 'code', scope: 'snapchat-profile-api', state })}`;
  return `https://www.tiktok.com/v2/auth/authorize/?${new URLSearchParams({ client_key: id, scope: [...TT_SCOPES, ...(ttPublish ? ['video.publish'] : [])].join(','), response_type: 'code', redirect_uri: REDIRECT, state })}`;
}

// ─────────── النداءات ───────────
export class SocialError extends Error { constructor(m, kind) { super(m); this.kind = kind || null; } } // kind: auth (محتاج ربط تاني) · perm (صلاحية ناقصة) · window (مهلة الرد)
async function http(name, url, init, fetchFn) {
  let r;
  try { r = await fetchFn(url, { signal: AbortSignal.timeout(45000), ...init }); }
  catch (e) { throw new SocialError(e.name === 'TimeoutError' ? `${name} ماردّش في الوقت.` : `مش قادر أوصل لـ ${name}.`); }
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* رد مش JSON */ }
  return { ok: r.ok, status: r.status, j };
}
const qs = p => new URLSearchParams(Object.entries(p).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)]));
export function metaError(e = {}) {
  const c = +e.code, sub = +e.error_subcode, m = String(e.message || '').slice(0, 200);
  if (sub === 2534022 || /outside of allowed window|outside the allowed window/i.test(m)) return new SocialError('عدّى على آخر رسالة من العميل أكتر من 24 ساعة، وميتا مابتسمحش بالرد بعدها من برّه. رد من صندوق ميتا نفسه.', 'window');
  if (c === 190) return new SocialError('ربط ميتا خلص أو اتلغى. مدير النظام يربطها تاني.', 'auth');
  if ([3, 10, 200, 283].includes(c) || (c === 100 && /permission/i.test(m))) return new SocialError(`ميتا لسه ماسمحتش بالجزء ده (${m}).`, 'perm');
  if ([4, 17, 32, 613].includes(c)) return new SocialError('طلبات كتير على ميتا. استنى شوية وجرّب تاني.');
  return new SocialError('ميتا: ' + (m || 'رد مش مفهوم'));
}
async function meta(path, token, { params = {}, body, fetchFn = fetch } = {}) {
  const { ok, j } = await http('ميتا', `${GRAPH}/${path}${path.includes('?') ? '&' : '?'}${qs(params)}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }, fetchFn);
  if (!ok || !j || j.error) throw metaError(j?.error);
  return j;
}
async function google(base, path, token, { params = {}, body, fetchFn = fetch } = {}) {
  const { ok, status, j } = await http('يوتيوب', `${base}${path}?${qs(params)}`, { method: body ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }, fetchFn);
  if (ok && j) return j;
  const why = j?.error?.errors?.[0]?.reason || j?.error?.details?.[0]?.reason || '', m = String(j?.error?.message || '').slice(0, 200);
  if (status === 401) throw new SocialError('ربط يوتيوب خلص أو اتلغى. مدير النظام يربطه تاني.', 'auth');
  if (/accessNotConfigured|SERVICE_DISABLED/i.test(why)) throw new SocialError('خدمة يوتيوب مش متفعّلة في مشروع جوجل بتاع المنصة.', 'perm');
  if (/quota/i.test(why)) throw new SocialError('حد يوتيوب اليومي خلص. هيرجع بكرة.');
  if (why === 'commentsDisabled') throw new SocialError('التعليقات مقفولة على الفيديو ده.');
  throw new SocialError(`يوتيوب: ${m || status}`, status === 403 ? 'perm' : null);
}
async function tiktok(path, token, { params = {}, body, fetchFn = fetch } = {}) {
  const { j, status } = await http('تيك توك', `${TT}${path}${body ? '' : '?' + qs(Object.fromEntries(Object.entries(params).map(([k, v]) => [k, Array.isArray(v) ? JSON.stringify(v) : v])))}`,
    { method: body ? 'POST' : 'GET', headers: { ...(token ? { 'Access-Token': token } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }, fetchFn);
  if (j?.code === 0) return j.data || {};
  const m = String(j?.message || status).slice(0, 200);
  if ([40102, 40104, 40105].includes(j?.code)) throw new SocialError('ربط تيك توك خلص أو اتلغى. مدير النظام يربطه تاني.', 'auth');
  if (j?.code === 40001 || /permission|scope/i.test(m)) throw new SocialError(`تيك توك لسه ماسمحش بالجزء ده (${m}).`, 'perm');
  throw new SocialError('تيك توك: ' + m);
}

// ─────────── الربط: الكود ← حسابات، وكل حساب بتوكنه ───────────
const ggl = async (params, secret, fetchFn = fetch) => {
  const { ok, j } = await http('جوجل', GTOKEN, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...params, client_id: AD_PLATFORMS.google.clientId, client_secret: secret }) }, fetchFn);
  if (!ok || !j?.access_token) throw new SocialError(j?.error === 'invalid_grant' ? 'ربط يوتيوب خلص أو اتلغى. مدير النظام يربطه تاني.' : 'جوجل: ' + (j?.error_description || j?.error || 'رفض الربط'), 'auth');
  return { accessToken: j.access_token, refreshToken: j.refresh_token || params.refresh_token || null, expiresAt: Date.now() + (j.expires_in || 3600) * 1e3 };
};
const snapTok = async (params, secret, fetchFn) => {
  const { ok, j } = await http('سناب', `${SNAP_AUTH}/access_token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ ...params, client_id: AD_PLATFORMS.snap.clientId, client_secret: secret }) }, fetchFn);
  if (!ok || !j?.access_token) throw new SocialError(j?.error === 'invalid_grant' ? 'ربط سناب خلص أو اتلغى. مدير النظام يربطه تاني.' : 'سناب: ' + String(j?.error_description || j?.error || 'رفض الربط').slice(0, 200), 'auth');
  return { accessToken: j.access_token, refreshToken: j.refresh_token || params.refresh_token || null, expiresAt: Date.now() + (j.expires_in || 1800) * 1e3 };
};
const ttTok = d => ({ accessToken: d.access_token, refreshToken: d.refresh_token || null, expiresAt: Date.now() + (d.expires_in || 86400) * 1e3 });

export async function connect(conn, code, secret, { fetchFn = fetch } = {}) {
  const o = { fetchFn }, id = AD_PLATFORMS[CONNECT[conn].app].clientId;
  if (conn === 'youtube') {
    const token = await ggl({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT }, secret, fetchFn);
    const ch = (await google(YT, '/channels', token.accessToken, { ...o, params: { part: 'snippet', mine: true } })).items || [];
    if (!ch.length) throw new SocialError('الحساب ده مالوش قناة يوتيوب. اختار القناة نفسها في صفحة الموافقة.');
    return ch.map(c => ({ net: 'youtube', id: c.id, name: c.snippet?.title || c.id, token, canPublish: true })); // force-ssl بتسمح بالرفع
  }
  if (conn === 'tiktok') {
    const d = await tiktok('/tt_user/oauth2/token/', null, { ...o, body: { client_id: id, client_secret: secret, grant_type: 'authorization_code', auth_code: code, redirect_uri: REDIRECT } });
    if (!d.access_token || !d.open_id) throw new SocialError('تيك توك مارجّعش توكن.');
    const me = await tiktok('/business/get/', d.access_token, { ...o, params: { business_id: d.open_id, fields: ['username', 'display_name'] } }).catch(() => ({}));
    return [{ net: 'tiktok', id: String(d.open_id), name: me.username ? '@' + me.username : me.display_name || 'حساب تيك توك', token: ttTok(d), canPublish: String(d.scope || '').split(',').map(x => x.trim()).includes('video.publish') }];
  }
  if (conn === 'snapchat') {
    const token = await snapTok({ grant_type: 'authorization_code', code, redirect_uri: REDIRECT }, secret, fetchFn);
    const { ok, status, j } = await http('سناب', 'https://businessapi.snapchat.com/v1/public_profiles/my_profile', { headers: { Authorization: `Bearer ${token.accessToken}` } }, fetchFn), p = j?.public_profile;
    if (!ok || !p?.id) throw new SocialError(status === 403 ? 'سناب لسه ماسمحش للتطبيق بالبروفايل العام.' : 'الحساب ده مالوش بروفايل عام على سناب.', status === 403 ? 'perm' : null);
    return [{ net: 'snapchat', id: String(p.id), name: p.snap_user_name ? '@' + p.snap_user_name : p.display_name || 'حساب سناب', token, canPublish: true }];
  }
  const { ok, j } = await http('ميتا', `${GRAPH}/oauth/access_token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: id, client_secret: secret, redirect_uri: REDIRECT, code }) }, fetchFn);
  if (!ok || !j?.access_token) throw metaError(j?.error);
  // الصلاحيات اللي اتوافق عليها فعلًا. null = ميتا مارجّعتهاش، فبنجرّب والنشر نفسه يقول
  const perms = await meta('me/permissions', j.access_token, { ...o, params: { limit: 100 } }).then(r => new Set((r.data || []).filter(x => x.status === 'granted').map(x => x.permission)), () => null), may = p => perms?.size ? perms.has(p) : null;
  if (conn === 'instagram') return igAccounts(j.access_token, id, secret, perms, o);
  const pages = (await meta('me/accounts', j.access_token, { ...o, params: { fields: 'id,name,access_token,instagram_business_account{id,username}', limit: 100 } })).data || [];
  const out = pages.filter(p => p.access_token).flatMap(p => { const token = { accessToken: p.access_token, pageId: String(p.id) }, ig = p.instagram_business_account;
    return [{ net: 'facebook', id: String(p.id), name: p.name || p.id, token, canPublish: may('pages_manage_posts') }, ...(ig ? [{ net: 'instagram', id: String(ig.id), name: ig.username ? '@' + ig.username : p.name, token, canPublish: may('instagram_content_publish') }] : [])]; });
  out.forEach(a => { a.conn = 'meta'; });
  if (!out.length) throw new SocialError('ميتا مارجّعتش أي صفحة. علّم على صفحة البراند وإنستجرام في صفحة الموافقة.');
  return out;
}
// حسابات إنستجرام اللي توكن الدخول الموحّد شايلها. كل الصلاحيات والحسابات اللي اتوافق عليها فعلًا بتبان في debug_token
async function igAccounts(accessToken, id, secret, perms, o, { pasted } = {}) {
  let dbgErr = null; const dbg = await meta('debug_token', `${id}|${secret}`, { ...o, params: { input_token: accessToken } }).then(r => r.data || {}, e => { dbgErr = e; return {}; });
  if (pasted && dbgErr) throw dbgErr;
  if (pasted && (!dbg.is_valid || String(dbg.app_id) !== String(id))) throw new SocialError(dbg.is_valid ? 'التوكن ده بتاع تطبيق تاني، مش تطبيق المنصة.' : 'التوكن مش شغال أو خلص. اعمل واحد جديد والصقه على طول.', 'auth');
  const got = new Set([...(perms || []), ...(dbg.scopes || [])]), known = got.size > 0 || pasted;
  let list = [], err = null;
  try { list = (await meta('me/assigned_instagram_accounts', accessToken, { ...o, params: { fields: 'id,username', limit: 100 } })).data || []; } catch (e) { err = e; }
  if (!list.length) { // القايمة ساعات بترفض مع إن الحساب نفسه متاح: نقرا الحسابات بأرقامها من الموافقة
    const ids = [...new Set((dbg.granular_scopes || []).filter(g => g.scope === 'instagram_basic').flatMap(g => g.target_ids || []).map(String))];
    list = (await Promise.all(ids.map(x => meta(x, accessToken, { ...o, params: { fields: 'id,username' } }).catch(() => null)))).filter(x => x?.id);
  }
  if (!list.length) {
    console.warn('instagram connect', JSON.stringify({ pasted: !!pasted, type: dbg.type || null, scopes: [...got], granular: dbg.granular_scopes || null, err: err?.message || null }));
    // ميتا بتدّي توكن فاضي لما الموافقة ماتكملش شروطها قبل مراجعة التطبيق
    if (!got.has('instagram_basic') && (known || dbg.is_valid)) throw new SocialError(`ميتا رجّعت الموافقة من غير صلاحية إنستجرام الأساسية (اللي وصل: ${got.size ? [...got].join('، ') : 'ولا صلاحية'}). ${pasted ? 'اعمل التوكن تاني وسيب كل الصلاحيات متعلّمة.' : 'لحد ما ميتا توافق على التطبيق، مدير النظام يربطه بـ «توكن المختبِر» من الإدارة.'}`, 'perm');
    throw err || new SocialError('ميتا مارجّعتش أي حساب إنستجرام. لازم الحساب يبقى بيزنس أو كرييتور، وتعلّم عليه في صفحة الموافقة.');
  }
  const token = { accessToken, pageId: null }; // null بيمسح رقم الصفحة لو الحساب كان مربوط بالطريقة التانية
  return list.map(a => ({ net: 'instagram', conn: 'instagram', id: String(a.id), name: a.username ? '@' + a.username : 'حساب إنستجرام', token, canPublish: known ? got.has('instagram_content_publish') : null }));
}
// توكن اتعمل من لوحة تطبيق ميتا لحساب «مختبِر إنستجرام»: طريق ميتا للتجربة قبل مراجعة التطبيق
export async function connectToken(conn, raw, secret, { fetchFn = fetch } = {}) {
  if (conn !== 'instagram') throw new SocialError('المنصة دي مابتتربطش بتوكن.');
  const t = String(raw || '').trim(); if (!/^[\w.|-]{40,1000}$/.test(t)) throw new SocialError('التوكن مش مظبوط. انسخه كامل من ميتا والصقه تاني.');
  return igAccounts(t, AD_PLATFORMS.meta.clientId, secret, null, { fetchFn }, { pasted: true });
}
export async function freshToken(net, tok, secret, { fetchFn = fetch } = {}) {
  if (!tok?.refreshToken || (tok.expiresAt && tok.expiresAt > Date.now() + 120e3)) return tok;
  if (net === 'youtube') return { ...tok, ...(await ggl({ grant_type: 'refresh_token', refresh_token: tok.refreshToken }, secret, fetchFn)), refreshed: true };
  if (net === 'tiktok') return { ...tok, ...ttTok(await tiktok('/tt_user/oauth2/refresh_token/', null, { fetchFn, body: { client_id: AD_PLATFORMS.tiktok.clientId, client_secret: secret, grant_type: 'refresh_token', refresh_token: tok.refreshToken } })), refreshed: true };
  if (net === 'snapchat') return { ...tok, ...(await snapTok({ grant_type: 'refresh_token', refresh_token: tok.refreshToken }, secret, fetchFn)), refreshed: true };
  return tok;
}

// ─────────── الشكل الموحّد ───────────
export const num = v => { if (v == null || v === '' || typeof v === 'boolean') return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const add = (...xs) => { const ok = xs.filter(x => x != null); return ok.length ? ok.reduce((a, b) => a + b, 0) : null; };
const https = u => /^https:\/\//i.test(String(u || '')) ? String(u) : null;
const iso = v => { if (v == null || v === '') return null; const d = new Date(/^\d{9,11}$/.test(String(v)) ? v * 1000 : v); return isNaN(d) ? null : d.toISOString(); };
const cut = (s, n) => String(s || '').slice(0, n);
const post = o => ({ views: null, reach: null, likes: null, comments: null, shares: null, saves: null, ...o, engagement: add(o.likes, o.comments, o.shares, o.saves) });
const pair = (cur, prev) => cur == null && prev == null ? undefined : { cur: cur ?? null, prev: prev ?? null };
const clean = m => Object.fromEntries(Object.entries(m).filter(([, v]) => v));
const ymd = t => new Date(t).toISOString().slice(0, 10);
// الفترة = <days> يوم كاملين لحد امبارح، والفترة اللي قبلها بنفس الطول
export function range(days, now = Date.now()) {
  const end = Date.parse(ymd(now) + 'T00:00:00Z'), from = end - days * 864e5;
  return { from, end, prevFrom: from - days * 864e5 };
}
// أرقام الفترة: اللي المنصة مابترجّعوش بنجمعه من منشورات الفترة نفسها (من غير مقارنة لو منشورات الفترة اللي قبلها مش كاملة)
export function fillFromPosts(metrics, cur, prev) {
  const sum = (xs, k) => xs ? add(...xs.map(p => p[k])) : null, out = { ...metrics, posts: { cur: cur.length, prev: prev ? prev.length : null } };
  for (const k of ['views', 'reach', 'likes', 'comments', 'shares', 'saves']) if (!out[k] && k !== 'reach') { const p = pair(sum(cur, k), sum(prev, k)); if (p) out[k] = { ...p, fromPosts: true }; }
  if (!out.engagement) out.engagement = pair(add(...['likes', 'comments', 'shares', 'saves'].map(k => out[k]?.cur)), prev || metrics.likes ? add(...['likes', 'comments', 'shares', 'saves'].map(k => out[k]?.prev)) : null);
  return clean(out);
}
// يقرا صفحات منشورات لحد بداية الفترة اللي قبلها أو لحد السقف. done = وصلنا للبداية فعلًا
async function pages(next, stop, max = 200) {
  const out = []; let cur = null, done = false;
  do { const r = await next(cur); out.push(...r.items); cur = r.next; const last = r.items.at(-1); if (!cur || (last?.at && Date.parse(last.at) < stop)) { done = true; break; } } while (out.length < max);
  return { items: out, done };
}
const split = ({ items, done }, R) => { const t = p => Date.parse(p.at || 0);
  return { cur: items.filter(p => t(p) >= R.from), prev: done ? items.filter(p => t(p) >= R.prevFrom && t(p) < R.from) : null }; };

// ─────────── يوتيوب ───────────
async function ytStats(acc, tok, days, o) {
  const R = range(days), T = tok.accessToken;
  const c = (await google(YT, '/channels', T, { ...o, params: { part: 'statistics,contentDetails', id: acc.id } })).items?.[0];
  if (!c) throw new SocialError('القناة مش ظاهرة للمنصة.');
  const uploads = c.contentDetails?.relatedPlaylists?.uploads;
  const got = await pages(async pageToken => {
    const l = await google(YT, '/playlistItems', T, { ...o, params: { part: 'contentDetails', playlistId: uploads, maxResults: 50, pageToken } });
    const ids = (l.items || []).map(i => i.contentDetails?.videoId).filter(Boolean);
    const v = ids.length ? (await google(YT, '/videos', T, { ...o, params: { part: 'snippet,statistics', id: ids.join() } })).items || [] : [];
    return { next: l.nextPageToken, items: v.map(x => post({ id: x.id, net: 'youtube', kind: 'video', text: cut(x.snippet?.title, 220), url: `https://www.youtube.com/watch?v=${x.id}`, thumb: https(x.snippet?.thumbnails?.medium?.url || x.snippet?.thumbnails?.default?.url),
      at: iso(x.snippet?.publishedAt), views: num(x.statistics?.viewCount), likes: num(x.statistics?.likeCount), comments: num(x.statistics?.commentCount) })) };
  }, R.prevFrom).catch(e => { if (/playlist/i.test(e.message)) return { items: [], done: true }; throw e; }); // قناة لسه مافيهاش فيديوهات
  const KEYS = ['views', 'likes', 'comments', 'shares', 'subscribersGained', 'subscribersLost'];
  const rep = async (a, b) => { const r = await google(YTA, '', T, { ...o, params: { ids: `channel==${acc.id}`, startDate: ymd(a), endDate: ymd(b - 864e5), metrics: KEYS.join() } }); return Object.fromEntries((r.columnHeaders || []).map((h, i) => [h.name, num(r.rows?.[0]?.[i]) ?? 0])); };
  let m = {}, warn = null;
  try { const [a, b] = await Promise.all([rep(R.from, R.end), rep(R.prevFrom, R.from)]); m = clean({ views: pair(a.views, b.views), likes: pair(a.likes, b.likes), comments: pair(a.comments, b.comments), shares: pair(a.shares, b.shares), newFollowers: pair(a.subscribersGained - a.subscribersLost, b.subscribersGained - b.subscribersLost) }); }
  catch (e) { warn = e.message; }
  const s = split(got, R);
  return { followers: c.statistics?.hiddenSubscriberCount ? null : num(c.statistics?.subscriberCount), metrics: fillFromPosts(m, s.cur, s.prev), posts: s.cur, warn };
}
const ytC = (x, own) => { const s = x.snippet || {}; return { id: x.id, user: cut(s.authorDisplayName, 80), text: cut(s.textOriginal || s.textDisplay, 1500), at: iso(s.publishedAt), mine: s.authorChannelId?.value === own }; };
async function ytComments(acc, tok, o) {
  const T = tok.accessToken, j = await google(YT, '/commentThreads', T, { ...o, params: { part: 'snippet,replies', allThreadsRelatedToChannelId: acc.id, order: 'time', maxResults: 50, textFormat: 'plainText' } });
  const vids = [...new Set((j.items || []).map(t => t.snippet?.videoId).filter(Boolean))].slice(0, 50);
  const names = vids.length ? Object.fromEntries(((await google(YT, '/videos', T, { ...o, params: { part: 'snippet', id: vids.join() } })).items || []).map(v => [v.id, v.snippet?.title])) : {};
  return groupPosts((j.items || []).map(t => { const replies = (t.replies?.comments || []).map(r => ytC(r, acc.id)).reverse();
    return { postId: t.snippet?.videoId || acc.id, text: names[t.snippet?.videoId] || '', url: t.snippet?.videoId ? `https://www.youtube.com/watch?v=${t.snippet.videoId}&lc=${t.id}` : null,
      c: { ...ytC(t.snippet.topLevelComment, acc.id), id: t.id, replies, canReply: t.snippet?.canReply !== false } }; }));
}

// ─────────── ميتا ───────────
const FB_M = { page_media_view: 'views', page_total_media_view_unique: 'reach', page_post_engagements: 'engagement', page_daily_follows: 'newFollowers' };
// رقم واحد وقع مايوقعش الباقي: ميتا بترفض الطلب كله لو اسم رقم واحد اتلغى، فلو رفض بنسأل كل رقم لوحده
async function metaSum(id, T, names, params, read, o) {
  const ask = async list => Object.fromEntries((((await meta(`${id}/insights`, T, { ...o, params: { ...params, metric: list.join() } })).data) || []).map(x => [x.name, read(x)]));
  try { return await ask(names); }
  catch (e) { if (['auth'].includes(e.kind) || names.length < 2) throw e;
    const rs = await Promise.allSettled(names.map(n => ask([n]))); if (rs.every(r => r.reason)) throw rs[0].reason; return Object.assign({}, ...rs.map(r => r.value || {})); }
}
const unix = t => Math.floor(t / 1000);
async function fbStats(acc, tok, days, o) {
  const R = range(days), T = tok.accessToken, F = 'id,message,story,created_time,permalink_url,full_picture,shares,comments.summary(true).limit(0),reactions.summary(true).limit(0),attachments{media_type}';
  const page = await meta(acc.id, T, { ...o, params: { fields: 'followers_count' } });
  // المدى (reach) عدد ناس مختلفين فمايتجمعش يوم على يوم: بناخد رقم آخر 7 أو 28 يوم اللي ميتا حاسباه، وفي 90 يوم مابنعرضهوش
  const uniq = days === 7 ? 'week' : days === 30 ? 'days_28' : null, sumDays = x => add(...(x.values || []).map(v => num(v.value))), last = x => num(x.values?.at(-1)?.value);
  const ask = async (a, b) => { const day = await metaSum(acc.id, T, Object.keys(FB_M).filter(k => FB_M[k] !== 'reach'), { period: 'day', since: unix(a), until: unix(b) }, sumDays, o);
    const u = uniq ? await metaSum(acc.id, T, ['page_total_media_view_unique'], { period: uniq, since: unix(b - 864e5), until: unix(b) }, last, o).catch(() => ({})) : {}; return { ...day, ...u }; };
  let m = {}, warn = null;
  try { const [a, b] = await Promise.all([ask(R.from, R.end), ask(R.prevFrom, R.from)]); m = clean(Object.fromEntries(Object.entries(FB_M).map(([k, n]) => [n, pair(a[k], b[k])]))); }
  catch (e) { if (e.kind === 'auth') throw e; warn = e.message; }
  const list = async fields => pages(async after => { const j = await meta(`${acc.id}/published_posts`, T, { ...o, params: { fields, limit: 50, since: unix(R.prevFrom), after } });
    return { next: j.paging?.next ? j.paging.cursors?.after : null, items: (j.data || []).map(p => post({ id: p.id, net: 'facebook', kind: /video|reel/i.test(p.attachments?.data?.[0]?.media_type || '') ? 'video' : /album/i.test(p.attachments?.data?.[0]?.media_type || '') ? 'carousel' : 'image', text: cut(p.message || p.story, 220), url: https(p.permalink_url), thumb: https(p.full_picture),
      at: iso(p.created_time), views: num(p.insights?.data?.[0]?.values?.[0]?.value), likes: num(p.reactions?.summary?.total_count), comments: num(p.comments?.summary?.total_count), shares: num(p.shares?.count) ?? 0 })) }; }, R.prevFrom);
  const s = split(await list(F + ',insights.metric(post_media_view)').catch(e => { if (e.kind === 'auth') throw e; return list(F); }), R);
  return { followers: num(page.followers_count), metrics: fillFromPosts(m, s.cur, s.prev), posts: s.cur, warn };
}
const IG_M = { views: 'views', reach: 'reach', total_interactions: 'engagement', likes: 'likes', comments: 'comments', shares: 'shares', saves: 'saves' };
async function igStats(acc, tok, days, o) {
  const R = range(days), T = tok.accessToken, me = await meta(acc.id, T, { ...o, params: { fields: 'followers_count' } });
  // أقصى مدة في الطلب الواحد 30 يوم: بنقسم ونجمع، ما عدا المدى (ناس مختلفين) بيتعرض للفترات القصيرة بس
  const ask = async (a, b) => { const parts = []; for (let x = a; x < b; x += 30 * 864e5) parts.push([x, Math.min(b, x + 30 * 864e5)]);
    const rs = await Promise.all(parts.map(([x, y]) => metaSum(acc.id, T, Object.keys(IG_M), { metric_type: 'total_value', period: 'day', since: unix(x), until: unix(y) }, v => num(v.total_value?.value), o)));
    return Object.fromEntries(Object.keys(IG_M).map(k => [k, k === 'reach' && rs.length > 1 ? null : add(...rs.map(r => r[k]))])); };
  let m = {}, warn = null;
  try { const [a, b] = await Promise.all([ask(R.from, R.end), ask(R.prevFrom, R.from)]); m = clean(Object.fromEntries(Object.entries(IG_M).map(([k, n]) => [n, pair(a[k], b[k])]))); }
  catch (e) { if (e.kind === 'auth') throw e; warn = e.message; }
  if (days <= 30) { // متابعين جداد: ميتا بترجّعها لآخر 30 يوم بس، فمفيش مقارنة
    const f = await meta(`${acc.id}/insights`, T, { ...o, params: { metric: 'follower_count', period: 'day', since: unix(Math.max(R.from, R.end - 29 * 864e5)), until: unix(R.end) } }).catch(() => null);
    const n = add(...(f?.data?.[0]?.values || []).map(v => num(v.value))); if (n != null) m.newFollowers = { cur: n, prev: null };
  }
  const F = 'id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count';
  const list = async fields => pages(async after => { const j = await meta(`${acc.id}/media`, T, { ...o, params: { fields, limit: 50, after } });
    return { next: j.paging?.next ? j.paging.cursors?.after : null, items: (j.data || []).map(p => { const i = Object.fromEntries((p.insights?.data || []).map(x => [x.name, num(x.values?.[0]?.value)]));
      return post({ id: p.id, net: 'instagram', kind: p.media_type === 'CAROUSEL_ALBUM' ? 'carousel' : p.media_type === 'VIDEO' ? 'video' : 'image', text: cut(p.caption, 220), url: https(p.permalink), thumb: https(p.thumbnail_url || (p.media_type === 'VIDEO' ? null : p.media_url)),
        at: iso(p.timestamp), views: i.views ?? null, reach: i.reach ?? null, likes: num(p.like_count), comments: num(p.comments_count), shares: i.shares ?? null, saves: i.saved ?? null }); }) }; }, R.prevFrom);
  const s = split(await list(F + ',insights.metric(views,reach,shares,saved)').catch(e => { if (e.kind === 'auth') throw e; return list(F); }), R);
  return { followers: num(me.followers_count), metrics: fillFromPosts(m, s.cur, s.prev), posts: s.cur, warn };
}
async function fbComments(acc, tok, o) {
  const C = 'id,message,from,created_time,can_comment', j = await meta(`${acc.id}/published_posts`, tok.accessToken, { ...o, params: { limit: 20, fields: `id,message,permalink_url,comments.limit(25).order(reverse_chronological){${C},comments.limit(10){${C}}}` } });
  const one = c => ({ id: c.id, user: cut(c.from?.name || 'عميل', 80), text: cut(c.message || '📎 صورة أو ملصق', 1500), at: iso(c.created_time), mine: String(c.from?.id) === acc.id });
  return groupPosts((j.data || []).flatMap(p => (p.comments?.data || []).map(c => ({ postId: p.id, text: p.message, url: https(p.permalink_url), c: { ...one(c), canReply: c.can_comment !== false, replies: (c.comments?.data || []).map(one) } }))));
}
async function igComments(acc, tok, o) {
  const C = 'id,text,username,timestamp,from', j = await meta(`${acc.id}/media`, tok.accessToken, { ...o, params: { limit: 20, fields: `id,caption,permalink,username,comments.limit(25){${C},replies.limit(10){${C}}}` } });
  return groupPosts((j.data || []).flatMap(p => { const me = p.username || acc.name.replace(/^@/, ''), one = c => ({ id: c.id, user: cut(c.username || c.from?.username || 'عميل', 80), text: cut(c.text, 1500), at: iso(c.timestamp), mine: (c.username || c.from?.username) === me });
    return (p.comments?.data || []).map(c => ({ postId: p.id, text: p.caption, url: https(p.permalink), c: { ...one(c), canReply: true, replies: (c.replies?.data || []).map(one) } })); }));
}

// ─────────── تيك توك ───────────
async function ttVideos(acc, tok, stop, o, max) {
  return pages(async cursor => { const d = await tiktok('/business/video/list/', tok.accessToken, { ...o, params: { business_id: acc.id, max_count: 20, cursor, fields: ['item_id', 'caption', 'share_url', 'thumbnail_url', 'create_time', 'media_type', 'likes', 'comments', 'shares', 'favorites', 'video_views', 'reach'] } });
    return { next: d.has_more ? d.cursor : null, items: (d.videos || []).map(v => post({ id: String(v.item_id), net: 'tiktok', kind: /photo/i.test(v.media_type || '') ? 'carousel' : 'video', text: cut(v.caption, 220), url: https(v.share_url), thumb: https(v.thumbnail_url), at: iso(v.create_time),
      views: num(v.video_views), reach: num(v.reach), likes: num(v.likes), comments: num(v.comments), shares: num(v.shares), saves: num(v.favorites) })) }; }, stop, max);
}
async function ttStats(acc, tok, days, o) {
  const R = range(days), base = { business_id: acc.id };
  const me = await tiktok('/business/get/', tok.accessToken, { ...o, params: { ...base, fields: ['followers_count'] } });
  let m = {}, warn = null;
  if (days <= 30) try { // تيك توك بيرجّع آخر 60 يوم بس
    const d = await tiktok('/business/get/', tok.accessToken, { ...o, params: { ...base, start_date: ymd(Math.max(R.prevFrom, R.end - 59 * 864e5)), end_date: ymd(R.end - 864e5), fields: ['video_views', 'likes', 'comments', 'shares', 'daily_new_followers', 'daily_lost_followers'] } });
    const rows = d.metrics || [], cut0 = ymd(R.from), S = (k, cur) => add(...rows.filter(r => (r.date >= cut0) === cur).map(r => num(r[k])));
    const nf = c => { const g = S('daily_new_followers', c); return g == null ? null : g - (S('daily_lost_followers', c) || 0); };
    m = clean({ views: pair(S('video_views', true), S('video_views', false)), likes: pair(S('likes', true), S('likes', false)), comments: pair(S('comments', true), S('comments', false)), shares: pair(S('shares', true), S('shares', false)), newFollowers: pair(nf(true), nf(false)) });
  } catch (e) { if (e.kind === 'auth') throw e; warn = e.message; }
  const s = split(await ttVideos(acc, tok, R.prevFrom, o), R);
  return { followers: num(me.followers_count), metrics: fillFromPosts(m, s.cur, s.prev), posts: s.cur, warn };
}
async function ttComments(acc, tok, o) {
  const { items } = await ttVideos(acc, tok, 0, o, 40), vids = items.filter(v => v.comments).slice(0, 12);
  const one = c => ({ id: String(c.comment_id), user: cut(c.display_name || c.username || 'عميل', 80), text: cut(c.text, 1500), at: iso(c.create_time), mine: c.owner === true });
  const rs = await Promise.allSettled(vids.map(v => tiktok('/business/comment/list/', tok.accessToken, { ...o, params: { business_id: acc.id, video_id: v.id, include_replies: true, sort_field: 'create_time', sort_order: 'desc', max_count: 30 } })));
  if (vids.length && rs.every(r => r.reason)) throw rs[0].reason;
  return groupPosts(rs.flatMap((r, i) => (r.value?.comments || []).map(c => ({ postId: vids[i].id, text: vids[i].text, url: vids[i].url, c: { ...one(c), canReply: true, replies: (c.reply_list || []).map(one) } }))));
}

// ─────────── الواجهة الموحّدة ───────────
const STATS = { youtube: ytStats, facebook: fbStats, instagram: igStats, tiktok: ttStats };
const COMMENTS = { youtube: ytComments, facebook: fbComments, instagram: igComments, tiktok: ttComments };
export async function accountStats(acc, tok, days, { fetchFn = fetch } = {}) {
  const r = await STATS[acc.net](acc, tok, days, { fetchFn }), posts = r.posts.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return { ...r, posts: posts.slice(0, 80), postsCut: Math.max(0, posts.length - 80) };
}
// التعليقات متجمعة بالمنشور، الأحدث الأول. تعليقات الحساب نفسه مابتتعرضش كتعليق عميل، والتعليق اتردّ عليه لو الحساب رد تحته
export function groupPosts(rows) {
  const by = new Map();
  for (const { postId, text, url, c } of rows) { if (c.mine || !c.id) continue;
    const p = by.get(postId) || { postId: String(postId), text: cut(text, 160), url, comments: [] }; by.set(postId, p); p.comments.push({ ...c, id: String(c.id), replied: c.replies.some(r => r.mine) }); }
  const out = [...by.values()], newest = p => p.comments.reduce((m, c) => c.at > m ? c.at : m, '');
  for (const p of out) p.comments.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return out.sort((a, b) => newest(b).localeCompare(newest(a)));
}
export const accountComments = (acc, tok, { fetchFn = fetch } = {}) => COMMENTS[acc.net](acc, tok, { fetchFn });
const ID = /^[\w.\-]{1,200}$/;
export async function replyComment(acc, tok, { postId, commentId, text }, { fetchFn = fetch } = {}) {
  if (!ID.test(String(commentId || '')) || !ID.test(String(postId || ''))) throw new SocialError('التعليق مش محدد.');
  const T = tok.accessToken, o = { fetchFn };
  if (acc.net === 'youtube') return google(YT, '/comments', T, { ...o, params: { part: 'snippet' }, body: { snippet: { parentId: commentId, textOriginal: text } } });
  if (acc.net === 'tiktok') return tiktok('/business/comment/reply/create/', T, { ...o, body: { business_id: acc.id, video_id: postId, comment_id: commentId, text } });
  return meta(`${commentId}/${acc.net === 'instagram' ? 'replies' : 'comments'}`, T, { ...o, body: { message: text } });
}

// الرسائل (ميتا بس): بتوكن الصفحة، أو بتوكن الحساب لو إنستجرام داخل بنفسه، فمحادثة حساب تاني ميتا نفسها بترفضها
const inboxOf = (acc, tok) => tok.pageId || acc.id;
const selfIds = (acc, tok) => new Set([acc.id, tok.pageId]);
export async function conversations(acc, tok, { after, fetchFn = fetch } = {}) {
  const j = await meta(`${inboxOf(acc, tok)}/conversations`, tok.accessToken, { fetchFn, params: { platform: acc.net === 'instagram' ? 'instagram' : 'messenger', limit: 25, after, fields: 'id,updated_time,unread_count,participants,messages.limit(1){message,from,created_time}' } });
  const me = selfIds(acc, tok);
  return { next: j.paging?.next ? j.paging.cursors?.after || null : null, items: (j.data || []).map(c => { const who = (c.participants?.data || []).find(p => !me.has(String(p.id))), m = c.messages?.data?.[0];
    return { id: String(c.id), name: cut(who?.name || who?.username || 'عميل', 80), last: cut(m?.message || (m ? '📎 مرفق' : ''), 200), mine: me.has(String(m?.from?.id)), unread: num(c.unread_count) || 0, at: iso(c.updated_time) }; }) };
}
async function thread(acc, tok, id, o) {
  if (!ID.test(String(id || ''))) throw new SocialError('المحادثة مش محددة.');
  const j = await meta(String(id), tok.accessToken, { ...o, params: { fields: 'participants,messages.limit(20){id,message,from,created_time}' } }), me = selfIds(acc, tok);
  const who = (j.participants?.data || []).find(p => !me.has(String(p.id)));
  return { to: who?.id ? String(who.id) : null, items: (j.messages?.data || []).map(m => ({ id: String(m.id), mine: me.has(String(m.from?.id)), text: cut(m.message || '📎 مرفق (افتحه من صندوق ميتا)', 4000), at: iso(m.created_time) })).reverse() };
}
export const messages = async (acc, tok, id, { fetchFn = fetch } = {}) => (await thread(acc, tok, id, { fetchFn })).items;
export async function sendMessage(acc, tok, id, text, { fetchFn = fetch } = {}) {
  const { to } = await thread(acc, tok, id, { fetchFn }); // المستلم بييجي من المحادثة نفسها، مش من المتصفح
  if (!to) throw new SocialError('مش لاقي العميل في المحادثة دي.');
  return meta(`${inboxOf(acc, tok)}/messages`, tok.accessToken, { fetchFn, body: { recipient: { id: to }, messaging_type: 'RESPONSE', message: { text } } });
}

// ─────────── من غير ربط: رقم المتابعين من البروفايل العام (سناب دايمًا، وتيك توك لحد ما يتربط) ───────────
export const cleanUser = u => { const m = String(u || '').trim().replace(/^https?:\/\/[^/]+\/(add\/)?@?/i, '').replace(/^@/, '').split(/[/?#]/)[0]; return /^[\w.\-]{2,40}$/.test(m) ? m : null; };
export function parseSnapProfile(html) {
  const m = String(html).match(/"subscriberCount":\s*"?([\d.,]+\s*[KMB]?)"?/i);
  return m ? { followers: compact(m[1]) } : null;
}
export async function publicStats(net, user, { fetchFn = fetch } = {}) {
  const u = cleanUser(user), base = { id: `public_${net}`, net, name: '@' + u, public: true, followers: null, metrics: {}, posts: [], postsCut: 0 };
  if (!u) return null;
  if (net !== 'snapchat') { const r = await fetchProfileStats(net, u, { fetchImpl: fetchFn }); return { ...base, followers: r.followers ?? null, error: r.error || null }; }
  try {
    const r = await fetchFn(`https://www.snapchat.com/add/${u}`, { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36', Accept: 'text/html' } });
    const p = r.ok ? parseSnapProfile(await r.text()) : null;
    return { ...base, followers: p?.followers ?? null, error: p ? null : 'البروفايل العام مش مبيّن عدد المتابعين.' };
  } catch { return { ...base, error: 'سناب ماردّش.' }; }
}

// ─────────── سناب عن طريق OneUp لحد ما يتربط مباشرة ───────────
// الأرقام محتاجة باقة OneUp فيها التحليلات (مش Basic). لو مرفوضة بيرجع اللي اتنشر من OneUp بس مع ملاحظة، ولو الباقة اترقّت الأرقام بتظهر لوحدها.
const ONEUP_DATA = 'https://analyze.oneupapp.io/api', ONEUP_API = 'https://www.oneupapp.io/api';
const oneupAt = t => { const d = new Date(String(t || '').replace(' ', 'T') + '+03:00'); return isNaN(d) ? null : d.toISOString(); }; // حساب OneUp بتوقيت الرياض
const real = v => v && v !== 'NA' ? String(v) : null;
const lower = v => String(v || '').trim().replace(/^@/, '').toLowerCase();
export async function snapOneup({ id, name }, { apiKey, user, others = [] }, days, { fetchFn = fetch, now = Date.now() } = {}) {
  const u = cleanUser(user) || cleanUser(name);
  const out = { id: 'oneup_snapchat', net: 'snapchat', name: u ? '@' + u : name, via: 'oneup', public: true, url: u ? `https://www.snapchat.com/add/${u}` : null, followers: null, metrics: {}, posts: [], postsCut: 0 };
  const p = { apiKey, social_network_id: id, preset: `last_${days}_days`, timezone: 'Asia/Riyadh' };
  const get = async (base, path, q) => { const { ok, status, j } = await http('OneUp', `${base}/${path}?${qs(q)}`, {}, fetchFn);
    if (!ok || !j || j.success === false || j.error === true || j.error === 'true') { const m = String(j?.message || j?.error || status); throw new SocialError('OneUp: ' + m.slice(0, 200), /plan|upgrade/i.test(m) ? 'plan' : null); }
    return j.data; };
  try {
    const [o, ps] = await Promise.all([get(ONEUP_DATA, 'snapchat/overview', p), get(ONEUP_DATA, 'snapchat/posts', p)]);
    const num = v => v == null || v === '' || !Number.isFinite(+v) ? null : +v, M = Object.fromEntries((o?.metrics || []).map(m => [m.key, { cur: num(m.value_current_period), prev: num(m.value_last_period) }]));
    const add = k => { const xs = ['likes', 'comments', 'shares'].map(x => M[x]?.[k]).filter(v => v != null); return xs.length ? xs.reduce((a, b) => a + b, 0) : null; };
    const list = (ps?.posts || []).map(x => { const s = x.stats || {}, v = k => num(s[k]), video = /video/i.test(x.media_type || x.format || '');
      return { id: String(x.id), net: 'snapchat', kind: video ? 'video' : 'image', text: real(x.text) || '', url: real(x.permalink), thumb: video ? null : real(x.media_url), at: oneupAt(x.timestamp), views: v('views'), reach: null, likes: v('likes'), comments: v('comments'), shares: v('shares'), saves: null, engagement: (v('likes') || 0) + (v('comments') || 0) + (v('shares') || 0) }; });
    return { ...out, public: false, note: 'عن طريق OneUp', followers: num(o?.total_followers), posts: list.slice(0, 80), postsCut: Math.max(0, list.length - 80),
      metrics: { views: M.views, comments: M.comments, posts: M.posts, engagement: { cur: add('cur'), prev: add('prev') } } };
  } catch (e) {
    if (e.kind !== 'plan') return { ...out, error: e.message };
  }
  out.note = 'المتابعين والمشاهدات محتاجين باقة OneUp أعلى من Basic. الظاهر هنا اللي اتنشر من OneUp بس.';
  // OneUp بيرجّع اسم الحساب من غير نوعه، فلو نفس الاسم على منصة تانية مانخمّنش
  const mine = new Set([u, name].filter(Boolean).map(lower)); others.forEach(x => mine.delete(lower(x)));
  const from = now - days * 864e5;
  try {
    for (let start = 0, i = 0; mine.size && i < 6; i++, start += 50) {
      const rows = await get(ONEUP_API, 'getpublishedposts', { apiKey, start }) || [];
      for (const r of rows) { const at = oneupAt(r.created_at); if (!mine.has(lower(r.social_network_username)) || !at || Date.parse(at) < from) continue;
        const img = real(r.content_image)?.split('~~')[0] || null;
        out.posts.push({ id: String(r.post_id), net: 'snapchat', kind: real(r.video_url) ? 'video' : 'image', text: (real(r.content) || '').replace('~~~', '\n'), url: null, thumb: img, at, views: null, reach: null, likes: null, comments: null, shares: null, saves: null, engagement: null }); }
      if (rows.length < 50 || Date.parse(oneupAt(rows.at(-1).created_at)) < from) break;
    }
    out.metrics = { posts: { cur: out.posts.length, prev: null } };
  } catch (e) { out.error = e.message; }
  return out;
}
