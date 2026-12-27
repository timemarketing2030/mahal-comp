// مواعيد خطة المحتوى: منطق صافي للواجهة والسيرفر. النسخة التانية functions/src/studio/times.js مطابقة بالحرف (فيه اختبار).
// القاعدة لكل البراندات: خطة الشهر تخلص (كتابة + مراجعة + اعتماد) يوم 15 من الشهر اللي قبله، والتنفيذ على 3 دفعات (22، 29، وآخرها يوم 5)،
// وتصوير كل دفعة قبل تصميمها بـ3 أيام. البراند يقدر يغيّرها من إعدادات القسم (planDay / planBatches / planShootLead).
export const addD = (s, n) => new Date(Date.parse(s + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const diff = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const max = (a, b) => a > b ? a : b, min = (a, b) => a < b ? a : b;
const D = s => String(s || '').slice(0, 10);
const shiftM = (mk, n) => { const d = new Date(Date.UTC(+mk.slice(0, 4), +mk.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const at = (mk, d) => { const last = new Date(Date.UTC(+mk.slice(0, 4), +mk.slice(5, 7), 0)).getUTCDate(); return mk + '-' + String(Math.min(d, last)).padStart(2, '0'); };
export const PLAN_STAGES = ['plan_draft', 'plan_review', 'plan_ok'];
export const WORK_STAGES = ['shoot', 'edit', 'final_ok'];

// c = brand.modules.content (اللي مش مكتوب أو مش مظبوط بياخد الافتراضي)
export function planTimes(c = {}) {
  const int = (v, lo, hi, def) => { const n = Math.round(Number(v)); return v !== '' && v != null && n >= lo && n <= hi ? n : def; };
  const day = int(c?.planDay, 6, 28, 15), b = String(c?.planBatches || '').split(/[^0-9]+/).filter(Boolean).map(Number);
  // أول دفعتين في الشهر اللي قبل النشر بعد يوم الخطة، والأخيرة في شهر النشر نفسه
  const ok = b.length === 3 && b[0] > day && b[1] > b[0] && b[1] <= 31 && b[2] >= 1 && b[2] <= 20;
  const batches = ok ? b : day < 22 ? [22, 29, 5] : [29, 30, 5];
  return { off: !!c?.planOff, write: day - 5, review: day - 2, day, batches, lead: int(c?.planShootLead, 1, 7, 3) };
}
// ميعاد كل خطوة في الخطة نفسها (في الشهر اللي قبل شهر النشر)
export const planDates = (month, T) => { const p = shiftM(month, -1); return { plan_draft: at(p, T.write), plan_review: at(p, T.review), plan_ok: at(p, T.day) }; };
// ميعاد الخطوة لحظة ما توصل لصاحبها: القاعدة، ولو الميعاد عدّى بياخد يوم من النهارده (الاعتماد مايبقاش متأخر من أول ثانية)
export const planStageDue = (month, stage, today, T) => max(planDates(month, T)[stage], addD(today, 1));
export const batchNo = pub => { const n = +D(pub).slice(8, 10); return n > 20 ? 3 : n > 10 ? 2 : 1; };

// ميعاد تصوير وتصميم كل دفعة من التلاتة. لو أول ميعاد عدّى (خطة اتأخرت): الأيام الباقية لحد آخر ميعاد بتتقسم على 3،
// ولو الباقي أقل من 6 أيام بياخدوا 6 من النهارده.
export function batchDates(month, today, T) {
  const p = shiftM(month, -1), std = [at(p, T.batches[0]), at(p, T.batches[1]), at(month, T.batches[2])];
  if (today < std[0]) return { late: false, list: std.map(d => ({ shoot: max(addD(d, -T.lead), today), edit: d })) };
  const n = diff(today, max(std[2], addD(today, 6))), lead = Math.max(1, Math.min(T.lead, Math.floor(n / 3) - 1));
  return { late: true, list: [1, 2, 3].map(k => { const d = addD(today, Math.round(n * k / 3)); return { shoot: addD(d, -lead), edit: d }; }) };
}
// مواعيد قطعة واحدة: ميعاد دفعتها، ومايعدّيش اليوم اللي قبل نشرها
export function pieceTimes(pub0, month, today, T) {
  const pub = D(pub0), batch = pub ? batchNo(pub) : 1, b = batchDates(month, today, T).list[batch - 1];
  const edit = pub ? max(min(b.edit, addD(pub, -1)), today) : b.edit;
  const shoot = max(min(b.shoot, addD(edit, -1)), today), ok = addD(edit, 1);
  return { shoot, edit, final_ok: pub ? max(min(ok, pub), edit) : ok, ready: pub, batch };
}
// إعادة التوزيع: المراحل اللي خلصت ميعادها القديم بيفضل (عشان التقييم)، واللي لسه بس هو اللي بيتغيّر
export function retime(old, stage, fresh) {
  const o = { ...(old || {}), ready: fresh.ready, batch: fresh.batch }, from = WORK_STAGES.indexOf(stage);
  WORK_STAGES.forEach((k, i) => { if (i >= from || !o[k]) o[k] = fresh[k]; });
  return o;
}
// تقدّم الدفعات من القطع: لكل دفعة ميعاد التصوير والتصميم وكام خلص من كام
export function batchProgress(items, today) {
  const dead = ['rejected', 'archived', 'merged'], past = { shoot: ['edit', 'final_ok', 'ready', 'published', 'camp_ok', 'camp_ready', 'camp_done'], edit: ['final_ok', 'ready', 'published', 'camp_ok', 'camp_ready', 'camp_done'] };
  return [1, 2, 3].map(n => {
    const l = items.filter(i => !dead.includes(i.stage) && (Number(i.deadlines?.batch) || (D(i.publish_date) ? batchNo(i.publish_date) : 1)) === n);
    const part = (k, set) => { const due = set.map(i => D(i.deadlines?.[k])).filter(Boolean).sort().pop() || '', done = set.filter(i => past[k].includes(i.stage)).length;
      return { due, n: set.length, done, late: set.filter(i => !past[k].includes(i.stage) && D(i.deadlines?.[k]) && D(i.deadlines[k]) < today).length }; };
    return { n, shoot: part('shoot', l.filter(i => String(i.needs_shoot) !== 'لا')), edit: part('edit', l) };
  });
}
