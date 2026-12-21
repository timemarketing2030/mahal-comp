// «شغلي»: شغل موظف المبيعات وخدمة العملاء اليومي جوه المنصة، على نفس داتا تطبيق المبيعات (Firebase بتاعه بالدخول الموحّد)
// وبنفس قواعده بالظبط: خطة عملاء اليوم والحصة والمتأخر، السلات المتروكة، الرضا، المتابعات، الإثبات الناقص،
// حماية رقم الواتساب (الحد اليومي والفاصل ومنع عميل جديد قبل تقارير اللي اتبعتلهم)، التسجيل بالإثبات، الكوبون،
// التحقق من سلة، العملاء اللي ردّوا والتحويل لصاحبهم، التعليمات، التشجيع، وتقرير اليوم.
// كل الكتابات هي نفس كتابات التطبيق القديم (contacts/proofs/customers/carts/followups/leads/plans/sends/stats/pace/replies/dayreports).
import { h, empty } from '../../core/ui.js';
import { DEF_TPL, CART_TPL, SAT_TPL, REMIND_TPL } from './templates.js';
import { FIREBASE } from '../../core/config.js';

const ST = { talked: 'تواصلت معاه', interested: 'مهتم', noanswer: 'ما رد', later: 'يتواصل لاحقاً', sold: 'اشترى ✓', notint: 'غير مهتم', wrong: 'رقم غلط', nowa: 'مفيهوش واتساب', dnc: 'لا تتواصل معه' };
const OBJ = ['', 'السعر غالي', 'تكلفة/مدة الشحن', 'مش محتاج دلوقتي', 'جرّب قبل كده ومعجبوش', 'بيقارن بمكان تاني', 'مشكلة في الدفع', 'تاني'];
const FOLLOW = { talked: 90, interested: 90, noanswer: 90, later: 90 };
const LEAD_ST = ['talked', 'interested', 'later', 'noanswer'];
const CLOSED = ['sold', 'notint', 'wrong', 'dnc', 'nowa'];
const FST = [['talked', 'اتكلمنا — لسه بيفكر'], ['interested', 'مهتم'], ['later', 'يتواصل لاحقاً'], ['noanswer', 'ما ردّش'], ['notint', 'مش مهتم'], ['sold', 'اشترى ✓']];
const QUICK = [['noanswer', '📵 بعتله ولسه ما ردّش — هتابع معاه تاني'], ['noanswer', '👀 شاف الرسالة وما ردّش'], ['talked', '💭 رد وقال هيشوف المنتجات ويرجعلي'], ['talked', '💰 سأل عن السعر/الشحن ولسه بيفكر'], ['interested', '👍 مهتم — بعتله لينك المنتج/الصور'], ['interested', '🎁 طلب كود خصم أو عرض'], ['later', '📅 قال هيطلب بعد الراتب / آخر الشهر'], ['later', '⏰ مشغول — قال كلّمني وقت تاني'], ['notint', '🙅 قال مش محتاج دلوقتي'], ['notint', '📦 بيدوّر على منتج مش عندنا']];
const GREET = ['هلا', 'مساء الخير', 'السلام عليكم', 'أهلين', 'حيّاك الله'];
const ALL_SCOPE = ['cust', 'carts', 'sat', 'leads'];
const SALLA_API = `https://europe-west1-${FIREBASE.projectId}.cloudfunctions.net/salesSalla`; // دالة المنصة نفسها، والبراند بيتبعت معاها
const KIND = { cust: 'عميل', cart: 'سلة متروكة', sat: 'رضا العملاء', lead: 'متابعة' };

// التاريخ بتوقيت الرياض
export const ymd = (d = new Date()) => new Date(new Date(d).getTime() + 3 * 36e5).toISOString().slice(0, 10);
export const addDays = (n, from = ymd()) => { const x = new Date(String(from).slice(0, 10) + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const seedIdx = (p, n) => n ? [...String(p || '')].reduce((a, ch) => a + (+ch || 0), 0) % n : 0;
const fmt = v => Math.round(+v || 0).toLocaleString('en');
const dStr = d => !d ? '' : typeof d === 'string' ? (d.length > 10 ? ymd(d) : d) : d.toDate ? ymd(d.toDate()) : ymd(d);
const daysSince = ds => Math.max(0, Math.round((Date.parse(ymd() + 'T00:00:00Z') - Date.parse(String(ds).slice(0, 10) + 'T00:00:00Z')) / 864e5));
const agoTx = ls => { if (!ls) return 'ما اشترى'; const d = Math.round((Date.now() - Date.parse(ls + 'T00:00:00')) / 864e5); return d < 1 ? 'النهارده' : d < 30 ? `من ${d} يوم` : d < 365 ? `من ${Math.round(d / 30)} شهر` : `من ${(d / 365).toFixed(1)} سنة`; };
export const normP = v => { let d = String(v || '').replace(/[٠-٩]/g, x => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(/\D/g, ''); if (d.startsWith('00')) d = d.slice(2); if (d.startsWith('05')) d = '966' + d.slice(1); else if (d.startsWith('5') && d.length === 9) d = '966' + d; return d; };

// خطة عملاء اليوم: نفس loadPlan في التطبيق القديم (المتأخر من الأيام اللي فاتت، بعدين المتابعات المستحقة، بعدين الجداد بالأهمية)
export async function buildPlan(R, team, em, today = ymd(), dry = false) {
  const { F, db } = R, col = c => F.collection(db, c);
  const get = async q => { try { return (await F.getDocs(q)).docs.map(d => ({ id: d.id, ...d.data() })); } catch { return []; } };
  const ex = await get(F.query(col('plans'), F.where('rep', '==', em), F.where('date', '==', today)));
  if (ex.length && ex[0].byRep) return ex[0];
  const scope = Array.isArray(team.scope?.[em]) && team.scope[em].length ? team.scope[em] : ALL_SCOPE;
  const quota = scope.includes('cust') ? (+team.quota || 30) : 0;
  if (!quota) return { rep: em, date: today, ids: [], done: [], queue: [], byRep: true };
  const due = await get(F.query(col('customers'), F.where('rep', '==', em), F.where('next', '<=', today), F.orderBy('next'), F.limit(quota * 2)));
  const dueIds = due.filter(d => d.next && !CLOSED.includes(d.st)).map(d => d.id);
  let fresh = []; const need = Math.max(0, quota - dueIds.length);
  const cool = addDays(-7, today), recent = d => (d.cartAt && d.cartAt >= cool) || (d.lc && d.lc >= cool);
  if (need) {
    const f = await get(F.query(col('customers'), F.where('rep', '==', em), F.where('st', '==', 'new'), F.orderBy('prio'), F.limit(need * 8 + 40)));
    fresh = f.filter(d => !recent(d)).sort((x, y) => String(x.ls || '0').localeCompare(String(y.ls || '0'))).map(d => d.id).slice(0, need);
  }
  let late = [];
  const prev = (await get(F.query(col('plans'), F.where('rep', '==', em)))).filter(x => x.date < today && x.byRep).sort((a, b) => b.date.localeCompare(a.date))[0];
  if (prev) {
    const dn = new Set(prev.done || []);
    late = [...new Set([...(prev.ids || []), ...(prev.queue || [])].filter(x => !dn.has(x) && !dueIds.includes(x)))].map(x => [x, (prev.lateFrom || {})[x] || prev.date]);
  }
  if (late.length) {
    const ok = await Promise.all(late.map(async ([x, from]) => { try { const c = (await R.one('customers', x)) || {}; return !(c.lc && c.lc >= from) && !CLOSED.includes(c.st); } catch { return true; } }));
    late = late.filter((x, i) => ok[i]);
  }
  const lateIds = late.map(x => x[0]), lateFrom = Object.fromEntries(late);
  fresh = fresh.filter(x => !lateIds.includes(x)).slice(0, Math.max(0, need - lateIds.length));
  const all = [...lateIds, ...dueIds, ...fresh], ids = all.slice(0, quota), queue = all.slice(quota);
  const plan = { rep: em, date: today, ids, queue, due: dueIds.filter(x => ids.includes(x)), late: lateIds.filter(x => ids.includes(x)), lateFrom, done: [], byRep: true };
  if (!dry) await F.setDoc(F.doc(db, 'plans', `${em}__${today}`), plan);
  return { id: `${em}__${today}`, ...plan };
}

// viewAs: «شوف بعينه» — المدير يشوف شاشة الموظف بداتاه من غير ما يكتب أي حاجة (أي حفظ بيترفض)
export async function myWork(R, team, brand, refresh, viewAs = null) {
  if (viewAs) {
    const no = async () => { throw new Error('👁️ إنت بتشوف بعين الموظف — مفيش حفظ هنا'); };
    R = { ...R, F: { ...R.F, setDoc: no, updateDoc: no, addDoc: no, writeBatch: () => ({ set() {}, update() {}, commit: no }) }, token: no };
  }
  const { F, db } = R, em = String(viewAs || R.email || '').toLowerCase();
  if (!em || !(team.reps || {})[em]) return empty('الشاشة دي لموظفي المبيعات المسجلين في فريق التطبيق. اسأل مدير النظام يضيفك من «الفريق».');
  const name = team.reps[em];
  const scope = Array.isArray(team.scope?.[em]) && team.scope[em].length ? team.scope[em] : ALL_SCOPE;
  const can = k => scope.includes(k);
  const today = ymd(), satCap = +(team.satDaily || 10), satExpire = +(team.satExpire || 7), cartMin = +(team.cartMin ?? 100), leadWin = Math.max(1, +(team.leadDays || 3));
  const strict = team.strictLog !== false;
  const col = c => F.collection(db, c);
  const get = async q => { try { return (await F.getDocs(q)).docs.map(d => ({ id: d.id, ...d.data() })); } catch { return []; } };
  const toast = m => { const t = h('div', { class: 'ff-toast' }, m); document.body.append(t); setTimeout(() => t.remove(), 4500); };
  const sallaApi = async (action, args) => {
    const t = await R.token();
    const r = await fetch(SALLA_API, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ action, args, brandId: brand.id }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j;
  };

  // الرسايل
  const sig = t => t.includes(name) ? t : t + `\n— ${name} | ${brand.name}`;
  const vary = (t, p) => t.replace(/^هلا(?! والله)/, GREET[seedIdx(String(p).slice(-3), GREET.length)]);
  const fillT = (t, x, prod) => t.replaceAll('{الاسم}', (x.n || '').split(' ')[0]).replaceAll('{الموظف}', name).replaceAll('{البراند}', brand.name).replaceAll('{المنتج}', prod || 'منتجاتنا');
  const custTpl = team.tpl?.length ? team.tpl : DEF_TPL;
  const pickTpl = (p, L) => { const best = (team.tplRank || [])[0], bi = best ? L.findIndex(t => t.n === best) : -1; return bi >= 0 && seedIdx(String(p).slice(-4), 10) < 7 ? bi : seedIdx(p, L.length); };
  const remind = (x, p, prod, i) => sig(fillT(REMIND_TPL[i ?? seedIdx(p, REMIND_TPL.length)].t, x, prod));
  const custMsg = (c, i) => { const prod = (c.pr || '').split('،')[0].trim(); if (c.st === 'noanswer' && i == null) return remind(c, c.id, prod); const t = custTpl[i ?? pickTpl(c.id, custTpl)] || custTpl[0]; return sig(vary(fillT(t.t, c, prod), c.id)); };
  const cartMsg = (k, i) => {
    const pr = (k.items || []).slice(0, 3).map(x => x.n).join('، ');
    if (k.st === 'noanswer' && i == null) return remind(k, k.p, (k.items || []).slice(0, 2).map(x => x.n).join('، '));
    const t = CART_TPL[i ?? seedIdx(k.p, CART_TPL.length)];
    return sig(vary(fillT(t.t, k, pr).replaceAll('{المنتجات}', pr || 'منتجاتنا').replaceAll('{المبلغ}', fmt(k.total)), k.p)) + (k.url ? '\n\nرابط سلتك تكمّل منه الدفع مباشرة:\n' + k.url : '');
  };
  const satMsg = (f, i) => sig(vary(fillT(SAT_TPL[i ?? seedIdx(f.p, SAT_TPL.length)].t, f, f.prod || 'طلبك'), f.p));
  const waHref = (p, text) => `https://wa.me/${p}${text ? '?text=' + encodeURIComponent(text) : ''}`;

  // الداتا
  let plan, custs, D, pend, motD, sec = null;
  const root = h('div', { class: 'sw' });
  const viewBar = viewAs ? h('div', { class: 'card small', style: 'border-color:#b8862f' }, `👁️ دي شاشة ${team.reps[em]} زي ما بيشوفها — للعرض بس، أي حفظ هيترفض.`) : null;
  async function load() {
    plan = await buildPlan(R, team, em, today, !!viewAs);
    F.updateDoc(F.doc(db, 'plans', plan.id || `${em}__${today}`), { lastOpen: new Date().toISOString(), notif: 'Notification' in window ? Notification.permission : 'none', ...(plan.openedAt ? {} : { openedAt: new Date().toISOString() }) }).catch(() => {});
    const [cs, carts, fus, leads, reps, sends] = await Promise.all([
      Promise.all((plan.ids || []).map(id => R.one('customers', id).catch(() => null))),
      get(F.query(col('carts'), F.where('rep', '==', em), F.where('outcome', '==', 'open'))),
      get(F.query(col('followups'), F.where('rep', '==', em))),
      get(F.query(col('leads'), F.where('rep', '==', em))),
      get(F.query(col('replies'), F.where('to', '==', em), F.where('status', '==', 'open'))),
      get(F.query(col('sends'), F.where('rep', '==', em), F.where('logged', '==', false)))]);
    custs = cs.filter(Boolean);
    // الرضا اللي عدّى وقته من غير رد بيطلع (متأخر نسأل عن التجربة)
    const cut = addDays(-satExpire);
    for (const f of fus.filter(f => f.status === 'open' && f.due < cut)) { try { await F.updateDoc(F.doc(db, 'followups', f.id), { status: 'expired', doneAt: new Date().toISOString() }); f.status = 'expired'; } catch {} }
    D = { carts, fus, leads, reps }; pend = sends;
    const m0 = today.slice(0, 8) + '01', w7 = addDays(-6);
    const [rows, sent] = await Promise.all([get(F.query(col('stats'), F.where('day', '>=', m0 < w7 ? m0 : w7))), R.one('dayreports', em + '__' + today).catch(() => null)]);
    motD = { rows, sent };
  }
  const sentSet = () => new Set(pend.map(x => x.p));
  function groups() {
    const S = sentSet(), done = new Set(plan.done || []);
    const cust = { all: custs, hit: custs.filter(c => done.has(c.id) || S.has(c.id)) };
    const cTodo = D.carts.filter(k => ((!k.st || k.st === 'new') && (+k.total || 0) >= cartMin) || (k.st && k.st !== 'new' && k.next && k.next <= today)), cHit = D.carts.filter(k => k.lc === today || S.has(k.p));
    const carts = { all: [...new Map([...cTodo, ...cHit].map(k => [k.id, k])).values()], hit: cHit };
    const sDue = D.fus.filter(f => f.status === 'open' && f.due <= today), sHit = D.fus.filter(f => String(f.doneAt || '').slice(0, 10) === today || (f.status === 'open' && S.has(f.p)));
    const hitIds = new Set(sHit.map(f => f.id)), rest = sDue.filter(f => !hitIds.has(f.id)).sort((a, b) => (!!b.via - !!a.via) || String(b.due).localeCompare(String(a.due)));
    const room = Math.max(0, satCap - sHit.length);
    const sat = { all: [...sHit, ...rest.slice(0, room)], hit: sHit, backlog: Math.max(0, rest.length - room) };
    const lOpen = D.leads.filter(l => l.status === 'open' && l.until >= today), lHit = lOpen.filter(l => String(l.lastAt || '').slice(0, 10) === today);
    return { cust, carts, sat, leads: { all: lOpen, hit: lHit }, need: D.leads.filter(l => l.status === 'needproof') };
  }
  const deadline = () => {
    const end = team.shiftEnd || '17:00', [hh, mm] = end.split(':').map(Number);
    const nowR = new Date(Date.now() + 3 * 36e5), endR = new Date(nowR); endR.setUTCHours(hh, mm || 0, 0, 0);
    const mins = Math.round((endR - nowR) / 6e4), H = Math.floor(mins / 60);
    const hw = H === 1 ? 'ساعة' : H === 2 ? 'ساعتين' : H <= 10 ? `${H} ساعات` : `${H} ساعة`;
    return { end, mins, over: mins <= 0, txt: mins >= 60 ? `${hw}${mins % 60 ? ` و${mins % 60} دقيقة` : ''}` : `${mins} دقيقة` };
  };
  const bump = (kind, sold) => F.setDoc(F.doc(db, 'stats', em + '__' + today), { rep: em, name, day: today, ...(kind ? { contacts: F.increment(1), [kind]: F.increment(1) } : {}), ...(sold ? { sales: F.increment(1) } : {}) }, { merge: true }).catch(() => {});
  const markLogged = async p => { for (const x of pend.filter(x => x.p === p && x.id)) F.updateDoc(F.doc(db, 'sends', x.id), { logged: true, loggedAt: new Date().toISOString() }).catch(() => {}); pend = pend.filter(x => x.p !== p); };

  // فتح الواتساب لعميل جديد: نفس حماية الرقم المشترك
  async function openWa(e, { p, n, k, ref }) {
    e.preventDefault();
    const href = e.currentTarget.href, win = window.open('about:blank', '_blank');
    const go = () => { if (win) win.location.href = href; else location.href = href; };
    const stop = m => { win?.close(); toast(m); };
    if (sentSet().has(p)) return go();
    if (strict) {
      const over = deadline().over && !!team.lockAfterShift, old = pend.filter(x => x.p !== p && (x.day < today || over));
      if (old.length) { stop(`فيه ${old.length} بعتّلهم ولسه ما بعتّش تقريرهم — اكتب تقريرهم الأول وبعدين تقدر تبعت لعملاء جداد`); sec = 'pend'; return draw(); }
    }
    try {
      const pace = (await R.one('pace', 'wa')) || {};
      if (pace.p !== p) {
        const cap = +(team.waDaily || 25), used = pace.day === today ? +pace.n || 0 : 0;
        if (used >= cap) return stop(`وصلنا الحد اليومي للرقم (${cap} محادثة جديدة) — كمّلوا بكرة. الرد على اللي بيكلمونا مسموح عادي.`);
        const left = (+pace.at || 0) + Math.max(0, +(team.waGap ?? 3)) * 6e4 - Date.now();
        if (left > 0) { const m = Math.floor(left / 6e4), s = Math.ceil(left % 6e4 / 1e3); return stop(`استنى ${m ? m + ' دقيقة و' : ''}${s} ثانية قبل الرسالة الجاية — ${pace.by && pace.by !== name ? pace.by + ' لسه باعت' : 'حماية للرقم من الحظر'}`); }
        await F.setDoc(F.doc(db, 'pace', 'wa'), { at: Date.now(), by: name, p, day: today, n: used + 1 });
        if (cap - used - 1 <= 5) setTimeout(() => toast(`فاضل ${cap - used - 1} محادثة جديدة النهارده على الرقم`), 400);
      }
      const r = { rep: em, repName: name, p, n: n || '', k, ref: ref || '', at: new Date().toISOString(), day: today, logged: false };
      const d = await F.addDoc(col('sends'), r); pend.push({ id: d.id, ...r });
    } catch (x) { return stop('⚠️ ' + (x.code || x.message)); }
    go(); setTimeout(draw, 400);
  }
  const waBtn = (o, text, label = '📲 واتساب') => h('a', { class: 'btn small primary', href: waHref(o.p, text), target: '_blank', rel: 'noopener', onclick: e => openWa(e, o) }, sentSet().has(o.p) ? '💬 افتح المحادثة' : label);
  const chatBtn = (p, label = '💬 المحادثة') => h('a', { class: 'btn small', href: waHref(p), target: '_blank', rel: 'noopener' }, label);

  // ───── الحوارات ─────
  function compress(file) {
    return new Promise((res, rej) => { const img = new Image(); img.onload = () => { const m = 900, r = Math.min(1, m / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = Math.round(img.width * r); cv.height = Math.round(img.height * r); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); let q = .6, u = cv.toDataURL('image/jpeg', q); while (u.length > 350000 && q > .25) { q -= .1; u = cv.toDataURL('image/jpeg', q); } URL.revokeObjectURL(img.src); res(u); }; img.onerror = rej; img.src = URL.createObjectURL(file); });
  }
  function dialog(...kids) {
    const d = h('dialog', { class: 'sw-dlg' }); const close = () => { d.close(); d.remove(); };
    d.append(h('div', { style: 'text-align:end' }, h('button', { class: 'btn small', onclick: close }, 'إغلاق ✕')), ...kids);
    document.body.append(d); d.showModal(); return close;
  }
  const field = (l, el, hint) => h('label', { class: 'f' }, h('span', {}, l), el, hint ? h('small', { class: 'muted' }, hint) : null);
  function shotZone(label, onShot) {
    const inp = h('input', { type: 'file', accept: 'image/*', style: 'display:none' }), img = h('img', { style: 'display:none;max-width:100%;border-radius:8px;margin-top:6px' });
    const b = h('b', {}, label);
    const take = async f => { if (!f) return; try { const s = await compress(f); img.src = s; img.style.display = ''; b.textContent = '✓ الإثبات اترفع — دوس لو عايز تغيّره'; onShot(s); } catch { toast('الصورة مش مقروءة، جرّب صورة تانية.'); } };
    inp.onchange = () => take(inp.files[0]);
    const zone = h('label', { class: 'sw-shot' }, inp, h('span', { style: 'font-size:1.6em' }, '📷'), b, h('small', { class: 'muted' }, 'في الشات صوّر الشاشة وارجع دوس هنا — أو الصق الصورة Ctrl+V'));
    return { el: h('div', {}, zone, img), take, setLabel: t => { b.textContent = t; } };
  }
  const quick = (note, onSt) => h('div', { class: 'chips' }, QUICK.map(([st, t]) => h('button', { type: 'button', class: 'chip', onclick: () => { const x = t.replace(/^\S+\s/, ''); note.value = note.value ? note.value + '\n' + x : x; onSt(st); } }, t)));
  function sallaBox(phone) {
    const body = h('div', { class: 'small muted' }, 'بيحمّل…'); let done = false;
    const d = h('details', { class: 'card' }, h('summary', {}, h('b', {}, '📦 طلباته من سلة')), body);
    d.ontoggle = () => { if (!d.open || done) return; done = true;
      sallaApi('customer', { phone }).then(r => { if (!r.customer || !r.orders?.length) return body.replaceChildren('مفيش طلبات بالرقم ده في سلة.');
        body.replaceChildren(h('div', {}, `${r.customer.name || ''}${r.customer.city ? ' · ' + r.customer.city : ''} · ${r.orders.length} طلب`),
          ...r.orders.map(o => h('div', { style: 'border-top:1px solid var(--line);padding:6px 0' }, h('b', {}, '#' + o.ref), ` · ${String(o.date).slice(0, 10)} · ${fmt(o.total)} ر.س · ${o.status || ''}${o.stage ? ' · ' + o.stage : ''}`,
            o.items ? h('div', {}, o.items) : null, o.tracking ? h('div', {}, `🚚 ${o.courier || ''} · تتبع: ${o.tracking}`) : null)));
      }).catch(e => { body.textContent = '⚠️ ' + e.message; done = false; }); };
    return d;
  }
  function orderCheck(ordInput, phone) {
    const out = h('div', { class: 'small' }); let tm;
    ordInput.addEventListener('input', () => { clearTimeout(tm); out.textContent = ''; const v = ordInput.value.replace(/\D/g, ''); if (v.length < 8) return;
      tm = setTimeout(async () => { out.textContent = 'بيتأكد من سلة…';
        try { const r = await sallaApi('order', { ref: v, phone }); if (!r.found) { out.style.color = '#b3261e'; out.textContent = '⚠️ الرقم ده مش لاقيينه في سلة — راجعه'; return; }
          const o = r.order; out.style.color = r.sameCustomer ? '#2e7d32' : '#b3261e';
          out.textContent = (r.sameCustomer ? '✓ الطلب موجود لنفس العميل' : `⚠️ الطلب موجود بس لعميل تاني (${r.customerName || ''})`) + ` · ${String(o.date).slice(0, 10)} · ${fmt(o.total)} ر.س · ${o.items || ''}`;
        } catch (e) { out.textContent = '⚠️ ' + e.message; } }, 700); });
    return out;
  }
  function couponBtn(c, cart, note) {
    const out = h('div', { class: 'small' });
    const b = h('button', { class: 'btn small', type: 'button', style: 'width:100%' }, '🎟️ اعمل كوبون خصم 10% للعميل ده (صالح 3 أيام، مرة واحدة)');
    b.onclick = async () => { b.disabled = true; out.textContent = 'بيعمل الكوبون في سلة…';
      try { const r = await sallaApi('coupon', { amount: 10, days: 3, phone: c.id });
        const msg = `هلا ${(c.n || '').split(' ')[0]} 🌿\nجهزت لك كود خصم خاص 10% على طلبك: ${r.code}\nصالح لين ${r.expiry} ولمرة واحدة.${cart?.url ? '\n\nرابط سلتك:\n' + cart.url : ''}`;
        out.replaceChildren(h('div', { class: 'card', style: 'margin-top:6px' }, h('b', {}, `الكود: ${r.code} · صالح لحد ${r.expiry}`),
          h('div', { class: 'ff-files' }, h('a', { class: 'btn small primary', href: waHref(c.id, msg), target: '_blank', rel: 'noopener' }, '📲 ابعته للعميل'),
            h('button', { class: 'btn small', type: 'button', onclick: () => navigator.clipboard.writeText(msg).then(() => toast('اتنسخت ✓')) }, '📋 نسخ الرسالة'))));
        if (!note.value.includes(r.code)) note.value = (note.value ? note.value + '\n' : '') + 'اديته كوبون خصم 10%: ' + r.code;
      } catch (e) { b.disabled = false; out.textContent = '⚠️ ' + e.message; } };
    return h('div', {}, b, out);
  }

  // تسجيل التواصل مع عميل أو سلة (logDialog في القديم)
  function logDialog(c, cart, opts = {}) {
    const phone = cart ? cart.p : c.id, tpls = cart ? CART_TPL : custTpl;
    const tplSel = h('select', {}, tpls.map((t, i) => h('option', { value: i }, t.n)));
    tplSel.value = String(cart ? seedIdx(cart.p, tpls.length) : pickTpl(c.id, tpls));
    const wa = waBtn({ p: phone, n: c.n, k: cart ? 'cart' : 'cust', ref: cart ? cart.id : '' }, cart ? cartMsg(cart, +tplSel.value) : custMsg(c, +tplSel.value), 'فتح واتساب');
    tplSel.onchange = () => { wa.href = waHref(phone, cart ? cartMsg(cart, +tplSel.value) : custMsg(c, +tplSel.value)); };
    const sel = h('select', {}, Object.entries(ST).map(([k, v]) => h('option', { value: k }, v)));
    const ord = h('input', { inputmode: 'numeric', placeholder: 'مثال: 302799589' });
    const when = h('input', { type: 'datetime-local' });
    { const d = new Date(opts.when || Date.now()); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); when.value = d.toISOString().slice(0, 16);
      const mn = new Date(Date.now() - 7 * 864e5); mn.setMinutes(mn.getMinutes() - mn.getTimezoneOffset()); when.min = mn.toISOString().slice(0, 16); }
    const next = h('input', { type: 'date' }), note = h('textarea', { rows: 4, placeholder: 'مثال: سأل عن مسك سلك وهل فيه حجم أكبر، قلتله متوفر 100مل بـ 96 ريال، قال هيطلب آخر الشهر بعد الراتب.' });
    const interest = h('input', { placeholder: 'مثال: مسك سلك، بخور' }), obj = h('select', {}, OBJ.map(o => h('option', { value: o }, o || '— مفيش —')));
    const msg = h('p', { class: 'small', style: 'color:#b3261e' });
    let shot = null;
    const zone = shotZone(opts.fromChat ? 'رجعت من الشات؟ دوس هنا واختار آخر لقطة' : 'ارفع سكرين شوت المحادثة', s => { shot = s; });
    const upd = () => { next.value = FOLLOW[sel.value] ? addDays(FOLLOW[sel.value]) : ''; if (sentSet().has(phone)) zone.setLabel('سكرين اختياري — إنت فتحت له الواتساب من هنا'); };
    sel.onchange = upd; if (opts.st) sel.value = opts.st; upd();
    ord.addEventListener('input', () => { if (ord.value.replace(/\D/g, '').length >= 6 && sel.value !== 'sold') { sel.value = 'sold'; upd(); } });
    const save = h('button', { class: 'btn primary', style: 'width:100%;margin-top:12px' }, 'حفظ التواصل');
    let close;
    save.onclick = async () => {
      const st = sel.value, o = ord.value.replace(/\D/g, ''), n = note.value.trim().slice(0, 1500), nx = next.value;
      if (n.length < 15 && !['noanswer', 'wrong'].includes(st)) return msg.textContent = 'اكتب تقرير المحادثة: العميل قال إيه وإنت رديت بإيه (سطر على الأقل).';
      if (!shot && !sentSet().has(phone)) return msg.textContent = 'افتح الواتساب للعميل من زرار التطبيق الأول — أو ارفع سكرين شوت من المحادثة.';
      if (st === 'sold' && !/^\d{6,12}$/.test(o)) return msg.textContent = 'اكتب رقم الطلب من سلة صح (أرقام بس، زي 302799589).';
      const wD = new Date(when.value || Date.now());
      if (isNaN(wD) || wD > new Date(Date.now() + 6e4)) return msg.textContent = 'وقت التواصل مش مظبوط.';
      const w = wD.toISOString(), wDay = ymd(wD);
      save.disabled = true; msg.textContent = 'جاري الحفظ…';
      try {
        const b = F.writeBatch(db), cref = F.doc(col('contacts'));
        const lref = F.doc(db, 'leads', phone + '__' + em.replace(/[^a-z0-9]/gi, '_'));
        const ld = await R.one('leads', lref.id).catch(() => null);
        b.set(cref, { p: phone, n: c.n, c: c.c || '', rep: em, repName: name, at: F.serverTimestamp(), when: w, day: today, st, order: o, verified: false, next: nx || '', note: n,
          interest: interest.value.trim().slice(0, 200), objection: obj.value, value: 0, tpl: (tpls[+tplSel.value] || {}).n || '', hasProof: !!shot, ...(shot ? {} : { proofBy: 'wa-open' }),
          ...(opts.replaces ? { replaces: opts.replaces } : {}), ...(cart ? { cart: cart.id, cartTotal: cart.total } : {}) });
        if (shot) b.set(F.doc(db, 'proofs', cref.id), { rep: em, proof: shot });
        if (cart) b.update(F.doc(db, 'carts', cart.id), { st, next: nx || '', lc: today, ln: n.slice(0, 120), ...(cart.firstContact ? {} : { firstContact: new Date().toISOString() }), ...(st === 'sold' ? { repOrder: o } : {}) });
        else b.update(F.doc(db, 'customers', c.id), { st, next: nx || null, lc: today, ln: n.slice(0, 120) });
        if (st === 'sold') b.set(F.doc(db, 'followups', 'r' + o), { p: phone, n: c.n, c: c.c || '', rep: em, via: cart ? 'cart' : 'cust', soldBy: em, order: o, value: 0, orderAt: today, due: addDays(30), type: 'sat', status: 'wait', tries: 0, src: 'rep' });
        if (!cart && (plan.ids || []).includes(c.id) && !(plan.done || []).includes(c.id)) { plan.done = [...(plan.done || []), c.id]; b.update(F.doc(db, 'plans', plan.id || `${em}__${today}`), { done: plan.done }); }
        await b.commit(); await markLogged(phone); bump(opts.replaces ? null : (cart ? 'carts' : 'cust'), st === 'sold');
        try { const lb = F.writeBatch(db); if (leadWrite(lb, lref, ld, { p: phone, n: c.n, c: c.c }, st, { when: w, wDay, note: n, ord: o, cid: cref.id })) await lb.commit(); } catch (x) { console.warn('lead', x); }
        if (cart) Object.assign(cart, { st, next: nx || '', lc: today, ln: n, firstContact: cart.firstContact || new Date().toISOString() }); else Object.assign(c, { st, next: nx, ln: n });
        close(); toast(st === 'sold' ? 'اتسجلت البيعة ✓' : LEAD_ST.includes(st) ? `اتسجل ✓ — ودخل متابعاتك ${leadWin} أيام` : 'اتسجل ✓'); reload();
      } catch (x) { save.disabled = false; msg.textContent = 'ما اتحفظش: ' + (x.code || x.message); }
    };
    close = dialog(h('b', { style: 'font-size:1.15em' }, c.n || phone), h('div', { class: 'muted small', dir: 'ltr', style: 'text-align:end' }, '+' + phone),
      field('رسالة الواتساب', tplSel), h('div', { class: 'ff-files' }, wa),
      couponBtn({ id: phone, n: c.n }, cart, note),
      field('النتيجة', sel), sallaBox(phone),
      field('💰 لو اشترى: رقم الطلب في سلة', ord, 'كتابة الرقم بتسجّلها «اشترى» — والقيمة والمنتجات بنسحبها من سلة ونتأكد منها'), orderCheck(ord, phone),
      field('وقت التواصل الفعلي (لو كلمته قبل كده غيّره)', when), field('يرجع لقائمة العملاء يوم', next),
      h('div', { class: 'ff-files' }, chatBtn(phone, '💬 افتح المحادثة عشان تصوّرها')), zone.el,
      h('div', { class: 'f' }, '⚡ تقرير جاهز (دوسة واحدة)', quick(note, v => { if (ST[v]) { sel.value = v; upd(); } })),
      field('تقرير المحادثة (إجباري) — العميل قال إيه وإنت رديت بإيه', note), field('المنتجات اللي سأل عنها أو مهتم بيها', interest), field('سبب عدم الشراء / اعتراض العميل', obj), save, msg);
    const dlgEl = save.closest('dialog');
    dlgEl?.addEventListener('paste', e => { const it = [...(e.clipboardData?.items || [])].find(x => x.type.startsWith('image/')); if (it) zone.take(it.getAsFile()); });
  }
  // المتابعات: نفس leadWrite في القديم. بيرجّع false لو مفيش كتابة.
  function leadWrite(b, ref, ld, c, st, x) {
    const base = { p: c.p, n: c.n || '', c: c.c || '', rep: em, repName: name };
    if (st === 'sold') { const { id, ...old } = ld || {}; b.set(ref, { ...base, ...(ld ? old : { from: x.wDay, until: addDays(leadWin, x.wDay) }), status: 'won', order: x.ord, value: 0, src: 'rep', verified: false, wonAt: new Date().toISOString(), lastAt: x.when, lastNote: x.note.slice(0, 200), touches: (ld?.touches || 0) + 1, contact: x.cid }); return true; }
    const live = ld && ['open', 'needproof'].includes(ld.status);
    if (LEAD_ST.includes(st)) {
      if (live && ld.status === 'open') { b.update(ref, { touches: (ld.touches || 0) + 1, lastAt: x.when, lastNote: x.note.slice(0, 200), lastSt: st }); return true; }
      if (ld && ld.status === 'won') return false;
      b.set(ref, { ...base, from: x.wDay, until: addDays(leadWin, x.wDay), status: 'open', touches: 1, firstAt: x.when, lastAt: x.when, lastNote: x.note.slice(0, 200), lastSt: st, src: 'rep' }); return true;
    }
    if (live) { b.update(ref, { status: st === 'noanswer' ? 'noreply' : 'closed', closedAt: new Date().toISOString(), lastAt: x.when, lastNote: x.note.slice(0, 200), lastSt: st }); return true; }
    return false;
  }
  // متابعة عميل اتكلم قبل كده (followDialog)
  function followDialog(l, preset) {
    let st = preset || 'talked', shot = null;
    const chips = h('div', { class: 'chips' }), ord = h('input', { inputmode: 'numeric', placeholder: 'مثال: 302799589' });
    const note = h('textarea', { rows: 3, placeholder: 'مثال: لسه ماردّش على العرض، قال هيطلب بعد الراتب.' }), msg = h('p', { class: 'small', style: 'color:#b3261e' });
    const setSt = v => { st = v; chips.replaceChildren(...FST.map(([k, t]) => h('button', { type: 'button', class: 'chip' + (k === v ? ' on primary' : ''), onclick: () => setSt(k) }, k === 'sold' ? '💰 اشترى' : t))); };
    setSt(st);
    ord.addEventListener('input', () => { if (ord.value.replace(/\D/g, '').length >= 6 && st !== 'sold') setSt('sold'); });
    const zone = shotZone('سكرين شوت (اختياري)', s => { shot = s; });
    const save = h('button', { class: 'btn primary', style: 'width:100%;margin-top:12px' }, 'حفظ المتابعة'); let close;
    save.onclick = async () => {
      const n = note.value.trim().slice(0, 1500), o = ord.value.replace(/\D/g, '');
      if (st !== 'noanswer' && n.length < 8) return msg.textContent = 'اكتب لقيت إيه (سطر صغير).';
      if (st === 'sold' && !/^\d{6,12}$/.test(o)) return msg.textContent = 'اكتب رقم الطلب من سلة صح.';
      save.disabled = true; msg.textContent = 'جاري الحفظ…';
      const now = new Date().toISOString();
      try {
        const b = F.writeBatch(db), cref = F.doc(col('contacts'));
        b.set(cref, { p: l.p, n: l.n || '', c: l.c || '', rep: em, repName: name, at: F.serverTimestamp(), when: now, day: today, st, order: st === 'sold' ? o : '', verified: false, next: '', note: n || 'ما ردّش', interest: '', objection: '', value: 0, tpl: 'متابعة', hasProof: !!shot, lead: l.id });
        if (shot) b.set(F.doc(db, 'proofs', cref.id), { rep: em, proof: shot });
        const lu = { touches: (l.touches || 0) + 1, lastAt: now, lastNote: (n || 'ما ردّش').slice(0, 200), lastSt: st };
        if (st === 'notint') Object.assign(lu, { status: 'closed', closedAt: now });
        if (st === 'sold') Object.assign(lu, { status: 'won', order: o, value: 0, src: 'rep', verified: false, wonAt: now, contact: cref.id });
        b.update(F.doc(db, 'leads', l.id), lu);
        if (st === 'sold') b.set(F.doc(db, 'followups', 'r' + o), { p: l.p, n: l.n || '', c: l.c || '', rep: em, via: 'cust', soldBy: em, order: o, value: 0, orderAt: today, due: addDays(30), type: 'sat', status: 'wait', tries: 0, src: 'rep' });
        await b.commit(); Object.assign(l, lu); await markLogged(l.p); bump('follow', st === 'sold');
        F.updateDoc(F.doc(db, 'customers', l.p), { st: st === 'noanswer' ? 'talked' : st, lc: today, ln: (n || 'ما ردّش').slice(0, 120), next: null }).catch(() => {});
        close(); toast(st === 'sold' ? 'اتسجلت البيعة ✓' : 'اتسجلت المتابعة ✓'); reload();
      } catch (x) { save.disabled = false; msg.textContent = 'ما اتحفظش: ' + (x.code || x.message); }
    };
    close = dialog(h('b', { style: 'font-size:1.15em' }, l.n || l.p), h('div', { class: 'muted small' }, `${l.c || ''} · ${ST[l.lastSt] || 'تواصلت معاه'}${l.lastNote ? ' — ' + l.lastNote : ''}`),
      h('div', { class: 'ff-files' }, chatBtn(l.p, '💬 افتح المحادثة وشوف وصلت لفين')),
      h('div', { class: 'f' }, 'العميل وصل لإيه؟', chips), field('💰 لو اشترى: رقم الطلب في سلة', ord), orderCheck(ord, l.p),
      h('div', { class: 'f' }, '⚡ تقرير جاهز (دوسة واحدة)', quick(note, v => { if (FST.some(x => x[0] === v)) setSt(v); })),
      field('لقيت إيه؟ (التقرير)', note), zone.el, save, msg);
  }
  // رضا العملاء (satDialog)
  function satDialog(f) {
    const tplSel = h('select', {}, SAT_TPL.map((t, i) => h('option', { value: i }, t.n))); tplSel.value = String(seedIdx(f.p, SAT_TPL.length));
    const wa = waBtn({ p: f.p, n: f.n, k: 'sat', ref: f.id }, satMsg(f, +tplSel.value), 'فتح واتساب');
    tplSel.onchange = () => { wa.href = waHref(f.p, satMsg(f, +tplSel.value)); };
    const ans = h('select', {}, h('option', { value: 'yes' }, 'رد'), h('option', { value: 'no' }, 'ما ردّ'));
    let r = 0, shot = null;
    const stars = h('div', { class: 'ff-files' }), drawStars = () => stars.replaceChildren(...[1, 2, 3, 4, 5].map(i => h('button', { type: 'button', class: 'btn', style: 'font-size:22px;min-width:44px', onclick: () => { r = i; drawStars(); } }, i <= r ? '★' : '☆'))); drawStars();
    const onT = h('select', {}, h('option', { value: '1' }, 'أيوه'), h('option', { value: '0' }, 'لأ، اتأخر')), exp = h('select', {}, h('option', { value: '1' }, 'أيوه'), h('option', { value: '0' }, 'لأ'));
    const form = h('div', {}, h('div', { class: 'f' }, 'تقييم العميل', stars), field('التوصيل في المعاد؟', onT), field('المنتج زي ما توقّع؟', exp));
    ans.onchange = () => { form.style.display = ans.value === 'no' ? 'none' : ''; };
    const aud = h('input', { type: 'file', accept: 'audio/*,.opus,.ogg,.m4a,.mp3,.aac' }), star = h('input', { type: 'checkbox' });
    const nOrdI = h('input', { inputmode: 'numeric', placeholder: 'سيبه فاضي لو ماطلبش' }), note = h('textarea', { rows: 3, placeholder: 'العميل قال إيه بالظبط؟ أي ملاحظة على المنتج أو التوصيل أو التغليف' });
    const zone = shotZone('ارفع سكرين شوت المحادثة (إجباري)', s => { shot = s; }), msg = h('p', { class: 'small', style: 'color:#b3261e' });
    const save = h('button', { class: 'btn primary', style: 'width:100%;margin-top:12px' }, 'حفظ'); let close;
    save.onclick = async () => {
      const a = ans.value, n = note.value.trim().slice(0, 1500);
      if (!shot) return msg.textContent = 'لازم سكرين شوت.';
      if (a === 'yes' && !r) return msg.textContent = 'اختار التقييم من 1 لـ 5.';
      if (a === 'yes' && n.length < 10) return msg.textContent = 'اكتب العميل قال إيه.';
      let audio = ''; const af = aud.files[0];
      if (af) { if (af.size > 650000) return msg.textContent = 'الفويس كبير (أكتر من دقيقتين تقريباً) — اكتب قال إيه وصوّر الشات بدل ما ترفعه.';
        audio = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = rej; fr.readAsDataURL(af); }); }
      const isStar = star.checked && a === 'yes', nOrd = nOrdI.value.replace(/\D/g, '');
      if (nOrd && !/^\d{6,12}$/.test(nOrd)) return msg.textContent = 'رقم الطلب الجديد مش مظبوط.';
      if (nOrd && nOrd === String(f.order || '')) return msg.textContent = 'ده رقم الطلب القديم — اكتب رقم الطلب الجديد.';
      save.disabled = true;
      try {
        const b = F.writeBatch(db), cref = F.doc(col('contacts'));
        const onTime = onT.value === '1', asExpected = exp.value === '1', complaint = a === 'yes' && (r <= 3 || !onTime || !asExpected);
        b.set(cref, { p: f.p, n: f.n, c: f.c || '', rep: em, repName: name, at: F.serverTimestamp(), day: today, st: a === 'yes' ? 'sat' : 'noanswer', satOrder: f.order || '', order: '', verified: false, next: '', note: n, rating: a === 'yes' ? r : 0, followup: f.id, hasProof: true, ...(audio ? { hasAudio: true } : {}), ...(isStar ? { star: true } : {}) });
        b.set(F.doc(db, 'proofs', cref.id), { rep: em, proof: shot }); if (audio) b.set(F.doc(db, 'proofs', cref.id + '_a'), { rep: em, proof: audio });
        const up = a === 'yes' ? { status: 'done', rating: r, onTime, asExpected, comment: n.slice(0, 300), complaint, complaintStatus: complaint ? 'open' : '', doneAt: new Date().toISOString() }
          : (f.tries || 0) >= 2 ? { status: 'noanswer', tries: (f.tries || 0) + 1, doneAt: new Date().toISOString() } : { due: addDays(2), tries: (f.tries || 0) + 1 };
        if (nOrd) { const sref = F.doc(col('contacts'));
          b.set(sref, { p: f.p, n: f.n, c: f.c || '', rep: em, repName: name, at: F.serverTimestamp(), when: new Date().toISOString(), day: today, st: 'sold', order: nOrd, verified: false, next: '', note: 'طلب تاني أثناء متابعة الرضا — ' + n.slice(0, 200), value: 0, tpl: 'رضا', hasProof: true, fromSat: f.id });
          b.set(F.doc(db, 'proofs', sref.id), { rep: em, proof: shot });
          b.set(F.doc(db, 'followups', 'r' + nOrd), { p: f.p, n: f.n, c: f.c || '', rep: em, via: 'sat', soldBy: em, order: nOrd, value: 0, orderAt: today, due: addDays(30), type: 'sat', status: 'wait', tries: 0, src: 'rep' }); }
        b.update(F.doc(db, 'followups', f.id), up); await b.commit(); await markLogged(f.p);
        if (a === 'yes' && r <= 3) sallaApi('lowRating', { rating: r, name: f.n || '', ref: f.order || '', note: n.slice(0, 120) }).catch(() => {});
        bump('sat', false); if (nOrd) bump(null, true); Object.assign(f, up);
        close(); toast(nOrd ? 'اتسجل ✓ والطلب الجديد هيتحسب بيعة بعد التأكيد' : complaint ? 'اتسجل — واتفتحت شكوى للإدارة' : 'اتسجل ✓'); reload();
      } catch (x) { save.disabled = false; msg.textContent = 'ما اتحفظش: ' + (x.code || x.message); }
    };
    close = dialog(h('b', { style: 'font-size:1.15em' }, f.n || f.p), h('div', { class: 'muted small' }, 'طلب ' + (f.order || '')),
      field('رسالة الواتساب', tplSel), h('div', { class: 'ff-files' }, wa), field('رد العميل؟', ans), form,
      field('🎤 العميل قيّم بفويس؟ ارفعه (اختياري)', aud, 'من الواتساب: دوس مطوّل على الفويس ← مشاركة ← احفظه في الملفات، وارفعه من هنا.'),
      h('label', { class: 'f', style: 'flex-direction:row;gap:8px;align-items:center' }, star, '⭐ تقييم مميز — ينفع نستخدمه في التسويق'),
      field('💰 طلب تاني؟ رقم الطلب الجديد في سلة (لو فيه)', nOrdI, 'بيتحسب بيعة ليك بعد ما نتأكد منه من سلة'), field('تقرير المحادثة (إجباري)', note),
      h('div', { class: 'ff-files' }, chatBtn(f.p, '💬 افتح المحادثة عشان تصوّرها')), zone.el, save, msg);
  }
  // الرقم مفيهوش واتساب
  function noWa(kind, ref, p, n) {
    let close; const out = h('p', { class: 'small' });
    const ok = h('button', { class: 'btn primary', style: 'width:100%' }, 'أيوه، مفيهوش واتساب');
    ok.onclick = async () => { ok.disabled = true;
      try {
        await F.addDoc(col('contacts'), { p, n: n || '', c: '', rep: em, repName: name, at: F.serverTimestamp(), when: new Date().toISOString(), day: today, st: 'nowa', order: '', verified: false, next: '', note: 'الرقم مفيهوش واتساب', hasProof: false, ...(kind === 'cart' ? { cart: ref } : kind === 'sat' ? { followup: ref } : kind === 'lead' ? { lead: ref } : {}) });
        const tries = [];
        if (kind === 'cart') tries.push(F.updateDoc(F.doc(db, 'carts', ref), { st: 'nowa', next: '', lc: today, ln: 'الرقم مفيهوش واتساب' }));
        if (kind === 'sat') tries.push(F.updateDoc(F.doc(db, 'followups', ref), { status: 'nowa', doneAt: new Date().toISOString() }));
        if (kind === 'lead') tries.push(F.updateDoc(F.doc(db, 'leads', ref), { status: 'closed', lastNote: 'الرقم مفيهوش واتساب', lastAt: new Date().toISOString() }));
        tries.push(F.updateDoc(F.doc(db, 'customers', p), { st: 'nowa', next: '', lc: today, ln: 'الرقم مفيهوش واتساب' }));
        await Promise.allSettled(tries);
        if (kind === 'cust' && (plan.ids || []).includes(p) && !(plan.done || []).includes(p)) { plan.done = [...(plan.done || []), p]; F.updateDoc(F.doc(db, 'plans', plan.id || `${em}__${today}`), { done: plan.done }).catch(() => {}); }
        await markLogged(p); bump(kind === 'cart' ? 'carts' : kind === 'sat' ? 'sat' : kind === 'lead' ? 'follow' : 'cust', false);
        close(); toast('اتشال من مهامك ✓'); reload();
      } catch (x) { ok.disabled = false; out.textContent = 'ما اتحفظش: ' + (x.code || x.message); } };
    close = dialog(h('b', {}, '📵 الرقم مفيهوش واتساب؟'), h('p', { class: 'small', style: 'line-height:1.8' }, `${n || ''} — +${p}`, h('br'), 'العميل هيتشال من مهامك ومش هيترجعلك تاني، ومش هيتحسب عليك متأخر. اتأكد إن واتساب قالك «الرقم غير مسجل على واتساب».'), ok, out);
  }
  const noWaBtn = (kind, ref, p, n) => h('button', { class: 'btn small ghost', type: 'button', onclick: () => noWa(kind, ref, p, n) }, '📵 الرقم مفيهوش واتساب');

  // تقرير اليوم للجروب
  async function sendReport() {
    const C = await get(F.query(col('contacts'), F.where('rep', '==', em), F.where('day', '==', today)));
    const k = x => x.followup ? 'sat' : x.cart ? 'cart' : x.lead ? 'follow' : 'cust', cnt = t => C.filter(x => k(x) === t).length, sold = C.filter(x => x.st === 'sold');
    const G = groups(), left = ['cust', 'carts', 'sat', 'leads'].reduce((a, t) => a + G[t].all.length - G[t].hit.length, 0);
    const notes = C.filter(x => x.note && x.note.length > 12 && x.st !== 'noanswer').slice(-5).map(x => `• ${(x.n || '').split(' ')[0]}: ${x.note.slice(0, 90)}`);
    const txt = `📋 تقرير ${name} — ${today}\n\n✅ تواصلت مع ${C.length}\n   عملاء قدام ${cnt('cust')} · سلات ${cnt('cart')} · رضا ${cnt('sat')} · متابعات ${cnt('follow')}\n💰 بيعات: ${sold.length}${sold.length ? ' — طلبات: ' + sold.map(x => x.order).filter(Boolean).join('، ') : ''}\n📵 ما ردّوش: ${C.filter(x => x.st === 'noanswer').length}${left ? `\n⏳ فاضل من مهام اليوم: ${left}` : ''}${notes.length ? '\n\n📝 أهم اللي حصل:\n' + notes.join('\n') : ''}`;
    const done = async () => { try { await F.setDoc(F.doc(db, 'dayreports', em + '__' + today), { rep: em, name, day: today, at: new Date().toISOString(), contacts: C.length, sales: sold.length }); } catch {} motD.sent = { at: new Date().toISOString() }; draw(); };
    try { if (navigator.share) { await navigator.share({ text: txt }); await done(); toast('اتبعت التقرير ✓'); return; } } catch (e) { if (e?.name === 'AbortError') return; }
    window.open('https://wa.me/?text=' + encodeURIComponent(txt), '_blank'); await done();
  }
  function showNotice() {
    const L = String(team.notice?.text || '').split('\n').map(x => x.trim()).filter(Boolean); if (!L.length) return;
    const key = 'mahal_sales_notice_' + em; let close;
    close = dialog(h('b', { style: 'font-size:1.1em' }, '⚠️ ' + L[0]), h('ul', { style: 'line-height:1.9' }, L.slice(1).map(x => h('li', {}, x.replace(/^[-•]\s*/, '')))),
      h('button', { class: 'btn primary', style: 'width:100%', onclick: () => { try { localStorage.setItem(key, String(team.notice.v)); } catch {} close(); } }, 'فهمت ✓'));
  }

  // ───── الشاشات ─────
  const back = t => h('div', { class: 'card', style: 'position:sticky;top:0;z-index:5' }, h('button', { class: 'btn small', onclick: () => { sec = null; draw(); } }, '← رجوع'), ' ', h('b', {}, t));
  const divider = (t, n) => h('div', { class: 'muted small', style: 'margin:10px 4px 4px;font-weight:700' }, `${t} (${n})`);
  const intro = (t, s) => h('div', { class: 'card', style: 'background:#fbf5ea' }, h('b', {}, t), h('div', { class: 'small muted', style: 'margin-top:4px;line-height:1.8' }, s));
  const tag = (t, red) => h('span', { class: 'chip', style: red ? 'background:#fdecea;color:#b3261e' : '' }, t);

  function custCard(c, isDone, isDue, lateFrom) {
    const prods = (c.pr || '').split('،').map(x => x.trim()).filter(Boolean).slice(0, 4), dl = deadline();
    return h('div', { class: 'ff-order' + (isDone ? ' muted' : '') },
      h('div', { class: 'ff-o-head' }, h('b', {}, c.n), h('span', { class: 'muted small' }, c.c || 'بدون مدينة'),
        c.vip ? tag('من الكبار') : null, lateFrom ? tag(`متأخر ${daysSince(lateFrom)} يوم`, true) : null, isDue ? tag('متابعة') : null, isDone ? tag(sentSet().has(c.id) && !(plan.done || []).includes(c.id) ? '📨 مستني تقريرك' : 'تم ✓') : null),
      h('div', { class: 'small' }, `${fmt(c.s)} ر.س مشتريات · ${c.o || 0} ${c.o === 1 ? 'طلب' : 'طلبات'} · آخر شراء ${agoTx(c.ls)}`),
      !isDone ? h('div', { class: 'small', style: lateFrom || (c.next && c.next < today) ? 'color:#b3261e' : 'color:#b26a00' },
        lateFrom ? `⏰ كان المفروض يتكلم يوم ${lateFrom} — متأخر` : c.next && c.next < today ? `⏰ معاد المتابعة كان ${c.next} — متأخر ${daysSince(c.next)} يوم` : `⏰ آخر معاد: النهارده الساعة ${dl.end}`) : null,
      c.seg ? h('div', { class: 'small muted' }, c.seg) : null,
      prods.length ? h('div', { class: 'chips' }, prods.map(p => h('span', { class: 'chip' }, p))) : null,
      c.st && c.st !== 'new' ? h('div', { class: 'small muted' }, 'آخر حالة: ', h('b', {}, ST[c.st] || c.st), c.ln ? ' — ' + c.ln : '') : null,
      h('div', { class: 'ff-files' }, waBtn({ p: c.id, n: c.n, k: 'cust' }, custMsg(c)), h('button', { class: 'btn small', onclick: () => logDialog(c) }, '✍️ سجّل التواصل'), noWaBtn('cust', c.id, c.id, c.n)));
  }
  function cartCard(k) {
    const age = k.created ? Math.max(0, Math.round((Date.now() - Date.parse(k.created)) / 6e4)) : null;
    return h('div', { class: 'ff-order' },
      h('div', { class: 'ff-o-head' }, h('b', {}, k.n || k.p), h('span', { class: 'muted small' }, k.c || ''), h('span', { class: 'chip' }, fmt(k.total) + ' ر.س'),
        age != null ? h('span', { class: 'muted small' }, age < 60 ? `من ${age} دقيقة` : age < 1440 ? `من ${Math.round(age / 60)} ساعة` : `من ${Math.round(age / 1440)} يوم`) : null),
      h('div', { class: 'small' }, (k.items || []).slice(0, 4).map(i => i.n).join('، ')),
      k.coupon?.code ? h('div', { class: 'small' }, `🎁 كود ${k.coupon.code}`) : null,
      k.ln ? h('div', { class: 'small muted' }, k.ln) : null,
      h('div', { class: 'ff-files' }, k.p ? waBtn({ p: k.p, n: k.n, k: 'cart', ref: k.id }, cartMsg(k)) : null,
        h('button', { class: 'btn small', onclick: () => logDialog({ id: k.p, n: k.n, c: k.c }, k) }, '✍️ سجّل التواصل'),
        k.st && k.st !== 'new' ? h('button', { class: 'btn small primary', onclick: () => logDialog({ id: k.p, n: k.n, c: k.c }, k, { st: 'sold' }) }, '💰 اشترى؟ حط رقم الطلب') : null,
        k.p ? noWaBtn('cart', k.id, k.p, k.n) : null));
  }
  function satCard(f) {
    return h('div', { class: 'ff-order' },
      h('div', { class: 'ff-o-head' }, h('b', {}, f.n || f.p), h('span', { class: 'muted small' }, f.c || ''), f.via ? tag('من بيعتك') : null, f.status !== 'open' ? tag('✓ ' + (f.status === 'done' ? `اتقيّم ${f.rating || ''}` : f.status)) : null),
      h('div', { class: 'small muted' }, `طلب ${f.order || ''}${f.prod ? ' · ' + f.prod : ''} · مستحق ${f.due}${f.tries ? ` · محاولة ${f.tries + 1}` : ''}`),
      f.status === 'open' ? h('div', { class: 'ff-files' }, waBtn({ p: f.p, n: f.n, k: 'sat', ref: f.id }, satMsg(f)), h('button', { class: 'btn small', onclick: () => satDialog(f) }, '✍️ سجّل الرضا'), noWaBtn('sat', f.id, f.p, f.n)) : null);
  }
  function leadCard(l) {
    const d = Math.round((Date.parse(l.until + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 864e5), done = String(l.lastAt || '').slice(0, 10) === today;
    return h('div', { class: 'ff-order' + (done ? ' muted' : '') },
      h('div', { class: 'ff-o-head' }, h('b', {}, l.n || l.p), h('span', { class: 'muted small' }, `${l.c || ''} · ${ST[l.lastSt] || 'تواصلت معاه'} · ${l.touches || 1} مرة`),
        done ? tag('اتابع النهارده ✓') : tag(d <= 0 ? 'آخر يوم النهارده' : d === 1 ? 'فاضل بكرة' : `فاضل ${d} أيام`, d <= 0)),
      l.lastNote ? h('div', { class: 'small muted' }, '📝 ' + l.lastNote) : null,
      h('div', { class: 'ff-files' }, chatBtn(l.p), h('button', { class: 'btn small', onclick: () => { window.open(waHref(l.p), '_blank', 'noopener'); followDialog(l); } }, 'اكتب المتابعة'),
        h('button', { class: 'btn small primary', onclick: () => followDialog(l, 'sold') }, '💰 اشترى؟ حط رقم الطلب'), noWaBtn('lead', l.id, l.p, l.n)));
  }
  function needRow(l) {
    return h('div', { class: 'ff-order' }, h('div', { class: 'ff-o-head' }, h('b', {}, l.n || l.p), h('span', { class: 'muted small' }, `${l.c || ''} · ${l.from || ''}`)),
      h('div', { class: 'ff-files' }, chatBtn(l.p),
        h('button', { class: 'btn small primary', onclick: async () => { window.open(waHref(l.p), '_blank', 'noopener'); const c = (await R.one('customers', l.p).catch(() => null)) || { id: l.p, n: l.n, c: l.c }; logDialog(c, null, { when: l.from + 'T12:00:00', fromChat: true }); } }, 'حط الإثبات / رقم الطلب'),
        h('button', { class: 'btn small', onclick: async () => { try { await F.updateDoc(F.doc(db, 'leads', l.id), { status: 'void', closedAt: new Date().toISOString() }); l.status = 'void'; draw(); } catch { toast('ما اتحفظش'); } } }, 'ماكلمتوش')));
  }
  function pendList() {
    const over = deadline().over && !!team.lockAfterShift, old = pend.filter(x => x.day < today || over), now = pend.filter(x => !old.includes(x));
    const row = x => h('div', { class: 'ff-order' }, h('div', { class: 'ff-o-head' }, h('b', {}, x.n || x.p),
        h('span', { class: 'muted small' }, `${KIND[x.k] || 'عميل'} · اتبعتله ${x.day < today ? x.day + ' ' : ''}${new Date(x.at).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })}`)),
      h('div', { class: 'ff-files' }, chatBtn(x.p), h('button', { class: 'btn small primary', onclick: () => logPend(x) }, 'اكتب التقرير')));
    return [old.length ? h('div', { class: 'card', style: 'border-color:#b3261e' }, h('b', { style: 'color:#b3261e' }, `⛔ بعتّلهم ولسه ما بعتّش تقرير: ${old.length}`), h('div', { class: 'small muted' }, 'اكتب تقريرهم الأول، مش هتقدر تبعت لعميل جديد غير لما تخلّصهم.'), old.map(row)) : null,
      now.length ? h('div', { class: 'card' }, h('b', {}, `📨 بعتّلهم النهارده — تابع ردودهم لحد آخر الدوام: ${now.length}`), h('div', { class: 'small muted' }, `أول ما العميل يرد كمّل معاه، واكتب التقرير قبل ${team.shiftEnd || '17:00'}. اللي ما يردّش اكتب تقريره «ما رد».`), now.map(row)) : null];
  }
  async function logPend(x) {
    if (x.k === 'cart' && x.ref) { const k = await R.one('carts', x.ref).catch(() => null); if (k) return logDialog({ id: k.p, n: k.n, c: k.c }, k, { when: x.at }); }
    if (x.k === 'sat' && x.ref) { const f = await R.one('followups', x.ref).catch(() => null); if (f) return satDialog(f); }
    const c = (await R.one('customers', x.p).catch(() => null)) || { id: x.p, n: x.n };
    logDialog(c, null, { when: x.at });
  }
  function repliesBox() {
    if (!D.reps.length) return h('div', { class: 'card' }, 'مفيش ردود محوّلة ليك دلوقتي ✓');
    return h('div', { class: 'card', style: 'border-color:#b8862f' }, h('b', {}, `📩 عملاء ردّوا ومحوّلين لك: ${D.reps.length}`), h('div', { class: 'small muted' }, 'ردّوا على رقم الشركة — رد عليهم الأول.'),
      D.reps.map(r => h('div', { class: 'ff-order' }, h('div', { class: 'ff-o-head' }, h('b', {}, r.n || r.p), h('span', { class: 'muted small' }, `حوّله ${r.fromName || ''}${r.note ? ' — ' + r.note : ''}`)),
        h('div', { class: 'ff-files' }, chatBtn(r.p), h('button', { class: 'btn small primary', onclick: async () => {
          try { await F.updateDoc(F.doc(db, 'replies', r.id), { status: 'done', doneAt: new Date().toISOString() }); D.reps = D.reps.filter(x => x !== r); toast('تمام ✓');
            const c = await R.one('customers', r.p).catch(() => null); draw(); if (c) logDialog(c); } catch { toast('ما اتحفظش'); } } }, 'تم الرد')))));
  }
  // عميل رد على الواتساب: تبع مين؟ ولو تبع زميل يتحوّل له
  function searchView() {
    const q = h('input', { inputmode: 'tel', placeholder: '+966 5x xxx xxxx أو 05xxxxxxxx' }), res = h('div');
    const run = async () => {
      const d = normP(q.value); if (d.length < 9) return toast('اكتب الرقم كامل');
      res.replaceChildren(h('div', { class: 'loading' }, 'بندوّر…'));
      const c = await R.one('customers', d).catch(() => null);
      let rep = c?.rep || null, src = 'عميل', o = null;
      if (!rep) { o = await R.one('owners', d).catch(() => null); if (o) { rep = o.rep; src = o.src === 'cart' ? 'سلة متروكة' : 'عميل'; } }
      if (!rep) return res.replaceChildren(h('div', { class: 'card' }, h('b', {}, 'العميل ده مش متوزع على حد.'), h('div', { class: 'small muted' }, 'رقم جديد مالوش سجل عندنا — اللي استلم الرسالة يرد عليه.')));
      if (rep === em) return res.replaceChildren(h('div', { class: 'card', style: 'color:#2e7d32' }, `✓ العميل ده تبعك (${src}) — رد عليه وسجّل التواصل.`), c ? custCard(c, false, false) : null);
      const repN = team.reps?.[rep] || rep.split('@')[0], note = h('textarea', { rows: 2, placeholder: 'مثلاً: بيسأل عن سعر مسك سلك' });
      const send = h('button', { class: 'btn primary', style: 'width:100%;margin-top:8px' }, 'حوّله لـ ' + repN);
      send.onclick = async () => { send.disabled = true;
        try { await F.addDoc(col('replies'), { p: d, n: c?.n || o?.n || '', to: rep, toName: repN, from: em, fromName: name, note: note.value.trim().slice(0, 500), at: F.serverTimestamp(), day: today, status: 'open' });
          toast('اتحوّل ✓ — هيظهر عنده فوق في مهام اليوم'); res.replaceChildren(); q.value = ''; } catch (x) { send.disabled = false; toast('ما اتحوّلش: ' + (x.code || x.message)); } };
      res.replaceChildren(h('div', { class: 'card' }, h('b', {}, c?.n || o?.n || 'عميل'), h('div', { style: 'color:#b26a00' }, `العميل ده تبع ${repN} (${src})`),
        c?.lc ? h('div', { class: 'small muted' }, `آخر تواصل ${c.lc}${c.ln ? ' — ' + c.ln : ''}`) : null, field('العميل قال إيه؟ (اختياري)', note), send));
    };
    q.onkeydown = e => { if (e.key === 'Enter') run(); };
    return [h('div', { class: 'card' }, h('b', {}, 'عميل رد على الواتساب؟'), h('div', { class: 'small muted' }, 'الصق رقمه هنا — هنقولك العميل ده تبع مين، ولو تبع زميلك حوّله له بضغطة.'),
      field('رقم الجوال', q), h('button', { class: 'btn primary', style: 'width:100%;margin-top:8px', onclick: run }, 'مين صاحبه؟')), res];
  }
  function motivation() {
    const rows = motD.rows, m0 = today.slice(0, 8) + '01', reps = Object.entries(team.reps || {});
    const by = (e, f) => rows.filter(r => r.rep === e && f(r)), sum = (a, k) => a.reduce((x, r) => x + (+r[k] || 0), 0);
    const tToday = reps.map(([e, n]) => ({ e, n, c: sum(by(e, r => r.day === today), 'contacts') })).sort((a, b) => b.c - a.c);
    const mine = tToday.find(x => x.e === em) || { c: 0 }, rank = tToday.findIndex(x => x.e === em) + 1, lead = tToday[0];
    let rankTx = '';
    if (reps.length > 1) rankTx = rank === 1 && mine.c > 0 ? (tToday[1] && tToday[1].c === mine.c ? '🤝 متعادل في الأول النهارده' : '🏆 انت الأول النهارده — كمّل!') : mine.c === 0 ? 'يلا نبدأ 💪 أول تواصل بيفتح اليوم' : `فاضلك ${lead.c - mine.c + 1} تواصل وتبقى الأول 🔥`;
    const days = [...Array(7)].map((_, i) => addDays(i - 6)), vals = days.map(d => ({ d, c: sum(by(em, r => r.day === d), 'contacts'), s: sum(by(em, r => r.day === d), 'sales') })), mx = Math.max(5, ...vals.map(v => v.c));
    const minS = +(team.streakMin || 10); let streak = 0;
    for (let i = vals.length - 1; i >= 0; i--) { if (vals[i].c >= minS) streak++; else if (vals[i].d === today) continue; else break; }
    const mC = sum(by(em, r => r.day >= m0), 'contacts'), mS = sum(by(em, r => r.day >= m0), 'sales'), tg = (team.targets || {})[em] || {};
    const DAY = ['أحد', 'اتنين', 'تلات', 'أربع', 'خميس', 'جمعة', 'سبت'];
    return h('div', { class: 'card' }, h('div', { class: 'ff-o-head' }, h('b', {}, rankTx), streak ? tag(`🔥 ${streak} يوم ورا بعض`) : null),
      h('div', { style: 'display:flex;align-items:flex-end;height:110px;margin-top:10px;gap:2px' }, vals.map(v => h('div', { style: 'flex:1;display:flex;flex-direction:column;align-items:center;gap:3px' },
        h('span', { class: 'small muted' }, v.c || ''), h('div', { style: `width:70%;height:${Math.max(3, Math.round(70 * v.c / mx))}px;border-radius:5px 5px 0 0;background:${v.d === today ? '#b8862f' : '#d8c7ad'}` }),
        h('span', { class: 'small' }, v.s ? '💰' + v.s : ''), h('span', { class: 'small muted' }, DAY[new Date(v.d + 'T12:00:00Z').getUTCDay()])))),
      h('div', { class: 'small', style: 'margin-top:8px' }, `تواصل الشهر ده: ${mC}${tg.contacts ? ` من ${tg.contacts}` : ''} · بيعات الشهر: ${mS}${tg.orders ? ` من ${tg.orders}` : ''}`),
      reps.length > 1 ? h('div', { class: 'small muted' }, 'ترتيب النهارده: ', tToday.map((x, i) => `${['🥇', '🥈', '🥉'][i] || '•'} ${x.n} ${x.c}`).join(' · ')) : null);
  }
  // بيعاتي المؤكدة (بعد التأكد من سلة)
  async function mySales(host) {
    const w0 = addDays(-6), m0 = today.slice(0, 8) + '01', from = m0 < w0 ? m0 : w0, inR = d => { d = dStr(d); return d >= from && d <= today; };
    const [C, K, L] = await Promise.all([get(F.query(col('contacts'), F.where('rep', '==', em), F.where('st', '==', 'sold'))), get(F.query(col('carts'), F.where('rep', '==', em), F.where('outcome', '==', 'won'))), get(F.query(col('leads'), F.where('rep', '==', em), F.where('status', '==', 'won')))]);
    const M = new Map();
    C.filter(x => x.verified && x.order && inR(x.day)).forEach(x => M.set(String(x.order), { order: String(x.order), n: x.n || '', value: +x.value || 0, day: dStr(x.day), how: x.cart ? '🛒 سلة — كتبت رقم الطلب' : x.fromSat ? '⭐ طلب تاني من الرضا' : '✍️ كتبت رقم الطلب' }));
    K.filter(k => k.wonCheck === 'rep' && k.wonBy === em && inR(k.wonAt)).forEach(k => { if (!M.has(String(k.wonOrder))) M.set(String(k.wonOrder), { order: String(k.wonOrder), n: k.n || '', value: +k.wonValue || 0, day: dStr(k.wonAt), how: '🛒 سلة كلّمتها واشترى بعدها' }); });
    L.filter(l => l.order && inR(l.wonAt || l.verifiedAt || l.orderDate)).forEach(l => { if (!M.has(String(l.order))) M.set(String(l.order), { order: String(l.order), n: l.n || '', value: +l.value || 0, day: dStr(l.wonAt || l.verifiedAt || l.orderDate), how: l.src === 'admin' ? '🛠 اتحسبت من الإدارة' : '🔁 متابعة — السيستم لقى الطلب' }); });
    const all = [...M.values()].sort((a, b) => b.day.localeCompare(a.day)), wk = all.filter(x => x.day >= w0), mo = all.filter(x => x.day >= m0), val = a => fmt(a.reduce((s, x) => s + x.value, 0));
    host.replaceChildren(h('details', { class: 'card' }, h('summary', {}, h('b', {}, `💰 بيعاتك المؤكدة — الأسبوع: ${wk.length} بـ ${val(wk)} ر.س · الشهر: ${mo.length} بـ ${val(mo)}`)),
      h('div', { class: 'small muted' }, 'بتتحسب بس بعد ما نتأكد من سلة — كل طلب مرة واحدة.'),
      mo.length ? h('div', { class: 'table-wrap' }, h('table', {}, h('tr', {}, ['اليوم', 'العميل', 'الطلب', 'القيمة', 'اتحسبت إزاي'].map(x => h('th', {}, x))),
        mo.map(x => h('tr', {}, h('td', {}, x.day.slice(5)), h('td', {}, x.n.trim()), h('td', { dir: 'ltr' }, x.order), h('td', {}, fmt(x.value)), h('td', { class: 'small' }, x.how))))) : h('div', { class: 'small muted' }, 'لسه مفيش بيعات مؤكدة الشهر ده — أول بيعة جاية 💪')));
  }

  function hub() {
    const G = groups(), dl = deadline();
    const keys = ['cust', 'sat', 'carts', 'leads'].filter(can);
    const tot = keys.reduce((a, k) => a + G[k].all.length, 0), totD = keys.reduce((a, k) => a + G[k].hit.length, 0);
    const over = pend.filter(x => x.day < today || dl.over).length;
    const cap = (k, ic, t, g, sub, red) => { const n = g.all.length, d = g.hit.length, pc = n ? Math.round(100 * d / n) : 0;
      return h('button', { class: 'sw-cap' + (red ? ' red' : '') + (n && d >= n ? ' ok' : ''), onclick: () => { sec = k; draw(); scrollTo(0, 0); } },
        h('span', { style: 'font-size:1.5em' }, ic), h('b', {}, t), h('span', {}, n ? `خلّصت ${d} من ${n}` : 'مفيش النهارده'), h('div', { class: 'goal-bar' }, h('i', { style: `width:${pc}%` })), sub ? h('small', { class: 'muted' }, sub) : null); };
    const sales = h('div');
    mySales(sales).catch(() => {});
    return [
      h('div', { class: 'card' }, h('div', { class: 'ff-o-head' }, h('div', {}, h('div', { class: 'muted small' }, `مهام النهارده ${today} · ${name}`), h('div', { style: 'font-size:1.7em;font-weight:800' }, `${totD} / ${tot}`)),
        team.notice?.text ? h('button', { class: 'btn small', style: 'color:#b3261e;border-color:#b3261e', onclick: showNotice }, '⚠️ التعليمات') : null),
        h('div', { class: 'goal-bar' }, h('i', { style: `width:${tot ? Math.round(100 * totD / tot) : 0}%` })),
        h('div', { class: 'small', style: dl.over ? 'color:#b3261e' : dl.mins < 90 ? 'color:#b26a00' : '' }, dl.over ? `⏰ الدوام خلص الساعة ${dl.end}` : `⏰ الدوام لحد ${dl.end} — فاضل ${dl.txt}`)),
      motD.sent ? h('div', { class: 'card small' }, `📤 تقرير النهارده اتبعت الساعة ${new Date(motD.sent.at).toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })} ✓ — `, h('a', { href: '#', onclick: e => { e.preventDefault(); sendReport(); } }, 'ابعته تاني'))
        : h('button', { class: 'sw-cap wide ' + (dl.mins <= 15 ? 'red' : 'gold'), onclick: sendReport }, h('span', { style: 'font-size:1.5em' }, '📤'), h('b', {}, 'تقرير اليوم للجروب'), h('span', {}, (dl.mins <= 15 ? 'وقته دلوقتي — ' : '') + 'دوسة واحدة والتقرير يتجمّع لوحده')),
      D.reps.length ? h('button', { class: 'sw-cap wide red', onclick: () => { sec = 'reps'; draw(); } }, h('span', { style: 'font-size:1.5em' }, '📩'), h('b', {}, 'عملاء ردّوا ومحوّلين لك'), h('span', {}, `${D.reps.length} — رد عليهم الأول`)) : null,
      pend.length ? h('button', { class: 'sw-cap wide ' + (over ? 'red' : 'gold'), onclick: () => { sec = 'pend'; draw(); } }, h('span', { style: 'font-size:1.5em' }, over ? '⛔' : '📨'), h('b', {}, 'بعتّلهم ومستني تقريرهم'), h('span', {}, `${pend.length}${over ? ` — منهم ${over} الدوام خلص عليهم` : ' — تابع ردودهم واكتب التقرير'}`)) : null,
      h('div', { class: 'sw-caps' },
        can('cust') ? cap('cust', '👥', 'عملاء اليوم', G.cust, plan.late?.length ? `${plan.late.length} متأخر من أيام فاتت` : 'عملاء قدام نرجّعهم يشتروا', plan.late?.length) : null,
        can('sat') ? cap('sat', '⭐', 'رضا العملاء', G.sat, G.sat.backlog ? `اسألهم عن تجربتهم — و${G.sat.backlog} مستنيين الأيام الجاية` : 'استلموا طلبهم — اسألهم عن تجربتهم') : null,
        can('carts') ? cap('carts', '🛒', 'السلات المتروكة', G.carts, 'سابوا منتجات في السلة ماكملوش') : null,
        can('leads') ? cap('leads', '🔁', 'متابعات النهارده', G.leads, 'افتح المحادثة واكتب لقيت إيه') : null),
      G.need.length ? h('button', { class: 'sw-cap wide red', onclick: () => { sec = 'need'; draw(); } }, h('span', { style: 'font-size:1.5em' }, '✍️'), h('b', {}, 'محتاجين إثبات'), h('span', {}, `${G.need.length} — كلّمتهم قبل كده وماتسجلوش`)) : null,
      G.cust.all.length && G.cust.hit.length >= G.cust.all.length && (plan.queue || []).length ? h('button', { class: 'sw-cap wide gold', onclick: async e => {
        e.currentTarget.disabled = true; const add = plan.queue.slice(0, 5), rest = plan.queue.slice(5);
        try { await F.updateDoc(F.doc(db, 'plans', plan.id || `${em}__${today}`), { ids: [...plan.ids, ...add], queue: rest }); toast(`اتضاف ${add.length} عملاء ✓`); reload(); } catch (x) { toast('ما اتحفظش: ' + (x.code || x.message)); } } },
        h('span', { style: 'font-size:1.5em' }, '➕'), h('b', {}, 'خلّصت عملاء اليوم 👏 هات 5 كمان'), h('span', {}, `فاضل ${plan.queue.length} عميل في الدور`)) : null,
      h('button', { class: 'btn', style: 'width:100%;margin:8px 0', onclick: () => { sec = 'search'; draw(); } }, '🔎 عميل رد على الواتساب؟ اعرف تبع مين'),
      sales, motivation()];
  }
  function section(k) {
    const G = groups();
    if (k === 'cust') { const lateS = new Set(plan.late || []), rank = c => lateS.has(c.id) ? 0 : (plan.due || []).includes(c.id) ? 1 : 2;
      const card = c => custCard(c, G.cust.hit.includes(c), (plan.due || []).includes(c.id), lateS.has(c.id) ? (plan.lateFrom || {})[c.id] : null);
      const hit = G.cust.hit, rest = G.cust.all.filter(c => !hit.includes(c)).sort((a, b) => rank(a) - rank(b));
      return [back(`👥 عملاء اليوم — خلّصت ${hit.length} من ${G.cust.all.length}`), intro('عملاء اشتروا مننا قبل كده.', 'كلّمهم نرجّعهم يشتروا تاني: عرّفهم بالجديد أو بالمنتج اللي بيحبوه.'),
        divider('الباقي', rest.length), ...(rest.length ? rest.map(card) : [h('div', { class: 'card' }, 'خلّصتهم كلهم 👏')]), divider('اتواصلت معاهم', hit.length), ...hit.map(card)]; }
    if (k === 'carts') { const hit = G.carts.hit, rest = G.carts.all.filter(x => !hit.includes(x)).sort((a, b) => (+b.total || 0) - (+a.total || 0));
      return [back(`🛒 السلات المتروكة — خلّصت ${hit.length} من ${G.carts.all.length}`), intro('دول عملاء حطوا منتجات في السلة وماكملوش الطلب.', 'اسألهم لو فيه حاجة وقّفتهم (الشحن، الدفع، سؤال عن المنتج) وساعدهم يكمّلوا.'),
        divider('الباقي', rest.length), ...(rest.length ? rest.map(cartCard) : [h('div', { class: 'card' }, 'مفيش سلات مستنية 👏')]), divider('اتواصلت معاهم', hit.length), ...hit.map(cartCard)]; }
    if (k === 'sat') { const hit = G.sat.hit, rest = G.sat.all.filter(x => !hit.includes(x));
      return [back(`⭐ رضا العملاء — خلّصت ${hit.length} من ${G.sat.all.length}`), intro('دول عملاء استلموا طلبهم.', 'اسألهم عن تجربتهم: الطلب وصل في معاده؟ المنتج زي ما توقعوا؟ يقيّموا من 1 لـ 5. مش رسالة بيع — لو فيه مشكلة سجّلها شكوى والإدارة هتتابعها.'),
        divider('الباقي', rest.length), ...(rest.length ? rest.map(satCard) : [h('div', { class: 'card' }, 'مفيش حد مستني 👏')]), divider('اتواصلت معاهم', hit.length), ...hit.map(satCard)]; }
    if (k === 'leads') { const hit = G.leads.hit, rest = G.leads.all.filter(x => !hit.includes(x)).sort((a, b) => a.until.localeCompare(b.until));
      return [back(`🔁 متابعات النهارده — اتابعت ${hit.length} من ${G.leads.all.length}`), divider('محتاجين متابعة', rest.length), ...(rest.length ? rest.map(leadCard) : [h('div', { class: 'card' }, 'تابعتهم كلهم النهارده 👏')]), divider('اتابعتهم النهارده', hit.length), ...hit.map(leadCard)]; }
    if (k === 'need') return [back(`✍️ محتاجين إثبات — ${G.need.length}`), h('div', { class: 'card small muted' }, 'افتح المحادثة، وحط سكرين شوت بوقتها. ولو اشترى اختار «اشترى» واكتب رقم الطلب. ولو مكلّمتوش دوس «ماكلمتوش».'), ...G.need.map(needRow)];
    if (k === 'pend') return [back(`📨 بعتّلهم ومستني تقريرهم — ${pend.length}`), ...pendList()];
    if (k === 'reps') return [back('📩 عملاء ردّوا ومحوّلين لك'), repliesBox()];
    if (k === 'search') return [back('🔎 عميل رد على الواتساب'), ...searchView()];
    return hub();
  }
  function draw() { root.replaceChildren(...[viewBar, ...(sec ? section(sec) : hub())].filter(Boolean)); }
  async function reload() { try { await load(); draw(); } catch (e) { toast('⚠️ ' + (e.code || e.message)); } }

  await load();
  draw();
  // التعليمات الجديدة بتظهر مرة لكل نسخة
  try { if (!viewAs && team.notice?.text && localStorage.getItem('mahal_sales_notice_' + em) !== String(team.notice.v)) setTimeout(showNotice, 300); } catch {}
  return root;
}
