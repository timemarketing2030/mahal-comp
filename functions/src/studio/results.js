// نتائج المنشورات: بتربط كل منشور نزل على حسابات البراند بالقطعة اللي طلع منها في الاستوديو، وبتقارنه بالمعتاد على نفس الحساب.
// الأرقام من نفس ربط السوشيال (social.js)، فمحدش بيكتب حاجة بإيده. من غير أي حاجة خاصة ببراند.
// التخزين: m/studio/results/<القطعة>.social = أرقام منشورات القطعة (باقي المستند، زي نجوم التقييم اليدوي، مابيتلمسش)
//          m/studio/meta/postResults = المنشورات اللي مالهاش قطعة والمعتاد لكل منصة وآخر سحب · m/studio/meta/resultLinks = الربط اليدوي
const DAY = 864e5;
export const SETTLE = 7;     // أيام قبل ما نحكم على المنشور
export const MIN_BASE = 5;   // أقل عدد منشورات مستقرة عشان يبقى فيه «معتاد»
const KEEP = 120;            // المنشور اللي من غير قطعة بيتشال من القايمة بعد كده
export const HOW = { manual: 'ربط يدوي', sched: 'اتجدول من المنصة', link: 'لينك المنشور', text: 'تطابق النص' };
export const keyOf = p => `${p.net}:${p.id}`;

// ─────────── بصمة المنشور: رقمه من المنصة أو من أي شكل للينك ───────────
const HOSTS = { youtube: /(^|\.)(youtube\.com|youtu\.be)$/, instagram: /(^|\.)instagram\.com$/, tiktok: /(^|\.)tiktok\.com$/, facebook: /(^|\.)(facebook\.com|fb\.watch)$/ };
export const urlsIn = s => (String(s || '').match(/https?:\/\/[^\s<>"'،]+/g) || []).slice(0, 10);
export function urlToken(s) {
  let u; try { u = new URL(s); } catch { return null; }
  const host = u.hostname.toLowerCase(), net = Object.keys(HOSTS).find(n => HOSTS[n].test(host)); if (!net) return null;
  const path = u.pathname, m = re => (path.match(re) || [])[1];
  const id = net === 'youtube' ? (host.endsWith('youtu.be') ? m(/^\/([\w-]{6,})/) : u.searchParams.get('v') || m(/\/(?:shorts|live|embed)\/([\w-]{6,})/))
    : net === 'instagram' ? m(/\/(?:p|reels?|tv)\/([\w-]+)/)
    : net === 'tiktok' ? m(/\/(?:video|photo)\/(\d+)/)
    : m(/\/(?:reels?|videos|posts|photos)\/(?:[^/]+\/)?(\d{8,}|pfbid\w+)/) || ['story_fbid', 'v', 'fbid'].map(k => u.searchParams.get(k)).find(v => /^(\d{8,}|pfbid\w+)$/.test(v || ''));
  return id ? `${net}:${id}` : null;
}
// لينك المشاركة القصير (من زرار «مشاركة» على الموبايل) مافيهوش رقم المنشور: محتاج نشوف بيحوّل على فين
export const isShort = s => { try { const u = new URL(s); return u.protocol === 'https:' && (/^(vm|vt)\.tiktok\.com$/.test(u.hostname) || (/^(www\.)?tiktok\.com$/.test(u.hostname) && u.pathname.startsWith('/t/')) || (/^(www\.|m\.|web\.)?facebook\.com$/.test(u.hostname) && u.pathname.startsWith('/share/')) || u.hostname === 'fb.watch'); } catch { return false; } };
export async function expand(url, fetchFn = fetch) {
  if (!isShort(url)) return null;
  try { const r = await fetchFn(url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(10e3) }); await r.body?.cancel?.(); const to = r.headers.get('location'); return to ? new URL(to, url).href : null; } catch { return null; }
}
const tail = id => String(id).split('_').pop(); // فيسبوك: <الصفحة>_<المنشور>
const tokensOf = p => new Set([`${p.net}:${p.id}`, `${p.net}:${tail(p.id)}`, urlToken(p.url)].filter(Boolean));

// ─────────── تطابق النص ───────────
export const words = s => [...new Set(String(s || '').replace(/https?:\/\/\S+/g, ' ').replace(/#[\p{L}\p{N}_]+/gu, ' ').normalize('NFKC').replace(/[\u064B-\u0652\u0670\u0640]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [])];
// نسبة كلمات النص الأقصر الموجودة في التاني. أقل من 5 كلمات مابنحكمش عليه
export function likeness(a, b) { const [s, l] = a.length <= b.length ? [a, b] : [b, a]; if (s.length < 5) return 0; const L = new Set(l); return s.filter(w => L.has(w)).length / s.length; }

const DEAD = ['rejected', 'archived', 'merged'];
export const pieceRows = rows => {
  const s = rows.slice().sort((a, b) => (+a.o || 0) - (+b.o || 0)), head = s.shift()?.v || [];
  return s.filter(r => r.v?.[0]).map(r => Object.fromEntries(head.map((k, i) => [k, String(r.v[i] ?? '').replace(/^'/, '')])));
};
const dayT = s => { const t = Date.parse(String(s || '').slice(0, 10) + 'T12:00:00Z'); return Number.isFinite(t) ? t : null; };

// كل منشور ← قطعته: الربط اليدوي، ثم اللي اتجدول من المنصة على القطعة، ثم لينك المنشور في القطعة، ثم اللي كان مربوط قبل كده، ثم تطابق النص.
// posts: المعروف كله (post + piece/how من آخر مرة) · scheds: [{ piece, at, texts, keys }] · links: { <منصة:رقم>: قطعة | 'none' } · short: { لينك قصير: الكامل }
export function assign(posts, pieces, { scheds = [], links = {}, short = {} } = {}) {
  const live = pieces.filter(p => !DEAD.includes(p.stage)), ids = new Set(pieces.map(p => String(p.id))), byKey = new Map(), byLink = new Map();
  for (const s of scheds) if (ids.has(s.piece)) for (const k of s.keys) byKey.set(k, s.piece);
  for (const p of pieces) for (const u of urlsIn(p.post_link)) { const k = urlToken(short[u] || u); if (k && !byLink.has(k)) byLink.set(k, String(p.id)); }
  const cand = [...live.filter(p => !p.campaign).map(p => ({ id: String(p.id), t: dayT(p.publish_date) ?? (p.stage === 'published' ? dayT(p.stage_since) : null), before: 3, after: 10, texts: [p.caption, p.final_idea, p.summary].map(words) })),
    ...scheds.filter(s => ids.has(s.piece)).map(s => ({ id: s.piece, t: Date.parse(s.at), before: 1, after: 1, texts: s.texts.map(words) }))];
  const guess = p => {
    const at = Date.parse(p.at), w = words(p.text); if (w.length < 5 || !Number.isFinite(at)) return null;
    const best = new Map();
    for (const c of cand) { if (c.t == null || at < c.t - c.before * DAY - DAY / 2 || at > c.t + c.after * DAY + DAY / 2) continue; const v = Math.max(...c.texts.map(t => likeness(w, t))); if (v > (best.get(c.id) || 0)) best.set(c.id, v); }
    const [a, b] = [...best].sort((x, y) => y[1] - x[1]);
    return a && a[1] >= 0.8 && !(b && a[1] - b[1] < 0.1) ? a[0] : null; // قطعتين شبه بعض: مانخمّنش
  };
  return posts.map(p => {
    const to = (piece, how) => ({ ...p, piece, how }), man = links[keyOf(p)], T = [...tokensOf(p)];
    if (man === 'none') return to(null, null);
    if (man && ids.has(man)) return to(man, 'manual');
    const s = T.map(k => byKey.get(k)).find(Boolean); if (s) return to(s, 'sched');
    const l = T.map(k => byLink.get(k)).find(Boolean); if (l) return to(l, 'link');
    if (p.piece && p.how === 'text' && ids.has(p.piece)) return p;
    const g = guess(p); return g ? to(g, 'text') : to(null, null);
  });
}

// ─────────── نجح ولا لأ: مشاهدات المنشور ÷ المعتاد (الوسيط) لنفس الحساب، من المنشورات اللي عدّى عليها أسبوع ───────────
const seen = p => p.views ?? p.reach ?? null;
const median = xs => { const s = xs.slice().sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const settled = (p, now) => now - Date.parse(p.at) >= SETTLE * DAY;
export function baseline(posts, now = Date.now()) {
  const by = {};
  for (const p of posts) if (seen(p) != null && settled(p, now)) (by[p.acc] ||= []).push(seen(p));
  return Object.fromEntries(Object.entries(by).filter(([, xs]) => xs.length >= MIN_BASE && median(xs) > 0).map(([k, xs]) => [k, { n: xs.length, views: Math.round(median(xs)) }]));
}
export const ratioOf = (p, base, now = Date.now()) => settled(p, now) && seen(p) != null && base[p.acc] ? Math.round(seen(p) / base[p.acc].views * 100) / 100 : null;

const FIELDS = ['net', 'id', 'acc', 'kind', 'text', 'url', 'thumb', 'at', 'views', 'reach', 'likes', 'comments', 'shares', 'saves', 'engagement', 'ratio', 'how'];
const slim = p => Object.fromEntries(FIELDS.map(k => [k, p[k] ?? null]));
export function build(posts, now = Date.now()) {
  const base = baseline(posts, now), all = posts.map(p => ({ ...p, ratio: ratioOf(p, base, now) })), pieces = {};
  for (const p of all) if (p.piece) (pieces[p.piece] ||= []).push(slim(p));
  const newest = (a, b) => String(b.at).localeCompare(String(a.at));
  for (const l of Object.values(pieces)) l.sort(newest);
  return { base, pieces, other: all.filter(p => !p.piece && now - Date.parse(p.at) < KEEP * DAY).sort(newest).slice(0, 200).map(slim) };
}

// المنشورات المجدولة من المنصة على قطعة ← بصماتها
export const schedOf = p => ({ piece: p.piece, at: p.when, texts: [p.text, p.title].filter(Boolean),
  keys: Object.values(p.targets || {}).filter(t => t.status === 'published').flatMap(t => [t.postId && `${t.net}:${t.postId}`, t.postId && `${t.net}:${tail(t.postId)}`, t.video && `${t.net}:${t.video}`, urlToken(t.url)].filter(Boolean)) });

// ─────────── المحرك ───────────
// fetchPosts(brandId) ← { accounts: عدد الحسابات, posts: [post + acc], errors: [نص] }
export function resultsRunner({ db, WS, fetchPosts, fetchFn = fetch }) {
  const at = b => `${WS}/brands/${b}/m/studio`, parse = s => { try { return JSON.parse(s || '[]'); } catch { return []; } };
  const load = async b => {
    const [rows, res, meta, links, sch] = await Promise.all([db.collection(`${at(b)}/rows`).where('s', '==', 'الأفكار').get(), db.collection(`${at(b)}/results`).get(), db.doc(`${at(b)}/meta/postResults`).get(), db.doc(`${at(b)}/meta/resultLinks`).get(), db.collection(`${WS}/socialPosts`).where('brandId', '==', b).get()]);
    const m = meta.data() || {}, results = res.docs.map(d => ({ id: d.id, social: d.data().social })).filter(d => d.social);
    return { pieces: pieceRows(rows.docs.map(d => d.data())), meta: m, results, links: links.data()?.links || {}, scheds: sch.docs.map(d => d.data()).filter(p => p.piece).map(schedOf),
      known: [...results.flatMap(r => parse(r.social.posts).map(p => ({ ...p, piece: r.id }))), ...parse(m.other)] };
  };
  const save = async (b, S, posts, extra = {}) => {
    const short = extra.short || S.meta.short || {}, out = build(assign(posts, S.pieces, { scheds: S.scheds, links: S.links, short })), had = new Map(S.results.map(r => [r.id, r.social.posts]));
    const writes = [...new Set([...had.keys(), ...Object.keys(out.pieces)])].map(id => [id, JSON.stringify(out.pieces[id] || [])]).filter(([id, j]) => had.get(id) !== j);
    for (let i = 0; i < writes.length; i += 400) { const w = db.batch(); for (const [id, j] of writes.slice(i, i + 400)) w.set(db.doc(`${at(b)}/results/${id}`), { social: { posts: j, at: new Date().toISOString() } }, { merge: true }); await w.commit(); }
    await db.doc(`${at(b)}/meta/postResults`).set({ base: out.base, other: JSON.stringify(out.other), ...(extra.at ? extra : {}) }, { mergeFields: ['base', 'other', ...(extra.at ? Object.keys(extra) : [])] });
    return { linked: Object.values(out.pieces).reduce((n, l) => n + l.length, 0), other: out.other.length };
  };
  return {
    // سحب الأرقام وربطها. من الزرار بيتعاد كل 10 دقايق على الأقل
    async sync(b, { force = false } = {}) {
      const S = await load(b); if (!force && S.meta.at && Date.now() - Date.parse(S.meta.at) < 10 * 6e4) return { fresh: true };
      const got = await fetchPosts(b); if (!got.accounts) { if (S.meta.at || force) await db.doc(`${at(b)}/meta/postResults`).set({ accounts: 0 }, { merge: true }); return { accounts: 0 }; }
      const was = new Map(S.known.map(p => [keyOf(p), p])), now = new Set(got.posts.map(keyOf));
      const posts = [...got.posts.map(p => { const o = was.get(keyOf(p)); return o ? { ...p, piece: o.piece || null, how: o.how || null } : p; }), ...S.known.filter(p => !now.has(keyOf(p)))];
      const short = {}; let left = 15; // اللينكات القصيرة بتتفتح مرة واحدة وتتحفظ
      for (const p of S.pieces) for (const u of urlsIn(p.post_link)) if (isShort(u)) { const v = S.meta.short?.[u] || (left-- > 0 ? await expand(u, fetchFn) : null); if (v) short[u] = v; }
      return { accounts: got.accounts, errors: got.errors, ...(await save(b, S, posts, { at: new Date().toISOString(), accounts: got.accounts, errors: got.errors, short })) };
    },
    // الربط اليدوي: piece = رقم القطعة، 'none' = مش تبع أي قطعة، null = ارجع للتلقائي
    async link(b, key, piece, by) {
      const S = await load(b), p = S.known.find(x => keyOf(x) === key); if (!p) throw new Error('المنشور مش موجود في النتائج. حدّث وجرّب تاني.');
      if (piece && piece !== 'none' && !S.pieces.some(x => String(x.id) === piece)) throw new Error('القطعة مش موجودة.');
      if (piece) S.links[key] = piece; else delete S.links[key];
      await db.doc(`${at(b)}/meta/resultLinks`).set({ links: S.links, at: new Date().toISOString(), by });
      await save(b, S, S.known); return { ok: true };
    },
  };
}
