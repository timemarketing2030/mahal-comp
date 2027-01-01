// سيرفر المنصة بيقرا قاعدة تطبيق المبيعات (Firebase تاني) لوحده، من غير ما حد يفتح المتصفح:
// نسب بيع السيلز للحسابات، وتقارير الفريق (اللي ما بدأش، آخر اليوم، الأسبوع).
// salesReader قراية بس. الكتابة الوحيدة في sales-write.js (سحب سلة) عن طريق salesFs، ومقفولة لحد ما البراند يفعّل serverSync.
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { cleanNo } from './order-no.js';
import { SSO_APPS } from './sso.js';
import { hashPhone } from './normalize/order.js';

const NAME = 'sales-read';
export const salesFs = () => getFirestore(getApps().find(a => a.name === NAME) || initializeApp({ projectId: SSO_APPS.sales.projectId }, NAME));
// بيانات المبيعات جوه المنصة (modules.sales.native): brands/<b>/m/sales/… بنفس شكل القاعدة القديمة، فالسحب والتقارير زي ما هي
export const nativeFs = (db, WS, brandId) => { const base = db.doc(`${WS}/brands/${brandId}/m/sales`);
  return { collection: c => base.collection(c), batch: () => db.batch(), runTransaction: f => db.runTransaction(f) }; };
// بياناته في المنصة: مالوش تطبيق مبيعات قديم مربوط، أو اتنقل (native). نفس salesNative في src/core/remote.js
export const salesNative = S => !!S && !!(S.native || !S.legacyUrl);
export const salesOn = S => !!S?.enabled;
// متجر البراند اللي المبيعات بتتسحب منه (sales-sync.js لسلة، sales-woo.js لووكومرس)
export const salesSource = brand => ['salla', 'woocommerce'].find(t => (brand?.channels || []).some(c => c.type === t && ['live', 'on'].includes(c.status))) || null;
// السحب من السيرفر: البراند اللي بدأ على المنصة ومتجره متوصل شغال من غير تفعيل (مفيش تطبيق قديم يتعارض معاه)، والباقي حسب الإعداد
export const syncMode = brand => { const S = brand?.modules?.sales || {};
  if (S.serverSync !== undefined || S.legacyUrl) return S.serverSync;
  return !!salesSource(brand); };
export function salesReader(fs = salesFs()) {
  return {
    // where: [حقل، علامة، قيمة]
    async list(col, ...where) { let q = fs.collection(col); for (const w of where) q = q.where(...w); return (await q.get()).docs.map(d => ({ id: d.id, ...d.data() })); },
    async one(col, id) { const s = await fs.collection(col).doc(id).get(); return s.exists ? { id: s.id, ...s.data() } : null; },
  };
}
export const readError = e => e?.code === 7 || /PERMISSION_DENIED|insufficient permissions/i.test(e?.message || '')
  ? 'سيرفر المنصة لسه مالوش صلاحية كفاية على قاعدة تطبيق المبيعات (IAM في مشروعها).' : String(e?.message || e).slice(0, 200);

// ───── نسب بيع السيلز ─────
// الطلبات اللي الموظفين علّموها «اشترى» برقم الطلب (followups src=rep) ← صفوف التسجيل في الحسابات
export const attrRows = fus => fus.map(f => ({ order: String(f.order || f.id.replace(/^r/, '')), by: f.soldBy || f.rep, at: f.orderAt || null, phone: f.p || '' })).filter(r => r.order && r.by);
// «سجّل طلب لموظف» من الإدارة (leads src=admin) بعد ما اتأكد من المتجر: قرار الإدارة، فبيغلب اللي قبله (بييجي في الآخر)
export const adminRows = leads => leads.filter(l => l.status === 'won' && l.verified && l.order && l.rep).map(l => ({ order: String(l.order), by: l.rep, at: l.orderDate || null, phone: l.p || '' }));
// إشعار «طلب شراء خارجي» (src/modules/sales/ext-order.js): صاحب الطلب بس يبلّغ المديرين، والمدير بس يبلّغ صاحبه بعد ما يرد. null = مايتبعتش
export function extNotice(action, q, { email, role }) {
  if (!q || q.src !== 'request') return null;
  const what = `طلب ${q.reqOrder}${q.n ? ' · ' + q.n : ''}${q.value ? ' · ' + q.value : ''}`;
  if (action === 'extAsk') return q.status === 'asked' && q.rep === email ? { title: `➕ ${q.repName || 'موظف'} طلب إضافة طلب شراء خارجي`, body: `${what}${q.how ? ' · ' + q.how : ''}` } : null;
  if (role !== 'manager' || !['approved', 'declined'].includes(q.status)) return null;
  return q.status === 'approved' ? { to: q.rep, title: '✅ المدير وافق على طلب الشراء الخارجي', body: what } : { to: q.rep, title: '↩️ طلب الشراء الخارجي اترفض', body: `${what}${q.reply ? ' · ' + q.reply : ''}` };
}
export const cleanAttr = rows => (Array.isArray(rows) ? rows : [])
  .map(r => ({ order: cleanNo(r?.order).slice(0, 40), by: String(r?.by || '').trim().toLowerCase().slice(0, 120), at: /^\d{4}-\d{2}-\d{2}$/.test(r?.at || '') ? r.at : null, phone: String(r?.phone || '').replace(/\D/g, '').slice(0, 16) }))
  .filter(r => /^(?=.*\d)[\w.-]{3,}$/.test(r.order) && r.by.includes('@'));

// بيسجل الطلبات والكوبونات باسم الموظف في حسابات البراند (المنصة، مش تطبيق المبيعات). بيكتب اللي اتغيّر بس.
export async function recordAttr(db, WS, brandId, rows) {
  const clean = cleanAttr(rows), col = db.collection(`${WS}/brands/${brandId}/m/accounting/attrib`);
  const [mem, cur, ev] = await Promise.all([db.collection(`${WS}/members`).get(), col.get(),
    db.collection(`${WS}/events`).where('type', '==', 'salla_coupon').where('brandId', '==', brandId).get().catch(() => ({ docs: [] }))]);
  const names = Object.fromEntries(mem.docs.map(d => [d.id, d.data().name || d.id])), have = new Map(cur.docs.map(d => [d.id, d.data()]));
  const want = new Map();
  // رقم العميل مابيتخزنش، بس بصمته (نفس اللي في الطلب الموحّد) عشان نتأكد إن الطلب لنفس العميل اللي اتواصلنا معاه
  for (const r of clean) want.set('o_' + r.order, { by: r.by, name: names[r.by] || r.by, via: 'sold', orderAt: r.at, phoneHash: r.phone ? await hashPhone(r.phone) : null });
  // كوبونات الموظفين من سجل الحركات (اللي اتعملت قبل التسجيل ده)
  let coupons = 0;
  for (const d of ev.docs) {
    const e = d.data(), code = String(e.text || '').match(/كوبون\s+(\S+)\s+\(/)?.[1];
    if (!code || !e.by) continue;
    want.set('c_' + code.toUpperCase().replace(/[^\w-]/g, '').slice(0, 60), { by: e.by, name: names[e.by] || e.by, via: 'coupon' });
    coupons++;
  }
  const changed = [...want].filter(([id, v]) => { const h = have.get(id); return !h || Object.keys(v).some(k => (h[k] ?? null) !== (v[k] ?? null)); });
  for (let i = 0; i < changed.length; i += 400) {
    const batch = db.batch();
    for (const [id, v] of changed.slice(i, i + 400)) batch.set(col.doc(id), { ...v, at: new Date() }, { merge: true });
    await batch.commit();
  }
  return { orders: clean.length, coupons, changed: changed.length };
}

// ───── أرقام التقارير: نفس حسبة __dayReport و __weekReport في تطبيق المبيعات ─────
const riyadh = d => new Date(new Date(d).getTime() + 3 * 36e5).toISOString().slice(0, 10);
export const dStr = d => !d ? '' : typeof d === 'string' ? (d.length > 10 ? riyadh(d) : d) : d.toDate ? riyadh(d.toDate()) : riyadh(d);
const addDays = (n, from) => new Date(Date.parse(from + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const n = v => +v || 0;

// «مفيهوش واتساب» اللي اترجّع (st: 'undo') مابيتعدّش، لا هو ولا سطر الترجيع (نفس undone في manage-model.js)
const undone = L => { const back = new Set(L.filter(c => c.st === 'undo').map(c => c.replaces)); return L.filter(c => c.st !== 'undo' && !back.has(c.id)); };
export function dayNumbers({ team = {}, contacts = [], sends = [], leads = [], cartsWon = [], plans = [] }, today) {
  contacts = undone(contacts);
  const cw = cartsWon.filter(k => dStr(k.wonAt) === today);
  const reps = Object.entries(team.reps || {}).map(([e, name]) => {
    const c = contacts.filter(x => x.rep === e), s = sends.filter(x => x.rep === e), p = plans.find(x => x.rep === e && x.byRep), sold = c.filter(x => x.st === 'sold'), ld = leads.filter(l => l.rep === e);
    return { name, plan: p ? `${(p.done || []).length}/${(p.ids || []).length}` : 'ما فتحش', contacts: c.length, carts: c.filter(x => x.cart).length, sat: c.filter(x => x.followup).length,
      opened: s.length, noReport: s.filter(x => !x.logged).length, sold: sold.length, soldValue: sold.reduce((a, x) => a + n(x.value), 0),
      leadsWon: ld.filter(l => l.status === 'won' && dStr(l.wonAt) === today).length, openLeads: ld.filter(l => l.status === 'open').length, needProof: ld.filter(l => l.status === 'needproof').length,
      cartsWon: cw.filter(k => k.wonCheck === 'rep' && k.wonBy === e).length };
  });
  return { date: today, reps, cartsWonToday: cw.length, cartsWonByReps: cw.filter(k => k.wonCheck === 'rep').length, cartsWonAlone: cw.filter(k => k.wonCheck === 'self').length };
}

// البيعات المؤكدة لموظف: كل طلب مرة واحدة (تواصل اتأكد، سلة كلّمها واشترى، متابعة السيستم لقى طلبها)
function salesOf({ contacts, cartsWon, leadsWon }, e, inR) {
  const M = new Map(), add = (order, value) => { if (!M.has(String(order))) M.set(String(order), n(value)); };
  contacts.filter(x => x.rep === e && x.st === 'sold' && x.verified && x.order && inR(x.day)).forEach(x => M.set(String(x.order), n(x.value)));
  cartsWon.filter(k => k.rep === e && k.wonCheck === 'rep' && k.wonBy === e && inR(k.wonAt)).forEach(k => add(k.wonOrder, k.wonValue));
  leadsWon.filter(l => l.rep === e && l.order && inR(l.wonAt || l.verifiedAt || l.orderDate)).forEach(l => add(l.order, l.value));
  return { count: M.size, value: Math.round([...M.values()].reduce((a, v) => a + v, 0)) };
}
// تواصل وبيعات كل موظف في فترة (لوحة المالك): [[إيميل، { talk, sale }]]
export async function repCounts(R, from, to) {
  const [all, cartsWon, leadsWon] = await Promise.all([R.list('contacts', ['day', '>=', from], ['day', '<=', to]), R.list('carts', ['outcome', '==', 'won']), R.list('leads', ['status', '==', 'won'])]);
  const contacts = undone(all), inR = d => { const x = dStr(d); return x >= from && x <= to; };
  return [...new Set([...contacts, ...cartsWon, ...leadsWon].map(x => x.rep).filter(Boolean))].map(e => [e, { talk: contacts.filter(x => x.rep === e).length, sale: salesOf({ contacts, cartsWon, leadsWon }, e, inR).count }]);
}
export function weekNumbers({ team = {}, contacts = [], cartsWon = [], leadsWon = [], fusDone = [] }, today) {
  contacts = undone(contacts);
  const from = addDays(-6, today), inR = d => { const x = dStr(d); return x >= from && x <= today; };
  const kw = cartsWon.filter(k => inR(k.wonAt)), by = kw.filter(k => k.wonCheck === 'rep'), alone = kw.filter(k => k.wonCheck === 'self'), val = a => Math.round(a.reduce((x, k) => x + n(k.wonValue), 0));
  const reps = Object.entries(team.reps || {}).map(([e, name]) => {
    const c = contacts.filter(x => x.rep === e && inR(x.day)), sat = fusDone.filter(f => f.rep === e && inR(f.doneAt) && f.rating), S = salesOf({ contacts, cartsWon, leadsWon }, e, inR);
    return { name, activeDays: new Set(c.map(x => x.day)).size, contacts: c.length, cust: c.filter(x => !x.cart && !x.followup && !x.lead).length, carts: c.filter(x => x.cart).length,
      sat: c.filter(x => x.followup).length, follow: c.filter(x => x.lead).length, noWhatsapp: c.filter(x => x.st === 'nowa').length, orders: S.count, salesValue: S.value,
      cartsWonAfterContact: by.filter(k => k.wonBy === e).length, leadsWon: leadsWon.filter(l => l.rep === e && inR(l.wonAt || l.verifiedAt || l.lastAt)).length,
      satRated: sat.length, satAvg: sat.length ? +(sat.reduce((a, f) => a + f.rating, 0) / sat.length).toFixed(1) : 0, complaints: sat.filter(f => f.complaint).length };
  });
  return { from, to: today, reps, cartsWon: kw.length, cartsWonByReps: by.length, cartsWonByRepsValue: val(by), cartsWonAlone: alone.length, cartsWonAloneValue: val(alone) };
}

export async function readNumbers(R, kind, nowMs = Date.now()) {
  const today = riyadh(nowMs), won = () => R.list('carts', ['outcome', '==', 'won']);
  const team = (await R.one('config', 'team')) || {};
  if (kind === 'week') {
    const [contacts, cartsWon, leadsWon, fusDone] = await Promise.all([R.list('contacts', ['day', '>=', addDays(-6, today)]), won(), R.list('leads', ['status', '==', 'won']), R.list('followups', ['status', '==', 'done'])]);
    return weekNumbers({ team, contacts, cartsWon, leadsWon, fusDone }, today);
  }
  const [contacts, sends, leads, cartsWon, plans] = await Promise.all([R.list('contacts', ['day', '==', today]), R.list('sends', ['day', '==', today]), R.list('leads'), won(), R.list('plans', ['date', '==', today])]);
  return dayNumbers({ team, contacts, sends, leads, cartsWon, plans }, today);
}
