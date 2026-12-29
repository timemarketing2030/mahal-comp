// مقالات موقع ووردبريس من داش السيو: قراية وتعديل ومسودة ونشر، لأي براند متجره ووكومرس.
// الدخول بـ «Application Password» بيوافق عليه أدمن الموقع مرة واحدة (seoPostsStart). السيرفر بيلمس المقالات وصورها بس.
import { WOO_UA, hostGuard } from './woo-http.js';
import { pluginOf } from './seo-edit.js';

export const STATUSES = ['publish', 'draft'];
export const MAX_CONTENT = 400_000, MAX_IMAGE = 5_000_000;
const line = s => String(s ?? '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const decode = s => String(s ?? '').replace(/&(?:#(\d+)|#x([\da-f]+)|([a-z]+));/gi, (m, d, x, n) => d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : ENT[n.toLowerCase()] ?? m);

// io لكل نداءات ووردبريس. الأخطاء بكلام مفهوم.
export function wpClient({ url, user, pass }, fetchFn = fetch) {
  const H = { Authorization: 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64'), 'User-Agent': WOO_UA, Accept: 'application/json' };
  const guard = hostGuard();
  return async (method, path, body, extra = {}) => {
    const raw = body instanceof Uint8Array;
    const r = await guard(await fetchFn(`${url}/wp-json/${path}`, { method, headers: { ...H, ...(body ? { 'Content-Type': 'application/json' } : {}), ...extra }, ...(body ? { body: raw ? body : JSON.stringify(body) } : {}), signal: AbortSignal.timeout(60000) }));
    const j = await r.json().catch(() => null);
    if (r.status === 401) throw new Error('الموقع رفض دخول المنصة. مدير النظام يربط المقالات من تاني من الإدارة ← سيرش كونسول وأناليتكس.');
    if (!r.ok) throw new Error(`الموقع رد ${r.status}: ${line(j?.message || '').slice(0, 200) || 'من غير سبب'}`);
    if (j == null) throw new Error('الموقع رد بحاجة مش مفهومة. جرّب تاني.');
    return j;
  };
}

// الموافقة بترجع كلمة المرور في لينك الرجوع (وبيتسجل في اللوج)، فبنعمل بيها واحدة جديدة ونلغي الأولى
export async function rotatePassword(cred, fetchFn = fetch) {
  const wp = wpClient(cred, fetchFn), base = 'wp/v2/users/me/application-passwords';
  const first = await wp('GET', `${base}/introspect`);
  const next = await wp('POST', base, { name: 'Mahal Comp (المقالات)' });
  if (!next.password || !first.uuid) throw new Error('الموقع ماعملش المفتاح. جرّب تاني.');
  const fresh = { ...cred, pass: next.password };
  await wpClient(fresh, fetchFn)('DELETE', `${base}/${first.uuid}`);
  return fresh;
}

// كود بيتنفذ ماينزلش من هنا. اللي كان موجود في المقال أصلًا بيفضل.
const RISK = [/<script\b/gi, /<iframe\b/gi, /<(?:object|embed|form)\b/gi, /<[^>]+\son\w+\s*=/gi, /javascript:/gi];
export const riskyAdded = (before, after) => RISK.some(re => (String(after).match(re) || []).length > (String(before || '').match(re) || []).length);

export function cleanPost(v, before = {}, isNew = false) {
  const out = {};
  if (v.title != null) { out.title = line(v.title).slice(0, 300); if (!out.title) throw new Error('اكتب عنوان المقال.'); }
  if (v.content != null) {
    out.content = String(v.content);
    if (out.content.length > MAX_CONTENT) throw new Error('المقال أكبر من المسموح. الصور ترفعها بزرار الصورة مش باللصق.');
    if (/src=["']?data:/i.test(out.content)) throw new Error('فيه صورة ملصوقة جوه الكلام. شيلها وارفعها بزرار «صورة».');
    if (riskyAdded(before.content, out.content)) throw new Error('الكلام فيه كود (script أو iframe). شيله واحفظ تاني.');
  }
  if (v.status != null) { if (!STATUSES.includes(v.status)) throw new Error('حالة مش معروفة.'); out.status = v.status; }
  if (v.category != null && +v.category > 0) out.categories = [+v.category, ...(before.categories || []).slice(1).filter(c => c !== +v.category)];
  if (v.media != null) out.featured_media = Math.max(0, +v.media || 0);
  // لينك المقال المنشور مابيتغيرش من هنا (بيكسر الصفحة في جوجل)
  if (v.slug && (isNew || before.status !== 'publish')) out.slug = line(v.slug).toLowerCase().replace(/[\s_]+/g, '-').replace(/[^\p{L}\p{N}-]/gu, '').slice(0, 100);
  if (isNew) { if (!out.title) throw new Error('اكتب عنوان المقال.'); out.status = 'draft'; }
  return out;
}
export const cleanMeta = v => v ? { title: line(v.title).slice(0, 200), desc: line(v.desc).slice(0, 500), ...(v.kw != null ? { kw: line(v.kw).slice(0, 60) } : {}) } : null;

// العنوان والوصف زي ما جوجل بيشوفهم في الصفحة نفسها
export function headSeo(html) {
  const s = String(html), meta = [...s.matchAll(/<meta\b[^>]*>/gi)].map(m => m[0]).find(m => /name=["']description["']/i.test(m));
  return { title: line(decode(s.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '')), desc: line(decode(meta?.match(/content="([^"]*)"/i)?.[1] ?? meta?.match(/content='([^']*)'/i)?.[1] ?? '')) };
}
export async function liveSeo(link, fetchFn = fetch) {
  const u = new URL(link); u.searchParams.set('mahal', Date.now());
  const r = await fetchFn(u, { headers: { 'User-Agent': WOO_UA }, signal: AbortSignal.timeout(25000) }).catch(() => null);
  return r?.ok ? headSeo(await r.text()) : null;
}

const text = x => decode(line(x?.raw ?? x?.rendered ?? ''));
export const listRow = p => ({ id: p.id, title: text(p.title), status: p.status, link: p.link, slug: decodeURIComponent(p.slug || ''), modified: p.modified_gmt, date: p.date_gmt });
export const fullPost = p => ({ ...listRow(p), content: p.content?.raw ?? '', categories: p.categories || [], media: p.featured_media || 0 });
// اللي بيرجع بالترجيع
export const snapshot = (p, seo) => ({ title: p.title, content: p.content, status: p.status, categories: p.categories, media: p.media, seo: seo || null });
export const restoreBody = b => ({ title: b.title, content: b.content, status: b.status, categories: b.categories, featured_media: b.media });

export async function siteInfo(url, fetchFn = fetch) {
  const r = await fetchFn(`${url}/wp-json/`, { headers: { 'User-Agent': WOO_UA }, signal: AbortSignal.timeout(20000) }).catch(() => null), j = r?.ok ? await r.json().catch(() => null) : null;
  return { plugin: pluginOf(j?.namespaces), authorize: j?.authentication?.['application-passwords']?.endpoints?.authorization || null };
}
export const writeMeta = (wp, id, m, type = 'post') => wp('POST', 'rankmath/v1/updateMeta', { objectType: type, objectID: +id, meta: { rank_math_title: m.title, rank_math_description: m.desc, ...(m.kw != null ? { rank_math_focus_keyword: m.kw } : {}) } });

// أقسام المتجر: الاسم واللينك للقراية بس، والتعديل للكلام وسيو جوجل
export const catRow = c => ({ id: c.id, name: decode(line(c.name)), count: +c.count || 0, link: c.link, parent: c.parent || 0, content: String(c.description || '') });
export function cleanCat(v, before = {}) {
  if (v.content == null) return null;
  return cleanPost({ content: v.content }, before).content;
}
export const sameCat = (a, b) => ['content'].every(k => String(a?.[k] ?? '').replace(/\s+/g, ' ').trim() === String(b?.[k] ?? '').replace(/\s+/g, ' ').trim());

export function imageOf({ name, type, data }) {
  const ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[type];
  if (!ext) throw new Error('الصورة لازم تكون JPG أو PNG أو WebP.');
  const buf = Buffer.from(String(data || ''), 'base64');
  if (!buf.length || buf.length > MAX_IMAGE) throw new Error('الصورة لازم تكون أقل من 5 ميجا.');
  const ok = ext === 'jpg' ? buf[0] === 0xff && buf[1] === 0xd8 : ext === 'png' ? buf.subarray(1, 4).toString() === 'PNG' : buf.subarray(8, 12).toString() === 'WEBP';
  if (!ok) throw new Error('الملف ده مش صورة سليمة.');
  const safe = line(name).replace(/\.\w+$/, '').replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'article';
  return { buf: new Uint8Array(buf), file: `${safe}.${ext}` };
}
