import { curSign } from '../../core/currency.js';
// حسابات شاشات مدير المبيعات (من غير واجهة ولا Firebase، عشان تتجرّب لوحدها).
// نفس حسابات لوحة الإدارة في تطبيق المبيعات القديم بالظبط: تقدم الأقسام، البيعات المؤكدة، كارت الأسبوع، الشهر والتارجت، تقارير التواصل، اتصال فقط، المكتبة.

export const ST = { talked: 'تواصلت معاه', interested: 'مهتم', noanswer: 'ما رد', later: 'يتواصل لاحقاً', sold: 'اشترى ✓', notint: 'غير مهتم', wrong: 'رقم غلط', nowa: 'مفيهوش واتساب', dnc: 'لا تتواصل معه', sat: 'رضا العملاء', undo: 'رجع للمهام' };
// «مفيهوش واتساب» اللي اترجّع: التواصل نفسه وسطر الترجيع بيتشالوا من أي عدّ أو تقرير
export function undone(rows) {
  const gone = new Set(rows.filter(r => r.st === 'undo').map(r => r.replaces).filter(Boolean));
  return rows.filter(r => r.st !== 'undo' && !gone.has(r.id));
}
const riyadh = (d = new Date()) => new Date(new Date(d).getTime() + 3 * 36e5);
export const ymd = (d = new Date()) => riyadh(d).toISOString().slice(0, 10);
export const addDays = (n, from = ymd()) => { const x = new Date(String(from).slice(0, 10) + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
// تاريخ اليوم من أي شكل: نص، Timestamp بتاع Firestore، أو Date
export const dStr = d => !d ? '' : typeof d === 'string' ? (d.length > 10 ? ymd(d) : d) : d.toDate ? ymd(d.toDate()) : ymd(d);
export const atMs = r => r?.at?.toMillis ? r.at.toMillis() : r?.at?.toDate ? r.at.toDate().getTime() : r?.at ? Date.parse(r.at) || 0 : 0;
// الساعة دلوقتي بتوقيت الرياض بالدقايق، ومقارنتها بمعاد زي «17:00»
export const nowMin = (d = new Date()) => riyadh(d).getUTCHours() * 60 + riyadh(d).getUTCMinutes();
export const pastTime = (hhmm, d = new Date()) => { const [hh, mm] = String(hhmm || '').split(':').map(Number); return nowMin(d) >= (hh || 0) * 60 + (mm || 0); };

// ───── تقدم الأقسام الأربعة لموظف (نفس قواعد شاشة الموظف) ─────
// plan: خطة اليوم، carts: سلاته المفتوحة، fus: متابعات رضاه، leads: متابعاته، rows: تواصله النهارده
export function sectionProgress({ plan, carts = [], fus = [], leads = [], rows = [], today = ymd(), cartMin = 100, satCap = 10 }) {
  const T = { cart: new Set(), sat: new Set(), lead: new Set() };
  for (const x of rows) { if (x.cart) T.cart.add(x.cart); if (x.followup) T.sat.add(x.followup); if (x.lead) T.lead.add(x.lead); }
  const cT = carts.filter(k => ((!k.st || k.st === 'new') && (+k.total || 0) >= cartMin) || (k.st && k.st !== 'new' && k.next && k.next <= today));
  const cH = carts.filter(k => k.lc === today || T.cart.has(k.id));
  const sH = fus.filter(f => String(f.doneAt || '').slice(0, 10) === today || T.sat.has(f.id)), sD = fus.filter(f => f.status === 'open' && f.due <= today);
  const lO = leads.filter(l => l.status === 'open' && l.until >= today), lH = lO.filter(l => String(l.lastAt || '').slice(0, 10) === today || T.lead.has(l.id));
  return { cust: [plan ? (plan.done || []).length : 0, plan ? (plan.ids || []).length : 0],
    sat: [sH.length, sH.length + Math.min(sD.length, Math.max(0, satCap - sH.length))],
    carts: [cH.length, new Set([...cT, ...cH].map(k => k.id)).size], leads: [lH.length, lO.length] };
}

// ───── متابعات الموظف في آخر 30 يوم: مفتوحة، محتاجة إثبات، اشترى، نسبة الشراء ─────
export function leadStats(leads, today = ymd()) {
  const m30 = addDays(-30, today), t = { open: 0, need: 0, won: 0, rev: 0, lost: 0, flag: 0 };
  for (const l of leads) {
    if (l.status === 'won' && l.check && l.check !== 'ok') t.flag++;
    if (l.status === 'open') t.open++;
    if (l.status === 'needproof') t.need++;
    if (l.status === 'won' && String(l.wonAt || '').slice(0, 10) >= m30) { t.won++; t.rev += +l.value || 0; }
    if (['lost', 'noreply', 'closed'].includes(l.status) && String(l.closedAt || '').slice(0, 10) >= m30) t.lost++;
  }
  t.rate = t.won + t.lost ? Math.round(100 * t.won / (t.won + t.lost)) : null;
  return t;
}

// ───── سطر «النهارده» لكل موظف ─────
export function dayRows({ reps, plans = [], contacts = [], sends = [], dayreports = [], startBy = '12:00', shiftEnd = '17:00', now = new Date() }) {
  contacts = undone(contacts);
  const P = Object.fromEntries(plans.filter(p => p.byRep).map(p => [p.rep, p])), DR = Object.fromEntries(dayreports.map(d => [d.rep, d]));
  const started = pastTime(startBy, now), over = pastTime(shiftEnd, now);
  return reps.map(([e, n]) => {
    const p = P[e] || null, c = contacts.filter(x => x.rep === e), s = sends.filter(x => x.rep === e);
    const tot = p ? (p.ids || []).length : 0, dn = p ? (p.done || []).length : 0;
    return { e, n, plan: p, tot, dn, opened: !!(p && (p.openedAt || dn)), notif: !!p && p.notif === 'granted',
      sends: s.length, unlogged: s.filter(x => !x.logged).length, logged: c.length, cart: c.filter(x => x.cart).length, sat: c.filter(x => x.followup).length,
      sold: c.filter(x => x.st === 'sold').length, report: DR[e] || null, reportLate: !DR[e] && over, idle: started && !c.length && !s.length };
  });
}

// ───── البيعات المؤكدة لموظف في فترة (نفس حسبة salesFor): تواصل اتأكد، سلة كلّمها واشترى، متابعة السيستم لقى طلبها ─────
export function salesFrom({ contacts = [], carts = [], leads = [] }, em, from, to = ymd()) {
  const inR = d => { d = dStr(d); return d >= from && d <= to; };
  const M = new Map();
  contacts.filter(x => x.rep === em && x.st === 'sold' && x.verified && x.order && inR(x.day)).forEach(x => M.set(String(x.order), { order: String(x.order), n: x.n || '', value: +x.value || 0, day: dStr(x.day), how: x.cart ? '🛒 سلة — كتب رقم الطلب' : x.fromSat ? '⭐ طلب تاني من الرضا' : '✍️ كتب رقم الطلب' }));
  carts.filter(k => k.rep === em && k.outcome === 'won' && k.wonCheck === 'rep' && k.wonBy === em && inR(k.wonAt)).forEach(k => { if (!M.has(String(k.wonOrder))) M.set(String(k.wonOrder), { order: String(k.wonOrder), n: k.n || '', value: +k.wonValue || 0, day: dStr(k.wonAt), how: '🛒 سلة كلّمها واشترى بعدها' }); });
  leads.filter(l => l.rep === em && l.status === 'won' && l.order && inR(l.wonAt || l.verifiedAt || l.orderDate)).forEach(l => { if (!M.has(String(l.order))) M.set(String(l.order), { order: String(l.order), n: l.n || '', value: +l.value || 0, day: dStr(l.wonAt || l.verifiedAt || l.orderDate), how: l.src === 'admin' ? '🛠 اتحسبت من الإدارة' : '🔁 متابعة — السيستم لقى الطلب' }); });
  const list = [...M.values()].sort((a, b) => b.day.localeCompare(a.day));
  return { list, count: list.length, value: Math.round(list.reduce((a, x) => a + x.value, 0)) };
}

// ───── كارت الأسبوع ─────
// contacts: تواصل الفترة، soldAll: كل التواصل «اشترى» (عشان البيعة المتأكدة)، cartsWon: السلات اللي اشترت، leadsWon: المتابعات اللي اشترت، fusDone: الرضا اللي اتعمل
export function weekReport({ reps, contacts = [], cartsWon = [], leadsWon = [], fusDone = [], days = 7, today = ymd() }) {
  contacts = undone(contacts);
  const from = addDays(-(days - 1), today), inR = d => dStr(d) >= from && dStr(d) <= today, kw = cartsWon.filter(k => inR(k.wonAt));
  const out = reps.map(([e, n]) => {
    const c = contacts.filter(x => x.rep === e && inR(x.day)), sat = fusDone.filter(f => f.rep === e && inR(f.doneAt) && f.rating);
    const SF = salesFrom({ contacts, carts: cartsWon, leads: leadsWon }, e, from, today);
    return { e, name: n, activeDays: new Set(c.map(x => x.day)).size, contacts: c.length, orders: SF.count, salesValue: SF.value, salesList: SF.list,
      satRated: sat.length, satAvg: sat.length ? +(sat.reduce((a, f) => a + f.rating, 0) / sat.length).toFixed(1) : 0, complaints: sat.filter(f => f.complaint).length };
  });
  const val = a => Math.round(a.reduce((x, k) => x + (+k.wonValue || 0), 0)), byR = kw.filter(k => k.wonCheck === 'rep'), alone = kw.filter(k => k.wonCheck === 'self');
  return { from, to: today, reps: out, orders: out.reduce((a, x) => a + x.orders, 0), value: out.reduce((a, x) => a + x.salesValue, 0), contacts: out.reduce((a, x) => a + x.contacts, 0),
    complaints: out.reduce((a, x) => a + x.complaints, 0), cartsWon: kw.length, cartsByReps: byR.length, cartsByRepsValue: val(byR), cartsAlone: alone.length, cartsAloneValue: val(alone),
    cartsPct: kw.length ? Math.round(100 * byR.length / kw.length) : 0 };
}

// ───── الشهر ده: التارجت والترتيب + أداء رسايل الواتساب ─────
export function monthRows({ reps, contacts = [], carts = [], fus = [], targets = {} }) {
  contacts = undone(contacts);
  const data = reps.map(([e, n]) => {
    const m = contacts.filter(r => r.rep === e && r.st !== 'sat'), sold = m.filter(r => r.st === 'sold'), rev = sold.reduce((a, r) => a + (+r.value || 0), 0);
    const ck = carts.filter(k => k.rep === e && k.firstContact), resp = ck.length ? ck.reduce((a, k) => a + (Date.parse(k.firstContact) - Date.parse(k.created)), 0) / ck.length : 0;
    const rt = fus.filter(f => f.rep === e && f.status === 'done' && f.rating), avg = rt.length ? rt.reduce((a, f) => a + f.rating, 0) / rt.length : 0;
    return { e, n, c: m.length, o: sold.length, rev, conv: m.length ? Math.round(100 * sold.length / m.length) : 0, resp, avg, tg: targets[e] || {} };
  });
  return data.sort((a, b) => b.rev - a.rev || b.o - a.o);
}
export function tplStats(contacts) {
  const T = {};
  for (const r of contacts) { if (!r.tpl) continue; const t = (T[r.tpl] ??= { n: 0, s: 0, v: 0 }); t.n++; if (r.st === 'sold') { t.s++; t.v += +r.value || 0; } }
  return Object.entries(T).map(([k, v]) => ({ name: k, ...v, pct: Math.round(100 * v.s / v.n) })).sort((a, b) => b.s / b.n - a.s / a.n);
}
export const fmtDur = ms => { const m = Math.round(Math.abs(ms) / 6e4); return m < 60 ? `${m} دقيقة` : m < 1440 ? `${Math.round(m / 60)} ساعة` : `${Math.round(m / 1440)} يوم`; };

// ───── تقارير التواصل ─────
// السطر اللي اتعدّل بعدين (replaces) بيتشال القديم بتاعه
export function reportRows(rows, rep = 'all') {
  rows = undone(rows);
  const gone = new Set(rows.map(r => r.replaces).filter(Boolean));
  return rows.filter(r => !gone.has(r.id) && (rep === 'all' || !rep || r.rep === rep)).sort((a, b) => atMs(b) - atMs(a));
}
export function reportSummary(rows) {
  const c = {}, byRep = {};
  for (const r of rows) { c[r.st] = (c[r.st] || 0) + 1; const t = (byRep[r.repName || r.rep] ??= { n: 0, sold: 0 }); t.n++; if (r.st === 'sold') t.sold++; }
  return { total: rows.length, sold: c.sold || 0, interested: c.interested || 0, noanswer: c.noanswer || 0, notint: (c.notint || 0) + (c.dnc || 0), byRep };
}
export function reportCsv(rows) {
  const H = ['التاريخ', 'الموظف', 'العميل', 'الجوال', 'المدينة', 'النتيجة', 'رقم الطلب', 'الطلب متأكد', 'المتابعة الجاية', 'تقرير المحادثة', 'مهتم بـ', 'الاعتراض', 'سلة متروكة'];
  const L = rows.map(r => [new Date(atMs(r)).toLocaleString('en-GB', { timeZone: 'Asia/Riyadh' }), r.repName, r.n, '+' + r.p, r.c, ST[r.st] || r.st, r.order || '', r.st === 'sold' ? (r.verified ? 'نعم' : 'لسه') : '', r.next || '',
    String(r.note || '').replace(/\n/g, ' '), r.interest || '', r.objection || '', r.cart ? Math.round(+r.cartTotal || 0) + ' ' + curSign() : '']);
  return '\ufeff' + [H, ...L].map(a => a.map(x => `"${String(x ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
}

// ───── اتصال فقط: الأرقام اللي الفريق علّمها «مفيهاش واتساب» ومعاها سلاتها ورضاها ─────
export function callOnlyList({ nowa = [], carts = [], fus = [], owners = {} }) {
  const by = {};
  for (const c of undone(nowa)) { const x = (by[c.p] ||= { p: c.p, n: c.n, who: c.repName, at: c.when || '', items: [], marks: [] }); (x.marks ||= []).push(c); if ((c.when || '') > x.at) { x.at = c.when; x.who = c.repName; } }
  for (const k of carts.filter(k => k.outcome === 'open')) { const x = (by[k.p] ||= { p: k.p, n: k.n, at: '', items: [] }); x.items.push({ t: 'cart', id: k.id, text: `🛒 سلة ${Math.round(+k.total || 0)} ${curSign()} — ${(k.items || []).map(i => i.n).slice(0, 3).join('، ')}` }); }
  for (const f of fus) { const x = (by[f.p] ||= { p: f.p, n: f.n, at: '', items: [] }); x.items.push({ t: 'sat', id: f.id, text: `⭐ اسأله عن تجربته — طلب ${f.order || ''} ${f.prod || ''}`.trim() }); }
  return Object.values(by).filter(x => x.items.length || !(owners[x.p]?.callDone && owners[x.p].callDone >= x.at));
}

// ───── المكتبة: الرأي اللي يدخلها (مميز، فويس، 4 نجوم أو أكتر) ─────
export const libPick = c => c.st === 'sat' && !c.libHide && !!(c.star || c.hasAudio || (c.rating || 0) >= 4 || c.inLib);
export const LIB_FILTERS = { all: ['الكل', () => true], voice: ['🎤 فويس', c => !!c.hasAudio], star: ['⭐ مميز', c => !!(c.star || c.inLib)], five: ['★5', c => c.rating === 5], todo: ['لسه ما اتنشرش', c => !c.published], pub: ['✓ اتنشر', c => !!c.published] };

// ───── الإعدادات: قوالب الواتساب (فقرة لكل رسالة، أول سطر اسمها) ─────
export const tplText = L => (L || []).map(t => t.n + '\n' + t.t).join('\n\n');
export const parseTpl = text => String(text || '').split(/\n\s*\n/).map(b => { const l = b.trim().split('\n'); return { n: (l[0] || '').trim(), t: l.slice(1).join('\n').trim() }; }).filter(t => t.n && t.t);
// اللي بيتحفظ في config/team من شاشة الإعدادات (الفريق نفسه مش من هنا: بييجي من فريق المنصة)
export function settingsPatch(team, v, now = Date.now()) {
  const nt = String(v.notice || '').trim(), old = (team.notice || {}).text || '';
  const tpl = parseTpl(v.tpl);
  return { notice: nt === old ? (team.notice || null) : (nt ? { text: nt, v: now } : null), targets: v.targets,
    quota: Math.max(5, +v.quota || 30), shiftEnd: v.shiftEnd || '17:00', cartSla: Math.max(1, +v.cartSla || 2), ...(tpl.length ? { tpl } : {}) };
}
