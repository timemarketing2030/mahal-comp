// نسخة تلقائية من functions/src/post-checks.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// فحص المقال قبل النشر: نفس الحساب في الشاشة وهي بتكتب وعلى السيرفر وقت النشر.
// must = لازم يتظبط قبل النشر. الباقي نصيحة. الأرقام من قواعد السيو بتاعة البراند (limits).
const norm = x => String(x ?? '').replace(/[ًٌٍَُِّْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim().toLowerCase();
const plain = html => String(html || '').replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/\s+/g, ' ').trim();
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));
const val = m => (m ? m[1] ?? m[2] ?? '' : '').trim();
export const POST_WORDS = 300, KW_MAX = 60;

export function postStats(html, host = '') {
  const s = String(html || ''), imgs = [...s.matchAll(/<img\b[^>]*>/gi)].map(m => m[0]);
  const links = [...s.matchAll(/<a\b[^>]*>/gi)].map(m => val(attr(m[0], 'href'))).filter(Boolean);
  const inside = u => /^\/(?!\/)/.test(u) || (host && u.replace(/^https?:\/\/(www\.)?/i, '').startsWith(host.replace(/^www\./, '')));
  const words = plain(s);
  return { words: words ? words.split(' ').length : 0, heads: [...s.matchAll(/<h[23]\b[^>]*>([\s\S]*?)<\/h[23]>/gi)].map(m => plain(m[1])).filter(Boolean),
    h1: /<h1\b/i.test(s), images: imgs.length, noAlt: imgs.filter(i => !val(attr(i, 'alt'))).length, inner: links.filter(inside).length, intro: words.slice(0, 600) };
}

// v: { title, content, media, seo: { title, desc }, kw, host } · hasMeta: الموقع بيقبل عنوان ووصف جوجل من هنا
export function postChecks(v, L, hasMeta = true) {
  const st = postStats(v.content, v.host), out = [], add = (ok, text, must = false) => out.push({ ok: !!ok, text, must });
  const t = String(v.seo?.title || '').trim().length, d = String(v.seo?.desc || '').trim().length;
  const range = (n, lo, hi) => n < lo ? `زوّد ${lo - n} حرف` : `اختصر ${n - hi} حرف`;
  add(String(v.title || '').trim(), String(v.title || '').trim() ? 'عنوان المقال مكتوب' : 'اكتب عنوان المقال', true);
  add(v.media, v.media ? 'صورة المقال متحطة' : 'حط صورة المقال', true);
  if (hasMeta) {
    add(t >= L.titleMin && t <= L.titleMax, t >= L.titleMin && t <= L.titleMax ? 'العنوان في جوجل طوله مظبوط' : `العنوان في جوجل: ${range(t, L.titleMin, L.titleMax)}`, true);
    add(d >= L.descMin && d <= L.descMax, d >= L.descMin && d <= L.descMax ? 'الوصف في جوجل طوله مظبوط' : `الوصف في جوجل: ${range(d, L.descMin, L.descMax)}`, true);
  }
  add(!st.noAlt, st.noAlt ? `${st.noAlt} صورة جوه المقال من غير وصف` : 'كل صور المقال ليها وصف', true);
  add(st.words >= POST_WORDS, st.words >= POST_WORDS ? `المقال ${st.words} كلمة` : `المقال ${st.words} كلمة، الأحسن ${POST_WORDS} أو أكتر`);
  add(st.heads.length >= 2, st.heads.length >= 2 ? `${st.heads.length} عناوين جوه المقال` : 'قسّم المقال بعنوانين فرعيين على الأقل');
  add(st.inner, st.inner ? 'فيه لينك لصفحة من المتجر' : 'حط لينك لمنتج أو قسم من المتجر');
  if (st.h1) add(false, 'فيه عنوان H1 جوه المقال. خليه «عنوان» عادي');
  const kw = norm(v.kw);
  if (!kw) add(false, 'اكتب الكلمة المفتاحية عشان نفحص مكانها');
  else {
    const has = (ok, where) => add(ok, ok ? `الكلمة المفتاحية في ${where}` : `حط الكلمة المفتاحية في ${where}`);
    if (hasMeta) { has(norm(v.seo?.title).includes(kw), 'العنوان في جوجل'); has(norm(v.seo?.desc).includes(kw), 'الوصف في جوجل'); }
    has(norm(st.intro).includes(kw), 'أول المقال'); has(st.heads.some(x => norm(x).includes(kw)), 'عنوان فرعي');
  }
  return out;
}
export const blockers = list => list.filter(c => c.must && !c.ok).map(c => c.text);
