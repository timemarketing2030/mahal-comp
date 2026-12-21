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
      label: 'مدير البراند', from: { '*': ['manager'] },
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
  // مدير البراند بيتقيّم كمدير بس (مش في كل قسم هو مديره)
  return out.includes('brandManager') ? ['brandManager'] : out;
}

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
export function attendanceFromSessions(rules, sessions, ym) {
  const [hh, mm] = String(rules.shiftStart || '09:00').split(':').map(Number);
  const first = {}; // email -> {day -> أول دقيقة في اليوم}
  for (const s of sessions || []) {
    if (!s?.email || !s.start) continue;
    const { ymd: day, min } = localParts(s.start, rules.tz);
    if (day.slice(0, 7) !== ym) continue;
    const e = (first[s.email.toLowerCase()] ||= {});
    e[day] = Math.min(e[day] ?? 1e9, min);
  }
  const out = {};
  for (const [email, days] of Object.entries(first)) {
    const work = Object.entries(days).filter(([d]) => rules.workDays.includes(new Date(d + 'T12:00:00Z').getUTCDay()));
    out[email] = { presentDays: work.length, onTimeDays: work.filter(([, m]) => m <= hh * 60 + mm).length };
  }
  return out;
}

const num = v => (v === '' || v == null || isNaN(+v) ? null : +v);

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
    return { email: p.email, name: p.name || p.email, roles, attendance, managerStars: num(M[p.email]?.stars), managerNote: M[p.email]?.note || '', violation: (input.violations || {})[p.email] || '' };
  });

  // جزء بيتحسب من مقاييسه المتاحة بس (اللي رقمها ناقص بيتشال وباقي الأوزان بتتظبط لوحدها)
  const part = (items, max) => {
    const ok = items.filter(i => i.ratio != null && i.weight > 0);
    const w = ok.reduce((a, i) => a + i.weight, 0);
    return w ? Math.min(max, max * ok.reduce((a, i) => a + i.weight * i.ratio, 0) / w) : null;
  };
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
    row.eligible = !row.violation && row.score != null && (!final || present == null || present >= rules.minDays);
    row.why = row.violation ? 'مخالفة: ' + row.violation : row.score == null ? 'مفيش أرقام' : final && present != null && present < rules.minDays ? `أيام الشغل ${present} أقل من ${rules.minDays}` : '';
  };
  rows.forEach(finish);
  // مدير البراند: متوسط درجة فريقه بيتحسب بعد الفريق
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

// الترتيب: الدرجة، وبعدين أرقام الدور، وبعدين الأقل خصومات
export function rank(rows) {
  const sorted = rows.slice().sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || (b.rolePart ?? -1) - (a.rolePart ?? -1) || a.penaltyPoints - b.penaltyPoints);
  let pos = 0;
  sorted.forEach(r => { r.rank = r.score == null ? null : ++pos; });
  return sorted;
}

// الفايزين: الموظف المثالي للبراند، ونجم لكل دور
export function winners(rows) {
  const ok = rows.filter(r => r.eligible && r.score > 0);
  const byRole = {};
  for (const r of ok) for (const x of r.roles) if (!byRole[x.id] || (byRole[x.id].score < r.score)) byRole[x.id] = { email: r.email, name: r.name, score: r.score, role: x.label };
  return { star: ok[0] ? { email: ok[0].email, name: ok[0].name, score: ok[0].score } : null, roles: byRole };
}
