// نسخة تلقائية من functions/src/task-due.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// مواعيد المهام: مفيش مهمة مفتوحة من غير ميعاد. من غير firebase: السيرفر والواجهة والوضع التجريبي نفس المنطق.
// القاعدة العامة workspace.taskRules، واللي البراند مخالف فيه في brand.taskRules بنفس المفاتيح (src/modules/task-rules.js).
// high/normal/low = المهمة تخلص بعد كام يوم شغل من نزولها (0 = نفس اليوم)، off = يوم الأجازة (0 الأحد … 6 السبت، -1 = مفيش)، remind = تذكير قبل الميعاد بكام يوم
export const DUE_DEFAULTS = { high: 1, normal: 3, low: 7, off: 5, remind: 1 };
export const DUE_KEYS = Object.keys(DUE_DEFAULTS);
const LIMITS = { high: [0, 30], normal: [0, 60], low: [0, 90], off: [-1, 6], remind: [0, 7] };
const ok = (k, v) => Number.isInteger(v) && v >= LIMITS[k][0] && v <= LIMITS[k][1];
export const dueRules = (general, brand) => Object.fromEntries(DUE_KEYS.map(k => [k, [brand?.[k], general?.[k], DUE_DEFAULTS[k]].find(v => ok(k, v))]));
// أول غلط في القواعد، أو null
export function dueRulesError(r) {
  if (DUE_KEYS.some(k => !ok(k, r?.[k]))) return 'اكتب عدد أيام صحيح: المستعجلة لحد 30، والعادية لحد 60، واللي على مهلها لحد 90.';
  return r.high > r.normal || r.normal > r.low ? 'المستعجلة لازم تخلص قبل العادية أو معاها، والعادية قبل اللي على مهلها.' : null;
}

export const isDay = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;
export const dayAdd = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const isOff = (d, off) => new Date(d + 'T12:00:00Z').getUTCDay() === off;
// بعد n يوم شغل (يوم الأجازة مابيتحسبش). 0 في يوم أجازة = أول يوم شغل بعده
export function workDay(from, n, off = -1) {
  let d = from;
  while (isOff(d, off)) d = dayAdd(d, 1);
  for (let i = 0; i < n; i++) do d = dayAdd(d, 1); while (isOff(d, off));
  return d;
}
export const defaultDue = (rules, priority, today) => workDay(today, rules[priority === 'high' || priority === 'low' ? priority : 'normal'], rules.off);

// مواعيد بتتحدد من مكان تاني: خطة المحتوى من قواعدها، والنشر بميعاد المنشور، والطلب المحوّل مستعجل في يومه، والتصعيد من المساعد
const FIXED = ['plan', 'pieceEdit', 'socialHand', 'handoff', 'escalation'];
export const fixedDue = t => !!t?.dueFixed || FIXED.includes(t?.ref?.kind);
// صاحب المهمة يطلب وقت زيادة (اللي نزّلها لنفسه بيغيّر الميعاد على طول)
export const canAskDue = (t, email) => !!t && !t.done && !t.cancelled && t.assignee === email && t.by !== email && !fixedDue(t);
// مين يغيّر الميعاد: اللي نزّلها أو قائد فريقها (leads). صاحب المهمة لأ، حتى لو قائد: بيطلب وقت من اللي نزّلها. مدير النظام دايمًا
export const canSetDue = (t, email, { leads = false, boss = false } = {}) => !!t && !t.done && !t.cancelled && !fixedDue(t) && (t.by === email || boss || (leads && t.assignee !== email));

// طلب وقت: { dueAsk } أو سبب الرفض كـ Error
export function askDue(t, email, { due, why }, today, now = new Date().toISOString()) {
  if (!canAskDue(t, email)) throw new Error('المهمة دي مش محتاجة طلب وقت، أو ميعادها ثابت.');
  const w = String(why || '').trim().slice(0, 300);
  if (!w) throw new Error('اكتب محتاج وقت زيادة ليه.');
  if (!isDay(due) || due <= today) throw new Error('الميعاد الجديد لازم يبقى بعد النهارده.');
  if (t.due && due <= t.due) throw new Error('الميعاد الجديد لازم يبقى بعد الميعاد الحالي.');
  return { dueAsk: { due, why: w, at: now } };
}
// ميعاد جديد: الأصلي بيتحفظ في firstDue، وdueMoves = اتأجلت كام مرة. التأخير والتصعيد بيبدأوا من جديد
export function moveDue(t, due, today) {
  if (!isDay(due) || due < today) throw new Error('الميعاد الجديد مايبقاش في يوم فات.');
  return { due, dueAuto: false, dueAsk: null, overdueNotified: false, escalatedAt: null,
    ...(t.due && due > t.due ? { dueMoves: (t.dueMoves || 0) + 1, firstDue: t.firstDue || t.due } : {}) };
}
// «محتاج تعديل» بعد ما الميعاد فات: يوم شغل مستعجل جديد، عشان ماترجعش متأخرة من أول لحظة
export const reworkDue = (t, rules, today) => !fixedDue(t) && isDay(t.due) && t.due <= today ? { due: defaultDue(rules, 'high', today), firstDue: t.firstDue || t.due, overdueNotified: false, escalatedAt: null } : {};

// المفتوحة اللي مالهاش ميعاد: كل واحدة بتاخد ميعادها من النهارده (مش من يوم ما نزلت، عشان محدش يصحى متأخر)
export const undated = tasks => tasks.filter(t => !t.done && !t.cancelled && t.assignee && !isDay(t.due));
export const fillDue = (tasks, rulesOf, today) => undated(tasks).map(t => ({ id: t.id, assignee: t.assignee, title: t.title, due: defaultDue(rulesOf(t), t.priority, today) }));
// اللي الشاشات محتاجاه عن الميعاد
export const dueView = t => ({ ...(t.priority ? { priority: t.priority } : {}), ...(t.dueAuto ? { dueAuto: true } : {}), ...(t.dueAsk ? { dueAsk: t.dueAsk } : {}), ...(t.dueMoves ? { dueMoves: t.dueMoves, firstDue: t.firstDue || null } : {}), ...(fixedDue(t) ? { dueFixed: true } : {}) });
