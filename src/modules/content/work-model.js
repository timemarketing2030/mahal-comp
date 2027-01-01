// شغل القطعة اللي خلص (الصورة أو الفيديو النهائي) من ملفاتها: اللي ظاهر دلوقتي بس، واللي اتبدّل بيختفي. من غير واجهة عشان يتجرب.
import { embedUrl } from '../../shared/task-files.js';
import { linksOf, refAsk, refFind, refKey, refLinks } from '../../shared/ref-link.js';
import { lightOf, noFull, recentErr, working } from '../../core/light-media.js';

const DRIVE = 'https://drive.google.com';
const BATCH = 10 * 6e4; // ملفات اترفعت ورا بعض (فرق لحد 10 دقايق) = نفس النسخة
const id = x => (/^[\w-]{6,120}$/.test(x || '') ? x : '');
const list = v => { if (Array.isArray(v)) return v; try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
const kindOf = (mime, name = '') => /^video\//.test(mime) || /\.(mp4|mov|m4v|webm)$/i.test(name) ? 'video' : /^image\//.test(mime) || /\.(jpe?g|png|webp|gif|heic)$/i.test(name) ? 'image' : 'file';
const DONE = ['final_ok', 'camp_ok', 'ready', 'camp_ready', 'published', 'camp_done'];
const time = x => Date.parse(x.at) || 0;
const folderId = u => { try { const x = new URL(u); return x.hostname !== 'drive.google.com' ? '' : id(x.pathname.match(/\/folders\/([^/]+)/)?.[1] || (/^\/open$/.test(x.pathname) && x.searchParams.get('id'))); } catch { return ''; } };

// أي لينك ينفع يتفتح جوه المنصة: ملف درايف أو يوتيوب، منشور إنستجرام، فيديو تيك توك. غير كده '' وبيتفتح بره
export function inApp(url) {
  const u = String(url || '').trim(); if (!/^https:\/\//.test(u)) return '';
  const e = embedUrl(u); if (e) return e;
  let x; try { x = new URL(u); } catch { return ''; }
  if (/^(www\.)?instagram\.com$/.test(x.hostname)) { const m = x.pathname.match(/\/(p|reel|reels|tv)\/([\w-]{5,40})/); return m ? `https://www.instagram.com/${m[1] === 'p' ? 'p' : 'reel'}/${m[2]}/embed` : ''; }
  if (/^(www\.)?snapchat\.com$/.test(x.hostname)) { const m = x.pathname.match(/\/spotlight\/([\w-]{20,200})/); return m ? `https://www.snapchat.com/spotlight/${m[1]}/embed` : ''; }
  if (/^(www\.)?tiktok\.com$/.test(x.hostname)) { const m = x.pathname.match(/\/video\/(\d{8,25})/); return m ? `https://www.tiktok.com/embed/v2/${m[1]}` : ''; }
  return '';
}

// ملف (من القطعة أو المكتبة) بشكل المعاينة: الصورة الصغيرة، والعرض الكبير جوه المنصة
export function fileView(a) {
  const fid = id(a.file_id ?? a.id), name = String(a.name || 'ملف'), L = lightOf(fid) || {}, said = a.kind || kindOf(String(a.mime || ''), name), k = said === 'file' && L.mime ? kindOf(L.mime, L.name) : said, own = /^https:\/\//.test(String(a.url)) && !/^https:\/\/drive\.google\.com\//.test(a.url);
  const base = { id: fid || String(a.url || name), name, kind: k, link: String(a.url || (fid ? `${DRIVE}/file/d/${fid}/view` : '')), at: a.at || '', by: a.by || '', ...(a.ratio ? { ratio: a.ratio } : {}), ...(fid && !own ? { fid } : {}) };
  const thumb = a.thumb || L.thumb || (own && k === 'image' ? a.url : ''), big = own && k !== 'file' ? a.url : k === 'image' ? a.view || L.view : k === 'video' ? L.play : '';
  // want = ملف درايف لسه مالوش نسخة خفيفة (a.guess: لينك متسلّم، نوعه لسه مش معروف)
  if (fid && !own && (!big || noFull(L)) && !recentErr(L) && !working(L) && (k !== 'file' || a.guess && !L.mime)) base.want = fid;
  if (!own && L.full) base.full = L.full; // الجودة الأصلية: العارض بيحمّلها لما يكبر
  // مرفوع على المنصة أو ليه معاينة عندنا: بيتعرض على طول. غير كده بمشغّل الدرايف جوه المنصة
  return big ? { ...base, url: big, thumb, type: k + '/*' } : { ...base, url: base.link, thumb, embed: fid ? `${DRIVE}/file/d/${fid}/preview` : inApp(a.url), type: 'embed/' + k };
}

// ملفات فولدر الدرايف اللي اتسلّم بلينك، بعد ما المنصة قرت اللي جواه
const dirFiles = (dir, link) => (dir && lightOf(dir)?.files || []).map(f => ({ ...fileView({ id: f.id, name: f.name, mime: f.mime }), dir: link }));
// المصوّر سلّم بلينك فولدر (مش فولدر القطعة نفسه)
const rawDir = p => { const u = String(p.files_link || '').match(/https:\/\/[^\s,]+/)?.[0] || ''; return RAW_STAGES.includes(p.stage) && u !== String(p.folder || '').trim() ? folderId(u) : ''; };
// ملفات القطعة اللي محتاجة نسخة خفيفة ('' = مفيش). الفولدر بيتقري من جديد كل شوية عشان اللي اتبدّل فيه يبان
const STALE = 10 * 6e4;
export function needLight(p) {
  const l = [...workFiles(p), ...rawFiles(p)], dirs = [...l.filter(f => f.dir).map(f => folderId(f.dir)), rawDir(p)].filter(d => { const x = d && lightOf(d); return d && !recentErr(x) && !(x?.files && Date.now() - Date.parse(x.at) < STALE); });
  return [...new Set([...l.map(f => f.want).filter(Boolean), ...dirs, ...refLinks(p).map(refKey).filter(k => { const d = lightOf(k); return !d?.thumb && !d?.to && !recentErr(d); })])].sort().join(',');
}

// النسخة الحالية من ملفات نوع واحد: آخر مجموعة اترفعت ورا بعض
const newest = l => { const s = l.slice().sort((a, b) => time(b) - time(a)); let n = 1; while (n < s.length && (s[n - 1].add || time(s[n - 1]) - time(s[n]) <= BATCH)) n++; return s.slice(0, n).reverse(); };

// ملفات القطعة النهائية الظاهرة دلوقتي. القديم بيختفي لما يترفع بداله: صاحبه قال «بدّل» (old)، أو بنفس الاسم، أو بعد ما القطعة رجعت للتعديل، أو برفعة جديدة.
// الكاروسيل شرايح: رفعة جديدة ممكن تكون شريحة زيادة، فالقديم بيفضل إلا لو رجعت واترفعت كلها من جديد.
export function workFiles(p) {
  let l = list(p.assets).filter(a => a && a.sub !== 'raw' && !a.old && (a.id || a.url)); // add = اتضاف على اللي قبله مش بداله
  const seen = new Set(); // نفس الاسم = بديل، والأحدث بيكسب
  l = l.slice().sort((a, b) => time(b) - time(a)).filter(a => { const k = String(a.name || '').trim(); return !k || !seen.has(k) && seen.add(k); }).sort((a, b) => time(a) - time(b));
  const back = Math.max(0, ...list(p.log).filter(x => /^رجّعها لـ/.test(String(x?.text))).map(time)), after = l.filter(a => time(a) > back), before = l.filter(a => time(a) <= back);
  const slides = p.content_type === 'كاروسيل';
  if (back && after.length && !after.some(a => a.add) && (!slides || after.length >= before.length)) l = after;
  // قطعة بكذا مقاس (كامبين): كل مقاس نسخته لوحده، فرفع «بالعرض» بعدين مابيخفيش «بالطول»
  const ratios = a => a.map(x => x.ratio).filter(Boolean);
  if (l !== before && l === after) l = [...before.filter(a => a.ratio && ratios(after).length && !ratios(after).includes(a.ratio)), ...after];
  if (!slides) { const by = k => l.filter(a => kindOf(String(a.mime || ''), a.name) === k), sets = x => [...new Set(x.map(a => a.ratio || ''))].map(r => x.filter(a => (a.ratio || '') === r)); l = ['image', 'video', 'file'].flatMap(k => by(k).length ? sets(by(k)).flatMap(newest) : []); }
  const out = l.map(fileView);
  // مارفعش من المنصة، حط لينك ملف على الدرايف: يظهر هو
  if (!out.length && !RAW_STAGES.includes(p.stage) && !list(p.assets).some(a => a?.sub === 'raw' && a.url === String(p.files_link || '').trim())) { const u = String(p.files_link || '').match(/https:\/\/[^\s,]+/)?.[0] || '', e = u && !folderId(u) ? embedUrl(u) : ''; const fid = id(u.match(/\/file\/d\/([^/?]+)/)?.[1]);
    if (e) out.push(fid ? { ...fileView({ id: fid, url: u, name: 'الملف النهائي', kind: 'file', guess: true }) } : { id: u, name: 'الملف النهائي', kind: 'video', url: u, link: u, thumb: '', embed: e, type: 'embed/video' });
    // سلّم بلينك فولدر: الدرايف بيعرض صوره جوه المنصة. بعد التسليم بس، عشان فولدر التصوير مايبانش كأنه الشغل النهائي
    const dir = DONE.includes(p.stage) && u !== String(p.folder || '').trim() ? folderId(u) : '';
    const inside = dirFiles(dir, u); if (inside.length) out.push(...inside);
    else if (dir) out.push({ id: dir, dir: u, name: 'فولدر الشغل', kind: 'file', url: u, link: u, thumb: '', folder: true, embed: `${DRIVE}/embeddedfolderview?id=${dir}#grid`, type: 'embed/folder' }); }
  // الغلاف: أول شريحة في الكاروسيل، وفي غيره آخر حاجة اترفعت
  const cover = slides ? out[0] : out.slice().sort((a, b) => (a.kind === 'file') - (b.kind === 'file') || time(b) - time(a))[0];
  return cover ? [cover, ...out.filter(f => f !== cover)] : [];
}
// التصوير الخام الظاهر (اللي اتبدّل بيختفي)، الأحدث الأول. واللي حط لينك ملف بس بيبان هو، طول ما القطعة لسه ماوصلتش المونتاج
const RAW_STAGES = ['shoot', 'raw_ok'];
export const liveRaw = p => list(p.assets).filter(a => a?.sub === 'raw' && !a.old && (a.id || a.url));
export function rawFiles(p) {
  const l = liveRaw(p).sort((a, b) => time(b) - time(a)).map(fileView); if (l.length || !RAW_STAGES.includes(p.stage)) return l;
  const u = String(p.files_link || '').match(/https:\/\/[^\s,]+/)?.[0] || '', embed = u && !folderId(u) ? inApp(u) : '', fid = /^https:\/\/drive\.google\.com\//.test(u) ? id(u.match(/\/file\/d\/([^/?]+)/)?.[1]) : '';
  if (rawDir(p)) return dirFiles(rawDir(p), u);
  if (fid) return [{ ...fileView({ id: fid, url: u, name: 'التصوير الخام', kind: 'video' }), id: u }];
  return embed ? [{ id: u, name: 'التصوير الخام', kind: 'video', url: u, link: u, thumb: '', embed, type: 'embed/video' }] : [];
}
// القطعة خلصت تنفيذ (حتى لو مستنية الاعتماد)؟ حالة الشغل على الصورة
export const WORK_TAG = { final_ok: ['مستني الاعتماد', 'wait'], camp_ok: ['مستني الاعتماد', 'wait'], edit: ['لسه بيتعدّل', 'wait'], ready: ['معتمد ✓', 'ok'], camp_ready: ['معتمد ✓', 'ok'], published: ['اتنشر ✓', 'ok'], camp_done: ['خلص ✓', 'ok'] };

// حالة التصوير الخام على صورته
export const RAW_TAG = { shoot: ['اتصوّر ✓', 'ok'], raw_ok: ['مستني الاعتماد', 'wait'] };
// القطعة عند التصوير وخامها مرفوع: اتصوّرت ولسه ماتبعتتش للاعتماد
export const shot = p => p.stage === 'shoot' && rawFiles(p).length > 0;

// مفيش شغل لسه: لينك المرجع نفسه (يوتيوب، تيك توك، إنستجرام، درايف، صورة) بيبان وبيشتغل، والمنشور لو اتنشر
export function refFiles(p) {
  const urls = [...(p.stage === 'published' ? [String(p.post_link || '').trim().split(/\s/)[0]] : []), ...linksOf(p)].filter(u => /^https:\/\//.test(u));
  return [...new Set(urls)].flatMap(u => { const L = (refAsk(u) || refFind(u)) && lightOf(refKey(u)) || {}, embed = inApp(L.to || u), yt = embed.match(/youtube-nocookie\.com\/embed\/([\w-]+)/)?.[1];
    if (!embed && /\.(jpe?g|png|webp|gif)(\?|$)/i.test(u)) return { id: u, name: 'المرجع', kind: 'image', url: u, link: u, thumb: u, type: 'image/*' };
    if (L.pics) return L.pics.map((x, i) => ({ id: u + '#' + i, name: 'المرجع', kind: 'image', url: x, link: u, thumb: x, type: 'image/*' })); // أول نتايج البحث
    if (!embed) return L.thumb ? { id: u, name: 'المرجع', kind: 'image', url: L.thumb, link: u, thumb: L.thumb, type: 'image/*' } : null;
    const kind = yt || /tiktok\.com|snapchat\.com|\/reel\//.test(embed) ? 'video' : 'file';
    return { id: u, name: 'المرجع', kind, url: u, link: u, thumb: yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : L.thumb || '', embed, type: 'embed/' + kind }; }).filter(Boolean);
}
// اللي يبان على القطعة بالترتيب: شغلها النهائي، وإلا التصوير الخام، وإلا المرجع. كله بيتفتح. null = مفيش (الكارت بيقول لسه مفيش شغل)
export function lookOf(p) {
  for (const [how, l] of [['work', workFiles(p)], ['raw', rawFiles(p)], ['ref', refFiles(p)]]) if (l.length) return { how, files: l };
  return null;
}
// المرحلة الجاية لو القطعة اتسلّمت (زي saveFields على السيرفر)، والناقص قبلها لو فيه
export const nextStage = p => ({ new: 'brief', brief: 'review', review: String(p.needs_shoot) === 'لا' ? 'edit' : 'shoot', script_ok: String(p.needs_shoot) === 'لا' ? 'edit' : 'shoot', shoot: 'raw_ok', raw_ok: 'edit', edit: p.campaign ? 'camp_ok' : 'final_ok', final_ok: 'ready', camp_ok: 'camp_ready', camp_ready: 'camp_done', ready: 'published' })[p.stage] || '';
export const missingFor = p => ({ brief: !(p.brief && p.script) && 'البريف والسيناريو', shoot: !(p.files_link || rawFiles(p).length) && 'ملفات التصوير', edit: !workFiles(p).length && 'الملف النهائي', ready: !p.post_link && 'لينك المنشور', new: !p.product && 'المنتج' })[p.stage] || '';
