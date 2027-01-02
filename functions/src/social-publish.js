// النشر المباشر على السوشيال من سيرفر المنصة (من غير أداة وسيطة): يوتيوب، فيسبوك، إنستجرام، تيك توك، سناب.
// المنشور في socialPosts/<id> وفيه targets: حساب ← حالته. الملفات بتتنسخ عندنا وقت الجدولة، والمنصات بتسحبها من عندنا وقت النشر.
// القاعدة: عمرنا ما نكرر النشر. قبل نداء النشر نفسه بنكتب «sending»، ولو الرد ضاع ومش قادرين نتأكد الحالة بتبقى «check» وحد يراجع بعينه.
// مفيش هنا أي حاجة خاصة ببراند، والتوكنات مابتتكتبش في المنشور ولا في رسالة خطأ.
import sharp from 'sharp';
import { createCipheriv, randomBytes, randomUUID } from 'node:crypto';
import { lookup as dnsLookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { REDIRECT } from './ads-oauth.js';
import { SocialError, metaError, NET_AR } from './social.js';

export const MEDIA_BASE = REDIRECT.replace(/oauth$/, 'media/');
const GRAPH = 'https://graph.facebook.com/v25.0', TT = 'https://business-api.tiktok.com/open_api/v1.3', SNAP = 'https://businessapi.snapchat.com';
const YT = 'https://www.googleapis.com/youtube/v3', YT_UP = 'https://www.googleapis.com/upload/youtube/v3/videos';
const MB = 1024 * 1024, MIN = 60e3, DAY = 864e5;
export const MAX_VIDEO = 500 * MB, MAX_IMAGE = 30 * MB;
export const STATUS_AR = { draft: 'مسودة', scheduled: 'متجدول', cancelled: 'ملغي', working: 'بينشر دلوقتي', sending: 'بينشر دلوقتي', processing: 'المنصة بتجهّزه', published: 'اتنشر', partial: 'نزل على شوية بس', failed: 'فشل', check: 'راجعه بنفسك', waiting: 'مستني ينزل باليد' };

// الحساب جاهز للنشر؟ الربط القديم ليوتيوب صلاحيته بتسمح بالرفع، والباقي محتاج تجديد الربط بعد إضافة صلاحية النشر
export const canPublish = a => a.canPublish === undefined ? a.net === 'youtube' : a.canPublish !== false;

// ─────────── تجهيز المنشور والتأكد منه ───────────
// الميعاد بييجي بتوقيت الرياض (زي باقي المنصة) ← لحظة ثابتة
export function whenAt(s) {
  const m = String(s || '').trim().match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/), t = m ? Date.parse(`${m[1]}T${m[2]}:00+03:00`) : NaN;
  if (!Number.isFinite(t)) throw new Error('الميعاد لازم يبقى تاريخ وساعة.');
  return t;
}
export const localOf = iso => new Date(Date.parse(iso) + 3 * 36e5).toISOString().slice(0, 16).replace('T', ' ');
export function checkWhen(t, now) {
  if (t < now - 15 * MIN) throw new Error('الميعاد ده عدّى. اختار ميعاد جاي.');
  if (t > now + 90 * DAY) throw new Error('أبعد ميعاد 90 يوم.');
}
export function buildPost(input, owned, { now = Date.now() } = {}) {
  const keys = [...new Set((input.keys || []).map(String))], map = new Map(owned.map(a => [a.key, a]));
  if (!keys.length) throw new Error('اختار حساب واحد على الأقل.');
  if (keys.some(k => !map.has(k))) throw new Error('فيه حسابات مش تبع البراند ده أو النشر المباشر مقفول عليها.');
  const kind = ['video', 'image'].includes(input.kind) ? input.kind : 'text', story = !!input.story && kind !== 'text', draft = !!input.draft;
  const text = String(input.text || '').trim(), title = String(input.title || '').trim(), first = String(input.firstComment || '').trim();
  const urls = kind === 'text' ? [] : (input.media || []).map(u => String(u).trim()).filter(Boolean);
  const nets = new Set(keys.map(k => map.get(k).net)), has = n => nets.has(n);
  if (!text && !story) throw new Error('اكتب نص المنشور.');
  if (text.length > 5000 || first.length > 1000) throw new Error('النص طويل أوي.');
  if (kind !== 'text' && !urls.length) throw new Error(kind === 'video' ? 'حط لينك الفيديو.' : 'حط لينك صورة واحدة على الأقل.');
  if (kind === 'video' && urls.length > 1) throw new Error('فيديو واحد بس في المنشور.');
  if (story && urls.length > 1) throw new Error('الستوري ملف واحد بس.');
  if (urls.length > 10) throw new Error('أكتر عدد 10 صور.');
  if (kind === 'text' && [...nets].some(n => n !== 'facebook')) throw new Error('النص من غير صورة أو فيديو بينزل على فيسبوك بس.');
  if (story && (has('youtube') || has('tiktok'))) throw new Error('الستوري مش متاح على يوتيوب وتيك توك من هنا.');
  if (has('youtube')) {
    if (kind !== 'video') throw new Error('يوتيوب فيديوهات بس.');
    if (!title) throw new Error('يوتيوب محتاج عنوان.');
    if (title.length > 100) throw new Error('عنوان يوتيوب أكتره 100 حرف.');
    if (/[<>]/.test(title + text)) throw new Error('يوتيوب مابيقبلش علامات < و >.');
    if (Buffer.byteLength(text) > 5000) throw new Error('وصف يوتيوب طويل (العربي بيتحسب حرفين، يعني حوالي 2500 حرف).');
  }
  if (has('instagram') && !story) {
    if (text.length > 2200) throw new Error('نص إنستجرام أكتره 2200 حرف.');
    if ((text.match(/#[\p{L}\p{N}_]+/gu) || []).length > 30) throw new Error('إنستجرام بيقبل 30 هاشتاج بالكتير.');
  }
  if (has('tiktok') && kind === 'video' && text.length > 2200) throw new Error('نص تيك توك أكتره 2200 حرف.');
  if (keys.some(k => map.get(k).net === 'snapchat' && !map.get(k).hand) && kind === 'image' && urls.length > 1) throw new Error('سناب بيقبل صورة واحدة بس.');
  const at = draft && !input.when ? now + DAY : whenAt(input.when);
  if (!draft) checkWhen(at, now);
  const status = draft ? 'draft' : 'scheduled';
  const piece = /^[\w-]{1,60}$/.test(String(input.piece || '')) ? String(input.piece) : null; // قطعة الاستوديو اللي المنشور طالع منها (عشان نتايجه ترجع لها)
  return { kind, story, draft, ...(piece ? { piece } : {}), text, title: title.slice(0, 100), firstComment: first, urls, when: new Date(at).toISOString(), status,
    opts: { igFeed: input.igFeed !== false, snap: story || kind === 'image' ? 'story' : ['both', 'spot', 'story'].includes(input.snap) ? input.snap : 'both',
      privacy: ['public', 'unlisted', 'private'].includes(input.youtubePrivacy) ? input.youtubePrivacy : 'public', ai: !!input.aiGenerated, promo: !!input.promo },
    targets: Object.fromEntries(keys.map(k => [k, { net: map.get(k).net, name: map.get(k).name || '', status, ...(map.get(k).hand ? { hand: map.get(k).hand } : {}) }])) };
}
// شروط كل منصة على الملف نفسه، بعد ما بقى عندنا وعرفنا مدته ومقاسه (اللي ماعرفناهوش بنسيبه للمنصة)
export function checkMedia(post, media) {
  const nets = new Set(Object.values(post.targets).filter(t => !t.hand).map(t => t.net)); // اللي بينزل باليد حدوده من تطبيق المنصة نفسه
  for (const m of media) {
    if (m.type === 'image') {
      const r = m.w / m.h;
      if (nets.has('instagram') && !post.story && r && (r < 0.795 || r > 1.92)) throw new Error('مقاس الصورة مش مقبول على إنستجرام: لازم يبقى بين 4:5 بالطول و1.91:1 بالعرض.');
      continue;
    }
    const range = (n, a, b) => { if (nets.has(n) && m.secs && (m.secs < a || m.secs > b + 0.5)) throw new Error(`مدة الفيديو ${Math.round(m.secs)} ثانية، و${NET_AR[n]} بيقبل من ${a} لـ ${b} ثانية${post.story ? ' في الستوري' : ''}.`); };
    const size = (n, mb) => { if (nets.has(n) && m.size > mb * MB) throw new Error(`حجم الفيديو أكبر من ${mb} ميجا، وده حد ${NET_AR[n]}.`); };
    range('instagram', 3, post.story ? 60 : 900); size('instagram', post.story ? 100 : 300);
    if (post.story) range('facebook', 3, 60);
    range('tiktok', 3, 600); range('snapchat', 5, 60); size('snapchat', 200);
    if (nets.has('snapchat') && !m.mp4) throw new Error('سناب بيقبل فيديو MP4 بس.');
  }
}

// ─────────── الملفات: من اللينك لمخزننا ───────────
const driveId = u => (/(^|\.)(drive|docs)\.google\.com$/.test(u.hostname) ? (u.pathname.match(/\/d\/([\w-]{20,})/) || [])[1] || (/^[\w-]{20,}$/.test(u.searchParams.get('id') || '') ? u.searchParams.get('id') : null) : null);
export const sourceUrl = s => { let u; try { u = new URL(s); } catch { throw new Error('اللينك مش مظبوط.'); }
  const id = driveId(u); return id ? `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t` : u.href; };
export function privateIp(ip) {
  const v4 = ip.replace(/^::ffff:/i, '');
  if (isIP(v4) === 4) { const [a, b] = v4.split('.').map(Number); return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b < 128); }
  return !/^[23]/.test(ip); // العناوين العامة في IPv6 كلها بتبدأ بـ 2 أو 3
}
// اللينك بيكتبه عضو في الفريق، فالسيرفر مايفتحش بيه أي عنوان داخلي، ولا حتى بتحويلة
export async function openUrl(url, { fetchFn = fetch, lookup = dnsLookup } = {}) {
  for (let i = 0; i < 6; i++) {
    const u = new URL(url), host = u.hostname.replace(/^\[|\]$/g, '');
    if (u.protocol !== 'https:') throw new Error('اللينكات لازم تبدأ بـ https.');
    const ips = isIP(host) ? [{ address: host }] : await lookup(host, { all: true }).catch(() => []);
    if (!ips.length || ips.some(x => privateIp(x.address))) throw new Error('مش قادر أوصل للينك ده.');
    const r = await fetchFn(url, { redirect: 'manual', signal: AbortSignal.timeout(400e3) }).catch(() => { throw new Error('مش قادر أوصل للينك ده.'); });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), url).href; await r.body?.cancel?.(); continue; }
    if (!r.ok || !r.body) throw new Error(`لينك الملف رجّع ${r.status}. اتأكد إنه شغال ومتاح لأي حد معاه اللينك.`);
    if (/text\/html/i.test(r.headers.get('content-type') || '')) throw new Error('اللينك ده صفحة مش ملف. حط لينك الملف نفسه، ولو من درايف خليه متاح لأي حد معاه اللينك.');
    return r;
  }
  throw new Error('اللينك بيحوّل كتير.');
}
export function sniff(b) {
  if (b.subarray(4, 8).toString('latin1') === 'ftyp') return /^(hei|hev|mif1|avif)/.test(b.subarray(8, 12).toString('latin1')) ? 'image' : b.subarray(8, 10).toString('latin1') === 'qt' ? 'mov' : 'mp4';
  if (b[0] === 0xff && b[1] === 0xd8) return 'image';
  if (b.subarray(0, 4).toString('hex') === '89504e47') return 'image';
  if (b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP') return 'image';
  return null;
}
// مدة ومقاس فيديو MP4/MOV من غير برنامج: بنقرا فهرس الملف (moov) بس. read(start, length) ← Buffer
export async function probe(read, size) {
  const kids = (b, from, to) => { const out = []; for (let p = from; p + 8 <= to;) { let n = b.readUInt32BE(p), h = 8; if (n === 1 && p + 16 <= to) { n = Number(b.readBigUInt64BE(p + 8)); h = 16; } if (n === 0) n = to - p; if (n < h) break; out.push([b.toString('latin1', p + 4, p + 8), p + h, Math.min(to, p + n)]); p += n; } return out; };
  try {
    for (let p = 0, i = 0; p + 8 <= size && i < 50; i++) {
      const hd = await read(p, 16); let n = hd.readUInt32BE(0), h = 8;
      if (n === 1) { n = Number(hd.readBigUInt64BE(8)); h = 16; } if (n === 0) n = size - p; if (n < h) break;
      if (hd.toString('latin1', 4, 8) === 'moov') {
        if (n > 40 * MB) break;
        const b = await read(p + h, n - h), top = kids(b, 0, b.length), out = {}, mv = top.find(k => k[0] === 'mvhd');
        if (mv) { const v1 = b[mv[1]] === 1, s = mv[1] + (v1 ? 20 : 12), scale = b.readUInt32BE(s), d = v1 ? Number(b.readBigUInt64BE(s + 4)) : b.readUInt32BE(s + 4); if (scale) out.secs = d / scale; }
        for (const t of top.filter(k => k[0] === 'trak')) { const tk = kids(b, t[1], t[2]).find(k => k[0] === 'tkhd'); if (!tk) continue;
          const m = tk[1] + (b[tk[1]] === 1 ? 52 : 40), w = b.readUInt32BE(m + 36) / 65536, hh = b.readUInt32BE(m + 40) / 65536; if (!w || !hh) continue;
          const turned = b.readInt32BE(m + 4) !== 0; out.w = turned ? hh : w; out.h = turned ? w : hh; break; }
        return out;
      }
      p += n;
    }
  } catch { /* ملف شكله مختلف: المنصة نفسها هتحكم */ }
  return {};
}
// ميتا بتسحب من المخزن نفسه بلينك فيه توكن، وتيك توك من hooks/media عشان محتاج عنوان متوثّق باسمنا
const storeUrl = (bucket, id, m) => `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(dirOf(id) + m.file)}?alt=media&token=${m.dl}`;
const dirOf = id => `social/${id}/`;
export async function storeMedia(postId, post, bucket, { fetchFn, lookup } = {}) {
  const out = [];
  for (const src of post.urls) {
    const r = await openUrl(sourceUrl(src), { fetchFn, lookup }), max = post.kind === 'video' ? MAX_VIDEO : MAX_IMAGE, name = randomBytes(16).toString('hex'), dl = randomUUID(), tag = { metadata: { firebaseStorageDownloadTokens: dl } };
    const big = () => new Error(`الملف أكبر من ${max / MB} ميجا.`);
    if (+r.headers.get('content-length') > max) { await r.body.cancel?.(); throw big(); }
    let size = 0; const cap = new Transform({ transform(c, _, cb) { size += c.length; cb(size > max ? big() : null, c); } });
    if (post.kind === 'image') {
      const bufs = []; cap.on('data', c => bufs.push(c)); await pipeline(Readable.fromWeb(r.body), cap);
      const raw = Buffer.concat(bufs); if (sniff(raw) !== 'image') throw new Error('اللينك ده مش صورة (JPG أو PNG أو WebP).');
      // إنستجرام بيقبل JPG بس وعرض 1440 بالكتير، فكل الصور بتتحول بنفس المقاس النسبي
      const { data, info } = await sharp(raw).rotate().resize({ width: 1440, height: 2560, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).toColourspace('srgb').jpeg({ quality: 92 }).toBuffer({ resolveWithObject: true })
        .catch(() => { throw new Error('الصورة مش مقروءة.'); });
      const file = name + '.jpg'; await bucket.file(dirOf(postId) + file).save(data, { resumable: false, contentType: 'image/jpeg', metadata: tag });
      out.push({ file, dl, type: 'image', mime: 'image/jpeg', size: data.length, w: info.width, h: info.height }); continue;
    }
    const tmp = bucket.file(dirOf(postId) + name + '.mp4');
    await pipeline(Readable.fromWeb(r.body), cap, tmp.createWriteStream({ resumable: false, contentType: 'video/mp4', metadata: tag }));
    const read = async (s, n) => (await tmp.download({ start: s, end: Math.min(size, s + n) - 1 }))[0], fmt = sniff(await read(0, 16));
    if (!['mp4', 'mov'].includes(fmt)) throw new Error('اللينك ده مش فيديو MP4 أو MOV.');
    out.push({ file: name + '.mp4', dl, type: 'video', mime: fmt === 'mov' ? 'video/quicktime' : 'video/mp4', mp4: fmt === 'mp4', size, ...(await probe(read, size)) });
  }
  return out;
}
export const dropMedia = (postId, bucket) => bucket.deleteFiles({ prefix: dirOf(postId), force: true });

// تيك توك بيسحب الملف من هنا: hooks/media/<المنشور>/<اسم عشوائي>. ومعاه ملف إثبات العنوان اللي تيك توك بيطلبه.
export async function serveMedia(parts, req, res, { getPost, getCfg, bucket }) {
  const no = () => { res.status(404).send('not found'); };
  if (!['GET', 'HEAD'].includes(req.method)) return no();
  if (parts.length === 1) { const c = await getCfg(); return c?.ttFile && parts[0] === c.ttFile ? void res.type('text/plain').send(String(c.ttSignature || '')) : no(); }
  if (parts.length !== 2 || !/^[A-Za-z0-9]{10,40}$/.test(parts[0]) || !/^[0-9a-f]{32}\.(jpg|mp4)$/.test(parts[1])) return no();
  const m = ((await getPost(parts[0]))?.media || []).find(x => x.file === parts[1]); if (!m) return no();
  let start = 0, end = m.size - 1; const g = String(req.headers.range || '').match(/^bytes=(\d*)-(\d*)$/);
  if (g && (g[1] || g[2])) { start = g[1] ? +g[1] : Math.max(0, m.size - +g[2]); end = g[1] && g[2] ? Math.min(end, +g[2]) : end;
    if (start > end) { res.status(416).set('Content-Range', `bytes */${m.size}`).end(); return; }
    res.status(206).set('Content-Range', `bytes ${start}-${end}/${m.size}`); }
  // dl=1: زرار «نزّل الملف» في مهمة النشر باليد، والـ CORS عشان «ابعته للتطبيق» يقرا الملف من صفحة المنصة
  if (req.query?.dl) res.set('Content-Disposition', `attachment; filename="post.${m.type === 'video' ? 'mp4' : 'jpg'}"`);
  res.set({ 'Access-Control-Allow-Origin': '*', 'Content-Type': m.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600', 'X-Robots-Tag': 'noindex' });
  // السيرفر بيقصّ أي رد أكبر من 32 ميجا لو حجمه متكتوب، فالكبير بيتبعت على أجزاء من غير حجم
  if (req.method === 'HEAD' || end - start < 30 * MB) res.set('Content-Length', String(end - start + 1));
  if (req.method === 'HEAD') { res.end(); return; }
  await pipeline(bucket.file(dirOf(parts[0]) + m.file).createReadStream({ start, end }), res).catch(e => console.warn('media', e.message)); // المنصة قفلت الاتصال
}

// ─────────── النداءات ───────────
// kind «net» = الرد ماوصلش أو السيرفر عندهم وقع، يعني مانعرفش النشر حصل ولا لأ
async function call(net, url, { fetchFn = fetch, timeout = 60e3, ...init } = {}) {
  let r, t; const lost = m => new SocialError(m, 'net');
  try { r = await fetchFn(url, { redirect: 'manual', signal: AbortSignal.timeout(timeout), ...init }); t = await r.text(); }
  catch { throw lost(`${NET_AR[net]} ماردّش.`); }
  let j = null; try { j = JSON.parse(t); } catch { /* رد مش JSON */ }
  if (r.status >= 500) throw lost(`${NET_AR[net]} واقع عندهم (${r.status}).`);
  return { ok: r.ok, status: r.status, j, headers: r.headers };
}
const qs = p => { const s = new URLSearchParams(p).toString(); return s ? '?' + s : ''; };
const json = (token, body) => ({ method: 'POST', headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
async function meta(net, path, tok, o, body, params = {}) {
  const { ok, j } = await call(net, `${GRAPH}/${path}${qs(params)}`, { ...o, ...(body ? json(tok.accessToken, body) : { headers: { Authorization: `Bearer ${tok.accessToken}` } }) });
  if (!ok || !j || j.error) { const e = metaError(j?.error); if (j?.error?.error_user_msg && !e.kind) e.message = 'ميتا: ' + String(j.error.error_user_msg).slice(0, 250); throw e; }
  return j;
}
async function tiktok(path, tok, o, body, params) {
  const { j, status } = await call('tiktok', `${TT}${path}${params ? qs(params) : ''}`, { ...o, method: body ? 'POST' : 'GET', headers: { ...(tok ? { 'Access-Token': tok.accessToken } : {}), 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  if (j?.code === 0) return j.data || {};
  const m = String(j?.message || status).slice(0, 200);
  if ([40102, 40104, 40105].includes(j?.code)) throw new SocialError('ربط تيك توك خلص أو اتلغى. مدير النظام يربطه تاني.', 'auth');
  if (/url.*(owner|verif|propert)|ownership/i.test(m)) throw new SocialError('عنوان الملفات لسه مش متوثّق عند تيك توك. مدير النظام يوثّقه من الإدارة ← حسابات السوشيال.', 'perm');
  throw new SocialError(/permission|scope/i.test(m) ? `تيك توك لسه ماسمحش بالنشر (${m}).` : 'تيك توك: ' + m, /permission|scope/i.test(m) ? 'perm' : null);
}
async function snap(path, tok, o, init) {
  const { ok, status, j } = await call('snapchat', SNAP + (path.startsWith('/') ? path : '/' + path), { ...o, ...init, headers: { Authorization: `Bearer ${tok.accessToken}`, ...init?.headers } });
  if (status === 401) throw new SocialError('ربط سناب خلص أو اتلغى. مدير النظام يربطه تاني.', 'auth');
  if (!ok || !j || /error|fail/i.test(String(j.request_status || ''))) throw new SocialError('سناب: ' + String(j?.display_message || j?.debug_message || status).slice(0, 200), status === 403 ? 'perm' : null);
  return j;
}

// ─────────── النشر على كل منصة ───────────
// كل دالة بتكمّل من مكان ما وقفت (t.step والأرقام اللي اتحفظت)، وبترجّع { status, url?, wait? }.
//   io.save(patch): يحفظ اللي وصلنا له. io.point(): قبل نداء النشر نفسه على طول. io.poll(fn): يسأل كذا مرة وبعدها يسيبها للدورة الجاية.
const LATER = { status: 'processing', wait: 2 * MIN };
const extra = async (io, fn) => { try { await fn(); } catch (e) { await io.save({ warn: 'أول تعليق مانزلش: ' + e.message }); } };

async function youtube(t, p, acc, tok, io) {
  const m = p.media[0], H = { Authorization: `Bearer ${tok.accessToken}` };
  const fail = ({ status, j }) => { const e = j?.error, why = e?.errors?.[0]?.reason || '';
    if (status === 401) return new SocialError('ربط يوتيوب خلص أو اتلغى. مدير النظام يربطه تاني.', 'auth');
    if (/quota|uploadLimit/i.test(why)) return new SocialError('حد الرفع اليومي على يوتيوب خلص. جرّب بكرة.');
    if (/insufficient/i.test(why)) return new SocialError('ربط يوتيوب مافيهوش صلاحية الرفع. مدير النظام يجدّد الربط.', 'perm');
    return new SocialError('يوتيوب: ' + String(e?.message || status).slice(0, 200), status === 403 ? 'perm' : null); };
  if (!t.session) {
    const r = await call('youtube', YT_UP + qs({ uploadType: 'resumable', part: 'snippet,status' }), { ...io.o, method: 'POST', headers: { ...H, 'content-type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(m.size), 'X-Upload-Content-Type': m.mime },
      body: JSON.stringify({ snippet: { title: p.title, description: p.text, categoryId: '22' }, status: { privacyStatus: p.opts.privacy, selfDeclaredMadeForKids: false, containsSyntheticMedia: p.opts.ai } }) });
    const loc = r.headers.get('location'); if (!r.ok || !/^https:\/\/([\w-]+\.)*googleapis\.com\//.test(loc || '')) throw fail(r);
    await io.save({ session: loc });
  }
  // جلسة الرفع بتتسأل وصلت لفين، فلو وقعنا في النص بنكمّل من نفس المكان والفيديو مابيتكررش
  const put = (range, body) => call('youtube', t.session, { ...io.o, method: 'PUT', timeout: 240e3, headers: { ...H, 'Content-Range': range }, ...(body ? { body } : {}) });
  const from = r => { const g = String(r.headers.get('range') || '').match(/-(\d+)$/); return g ? +g[1] + 1 : 0; };
  let r = await put(`bytes */${m.size}`), CH = 16 * MB;
  while (r.status === 308) { const s = from(r), e = Math.min(m.size, s + CH) - 1; r = await put(`bytes ${s}-${e}/${m.size}`, await io.read(m, s, e)); }
  if (!r.ok || !r.j?.id) { if ([404, 410].includes(r.status)) await io.save({ session: null }); throw fail(r); }
  const id = r.j.id; await io.save({ postId: id });
  if (p.firstComment) await extra(io, async () => { const c = await call('youtube', YT + '/commentThreads' + qs({ part: 'snippet' }), { ...io.o, ...json(tok.accessToken, { snippet: { videoId: id, topLevelComment: { snippet: { textOriginal: p.firstComment } } } }) }); if (!c.ok) throw fail(c); });
  return { status: 'published', url: `https://www.youtube.com/watch?v=${id}` };
}

async function instagram(t, p, acc, tok, io) {
  const M = (path, body, params) => meta('instagram', path, tok, io.o, body, params), ig = acc.id;
  const ready = id => io.poll(async () => { const s = await M(id, null, { fields: 'status_code,status' }); if (['ERROR', 'EXPIRED'].includes(s.status_code)) throw new SocialError(`إنستجرام رفض الملف: ${String(s.status || s.status_code).slice(0, 200)}`); return s.status_code === 'IN_PROGRESS' ? null : s.status_code; });
  if (!t.creation) {
    const ai = p.opts.ai ? { is_ai_generated: true } : {}, many = p.media.length > 1;
    let body;
    if (many) {
      const ids = [...(t.children || [])];
      for (const m of p.media.slice(ids.length)) { ids.push((await M(`${ig}/media`, { image_url: io.url(m), is_carousel_item: true })).id); await io.save({ children: [...ids] }); }
      for (const id of ids) if (!await ready(id)) return LATER;
      body = { media_type: 'CAROUSEL', children: ids.join(','), caption: p.text, ...ai };
    } else {
      const m = p.media[0], f = m.type === 'video' ? { video_url: io.url(m) } : { image_url: io.url(m) };
      body = p.story ? { media_type: 'STORIES', ...f, ...ai } : m.type === 'video' ? { media_type: 'REELS', ...f, caption: p.text, share_to_feed: p.opts.igFeed, ...ai } : { ...f, caption: p.text, ...ai };
    }
    await io.save({ creation: (await M(`${ig}/media`, body)).id });
  }
  const s = await ready(t.creation); if (!s) return LATER;
  let id = null;
  if (s !== 'PUBLISHED') { // «PUBLISHED» = نزل في محاولة ضاع ردها
    await io.point();
    try { id = (await M(`${ig}/media_publish`, { creation_id: t.creation })).id; }
    catch (e) { if (e.kind !== 'net') throw e; const again = await M(t.creation, null, { fields: 'status_code' }); if (again.status_code !== 'PUBLISHED') return { status: 'processing', wait: MIN }; }
  }
  if (!id) return { status: 'published', url: null };
  await io.save({ postId: id });
  if (p.firstComment && !p.story) await extra(io, () => M(`${id}/comments`, { message: p.firstComment }));
  return { status: 'published', url: (await M(id, null, { fields: 'permalink' }).catch(() => ({}))).permalink || null };
}

async function facebook(t, p, acc, tok, io) {
  const M = (path, body, params) => meta('facebook', path, tok, io.o, body, params), pg = acc.id, m = p.media[0];
  const done = async (id, { comment = true } = {}) => { await io.save({ postId: id });
    if (p.firstComment && comment && !p.story) await extra(io, () => M(`${id}/comments`, { message: p.firstComment }));
    const u = (await M(id, null, { fields: 'permalink_url' }).catch(() => ({}))).permalink_url; return { status: 'published', url: u ? new URL(u, 'https://www.facebook.com').href : null }; };
  if (p.kind !== 'video') {
    if (p.kind === 'text') { await io.point(); return done((await M(`${pg}/feed`, { message: p.text })).id); }
    if (!p.story && p.media.length === 1) { await io.point(); const r = await M(`${pg}/photos`, { url: io.url(m), message: p.text }); return done(r.post_id || r.id); }
    const ids = [...(t.photos || [])];
    for (const x of p.media.slice(ids.length)) { ids.push((await M(`${pg}/photos`, { url: io.url(x), published: false })).id); await io.save({ photos: [...ids] }); }
    await io.point();
    if (p.story) { const r = await M(`${pg}/photo_stories`, { photo_id: ids[0] }); await io.save({ postId: r.post_id || null }); return { status: 'published', url: null }; }
    return done((await M(`${pg}/feed`, { message: p.text, attached_media: ids.map(media_fbid => ({ media_fbid })) })).id);
  }
  // الفيديو: ستوري، أو ريل لو بالطول ولحد 90 ثانية، والباقي فيديو صفحة عادي
  const reel = !p.story && m.h > m.w && m.secs >= 3 && m.secs <= 90, edge = p.story ? 'video_stories' : reel ? 'video_reels' : null, ai = p.opts.ai ? { is_ai_generated: true } : {};
  const st = async () => (await M(t.video, null, { fields: 'status' })).status || {};
  const bad = s => ['error', 'expired', 'upload_failed'].includes(s.video_status) ? new SocialError('فيسبوك رفض الفيديو: ' + String(s.processing_phase?.errors?.[0]?.message || s.uploading_phase?.errors?.[0]?.message || s.video_status).slice(0, 200)) : null;
  if (!t.sentAt) {
    if (!edge) { await io.point(); await io.save({ video: (await M(`${pg}/videos`, { file_url: io.url(m), description: p.text, ...(p.title ? { title: p.title } : {}) })).id }); }
    else {
      if (!t.video) { const r = await M(`${pg}/${edge}`, { upload_phase: 'start' }); if (!/^https:\/\/rupload\.facebook\.com\//.test(r.upload_url || '')) throw new SocialError('فيسبوك مارجّعش عنوان الرفع.');
        const u = await call('facebook', r.upload_url, { ...io.o, method: 'POST', timeout: 240e3, headers: { Authorization: `OAuth ${tok.accessToken}`, file_url: io.url(m) } });
        if (!u.ok || !u.j?.success) throw metaError(u.j?.error || { message: u.j?.debug_info?.message || 'الرفع ماكملش' });
        await io.save({ video: String(r.video_id) }); }
      const up = await io.poll(async () => { const s = await st(), e = bad(s); if (e) throw e; return s.uploading_phase?.status === 'complete' || ['upload_complete', 'processing', 'ready'].includes(s.video_status) || null; });
      if (!up) return LATER;
      await io.point();
      const r = await M(`${pg}/${edge}`, { video_id: t.video, upload_phase: 'finish', ...(p.story ? {} : { video_state: 'PUBLISHED', description: p.text, ...(p.title ? { title: p.title } : {}) }), ...ai });
      await io.save({ postId: r.post_id || t.video });
    }
  }
  if (!t.video) throw new SocialError('مش متأكدين إن الفيديو نزل على فيسبوك.', 'net');
  const ok = await io.poll(async () => { const s = await st(), e = bad(s); if (e) throw e; return s.publishing_phase?.status === 'complete' || (!edge && s.video_status === 'ready') || null; });
  return ok ? done(t.postId || t.video) : LATER;
}

async function tiktokPost(t, p, acc, tok, io) {
  if (!t.share) {
    if (t.sentAt) throw new SocialError('مش متأكدين إن تيك توك استلم المنشور.', 'net');
    const info = { is_brand_organic: p.opts.promo, is_branded_content: false }; await io.point();
    const d = p.kind === 'video'
      ? await tiktok('/business/video/publish/', tok, io.o, { business_id: acc.id, video_url: io.own(p.media[0]), post_info: { caption: p.text, ...info, ...(p.opts.ai ? { is_ai_generated: true } : {}) } })
      : await tiktok('/business/photo/publish/', tok, io.o, { business_id: acc.id, photo_images: p.media.map(io.own), post_info: { privacy_level: 'PUBLIC_TO_EVERYONE', ...(p.title ? { title: p.title.slice(0, 90) } : {}), caption: p.text, ...info } });
    if (!d.share_id) throw new SocialError('تيك توك مارجّعش رقم للمنشور.', 'net');
    await io.save({ share: String(d.share_id) });
  }
  const r = await io.poll(async () => { const d = await tiktok('/business/publish/status/', tok, io.o, null, { business_id: acc.id, publish_id: t.share });
    if (d.status === 'FAILED') throw new SocialError('تيك توك رفض المنشور: ' + String(d.reason || '').slice(0, 200)); return d.status === 'PUBLISH_COMPLETE' ? d : null; });
  if (!r) return LATER;
  const id = r.post_ids?.[0]; if (id) await io.save({ postId: String(id) });
  return { status: 'published', url: id && /^@[\w.]+$/.test(acc.name || '') ? `https://www.tiktok.com/${acc.name}/${p.kind === 'video' ? 'video' : 'photo'}/${id}` : null };
}

async function snapchat(t, p, acc, tok, io) {
  const m = p.media[0], root = `/v1/public_profiles/${encodeURIComponent(acc.id)}`, J = body => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!t.mediaId) { // سناب بيستلم الملف متشفّر على أجزاء
    const key = randomBytes(32), iv = randomBytes(16), c = createCipheriv('aes-256-cbc', key, iv), enc = Buffer.concat([c.update(await io.read(m, 0, m.size - 1)), c.final()]);
    const d = await snap(`${root}/media`, tok, io.o, J({ type: m.type === 'video' ? 'VIDEO' : 'IMAGE', name: m.file, key: key.toString('base64'), iv: iv.toString('base64') }));
    if (!d.media_id || !d.add_path || !d.finalize_path) throw new SocialError('سناب مارجّعش مكان الرفع.');
    const form = (o, file) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, String(v)); if (file) f.set('file', new Blob([file]), m.file); return { method: 'POST', body: f, timeout: 240e3 }; };
    for (let i = 0, n = 1; i < enc.length; i += 30 * MB, n++) await snap(d.add_path, tok, io.o, form({ action: 'ADD', part_number: n }, enc.subarray(i, i + 30 * MB)));
    await snap(d.finalize_path, tok, io.o, form({ action: 'FINALIZE' }));
    await io.save({ mediaId: d.media_id });
  }
  const jobs = [...(p.opts.snap !== 'spot' ? ['stories'] : []), ...(p.opts.snap !== 'story' ? ['spotlights'] : [])];
  for (const j of jobs) { if (t.did?.[j]) continue;
    await io.point();
    const r = await snap(`${root}/${j}`, tok, io.o, J(j === 'stories' ? { media_id: t.mediaId } : { media_id: t.mediaId, locale: 'ar_SA', description: p.text.slice(0, 160) }));
    await io.save({ did: { ...t.did, [j]: r.spotlight_id || true }, sentAt: null });
  }
  return { status: 'published', url: null, ...(jobs.includes('spotlights') ? { warn: 'السبوتلايت بيظهر بعد ما سناب يراجعه.' } : {}) };
}
const PUBLISH = { youtube, instagram, facebook, tiktok: tiktokPost, snapchat };
// اللي نقدر نتأكد منه بعد ما الرد يضيع، فنكمّل عادي بدل ما نوقف. الباقي بيبقى «راجعه بنفسك»
const canResume = t => t.net === 'youtube' || (t.net === 'instagram' && t.creation) || (t.net === 'facebook' && t.video) || (t.net === 'tiktok' && t.share);

// خطوة واحدة لحساب واحد. env: { token(key), save(patch), read(m,s,e), sleep, fetchFn, now }. مابترميش خطأ: بترجّع الحالة الجديدة.
export async function runTarget(postId, post, key, account, env) {
  const t = { ...post.targets[key] }, now = env.now || Date.now, sleep = env.sleep || (ms => new Promise(r => setTimeout(r, ms)));
  const save = async patch => { Object.assign(t, patch); await env.save(patch); };
  if (t.sentAt && !canResume(t)) { await save({ status: 'check', error: 'النشر اتقطع في نصه. بص على الحساب: لو نزل خلاص سيبه، ولو مانزلش دوس «حاول تاني».' }); return t; }
  const io = { o: { fetchFn: env.fetchFn }, save, read: env.read, url: m => storeUrl(env.bucket, postId, m), own: m => `${MEDIA_BASE}${postId}/${m.file}`,
    point: () => save({ status: 'sending', sentAt: new Date(now()).toISOString() }),
    poll: async fn => { for (let i = 0; i < 9; i++) { if (i) await sleep(10e3); const v = await fn(); if (v) return v; } return null; } };
  try {
    if (!account) throw new SocialError('الحساب اتفصل من المنصة أو اتنقل لبراند تاني.', 'auth');
    if (!t.startedAt) await save({ status: 'working', startedAt: new Date(now()).toISOString(), error: null });
    const r = await PUBLISH[t.net](t, post, account, await env.token(account), io);
    if (r.status === 'processing' && now() - Date.parse(t.startedAt) > 90 * MIN) await save({ status: 'check', error: `${NET_AR[t.net]} لسه مأكدش النشر بعد ساعة ونص. بص على الحساب.` });
    else { const { wait, ...x } = r; await save({ ...x, nextAt: wait ? new Date(now() + wait).toISOString() : null, ...(x.status === 'published' ? { publishedAt: new Date(now()).toISOString(), error: null, session: null } : {}) }); }
  } catch (e) {
    const tries = (t.tries || 0) + 1, lost = e.kind === 'net' || !(e instanceof SocialError);
    if (!(e instanceof SocialError)) console.error('socialPublish', t.net, e);
    if (t.sentAt && lost && !canResume(t)) await save({ status: 'check', tries, error: `الرد ضاع وقت النشر (${e.message}) بص على الحساب: لو نزل خلاص سيبه، ولو مانزلش دوس «حاول تاني».` });
    else if (lost && tries < 4) await save({ status: t.sentAt ? 'processing' : 'working', tries, error: e.message, nextAt: new Date(now() + tries * 3 * MIN).toISOString() });
    else await save({ status: t.sentAt && lost ? 'check' : 'failed', tries, error: e.message, kind: e.kind || null });
  }
  return t;
}
export const OPEN = ['scheduled', 'working', 'sending', 'processing'];
export function summary(targets, now = Date.now()) {
  const l = Object.values(targets).filter(t => t.status !== 'cancelled'), st = l.map(t => t.status), open = l.filter(t => OPEN.includes(t.status));
  if (open.length) return { status: 'working', due: new Date(Math.max(now + 30e3, Math.min(...open.map(t => Date.parse(t.nextAt) || now)))).toISOString() };
  if (!l.length) return { status: 'cancelled', due: null };
  const ok = st.filter(s => s === 'published').length, wait = st.includes('waiting');
  if (wait && st.every(s => ['published', 'waiting'].includes(s))) return { status: 'waiting', due: null };
  return { status: ok === l.length ? 'published' : st.includes('check') ? 'check' : ok || wait ? 'partial' : 'failed', due: null };
}
// إعادة المحاولة للي مانزلش بس: بتبدأ من الأول ومابتلمسش اللي اتنشر. سناب بيحتفظ باللي نزل منه (did)
export function retryTargets(targets) {
  return Object.fromEntries(Object.entries(targets).map(([k, t]) => [k, ['failed', 'check'].includes(t.status) ? { net: t.net, name: t.name, status: 'scheduled', ...(t.did ? { did: t.did } : {}) } : t]));
}
// اللي بيوصل للمتصفح: من غير جلسات الرفع والأرقام الداخلية
export const view = (id, p) => ({ id, when: localOf(p.when), kind: p.kind, story: !!p.story, title: p.title || '', text: String(p.text || '').slice(0, 300), by: p.by, byName: p.byName || null, at: p.at, status: p.status, statusAr: STATUS_AR[p.status] || p.status, mediaGone: !!p.mediaGone,
  targets: Object.values(p.targets || {}).map(t => ({ net: t.net, network: NET_AR[t.net], name: t.name, status: t.status, statusAr: STATUS_AR[t.status] || t.status, hand: !!t.hand, url: /^https:\/\//.test(t.url || '') ? t.url : null, error: t.error || null, warn: t.warn || null })) });

// ─────────── النشر باليد: المنصة اللي لسه مالهاش نشر مباشر بتوصل لحد من الفريق مهمة جاهزة ───────────
// مين بينشر إيه: brand.modules.content.hand = { <المنصة>: <إيميل> } (من الإدارة ← حسابات السوشيال). أول ما المنصة تتفعّل مباشر الإعداد مابيتستخدمش.
export function handAccounts(brand, members, direct) {
  return Object.entries(brand?.modules?.content?.hand || {}).filter(([net, e]) => e && Object.hasOwn(NET_AR, net) && !direct.some(a => a.net === net)).map(([net, e]) => {
    const m = members.find(x => x.email === e); return m && !m.disabled && (m.isOwner || m.isAdmin || m.brands?.[brand.id]) ? { key: 'hand_' + net, net, name: m.name || e, hand: e } : null; }).filter(Boolean);
}
export const handTaskId = (id, net) => `pub_${id}_${net}`;
const clock = iso => { const [h, m] = localOf(iso).slice(11).split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`; };
const placeOf = (p, net) => (net === 'snapchat' ? { both: 'سبوتلايت + ستوري', spot: 'سبوتلايت', story: 'ستوري' }[p.opts?.snap] : p.story ? 'ستوري' : p.kind === 'video' ? 'فيديو' : 'منشور') || 'منشور';
export function handTask(id, p, key) {
  const t = p.targets[key], day = localOf(p.when).slice(0, 10), place = placeOf(p, t.net), name = String(p.title || p.text || 'ستوري').split('\n')[0].slice(0, 60);
  return { title: `${NET_AR[t.net]} ${clock(p.when)}: ${name}`, details: `ينزل على ${NET_AR[t.net]} (${place}) يوم ${+day.slice(8)}/${+day.slice(5, 7)} الساعة ${clock(p.when)} بتوقيت الرياض.`, assignee: t.hand, assigneeName: t.name, due: day, priority: 'normal',
    brandId: p.brandId, module: 'content', ref: { kind: 'socialHand', id, target: key, label: name, key: `${p.brandId}/socialPost/${id}` },
    hand: { net: t.net, network: NET_AR[t.net], place, text: p.text || '', files: (p.media || []).map(m => ({ url: `${MEDIA_BASE}${id}/${m.file}`, type: m.type })) }, done: false, cancelled: false, by: 'system', byName: null, at: new Date() };
}

// ─────────── المحرك فوق قاعدة البيانات ───────────
export function publisher({ db, WS, bucket, token, notify, clear = async () => {}, log, fetchFn, lookup, sleep }) {
  const col = db.collection(`${WS}/socialPosts`), iso = t => new Date(t).toISOString();
  const owned = async brandId => (await db.collection(`${WS}/socialAccounts`).where('brandId', '==', brandId).get()).docs.map(x => ({ key: x.id, ...x.data(), id: x.data().accountId })).filter(a => !a.off);
  const change = (id, brandId, fn) => db.runTransaction(async tx => { const ref = col.doc(id), p = (await tx.get(ref)).data(); if (!p || p.brandId !== brandId) throw new Error('المنشور مش موجود.'); const next = fn(p); tx.update(ref, next); return { ...p, ...next }; });
  const all = (targets, from, to) => Object.fromEntries(Object.entries(targets).map(([k, t]) => [k, from.includes(t.status) ? { ...t, status: to } : t]));
  const accounts = async brandId => {
    const direct = (await owned(brandId)).filter(a => a.direct && canPublish(a)), b = (await db.collection(`${WS}/brands`).doc(brandId).get()).data();
    if (!Object.values(b?.modules?.content?.hand || {}).some(Boolean)) return direct;
    return [...direct, ...handAccounts({ ...b, id: brandId }, (await db.collection(`${WS}/members`).get()).docs.map(d => ({ ...d.data(), email: d.id })), direct)];
  };
  const taskDoc = tid => db.collection(`${WS}/tasks`).doc(tid), hands = p => Object.entries(p.targets).filter(([, t]) => t.hand);
  const tell = (p, id, key, title) => { const t = p.targets[key], x = handTask(id, p, key); return notify([t.hand], { type: 'task', key: 'task:' + handTaskId(id, t.net), brandId: p.brandId, link: '#/all/mytasks', title: title(x), body: x.details }).catch(e => console.warn('hand notify', e.message)); };
  // مهمة لكل منصة بتنزل باليد: بتتعمل مع الجدولة، وبتتلغي مع إلغائها
  const openHands = async (id, p) => { for (const [k, t] of hands(p)) if (t.status === 'scheduled') { await taskDoc(handTaskId(id, t.net)).set(handTask(id, p, k)); await tell(p, id, k, x => `📲 عليك تنشر: ${x.title}`); } };
  const closeHands = async (id, p) => { for (const [, t] of hands(p)) { const tid = handTaskId(id, t.net), ref = taskDoc(tid), x = (await ref.get()).data(); if (!x || x.done) continue;
    await ref.update({ done: true, cancelled: true, doneAt: new Date(), note: 'النشر اتلغى.' }); for (const c of ['task:', 'taskdue:', 'taskoverdue:']) await clear(c + tid);
    await notify([x.assignee], { type: 'task', brandId: p.brandId, link: '#/all/mytasks', title: `اتلغى، ماتنشروش: ${x.title}`, body: '' }).catch(e => console.warn('hand notify', e.message)); } };
  return {
    owned, accounts,
    // صاحب المهمة علّمها «نزلت» (published) أو رجّعها مفتوحة (open)، أو المدير لغاها (cancelled)
    async handMark(task, to) {
      const { id, target: k } = task.ref || {}; if (!id || !k) return;
      await db.runTransaction(async tx => { const ref = col.doc(id), p = (await tx.get(ref)).data(), now = Date.now(); if (!p?.targets?.[k]?.hand || p.status === 'cancelled') return;
        const later = Date.parse(p.when) > now, targets = { ...p.targets, [k]: { ...p.targets[k], status: to === 'open' ? (later ? 'scheduled' : 'waiting') : to, publishedAt: to === 'published' ? iso(now) : null } };
        if (to === 'open' && later) return tx.update(ref, { targets, status: 'scheduled', due: p.when, runAt: p.when, mediaUntil: null });
        if (Object.values(targets).some(t => OPEN.includes(t.status))) return tx.update(ref, { targets });
        const s = summary(targets); tx.update(ref, { targets, ...s, mediaUntil: iso(now + (s.status === 'published' ? 2 : 30) * DAY) }); });
    },
    // fixedId: رقم ثابت للمنشور (ستوري الخطة)، فلو النداء اتكرر نفس المنشور مايتعملش مرتين
    async schedule(input, who, fixedId = null) {
      const post = buildPost(input, await accounts(input.brandId)), ref = fixedId ? col.doc(fixedId) : col.doc(), id = ref.id;
      if (fixedId && (await ref.get()).exists) return { id };
      let media;
      try { media = await storeMedia(id, post, bucket(), { fetchFn, lookup }); checkMedia(post, media); }
      catch (e) { if (post.urls.length) await dropMedia(id, bucket()).catch(() => {}); throw e; }
      const { urls, draft, ...rec } = post, now = Date.now();
      await ref[fixedId ? 'create' : 'set']({ ...rec, media, brandId: input.brandId, by: who.email, byName: who.name, at: iso(now), runAt: rec.when, due: draft ? null : rec.when, mediaUntil: draft ? iso(now + 60 * DAY) : null });
      await log(input.brandId, who.email, `النشر المباشر: ${draft ? 'مسودة' : 'جدولة'} ${localOf(rec.when)} على ${Object.values(rec.targets).map(t => `${NET_AR[t.net]} ${t.name}`).join('، ')}`);
      if (!draft) await openHands(id, { ...rec, media, brandId: input.brandId });
      return { id };
    },
    async list(brandId) { return (await col.where('brandId', '==', brandId).get()).docs.map(x => [x.id, x.data()]).sort((a, b) => String(b[1].at).localeCompare(String(a[1].at))).slice(0, 40).map(([id, p]) => view(id, p)); },
    async cancel(id, brandId) { const p = await change(id, brandId, p => { if (p.status !== 'scheduled' && !(p.status === 'waiting' && !Object.values(p.targets).some(t => t.status === 'published'))) throw new Error('المنشور ده بدأ ينزل أو خلص، فمش هينفع يتلغي من هنا.'); return { status: 'cancelled', due: null, mediaUntil: iso(Date.now() + 30 * DAY), targets: all(p.targets, ['scheduled', 'waiting'], 'cancelled') }; }); await closeHands(id, p); return p; },
    // المسودة أو الملغي ← الجدول، بميعاده أو بميعاد جديد
    async resume(id, brandId, when) { const p = await change(id, brandId, p => { if (!['cancelled', 'draft'].includes(p.status)) throw new Error('المنشور ده متجدول أو نزل خلاص.'); if (p.mediaGone) throw new Error('ملفات المنشور اتمسحت من عندنا. اعمله من جديد.');
      const t = when ? whenAt(when) : Date.parse(p.when); checkWhen(t, Date.now()); return { status: 'scheduled', when: iso(t), runAt: iso(t), due: iso(t), mediaUntil: null, targets: all(p.targets, ['cancelled', 'draft'], 'scheduled') }; }); await openHands(id, p); return p; },
    retry: (id, brandId) => change(id, brandId, p => { if (!['failed', 'partial', 'check'].includes(p.status)) throw new Error('مفيش حاجة واقفة في المنشور ده.'); if (p.mediaGone) throw new Error('ملفات المنشور اتمسحت من عندنا. اعمله من جديد.');
      const now = iso(Date.now()); return { status: 'scheduled', runAt: now, due: now, mediaUntil: null, targets: retryTargets(p.targets) }; }),
    async runOne(id) {
      const ref = col.doc(id), now = Date.now();
      // الحجز: اللي ياخد المنشور بيأجّل ميعاده 12 دقيقة، فمفيش دورتين ينشروه مع بعض، ولو الدورة وقعت بيترجع له لوحده
      const post = await db.runTransaction(async tx => { const p = (await tx.get(ref)).data(); if (!p?.due || p.due > iso(now) || !['scheduled', 'working'].includes(p.status)) return null; tx.update(ref, { status: 'working', due: iso(now + 12 * MIN) }); return p; });
      if (!post) return null;
      const put = (k, patch) => ref.set({ targets: { [k]: patch } }, { merge: true });
      const targets = { ...post.targets }, accs = new Map((await owned(post.brandId)).map(a => [a.key, a]));
      for (const [k, t] of hands(post)) if (OPEN.includes(t.status)) { // ميعاده جه: التنبيه لصاحب المهمة، والحالة «مستني ينزل باليد» لحد ما يعلّم
        const ref = taskDoc(handTaskId(id, t.net)); if (!(await ref.get()).data()) await ref.set(handTask(id, post, k));
        await put(k, { status: 'waiting' }); targets[k] = { ...t, status: 'waiting' }; await tell(post, id, k, x => `⏰ دلوقتي ميعاد النشر: ${x.title}`); }
      await Promise.all(Object.entries(targets).filter(([, t]) => OPEN.includes(t.status) && !(Date.parse(t.nextAt) > now)).map(async ([k, t]) => {
        // السيرفر كان واقف والميعاد عدّى بكتير: مانفاجئش حد بمنشور متأخر
        if (!t.startedAt && now - Date.parse(post.runAt || post.when) > 6 * 36e5) { const x = { status: 'failed', error: 'الميعاد عدّى بأكتر من 6 ساعات والمنشور مانزلش. دوس «حاول تاني» لو لسه عايزه.' }; await put(k, x); targets[k] = { ...t, ...x }; return; }
        targets[k] = await runTarget(id, post, k, accs.get(k), { token, fetchFn, sleep, bucket: bucket().name, save: patch => put(k, patch), read: async (m, s, e) => (await bucket().file(dirOf(id) + m.file).download({ start: s, end: e }))[0] });
      }));
      // من النسخة اللي على القاعدة: صاحب مهمة النشر باليد ممكن يكون علّم «نزلت» وإحنا بننشر الباقي
      const s = await db.runTransaction(async tx => { const s = summary((await tx.get(ref)).data().targets); tx.update(ref, { ...s, ...(s.due ? {} : { mediaUntil: iso(Date.now() + (s.status === 'published' ? 2 : s.status === 'waiting' ? 30 : 14) * DAY) }) }); return s; });
      if (['failed', 'partial', 'check'].includes(s.status)) await notify([post.by], { type: 'task', key: 'socialpost:' + id, brandId: post.brandId, link: `#/${post.brandId}/content`, title: s.status === 'check' ? '⚠️ منشور محتاج تبص عليه' : '⚠️ منشور مانزلش على كل المنصات',
        body: `${(post.title || post.text || 'ستوري').slice(0, 80)}\n${Object.values(targets).filter(t => ['failed', 'check'].includes(t.status)).map(t => `${NET_AR[t.net]}: ${t.error}`).join('\n')}` }).catch(e => console.warn('socialPublish notify', e.message));
      return s;
    },
    async tick() {
      const now = iso(Date.now()), due = await col.where('due', '<=', now).orderBy('due').limit(5).get();
      for (const r of await Promise.allSettled(due.docs.map(d => this.runOne(d.id)))) if (r.reason) console.error('socialPublish tick', r.reason);
      const old = await col.where('mediaUntil', '<=', now).limit(10).get();
      for (const d of old.docs) { try { if ((d.data().media || []).length) await dropMedia(d.id, bucket()); await d.ref.update({ mediaUntil: null, mediaGone: true }); } catch (e) { console.warn('socialPublish media', e.message); } }
      return due.size;
    },
  };
}

// تيك توك بيسحب الملفات من عنوان متوثّق باسمنا بس: بنسجّل العنوان، ونعرض ملف الإثبات من hooks/media، ونطلب التوثيق
export async function verifyTiktokUrl(appId, secret, saveCfg, { fetchFn } = {}) {
  const o = { fetchFn }, body = { app_id: appId, secret, url_property_meta: { property_type: 2, url: MEDIA_BASE } };
  let p = {};
  try { p = (await tiktok('/business/property/add/', null, o, body)).url_property_info || {}; }
  catch (e) { if (e.kind === 'net' || !/exist|already|duplicat/i.test(e.message)) throw e; } // متسجّل من قبل: ملف الإثبات عندنا
  if (p.property_status === 1) return { ok: true };
  if (p.file_name && p.signature) { if (!/^[\w-]{3,120}\.txt$/.test(p.file_name)) throw new SocialError('تيك توك رجّع اسم ملف مش متوقع.'); await saveCfg({ ttFile: p.file_name, ttSignature: String(p.signature) }); }
  const v = (await tiktok('/business/property/verify/', null, o, body)).url_property_info || {};
  if (v.property_status !== undefined && v.property_status !== 1) throw new SocialError('تيك توك لسه ماوثّقش العنوان. جرّب تاني كمان دقيقة.');
  return { ok: true };
}
