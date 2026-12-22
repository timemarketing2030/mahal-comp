// سحب أرقام فيديو منشور (مشاهدات/لايكات/تعليقات/مشاركات/حفظ) من لينكه العام، من غير تسجيل دخول.
// كل منصة ليها قارئ للصفحة العامة. لو المنصة غيّرت شكل صفحتها أو قفلتها، الرقم بيرجع فاضي ومعاه السبب،
// والمنسق يقدر يكتب الأرقام بإيده (الإيد بتغلب دايمًا).
//
// تيك توك: سكريبت __UNIVERSAL_DATA_FOR_REHYDRATION__ (itemStruct.stats + authorStats.followerCount)
// يوتيوب: ytInitialPlayerResponse.videoDetails.viewCount + likeCount من الصفحة
// إنستجرام: وصف og:description («1,234 likes, 56 comments») — المشاهدات مش بتظهر من غير دخول
// سناب: __NEXT_DATA__ (viewCount / shareCount / commentCount في صفحة Spotlight)

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const BOT_UA = 'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)';

export function platformOf(url) {
  const u = String(url || '');
  if (/tiktok\.com/i.test(u)) return 'tiktok';
  if (/instagram\.com/i.test(u)) return 'instagram';
  if (/youtu\.?be/i.test(u)) return 'youtube';
  if (/snapchat\.com/i.test(u)) return 'snapchat';
  if (/(twitter|x)\.com/i.test(u)) return 'x';
  return null;
}

const int = v => { if (v == null || v === '') return null; const x = parseInt(String(v).replace(/[^\d]/g, ''), 10); return Number.isFinite(x) ? x : null; };
// «1.2K» / «3,4 M» / «12 ألف»
export function compact(s) {
  const m = String(s || '').replace(/,/g, '').match(/([\d.]+)\s*([KkMmBb]|ألف|مليون)?/);
  if (!m) return null;
  const mul = { k: 1e3, m: 1e6, b: 1e9, 'ألف': 1e3, 'مليون': 1e6 }[(m[2] || '').toLowerCase()] || 1;
  return Math.round(parseFloat(m[1]) * mul);
}
const jsonScript = (html, id) => {
  const m = html.match(new RegExp(`<script[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)</script>`));
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch { return null; }
};
const meta = (html, prop) => {
  const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']*)["']`, 'i'))
    || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${prop}["']`, 'i'));
  return m ? m[1].replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"') : null;
};

export function parseTikTok(html) {
  const d = jsonScript(html, '__UNIVERSAL_DATA_FOR_REHYDRATION__');
  const it = d?.__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct;
  if (it) {
    const s = { ...(it.stats || {}), ...Object.fromEntries(Object.entries(it.statsV2 || {}).map(([k, v]) => [k, v])) };
    return {
      views: int(s.playCount), likes: int(s.diggCount), comments: int(s.commentCount), shares: int(s.shareCount), saves: int(s.collectCount),
      postedAt: it.createTime ? new Date(Number(it.createTime) * 1000).toISOString().slice(0, 10) : null,
      author: it.author?.uniqueId || null, followers: int(it.authorStats?.followerCount),
    };
  }
  // شكل أقدم: SIGI_STATE
  const sigi = jsonScript(html, 'SIGI_STATE');
  const item = sigi?.ItemModule && Object.values(sigi.ItemModule)[0];
  if (item?.stats) return { views: int(item.stats.playCount), likes: int(item.stats.diggCount), comments: int(item.stats.commentCount), shares: int(item.stats.shareCount), saves: int(item.stats.collectCount), author: item.author || null, followers: null, postedAt: null };
  return null;
}

export function parseYouTube(html) {
  const v = html.match(/"videoDetails":\{[^]*?"viewCount":"(\d+)"/);
  if (!v) return null;
  const likes = html.match(/"likeCount":"?(\d+)"?/) || html.match(/"label":"([\d,.]+\s*[KMB]?) likes?"/i);
  const comments = html.match(/"commentCount":\{"simpleText":"([^"]+)"/);
  const author = html.match(/"ownerChannelName":"([^"]+)"/);
  const date = html.match(/"publishDate":"(\d{4}-\d{2}-\d{2})/);
  return { views: int(v[1]), likes: likes ? (/\D/.test(likes[1].replace(/,/g, '')) ? compact(likes[1]) : int(likes[1])) : null,
    comments: comments ? compact(comments[1]) : null, shares: null, saves: null, author: author?.[1] || null, followers: null, postedAt: date?.[1] || null };
}

export function parseInstagram(html) {
  const desc = meta(html, 'og:description') || meta(html, 'description') || '';
  const likes = desc.match(/([\d.,]+\s*[KMB]?)\s+likes?/i), comments = desc.match(/([\d.,]+\s*[KMB]?)\s+comments?/i);
  const views = html.match(/"video_view_count":(\d+)/) || html.match(/"play_count":(\d+)/) || html.match(/"view_count":(\d+)/);
  if (!likes && !views) return null;
  const author = desc.match(/-\s*([\w.]+)\s+on\s/i);
  return { views: views ? int(views[1]) : null, likes: likes ? compact(likes[1]) : null, comments: comments ? compact(comments[1]) : null, shares: null, saves: null, author: author?.[1] || null, followers: null, postedAt: null };
}

export function parseSnapchat(html) {
  const d = jsonScript(html, '__NEXT_DATA__');
  const txt = d ? JSON.stringify(d) : html;
  const g = k => { const m = txt.match(new RegExp(`"${k}":"?(\\d+)"?`)); return m ? int(m[1]) : null; };
  const views = g('viewCount');
  if (views == null) return null;
  return { views, likes: null, comments: g('commentCount'), shares: g('shareCount'), saves: null, author: null, followers: null, postedAt: null };
}

const PARSERS = { tiktok: parseTikTok, youtube: parseYouTube, instagram: parseInstagram, snapchat: parseSnapchat };

// بيرجع { platform, views, likes, comments, shares, saves, author, followers, postedAt, fetchedAt, error }
export async function fetchVideoStats(url, { fetchImpl = fetch } = {}) {
  const platform = platformOf(url), at = new Date().toISOString();
  if (!/^https?:\/\//i.test(String(url || ''))) return { platform, fetchedAt: at, error: 'اللينك لازم يبدأ بـ https://' };
  const parse = PARSERS[platform];
  if (!parse) return { platform, fetchedAt: at, error: 'المنصة دي لسه مش مدعومة في السحب التلقائي، اكتب الأرقام بإيدك.' };
  const tries = platform === 'instagram' ? [BOT_UA, UA] : [UA];
  let lastErr = 'الصفحة مافيهاش أرقام (ممكن يكون الفيديو خاص أو اتمسح أو المنصة قفلت القراية).';
  for (const ua of tries) {
    try {
      const res = await fetchImpl(url, { redirect: 'follow', signal: AbortSignal.timeout(20000),
        headers: { 'User-Agent': ua, 'Accept-Language': 'ar,en;q=0.8', Accept: 'text/html,application/xhtml+xml' } });
      if (!res.ok) { lastErr = `المنصة ردّت ${res.status}`; continue; }
      const out = parse(await res.text());
      if (out && Object.values(out).some(v => typeof v === 'number')) return { platform, ...out, fetchedAt: at, error: null };
    } catch (e) { lastErr = e.name === 'TimeoutError' ? 'المنصة ماردّتش في الوقت' : e.message; }
  }
  return { platform, fetchedAt: at, error: lastErr };
}

// ─────────── أرقام الحساب نفسه (من صفحته العامة) ───────────
// تيك توك: webapp.user-detail → المتابعين، إجمالي اللايكات، عدد الفيديوهات (ومنهم متوسط اللايكات للفيديو)
// إنستجرام: og:description «1,234 Followers, 56 Following, 78 Posts»
export function parseTikTokProfile(html) {
  const d = jsonScript(html, '__UNIVERSAL_DATA_FOR_REHYDRATION__');
  const u = d?.__DEFAULT_SCOPE__?.['webapp.user-detail']?.userInfo;
  if (!u?.stats && !u?.statsV2) return null;
  const s = { ...(u.stats || {}), ...(u.statsV2 || {}) };
  const followers = int(s.followerCount), likes = int(s.heartCount ?? s.heart), videos = int(s.videoCount);
  return { followers, likes, videos, avgLikes: likes != null && videos ? Math.round(likes / videos) : null, verified: !!u.user?.verified, name: u.user?.nickname || null, private: !!u.user?.privateAccount };
}
export function parseInstagramProfile(html) {
  const desc = meta(html, 'og:description') || meta(html, 'description') || '';
  const f = desc.match(/([\d.,]+\s*[KMB]?)\s+Followers/i), p = desc.match(/([\d.,]+\s*[KMB]?)\s+Posts/i);
  if (!f) return null;
  return { followers: compact(f[1]), likes: null, videos: p ? compact(p[1]) : null, avgLikes: null, verified: false, name: null, private: false };
}
const PROFILE = { tiktok: [u => `https://www.tiktok.com/@${u}`, parseTikTokProfile, UA], instagram: [u => `https://www.instagram.com/${u}/`, parseInstagramProfile, BOT_UA] };
export const profileSupported = k => !!PROFILE[k];

export async function fetchProfileStats(platform, user, { fetchImpl = fetch } = {}) {
  const at = new Date().toISOString(), P = PROFILE[platform];
  if (!P || !user) return { fetchedAt: at, error: 'مش مدعوم' };
  try {
    const res = await fetchImpl(P[0](encodeURIComponent(user).replace(/%2E/g, '.')), { redirect: 'follow', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': P[2], 'Accept-Language': 'ar,en;q=0.8', Accept: 'text/html' } });
    if (!res.ok) return { fetchedAt: at, error: res.status === 404 ? 'الحساب مش موجود' : `المنصة ردّت ${res.status}` };
    const out = P[1](await res.text());
    return out ? { ...out, fetchedAt: at, error: null } : { fetchedAt: at, error: 'الصفحة مافيهاش أرقام (ممكن الحساب اتقفل أو اتغير اليوزر).' };
  } catch (e) { return { fetchedAt: at, error: e.name === 'TimeoutError' ? 'المنصة ماردّتش في الوقت' : e.message }; }
}
