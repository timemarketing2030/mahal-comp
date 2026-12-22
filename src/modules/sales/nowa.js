// ترجيع عميل اتعلّم «📵 مفيهوش واتساب» بالغلط: للموظف (من الشريط بعد الضغطة، ومن المهام، ومن «تقريري») وللمدير (من «اتصال فقط»).
// قواعد تطبيق المبيعات مابتخليش الموظف يمسح تواصل أو يعدّله، فالترجيع بيتسجّل تواصل st:'undo' وفيه replaces، والاتنين بيتشالوا من الأعداد (undone).
import { addDays } from './manage-model.js';

export const NOTE = 'الرقم مفيهوش واتساب';
const CUST = ['new', 'talked', 'interested', 'later', 'noanswer', 'sold', 'notint', 'wrong', 'dnc', 'recent'];
const pick = (o, keys) => o ? Object.fromEntries(keys.map(k => [k, o[k] ?? null])) : null;
// حالة العميل قبل الضغطة: بتتحفظ مع التواصل عشان الترجيع يرجّعها بالظبط
export const before = ({ cust, cart, sat, lead }) => ({ cust: pick(cust, ['st', 'next', 'lc', 'ln']), cart: pick(cart, ['st', 'next', 'lc', 'ln']), sat: pick(sat, ['status', 'due', 'doneAt']), lead: pick(lead, ['status', 'lastNote', 'lastAt', 'until']) });

// من غير واجهة ولا Firebase. c: تواصل «مفيهوش واتساب»، والباقي المستندات زي ما هي دلوقتي. بيرجّع التعديلات المطلوبة بس.
export function restorePlan(c, { cust, carts = [], fus = [], lead, talks = [], plan }, { today, satExpire = 7 }) {
  const out = [], was = c.prev || {}, kind = c.cart ? 'cart' : c.followup ? 'sat' : c.lead ? 'lead' : 'cust';
  if (cust?.st === 'nowa') {
    const last = talks.filter(t => t.id !== c.id && CUST.includes(t.st) && String(t.when || t.day || '') <= String(c.when || c.day || '')).sort((a, b) => String(b.when || b.day).localeCompare(String(a.when || a.day)))[0];
    const u = was.cust && was.cust.st !== 'nowa' ? { ...was.cust } : last ? { st: last.st, next: last.next || null, lc: last.day || null, ln: String(last.note || '').slice(0, 120) } : { st: 'new', next: null, lc: null, ln: '' };
    // كان في خطة يوم والنهارده لسه مالوش خطة: بيدخلها كمتابعة مستحقة
    if (kind === 'cust' && !plan) u.next = today;
    out.push(['customers', cust.id, u]);
  }
  if (kind === 'cust' && plan) {
    const ids = plan.ids || [];
    out.push(['plans', plan.id, { ids: ids.includes(c.p) ? ids : [c.p, ...ids], done: (plan.done || []).filter(x => x !== c.p) }]);
  }
  for (const k of carts.filter(k => k.st === 'nowa' && k.outcome === 'open')) out.push(['carts', k.id, k.id === c.cart && was.cart && was.cart.st !== 'nowa' ? { ...was.cart } : { st: 'new', next: '', lc: '', ln: '' }]);
  for (const f of fus.filter(f => ['nowa', 'call'].includes(f.status))) {
    const due = String(f.due || '');
    out.push(['followups', f.id, { status: 'open', doneAt: null, ...(due < addDays(-satExpire, today) ? { due: today } : {}) }]); // معاده فات وهو متشال: يبقى النهارده عشان مايتقفلش
  }
  if (lead && lead.status === 'closed' && lead.lastNote === NOTE) out.push(['leads', lead.id, { status: 'open', lastNote: was.lead?.lastNote || '', lastAt: was.lead?.lastAt || null, ...(String(lead.until || '') < today ? { until: today } : {}) }]);
  return out;
}

// admin: المدير بيعدّل التواصل نفسه؛ الموظف بيسجّل تواصل ترجيع بيلغيه
export async function restoreNowa(R, c, { today, satExpire, admin = false }) {
  const { F, db } = R, rep = c.rep, own = F.where('rep', '==', rep), p = F.where('p', '==', c.p);
  const [cust, carts, fus, lead, talks, plan] = await Promise.all([
    R.one('customers', c.p).catch(() => null), R.list('carts', own, p), R.list('followups', own, p),
    c.lead ? R.one('leads', c.lead) : null, R.list('contacts', own, p), R.one('plans', `${rep}__${today}`).catch(() => null)]);
  if (talks.some(t => t.st === 'undo' && (t.replaces === c.id || t.id === c.id))) return; // اترجّع قبل كده (من جهاز تاني)
  const b = F.writeBatch(db), at = new Date().toISOString();
  for (const [col, id, u] of restorePlan(c, { cust: cust && cust.rep === rep ? cust : null, carts, fus, lead, talks, plan }, { today, satExpire })) b.update(F.doc(db, col, id), u);
  if (admin) b.update(F.doc(db, 'contacts', c.id), { st: 'undo', undoneAt: at, undoneBy: R.email || '' });
  else b.set(F.doc(F.collection(db, 'contacts')), { p: c.p, n: c.n || '', c: c.c || '', rep, repName: c.repName || '', at: F.serverTimestamp(), when: at, day: today, st: 'undo', order: '', verified: false, next: '', note: 'رجع للمهام: «مفيهوش واتساب» كانت بالغلط', hasProof: false, replaces: c.id });
  await b.commit();
  // التواصل اتعدّ في رقم اليوم، فبيتشال منه
  if (c.day) F.setDoc(F.doc(db, 'stats', `${rep}__${c.day}`), { rep, day: c.day, contacts: F.increment(-1), [c.cart ? 'carts' : c.followup ? 'sat' : c.lead ? 'follow' : 'cust']: F.increment(-1) }, { merge: true }).catch(() => {});
}
