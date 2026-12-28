// قواعد كروت وشاشات موظف المبيعات (من غير واجهة): أولوية السلة، المواعيد، كود الخصم، فلاتر المتابعات، والتعديل على التقرير.
// نفس أرقام وكلام تطبيق المبيعات القديم بالظبط، ومتجربة في functions/test/sales-rep.test.js.
import { ymd, addDays, fmtDur } from './manage-model.js';
import { curSign } from '../../core/currency.js';
import { storeName } from '../../core/store-name.js';

const num = v => Math.round(+v || 0).toLocaleString('en');
export const daysBetween = (from, to = ymd()) => Math.max(0, Math.round((Date.parse(String(to).slice(0, 10)) - Date.parse(String(from).slice(0, 10))) / 864e5));
// العميل أو السلة لسه باسم الموظف؟ (ممكن يتنقل لزميل بعد ما اتبعتله)
export const ownedBy = (doc, em) => !!doc && doc.rep === em;
export const slaHours = team => Math.max(1, +team?.cartSla || 2);
export const initials = n => (String(n || '').trim() || '؟').split(/\s+/).map(w => w[0]).slice(0, 2).join('');

// السلة الأكبر والأحدث أقرب للبيع
export function cartScore(k, now = Date.now()) { const age = (now - Date.parse(k.created || 0)) / 36e5; return (+k.total || 0) * (age < 24 ? 1.6 : age < 48 ? 1.15 : age < 72 ? 0.8 : 0.5); }
export const byPriority = (a, now = Date.now()) => a.slice().sort((x, y) => cartScore(y, now) - cartScore(x, now));
export const cartNew = k => !k.st || k.st === 'new';
export const cartDeadline = (k, team) => Date.parse(k.created) + slaHours(team) * 36e5;
export const cartLate = (k, team, today = ymd(), now = Date.now()) => k.outcome === 'open' && (cartNew(k) ? cartDeadline(k, team) < now : !!k.next && k.next < today);
export const cartTodo = (k, today = ymd()) => k.outcome === 'open' && (cartNew(k) || (!!k.next && k.next <= today));
export const cartAge = (iso, now = Date.now()) => 'من ' + fmtDur(Math.max(0, now - Date.parse(iso)));

// سطور المواعيد على كارت السلة: [درجة اللون, الكلام]
export function cartLines(k, team, today = ymd(), now = Date.now()) {
  const out = [], end = team?.shiftEnd || '17:00', sla = slaHours(team);
  if (k.outcome === 'open' && !cartNew(k) && k.next) out.push(k.next < today ? ['bad', `⏰ معاد المتابعة كان ${k.next} — متأخر ${daysBetween(k.next, today)} يوم`] : k.next === today ? ['warn', `⏰ متابعة النهارده قبل الساعة ${end}`] : ['', `⏰ المتابعة الجاية ${k.next}`]);
  if (k.outcome === 'open' && cartNew(k) && k.created) {
    const dl = cartDeadline(k, team), left = dl - now;
    out.push(left < 0 ? ['bad', `⏰ متأخر ${fmtDur(left)} — كان لازم يتكلم خلال ${sla} ساعة من ترك السلة`]
      : [left < 36e5 ? 'warn' : '', `⏰ لازم يتكلم خلال ${fmtDur(left)} (قبل ${new Date(dl).toLocaleTimeString('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' })})`]);
  } else if (k.firstContact && k.created) {
    const fc = Date.parse(k.firstContact), late = fc > cartDeadline(k, team);
    out.push([late ? 'note late' : 'note', `اتكلم بعد ${fmtDur(fc - Date.parse(k.created))} من ترك السلة — ${late ? 'متأخر' : 'في المعاد ✓'}`]);
  }
  return out;
}

// كود الخصم اللي سلة بعتته لوحدها مع السلة المتروكة
export function couponInfo(c, now = Date.now()) {
  if (!c?.code) return null;
  const exp = c.exp ? Date.parse(String(c.exp).replace(' ', 'T') + (/[zZ]|[+-]\d\d:\d\d$/.test(c.exp) ? '' : '+03:00')) || 0 : 0, left = exp ? exp - now : 1;
  return { code: String(c.code), live: left > 0, exp,
    what: ([c.pct ? `خصم ${c.pct}%` : '', c.ship ? 'شحن مجاني' : ''].filter(Boolean).join(' + ') || 'كود خصم') + (c.min ? ` للطلب فوق ${num(c.min)} ${curSign()}` : ''),
    note: left <= 0 ? 'الكود خلص — ممكن تطلب له كود جديد من الإدارة' : exp ? `ينتهي ${new Date(exp).toLocaleString('ar-EG-u-nu-latn', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' })} (فاضل ${fmtDur(left)}) — لو حابب ابعتهوله` : 'لو حابب ابعتهوله' };
}

// ───── متابعاتي ─────
export const leadLeft = (l, today = ymd()) => Math.round((Date.parse(l.until) - Date.parse(today)) / 864e5);
export const leadExpired = (L, today = ymd()) => L.filter(l => l.status === 'open' && l.until < today);
export function leadBoard(L, today = ymd()) {
  const m30 = addDays(-30, today), day = v => String(v || '').slice(0, 10);
  const open = L.filter(l => l.status === 'open' && l.until >= today).sort((a, b) => a.until.localeCompare(b.until)), need = L.filter(l => l.status === 'needproof');
  const won = L.filter(l => l.status === 'won' && day(l.wonAt) >= m30).sort((a, b) => String(b.wonAt).localeCompare(String(a.wonAt)));
  const lost = L.filter(l => (['lost', 'noreply', 'closed'].includes(l.status) && day(l.closedAt) >= m30) || (l.status === 'open' && l.until < today));
  const lists = { all: open, need, last: open.filter(l => leadLeft(l, today) <= 0), interested: open.filter(l => l.lastSt === 'interested'), later: open.filter(l => l.lastSt === 'later'),
    talked: open.filter(l => !l.lastSt || l.lastSt === 'talked'), today: open.filter(l => day(l.lastAt) === today) };
  return { open, need, won, lists, revenue: won.reduce((a, l) => a + (+l.value || 0), 0), conv: won.length + lost.length ? Math.round(100 * won.length / (won.length + lost.length)) : 0 };
}
export const LEAD_F = [['all', 'الكل'], ['need', 'محتاجين إثبات'], ['last', 'آخر يوم'], ['interested', 'مهتم'], ['later', 'يتواصل لاحقاً'], ['talked', 'تواصلت معاه'], ['today', 'كلّمته النهارده']];
export function findLeads(L, q) { q = String(q || '').trim(); if (!q) return L; const d = q.replace(/\D/g, ''); return L.filter(l => (l.n || '').includes(q) || (d.length >= 3 && String(l.p).includes(d))); }

const CHECK = { other_customer: '⚠️ رقم الطلب لعميل تاني', before_contact: '⚠️ الطلب اتعمل قبل التواصل', too_late: '⚠️ اشترى بعد فترة المتابعة', claimed: '⚠️ الطلب محسوب لموظف تاني', no_contact: '⚠️ مفيش تواصل مسجّل قبله' };
export function checkState(x, now = Date.now()) {
  if (x.check && x.check !== 'ok') return ['due', CHECK[x.check] || '⚠️ فيه ملاحظة'];
  if (x.verified) return ['ok', `اتأكد من ${storeName()} ✓`];
  const t = Date.parse(x.wonAt || '') || 0;
  return t && now - t > 3 * 864e5 ? ['due', `⚠️ الرقم مش لاقيينه في ${storeName()}`] : ['', 'مستني تأكيد ' + storeName()];
}

// ───── تقريري ─────
// «رد بعدين؟ عدّل»: اللي لسه ما اتقفلش وخلال 3 أيام
// و«مش مهتم/رقم غلط/لا تتواصل» كمان، عشان لو اتختارت بالغلط العميل مايضيعش
export const canRedo = (r, today = ymd()) => ['noanswer', 'talked', 'later', 'interested', 'notint', 'wrong', 'dnc'].includes(r.st) && String(r.day || '') >= addDays(-3, today);

// الردود المحوّلة (آخر 7 أيام) لكل موظف
export const repliesByRep = (L, reps) => reps.map(([e, n]) => { const m = L.filter(r => r.to === e); return { e, n, all: m.length, open: m.filter(r => r.status === 'open').length, done: m.filter(r => r.status === 'done').length }; });

// قواعد النظام المكتوبة: الأرقام من إعدادات الفريق
export function rulesText(team) {
  const lead = Math.max(1, +(team.leadDays || 3));
  return [
    ['👥 العملاء القدام', `${+team.quota || 30} عميل في اليوم لكل موظف سيلز — ثابتين، السلات والرضا بييجوا زيادة. اللي اتكلم بيتابَع من «متابعاتي» بس، ومايرجعش للقائمة غير بعد 3 شهور من آخر كلام. الترتيب: المتأجل من امبارح، بعده اللي عدّى عليه 3 شهور، بعده الجداد (الأهم الأول).`],
    ['🛒 السلات المتروكة', `من ${+(team.cartMin ?? 100)} ${curSign()} وطالع بس، بتتوزع على موظفين السيلز حسب الحمل. السلة بتتحسب للموظف لو كلّم العميل قبل الطلب وخلال ${lead * 24} ساعة، غير كده «اشترى لوحده».`],
    ['⭐ رضا العملاء', `بعد وصول الطلب بس. بيروح للموظف اللي باع، وغير كده للي عنده أقل. حد يومي ${+(team.satDaily || 10)} لكل موظف، واللي يعدّي عليه ${+(team.satExpire || 7)} أيام بيتقفل.`],
    ['🔁 المتابعات', `أي عميل اتكلّم بيفضل في متابعات الموظف ${lead} أيام، ولو اشترى خلالها البيعة له.`],
    ['💰 البيعة', 'بتتحسب مرة واحدة: رقم طلب كتبه الموظف واتأكد، أو سلة كلّمها واشترى بعدها، أو متابعة السيستم لقى طلبها، أو طلب الإدارة سجّلته باسمه.'],
    ['📵 مفيش واتساب', 'الرقم بيروح لقايمة «اتصال فقط» عند الإدارة ومابيرجعش للفريق.'],
    ['🔔 الإشعارات', 'سلة جديدة، رضا جديد، وتنبيه الإدارة — لكل موظف فعّل الإشعارات.']];
}

// رقم الجوال زي ما بيتلصق من الواتساب ← رقم دولي
export const normP = v => { let d = String(v || '').replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (d.startsWith('05')) d = '966' + d.slice(1); else if (d.startsWith('5') && d.length === 9) d = '966' + d; return d; };
