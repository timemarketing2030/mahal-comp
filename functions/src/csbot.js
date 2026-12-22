// مساعد خدمة العملاء (شات المتجر بالذكاء الاصطناعي، زي «رفد») جوه المنصة.
// المساعد نفسه شغال على منصته؛ «الجسر» (مهمة مجدولة بتقرا لوحته) بيبعت هنا التصعيدات والأسئلة اللي ماتجاوبتش
// واقتراحات الكوبونات والعملاء المهتمين والتقرير الأسبوعي، وبياخد من هنا الحاجات اللي مدير وافق عليها بضغطة
// (رد يتحفظ في معلومات المساعد، قرار كوبون، تصعيد اتحل) وينفذها.
// المنطق هنا من غير Firestore عشان يتختبر؛ القراية والكتابة في index.js.

export const MODULE = 'csbot';
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const ID = /^[\w-]{1,80}$/;
const safeId = v => (ID.test(String(v || '')) ? String(v) : null);

// أي رقم تليفون أو إيميل في نص جاي من الشات بيتشال قبل ما يتحفظ (البيانات دي بتتقري لكل الفريق)
export function maskPII(s) {
  return String(s ?? '')
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[إيميل]')
    .replace(/(?:\+|00)?[\d٠-٩][\d٠-٩ \-]{6,}[\d٠-٩]/g, m => (m.replace(/[^\d٠-٩]/g, '').length >= 7 ? '[رقم]' : m));
}
const text = (s, n) => clip(maskPII(s), n);

// تاريخ ممكن ييجي ISO أو مصفوفة [سنة, يوم في السنة, ساعة, دقيقة, ثانية, نانو] (شكل لوحة رفد)
export function toIso(v) {
  if (!v) return null;
  if (Array.isArray(v) && v.length >= 2) {
    const [y, doy, hh = 0, mm = 0, ss = 0] = v.map(Number);
    const t = Date.UTC(y, 0, 1, hh, mm, ss) + (doy - 1) * 864e5;
    return Number.isFinite(t) ? new Date(t).toISOString() : null;
  }
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

export const REASONS = {
  human_requested: 'طلب يكلم موظف', support_required: 'محتاج دعم من الفريق', ai_unavailable: 'المساعد ماكانش متاح',
  complaint: 'شكوى', order_problem: 'مشكلة في طلب', refund: 'استرجاع', cancel: 'إلغاء طلب',
};
export const reasonLabel = c => REASONS[c] || clip(c, 40) || 'محتاج رد';
export const CATEGORIES = ['returns', 'delivery', 'payment', 'national_address', 'warranty', 'store_info', 'custom'];

// رقم العميل بالصيغة الدولية لواتساب، أو null لو مش رقم
export function waPhone(v) {
  const d = String(v || '').replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(/\D/g, '').replace(/^00/, '').replace(/^05(?=\d{8}$)/, '9665').replace(/^5(?=\d{8}$)/, '9665');
  return /^[1-9]\d{9,14}$/.test(d) ? d : null;
}

// ───── تنضيف اللي الجسر بيبعته ─────
export function cleanEscalation(e) {
  const id = safeId(e?.id);
  if (!id) return null;
  const status = ['open', 'assigned', 'resolved'].includes(e.status) ? e.status : 'open';
  return {
    id, status, conversationId: safeId(e.conversationId || e.conversation_id),
    reason: clip(e.reason || e.reason_code, 40), priority: Math.min(3, Math.max(1, num(e.priority, 2))),
    createdAt: toIso(e.createdAt || e.created_at), dueAt: toIso(e.dueAt || e.due_at), resolvedAt: toIso(e.resolvedAt || e.resolved_at),
    customerName: clip(e.customerName || e.customer_name, 60) || null, customerPhone: waPhone(e.customerPhone || e.customer_phone), summary: text(e.summary, 600) || null,
  };
}

export function cleanQuestion(q) {
  const question = text(q?.question, 200);
  if (!question) return null;
  const key = safeId(q.key) || safeId(Array.isArray(q.keys) ? q.keys[0] : null);
  if (!key) return null;
  return {
    id: key.slice(0, 64), question, count: Math.max(1, num(q.count, 1)), lastSeenAt: toIso(q.lastSeenAt || q.last_seen_at),
    category: CATEGORIES.includes(q.category || q.category_hint) ? (q.category || q.category_hint) : 'custom',
    signals: (Array.isArray(q.signals) ? q.signals : []).map(s => clip(s, 30)).slice(0, 5),
  };
}

export function cleanCoupon(c) {
  const id = safeId(c?.id);
  if (!id) return null;
  const p = c.proposal || {};
  return {
    id, status: clip(c.status, 30) || 'awaiting_confirmation', conversationId: safeId(c.conversationId || c.conversation_id),
    createdAt: toIso(c.createdAt || c.created_at),
    proposal: { type: clip(p.type, 20), amount: num(p.amount), maxAmount: num(p.maximum_amount ?? p.maxAmount) || null,
      validityDays: num(p.validity_days ?? p.validityDays) || null, freeShipping: !!(p.free_shipping ?? p.freeShipping), reason: text(p.reason, 200) },
    code: clip(c.result?.code || c.code, 30) || null,
  };
}

export function cleanLead(l) {
  const id = safeId(l?.conversationId || l?.id);
  if (!id) return null;
  const products = (Array.isArray(l.products) ? l.products : []).map(p => clip(typeof p === 'string' ? p : p?.name, 80)).filter(Boolean).slice(0, 8);
  return {
    id, customerName: clip(l.customerName, 60) || null, products, interest: text(l.interest, 300) || null,
    lastAt: toIso(l.lastAt), customerId: safeId(l.customerId) || null, ordered: l.ordered === true,
  };
}

const topList = (a, n = 15) => (Array.isArray(a) ? a : []).map(x => ({ text: text(x?.text ?? x?.q ?? x?.name ?? x, 160), count: Math.max(1, num(x?.count, 1)) }))
  .filter(x => x.text).sort((a, b) => b.count - a.count).slice(0, n);

export function cleanReport(r) {
  const week = /^\d{4}-W\d{2}$/.test(String(r?.week || '')) ? r.week : null;
  if (!week) return null;
  const t = r.totals || {};
  return {
    id: week, week, from: clip(r.from, 10), to: clip(r.to, 10),
    totals: { conversations: num(t.conversations), escalations: num(t.escalations), aiResolutionPct: num(t.aiResolutionPct ?? t.ai_resolution_rate_percent),
      coupons: num(t.coupons), salesFromBot: num(t.salesFromBot) },
    topQuestions: topList(r.topQuestions), objections: topList(r.objections), requestedProducts: topList(r.requestedProducts),
    notes: text(r.notes, 1500) || null,
  };
}

export function cleanPush(body) {
  const b = body || {};
  const many = (a, f, n) => (Array.isArray(a) ? a : []).slice(0, n).map(f).filter(Boolean);
  return {
    escalations: many(b.escalations, cleanEscalation, 100),
    questions: many(b.questions, cleanQuestion, 200),
    coupons: many(b.coupons, cleanCoupon, 100),
    leads: many(b.leads, cleanLead, 100),
    report: b.report ? cleanReport(b.report) : null,
    cursor: toIso(b.cursor),
    // القايمة فيها كل الأسئلة اللي لسه ماتجاوبتش عند البوت: اللي مش فيها اتجاوب من لوحته مباشرة
    questionsFull: b.questionsFull === true && Array.isArray(b.questions) && b.questions.length <= 200,
  };
}

// أسبوع ISO زي 2026-W51
export function weekId(d = new Date()) {
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${String(Math.ceil(((t - y0) / 864e5 + 1) / 7)).padStart(2, '0')}`;
}

// ───── مين يستلم ─────
const lc = e => String(e || '').toLowerCase();
const roleOf = (m, b, mod) => m.brands?.[b]?.modules?.[mod] || null;
// أدوار المبيعات وخدمة العملاء بتشتغل في المساعد من غير دور منفصل: أي مشكلة أو تحويل بيروح لهم.
// إعدادات المساعد وربطه لمدير النظام بس (القسم مالوش «إعدادات» لحد تاني).
const SALES_ROLES = { service: ['service_agent', 'agent'], sales: ['sales_agent', 'agent'] };
const isSalesStaff = (m, b, kind) => SALES_ROLES[kind].includes(roleOf(m, b, 'sales')) || roleOf(m, b, MODULE) === 'agent';
// kind: 'service' للتصعيدات (خدمة العملاء أولًا) و 'sales' للمهتمين (السيلز أولًا)؛ لو مفيش، الفريق كله ثم المديرين
export function agentsFor(members, brandId, cfg = {}, kind = 'service') {
  const fixed = String(cfg.assignees || '').split(/[,\s،]+/).map(lc).filter(Boolean);
  if (fixed.length) return members.filter(m => fixed.includes(lc(m.email)));
  for (const k of [kind, kind === 'service' ? 'sales' : 'service']) {
    const a = members.filter(m => isSalesStaff(m, brandId, k));
    if (a.length) return a;
  }
  return managersFor(members, brandId);
}
// اللي يوافقوا على الكوبونات ويكتبوا الردود: مدير القسم أو مدير المبيعات أو مدير البراند، ومعاهم المالك ومدير النظام
export function managersFor(members, brandId) {
  const list = members.filter(x => x.isOwner || x.isAdmin || x.brands?.[brandId]?.manager
    || roleOf(x, brandId, MODULE) === 'manager' || roleOf(x, brandId, 'sales') === 'manager');
  return [...new Map(list.map(x => [lc(x.email), x])).values()];
}
export function canManage(me, brandId) {
  return !!(me && (me.isOwner || me.isAdmin || me.brands?.[brandId]?.manager || roleOf(me, brandId, MODULE) === 'manager' || roleOf(me, brandId, 'sales') === 'manager'));
}
export function canWork(me, brandId) {
  return canManage(me, brandId) || (me && (isSalesStaff(me, brandId, 'service') || isSalesStaff(me, brandId, 'sales')));
}

// أقل واحد عنده مهام مفتوحة من المساعد (load = { email: عدد })
export function pickAgent(agents, load = {}) {
  if (!agents.length) return null;
  return [...agents].sort((a, b) => (load[lc(a.email)] || 0) - (load[lc(b.email)] || 0) || lc(a.email).localeCompare(lc(b.email)))[0];
}

const riyadhDay = iso => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(iso || Date.now()));
// تصعيد جديد ← مهمة في «مهامي»
export const escalationTitle = (e, bot) => `💬 ${bot}: عميل${e.customerName ? ' ' + e.customerName : ''} محتاج رد (${reasonLabel(e.reason)})`;
// اللي بيفتح واتساب العميل من المهمة: الرقم + رسالة جاهزة فيها كلامه
export function escalationContact(e, brandName) {
  if (!e.customerPhone) return null;
  const first = String(e.customerName || '').trim().split(/\s+/)[0], said = clip(e.summary, 200);
  return { phone: e.customerPhone, text: `هلا ${first} 🌿\nمعك خدمة عملاء ${brandName}. وصلتنا رسالتك في المتجر${said ? `: «${said}»` : ''}، وأنا معك الآن. كيف أقدر أخدمك؟ 🤍`.replace('هلا  ', 'هلا ') };
}
// متابعة العميل: مين كلّمه وإمتى وإيه اللي حصل (آخر 30). فتح واتساب بيتسجل لوحده، ومابيتكررش من نفس الشخص في 10 دقايق.
export function addFollow(list, { by, byName, note = '', via = 'note' }, now = new Date()) {
  const all = Array.isArray(list) ? list : [], last = all.at(-1), text1 = clip(note, 300);
  if (via === 'whatsapp') { if (last?.via === 'whatsapp' && last.by === by && +now - Date.parse(last.at) < 6e5) return all; }
  else if (!text1) throw new Error('اكتب إيه اللي حصل مع العميل.');
  return [...all, { at: now.toISOString(), by, byName, via: via === 'whatsapp' ? 'whatsapp' : 'note', note: text1 }].slice(-30);
}
// المتابعة للي ماسك العميل أو المدير
export const canFollow = (me, brandId, e) => canManage(me, brandId) || (canWork(me, brandId) && lc(e?.assignee) === lc(me.email));

// تصعيد مفتوح عند حد مش من المستلمين المحددين في القواعد ← ينقل للمستلم
export const misplaced = (e, agents, fixed) => !!(fixed && agents.length && e.status !== 'resolved' && !e.resolveQueued && e.assignee && !agents.some(a => lc(a.email) === lc(e.assignee)));

export function escalationTask(e, { brandId, bot, agent, brandName = '', watchers = [] }) {
  return {
    assignee: lc(agent.email), assigneeName: agent.name || agent.email, brandId, module: MODULE,
    title: escalationTitle(e, bot),
    details: [e.summary, e.customerPhone ? 'كلّمه على واتساب من الزرار، وبعدين دوس «✓ خلصت».' : 'مفيش رقم للعميل: رد عليه من لوحة المساعد (صندوق المحادثات)، وبعدين دوس «✓ خلصت».'].filter(Boolean).join('\n'),
    due: e.dueAt ? riyadhDay(e.dueAt) : null, priority: e.priority >= 2 ? 'high' : 'normal',
    ref: { kind: 'escalation', id: e.id }, contact: escalationContact(e, brandName), watchers, by: `bot:${MODULE}`, byName: bot,
  };
}

// تصعيد لسه مفتوح وعدّى ميعاده (أو يوم من غير ميعاد) ومحدش من المديرين اتبلّغ بيه: نبلّغهم مرة واحدة
export function overdueAlert(e, old = {}, now = new Date()) {
  if (e.status === 'resolved' || old.overdueNotified) return false;
  const due = Date.parse(e.dueAt || old.dueAt || ''), born = Date.parse(e.createdAt || old.createdAt || old.firstSeen || '');
  return Number.isFinite(due) ? due < +now : Number.isFinite(born) && +now - born > 864e5;
}

// سؤال جديد فوق القديم: العدد والتاريخ يتحدثوا، والحالة (اتجاوب/اتجاهل) والرد يفضلوا
export function mergeQuestion(old, q) {
  if (!old) return { ...q, status: 'open' };
  const status = old.status === 'ignored' && q.count > (old.count || 0) + 2 ? 'open' : old.status || 'open';
  return { ...old, ...q, status, answer: old.answer || null, answeredBy: old.answeredBy || null };
}

// ───── قرارات المدير ← طابور للجسر ─────
export function actionFor(kind, input = {}) {
  if (kind === 'answer') {
    const question = clip(input.question, 160), answer = clip(input.answer, 1200);
    if (!question || !answer) throw new Error('اكتب السؤال والرد.');
    const category = CATEGORIES.includes(input.category) ? input.category : 'custom';
    return { kind: 'knowledge', payload: { questionId: safeId(input.id), category, question_ar: question, answer_ar: answer } };
  }
  if (kind === 'coupon') {
    const id = safeId(input.id);
    if (!id) throw new Error('الكوبون مش معروف.');
    const decision = input.decision === 'approve' ? 'approve' : input.decision === 'reject' ? 'reject' : null;
    if (!decision) throw new Error('اختار موافقة أو رفض.');
    const reason = clip(input.reason, 300);
    if (decision === 'reject' && !reason) throw new Error('اكتب سبب الرفض في سطر.');
    return { kind: 'coupon', payload: { proposalId: id, decision, reason: reason || null } };
  }
  if (kind === 'resolve') {
    const id = safeId(input.id);
    if (!id) throw new Error('التصعيد مش معروف.');
    return { kind: 'resolve', payload: { escalationId: id, note: clip(input.note, 500) || null } };
  }
  throw new Error('طلب مش معروف.');
}

// نتيجة تنفيذ الجسر ← تحديث المستند المرتبط
export function applyResult(action, ok) {
  const p = action.payload || {};
  if (action.kind === 'knowledge' && p.questionId) return { coll: 'questions', id: p.questionId, data: ok ? { status: 'answered' } : { status: 'open', answerError: true } };
  if (action.kind === 'coupon') return { coll: 'coupons', id: p.proposalId, data: ok ? { status: p.decision === 'approve' ? 'approved' : 'rejected', pending: null } : { pending: null, decisionError: true } };
  if (action.kind === 'resolve') return { coll: 'escalations', id: p.escalationId, data: ok ? { status: 'resolved' } : { resolveError: true } };
  return null;
}

// مقارنة مفتاح الجسر من غير تسريب التوقيت
export function sameKey(a, b, timingSafeEqual) {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length > 20 && x.length === y.length && timingSafeEqual(x, y);
}
