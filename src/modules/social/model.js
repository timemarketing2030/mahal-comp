// حسابات داشبورد السوشيال: المجموع والمقارنة وتقييم كل منصة والاقتراحات. من غير واجهة عشان تتختبر لوحدها.
// كل حاجة مبنية على أرقام البراند نفسه وفترته اللي فاتت (مفيش متوسطات سوق من برّه)، وكل درجة واقتراح معاهم سببهم.
export const NETS = { instagram: ['إنستجرام', '📸'], facebook: ['فيسبوك', '📘'], tiktok: ['تيك توك', '🎵'], youtube: ['يوتيوب', '▶️'], snapchat: ['سناب شات', '👻'] };
export const netName = n => NETS[n]?.[0] || n;
export const netIcon = n => NETS[n]?.[1] || '🌐';
export const KINDS = { video: 'فيديو', image: 'صورة', carousel: 'كاروسيل' };
export const POSTS_PER_WEEK = 3;

const has = v => v != null && Number.isFinite(v);
export const sum = xs => { const ok = xs.filter(has); return ok.length ? ok.reduce((a, b) => a + b, 0) : null; };
export const change = (cur, prev) => has(cur) && has(prev) && prev > 0 ? Math.round((cur - prev) / prev * 100) : null;

// المجموع على كل المنصات. المقارنة من المنصات اللي عندها رقم الفترتين بس، عشان منصة اتربطت النهارده ماتبانش زيادة
export function totals(accounts) {
  const out = { followers: sum(accounts.map(a => a.followers)) };
  for (const k of ['views', 'engagement', 'posts', 'newFollowers', 'comments']) {
    const ms = accounts.map(a => a.metrics?.[k]).filter(m => m && has(m.cur)), both = ms.filter(m => has(m.prev));
    out[k] = { cur: sum(ms.map(m => m.cur)), change: change(sum(both.map(m => m.cur)), sum(both.map(m => m.prev))) };
  }
  return out;
}
// نسبة التفاعل = التفاعل ÷ المشاهدات (أو المدى لو المنصة مابترجّعش مشاهدات)
export const rate = (a, p = 'cur') => { const e = a.metrics?.engagement?.[p], v = a.metrics?.views?.[p] ?? a.metrics?.reach?.[p]; return has(e) && v > 0 ? e / v * 100 : null; };
export const postRate = p => { const v = p.views ?? p.reach; return has(p.engagement) && v > 0 ? p.engagement / v * 100 : null; };

// التقييم من 100: الانتظام 30، نمو المشاهدات 25، نسبة التفاعل عن الفترة اللي فاتت 25، نمو المتابعين 20.
// البند اللي مالوش رقم بيتشال ووزنه بيتوزع على الباقي؛ ولو الباقي أقل من نص الوزن مفيش تقييم.
const clamp = v => Math.max(0, Math.min(1, v));
const growth = c => clamp(0.5 + c / 100); // ثابت = نص الدرجة، +50% = كاملة، −50% = صفر
export function score(a, days, target = POSTS_PER_WEEK) {
  const m = a.metrics || {}, parts = [], put = (label, w, v, why) => parts.push({ label, w, v, why });
  const need = Math.max(1, Math.round(target * days / 7));
  if (has(m.posts?.cur) && !a.public) put('انتظام النشر', 30, clamp(m.posts.cur / need), `${m.posts.cur} منشور من ${need} مستهدف`);
  const v = change(m.views?.cur, m.views?.prev); if (v != null) put('نمو المشاهدات', 25, growth(v), `${v > 0 ? '+' : ''}${v}% عن الفترة اللي فاتت`);
  const r = change(rate(a), rate(a, 'prev')); if (r != null) put('نسبة التفاعل', 25, growth(r), `${rate(a).toFixed(1)}% (كانت ${rate(a, 'prev').toFixed(1)}%)`);
  if (has(m.newFollowers?.cur) && a.followers > 0) { const g = m.newFollowers.cur / a.followers * 100 * 30 / days; put('نمو المتابعين', 20, clamp(g / 3), `${m.newFollowers.cur > 0 ? '+' : ''}${m.newFollowers.cur} متابع (${g.toFixed(1)}% في الشهر)`); }
  const w = parts.reduce((s, p) => s + p.w, 0);
  if (w < 50) return { value: null, grade: null, parts };
  const value = Math.round(parts.reduce((s, p) => s + p.w * p.v, 0) / w * 100);
  return { value, grade: value >= 70 ? 'strong' : value >= 45 ? 'mid' : 'weak', parts };
}
export const GRADES = { strong: ['قوية', 'green'], mid: ['متوسطة', 'orange'], weak: ['محتاجة شغل', 'red'] };

const avg = xs => xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
export const riyadh = iso => ({ hour: new Date(Date.parse(iso) + 3 * 36e5).getUTCHours() });
const SLOT = h => h < 6 ? 'بعد نص الليل' : h < 12 ? 'الصبح' : h < 17 ? 'الضهر والعصر' : h < 21 ? 'المغرب وأول الليل' : 'بالليل بعد 9';
const nf = v => new Intl.NumberFormat('en-US').format(Math.round(v));

// اقتراحات من الأرقام نفسها. كل واحد: { net, icon, text, why, w } والأهم الأول
export function suggestions(accounts, days, { target = POSTS_PER_WEEK } = {}) {
  const out = [], need = Math.max(1, Math.round(target * days / 7));
  for (const a of accounts.filter(x => !x.public && !x.error)) {
    const n = a.net, name = netName(n), m = a.metrics || {}, ps = a.posts || [], add = (w, icon, text, why) => out.push({ net: n, w, icon, text, why });
    if (m.posts?.cur === 0) add(90, '📭', `مفيش أي منشور على ${name} في الفترة دي. ابدأ بمنشور واحد الأسبوع ده.`, `المستهدف ${need} منشور في ${days} يوم`);
    else if (has(m.posts?.cur) && m.posts.cur < need * 0.7) add(70, '📅', `زوّد النشر على ${name}.`, `اتنشر ${m.posts.cur} من ${need} مستهدف في ${days} يوم`);
    const v = change(m.views?.cur, m.views?.prev);
    if (v != null && v <= -25) add(80, '📉', `مشاهدات ${name} نازلة، راجع آخر المنشورات وارجع للشكل اللي كان شغال.`, `${nf(m.views.cur)} بدل ${nf(m.views.prev)} (${v}%)`);
    // أحسن نوع محتوى: نوعين على الأقل، كل واحد 3 منشورات فأكتر، والفرق مرة ونص
    const seen = p => p.views ?? p.reach, kinds = Object.keys(KINDS).map(k => ({ k, xs: ps.filter(p => p.kind === k && has(seen(p))).map(seen) })).filter(x => x.xs.length >= 3).map(x => ({ ...x, a: avg(x.xs) })).sort((x, y) => y.a - x.a);
    if (kinds.length > 1 && kinds.at(-1).a > 0 && kinds[0].a >= kinds.at(-1).a * 1.5) add(60, '🎬', `ركّز على ${KINDS[kinds[0].k]} على ${name}، بيوصل أكتر من ${KINDS[kinds.at(-1).k]}.`, `متوسط ${nf(kinds[0].a)} مشاهدة قصاد ${nf(kinds.at(-1).a)}`);
    // أحسن وقت: 10 منشورات على الأقل، والوقت فيه 3 فأكتر وأعلى من المتوسط بـ 30%
    const timed = ps.filter(p => p.at && has(seen(p)));
    if (timed.length >= 10) { const all = avg(timed.map(seen)), g = {};
      for (const p of timed) (g[SLOT(riyadh(p.at).hour)] ||= []).push(seen(p));
      const best = Object.entries(g).filter(([, xs]) => xs.length >= 3).map(([k, xs]) => ({ k, a: avg(xs), n: xs.length })).sort((x, y) => y.a - x.a)[0];
      if (best && best.a >= all * 1.3) add(50, '⏰', `انشر على ${name} أكتر ${best.k} (بتوقيت الرياض).`, `${best.n} منشورات بمتوسط ${nf(best.a)} مشاهدة، والمتوسط العام ${nf(all)}`); }
    // منشور كسر المتوسط: يتعمل زيه
    if (timed.length >= 4) { const top = [...timed].sort((x, y) => seen(y) - seen(x))[0], rest = avg(timed.filter(p => p !== top).map(seen));
      if (rest > 0 && seen(top) >= rest * 2) out.push({ net: n, w: 55, icon: '🏆', text: `اعمل محتوى تاني زي «${top.text.slice(0, 60) || 'المنشور الأعلى'}» على ${name}.`, why: `${nf(seen(top))} مشاهدة، وباقي المنشورات متوسطها ${nf(rest)}`, url: top.url }); }
  }
  return out.sort((a, b) => b.w - a.w).slice(0, 8);
}
export const waiting = posts => posts.reduce((n, p) => n + p.comments.filter(c => !c.replied).length, 0);
