// نسخة تلقائية من functions/src/task-crew.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// أدوار المهمة الواحدة: اللي نزّلها (by) ← المتابع (follow) ← المنفّذ (assignee). من غير firebase: السيرفر والواجهة والوضع التجريبي نفس المنطق.
// المتابع بييجي من مكانين: صاحب المهمة ضاف منفّذ فبقى هو المتابع، أو اللي نزّلها علّم «يتابعها مدير القسم».
// الاعتماد: المنفّذ يبعت ← المتابع يعتمد (followOkAt) ← اللي نزّلها يعتمد (approvedAt). أي «محتاج تعديل» بيرجع للمنفّذ من أول الدورة.
import { msOf, selfClosed } from './task-stage.js';
import { autoTask } from './task-edit.js';

const real = e => String(e || '').includes('@');
// ───────── أكتر من شخص على نفس المهمة ─────────
// t.team = [{ email, name, at, done }]: ناس بتنفّذ مع صاحبها، كل واحد يرفع ويعلّم «خلصت الجزء بتاعي»، وصاحبها هو اللي بيبعت للاعتماد. t.teamIds = إيميلاتهم للبحث
export const MAX_TEAM = 10;
export const teamOf = t => (Array.isArray(t?.team) ? t.team : []);
export const onTeam = (t, email) => teamOf(t).some(p => p.email === email);
// بينفّذها: صاحبها أو حد معاه
export const doesTask = (t, email) => !!t && (t.assignee === email || onTeam(t, email));
export const teamLeft = t => teamOf(t).filter(p => !p.done);
export const teamView = t => (teamOf(t).length ? { team: teamOf(t) } : {});
export const teamDone = t => (teamOf(t).length ? { team: teamOf(t).map(p => ({ ...p, done: null })) } : {}); // رجعت للتعديل: كل واحد من الأول
// اللي يضيف ويشيل: اللي نزّلها، المتابع، مدير النظام، وصاحبها أو مدير القسم لو بيقود شغل في البراند
export function teamBlock(t, me, { boss = false, leads = false } = {}) {
  if (!t || t.cancelled || !(t.by === me?.email || t.follow === me?.email || boss || leads || (t.assignee === me?.email && heads(me, t.brandId)))) return 'المهمة مش موجودة.';
  if (autoTask(t) || t.ref?.kind === 'handoff') return 'المهمة دي بتتسلّم من مكان الشغل نفسه.';
  return t.done ? 'المهمة اتبعتت للاعتماد. رجّعها مفتوحة الأول.' : null;
}
// اللي ينفع ينضمّوا: أي حد له دور في البراند (من أي قسم) مش أعلى من اللي بيضيف. مدير النظام يضيف أي حد. اللي معاها أصلًا بيفضلوا في القايمة عشان يتشالوا
export function teamPeople(me, members, t) {
  const boss = !!(me?.isAdmin || me?.isOwner), out = [t.assignee, t.by, t.follow];
  return members.filter(m => { const r = m.brands?.[t.brandId]; return !out.includes(m.email) && (onTeam(t, m.email) || (!m.isOwner && (t.brandId ? !!r : boss) && (boss || (!m.isAdmin && !r?.manager && !r?.secretary && Object.keys(r?.modules || {}).length > 0)))); })
    .map(m => ({ email: m.email, name: m.name || m.email, near: !!(t.module && m.brands?.[t.brandId]?.modules?.[t.module]) }));
}
// to = القايمة كلها بعد التعديل. اللي كان موجود بيفضل بحالته. { up, added, gone }
export function teamPatch(t, to, people, now = new Date().toISOString()) {
  const want = [...new Set((Array.isArray(to) ? to : []).map(e => String(e).toLowerCase()))], was = teamOf(t);
  if (want.length > MAX_TEAM) throw new Error(`أقصى حاجة ${MAX_TEAM} أشخاص مع صاحب المهمة.`);
  const team = want.map(e => { const old = was.find(p => p.email === e), who = people.find(p => p.email === e); if (!old && !who) throw new Error('مش هينفع تضيف الشخص ده: لازم يكون له دور في البراند.'); return old || { email: e, name: who.name, at: now, done: null }; });
  return { up: { team, teamIds: want }, added: team.filter(p => !was.includes(p)), gone: was.filter(p => !team.includes(p)) };
}
// «خلصت الجزء بتاعي»
export function partPatch(t, email, on = true, now = new Date().toISOString()) {
  if (!onTeam(t, email) || t.cancelled) throw new Error('المهمة مش موجودة.');
  if (t.done) throw new Error('المهمة اتبعتت للاعتماد خلاص.');
  return { team: teamOf(t).map(p => (p.email === email ? { ...p, done: on ? p.done || now : null } : p)) };
}
// المهمة اتوجّهت لحد كان معاها: بقى صاحبها، فمايتكررش
const teamWithout = (t, e) => (onTeam(t, e) ? { team: teamOf(t).filter(p => p.email !== e), teamIds: teamOf(t).filter(p => p.email !== e).map(p => p.email) } : {});

// فيه مرحلة تانية بعد المتابع؟ (المهمة اللي نزّلها النظام أو المتابع نفسه بتخلص باعتماده)
export const twoSteps = t => !!t?.follow && real(t.by) && t.by !== t.follow && t.by !== t.assignee;
// اعتماده دلوقتي معناه إيه: 'follow' (مرحلة المتابع) | 'final' (نهائي) | null (مش دوره).
// judge = ليه يعتمد شغل القسم (مدير القسم/البراند/الأمين العام)، boss = المالك أو مدير النظام
export function judgeStep(t, email, { judge = false, boss = false } = {}) {
  if (!t?.done || t.approvedAt || t.cancelled) return null;
  if (t.by === email) return 'final';
  if (onTeam(t, email)) return null; // اللي نفّذ مع صاحبها مابيعتمدش شغله
  if (t.assignee === email && (t.follow || real(t.by))) return null; // المنفّذ مابيعتمدش شغله حتى لو قائد، طول ما فيه شخص تاني نزّلها أو بيتابعها
  if (!t.follow) return judge || boss ? 'final' : null;
  if (t.followOkAt) return boss ? 'final' : null;
  return t.follow === email || judge || boss ? (twoSteps(t) ? 'follow' : 'final') : null;
}
// الشغل مستني اعتماد مين بالاسم
export const waitsCrew = (t, email) => !!t?.done && !t.approvedAt && !t.cancelled && t.assignee !== email && (t.followOkAt ? t.by === email : t.follow === email);
// «الدور على مين»: { email, name, since, what: 'do' | 'check' | 'final' } أو null لو خلصت
export function turnOf(t) {
  if (!t || t.cancelled || t.approvedAt) return null;
  if (!t.done) return { email: t.assignee, name: t.assigneeName || t.assignee || '', since: Math.max(msOf(t.at), msOf(t.assignedAt), msOf(t.reworkAt), msOf(t.reopenedAt)), what: 'do' };
  if (t.follow && !t.followOkAt) return { email: t.follow, name: t.followName || t.follow, since: msOf(t.doneAt), what: 'check' };
  return real(t.by) && !selfClosed(t) ? { email: t.by, name: t.byName || t.by, since: msOf(t.followOkAt) || msOf(t.doneAt), what: 'final' } : null;
}

// ───────── المتابع ─────────
// مدير القسم، ومفيش = مدير البراند (ومدير النظام لو هو اللي ماسك القسم، آخر حاجة). مش اللي نزّلها ولا المنفّذ ولا المالك
export function followFor(members, t) {
  if (!t?.brandId) return null;
  const pick = (f, admin = false) => members.find(m => m.email !== t.by && !doesTask(t, m.email) && !m.isOwner && !!m.isAdmin === admin && f(m.brands?.[t.brandId])), sec = b => !!t.module && b?.modules?.[t.module] === 'manager', head = b => !!b?.manager;
  const who = pick(sec) || pick(head) || pick(sec, true) || pick(head, true);
  return who ? { email: who.email, name: who.name || who.email } : null;
}
// متابعة من بعد ما نزلت أو شيلها: اللي نزّلها أو مدير النظام
export function followBlock(t, email, boss = false) {
  if (!t || t.cancelled) return 'المهمة مش موجودة.';
  if (t.by !== email && !boss) return 'المتابعة بيحددها اللي نزّل المهمة.';
  if (autoTask(t) || t.ref?.kind === 'handoff') return 'المهمة دي بتمشي لوحدها من مكان الشغل.';
  return t.done ? 'المهمة خلصت خلاص.' : null;
}

// ───────── المنفّذ ─────────
// صاحب المهمة (لسه مالهاش متابع) أو المتابع نفسه، وهي مفتوحة
export function execBlock(t, email) {
  if (!t || (t.assignee !== email && t.follow !== email) || t.cancelled) return 'المهمة مش موجودة.';
  if (autoTask(t) || t.ref?.kind === 'handoff') return 'المهمة دي بتتسلّم من مكان الشغل نفسه.';
  if (t.assignee === email && t.follow && t.follow !== email) return `إنت المنفّذ في المهمة دي، و${t.followName || 'المتابع'} هو اللي يغيّر المنفّذ.`;
  return t.done ? 'المهمة اتبعتت للاعتماد. رجّعها مفتوحة الأول.' : null;
}
// بيقود حاجة في البراند: مديره، أمينه العام، متابع الفريق، أو مدير أي قسم فيه
const heads = (me, b) => { const r = me?.brands?.[b]; return !!(me?.isAdmin || me?.isOwner || r?.manager || r?.secretary || r?.follower || Object.values(r?.modules || {}).includes('manager')); };
// اللي ينفع ينفّذوها: ليهم دور في نفس القسم (أو البراند لو المهمة عامة)، ومش أعلى منه (المالك ومدير النظام ومدير البراند والأمين العام)
export function crewPeople(me, members, t) {
  if (!t?.brandId || !heads(me, t.brandId)) return [];
  return members.filter(m => { const r = m.brands?.[t.brandId]; return r && !m.isOwner && !m.isAdmin && !r.manager && !r.secretary && ![me.email, t.assignee, t.by].includes(m.email) && (t.module ? r.modules?.[t.module] : Object.keys(r.modules || {}).length); });
}
// بعد توجيه المهمة (assignPatch) بتبدأ دورة الاعتماد من الأول. اللي بقى منفّذ مابيفضلش متابع
export const crewReset = (t, to) => ({ followOkAt: null, followOkBy: null, followOkName: null, ...(t.follow && t.follow === to ? { follow: null, followName: null } : {}), ...teamWithout(t, to) });
// المتابع بعد «ضيف منفّذ»: هو، إلا لو هو اللي منزّلها لنفسه (بيعتمد كصاحبها)
export const execFollow = (t, me) => (t.follow || t.by === me.email ? {} : { follow: me.email, followName: me.name || me.email });

// ───────── شات المهمة ─────────
export const TALK_MAX = 1000;
export const talkBlock = t => (!t ? 'المهمة مش موجودة.' : t.cancelled ? 'المهمة اتلغت، فالكلام اتقفل.' : t.approvedAt ? 'المهمة اتعتمدت، والكلام اتقفل ومحفوظ هنا.' : null);
// الرسالة بتنبّه مين: المنفّذ واللي معاه والمتابع (ومن غير متابع: اللي نزّلها). اللي نزّلها ومعاه متابع بيتنبّه لو اتكلم فيها أو الدور عليه بس
export function talkTo(t, from) {
  const l = [t.assignee, ...teamOf(t).map(p => p.email), t.follow || t.by]; if (t.follow && ((t.talkers || []).includes(t.by) || turnOf(t)?.email === t.by)) l.push(t.by);
  return [...new Set([...l, ...(t.talkers || []).filter(e => ![t.assignee, t.follow, t.by].includes(e))])].filter(e => real(e) && e !== from);
}
// غرفة الشات بتاعة المهمة: اللي شغالين عليها واللي بيعتمد، ومعاهم أي مدير فتحها (viewers)
export const roomPeople = (t, viewers = []) => [...new Set([t.assignee, ...teamOf(t).map(p => p.email), t.follow, t.by, ...viewers])].filter(real);
export const crewView = t => ({ ...teamView(t), ...(t.follow ? { follow: t.follow, followName: t.followName || '' } : {}), ...(t.followOkAt ? { followOkBy: t.followOkBy || '', followOkName: t.followOkName || '' } : {}), ...(t.talkN ? { talkN: t.talkN } : {}) });
