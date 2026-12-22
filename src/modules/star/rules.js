// قواعد «الموظف المثالي» وحساب الدرجة. ملف صافي (من غير متصفح ولا Firebase) عشان يتختبر في functions/test.
// القواعد بالأدوار مش بالأسماء، وكل رقم هنا قيمة افتراضية: مدير البراند يغيّرها من «القواعد» جوه القسم،
// والتعديلات بتتحفظ في brands/<b>/m/star/config/rules وبتتدمج فوق الافتراضي (mergeRules).

// المقياس: id، label، weight (من وزن الدور)، target، unit
//   target: رقم ثابت · 'team' = متوسط الفريق في نفس الدور · 'person' = تارجت الموظف نفسه (بيتكتب في أرقام الشهر)
//   lower: true لو الأقل أحسن (زي دقايق الرد)
export const DEFAULT_RULES = {
  version: 1,
  weights: { role: 70, attendance: 15, manager: 15 },
  cap: 1.2,            // أقصى إنجاز محسوب لأي مقياس (120%) عشان رقم واحد مايغطيش على الباقي
  minDays: 18,         // أقل أيام شغل في الشهر عشان يدخل المسابقة
  shiftStart: '09:00', // بداية الدوام (لحساب «في الميعاد») — قرار اسلام 20-12: 6 أيام من 9 لـ 5 بتوقيت مصر
  shiftEnd: '17:00',
  tz: 'Africa/Cairo',  // المنطقة الزمنية لحساب اليوم والساعة (بتاخد التوقيت الصيفي في الحسبان)
  workDays: [6, 0, 1, 2, 3, 4], // السبت للخميس، الجمعة إجازة (0 = الأحد)
  visibility: 'self',  // self: كل موظف يشوف درجته والفايزين بس · all: الترتيب كامل للكل
  // المكافأة: يحددها مدير النظام والمالك لكل براند (أي واحدة أو أكتر)
  reward: { money: null, leaveDays: null, certificate: true },
  attendance: [
    { id: 'presentDays', label: 'أيام الدخول من أيام الشغل', weight: 8 },
    { id: 'onTimeDays', label: 'أول دخول قبل بداية الدوام', weight: 4 },
    { id: 'noticeReply', label: 'الرد على الإشعارات المهمة (%)', weight: 3, target: 90, unit: '%' },
  ],
  roles: {
    sales: {
      label: 'سيلز / خدمة عملاء', from: { sales: ['agent', 'sales_agent', 'service_agent'] },
      metrics: [
        { id: 'orders', label: 'بيعات مؤكدة', weight: 25, target: 'person', unit: 'طلب' },
        { id: 'revenue', label: 'قيمة المبيعات', weight: 15, target: 'person', unit: 'ر.س' },
        { id: 'contacts', label: 'التواصل', weight: 15, target: 'person', unit: 'تواصل' },
        { id: 'stars', label: 'رضا العملاء (متوسط النجوم)', weight: 10, target: 4.5, unit: '★' },
        { id: 'quotaDays', label: 'أيام عدّى فيها الحد اليومي', weight: 5, target: 'workdays', unit: 'يوم' },
      ],
      penalties: [{ id: 'complaints', label: 'شكوى مؤكدة', points: 5 }],
    },
    content: {
      label: 'المحتوى', from: { content: ['member', 'approver'] },
      metrics: [
        { id: 'onTimePct', label: 'التسليم في الميعاد', weight: 25, target: 90, unit: '%' },
        { id: 'delivered', label: 'مراحل سلّمها', weight: 15, target: 'team', unit: 'مرحلة' },
        { id: 'stars', label: 'جودة (نجوم نتايج المنشورات)', weight: 15, target: 4, unit: '★' },
        { id: 'ideas', label: 'أفكار اتقبلت', weight: 5, target: 4, unit: 'فكرة' },
        { id: 'replyMin', label: 'سرعة الرد على المنشن', weight: 10, target: 120, unit: 'دقيقة', lower: true },
      ],
      penalties: [{ id: 'returned', label: 'شغل رجعله', points: 2 }],
    },
    products: {
      label: 'المنتجات', from: { products: ['writer', 'approver'] },
      metrics: [
        { id: 'done', label: 'منتجات خلّص مرحلته فيها', weight: 30, target: 'person', unit: 'منتج' },
        { id: 'onTimePct', label: 'في الميعاد (مايقفش عنده أكتر من يومين)', weight: 25, target: 90, unit: '%' },
        { id: 'firstPassPct', label: 'اتقبلت من أول مرة', weight: 15, target: 85, unit: '%' },
      ],
      penalties: [{ id: 'returned', label: '«رجّع شغل»', points: 2 }],
    },
    fulfillment: {
      label: 'التجهيز', from: { fulfillment: ['fulfillment'] },
      metrics: [
        { id: 'orders', label: 'طلبات جهّزها', weight: 30, target: 'team', unit: 'طلب' },
        { id: 'sameDayPct', label: 'اتجهز في نفس اليوم', weight: 25, target: 95, unit: '%' },
        { id: 'accuracyPct', label: 'من غير أخطاء', weight: 15, target: 100, unit: '%' },
      ],
      penalties: [{ id: 'errors', label: 'غلطة تجهيز', points: 5 }],
    },
    ads: {
      label: 'الميديا باير', from: { ads: ['media_buyer'] },
      metrics: [
        { id: 'entryDays', label: 'إدخال الصرف اليومي في ميعاده', weight: 20, target: 'workdays', unit: 'يوم' },
        { id: 'roas', label: 'العائد على الإعلان ROAS', weight: 35, target: 4, unit: 'x' },
        { id: 'cpo', label: 'تكلفة الطلب', weight: 15, target: 40, unit: 'ر.س', lower: true },
      ],
      penalties: [],
    },
    brandManager: {
      label: 'مدير قسم', from: { '*': ['manager'] },
      metrics: [
        { id: 'approveHours', label: 'سرعة الاعتماد', weight: 30, target: 24, unit: 'ساعة', lower: true },
        { id: 'teamAvg', label: 'متوسط درجة فريقه', weight: 40, target: 80, unit: 'درجة', auto: 'teamAvg' },
      ],
      penalties: [],
    },
  },
};

// التاريخ والدقيقة بتوقيت البراند. tz: اسم منطقة (Africa/Cairo) أو رقم ساعات (قديم)
export function localParts(date, tz = DEFAULT_RULES.tz) {
  const d = new Date(date);
  if (typeof tz === 'number') { const x = new Date(d.getTime() + tz * 36e5); return { ymd: x.toISOString().slice(0, 10), min: x.getUTCHours() * 60 + x.getUTCMinutes() }; }
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).map(x => [x.type, x.value]));
  return { ymd: `${p.year}-${p.month}-${p.day}`, min: (+p.hour % 24) * 60 + +p.minute };
}

// نص المكافأة للعرض
export function rewardText(r) {
  if (!r) return '';
  if (typeof r === 'string') return r;
  return [r.money ? `${r.money} ر.س` : '', r.leaveDays ? `${r.leaveDays} يوم إجازة` : '', r.certificate ? 'شهادة الموظف المثالي' : '', r.note || ''].filter(Boolean).join(' + ');
}

const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
// دمج التعديلات فوق الافتراضي. المصفوفات اللي فيها id بتتدمج عنصر بعنصر (فتعديل وزن مقياس مايمسحش الباقي).
export function mergeRules(over = {}, base = DEFAULT_RULES) {
  if (Array.isArray(base) && Array.isArray(over)) {
    if (!base.every(x => isObj(x) && x.id)) return over.slice();
    const out = base.map(b => { const o = over.find(x => x?.id === b.id); return o ? mergeRules(o, b) : { ...b }; });
    over.filter(o => o?.id && !base.some(b => b.id === o.id)).forEach(o => out.push({ ...o }));
    return out.filter(x => !x.off);
  }
  if (!isObj(base) || !isObj(over)) return over === undefined ? structuredClone(base) : over;
  const out = {};
  for (const k of new Set([...Object.keys(base), ...Object.keys(over)])) out[k] = k in over ? mergeRules(over[k], base[k]) : structuredClone(base[k]);
  return out;
}

// أدوار الموظف في المسابقة من صلاحياته في الأقسام (member.brands[b].modules).
// لو اتبعت البراند نفسه (مش الـid بس): أدوار الأقسام المقفولة في البراند ده مابتتحسبش،
// فاللي مالوش دور فعلي في البراند مابيتقيّمش عليه.
export function starRolesOf(rules, member, brand) {
  if (!member || member.isAdmin || member.isOwner) return [];
  const brandId = typeof brand === 'string' ? brand : brand?.id;
  let mods = member.brands?.[brandId]?.modules || {};
  if (typeof brand === 'object' && brand?.modules) mods = Object.fromEntries(Object.entries(mods).filter(([id]) => brand.modules[id]?.enabled === true));
  const out = [];
  for (const [rid, r] of Object.entries(rules.roles)) {
    const hit = Object.entries(r.from || {}).some(([mod, roles]) =>
      mod === '*' ? Object.entries(mods).some(([m, x]) => m !== 'star' && roles.includes(x)) : roles.includes(mods[mod]));
    if (hit) out.push(rid);
  }
  // مدير البراند (manager على البراند كله) مابيتقيّمش على الإدارة نفسها، ولو ليه دور تاني فعلي (زي التجهيز) بيتقيّم عليه عادي
  if (member.brands?.[brandId]?.manager) return out.filter(r => r !== 'brandManager');
  // مدير القسم بيتقيّم كمدير بس (مش في كل قسم هو مديره)
  return out.includes('brandManager') ? ['brandManager'] : out;
}

// برّه الترتيب: درجته بتتحسب وتبان، بس من غير مركز ولا ميدالية ولا فوز.
// اختياري: مدير النظام بيعلّم عليه من كارت العضو في «الإدارة ← الفريق» (member.noRank).
export const outOfRank = member => !!member?.noRank;

// أيام الشغل في الشهر لحد النهارده (لو الشهر لسه ماخلصش)
export function workDaysIn(rules, ym, today = new Date()) {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const nowYmd = localParts(today, rules.tz).ymd, nowYm = nowYmd.slice(0, 7);
  const upto = nowYm === ym ? +nowYmd.slice(8, 10) : nowYm < ym ? 0 : last;
  let n = 0;
  for (let d = 1; d <= upto; d++) if (rules.workDays.includes(new Date(Date.UTC(y, m - 1, d)).getUTCDay())) n++;
  return n;
}

// الحضور من سجل الجلسات: [{email, start, lastSeen}] (ISO). بيرجّع {email: {presentDays, onTimeDays}}
// people (اختياري): إيميلات الفريق. لو اتبعتت، أيام الشغل اللي قبل ما المنصة تبدأ تسجّل الدخول (rules.trackSince،
// أو أول دخول لأي حد في الشهر) بتتحسب حضور في الميعاد للكل (قرار اسلام 2026-12-21: «الشهر لغاية النهارده التزام للكل»).
export function attendanceFromSessions(rules, sessions, ym, { people = null, today = new Date() } = {}) {
  const [hh, mm] = String(rules.shiftStart || '09:00').split(':').map(Number);
  const first = {}; // email -> {day -> أول دقيقة في اليوم}
  let earliest = null;
  for (const s of sessions || []) {
    if (!s?.email || !s.start) continue;
    const { ymd: day, min } = localParts(s.start, rules.tz);
    if (day.slice(0, 7) !== ym) continue;
    if (!earliest || day < earliest) earliest = day;
    const e = (first[s.email.toLowerCase()] ||= {});
    e[day] = Math.min(e[day] ?? 1e9, min);
  }
  const isWork = d => rules.workDays.includes(new Date(d + 'T12:00:00Z').getUTCDay());
  // أيام الشغل قبل بداية التسجيل (ولحد النهارده بس)
  const pre = [];
  if (people) {
    const start = [rules.trackSince, earliest].filter(Boolean).sort()[0] || localParts(today, rules.tz).ymd;
    const [y, m] = ym.split('-').map(Number), last = new Date(Date.UTC(y, m, 0)).getUTCDate(), now = localParts(today, rules.tz).ymd;
    for (let i = 1; i <= last; i++) { const d = `${ym}-${String(i).padStart(2, '0')}`; if (d < start && d <= now && isWork(d)) pre.push(d); }
  }
  const out = {};
  for (const email of new Set([...Object.keys(first), ...(people || []).map(e => String(e).toLowerCase())])) {
    const days = { ...Object.fromEntries(pre.map(d => [d, 0])), ...(first[email] || {}) };
    const work = Object.entries(days).filter(([d]) => isWork(d));
    out[email] = { presentDays: work.length, onTimeDays: work.filter(([, m]) => m <= hh * 60 + mm).length };
  }
  return out;
}

export const OUT_WHY = 'برّه الترتيب';
const num = v => (v === '' || v == null || isNaN(+v) ? null : +v);

// جزء بيتحسب من مقاييسه المتاحة بس (اللي رقمها ناقص بيتشال وباقي الأوزان بتتظبط لوحدها)
const part = (items, max) => {
  const ok = items.filter(i => i.ratio != null && i.weight > 0);
  const w = ok.reduce((a, i) => a + i.weight, 0);
  return w ? Math.min(max, max * ok.reduce((a, i) => a + i.weight * i.ratio, 0) / w) : null;
};

// نسبة الإنجاز لمقياس: الرقم قدام التارجت، ومقفولة عند cap
function ratio(metric, value, target, cap) {
  if (value == null || !target) return null;
  const r = metric.lower ? (value <= 0 ? cap : target / value) : value / target;
  return Math.max(0, Math.min(cap, r));
}

// الحساب كله للشهر. people: [{email, name, roles: [roleId]}]
// input: { numbers: {email: {roleId: {metricId: v}}}, targets: {email: {roleId: {metricId: t}}},
//          penalties: {email: {roleId: {penaltyId: count}}}, manager: {email: {stars, note}},
//          attendance: {email: {presentDays, onTimeDays, noticeReply}}, violations: {email: 'سبب'} }
export function scoreMonth(rules, people, input = {}, { workDays = 22, final = false } = {}) {
  const N = input.numbers || {}, T = input.targets || {}, P = input.penalties || {}, M = input.manager || {}, A = input.attendance || {};
  // متوسط الفريق لكل مقياس هدفه 'team'
  const teamAvg = {};
  for (const [rid, r] of Object.entries(rules.roles)) for (const m of r.metrics) {
    if (m.target !== 'team') continue;
    const vals = people.filter(p => p.roles.includes(rid)).map(p => num(N[p.email]?.[rid]?.[m.id])).filter(v => v != null && v > 0);
    teamAvg[rid + '.' + m.id] = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  }
  const targetOf = (p, rid, m) => m.target === 'team' ? teamAvg[rid + '.' + m.id]
    : m.target === 'person' ? num(T[p.email]?.[rid]?.[m.id])
    : m.target === 'workdays' ? workDays : num(m.target);

  const rows = people.map(p => {
    const roles = p.roles.filter(r => rules.roles[r]).map(rid => {
      const r = rules.roles[rid];
      const metrics = r.metrics.filter(m => !m.auto).map(m => {
        const value = num(N[p.email]?.[rid]?.[m.id]), target = targetOf(p, rid, m);
        return { id: m.id, label: m.label, unit: m.unit, weight: +m.weight || 0, value, target, ratio: ratio(m, value, target, rules.cap) };
      });
      const pens = (r.penalties || []).map(x => ({ id: x.id, label: x.label, count: num(P[p.email]?.[rid]?.[x.id]) || 0, points: +x.points || 0 }));
      return { id: rid, label: r.label, metrics, penalties: pens };
    });
    const att = A[p.email] || {};
    const attendance = rules.attendance.map(m => {
      const v = num(att[m.id]);
      const target = m.id === 'presentDays' ? workDays : m.id === 'onTimeDays' ? num(att.presentDays) : num(m.target);
      return { id: m.id, label: m.label, unit: m.unit, weight: +m.weight || 0, value: v, target, ratio: v == null || !target ? null : Math.min(1, v / target) };
    });
    return { email: p.email, name: p.name || p.email, out: !!p.out, roles, attendance, managerStars: num(M[p.email]?.stars), managerNote: M[p.email]?.note || '', violation: (input.violations || {})[p.email] || '' };
  });

  const finish = row => {
    const rp = row.roles.map(r => part(r.metrics, rules.weights.role)).filter(x => x != null);
    row.rolePart = rp.length ? rp.reduce((a, b) => a + b, 0) / rp.length : null;
    row.attendancePart = part(row.attendance, rules.weights.attendance);
    row.managerPart = row.managerStars == null ? null : rules.weights.manager * Math.max(0, Math.min(5, row.managerStars)) / 5;
    const parts = [[row.rolePart, rules.weights.role], [row.attendancePart, rules.weights.attendance], [row.managerPart, rules.weights.manager]].filter(([v]) => v != null);
    const w = parts.reduce((a, [, x]) => a + x, 0);
    row.penaltyPoints = row.roles.flatMap(r => r.penalties).reduce((a, x) => a + x.count * x.points, 0);
    row.base = w ? 100 * parts.reduce((a, [v]) => a + v, 0) / w : null;
    row.score = row.base == null ? null : Math.max(0, Math.round((row.base - row.penaltyPoints) * 10) / 10);
    row.partial = w < rules.weights.role + rules.weights.attendance + rules.weights.manager; // فيه جزء لسه ناقص
    const present = row.attendance.find(a => a.id === 'presentDays')?.value;
    row.eligible = !row.out && !row.violation && row.score != null && (!final || present == null || present >= rules.minDays);
    row.why = row.out ? OUT_WHY : row.violation ? 'مخالفة: ' + row.violation : row.score == null ? 'مفيش أرقام' : final && present != null && present < rules.minDays ? `أيام الشغل ${present} أقل من ${rules.minDays}` : '';
  };
  rows.forEach(finish);
  // مدير القسم: متوسط درجة الفريق بيتحسب بعد الفريق
  const team = rows.filter(r => r.score != null && !r.roles.some(x => x.id === 'brandManager'));
  const avg = team.length ? team.reduce((a, r) => a + r.score, 0) / team.length : null;
  for (const row of rows) {
    const bm = row.roles.find(r => r.id === 'brandManager');
    if (!bm) continue;
    for (const m of rules.roles.brandManager.metrics.filter(m => m.auto === 'teamAvg')) {
      const target = num(m.target);
      bm.metrics.push({ id: m.id, label: m.label, unit: m.unit, weight: +m.weight || 0, value: avg == null ? null : Math.round(avg), target, ratio: ratio(m, avg, target, rules.cap) });
    }
    finish(row);
  }
  return rank(rows);
}

// ─────────── الترتيب المركزي (كل البراندات) ───────────
// كل واحد بيتقيّم على المطلوب منه هو بس: كل دور ليه في أي براند بيدّي «نسبة إنجاز» (0–100%) من مقاييسه قدام التارجت،
// ودرجة الشغل = متوسط أدواره موزون بحجم الشغل في كل دور (load: 1 عادي، 2 ضعف…). اللي عنده أدوار كتير مابياخدش ميزة
// ولا بيتظلم: الإنجاز نسبة مش عدد. الحضور واحد للشخص، وتقييم المدير متوسط تقييمات مديري البراندات.
// central: القواعد العامة (weights/minDays) · parts: [{brand:{id,name}, rules, rows (من scoreMonth), loads: {email: {roleId: n}}}]
export function combineCentral(central, parts, { final = false } = {}) {
  const W = central.weights;
  const by = new Map();
  for (const { brand, rules, rows, loads = {} } of parts) for (const r of rows) {
    const x = by.get(r.email) || { email: r.email, name: r.name, out: !!r.out, roles: [], att: [], stars: [], notes: [], violations: [], penaltyPoints: 0 };
    for (const role of r.roles) {
      const p = part(role.metrics, 1);
      const load = num(loads[r.email]?.[role.id]) ?? num(rules.roles[role.id]?.load) ?? 1;
      x.roles.push({ ...role, brandId: brand.id, brandName: brand.name, done: p, load: load > 0 ? load : 0 });
    }
    x.att.push(r.attendance);
    if (r.managerStars != null) x.stars.push(r.managerStars);
    if (r.managerNote) x.notes.push(brand.name + ': ' + r.managerNote);
    if (r.violation) x.violations.push(r.violation);
    x.penaltyPoints += r.penaltyPoints || 0;
    by.set(r.email, x);
  }
  const rows = [...by.values()].map(x => {
    const ok = x.roles.filter(r => r.done != null && r.load > 0);
    const L = ok.reduce((a, r) => a + r.load, 0);
    const rolePart = L ? W.role * ok.reduce((a, r) => a + r.load * r.done, 0) / L : null;
    // الحضور: من البراند اللي فيه أرقام أكتر (سجل الدخول واحد للمنصة كلها)
    const attendance = x.att.slice().sort((a, b) => b.filter(i => i.ratio != null).length - a.filter(i => i.ratio != null).length)[0] || [];
    const attendancePart = part(attendance, W.attendance);
    const managerStars = x.stars.length ? x.stars.reduce((a, b) => a + b, 0) / x.stars.length : null;
    const managerPart = managerStars == null ? null : W.manager * Math.max(0, Math.min(5, managerStars)) / 5;
    const ps = [[rolePart, W.role], [attendancePart, W.attendance], [managerPart, W.manager]].filter(([v]) => v != null);
    const w = ps.reduce((a, [, k]) => a + k, 0);
    const base = w ? 100 * ps.reduce((a, [v]) => a + v, 0) / w : null;
    const score = base == null ? null : Math.max(0, Math.round((base - x.penaltyPoints) * 10) / 10);
    const present = attendance.find(a => a.id === 'presentDays')?.value;
    const violation = x.violations.join('، ');
    const short = final && present != null && present < central.minDays;
    return {
      email: x.email, name: x.name, out: x.out, roles: x.roles, attendance, rolePart, attendancePart, managerPart, managerStars: managerStars == null ? null : Math.round(managerStars * 10) / 10,
      managerNote: x.notes.join(' · '), penaltyPoints: x.penaltyPoints, violation, base, score,
      partial: w < W.role + W.attendance + W.manager,
      eligible: !x.out && !violation && score != null && !short,
      why: x.out ? OUT_WHY : violation ? 'مخالفة: ' + violation : score == null ? 'مفيش أرقام' : short ? `أيام الشغل ${present} أقل من ${central.minDays}` : '',
    };
  });
  return rank(rows);
}

// الترتيب: الدرجة، وبعدين أرقام الدور، وبعدين الأقل خصومات. اللي برّه الترتيب في الآخر ومن غير مركز
export function rank(rows) {
  const sorted = rows.slice().sort((a, b) => !!a.out - !!b.out || (b.score ?? -1) - (a.score ?? -1) || (b.rolePart ?? -1) - (a.rolePart ?? -1) || a.penaltyPoints - b.penaltyPoints);
  let pos = 0;
  sorted.forEach(r => { r.rank = r.out || r.score == null ? null : ++pos; });
  return sorted;
}

// الفايزين: الموظف المثالي للبراند، ونجم لكل دور
export function winners(rows) {
  const ok = rows.filter(r => r.eligible && r.score > 0);
  const byRole = {};
  for (const r of ok) for (const x of r.roles) if (!byRole[x.id] || (byRole[x.id].score < r.score)) byRole[x.id] = { email: r.email, name: r.name, score: r.score, role: x.label };
  return { star: ok[0] ? { email: ok[0].email, name: ok[0].name, score: ok[0].score } : null, roles: byRole };
}
