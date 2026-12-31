// نسخة تلقائية من functions/src/task-files.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// شغل المهمة (صور، ملفات، لينكات) مرفوع على الكارت نفسه: صاحبها بيرفع ويبعت للاعتماد، والمعتمد يعتمد أو يعلّم اللي محتاج تعديل ويرجّعها.
// من غير firebase: السيرفر والواجهة والوضع التجريبي نفس المنطق.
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
export const waitsFor = (t, email) => t.follow ? waitsCrew(t, email) : !!t.done && !t.approvedAt && !t.cancelled && t.assignee !== email && (t.by === email || (t.reviewers || []).includes(email));
export const filesView = t => ({ ...crewView(t), ...(t.files?.length ? { files: t.files } : {}), ...(t.reviewers?.length ? { reviewers: t.reviewers } : {}), ...(t.reworkNote ? { reworkNote: t.reworkNote } : {}), ...(t.reworks ? { reworks: t.reworks } : {}) });

