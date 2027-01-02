// نسخة تلقائية من functions/src/piece-chat.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// شات كارت القطعة في استوديو المحتوى: محادثة عادية لكل قطعة (chats/g~p-<بصمة>) بين اللي بيعتمد واللي بينفّذ. من غير firebase: السيرفر والواجهة والوضع التجريبي نفس المنطق.
// مفتوح طول ما القطعة شغالة، وبيتقفل لوحده مع الاعتماد النهائي، وبيفتح تاني لو رجعت. كلام المعتمد فيه بينزل تعديل: القطعة بترجع للموظف ومعاها مهمة بالكلام.

// مرحلة الاعتماد ← بترجع لأنهي مرحلة (نفس BACK في studio/logic.cjs، للاعتمادات بس)
export const EDIT_BACK = { review: 'brief', script_ok: 'brief', raw_ok: 'shoot', final_ok: 'edit', camp_ok: 'edit' };
// قطعة لسه في الخطة: مرحلتها هي الشهر كله، فطلب التعديل مابيحركهاش. بيفضل مفتوح عليها (deadlines.back = المرحلة|مين|من إمتى) لحد ما الكاتب يسلّمه
export const PLAN_ASK = ['plan_review', 'plan_ok'];
export const isPlanStage = s => String(s || '').startsWith('plan_');
const json = v => { if (v && typeof v === 'object') return v; try { return JSON.parse(v || '') || {}; } catch { return {}; } };
export const planAsked = p => PLAN_ASK.includes(p?.stage) && String(json(p.deadlines).back || '').split('|')[0] === p.stage;
const LABEL = { plan_draft: 'كلام الخطة', brief: 'الكتابة', shoot: 'التصوير', edit: 'التصميم والمونتاج' };
export const EDIT_TASK = 'pieceEdit';

// التعديل اللي الشخص ده يقدر ينزّله دلوقتي: { from, to, add } أو null. add = القطعة عند الموظف خلاص، فالكلام بيتزاد على اللي مطلوب منه
// can = دالة (دور) ← يقدر؟ وroleOf = دور كل مرحلة
export function editTurn(stage, can, roleOf, asked = false) {
  if (PLAN_ASK.includes(stage)) return can(roleOf(stage)) ? { from: stage, to: 'plan_draft', add: asked } : null;
  if (EDIT_BACK[stage]) return can(roleOf(stage)) ? { from: stage, to: EDIT_BACK[stage], add: false } : null;
  const from = Object.keys(EDIT_BACK).filter(k => EDIT_BACK[k] === stage && can(roleOf(k)));
  return from.length ? { from: from[0], to: stage, add: true } : null;
}
// الشات مقفول ليه؟ '' = مفتوح
export function pieceClosed(stage) {
  if (['ready', 'published', 'camp_ready', 'camp_done'].includes(stage)) return 'القطعة اتعتمدت، والشات اتقفل. لو رجعت للتعديل بيفتح تاني.';
  return ['rejected', 'archived', 'merged'].includes(stage) ? 'القطعة دي اتقفلت، والشات معاها.' : '';
}
// فريق الاستوديو من صفوفه: [{ email, name, roles }]
export const studioTeam = rows => rows.filter(r => r.s === 'الفريق' && String(r.v?.[0] || '').includes('@') && String(r.v?.[3] || '').trim() !== 'لا')
  .map(r => ({ email: String(r.v[0]).toLowerCase().trim(), name: String(r.v[1] || r.v[0]), roles: String(r.v[2] || '').split(/[,،]/).map(x => x.trim()) }));
// اللي في الشات: في الخطة اللي كتبها واللي بيراجعها ويعتمدها، وبعدها اللي بيعتمد، واللي بيصمم، واللي بيصوّر لو محتاجة تصوير، واللي عليه الدور دلوقتي
export function piecePeople(team, p, roleOf) {
  const roles = isPlanStage(p.stage) ? new Set(['writer', 'reviewer', 'approver']) : new Set(['approver', ...(p.content_type === 'ستوري' && !p.campaign ? [] : ['designer']), roleOf(p.stage), roleOf(EDIT_BACK[p.stage]), ...(String(p.needs_shoot) === 'لا' ? [] : ['shooter']), ...(p.campaign ? ['ads'] : [])].filter(Boolean));
  return team.filter(t => t.roles.some(r => roles.has(r))).map(t => t.email);
}
export const withRole = (team, role) => team.filter(t => t.roles.includes(role));
// مستند الغرفة بعد ما حد يفتح الكارت. viewers = فتحها من بره فريق القطعة (بيكتب ومابيتنبّهش إلا لو اتكلم)
export function pieceRoom({ team, piece, brandId, me, old = null, roleOf }) {
  const base = piecePeople(team, piece, roleOf), viewers = [...new Set([...(old?.viewers || []), me])].filter(e => e && !base.includes(e));
  return { kind: 'group', piece: piece.id, brandId, name: `${piece.id}: ${String(piece.final_idea || piece.summary || '').split('\n')[0]}`.slice(0, 80), members: [...base, ...viewers], viewers, closed: pieceClosed(piece.stage) };
}
// اللي بيوصلهم إشعار رسالة عادية: فريق القطعة، واللي اتكلم قبل كده
export const piecePing = (doc, from) => (doc.members || []).filter(e => e !== from && (!(doc.viewers || []).includes(e) || (doc.talkers || []).includes(e)));

// مهمة التعديل عند الموظف. have = الموجودة قبل كده لو لسه مفتوحة: الكلام الجديد بيتزاد عليها
export const editTaskId = (brandId, piece, email) => `edit~${brandId}~${piece}~${email}`.replace(/\//g, '_');
export function editTask({ have, brandId, piece, title, to, note, person, byName, today, now }) {
  const open = have && !have.done && !have.cancelled, line = '• ' + String(note).trim();
  if (open) return { up: { details: `${have.details || ''}\n${line}`.slice(-1800), editAt: now } };
  const due = new Date(Date.parse(today + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
  return { set: { title: `✏️ تعديل على ${piece}: ${title}`.slice(0, 140), details: `المطلوب من ${byName}:\n${line}`, assignee: person.email, assigneeName: person.name, brandId, module: 'content', due, priority: 'high',
    ref: { kind: EDIT_TASK, piece, stage: to, label: `${LABEL[to] || ''} ${piece}`.trim() }, by: 'system', byName, done: false, at: now } };
}
export const editDone = (now, note = 'اتقفلت لوحدها: التعديل اتسلّم في الاستوديو') => ({ done: true, doneAt: now, approvedAt: now, note });
export const pieceHref = (brandId, piece) => `#/${brandId}/content/content:content-mine~${encodeURIComponent(piece)}`;
