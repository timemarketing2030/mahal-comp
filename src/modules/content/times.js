// مواعيد خطة المحتوى: منطق صافي للواجهة والسيرفر. النسخة التانية functions/src/studio/times.js مطابقة بالحرف (فيه اختبار).
// القاعدة لكل البراندات: خطة الشهر تخلص (كتابة + مراجعة + اعتماد) يوم 15 من الشهر اللي قبله، والتنفيذ على 3 دفعات (22، 29، وآخرها يوم 5)،
// وتصوير كل دفعة قبل تصميمها بـ3 أيام. دي الأرقام الافتراضية بس: القاعدة العامة workspace.planRules، والبراند يقدر يخالفها في modules.content
// بنفس المفاتيح (RULE_KEYS)، والاتنين بيتعدّلوا من الإدارة ← قواعد خطة المحتوى.
export const addD = (s, n) => new Date(Date.parse(s + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const diff = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const max = (a, b) => a > b ? a : b, min = (a, b) => a < b ? a : b;
const D = s => String(s || '').slice(0, 10);
const shiftM = (mk, n) => { const d = new Date(Date.UTC(+mk.slice(0, 4), +mk.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const at = (mk, d) => { const last = new Date(Date.UTC(+mk.slice(0, 4), +mk.slice(5, 7), 0)).getUTCDate(); return mk + '-' + String(Math.min(d, last)).padStart(2, '0'); };
export const PLAN_STAGES = ['plan_draft', 'plan_review', 'plan_ok'];
export const WORK_STAGES = ['shoot', 'raw_ok', 'edit', 'final_ok'];

export const RULE_KEYS = ['planWrite', 'planReview', 'planDay', 'planBatches', 'planShootLead', 'planOkAfter', 'planRemind'];
export const MAX_BATCHES = 5;
const has = v => v !== '' && v != null;
// القاعدة الشغالة لبراند: العامة، وفوقها اللي البراند مخالف فيه
export const rulesFor = (general, c) => ({ ...(general || {}), ...Object.fromEntries(RULE_KEYS.filter(k => has(c?.[k])).map(k => [k, c[k]])), planOff: !!c?.planOff });

// الدفعات نص: «22,29,+5». + = في شهر النشر نفسه. من غيرها: أول رقم أصغر من اللي قبله بيبقى في شهر النشر («22,29,5»).
export function parseBatches(v, day) {
  let pub = false, last = day; const out = [];
  for (const x of String(v ?? '').match(/\+?\d+/g) || []) {
    const d = +x.replace('+', '');
    if (!pub && (x[0] === '+' || d <= last)) { pub = true; last = 0; }
    if (d <= last || d > (pub ? 28 : 31)) return null;
    out.push({ d, pub }); last = d;
  }
  return out.length >= 1 && out.length <= MAX_BATCHES ? out : null;
}
export const batchText = l => l.map(b => (b.pub ? '+' : '') + b.d).join(',');
// c = القواعد (اللي مش مكتوب أو مش مظبوط بياخد الافتراضي)
export function planTimes(c = {}) {
  const int = (v, lo, hi, def) => { const n = Math.round(Number(v)); return has(v) && n >= lo && n <= hi ? n : def; };
  const day = int(c?.planDay, 3, 28, 15), review = int(c?.planReview, 2, day, Math.max(1, day - 2)), write = int(c?.planWrite, 1, review, Math.max(1, Math.min(review, day - 5)));
  const batches = parseBatches(c?.planBatches, day) || parseBatches(day < 22 ? '22,29,5' : '29,30,5', day);
  return { off: !!c?.planOff, write, review, day, batches, lead: int(c?.planShootLead, 1, 10, 3), okAfter: int(c?.planOkAfter, 0, 5, 1), remind: int(c?.planRemind, 0, 7, 1) };
}
// ميعاد كل خطوة في الخطة نفسها (في الشهر اللي قبل شهر النشر)
export const planDates = (month, T) => { const p = shiftM(month, -1); return { plan_draft: at(p, T.write), plan_review: at(p, T.review), plan_ok: at(p, T.day) }; };
// ميعاد الخطوة لحظة ما توصل لصاحبها: القاعدة، ولو الميعاد عدّى بياخد يوم من النهارده (الاعتماد مايبقاش متأخر من أول ثانية)
export const planStageDue = (month, stage, today, T) => max(planDates(month, T)[stage], addD(today, 1));
// القطعة في أنهي دفعة: أيام النشر في الشهر متقسمة بالتساوي على عدد الدفعات (3 = 1–10، 11–20، 21–الآخر)
export const batchNo = (pub, n = 3) => Math.min(n, Math.max(1, Math.ceil(+D(pub).slice(8, 10) * n / 30)));
export const batchRange = (i, n) => [Math.floor(i * 30 / n) + 1, i === n - 1 ? 0 : Math.floor((i + 1) * 30 / n)]; // [من، لحد] و0 = آخر الشهر
export const rangeText = (i, n) => { const [a, b] = batchRange(i, n); return b ? `${a} لـ ${b}` : a === 1 ? 'الشهر كله' : `${a} لآخر الشهر`; };
export const batchesWord = n => n === 1 ? 'دفعة واحدة' : n === 2 ? 'دفعتين' : n + ' دفعات';
// الستوري بيتنشر من غير مرحلة تصميم (ستوري الكامبين إعلان، فبيتصمم). نفس القاعدة في logic.cjs
export const noDesign = i => String(i.content_type || i.type) === 'ستوري' && !i.campaign;
// دفعة القطعة: المكتوبة في مواعيدها، وإلا حسب يوم النشر
export const batchOf = (i, n) => Number(i.deadlines?.batch) || (D(i.publish_date) ? batchNo(i.publish_date, n) : 1);
export const batchList = (items, n) => Array.from({ length: Math.max(n, ...items.map(i => batchOf(i, n))) }, (_, i) => i + 1);

// ميعاد تصوير وتصميم كل دفعة. لو أول ميعاد عدّى (خطة اتأخرت): الأيام الباقية لحد آخر ميعاد بتتقسم على عدد الدفعات،
// ولو الباقي أقل من يومين لكل دفعة بياخدوا يومين لكل واحدة من النهارده.
export function batchDates(month, today, T) {
  const p = shiftM(month, -1), N = T.batches.length, std = T.batches.map(b => at(b.pub ? month : p, b.d));
  if (today < std[0]) return { late: false, list: std.map(d => ({ shoot: max(addD(d, -T.lead), today), edit: d })) };
  const n = diff(today, max(std[N - 1], addD(today, 2 * N))), lead = Math.max(1, Math.min(T.lead, Math.floor(n / N) - 1));
  return { late: true, list: std.map((_, i) => { const d = addD(today, Math.round(n * (i + 1) / N)); return { shoot: addD(d, -lead), edit: d }; }) };
}
// مواعيد قطعة واحدة: ميعاد دفعتها، ومايعدّيش اليوم اللي قبل نشرها
export function pieceTimes(pub0, month, today, T) {
  const pub = D(pub0), batch = pub ? batchNo(pub, T.batches.length) : 1, b = batchDates(month, today, T).list[batch - 1];
  const edit = pub ? max(min(b.edit, addD(pub, -1)), today) : b.edit;
  const shoot = max(min(b.shoot, addD(edit, -1)), today), ok = addD(edit, T.okAfter);
  return { shoot, raw_ok: min(addD(shoot, 1), edit), edit, final_ok: pub ? max(min(ok, pub), edit) : ok, ready: pub, batch };
}
// إعادة التوزيع: المراحل اللي خلصت ميعادها القديم بيفضل (عشان التقييم)، واللي لسه بس هو اللي بيتغيّر
export function retime(old, stage, fresh) {
  const o = { ...(old || {}), ready: fresh.ready, batch: fresh.batch }, from = WORK_STAGES.indexOf(stage);
  WORK_STAGES.forEach((k, i) => { if (i >= from || !o[k]) o[k] = fresh[k]; });
  return o;
}
// تقدّم الدفعات من القطع: لكل دفعة ميعاد التصوير والتصميم وكام خلص من كام
export function batchProgress(items, today, n0 = 3) {
  const dead = ['rejected', 'archived', 'merged'], past = { shoot: ['raw_ok', 'edit', 'final_ok', 'ready', 'published', 'camp_ok', 'camp_ready', 'camp_done'], edit: ['final_ok', 'ready', 'published', 'camp_ok', 'camp_ready', 'camp_done'] };
  const live = items.filter(i => !dead.includes(i.stage));
  return batchList(live, n0).map(n => {
    const l = live.filter(i => batchOf(i, n0) === n);
    const part = (k, set) => { const due = set.map(i => D(i.deadlines?.[k])).filter(Boolean).sort().pop() || '', done = set.filter(i => past[k].includes(i.stage)).length;
      return { due, n: set.length, done, late: set.filter(i => !past[k].includes(i.stage) && D(i.deadlines?.[k]) && D(i.deadlines[k]) < today).length }; };
    return { n, shoot: part('shoot', l.filter(i => String(i.needs_shoot) !== 'لا')), edit: part('edit', l.filter(i => !noDesign(i))) };
  });
}
