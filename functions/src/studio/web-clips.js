// فيديوهات تيك توك وسناب لمقترحات المنصة: الاتنين مابيدوش بحث لتطبيقات المتاجر، فبنلاقيها ببحث الويب (Tavily، مجاني).
// من غير مفتاح بيشتغل على قد الاستخدام الخفيف، ومفتاح مجاني (secrets/_websearch) بيرفع الحد. اللي بيتبعت كلمات البحث بس.
// لينك تيك توك بيتأكد من تيك توك نفسه (oEmbed)، وتاريخه من رقم الفيديو. عدد المشاهدات مش متاح، فمابيتكتبش.
const DAY = 864e5, UA = { 'user-agent': 'Mozilla/5.0 (compatible; content-ideas/1.0)' };
export const NETS = { yt: 'يوتيوب', tt: 'تيك توك', sc: 'سناب' };

// مفتاح ثابت للفيديو من أي شكل للينك: أي فيديو اتستخدم مايتكررش. null = مش لينك فيديو
export function clipKey(u) {
  const s = String(u || ''), y = s.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/))([\w-]{11})/); if (y) return y[1];
  const t = s.match(/tiktok\.com\/@[\w.-]+\/video\/(\d{15,22})/); if (t) return 'tt:' + t[1];
  const c = s.match(/snapchat\.com\/(?:@[\w.-]+\/)?spotlight\/([\w-]{20,})/); return c ? 'sc:' + c[1] : null;
}
// رقم فيديو تيك توك جواه وقت النشر (أول 32 بت بالثواني)
export const tiktokTime = id => { const ms = Number(BigInt(id) >> 32n) * 1000; return ms > Date.UTC(2016, 0) && ms < Date.now() + DAY ? ms : null; };

export async function webSearch({ query, domains, country = '', range = 'year', key = '', images = false, fetchFn = fetch }) {
  const r = await fetchFn('https://api.tavily.com/search', { method: 'POST', signal: AbortSignal.timeout(25000),
    headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : { 'X-Tavily-Access-Mode': 'keyless' }) },
    body: JSON.stringify({ query, include_domains: domains, max_results: 20, search_depth: 'basic', topic: 'general', ...(range ? { time_range: range } : {}), ...(images ? { include_images: true } : {}), ...(country ? { country } : {}) }) });
  const j = await r.json().catch(() => ({}));
  if (r.ok && Array.isArray(j.results)) return images ? { results: j.results, images: Array.isArray(j.images) ? j.images : [] } : j.results;
  if (r.status === 401) throw new Error('مفتاح بحث الويب مرفوض.');
  if ([429, 432, 433].includes(r.status) || r.ok) throw new Error(key ? 'حصة بحث الويب المجانية خلصت الشهر ده.' : 'بحث الويب المجاني من غير مفتاح وصل لحده. حط مفتاح مجاني من الإدارة ← المساعد الذكي.');
  throw new Error(`بحث الويب رفض (${r.status}).`);
}

async function checked(v, fetchFn) {
  try {
    if (v.net === 'tt') {
      const r = await fetchFn('https://www.tiktok.com/oembed?url=' + encodeURIComponent(v.link), { headers: UA, signal: AbortSignal.timeout(12000) }); if (!r.ok) return null;
      const j = await r.json(); return j?.html ? { ...v, title: String(j.title || v.title).slice(0, 140), channel: String(j.author_name || v.channel).slice(0, 60) } : null;
    }
    const r = await fetchFn(v.link, { headers: UA, signal: AbortSignal.timeout(12000) }); return r.ok ? v : null;
  } catch { return null; }
}

const place = (code, lang) => { try { return new Intl.DisplayNames([lang], { type: 'region' }).of(code) || ''; } catch { return ''; } };
// بيرجّع { videos, error }: وقوع بحث الويب مايوقفش اقتراحات يوتيوب
export async function webClips({ terms, countries, used = new Set(), key = '', now = Date.now(), fetchFn = fetch }) {
  const ar = place(countries[0], 'ar'), country = place(countries[0], 'en').toLowerCase(), found = new Map(); let error = null;
  const ask = (q, domains, range) => webSearch({ query: `${q} ${ar}`.trim(), domains, country, range, key, fetchFn }).catch(e => { error ||= e.message; return []; });
  // 5 طلبات بالكتير في المرة: 4 كلمات لتيك توك وواحد لسناب
  const lists = await Promise.all([...terms.slice(0, 4).map((t, i) => ask(t, ['tiktok.com'], i % 2 ? 'year' : 'month')), ask(`${terms[0]} spotlight`, ['snapchat.com'], 'year')]);
  for (const x of lists.flat()) {
    const id = clipKey(x.url); if (!/^(tt|sc):/.test(id || '') || used.has(id) || found.has(id)) continue;
    const net = id.slice(0, 2), title = String(x.title || '').replace(/\s+/g, ' ').slice(0, 140), text = String(x.content || '').replace(/\s+/g, ' ').slice(0, 160);
    if (!/[\u0600-\u06FF]/.test(title + text)) continue; // مرجع عربي بس
    const at = net === 'tt' ? tiktokTime(id.slice(3)) : null, link = String(x.url).split(/[?#]/)[0];
    found.set(id, { id, net, link, title, text, channel: (link.match(/@([\w.-]+)/) || [])[1] || '', views: null, at: at ? new Date(at).toISOString().slice(0, 10) : '', fresh: !!at && now - at <= 14 * DAY });
  }
  const videos = (await Promise.all([...found.values()].slice(0, 24).map(v => checked(v, fetchFn)))).filter(Boolean).slice(0, 15);
  return { videos, error };
}
