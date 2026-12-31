// شغل القطعة اللي خلص (الصورة أو الفيديو النهائي) من ملفاتها: اللي ظاهر دلوقتي بس، واللي اتبدّل بيختفي. من غير واجهة عشان يتجرب.
import { embedUrl } from '../../shared/task-files.js';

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
  if (/^(www\.)?tiktok\.com$/.test(x.hostname)) { const m = x.pathname.match(/\/video\/(\d{8,25})/); return m ? `https://www.tiktok.com/embed/v2/${m[1]}` : ''; }
  return '';
}

// ملف (من القطعة أو المكتبة) بشكل المعاينة: الصورة الصغيرة، والعرض الكبير جوه المنصة
export function fileView(a) {
  const fid = id(a.file_id ?? a.id), name = String(a.name || 'ملف'), k = a.kind || kindOf(String(a.mime || ''), name), own = /^https:\/\//.test(String(a.url)) && !/^https:\/\/drive\.google\.com\//.test(a.url);
  const base = { id: fid || String(a.url || name), name, kind: k, link: String(a.url || (fid ? `${DRIVE}/file/d/${fid}/view` : '')), at: a.at || '', by: a.by || '' };
  const thumb = a.thumb || (own && k === 'image' ? a.url : fid ? `${DRIVE}/thumbnail?id=${fid}&sz=w400` : ''), big = own && k !== 'file' ? a.url : k === 'image' ? a.view : '';
  // مرفوع على المنصة أو ليه معاينة عندنا: بيتعرض على طول. غير كده بمشغّل الدرايف جوه المنصة
  return big ? { ...base, url: big, thumb, type: k + '/*' } : { ...base, url: base.link, thumb, embed: fid ? `${DRIVE}/file/d/${fid}/preview` : inApp(a.url), type: 'embed/' + k };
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
  if (!slides) { const by = k => l.filter(a => kindOf(String(a.mime || ''), a.name) === k); l = ['image', 'video', 'file'].flatMap(k => by(k).length ? newest(by(k)) : []); }
  const out = l.map(fileView);
  // مارفعش من المنصة، حط لينك ملف على الدرايف: يظهر هو
  if (!out.length && !RAW_STAGES.includes(p.stage) && !list(p.assets).some(a => a?.sub === 'raw' && a.url === String(p.files_link || '').trim())) { const u = String(p.files_link || '').match(/https:\/\/[^\s,]+/)?.[0] || '', e = u && !folderId(u) ? embedUrl(u) : ''; const fid = id(u.match(/\/file\/d\/([^/?]+)/)?.[1]);
    if (e) out.push(fid ? { ...fileView({ id: fid, url: u, name: 'الملف النهائي', kind: 'file' }) } : { id: u, name: 'الملف النهائي', kind: 'video', url: u, link: u, thumb: '', embed: e, type: 'embed/video' });
    // سلّم بلينك فولدر: الدرايف بيعرض صوره جوه المنصة. بعد التسليم بس، عشان فولدر التصوير مايبانش كأنه الشغل النهائي
    const dir = DONE.includes(p.stage) && u !== String(p.folder || '').trim() ? folderId(u) : '';
    if (dir) out.push({ id: dir, name: 'فولدر الشغل', kind: 'file', url: u, link: u, thumb: '', folder: true, embed: `${DRIVE}/embeddedfolderview?id=${dir}#grid`, type: 'embed/folder' }); }
  // الغلاف: أول شريحة في الكاروسيل، وفي غيره آخر حاجة اترفعت
  const cover = slides ? out[0] : out.slice().sort((a, b) => (a.kind === 'file') - (b.kind === 'file') || time(b) - time(a))[0];
  return cover ? [cover, ...out.filter(f => f !== cover)] : [];
}
// التصوير الخام الظاهر (اللي اتبدّل بيختفي)، الأحدث الأول. واللي حط لينك ملف بس بيبان هو، طول ما القطعة لسه ماوصلتش المونتاج
const RAW_STAGES = ['shoot', 'raw_ok'];
export const liveRaw = p => list(p.assets).filter(a => a?.sub === 'raw' && !a.old && (a.id || a.url));
export function rawFiles(p) {
  const l = liveRaw(p).sort((a, b) => time(b) - time(a)).map(fileView); if (l.length || !RAW_STAGES.includes(p.stage)) return l;
  const u = String(p.files_link || '').match(/https:\/\/[^\s,]+/)?.[0] || '', embed = u && !folderId(u) ? inApp(u) : '';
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
  const urls = [...(p.stage === 'published' ? [p.post_link] : []), ...String(p.link || '').split('\n')].map(x => String(x || '').trim().split(/\s/)[0]).filter(u => /^https:\/\//.test(u));
  return [...new Set(urls)].map(u => { const embed = inApp(u), yt = embed.match(/youtube-nocookie\.com\/embed\/([\w-]+)/)?.[1];
    if (!embed && /\.(jpe?g|png|webp|gif)(\?|$)/i.test(u)) return { id: u, name: 'المرجع', kind: 'image', url: u, link: u, thumb: u, type: 'image/*' };
    if (!embed) return null;
    const kind = yt || /tiktok\.com|\/reel\//.test(embed) ? 'video' : 'file';
    return { id: u, name: 'المرجع', kind, url: u, link: u, thumb: yt ? `https://i.ytimg.com/vi/${yt}/hqdefault.jpg` : '', embed, type: 'embed/' + kind }; }).filter(Boolean);
}
// اللي يبان على القطعة بالترتيب: شغلها النهائي، وإلا التصوير الخام، وإلا المرجع. كله بيتفتح. null = مفيش (بتبان صورة المنتج)
export function lookOf(p) {
  for (const [how, l] of [['work', workFiles(p)], ['raw', rawFiles(p)], ['ref', refFiles(p)]]) if (l.length) return { how, files: l };
  return null;
}
// المرحلة الجاية لو القطعة اتسلّمت (زي saveFields على السيرفر)، والناقص قبلها لو فيه
export const nextStage = p => ({ new: 'brief', brief: 'review', review: String(p.needs_shoot) === 'لا' ? 'edit' : 'shoot', script_ok: String(p.needs_shoot) === 'لا' ? 'edit' : 'shoot', shoot: 'raw_ok', raw_ok: 'edit', edit: p.campaign ? 'camp_ok' : 'final_ok', final_ok: 'ready', camp_ok: 'camp_ready', camp_ready: 'camp_done', ready: 'published' })[p.stage] || '';
export const missingFor = p => ({ brief: !(p.brief && p.script) && 'البريف والسيناريو', shoot: !(p.files_link || rawFiles(p).length) && 'ملفات التصوير', edit: !workFiles(p).length && 'الملف النهائي', ready: !p.post_link && 'لينك المنشور', new: !p.product && 'المنتج' })[p.stage] || '';
