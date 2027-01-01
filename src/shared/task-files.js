// نسخة تلقائية من functions/src/task-files.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// شغل المهمة (صور، ملفات، لينكات) مرفوع على الكارت نفسه: صاحبها بيرفع ويبعت للاعتماد، والمعتمد يعتمد أو يعلّم اللي محتاج تعديل ويرجّعها.
// من غير firebase: السيرفر والواجهة والوضع التجريبي نفس المنطق.
import { selfClosed } from './task-stage.js';
import { waitsCrew, crewView, doesTask } from './task-crew.js';
// t.files = [{ id, name, type, size, url, thumb?, w?, h?, at, fresh?, redo? }] واللينك type = 'link'.
// fresh = اتضاف من بعد آخر «محتاج تعديل»، redo = المعتمد طلب بداله، وبيتمسح لوحده لما الجديد يتبعت.

export const PART = 6 * 1024 * 1024;               // الملف بيترفع حتت (حد الطلب الواحد على السيرفر)
export const MAX_TASK_FILE = 150 * 1024 * 1024;    // 25 حتة، وStorage بيلزق لحد 32
export const MAX_TASK_FILES = 30;
export const MAX_THUMB = 200 * 1024;
export const partsOf = size => Math.max(1, Math.ceil(size / PART));

// مهام ليها طريقة قفل خاصة بيها (الطلب المحوّل، النشر اليدوي، التصعيد، خطة المحتوى والسكريبتات بتتسلّم من مكانها)
const OWN_WAY = ['handoff', 'socialHand', 'escalation', 'plan', 'pieceEdit', 'infScripts'];
export const takesFiles = t => !!t && !OWN_WAY.includes(t.ref?.kind);
export const canAttach = (t, email) => takesFiles(t) && doesTask(t, email) && !t.done && !t.cancelled;
export function attachBlock(t, email) {
  if (!doesTask(t, email) || t.cancelled) return 'المهمة مش موجودة.';
  if (!takesFiles(t)) return 'المهمة دي بتتسلّم من مكان الشغل نفسه.';
  if (t.done) return t.approvedAt ? 'الشغل ده اتعتمد خلاص.' : 'الشغل اتبعت للاعتماد. رجّعها مفتوحة الأول عشان تغيّر فيه.';
  return null;
}
const BLOCKED = /\.(exe|bat|cmd|msi|scr|js|vbs|ps1|sh|apk|jar|com|html?|svg)$/i;
export function fileBlock({ name, type, size }) {
  if (!(size > 0)) return 'الملف فاضي.';
  if (size > MAX_TASK_FILE) return `الملف أكبر من ${MAX_TASK_FILE / 1024 / 1024} ميجا. ارفعه على الدرايف وحط اللينك هنا.`;
  if (BLOCKED.test(String(name || '')) || /html|svg|javascript/i.test(String(type || ''))) return 'نوع الملف ده مش مسموح.';
  return null;
}
export function cleanUrl(v) {
  try { const u = new URL(String(v || '').trim()); return u.protocol === 'https:' && u.hostname.includes('.') && !u.username && u.href.length <= 1000 ? u.href : ''; } catch { return ''; }
}

// لينك ينفع يتعرض جوه الكارت: ملف درايف (لو متشارك مع اللي بيشوف) أو فيديو يوتيوب. غير كده '' وبيتفتح بره
export function embedUrl(v) {
  const u = cleanUrl(v); if (!u) return '';
  const { hostname: h, pathname: p, searchParams: q } = new URL(u), id = x => (/^[\w-]{6,80}$/.test(x || '') ? x : '');
  if (h === 'drive.google.com') { const d = id(p.match(/^\/file\/d\/([^/]+)/)?.[1] || (/^\/(open|uc)$/.test(p) ? q.get('id') : '')); return d && `https://drive.google.com/file/d/${d}/preview`; }
  const y = h === 'youtu.be' ? id(p.slice(1)) : /^(www\.|m\.)?youtube\.com$/.test(h) ? id(p === '/watch' ? q.get('v') : p.match(/^\/(?:shorts|embed)\/([^/]+)/)?.[1]) : '';
  return y && `https://www.youtube-nocookie.com/embed/${y}`;
}
// لينك درايف (ملف أو فولدر): رقمه. الشيت والدوك لينك عادي مش ملف
export function driveRef(v) {
  const u = cleanUrl(v); if (!u) return '';
  const { hostname: h, pathname: p, searchParams: q } = new URL(u);
  return h !== 'drive.google.com' ? '' : (x => (/^[\w-]{6,120}$/.test(x || '') ? x : ''))(p.match(/\/(?:folders|file\/d)\/([^/]+)/)?.[1] || (/^\/(open|uc)$/.test(p) ? q.get('id') : ''));
}
// مواقع نقل ملفات: اللينك بينتهي أو المنصة مابتوصلش للملف، فالمعتمد مش هيشوفه ومش هينزل في مكانه
const HOLDERS = /(^|\.)(wetransfer\.com|we\.tl|dropbox\.com|mega\.nz|mediafire\.com|1drv\.ms|onedrive\.live\.com|sharepoint\.com|icloud\.com|photos\.app\.goo\.gl|photos\.google\.com|box\.com|transfernow\.net|smash\.com)$/i;
export const urlBlock = v => (u => (!u ? 'اللينك لازم يبدأ بـ https://' : HOLDERS.test(new URL(u).hostname) ? 'المنصة بتسحب الملفات من لينك الدرايف بس. نزّل الملف وارفعه هنا من «📎 ارفع الشغل».' : null))(cleanUrl(v));
// لينك درايف اتسلّم من غير ما ملفاته تتسحب. src = رقم الملف على الدرايف (اتسحب، أو كبير وفضل هناك)
export const pullable = f => f?.type === 'link' && !f.src && !!driveRef(f.url);
// يسحب ملفات لينك موجود: صاحب الشغل، أو المعتمد (حتى والمهمة مستنية اعتماده)
export function pullBlock(t, email, boss = false) {
  if (!t || t.cancelled || !takesFiles(t)) return 'المهمة مش موجودة.';
  if (t.approvedAt) return 'الشغل ده اتعتمد خلاص.';
  return boss || doesTask(t, email) || t.by === email || waitsFor(t, email) ? null : 'المهمة مش موجودة.';
}
// صورة المتصفح مابيعرضهاش (فوتوشوب، هيك) بتتعامل كملف
const webType = f => (/^image\//.test(f.type) && !/^image\/(jpeg|png|webp|gif|avif)$/.test(f.type) ? 'application/octet-stream' : f.type || 'application/octet-stream');
// ملفات الدرايف اللي تتسحب: من غير الموجود على المهمة واللي نوعه مش مسموح. big = أكبر من حد المنصة، بيفضل على الدرايف وبيتعرض منه
export function pullRows(rows, files = [], more = false) {
  const have = new Set(files.map(f => f.src).filter(Boolean)), skip = [], out = [];
  for (const r of rows) {
    if (have.has(r.id)) continue;
    const big = r.size > MAX_TASK_FILE;
    if (!/^[\w-]{6,120}$/.test(r.id || '') || fileBlock({ ...r, size: big ? 1 : r.size })) { skip.push(String(r.name || '')); continue; }
    out.push({ id: r.id, name: String(r.name || 'ملف'), type: webType(r), size: r.size, ...(r.w > 0 && r.h > 0 ? { w: Math.round(r.w), h: Math.round(r.h) } : {}), path: String(r.path || ''), ...(big ? { big: true } : {}) });
  }
  if (!out.length) throw new Error(rows.some(r => have.has(r.id)) ? 'ملفات اللينك ده موجودة على المهمة بالفعل.' : 'اللينك ده مافيهوش صور أو فيديوهات أو ملفات تتسحب. حط الشغل فيه أو ارفعه هنا.');
  const room = MAX_TASK_FILES - files.filter(f => !pullable(f)).length;
  if (more || out.length > room) throw new Error(`الفولدر فيه ملفات كتير، وأقصى حاجة ${MAX_TASK_FILES} ملف على المهمة. حط الشغل النهائي بس في فولدر وابعت لينكه.`);
  return { rows: out, skip };
}
// الملف المسحوب بياخد حالة اللينك اللي جه منه (جديد أو محتاج تعديل)، ومع آخر ملف اللينك نفسه بيتشال
export function addPulled(files, f, from, last) {
  const l = files || [], link = from ? l.find(x => x.id === from) : null;
  if (l.some(x => x.src === f.src)) return last ? l.filter(x => x !== link) : l;
  const rest = l.filter(x => !(last && x === link)), { fresh, ...row } = addFile(link && !last ? rest.filter(x => x !== link) : rest, f).at(-1);
  return [...rest, { ...row, ...(!link || link.fresh ? { fresh: true } : {}), ...(link?.redo ? { redo: true } : {}) }];
}
export function addFile(files, f) {
  const l = files || [];
  if (l.length >= MAX_TASK_FILES) throw new Error(`أقصى حاجة ${MAX_TASK_FILES} ملف على المهمة.`);
  return [...l, { ...f, fresh: true }];
}
// بعت للاعتماد: القديم اللي اتطلب بداله بيتمسح لو فيه جديد. { files, gone }
export function submitFiles(files) {
  const l = files || [], gone = l.some(f => f.fresh) ? l.filter(f => f.redo && !f.fresh) : [];
  return { files: l.filter(f => !gone.includes(f)).map(({ redo, ...f }) => f), gone };
}
// محتاج تعديل: ids = اللي المعتمد علّم عليه، ومن غير تعليم يبقى الكل
export function reworkFiles(files, ids = []) {
  const l = files || [], on = new Set((Array.isArray(ids) ? ids : []).map(String)), some = l.some(f => on.has(f.id));
  return l.map(({ fresh, redo, ...f }) => (!some || on.has(f.id) ? { ...f, redo: true } : f));
}
export const swapPending = files => (files || []).some(f => f.redo) && !(files || []).some(f => f.fresh);

// المعتمد: اللي نزّلها، ومعاه مدير القسم. القسم مالوش مدير = مدير البراند، ومفيش = مدير النظام
export function reviewersOf(members, t) {
  const out = new Set(String(t.by || '').includes('@') ? [t.by] : []), pick = f => members.filter(m => !doesTask(t, m.email) && f(m)).map(m => m.email);
  const team = t.brandId ? (l => (l.length ? l : pick(m => m.brands?.[t.brandId]?.manager)))(t.module ? pick(m => m.brands?.[t.brandId]?.modules?.[t.module] === 'manager') : []) : [];
  team.forEach(e => out.add(e)); out.delete(t.assignee); // اللي نزّلها ومعاهم بيعتمد عادي
  if (!out.size) pick(m => m.isAdmin).forEach(e => out.add(e));
  return [...out];
}
// مستنية اعتماد مين: اللي نزّلها أو اللي اتبعتتله
export const waitsFor = (t, email) => t.follow ? waitsCrew(t, email) : !!t.done && !t.approvedAt && !t.cancelled && !selfClosed(t) && t.assignee !== email && (t.by === email || (t.reviewers || []).includes(email));
export const filesView = t => ({ ...crewView(t), ...(t.files?.length ? { files: t.files } : {}), ...(t.reviewers?.length ? { reviewers: t.reviewers } : {}), ...(t.reworkNote ? { reworkNote: t.reworkNote } : {}), ...(t.reworks ? { reworks: t.reworks } : {}) });

