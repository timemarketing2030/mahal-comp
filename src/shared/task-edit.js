// نسخة تلقائية من functions/src/task-edit.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// كارت المهمة الكامل: سجل اللي حصل، تعديل الخصائص، توجيهها لحد تاني، وإلغاؤها. من غير firebase: السيرفر والواجهة والوضع التجريبي نفس المنطق.
// t.log = [{ at, k, by?, name?, x?, a?, b? }]: k نوع الحركة، x كلام مكتوب، a/b من/إلى. أوقات المهمة نفسها بتكمّل اللي مااتسجلش (المهام القديمة).
import { msOf } from './task-stage.js';
import { isDay, moveDue } from './task-due.js';

export const LOG_MAX = 150;
const PRIO = ['high', 'normal', 'low'];
const iso = v => new Date(msOf(v)).toISOString();
const cut = (v, n = 300) => String(v ?? '').slice(0, n);

// الحركات من أوقات المهمة: آخر مرة بس من كل نوع
export function timesLog(t) {
  const out = [], own = { by: t.assignee, name: t.assigneeName || '' }, add = (v, k, more) => { if (msOf(v)) out.push({ at: iso(v), k, ...more }); };
  const near = (a, b) => msOf(a) && msOf(b) && Math.abs(msOf(a) - msOf(b)) < 2000;
  const steps = (t.steps || []).filter(s => typeof s.done === 'string'), worked = v => near(v, t.startedAt) || (t.done && near(v, t.doneAt)) || steps.some(s => near(v, s.done));
  add(t.at, 'new', { by: t.by, name: t.byName || '' });
  if (!near(t.viewedAt, t.seenAt) && !worked(t.viewedAt)) add(t.viewedAt, 'view', own);
  if (!worked(t.seenAt)) add(t.seenAt, 'got', own);
  add(t.startedAt, 'start', own);
  for (const s of steps) add(s.done, 'step', { ...own, x: cut(s.text, 140) });
  add(t.nudgedAt, 'nudge', { by: t.nudgedBy || '' });
  add(t.reworkAt, 'rework', { by: t.reworkBy || '', x: cut(t.reworkNote) });
  add(t.reopenedAt, 'reopen', own);
  if (t.done) add(t.doneAt, t.cancelled ? 'cancel' : 'done', t.cancelled ? {} : { ...own, ...(t.note ? { x: cut(t.note) } : {}) });
  add(t.followOkAt, 'okf', { by: t.followOkBy || '', name: t.followOkName || '' });
  add(t.approvedAt, 'ok', { by: t.approvedBy || '', name: t.approvedByName || '' });
  return out;
}
const same = (a, b) => a.k === b.k && Math.abs(msOf(a.at) - msOf(b.at)) < 5000 && (a.x || '') === (b.x || '');
const merge = (...ls) => { const out = []; for (const e of ls.flat()) if (!out.some(x => same(x, e))) out.push(e); return out.map((e, i) => [e, i]).sort((a, b) => msOf(a[0].at) - msOf(b[0].at) || a[1] - b[1]).map(x => x[0]); };
// كل اللي حصل بالترتيب
export const logView = t => merge(t.log || [], timesLog(t));

// رقم المهمة: العادي حروف وأرقام، والأوتوماتيك (خطة المحتوى والنشر اليدوي) فيه ~ و@ ونقطة
export const isTaskId = v => typeof v === 'string' && /^[\w.@~+:-]{1,200}$/.test(v) && !/^\.+$/.test(v);
// اللي اتغيّر بين شكلين للمهمة، بإيد مين
export function diffLog(a, b, me, now = new Date().toISOString()) {
  const who = { by: me.email, name: me.name || '' }, out = [], add = (k, more = {}) => out.push({ at: now, k, ...who, ...more }), old = timesLog(a);
  for (const e of timesLog(b)) if (!old.some(o => same(o, e))) out.push(!e.by || e.by === me.email ? { ...e, ...who } : e);
  const moved = (a.assignee || '') !== (b.assignee || '');
  if (a.title !== b.title) add('title', { a: cut(a.title, 140), b: cut(b.title, 140) });
  if ((a.details || '') !== (b.details || '')) add('details');
  if ((a.priority || 'normal') !== (b.priority || 'normal')) add('prio', { a: a.priority || 'normal', b: b.priority || 'normal' });
  if ((a.module || '') !== (b.module || '')) add('where', { a: a.module || '', b: b.module || '' });
  const crew = moved && (b.follow || '') !== (a.follow || '');
  if (crew && b.follow === a.assignee) add('exec', { b: b.assigneeName || b.assignee || '', ...(b.assignNote?.text ? { x: cut(b.assignNote.text) } : {}) });
  else if (crew && !b.follow && b.assignee === a.follow && b.assignee === me.email) add('unexec', { a: a.assigneeName || a.assignee || '' });
  else if (moved) add('assign', { a: a.assigneeName || a.assignee || '', b: b.assigneeName || b.assignee || '', ...(b.assignNote?.text ? { x: cut(b.assignNote.text) } : {}) });
  if ((a.due || '') !== (b.due || '')) add('due', { a: a.due || '', b: b.due || '' });
  else if (a.dueAsk && !b.dueAsk && !b.done && !moved) add('refuse', { b: a.dueAsk.due });
  if (b.dueAsk && b.dueAsk.at !== a.dueAsk?.at) add('ask', { b: b.dueAsk.due, x: cut(b.dueAsk.why) });
  if (!moved && (a.follow || '') !== (b.follow || '')) add(b.follow ? 'follow' : 'unfollow', b.follow ? { b: b.followName || b.follow } : { a: a.followName || a.follow });
  const ta = a.team || [], tb = b.team || [], names = l => l.map(p => p.name || p.email).join('، '), inn = tb.filter(p => !ta.some(x => x.email === p.email)), gone = ta.filter(p => !tb.some(x => x.email === p.email) && p.email !== b.assignee);
  if (inn.length) add('team', { b: names(inn), ...(b.teamNote && b.teamNote !== a.teamNote ? { x: cut(b.teamNote) } : {}) });
  if (gone.length) add('unteam', { a: names(gone) });
  for (const p of tb) { const o = ta.find(x => x.email === p.email); if (o && !o.done !== !p.done && p.email === me.email) add(p.done ? 'part' : 'unpart'); }
  if (a.approvedAt && !b.approvedAt && b.done) add('unok');
  const la = a.landed, lb = b.landed;
  if (lb?.state === 'done' && lb.at !== la?.at) add('land', { a: lb.kind, x: cut(lb.label, 120) });
  else if (la?.state === 'done' && lb?.state !== 'done') add('unland', { a: la.kind, x: cut(la.label, 120) });
  if (a.followOkAt && !b.followOkAt && b.done && !moved) add('unok');
  if (a.cancelled && !b.cancelled) add('restore');
  if (a.startedAt && !b.startedAt && !moved && !b.cancelled && msOf(a.reworkAt) === msOf(b.reworkAt)) add('stop');
  const S = l => new Map((l || []).map(s => [s.id, s])), sa = S(a.steps), sb = S(b.steps);
  for (const [id, s] of sb) { if (!sa.has(id)) add('addstep', { x: cut(s.text, 140) }); else if (sa.get(id).done && !s.done) add('unstep', { x: cut(s.text, 140) }); }
  for (const [id, s] of sa) if (!sb.has(id)) add('dropstep', { x: cut(s.text, 140) });
  const fa = S(a.files), fb = S(b.files);
  for (const [id, f] of fb) if (!fa.has(id)) add('file', { x: cut(f.name, 120) });
  if (a.done === b.done) for (const [id, f] of fa) if (!fb.has(id)) add('unfile', { x: cut(f.name, 120) }); // القديم اللي اتبدّل بيتمسح مع «بعت للاعتماد»
  return out;
}
// السجل بعد الحركة. before = المهمة قبلها (أوقاتها ممكن تتصفّر)
export const nextLog = (saved, before, fresh) => { const l = merge(saved || [], timesLog(before), fresh); return l.length > LOG_MAX ? [l[0], ...l.slice(1 - LOG_MAX)] : l; };

// ───────── التعديل والتوجيه ─────────
// مهام بتتعمل وبتتحدّث لوحدها من مكان تاني، فتعديلها من هنا بيرجع زي ما كان أو بيلخبط مكانها
const AUTO = ['plan', 'pieceEdit', 'socialHand', 'handoff', 'escalation', 'infScripts'];
export const autoTask = t => AUTO.includes(t?.ref?.kind);
// اللي نزّلها، أو مدير النظام، أو قائد فريقها. صاحب المهمة لأ حتى لو قائد (زي الميعاد)
export function editBlock(t, email, { boss = false, leads = false } = {}) {
  if (!t) return 'المهمة مش موجودة.';
  if (!(t.by === email || boss || (leads && t.assignee !== email))) return 'المهمة بيعدّلها اللي نزّلها أو مدير فريقها.';
  if (autoTask(t)) return 'المهمة دي بتتعمل لوحدها من مكان الشغل، وتعديلها من هناك.';
  if (t.cancelled) return 'المهمة دي اتلغت. رجّعها الأول.';
  if (t.done) return t.approvedAt ? 'المهمة دي اتعتمدت خلاص.' : 'المهمة خلصت. رجّعها للتعديل الأول.';
  return null;
}
// تعديل الخصائص: اللي اتغيّر بس. mods = الأقسام اللي ينفع تتنقل لها ('' = عام)
export function editPatch(t, d, { mods = [], today }) {
  const up = {};
  if (d.title != null) { const v = String(d.title).trim().slice(0, 140); if (!v) throw new Error('اكتب عنوان المهمة.'); if (v !== t.title) up.title = v; }
  if (d.details != null) { const v = String(d.details).trim().slice(0, 1500); if (v !== String(t.details || '').trim()) up.details = v; }
  if (d.priority != null) { if (!PRIO.includes(d.priority)) throw new Error('الأهمية مش معروفة.'); if (d.priority !== (t.priority || 'normal')) up.priority = d.priority; }
  if (d.module != null && String(d.module) !== (t.module || '')) {
    if (t.ref) throw new Error('المهمة دي مربوطة بشغل في القسم ده، فقسمها مابيتغيّرش.');
    if (!mods.includes(String(d.module))) throw new Error('القسم ده مش من صلاحية صاحب المهمة أو صلاحيتك.');
    up.module = String(d.module) || null;
  }
  if (d.due && d.due !== t.due && !t.dueFixed) Object.assign(up, moveDue(t, d.due, today));
  if (!Object.keys(up).length) throw new Error('مفيش حاجة اتغيّرت.');
  return up;
}
// توجيهها لحد تاني: بتبدأ عنده من الأول، والملفات والمهام الفرعية زي ما هي
export function assignPatch(t, who, { note = '', due = '', today, by }) {
  if (!who?.email) throw new Error('اختار هتوجّهها لمين.');
  if (who.email === t.assignee) throw new Error('المهمة عليه أصلًا.');
  const text = String(note || '').trim().slice(0, 500), now = new Date();
  return { assignee: who.email, assigneeName: who.name || who.email, assignedAt: now, assignNote: { text, by: by.email, byName: by.name || '', from: t.assigneeName || t.assignee || '' },
    viewedAt: null, seenAt: null, startedAt: null, nudgedAt: null, nudgedBy: null, dueAsk: null, overdueNotified: false, escalatedAt: null, reviewers: [], talk: null,
    ...(isDay(due) && due !== t.due && !t.dueFixed ? moveDue(t, due, today) : {}) };
}
export const cancelPatch = (now = new Date()) => ({ done: true, cancelled: true, doneAt: now, dueAsk: null });
export const restorePatch = () => ({ followOkAt: null, done: false, cancelled: false, doneAt: null });
export function restoreBlock(t, email, can) {
  if (!t?.cancelled) return 'المهمة مش ملغية.';
  return editBlock({ ...t, cancelled: false, done: false, approvedAt: null }, email, can);
}
