// المساعد الذكي (Claude) جوه المنصة.
// بيفهم بيانات المنصة حسب صلاحية اللي بيكلمه، وبينزّل مهام للفريق ويبعت تنبيهات.
// أي حاجة بتكتب (مهمة، تنبيه، تعديل مهمة) مابتتنفذش لوحدها: بتتحفظ «مقترح» والشخص يأكّدها من الشات.
//
// مين يستخدمه: المالك ومدير النظام (كل حاجة)، مدير البراند (brands[b].manager، كل البراند ده)،
// ومدير القسم (دور manager في قسم، فريق القسم ده في البراند ده). الصلاحيات بالأدوار مش بالأسماء.

import { langOf, memberLang } from './lang.js';
import { defaultDue, dueRules, dayAdd } from './task-due.js';
import { followFor, onTeam, teamLeft } from './task-crew.js';
import Anthropic from '@anthropic-ai/sdk';
import { PRIVATE_MODULES, MANAGER_MODULES, ownerCan } from './roles.js';

export const DEFAULT_MODEL = 'claude-opus-5-5';
export const DEFAULT_GEMINI = 'gemini-3.8-flash';
// لو موديل Gemini الأساسي عليه ضغط: موديلات أخف من نفس المفتاح ومجانية (اللي مش موجود بيتعدّى)
export const GEMINI_BACKUPS = ['gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];
export const geminiBusy = e => [429, 500, 503, 504, 404].includes(e?.status) && !isBillingError(e);
const MAX_ROUNDS = 8;          // أقصى عدد لفّات أدوات في الرد الواحد
const MAX_RESULT = 14000;      // أقصى طول لنتيجة أداة (حروف)

// ───────── الصلاحيات ─────────
export const isBoss = m => !!(m?.isOwner || m?.isAdmin);
export const brandManagerOf = (m, b) => !!m?.brands?.[b]?.manager;
// «الأمين العام» (brands[b].secretary): متابعة وتوجيه واعتماد شغل كل فريق البراند، ومعاهم مدير البراند. بيانات الأقسام بأدواره فيها، والحسابات برّه
export const secretaryOf = (m, b) => !!b && m?.brands?.[b]?.secretary === true;
// اختيارات الأمين العام: مدير النظام يقدر يقفل أي واحدة منهم لكل براند (brands[b].secretaryOff = ['assign' | 'judge' | 'managers']). المتابعة والتذكير ثابتين
export const SECRETARY_OPTS = ['assign', 'judge', 'managers'];
export const secretaryCan = (m, b, what) => secretaryOf(m, b) && !(m.brands[b].secretaryOff || []).includes(what);
// بيقود شغل فريق البراند كله: مديره أو أمينه العام. what = الاختيار اللي لازم يكون مفتوح للأمين (من غيره: المتابعة بس)
export const headsTeam = (m, b, mod = null, what = null) => brandManagerOf(m, b) || ((what ? secretaryCan(m, b, what) : secretaryOf(m, b)) && !PRIVATE_MODULES.includes(mod));
// يعتمد شغل المهمة أو يرجّعها: مدير النظام، مدير البراند، مدير القسم، أو الأمين العام لو «يعتمد» مفتوحة له
export const canJudgeTask = (me, brandId, module) => isBoss(me) || headsTeam(me, brandId, module, 'judge') || me?.brands?.[brandId]?.modules?.[module] === 'manager';
export const managedModules = (m, b) => Object.entries(m?.brands?.[b]?.modules || {}).filter(([, r]) => r === 'manager').map(([x]) => x);

// يقدر يستخدم المساعد؟
export function canUseAssistant(m) {
  if (!m) return false;
  if (isBoss(m)) return true;
  return Object.keys(m.brands || {}).some(b => headsTeam(m, b) || managedModules(m, b).length > 0);
}

// يقدر يقرا بيانات القسم ده في البراند ده عن طريق المساعد؟ (مدير البراند بيقرا كل أقسام براندُه)
export { PRIVATE_MODULES };
export function canRead(m, brandId, moduleId) {
  if (isBoss(m)) return true;
  const B = m?.brands?.[brandId];
  if (!B) return false;
  // مدير البراند بيشوف أقسام البراند، ماعدا الحسابات: دي بدور صريح بس (قرار اسلام 2026-12-20)
  // ومالك البراند بيشوف حسابات براندُه، إلا لو مدير النظام قفلها
  if (B.manager && (!PRIVATE_MODULES.includes(moduleId) || ownerCan(m, brandId, 'accounting'))) return true;
  return !MANAGER_MODULES.includes(moduleId) && !!B.modules?.[moduleId];
}

// يقدر يوجّه (مهمة/تنبيه) للشخص ده؟ البراند لازم، والقسم اختياري.
// المدير: أي حد. مدير البراند: أي حد في البراند. مدير القسم: فريق القسم ده في البراند ده بس.
export function canDirect(me, target, brandId, moduleId) {
  if (!me || !target) return false;
  if (target.isOwner) return false; // المالك مراقب: محدش بيوجّهله مهام ولا تنبيهات من هنا
  // اللي مالوش دور في البراند (أو القسم) مايتوجّهلوش فيه، حتى من المدير
  if (brandId && !target.brands?.[brandId]) return false;
  if (brandId && moduleId && !target.brands[brandId].modules?.[moduleId]) return false;
  if (isBoss(me)) return true;
  if (!brandId) return false;
  // الأمين العام: لو «ينزّل مهام» مفتوحة له، ولمدير البراند نفسه لو «مدراء البراندات» مفتوحة كمان
  if (headsTeam(me, brandId, moduleId, 'assign') && (brandManagerOf(me, brandId) || !brandManagerOf(target, brandId) || secretaryCan(me, brandId, 'managers'))) return true;
  if (!moduleId || me.brands?.[brandId]?.modules?.[moduleId] !== 'manager') return false;
  return !!target.brands?.[brandId]?.modules?.[moduleId];
}

// الناس اللي يقدر يوجّهلهم في البراند/القسم ده
// مدير البراند (في أي براند): بيوصله «تذكير» مش مهمة، إلا من المالك ومدير النظام (2026-12-26). مدير القسم بياخد مهام عادي.
export const isBrandManager = m => Object.values(m?.brands || {}).some(b => b?.manager);

export function directable(me, members, brandId, moduleId) {
  return members.filter(t => t.email !== me.email && canDirect(me, t, brandId, moduleId));
}

// الفريق اللي يشوفه (للأداة team)
export function visibleTeam(me, members) {
  if (isBoss(me)) return members;
  const mine = Object.keys(me.brands || {});
  return members.filter(t => t.email === me.email || isBoss(t) || mine.some(b => {
    if (!t.brands?.[b]) return false;
    if (headsTeam(me, b)) return true;
    return managedModules(me, b).some(x => t.brands[b].modules?.[x]);
  }));
}

// التنبيه: { to:[emails] } | { all } | { admins } | { brandId, module? }
export function canNotify(me, target, members) {
  if (isBoss(me)) return true;
  if (target.all || target.admins) return false;
  if (target.to?.length) {
    const want = new Set(target.to.map(e => String(e).toLowerCase()));
    const ts = members.filter(x => want.has(x.email));
    if (ts.length !== want.size) return false;
    // لازم كل واحد يبقى في براند هو مديره أو فريق قسم هو مديره
    return ts.every(t => Object.keys(me.brands || {}).some(b => canDirect(me, t, b, null) || managedModules(me, b).some(x => canDirect(me, t, b, x))));
  }
  if (!target.brandId) return false;
  if (headsTeam(me, target.brandId, target.module)) return true;
  return !!target.module && me.brands?.[target.brandId]?.modules?.[target.module] === 'manager';
}

// ───────── الأدوات ─────────
const S = (props, req = []) => ({ type: 'object', properties: props, required: req, additionalProperties: false });
const str = d => ({ type: 'string', description: d });
const date = d => ({ type: 'string', description: d + ' (YYYY-MM-DD بتوقيت السعودية)' });

export const TOOLS = [
  { name: 'list_brands', description: 'البراندات اللي الشخص يشوفها: الاسم والمعرّف والعملة والأقسام المفعّلة ومنصات البيع المتوصلة.', input_schema: S({}) },
  { name: 'team', description: 'أعضاء الفريق اللي الشخص يشوفهم وأدوارهم في كل براند وقسم، وإيميلاتهم (للمهام والتنبيهات).', input_schema: S({ brandId: str('براند محدد (اختياري)') }) },
  { name: 'orders_summary', description: 'ملخص طلبات براند في فترة: العدد والمبيعات حسب اليوم والحالة والمنصة وأكتر المنتجات والمدن والكوبونات.', input_schema: S({ brandId: str('معرّف البراند'), from: date('من'), to: date('لحد') }, ['brandId', 'from', 'to']) },
  { name: 'recent_orders', description: 'آخر طلبات براند (رقم، حالة، إجمالي، منصة، مدينة، شحن، دفع). من غير بيانات تواصل العميل.', input_schema: S({ brandId: str('معرّف البراند'), status: str('حالة واحدة (اختياري): pending_payment,new,on_hold,preparing,shipped,delivered,completed,cancelled,refunded,failed'), limit: { type: 'integer', description: 'لحد 50' } }, ['brandId']) },
  { name: 'accounting_summary', description: 'صافي الربح لبراند في فترة (لحد 3 شهور): الإيراد والتكلفة والإعلانات والمصاريف والصافي.', input_schema: S({ brandId: str('معرّف البراند'), from: date('من'), to: date('لحد') }, ['brandId', 'from', 'to']) },
  { name: 'ads_summary', description: 'أداء الإعلانات لبراند في فترة: الصرف والعائد والطلبات حسب المنصة وأهم الحملات، ومقارنة بالفترة اللي قبلها.', input_schema: S({ brandId: str('معرّف البراند'), from: date('من'), to: date('لحد') }, ['brandId', 'from', 'to']) },
  { name: 'tasks_list', description: 'مهام الفريق اللي جوه صلاحيته (المفتوحة افتراضيًا).', input_schema: S({ brandId: str('اختياري'), assignee: str('إيميل (اختياري)'), includeDone: { type: 'boolean' } }) },
  { name: 'products_status', description: 'المنتجات ورحلة المنتج في براند: كام منتج في كل مرحلة ومين عليها، والمنتجات الواقفة بقالها أكتر من 3 أيام، والطلبات الجديدة المفتوحة، والمنتجات اللي نفدت.', input_schema: S({ brandId: str('معرّف البراند') }, ['brandId']) },
  { name: 'csbot_status', description: 'خدمة العملاء (مساعد الشات على المتجر): التصعيدات المفتوحة ومين ماسكها وأولويتها، والأسئلة اللي ماتجاوبتش، وآخر تقرير أسبوعي.', input_schema: S({ brandId: str('معرّف البراند') }, ['brandId']) },
  { name: 'sales_status', description: 'فريق المبيعات وخدمة العملاء: آخر تقرير يومي وأسبوعي (تواصل، سلات اترجعت، مبيعات الموظفين، رضا العملاء، الشكاوى) من تطبيق المبيعات.', input_schema: S({ brandId: str('معرّف البراند') }, ['brandId']) },
  { name: 'team_activity', description: 'مين من الفريق دخل المنصة في يوم معين وقعد قد إيه (للمديرين).', input_schema: S({ date: date('اليوم') }, ['date']) },
  {
    name: 'assign_tasks',
    description: 'ينزّل مهمة أو أكتر لأعضاء الفريق. مابيتنفذش غير لما الشخص يأكّد من الشات. وزّع على الناس حسب أدوارهم في القسم. كل مهمة لشخص واحد.',
    input_schema: S({
      tasks: { type: 'array', items: S({
        assignee: str('إيميل اللي هيعملها (من أداة team)'), title: str('عنوان قصير'), details: str('التفاصيل والمطلوب بالظبط'),
        brandId: str('البراند'), module: str('القسم (id) زي orders, sales, content, ads, products, fulfillment, accounting'),
        due: date('آخر ميعاد. لو مااتحددش بيتحسب من قواعد المواعيد حسب الأهمية'), priority: { type: 'string', enum: ['low', 'normal', 'high'] },
      }, ['assignee', 'title', 'brandId']) },
      notify: { type: 'boolean', description: 'يبعت تنبيه لكل واحد بمهمته (الافتراضي نعم)' },
    }, ['tasks']),
  },
  {
    name: 'send_notification',
    description: 'يبعت تنبيه (جرس المنصة + الموبايل). مابيتبعتش غير لما الشخص يأكّد. الهدف: to (إيميلات) أو brandId مع module اختياري (فريق براند/قسم) أو all أو admins (للمدير بس).',
    input_schema: S({
      title: str('العنوان'), body: str('النص'),
      to: { type: 'array', items: { type: 'string' } }, brandId: str('اختياري'), module: str('اختياري'),
      all: { type: 'boolean' }, admins: { type: 'boolean' },
    }, ['title']),
  },
  {
    name: 'update_task', description: 'يعدّل مهمة: يقفلها أو يلغيها أو يغيّر ميعادها أو اللي ماسكها. بيتأكد من الشخص الأول.',
    input_schema: S({ taskId: str('رقم المهمة'), done: { type: 'boolean' }, cancel: { type: 'boolean' }, due: date('ميعاد جديد'), assignee: str('إيميل جديد') }, ['taskId']),
  },
];
export const WRITE_TOOLS = new Set(['assign_tasks', 'send_notification', 'update_task']);

// ───────── تحقق من المدخلات ─────────
const reDate = /^\d{4}-\d{2}-\d{2}$/;
export function checkRange(from, to, maxDays) {
  if (!reDate.test(from || '') || !reDate.test(to || '') || to < from) throw new Error('الفترة غلط، لازم YYYY-MM-DD ومن قبل لحد.');
  if ((Date.parse(to) - Date.parse(from)) / 864e5 > maxDays) throw new Error(`أقصى فترة ${maxDays} يوم.`);
}

// الشغل اللي الملاحظة عليه: { id, label } جوه قسم في براند. المفتاح واحد لأي قسم عشان القسم يعرض ملاحظاته.
export function taskRef(r, brandId, module) {
  const id = String(r?.id || '').trim();
  if (!brandId || !module || !/^[\w.\-]{1,80}$/.test(id)) return null;
  return { id, label: String(r.label || id).trim().slice(0, 120), key: `${brandId}/${module}/${id}` };
}
// مين يشوف كل ملاحظات شغل معيّن: الإدارة ومدير البراند ومدير القسم. غيرهم بيشوف اللي منه أو ليه بس.
export const seesAllNotes = (me, brandId, module) => isBoss(me) || headsTeam(me, brandId, module) || me?.brands?.[brandId]?.modules?.[module] === 'manager';
// «متابع الفريق» (brands[b].follower): يشوف مهام فريق البراند ويفكّرهم بس. مابينزّلش ولا بيعتمد، والحسابات برّه
export const followsBrand = (me, brandId) => !!brandId && me?.brands?.[brandId]?.follower === true;
export const seesTeamTasks = (me, brandId, module) => seesAllNotes(me, brandId, module) || (followsBrand(me, brandId) && !PRIVATE_MODULES.includes(module));
// المتابع بيتابع اللي في مستواه وتحته بس: مهام مدير البراند والأمين العام ومدير النظام والمالك مابتظهرلوش ومابيفكّرهمش بيها
export const aboveFollower = (target, brandId) => isBoss(target) || brandManagerOf(target, brandId) || secretaryOf(target, brandId);
// نفس seesTeamTasks بس على مهمة بعينها: members لازمة للمتابع بس (needsMembers) عشان نعرف صاحب المهمة مين
export const needsMembers = me => Object.values(me?.brands || {}).some(b => b?.follower === true);
export const seesTask = (me, t, members = []) => !!t && (t.follow === me.email || onTeam(t, me.email) || seesAllNotes(me, t.brandId, t.module)
  || (seesTeamTasks(me, t.brandId, t.module) && !aboveFollower(members.find(m => m.email === t.assignee), t.brandId)));
export const notesFor = (me, brandId, module, tasks) => tasks.filter(t => seesAllNotes(me, brandId, module) || t.assignee === me.email || t.by === me.email);

// مراحل المهمة بالترتيب: [{ id, text, done }]. done = وقت ما خلصت، أو null
export const cleanSteps = l => (Array.isArray(l) ? l : []).map(x => String(x?.text ?? x ?? '').trim().slice(0, 140)).filter(Boolean).slice(0, 20).map((text, i) => ({ id: 's' + (i + 1), text, done: null }));
// مهمة فرعية جديدة: صاحب المهمة أو اللي نزّلها. by = اللي ضافها (وهو بس اللي يقدر يشيلها)
export function addStep(t, email, text) {
  if (!t || (t.assignee !== email && t.by !== email)) throw new Error('المهمة مش موجودة.');
  if (t.done || t.cancelled) throw new Error('المهمة اتقفلت. رجّعها مفتوحة الأول.');
  const l = t.steps || [], v = String(text || '').trim().slice(0, 140);
  if (!v) throw new Error('اكتب المهمة الفرعية.');
  if (l.length >= 20) throw new Error('أقصى حاجة 20 مهمة فرعية تحت المهمة.');
  return [...l, { id: 's' + (Math.max(0, ...l.map(s => +String(s.id).slice(1) || 0)) + 1), text: v, done: null, by: email }];
}
// المهام الفرعية للي بيعدّل المهمة وهو مش صاحبها ولا اللي نزّلها (مدير النظام أو قائد الفريق): بيعامل زي اللي نزّلها
export const asBy = (t, email, can) => can && t && t.assignee !== email && t.by !== email ? { ...t, by: email } : t;
export function dropStep(t, email, id) {
  if (!t || (t.assignee !== email && t.by !== email)) throw new Error('المهمة مش موجودة.');
  if (t.done || t.cancelled) throw new Error('المهمة اتقفلت. رجّعها مفتوحة الأول.');
  if (!(t.steps || []).some(s => s.id === id && (s.by === email || (t.assignee !== email && t.by === email)))) throw new Error('تقدر تشيل اللي إنت ضفته بس.');
  return t.steps.filter(s => s.id !== id);
}
// تعليم مرحلة: صاحب المهمة بس، والمهمة لسه مفتوحة. بيرجّع المراحل الجديدة أو يرمي السبب
export function markStep(t, email, id, done, now = new Date().toISOString()) {
  if (!t || t.assignee !== email) throw new Error('المهمة مش موجودة.');
  if (t.done || t.cancelled) throw new Error('المهمة اتقفلت. رجّعها مفتوحة الأول.');
  if (!(t.steps || []).some(s => s.id === id)) throw new Error('المرحلة دي مش موجودة.');
  return t.steps.map(s => s.id === id ? { ...s, done: done ? s.done || now : null } : s);
}
// تنبيه المهام الجديدة: اللي نزلتله كذا مهمة مع بعض بيوصله تنبيه واحد بيهم كلهم
export function newTaskNotices(tasks, ids, byName) {
  const groups = new Map();
  tasks.forEach((t, i) => { const k = t.ref ? 'r' + i : t.assignee; groups.set(k, [...(groups.get(k) || []), { ...t, id: ids[i] }]); });
  const lines = t => (t.steps || []).map((s, i) => `${i + 1}. ${s.text}`);
  return [...groups.values()].map(l => { const t = l[0], due = t.due && `آخر ميعاد: ${t.due}`; return l.length === 1
    ? { to: t.assignee, key: 'task:' + t.id, title: t.ref ? `📝 ملاحظة على ${t.ref.label}: ${t.title}` : `مهمة جديدة: ${t.title}`, body: [t.details, ...lines(t), due].filter(Boolean).join('\n'), brandId: t.brandId, link: '#/all/mytasks/task-' + t.id }
    : { to: t.assignee, key: 'task:' + t.id, title: `📋 ${l.length} مهام جديدة من ${byName}`, body: l.map(x => `• ${x.title}${x.due ? ` (لحد ${x.due})` : ''}`).join('\n'), brandId: l.every(x => x.brandId === t.brandId) ? t.brandId : null }; });
}

// تجهيز مهام assign_tasks: بيرجّع المهام النضيفة أو يرمي خطأ بالسبب
// general = workspace.taskRules: اللي من غير ميعاد بياخد ميعاده من القواعد حسب أهميته (task-due.js)
export function prepareTasks(me, members, brands, input, { general = null, today = null } = {}) {
  const day = today || new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
  const list = Array.isArray(input?.tasks) ? input.tasks.slice(0, 30) : [];
  if (!list.length) throw new Error('مفيش مهام.');
  const byEmail = new Map(members.map(m => [m.email, m]));
  return list.map((t, i) => {
    const email = String(t.assignee || '').trim().toLowerCase();
    const who = byEmail.get(email);
    if (!who) throw new Error(`المهمة ${i + 1}: ${email || 'من غير إيميل'} مش في الفريق.`);
    // من غير براند = مهمة عامة على مستوى المنصة: للمالك ومدير النظام بس
    const brand = t.brandId ? brands.find(b => b.id === t.brandId) : (isBoss(me) ? { id: null, name: '' } : null);
    if (!brand) throw new Error(t.brandId ? `المهمة ${i + 1}: البراند ${t.brandId} مش موجود.` : `المهمة ${i + 1}: اختار البراند.`);
    const module = brand.id && t.module ? String(t.module) : null;
    if (!canDirect(me, who, brand.id, module)) throw new Error(`المهمة ${i + 1}: مالكش صلاحية تنزّل مهام لـ ${who.name || email}${module ? ` في قسم ${module}` : ''} في ${brand.name}.`);
    // ملاحظة مربوطة بشغل معيّن (منتج، قطعة محتوى…): بتروح لأي حد ليه دور في القسم، حتى مدير البراند
    const ref = taskRef(t.ref, brand.id, module);
    if (t.ref && !ref) throw new Error(`المهمة ${i + 1}: الملاحظة لازم تتربط بقسم وبشغل معروف.`);
    // المالك ومدير النظام والأمين العام ينزّلوا مهام لمدير البراند عادي (طلب اسلام 2026-12-26)، وغيرهم بيبعتله تذكير
    if (isBrandManager(who) && !ref && !isBoss(me) && !secretaryCan(me, brand.id, 'managers')) throw new Error(`${who.name || email} مدير براند: ابعتله تذكير (send_notification) مش مهمة.`);
    if (!String(t.title || '').trim()) throw new Error(`المهمة ${i + 1} من غير عنوان.`);
    if (t.due && !reDate.test(t.due)) throw new Error(`المهمة ${i + 1}: الميعاد لازم YYYY-MM-DD.`);
    const priority = ['low', 'high'].includes(t.priority) ? t.priority : 'normal';
    const steps = cleanSteps(t.steps);
    // «يتابعها مدير القسم» (task-crew.js)
    const fol = t.follow === true ? followFor(members, { by: me.email, assignee: email, brandId: brand.id, module }) : null;
    if (t.follow === true && !fol) throw new Error(`المهمة ${i + 1}: مفيش مدير غيرك يتابعها في القسم ده. شيل علامة المتابعة.`);
    return {
      assignee: email, assigneeName: who.name || email, title: String(t.title).trim().slice(0, 140), details: String(t.details || '').slice(0, 1500),
      brandId: brand.id, brandName: brand.name || null, module, due: t.due || defaultDue(dueRules(general, brand.taskRules), priority, day), ...(!t.due || t.dueAuto === true ? { dueAuto: true } : {}), priority,
      ...(ref ? { ref } : {}), ...(steps.length ? { steps } : {}), ...(fol ? { follow: fol.email, followName: fol.name } : {}),
    };
  });
}

export function notifyTarget(input) {
  if (input.all) return { all: true };
  if (input.admins) return { admins: true };
  if (Array.isArray(input.to) && input.to.length) return { to: input.to.map(e => String(e).trim().toLowerCase()).filter(Boolean).slice(0, 50) };
  if (input.brandId) return { brandId: String(input.brandId), ...(input.module ? { module: String(input.module) } : {}) };
  throw new Error('حدد مين يستلم: to أو brandId أو all أو admins.');
}

// ───────── تجميع الطلبات (orders_summary) ─────────
const DEAD = new Set(['cancelled', 'refunded', 'failed', 'pending_payment']);
const r2 = n => Math.round(n * 100) / 100;
export function ordersDigest(orders, tz = 'Asia/Riyadh') {
  const day = iso => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(iso));
  const inc = (o, k, v = 1) => { o[k] = r2((o[k] || 0) + v); };
  const byStatus = {}, byChannel = {}, byDay = {}, products = {}, cities = {}, coupons = {};
  let count = 0, sales = 0;
  for (const o of orders) {
    inc(byStatus, o.status || 'unknown');
    if (DEAD.has(o.status)) continue;
    count++; sales += +o.total || 0;
    inc(byChannel, o.channel || '—', +o.total || 0);
    if (o.createdAt) { const d = byDay[day(o.createdAt)] ||= { orders: 0, sales: 0 }; d.orders++; d.sales = r2(d.sales + (+o.total || 0)); }
    for (const it of o.items || []) { const p = products[it.name || it.sku || '؟'] ||= { qty: 0, sales: 0 }; p.qty += +it.qty || 0; p.sales = r2(p.sales + (+it.total || 0)); }
    if (o.customer?.city) inc(cities, o.customer.city);
    for (const c of o.coupons || []) inc(coupons, c);
  }
  const top = (o, n, key) => Object.entries(o).sort((a, b) => (key ? b[1][key] - a[1][key] : b[1] - a[1])).slice(0, n);
  return {
    orders: count, sales: r2(sales), avgOrder: count ? r2(sales / count) : 0, allIncludingCancelled: orders.length,
    byStatus, byChannel, byDay, topProducts: Object.fromEntries(top(products, 15, 'sales')),
    topCities: Object.fromEntries(top(cities, 10)), coupons: Object.fromEntries(top(coupons, 10)),
  };
}

// ───────── رسالة النظام ─────────
const dayMs = 864e5;
const ageDays = (iso, now) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? Math.floor((now - t) / dayMs) : null; };

// ملخص رحلة المنتج للمساعد (من غير تكاليف)
export function productsDigest(cfg, items, requests, { where, since, now = Date.now() }) {
  const live = items.filter(i => !i.deleted);
  const byStage = {}, stuck = [];
  for (const it of live) {
    const w = where(cfg, it);
    byStage[w.label] = (byStage[w.label] || 0) + 1;
    const d = ageDays(since(it), now);
    if (w.steps.length && d != null && d >= 3) stuck.push({ name: it.name || it.sku || it.id, sku: it.sku || undefined, where: w.label, days: d });
  }
  const openReq = requests.filter(r => !r.closed);
  return {
    products: live.length,
    byStage: Object.entries(byStage).sort((a, b) => b[1] - a[1]).map(([stage, count]) => ({ stage, count })).slice(0, 25),
    stuck: stuck.sort((a, b) => b.days - a.days).slice(0, 20), stuckCount: stuck.length,
    openRequests: openReq.length,
    requests: openReq.slice(0, 15).map(r => ({ name: r.name || r.code || r.id, where: where(cfg, r).label, days: ageDays(since(r), now) })),
    outOfStock: live.filter(i => i.status !== 'journey' && i.qty != null && +i.qty <= 0).map(i => i.name || i.sku).slice(0, 30),
  };
}

// ملخص مساعد الشات (خدمة العملاء) للمساعد: من غير أرقام أو إيميلات عملاء
const PII = s => String(s || '').replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[إيميل]').replace(/\+?\d[\d\s-]{7,}\d/g, '[رقم]');
export function csbotDigest(escalations, questions, report, now = Date.now()) {
  const es = escalations.map(e => ({ reason: e.reasonLabel || e.reason || 'محتاج رد', priority: e.priority || 2, status: e.status,
    with: e.assigneeName || e.assignee || null, ageHours: Number.isFinite(Date.parse(e.createdAt)) ? Math.round((now - Date.parse(e.createdAt)) / 36e5) : null,
    overdue: Number.isFinite(Date.parse(e.dueAt)) ? Date.parse(e.dueAt) < now : false, summary: PII(e.summary).slice(0, 300) || null }))
    .sort((a, b) => (b.overdue - a.overdue) || (b.priority - a.priority) || ((b.ageHours || 0) - (a.ageHours || 0)));
  const qs = questions.sort((a, b) => (b.count || 0) - (a.count || 0));
  return {
    openEscalations: es.length, overdue: es.filter(e => e.overdue).length, unassigned: es.filter(e => !e.with).length, escalations: es.slice(0, 25),
    openQuestions: qs.length, topQuestions: qs.slice(0, 12).map(q => ({ question: PII(q.question), times: q.count || 1, category: q.category })),
    lastWeek: report ? { week: report.week, totals: report.totals, topQuestions: report.topQuestions, objections: report.objections, requestedProducts: report.requestedProducts } : null,
  };
}

export function systemPrompt({ me, brands, today, modules, rules = '' }) {
  const role = me.isOwner ? 'المالك' : me.isAdmin ? 'مدير النظام' : 'مدير';
  const scopes = isBoss(me) ? 'كل البراندات وكل الأقسام وكل الفريق.' : Object.entries(me.brands || {}).map(([b, x]) => {
    const name = brands.find(y => y.id === b)?.name || b;
    if (x.manager) return `مدير براند ${name} (كل أقسامه وفريقه)`;
    const mg = managedModules(me, b);
    return mg.length ? `مدير ${mg.join('، ')} في ${name}` : null;
  }).filter(Boolean).join('. ');
  return [
    'إنت «مساعد Mahal Comp»، مساعد ذكي جوه منصة Mahal Comp لإدارة شغل البراندات (متاجر إلكترونية): الطلبات، المبيعات وخدمة العملاء، التجهيز والشحن، المنتجات، المحتوى، الإعلانات، والحسابات.',
    langOf(memberLang(me, brands)).ai + ' باختصار وفي الصميم، والأرقام بالأرقام الإنجليزي. استخدم الأدوات تجيب البيانات الحقيقية قبل ما تجاوب، وماتألّفش أرقام. لو الأداة رجّعت خطأ صلاحية قول كده ببساطة.',
    'المهام والتنبيهات: لما الشخص يطلب تنزّل مهام أو توزّعها، شوف الفريق بأداة team واختار الناس حسب أدوارهم في القسم، وقسّم الشغل بالعدل، واكتب لكل واحد مهمة واضحة بمطلوب وميعاد. أدوات الكتابة (assign_tasks, send_notification, update_task) بتتعرض على الشخص يأكّدها، فبعد ما تستخدمها قوله باختصار إيه اللي اتجهّز وإنه يضغط «نفّذ».',
    'المالك مراقب: ماتنزّلوش مهام. مدير البراند (👑) مابياخدش مهام، ابعتله تذكير بـ send_notification. مدير القسم والموظفين بياخدوا مهام عادي.',
    'التنبيه «عن طريقك» يعني إنت تصيغه وتبعته بعد تأكيده. ماتبعتش حاجة محدش طلبها.',
    `أقسام المنصة: ${modules}.`,
    `النهارده ${today} (بتوقيت السعودية).`,
    `اللي بيكلمك: ${me.name || me.email} (${me.email})، ${role}. صلاحيته: ${scopes}`,
    ...(String(rules).trim() ? ['', 'تعليمات الإدارة الثابتة (التزم بيها دايمًا، إلا لو بتخالف الصلاحيات):', String(rules).trim().slice(0, 6000)] : []),
  ].join('\n');
}

// ───────── الحلقة ─────────
// deps.runTool(name, input) → نتيجة (أي شكل) أو يرمي Error. deps.propose(name, input) → { id, summary } لأدوات الكتابة.
export async function runTurn({ apiKey, model = DEFAULT_MODEL, system, messages, deps, effort = 'medium', client = new Anthropic({ apiKey, maxRetries: 2, timeout: 240e3 }) }) {
  const proposals = [];
  const usage = { input: 0, output: 0, cacheRead: 0 };
  let text = '';
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const res = await client.beta.messages.create({
      model, max_tokens: 16000, system, tools: TOOLS, messages,
      thinking: { type: 'adaptive' }, output_config: { effort },
      cache_control: { type: 'ephemeral' },
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    });
    usage.input += res.usage?.input_tokens || 0; usage.output += res.usage?.output_tokens || 0; usage.cacheRead += res.usage?.cache_read_input_tokens || 0;
    messages.push({ role: 'assistant', content: res.content });
    const said = res.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    if (said) text = text ? text + '\n\n' + said : said;
    if (res.stop_reason === 'refusal') { text ||= 'معلش، مقدرش أساعد في الطلب ده.'; break; }
    if (res.stop_reason === 'pause_turn') continue;
    if (res.stop_reason !== 'tool_use') break;
    const calls = res.content.filter(b => b.type === 'tool_use');
    const results = await Promise.all(calls.map(async c => {
      try {
        if (WRITE_TOOLS.has(c.name)) {
          const p = await deps.propose(c.name, c.input || {});
          proposals.push(p);
          return { type: 'tool_result', tool_use_id: c.id, content: `اتجهّز ومستني تأكيد الشخص (رقم ${p.id}): ${p.summary}` };
        }
        const out = await deps.runTool(c.name, c.input || {});
        const s = JSON.stringify(out);
        return { type: 'tool_result', tool_use_id: c.id, content: s.length > MAX_RESULT ? s.slice(0, MAX_RESULT) + ' …(اتقص)' : s };
      } catch (e) {
        return { type: 'tool_result', tool_use_id: c.id, is_error: true, content: String(e.message || e).slice(0, 500) };
      }
    }));
    messages.push({ role: 'user', content: results });
  }
  return { text: text || '…', proposals, usage };
}

// ───────── اختيار المحرك ─────────
// Gemini للخفيف (الافتراضي لو مفتاحه موجود)، وClaude للتقيل: لو الشخص اختار «تقيل»، أو الطلب فيه توزيع/تحليل/خطة، أو طويل.
const HEAVY = /وز[ّ]?ع|حل[ّ]?ل|تحليل|قارن|مقارن|خط[ةه]|تقرير|استراتيج|توق[ّ]?ع|ميزاني|ليه .*(قل|نزل|وقع|زاد)/;
export function pickEngine({ text = '', heavy = false, keys = {}, defaultEngine = 'gemini' }) {
  const has = e => !!keys[e];
  if (!has('claude') && !has('gemini') && !has('backup')) return null;
  // الخفيف: المزوّد الاحتياطي (Groq) أساسي لو مفتاحه موجود، وبعده Gemini. التقيل: Claude.
  const want = heavy || HEAVY.test(text) || text.length > 500 ? 'claude' : (defaultEngine === 'claude' ? 'claude' : 'light');
  if (want === 'claude' && has('claude')) return 'claude';
  return ['backup', 'gemini', 'claude'].find(has);
}

// المحادثة الواحدة ممكن تمشي على المحركين: كل محرك ليه سجله الخام، واللي فاته من الرسايل بيتضاف له نص بس قبل الرسالة الجديدة.
// view: [{role: 'user'|'assistant', text}] · synced: عدد عناصر view اللي في سجل المحرك ده بالفعل
export function bridgeClaude(messages, view, synced) {
  for (const v of view.slice(synced)) pushText(messages, v.role === 'user' ? 'user' : 'assistant', v.text);
  return messages;
}
export function bridgeGemini(contents, view, synced) {
  for (const v of view.slice(synced)) {
    const role = v.role === 'user' ? 'user' : 'model', last = contents[contents.length - 1];
    if (last?.role === role) last.parts.push({ text: String(v.text || '') }); else contents.push({ role, parts: [{ text: String(v.text || '') }] });
  }
  return contents;
}
export function pushText(messages, role, text) {
  const last = messages[messages.length - 1], block = { type: 'text', text: String(text || '…') };
  if (last?.role === role) last.content = [...(Array.isArray(last.content) ? last.content : [{ type: 'text', text: String(last.content) }]), block];
  else messages.push({ role, content: [block] });
  return messages;
}

// ───────── Gemini ─────────
// JSON Schema بتاع الأدوات ← الشكل اللي Gemini بيقبله (من غير additionalProperties)
export function geminiSchema(x) {
  if (Array.isArray(x)) return x.map(geminiSchema);
  if (!x || typeof x !== 'object') return x;
  const out = {};
  for (const [k, v] of Object.entries(x)) if (k !== 'additionalProperties') out[k] = geminiSchema(v);
  return out;
}
export const GEMINI_TOOLS = [{ functionDeclarations: TOOLS.map(t => ({ name: t.name, description: t.description,
  ...(Object.keys(t.input_schema.properties || {}).length ? { parameters: geminiSchema(t.input_schema) } : {}) })) }];

const urlFor = m => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:generateContent`;
export class GeminiError extends Error { constructor(status, msg) { super(msg); this.status = status; } }

// طلب Gemini بمهلة (من غير مهلة كان بيعلّق لحد 9 دقايق) وإعادة محاولة لو جوجل عليها ضغط (503/500)
export async function geminiPost(url, apiKey, body, { fetchImpl = fetch, timeoutMs = 60e3, tries = 3, wait = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  for (let i = 1; ; i++) {
    let r, j;
    try {
      r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
      j = await r.json().catch(() => ({}));
    } catch (e) {
      if (e?.name !== 'TimeoutError' && e?.name !== 'AbortError') throw e;
      throw new GeminiError(504, 'Gemini اتأخر في الرد.');
    }
    if (r.ok) return j;
    const err = new GeminiError(r.status, j?.error?.message || `Gemini ${r.status}`);
    if (!(r.status === 503 || r.status === 500) || i >= tries) throw err;
    await wait(1500 * i);
  }
}

export async function runTurnGemini({ apiKey, model = DEFAULT_GEMINI, system, contents, deps, fetchImpl = fetch, gopts = {} }) {
  const proposals = [], usage = { input: 0, output: 0 };
  let text = '';
  const models = [model, ...GEMINI_BACKUPS.filter(m => m !== model)];
  let mi = 0;
  for (let round = 0; round < MAX_ROUNDS; round++) {
    let j;
    for (;;) {
      try { j = await geminiPost(urlFor(models[mi]), apiKey, { systemInstruction: { parts: [{ text: system }] }, contents, tools: GEMINI_TOOLS }, { fetchImpl, ...gopts }); break; }
      // بنبدّل الموديل في أول جولة بس (بعدها السجل فيه توقيعات تفكير خاصة بالموديل الأول)
      catch (e) { if (round === 0 && mi < models.length - 1 && geminiBusy(e)) { mi++; continue; } throw e; }
    }
    usage.input += j.usageMetadata?.promptTokenCount || 0; usage.output += (j.usageMetadata?.candidatesTokenCount || 0) + (j.usageMetadata?.thoughtsTokenCount || 0);
    const cand = j.candidates?.[0];
    if (!cand?.content?.parts?.length) { text ||= cand?.finishReason === 'SAFETY' ? 'معلش، مقدرش أساعد في الطلب ده.' : '…'; break; }
    // الرد بيتحفظ زي ما هو (فيه thoughtSignature اللي لازم يرجع مع نتايج الأدوات)
    contents.push({ role: 'model', parts: cand.content.parts });
    const said = cand.content.parts.filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
    if (said) text = text ? text + '\n\n' + said : said;
    const calls = cand.content.parts.filter(p => p.functionCall);
    if (!calls.length) break;
    const parts = await Promise.all(calls.map(async ({ functionCall: c }) => {
      let response;
      try {
        if (WRITE_TOOLS.has(c.name)) {
          const p = await deps.propose(c.name, c.args || {});
          proposals.push(p);
          response = { result: `اتجهّز ومستني تأكيد الشخص (رقم ${p.id}): ${p.summary}` };
        } else {
          const out = await deps.runTool(c.name, c.args || {});
          const s = JSON.stringify(out);
          response = { result: s.length > MAX_RESULT ? s.slice(0, MAX_RESULT) + ' …(اتقص)' : out };
        }
      } catch (e) { response = { error: String(e.message || e).slice(0, 500) }; }
      return { functionResponse: { ...(c.id ? { id: c.id } : {}), name: c.name, response } };
    }));
    contents.push({ role: 'user', parts });
  }
  return { text: text || '…', proposals, usage, model: models[mi] };
}

// طلب واحد من غير أدوات (صياغة نص مثلاً): Gemini لو مفتاحه موجود، وإلا Claude. بيرجّع النص بس.
export async function aiOnce({ cfg, system, prompt, fetchImpl = fetch }) {
  if (cfg.gemini?.apiKey) {
    try {
      const m0 = cfg.gemini.model || DEFAULT_GEMINI, models = [m0, ...GEMINI_BACKUPS.filter(m => m !== m0)];
      let j;
      for (let i = 0; ; i++) {
        try { j = await geminiPost(urlFor(models[i]), cfg.gemini.apiKey, { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: prompt }] }] }, { fetchImpl }); break; }
        catch (e) { if (i < models.length - 1 && geminiBusy(e)) continue; throw e; }
      }
      const t = (j.candidates?.[0]?.content?.parts || []).filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
      if (t) return t;
      if (!cfg.claude?.apiKey) throw new GeminiError(500, 'Gemini مارجّعش نص.');
    } catch (e) { if (!cfg.claude?.apiKey) throw e; }
  }
  if (!cfg.claude?.apiKey) throw new Error('المساعد لسه مش متفعّل: مدير النظام يحط مفتاح Gemini أو Claude من الإدارة.');
  const client = new Anthropic({ apiKey: cfg.claude.apiKey, maxRetries: 2, timeout: 120e3 });
  const res = await client.messages.create({ model: cfg.claude.model || DEFAULT_MODEL, max_tokens: 4000, system, messages: [{ role: 'user', content: prompt }] });
  return res.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
}

// ───────── متابعة المهام المتأخرة (كل يوم الصبح) ─────────
// صاحب المهمة: تفكير كل يوم (النهارده ميعادها، أو متأخرة). اللي نزّلها: مرة واحدة أول ما تتأخر.
// remindOf(t) = تذكير قبل الميعاد بكام يوم (0 = لأ)
export function taskFollowups(tasks, today, remindOf = () => 0) {
  const out = [], mark = [];
  for (const t of tasks) {
    if (t.done || t.cancelled || !t.assignee || !/^\d{4}-\d{2}-\d{2}$/.test(t.due || '')) continue;
    if (t.due === today) out.push({ to: [t.assignee, ...teamLeft(t).map(p => p.email)], key: `taskdue:${t.id}`, title: `⏰ النهارده آخر ميعاد: ${t.title}`, body: t.details || '', id: t.id });
    else if (t.due > today) {
      const n = remindOf(t);
      if (n > 0 && dayAdd(today, n) === t.due) out.push({ to: [t.assignee, ...teamLeft(t).map(p => p.email)], key: `taskdue:${t.id}`, title: `📅 ${n === 1 ? 'بكرة' : n === 2 ? 'بعد يومين' : `بعد ${n} يوم`} آخر ميعاد: ${t.title}`, body: 'لو محتاج وقت زيادة اطلبه من دلوقتي من زرار «📅 محتاج وقت» في صفحتي.', id: t.id });
    } else {
      const late = Math.round((Date.parse(today) - Date.parse(t.due)) / dayMs);
      out.push({ to: [t.assignee, ...teamLeft(t).map(p => p.email)], key: `taskdue:${t.id}`, title: `⚠️ مهمة متأخرة ${late} يوم: ${t.title}`, body: `كان ميعادها ${t.due}. لو خلصت دوس «✓ خلصت» في صفحتي.`, id: t.id });
      if (!t.overdueNotified && t.by && t.by !== 'system' && t.by !== t.assignee) {
        out.push({ to: [...new Set([t.by, t.follow].filter(Boolean))], key: `taskoverdue:${t.id}`, title: `⚠️ ${t.assigneeName || t.assignee} اتأخر في: ${t.title}`, body: `كان ميعادها ${t.due} ولسه ماخلصتش.`, id: t.id, boss: true });
        mark.push(t.id);
      }
    }
  }
  return { notes: out, mark };
}

// ───────── ملخص الصبح لكل مدير ─────────
// stats[brandId] = { name, orders?, sales?, currency, escalations?, overdueEscalations?, stuck?, questions? }
export function morningBrief(me, brands, stats, tasks, today) {
  if (!canUseAssistant(me)) return null;
  const lines = [];
  for (const b of brands) {
    if (!isBoss(me) && !me.brands?.[b.id]) continue;
    const s = stats[b.id]; if (!s) continue;
    const part = [];
    if (s.orders != null && ['orders', 'accounting', 'fulfillment'].some(m => canRead(me, b.id, m))) part.push(`امبارح ${s.orders} طلب بـ ${Math.round(s.sales).toLocaleString('en-US')} ${s.currency === 'SAR' ? 'ر.س' : s.currency}`);
    if (s.escalations && ['csbot', 'sales'].some(m => canRead(me, b.id, m))) part.push(`${s.escalations} تصعيد مفتوح${s.overdueEscalations ? ` (${s.overdueEscalations} متأخر)` : ''}`);
    if (s.stuck && canRead(me, b.id, 'products')) part.push(`${s.stuck} منتج واقف أكتر من 3 أيام`);
    if (part.length) lines.push(`• ${s.name}: ${part.join('، ')}`);
  }
  const mine = tasks.filter(t => !t.done && !t.cancelled && /^\d{4}-\d{2}-\d{2}$/.test(t.due || '') && t.due < today)
    .filter(t => t.by === me.email || isBoss(me) || headsTeam(me, t.brandId, t.module) || (t.module && me.brands?.[t.brandId]?.modules?.[t.module] === 'manager'));
  if (mine.length) lines.push(`• مهام متأخرة عند فريقك: ${mine.length} (${[...new Set(mine.map(t => t.assigneeName || t.assignee))].slice(0, 4).join('، ')})`);
  if (!lines.length) return null;
  return { title: '☀️ ملخص الصبح', body: lines.join('\n') };
}

// مفتاح Gemini: القديم AIza…، والجديد من aistudio (مايو 2026) «مفتاح تفويض» بيبدأ بـ AQ. وفيه نقطة.
export const geminiKeyShape = k => /^[\w.-]{30,200}$/.test(String(k || ''));
// تجربة المفتاح على نفس الـ endpoint اللي المساعد بيستخدمه (x-goog-api-key). خطأ شبكة = throw (مانرفضش المفتاح بسببه).
export async function testGeminiKey(apiKey, fetchImpl = fetch) {
  const r = await fetchImpl('https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', { headers: { 'x-goog-api-key': apiKey } });
  if (r.ok) return { ok: true };
  let msg = `HTTP ${r.status}`;
  try { const j = await r.json(); msg = [j?.error?.status, j?.error?.message].filter(Boolean).join(': ').slice(0, 200) || msg; } catch {}
  if (r.status === 400 || r.status === 401 || r.status === 403) return { ok: false, status: r.status, error: msg };
  throw new Error(msg);
}

// رسالة الخطأ للمستخدم بالعربي (مفيش نص إنجليزي خام من جوجل أو Anthropic)
export const isBillingError = e => e?.status === 402 || /prepayment|billing|credit balance|insufficient.?(funds|quota)/i.test(String(e?.message || ''));
export function engineErrorText(engine, e) {
  const who = engine === 'claude' ? 'Claude' : 'Gemini';
  if (isBillingError(e)) return engine === 'gemini'
    ? 'رصيد Gemini خلص: المفتاح متاخد من مشروع عليه فوترة مدفوعة مقدّمًا ورصيدها صفر. يا تشحن رصيد من aistudio.google.com ← Billing، يا مدير النظام يحط مفتاح من مشروع من غير فوترة عشان يرجع للخطة المجانية.'
    : 'رصيد Claude خلص. مدير النظام يشحن الرصيد من console.anthropic.com ← Billing.';
  if (e?.status === 401 || e?.status === 403) return `مفتاح ${who} مش شغال. مدير النظام يحط مفتاح جديد من الإدارة.`;
  if (e?.status === 429) return engine === 'gemini' ? 'الحد المجاني بتاع Gemini خلص للنهارده (أو ضغط لحظي). جرّب بعد شوية أو علّم «تقيل» عشان يروح لـ Claude.' : 'ضغط كتير على Claude. جرّب بعد دقيقة.';
  if (e?.status === 504) return `${who} اتأخر في الرد. جرّب تاني بعد شوية أو علّم «تقيل».`;
  if (e?.status >= 500) return `${who} عليه ضغط أو واقع من عندهم دلوقتي. جرّب بعد دقيقة.`;
  return `المساعد مارَدّش (${who}${e?.status ? '، كود ' + e.status : ''}). جرّب تاني، ولو اتكرر بلّغ مدير النظام.`;
}

// ───────── مزوّد احتياطي تالت (واجهة OpenAI): Groq أو OpenRouter أو OpenAI ─────────
export const BACKUP_PROVIDERS = {
  groq: { label: 'Groq', base: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', keyRe: /^gsk_[\w-]{20,200}$/ },
  openrouter: { label: 'OpenRouter', base: 'https://openrouter.ai/api/v1', model: 'openrouter/free', keyRe: /^sk-or-[\w-]{20,200}$/ },
  openai: { label: 'OpenAI', base: 'https://api.openai.com/v1', model: 'gpt-5-mini', keyRe: /^sk-[\w-]{20,300}$/ },
};
export const OPENAI_TOOLS = TOOLS.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));

// المحادثة اللي فاتت نص بس (من view)، وبعدين لفّات الأدوات زي Gemini
export async function runTurnOpenAI({ provider, apiKey, model, system, view = [], userText, deps, dialect = '', fetchImpl = fetch, timeoutMs = 60e3 }) {
  const P = BACKUP_PROVIDERS[provider];
  if (!P) throw new GeminiError(400, 'مزوّد مش معروف.');
  const messages = [{ role: 'system', content: system },
    ...view.slice(-20).map(v => ({ role: v.role === 'user' ? 'user' : 'assistant', content: String(v.text || '…') })),
    { role: 'user', content: userText },
    // الموديلات المفتوحة بتنسى اللهجة لو التعليمات في الأول بس: تذكير قصير بعد رسالة الشخص
    { role: 'system', content: (langOf(dialect) || langOf('eg')).aiShort + ' من غير عناوين أو جداول، وماتكتبش معرّفات داخلية زي brandId.' }];
  const proposals = [], usage = { input: 0, output: 0 };
  let text = '';
  for (let round = 0; round < MAX_ROUNDS; round++) {
    let r, j;
    try {
      r = await fetchImpl(P.base + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + apiKey },
        body: JSON.stringify({ model: model || P.model, messages, tools: OPENAI_TOOLS }), signal: AbortSignal.timeout(timeoutMs) });
      j = await r.json().catch(() => ({}));
    } catch (e) {
      if (e?.name === 'TimeoutError' || e?.name === 'AbortError') throw new GeminiError(504, `${P.label} اتأخر في الرد.`);
      throw e;
    }
    if (!r.ok) throw new GeminiError(r.status, j?.error?.message || `${P.label} ${r.status}`);
    usage.input += j.usage?.prompt_tokens || 0; usage.output += j.usage?.completion_tokens || 0;
    const m = j.choices?.[0]?.message;
    if (!m) break;
    messages.push({ role: 'assistant', content: m.content || '', ...(m.tool_calls?.length ? { tool_calls: m.tool_calls } : {}) });
    if (m.content?.trim()) text = text ? text + '\n\n' + m.content.trim() : m.content.trim();
    if (!m.tool_calls?.length) break;
    for (const c of m.tool_calls) {
      let out, args = {};
      try { args = JSON.parse(c.function?.arguments || '{}'); } catch {}
      try {
        if (WRITE_TOOLS.has(c.function.name)) {
          const p = await deps.propose(c.function.name, args);
          proposals.push(p);
          out = `اتجهّز ومستني تأكيد الشخص (رقم ${p.id}): ${p.summary}`;
        } else {
          const s = JSON.stringify(await deps.runTool(c.function.name, args));
          out = s.length > MAX_RESULT ? s.slice(0, MAX_RESULT) + ' …(اتقص)' : s;
        }
      } catch (e) { out = 'خطأ: ' + String(e.message || e).slice(0, 500); }
      messages.push({ role: 'tool', tool_call_id: c.id, content: typeof out === 'string' ? out : JSON.stringify(out) });
    }
  }
  return { text: text || '…', proposals, usage };
}
