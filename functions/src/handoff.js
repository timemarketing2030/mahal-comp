// تحويل طلب من قايمة الإصدار لخدمة العملاء ورجوعه: مهمة عاجلة في «مهامي» (tasks) فيها رسالة العميل ولينك الطلب في سلة.
// طول ما المهمة مفتوحة الطلب مايتصدرش. لما تخلص الطلب بيرجع للقايمة وبيتفحص من سلة من الأول وياخد دوره عادي.
import { addressIncomplete } from './normalize/salla.js';

export const HANDOFFS = {
  transfer: { label: 'تأكيد تحويل بنكي', todo: 'اطلب من العميل صورة إيصال التحويل. لما توصل دوس «تم» واكتب في الملاحظة إن الإيصال وصل. الطلب بيتصدر بعد ما المالك يأكد إن الفلوس وصلت.' },
  teamTransfer: { label: 'تأكيد تحويل طلب عمله الفريق', todo: 'لو متأكد إن التحويل وصل دوس «متأكد»: الطلب بيروح للإصدار على طول. لو مش متأكد دوس «محتاج تأكيد المالك»: الطلب بيرجع للتجهيز ومعاه رسالة المالك جاهزة.' },
  address: { label: 'عنوان ناقص', todo: 'خد العنوان الوطني المختصر من العميل، افتح الطلب في سلة وعدّل عنوان التوصيل واحفظ، وبعدين دوس «تم».' },
  delivery: { label: 'عنوان التوصيل', todo: 'الطلب متسجل «استلام من الفرع». لو العميل عايزه يتشحن: افتح الطلب في سلة، اختار «شحن وتوصيل»، واكتب العنوان الوطني المختصر وشركة الشحن وسعر الشحن اللي العميل دفعه، واحفظ، وبعدين دوس «تم».' },
  gift: { label: 'بيانات الإهداء', todo: 'خد من العميل اسم المُهدى إليه ورقمه وعبارة الكرت، وعدّلهم في سلة، وبعدين دوس «تم».' },
  support: { label: 'متابعة طلب', todo: 'تابع مع العميل، وبعدين دوس «تم».' },
};
// قرار اللي عمل الطلب بتحويل بنكي: متأكد إنه وصل، أو محتاج المالك يأكده
export const DECISIONS = ['sure', 'owner'];
export const kindOf = k => (Object.hasOwn(HANDOFFS, k) ? k : 'support');
// الأنواع اللي «تم» فيها معناها إن العنوان في سلة بقى سليم
export const ADDRESS_KINDS = ['address', 'delivery'];

const ms = v => (v?.toMillis ? v.toMillis() : v ? new Date(v).getTime() : 0) || 0;
const iso = v => (ms(v) ? new Date(ms(v)).toISOString() : null);
// مهام التحويل ← لكل طلب: المفتوحة (لو فيه) والأنواع اللي خلصت
export function handoffMap(tasks) {
  const out = new Map();
  for (const t of [...(tasks || [])].sort((a, b) => ms(a.at) - ms(b.at))) {
    if (t.ref?.kind !== 'handoff' || !t.ref.order) continue;
    const key = String(t.ref.order), x = out.get(key) || { open: null, done: {} };
    const v = { id: t.id, kind: kindOf(t.ref.what), label: HANDOFFS[kindOf(t.ref.what)].label, assigneeName: t.assigneeName || t.assignee || '', at: iso(t.at), doneAt: iso(t.doneAt), note: t.note || '', ...(t.handoff?.decision ? { decision: t.handoff.decision } : {}) };
    if (!t.done) x.open ||= v; else if (!t.cancelled) x.done[v.kind] = v;
    out.set(key, x);
  }
  return out;
}
// اللي بيظهر في كارت الطلب
export function handoffView(x) {
  if (!x) return null;
  if (x.open) return { ...x.open, status: 'open' };
  const last = Object.values(x.done).sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt)))[0];
  return last ? { ...last, status: 'done' } : null;
}

// العنوان الحقيقي في سلة دلوقتي (الطلب + شحناته)، أو سبب إنه لسه مش جاهز. null = سليم.
export function addressProblem(order, shipments) {
  const list = (Array.isArray(shipments) ? shipments : []).filter(s => s?.type !== 'return');
  if (order?.features?.pickable || order?.delivery_method === 'pickup' || list.some(s => s.type === 'pickup')) return 'الطلب لسه «استلام من الفرع» في سلة. اختار «شحن وتوصيل» واكتب العنوان واحفظ';
  const to = list.find(s => s.ship_to)?.ship_to || order?.shipping?.address || order?.ship_to;
  if (!to || !Object.keys(to).length || addressIncomplete(order || {}, to)) return 'العنوان لسه ناقص في سلة. كمّل العنوان الوطني المختصر أو الحي والشارع واحفظ';
  return null;
}
// علامات العنوان المتخزنة عندنا ممكن تكون قديمة بعد ما الطلب اتعدّل في سلة
export const dropAddressFlags = flags => String(flags || '').replace(/عنوان ناقص|استلام (من )?(ال)?فرع/g, '').replace(/\s+/g, ' ').trim();

// عنوان موجود في شحنة الطلب بس ناقص (لو سلة مارجّعتش عنوان أصلًا مابنحكمش عليه من هنا)
export const liveIncomplete = shipments => {
  const to = (Array.isArray(shipments) ? shipments : []).find(s => s?.type !== 'return' && s?.ship_to)?.ship_to;
  return !!to && addressIncomplete({}, to);
};
// سلة أو شركة الشحن رفضت الإصدار قبل كده بسبب العنوان؟ (من سجل الطلب). since = وقت «تم» من خدمة العملاء: الرفض الأقدم منه اتحل
const GEO_FAIL = /(الكود الجغرافي|كود جغرافي|geo.?code|العنوان الوطني|short.?address|national.?address)/i, FAILED = /مطلوب|فشل|تعذر|تعذّر|خطأ|رفض|مرفوض|غير صحيح|error|failed|invalid|required/i;
export function addressRejected(histories, since = null) {
  return (histories || []).some(h => {
    const n = String(h?.note || h?.comment || '');
    if (!GEO_FAIL.test(n) || !FAILED.test(n)) return false;
    if (!since) return true;
    const d = String(h?.created_at?.date || h?.created_at || '').slice(0, 19).replace(' ', 'T');
    return ms(d && d + '+03:00') > ms(since);
  });
}

// مين يستلم ومين ياخد علم، من قواعد البراند. اللي اسمه مش في الفريق بيتساب، ولو مفيش مستلم محدد بنرجع لاختيار خدمة العملاء بالدور.
export function handoffPeople(members, rules = {}, fallback = []) {
  const lc = e => String(e || '').trim().toLowerCase();
  const pick = v => String(v || '').split(/[,\s،;]+/).map(lc).filter(Boolean).map(e => (members || []).find(m => lc(m.email) === e)).filter(Boolean);
  const to = pick(rules.handoffTo);
  return { agents: to.length ? to : fallback, watchers: pick(rules.handoffWatch).map(m => lc(m.email)) };
}
