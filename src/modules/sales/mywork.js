// «شغلي»: شغل موظف المبيعات وخدمة العملاء اليومي جوه المنصة، على نفس داتا تطبيق المبيعات (Firebase بتاعه بالدخول الموحّد)
// وبنفس قواعده بالظبط: خطة عملاء اليوم والحصة والمتأخر، السلات المتروكة، الرضا، المتابعات، الإثبات الناقص،
// حماية رقم الواتساب (الحد اليومي والفاصل ومنع عميل جديد قبل تقارير اللي اتبعتلهم)، التسجيل بالإثبات، الكوبون،
// التحقق من سلة، العملاء اللي ردّوا والتحويل لصاحبهم، التعليمات، التشجيع، وتقرير اليوم.
// كل الكتابات هي نفس كتابات التطبيق القديم (contacts/proofs/customers/carts/followups/leads/plans/sends/stats/pace/replies/dayreports).
import { say, pageDir } from '../../core/dialect.js';
import { h, empty } from '../../core/ui.js';
import { curSign } from '../../core/currency.js';
import { storeName, orderOk, orderNo, orderKeys, orderSample } from '../../core/store-name.js';
import { DEF_TPL, NEW_TPL, isProspect, SAT_TPL, REMIND_TPL, cartTpls, fillBrand } from './templates.js';
import { uiConfirm } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { before, restoreNowa, NOTE as NOWA } from './nowa.js';
import { FIREBASE } from '../../core/config.js';
import * as M from './manage-model.js';
import * as P from './rep-model.js';
import { myOrders, realNo } from './ext-order.js';
import { makeCards, dialog, toast, chatBtn, waIcon, waHref, tag, dl, divider, field, fmt, timeTx, searchBox, expireLeads, printNode } from './cards.js';

const ST = { talked: 'تواصلت معاه', interested: 'مهتم', noanswer: 'ما رد', later: 'يتواصل لاحقاً', sold: 'اشترى ✓', notint: 'غير مهتم', wrong: 'رقم غلط', nowa: 'مفيهوش واتساب', dnc: 'لا تتواصل معه' };
const OBJ = ['', 'السعر غالي', 'تكلفة/مدة الشحن', 'مش محتاج دلوقتي', 'جرّب قبل كده ومعجبوش', 'بيقارن بمكان تاني', 'مشكلة في الدفع', 'تاني'];
const FOLLOW = { talked: 90, interested: 90, noanswer: 90, later: 90 };
const LEAD_ST = ['talked', 'interested', 'later', 'noanswer'];
const CLOSED = ['sold', 'notint', 'wrong', 'dnc', 'nowa'];
// «مفيهوش واتساب» اختيار جوه «سجّل التواصل» مش زرار لوحده، عشان مايتداسش بالغلط
const NOWA_SAVE = '📵 كمّل: الرقم مفيهوش واتساب', NOWA_HINT = 'لو واتساب قالك «الرقم غير مسجل»، مفيش تقرير مطلوب. دوس الزرار وهنتأكد منك الأول.';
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
export const normP = P.normP;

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
  const sallaApi = async (action, args) => {
    const t = await R.token();
    const r = await fetch(SALLA_API, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: JSON.stringify({ action, args, brandId: brand.id }) });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j;
  };

  // الرسايل
  const sig = t => t.includes(name) ? t : t + `\n— ${name} | ${brand.name}`;
  const vary = (t, p) => t.replace(/^هلا(?! والله)/, GREET[seedIdx(String(p).slice(-3), GREET.length)]);
  const fillT = (t, x, prod) => fillBrand(t, brand).replaceAll('{الاسم}', (x.n || '').split(' ')[0]).replaceAll('{الموظف}', name).replaceAll('{المنتج}', prod || 'منتجاتنا');
  const cartTpl = cartTpls(brand), custTpl = team.tpl?.length ? team.tpl : DEF_TPL, tplsOf = c => isProspect(c) ? NEW_TPL : custTpl;
  const pickTpl = (p, L) => { const best = (team.tplRank || [])[0], bi = best ? L.findIndex(t => t.n === best) : -1; return bi >= 0 && seedIdx(String(p).slice(-4), 10) < 7 ? bi : seedIdx(p, L.length); };
  const remind = (x, p, prod, i) => sig(fillT(REMIND_TPL[i ?? seedIdx(p, REMIND_TPL.length)].t, x, prod));
  const custMsg = (c, i) => { const prod = (c.pr || '').split('،')[0].trim(); if (c.st === 'noanswer' && i == null) return remind(c, c.id, prod); const L = tplsOf(c), t = L[i ?? pickTpl(c.id, L)] || L[0]; return sig(vary(fillT(t.t, c, prod), c.id)); };
  const cartMsg = (k, i) => {
    const pr = (k.items || []).slice(0, 3).map(x => x.n).join('، ');
    if (k.st === 'noanswer' && i == null) return remind(k, k.p, (k.items || []).slice(0, 2).map(x => x.n).join('، '));
    const t = cartTpl[i ?? seedIdx(k.p, cartTpl.length)];
    return sig(vary(fillT(t.t, k, pr).replaceAll('{المنتجات}', pr || 'منتجاتنا').replaceAll('{المبلغ}', fmt(k.total)).replaceAll('{العملة}', curSign()), k.p)) + (k.url ? '\n\nرابط سلتك تكمّل منه الدفع مباشرة:\n' + k.url : '');
  };
  const satMsg = (f, i) => sig(vary(fillT(SAT_TPL[i ?? seedIdx(f.p, SAT_TPL.length)].t, f, f.prod || 'طلبك'), f.p));

  // الداتا
  let plan, custs, D, pend, motD, pace = null, tab = 'today', sec = null, pushed = false;
  const dlgOpen = () => !!document.querySelector('dialog[open]');
  const root = h('div', { class: 'sw rep' });
  const viewBar = viewAs ? h('div', { class: 'card small', style: 'border-color:#b8862f' }, `👁️ لوحة ${name} زي ما بيشوفها — للعرض بس، أي حفظ هيترفض.`) : null;
  async function load() {
    plan = await buildPlan(R, team, em, today, !!viewAs);
    F.updateDoc(F.doc(db, 'plans', plan.id || `${em}__${today}`), { lastOpen: new Date().toISOString(), notif: 'Notification' in window ? Notification.permission : 'none', ...(plan.openedAt ? {} : { openedAt: new Date().toISOString() }) }).catch(() => {});
    const [cs, carts, fus, leads, reps, sends, pc] = await Promise.all([
      Promise.all((plan.ids || []).map(id => R.one('customers', id).catch(() => null))),
      get(F.query(col('carts'), F.where('rep', '==', em), F.where('outcome', '==', 'open'))),
      get(F.query(col('followups'), F.where('rep', '==', em))),
      get(F.query(col('leads'), F.where('rep', '==', em))),
      get(F.query(col('replies'), F.where('to', '==', em), F.where('status', '==', 'open'))),
      get(F.query(col('sends'), F.where('rep', '==', em), F.where('logged', '==', false))),
      R.one('pace', 'wa').catch(() => null)]);
    pace = pc || pace; custs = cs.filter(Boolean);
    // الرضا اللي عدّى وقته من غير رد بيطلع (متأخر نسأل عن التجربة)
    const cut = addDays(-satExpire);
    for (const f of fus.filter(f => f.status === 'open' && f.due < cut)) { if (viewAs) { f.status = 'expired'; continue; } try { await F.updateDoc(F.doc(db, 'followups', f.id), { status: 'expired', doneAt: new Date().toISOString() }); f.status = 'expired'; } catch {} }
    D = { carts, fus, leads, reps }; pend = sends;
    const m0 = today.slice(0, 8) + '01', w7 = addDays(-6);
    const [rows, sent] = await Promise.all([get(F.query(col('stats'), F.where('day', '>=', m0 < w7 ? m0 : w7))), R.one('dayreports', em + '__' + today).catch(() => null)]);
    motD = { rows, sent, sales: null };
  }
  const sentSet = () => new Set(pend.map(x => x.p));
  const opened = p => sentSet().has(p) || (!!p && pace?.p === p); // اتفتحله الواتساب من هنا، فالسكرين اختياري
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

  // فتح الواتساب لعميل جديد: نفس حماية الرقم المشترك. الفحص من آخر حالة وصلت (متابعة حية)، فاللينك بيفتح طبيعي على الموبايل.
  function openWa(e, { p, n, k, ref }, after) {
    const stop = m => { e.preventDefault(); toast(m); };
    if (viewAs) return stop('👁️ إنت بتشوف بعين الموظف — الواتساب بيتفتح من عنده');
    const go = () => { setTimeout(() => { if (!dlgOpen()) draw(); after?.(); }, 400); };
    if (sentSet().has(p)) return go();
    if (strict) {
      const over = deadline().over && !!team.lockAfterShift, old = pend.filter(x => x.p !== p && (x.day < today || over));
      if (old.length) { stop(`فيه ${old.length} بعتّلهم ولسه ما بعتّش تقريرهم — اكتب تقريرهم الأول وبعدين تقدر تبعت لعملاء جداد`); if (!dlgOpen()) nav('today', 'pend'); return; }
    }
    if (pace?.p !== p) {
      const cap = +(team.waDaily || 25), used = pace?.day === today ? +pace.n || 0 : 0;
      if (used >= cap) return stop(`وصلنا الحد اليومي للرقم (${cap} محادثة جديدة) — كمّلوا بكرة. الرد على اللي بيكلمونا مسموح عادي.`);
      const left = (+pace?.at || 0) + Math.max(0, +(team.waGap ?? 3)) * 6e4 - Date.now();
      if (left > 0) { const m = Math.floor(left / 6e4), s = Math.ceil(left % 6e4 / 1e3); return stop(`استنى ${m ? m + ' دقيقة و' : ''}${s} ثانية قبل الرسالة الجاية — ${pace.by && pace.by !== name ? pace.by + ' لسه باعت' : 'حماية للرقم من الحظر'}`); }
      pace = { at: Date.now(), by: name, p, day: today, n: used + 1 };
      F.setDoc(F.doc(db, 'pace', 'wa'), pace).catch(x => toast('⚠️ ' + (x.code || x.message)));
      if (cap - used - 1 <= 5) setTimeout(() => toast(`فاضل ${cap - used - 1} محادثة جديدة النهارده على الرقم`), 400);
    }
    const d = F.doc(col('sends')), r = { rep: em, repName: name, p, n: n || '', k, ref: ref || '', at: new Date().toISOString(), day: today, logged: false };
    pend.push({ id: d.id, ...r });
    F.setDoc(d, r).catch(x => { pend = pend.filter(y => y.id !== d.id); toast('⚠️ ما اتسجلش إنك بعتّله: ' + (x.code || x.message)); });
    go();
  }
  const waBtn = (o, text, label = 'واتساب', after = null, full = false) => h('a', { class: 'btn wa', style: full ? 'grid-column:1/-1' : null, href: waHref(o.p, text), target: '_blank', rel: 'noopener', onclick: e => openWa(e, o, after) }, waIcon(), ' ' + (sentSet().has(o.p) && !after ? 'افتح المحادثة' : label));

  // ───── الحوارات ─────
  function compress(file) {
    return new Promise((res, rej) => { const img = new Image(); img.onload = () => { const m = 900, r = Math.min(1, m / Math.max(img.width, img.height)); const cv = document.createElement('canvas'); cv.width = Math.round(img.width * r); cv.height = Math.round(img.height * r); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); let q = .6, u = cv.toDataURL('image/jpeg', q); while (u.length > 350000 && q > .25) { q -= .1; u = cv.toDataURL('image/jpeg', q); } URL.revokeObjectURL(img.src); res(u); }; img.onerror = rej; img.src = URL.createObjectURL(file); });
  }
  function shotZone(label, onShot) {
    const inp = h('input', { type: 'file', accept: 'image/*', style: 'display:none' }), img = h('img', { class: 'shot', style: 'display:none' });
    const b = h('b', {}, label);
    const take = async f => { if (!f) return; try { const s = await compress(f); img.src = s; img.style.display = ''; b.textContent = '✓ الإثبات اترفع — دوس لو عايز تغيّره'; zone.classList.add('got'); onShot(s); } catch { toast('الصورة مش مقروءة، جرّب صورة تانية.'); } };
    inp.onchange = () => take(inp.files[0]);
    const zone = h('label', { class: 'sw-shot' }, inp, h('span', { style: 'font-size:1.6em' }, '📷'), b, h('small', { class: 'muted' }, matchMedia('(pointer:fine)').matches ? 'دوس هنا واختار الصورة — أو الصقها Ctrl+V' : 'في الشات صوّر الشاشة (زرار الباور + خفض الصوت)، وارجع دوس هنا — آخر لقطة بتظهر أول صورة'));
    return { el: h('div', {}, zone, img), take, setLabel: t => { b.textContent = t; } };
  }
  // التقارير الجاهزة: من إعدادات الفريق (quickNotes) لو موجودة. دوسة بتكتب التقرير وتختار النتيجة.
  const quick = (note, onSt) => { const box = h('div', { class: 'fchips' });
    box.append(...(team.quickNotes?.length ? team.quickNotes : QUICK).map(([st, t]) => h('button', { type: 'button', class: 'fchip', onclick: e => { const x = t.replace(/^\S+\s/, '').trim(), v = note.value.trim(); note.value = v ? v + ' — ' + x : x; onSt(st); for (const c of box.children) c.classList.toggle('on', c === e.currentTarget); } }, t)));
    return box; };
  function sallaBox(phone) {
    const body = h('div', { class: 'small muted' }, 'بيحمّل…'); let done = false;
    const d = h('details', { class: 'card' }, h('summary', {}, h('b', {}, '📦 طلباته من ' + storeName())), body);
    d.ontoggle = () => { if (!d.open || done) return; done = true;
      sallaApi('customer', { phone }).then(r => { if (!r.customer || !r.orders?.length) return body.replaceChildren(`مفيش طلبات بالرقم ده في ${storeName()}.`);
        body.replaceChildren(h('div', {}, `${r.customer.name || ''}${r.customer.city ? ' · ' + r.customer.city : ''} · ${r.orders.length} طلب`),
          ...r.orders.map(o => h('div', { style: 'border-top:1px solid var(--line);padding:6px 0' }, h('b', {}, '#' + o.ref), ` · ${String(o.date).slice(0, 10)} · ${fmt(o.total)} ${curSign()} · ${o.status || ''}${o.stage ? ' · ' + o.stage : ''}`,
            o.items ? h('div', {}, o.items) : null, o.tracking ? h('div', {}, `🚚 ${o.courier || ''} · تتبع: ${o.tracking}`) : null)));
      }).catch(e => { body.textContent = '⚠️ ' + e.message; done = false; }); };
    return d;
  }
  function orderCheck(ordInput, phone) {
    const out = h('div', { class: 'small' }); let tm;
    ordInput.addEventListener('input', () => { clearTimeout(tm); out.textContent = ''; const v = orderNo(ordInput.value); if (!orderOk(v)) return;
      tm = setTimeout(async () => { out.textContent = `بيتأكد من ${storeName()}…`;
        try { const r = await sallaApi('order', { ref: v, phone }); if (!r.found) { out.style.color = '#b3261e'; out.textContent = `⚠️ الرقم ده مش لاقيينه في ${storeName()} — راجعه`; return; }
          const o = r.order; out.style.color = r.sameCustomer ? '#2e7d32' : '#b3261e';
          out.textContent = (r.sameCustomer ? '✓ الطلب موجود لنفس العميل' : `⚠️ الطلب موجود بس لعميل تاني (${r.customerName || ''})`) + ` · ${String(o.date).slice(0, 10)} · ${fmt(o.total)} ${curSign()} · ${o.items || ''}`;
        } catch (e) { out.textContent = '⚠️ ' + e.message; } }, 700); });
    return out;
  }
  function couponBtn(c, cart, note) {
    const out = h('div', { class: 'small' });
    const b = h('button', { class: 'btn small', type: 'button', style: 'width:100%' }, '🎟️ اعمل كوبون خصم 10% للعميل ده (صالح 3 أيام، مرة واحدة)');
    b.onclick = async () => { b.disabled = true; out.textContent = `بيعمل الكوبون في ${storeName()}…`;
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
    const phone = cart ? cart.p : c.id, tpls = cart ? cartTpl : tplsOf(c);
    const tplSel = h('select', {}, tpls.map((t, i) => h('option', { value: i }, t.n)));
    tplSel.value = String(cart ? seedIdx(cart.p, tpls.length) : pickTpl(c.id, tpls));
    const wa = waBtn({ p: phone, n: c.n, k: cart ? 'cart' : 'cust', ref: cart ? cart.id : '' }, cart ? cartMsg(cart, +tplSel.value) : custMsg(c, +tplSel.value), 'فتح واتساب', () => upd());
    tplSel.onchange = () => { wa.href = waHref(phone, cart ? cartMsg(cart, +tplSel.value) : custMsg(c, +tplSel.value)); };
    const sel = h('select', {}, Object.entries(ST).map(([k, v]) => h('option', { value: k }, v)));
    const ord = h('input', { inputmode: orderKeys(), placeholder: 'مثال: ' + orderSample() });
    const when = h('input', { type: 'datetime-local' });
    { const d = new Date(opts.when || Date.now()); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); when.value = d.toISOString().slice(0, 16);
      const mn = new Date(Date.now() - 7 * 864e5); mn.setMinutes(mn.getMinutes() - mn.getTimezoneOffset()); when.min = mn.toISOString().slice(0, 16); }
    const next = h('input', { type: 'date' }), note = h('textarea', { rows: 4, placeholder: 'مثال: سأل عن مسك سلك وهل فيه حجم أكبر، قلتله متوفر 100مل بـ 96 ريال، قال هيطلب آخر الشهر بعد الراتب.' });
    const interest = h('input', { placeholder: 'أسماء المنتجات اللي عجبته' }), obj = h('select', {}, OBJ.map(o => h('option', { value: o }, o || '— مفيش —')));
    const msg = h('p', { class: 'small', style: 'color:#b3261e' });
    let shot = null;
    const save = h('button', { class: 'btn primary', style: 'width:100%;margin-top:12px' }, 'حفظ التواصل'), rest = h('div', { style: 'margin-top:8px' }), hint = h('p', { class: 'small', hidden: true }, NOWA_HINT);
    const zone = shotZone(opts.fromChat ? 'رجعت من الشات؟ دوس هنا واختار آخر لقطة' : 'ارفع سكرين شوت المحادثة', s => { shot = s; });
    const upd = () => { next.value = FOLLOW[sel.value] ? addDays(FOLLOW[sel.value]) : ''; if (!shot && opened(phone)) { zone.setLabel('سكرين اختياري — إنت فتحت له الواتساب من هنا'); zone.el.style.opacity = .7; }
      const no = sel.value === 'nowa'; rest.hidden = no; hint.hidden = !no; save.textContent = no ? NOWA_SAVE : 'حفظ التواصل'; };
    sel.onchange = upd; if (opts.st) sel.value = opts.st; upd();
    ord.addEventListener('input', () => { if (orderOk(orderNo(ord.value)) && sel.value !== 'sold') { sel.value = 'sold'; upd(); } });
    let close;
    save.onclick = async () => {
      let o = orderNo(ord.value); const st = sel.value, n = note.value.trim().slice(0, 1500), nx = next.value;
      if (st === 'nowa') { close(); return cart ? noWa('cart', cart.id, phone, c.n) : noWa('cust', c.id, phone, c.n); }
      if (n.length < 15 && !['noanswer', 'wrong'].includes(st)) return msg.textContent = 'اكتب تقرير المحادثة: العميل قال إيه وإنت رديت بإيه (سطر على الأقل).';
      if (!shot && !opened(phone)) return msg.textContent = 'افتح الواتساب للعميل من زرار التطبيق الأول — أو ارفع سكرين شوت من المحادثة.';
      if (st === 'sold' && !orderOk(o)) return msg.textContent = `اكتب رقم الطلب من ${storeName()} صح زي ما هو مكتوب هناك (مثال: ${orderSample()}).`;
      const wD = new Date(when.value || Date.now());
      if (isNaN(wD) || wD > new Date(Date.now() + 6e4)) return msg.textContent = 'وقت التواصل مش مظبوط.';
      const w = wD.toISOString(), wDay = ymd(wD);
      save.disabled = true; msg.textContent = 'جاري الحفظ…'; if (st === 'sold') o = await realNo(R, brand.id, o);
      try {
        const b = F.writeBatch(db), cref = F.doc(col('contacts'));
        const lref = F.doc(db, 'leads', phone + '__' + em.replace(/[^a-z0-9]/gi, '_'));
        const ld = await R.one('leads', lref.id).catch(() => null);
        const own = P.ownedBy(await R.one(cart ? 'carts' : 'customers', cart ? cart.id : c.id).catch(x => { if (x.code === 'permission-denied') return null; throw x; }), em);
        b.set(cref, { p: phone, n: c.n || '', c: c.c || '', rep: em, repName: name, at: F.serverTimestamp(), when: w, day: today, st, order: o, verified: false, next: nx || '', note: n,
          interest: interest.value.trim().slice(0, 200), objection: obj.value, value: 0, tpl: (tpls[+tplSel.value] || {}).n || '', hasProof: !!shot, ...(shot ? {} : { proofBy: 'wa-open' }),
          ...(opts.replaces ? { replaces: opts.replaces } : {}), ...(cart ? { cart: cart.id, cartTotal: cart.total } : {}) });
        if (shot) b.set(F.doc(db, 'proofs', cref.id), { rep: em, proof: shot });
        // اتنقل لزميل بعد ما اتبعتله: التقرير بيتسجل (وبيفك قفل الإرسال) من غير لمس كارت العميل، لأن القواعد بترفض الحفظة كلها
        if (own && cart) b.update(F.doc(db, 'carts', cart.id), { st, next: nx || '', lc: today, ln: n.slice(0, 120), ...(cart.firstContact ? {} : { firstContact: new Date().toISOString() }), ...(st === 'sold' ? { repOrder: o } : {}) });
        else if (own) b.update(F.doc(db, 'customers', c.id), { st, next: nx || null, lc: today, ln: n.slice(0, 120) });
        if (st === 'sold') b.set(F.doc(db, 'followups', 'r' + o), { p: phone, n: c.n, c: c.c || '', rep: em, via: cart ? 'cart' : 'cust', soldBy: em, order: o, value: 0, orderAt: today, due: addDays(30), type: 'sat', status: 'wait', tries: 0, src: 'rep' });
        if (!cart && (plan.ids || []).includes(c.id) && !(plan.done || []).includes(c.id)) { plan.done = [...(plan.done || []), c.id]; b.update(F.doc(db, 'plans', plan.id || `${em}__${today}`), { done: plan.done }); }
        await b.commit(); await markLogged(phone); bump(opts.replaces ? null : (cart ? 'carts' : 'cust'), st === 'sold');
        if (own || ld || st === 'sold') try { const lb = F.writeBatch(db); if (leadWrite(lb, lref, ld, { p: phone, n: c.n, c: c.c }, st, { when: w, wDay, note: n, ord: o, cid: cref.id })) await lb.commit(); } catch (x) { console.warn('lead', x); }
        if (cart) Object.assign(cart, { st, next: nx || '', lc: today, ln: n, firstContact: cart.firstContact || new Date().toISOString() }); else Object.assign(c, { st, next: nx, ln: n });
        close(); toast(st === 'sold' ? 'اتسجلت البيعة ✓' : !own && !ld ? 'اتسجل ✓ — العميل مش في قايمتك دلوقتي، فمش هيدخل متابعاتك' : LEAD_ST.includes(st) ? `اتسجل ✓ — ودخل متابعاتك ${leadWin} أيام` : 'اتسجل ✓'); reload();
      } catch (x) { save.disabled = false; msg.textContent = 'ما اتحفظش: ' + (x.code || x.message); }
    };
    close = dialog(h('b', { style: 'font-size:1.15em' }, c.n || phone), h('div', { class: 'muted small', dir: 'ltr', style: 'text-align:end' }, '+' + phone),
      field('رسالة الواتساب', tplSel), h('div', { class: 'ff-files' }, wa),
      field('النتيجة', sel), hint, rest, save, msg);
    rest.append(couponBtn({ id: phone, n: c.n }, cart, note), sallaBox(phone),
      field('💰 لو اشترى: رقم الطلب في ' + storeName(), ord, `كتابة الرقم بتسجّلها «اشترى» — والقيمة والمنتجات بنسحبها من ${storeName()} ونتأكد منها`), orderCheck(ord, phone),
      field('وقت التواصل الفعلي (لو كلمته قبل كده غيّره)', when), field('يرجع لقائمة العملاء يوم (المتابعة الأيام الجاية بتبقى من «متابعاتي»)', next),
      h('div', { class: 'ff-files' }, chatBtn(phone, '💬 افتح المحادثة عشان تصوّرها', '')), zone.el,
      h('div', { class: 'f' }, '⚡ تقرير جاهز (دوسة واحدة)', quick(note, v => { if (ST[v]) { sel.value = v; upd(); } })),
      field('تقرير المحادثة (إجباري) — العميل قال إيه وإنت رديت بإيه', note), field('المنتجات اللي سأل عنها أو مهتم بيها', interest), field('سبب عدم الشراء / اعتراض العميل', obj));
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
    const chips = h('div', { class: 'fchips' }), ord = h('input', { inputmode: orderKeys(), placeholder: 'مثال: ' + orderSample() });
    const note = h('textarea', { rows: 3, placeholder: 'مثال: لسه ماردّش على العرض، قال هيطلب بعد الراتب.' }), msg = h('p', { class: 'small', style: 'color:#b3261e' });
    const setSt = v => { st = v; chips.replaceChildren(...[...FST, ['nowa', '📵 مفيهوش واتساب']].map(([k, t]) => h('button', { type: 'button', class: 'fchip' + (k === 'sold' ? ' sold' : '') + (k === v ? ' on' : ''), onclick: () => setSt(k) }, k === 'sold' ? '💰 اشترى' : t)));
      const no = v === 'nowa'; rest.hidden = no; hint.hidden = !no; save.textContent = no ? NOWA_SAVE : 'حفظ المتابعة'; };
    const save = h('button', { class: 'btn primary', style: 'width:100%;margin-top:12px' }, 'حفظ المتابعة'), rest = h('div', { style: 'margin-top:8px' }), hint = h('p', { class: 'small', hidden: true }, NOWA_HINT); let close;
    setSt(st);
    ord.addEventListener('input', () => { if (orderOk(orderNo(ord.value)) && st !== 'sold') setSt('sold'); });
    const zone = shotZone('سكرين شوت (اختياري)', s => { shot = s; });
    save.onclick = async () => {
      const n = note.value.trim().slice(0, 1500); let o = orderNo(ord.value);
      if (st === 'nowa') { close(); return noWa('lead', l.id, l.p, l.n); }
      if (st !== 'noanswer' && n.length < 8) return msg.textContent = 'اكتب لقيت إيه (سطر صغير).';
      if (st === 'sold' && !orderOk(o)) return msg.textContent = `اكتب رقم الطلب من ${storeName()} صح زي ما هو مكتوب هناك (مثال: ${orderSample()}).`;
      save.disabled = true; msg.textContent = 'جاري الحفظ…'; if (st === 'sold') o = await realNo(R, brand.id, o);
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
      h('div', { class: 'ff-files' }, chatBtn(l.p, 'افتح المحادثة وشوف وصلت لفين')),
      h('div', { class: 'f' }, 'العميل وصل لإيه؟', chips), hint, rest, save, msg);
    rest.append(field('💰 لو اشترى: رقم الطلب في ' + storeName(), ord, 'كتابة الرقم بتسجّلها بيعة — والقيمة والمنتجات بنسحبها من ' + storeName()), orderCheck(ord, l.p),
      h('div', { class: 'f' }, '⚡ تقرير جاهز (دوسة واحدة)', quick(note, v => { if (FST.some(x => x[0] === v)) setSt(v); })),
      field('لقيت إيه؟ (التقرير)', note), zone.el);
  }
  // رضا العملاء (satDialog)
  function satDialog(f, fromChat) {
    const tplSel = h('select', {}, SAT_TPL.map((t, i) => h('option', { value: i }, t.n))); tplSel.value = String(seedIdx(f.p, SAT_TPL.length));
    const wa = waBtn({ p: f.p, n: f.n, k: 'sat', ref: f.id }, satMsg(f, +tplSel.value), 'فتح واتساب');
    tplSel.onchange = () => { wa.href = waHref(f.p, satMsg(f, +tplSel.value)); };
    const ans = h('select', {}, h('option', { value: 'yes' }, 'رد'), h('option', { value: 'no' }, 'ما ردّ'), h('option', { value: 'nowa' }, '📵 مفيهوش واتساب'));
    let r = 0, shot = null;
    const stars = h('div', { class: 'ff-files' }), drawStars = () => stars.replaceChildren(...[1, 2, 3, 4, 5].map(i => h('button', { type: 'button', class: 'btn', style: 'font-size:22px;min-width:44px', onclick: () => { r = i; drawStars(); } }, i <= r ? '★' : '☆'))); drawStars();
    const onT = h('select', {}, h('option', { value: '1' }, 'أيوه'), h('option', { value: '0' }, 'لأ، اتأخر')), exp = h('select', {}, h('option', { value: '1' }, 'أيوه'), h('option', { value: '0' }, 'لأ'));
    const form = h('div', {}, h('div', { class: 'f' }, 'تقييم العميل', stars), field('التوصيل في المعاد؟', onT), field('المنتج زي ما توقّع؟', exp));
    const rest = h('div', { style: 'margin-top:8px' }), hint = h('p', { class: 'small', hidden: true }, NOWA_HINT);
    ans.onchange = () => { const no = ans.value === 'nowa'; form.style.display = ans.value === 'yes' ? '' : 'none'; rest.hidden = no; hint.hidden = !no; save.textContent = no ? NOWA_SAVE : 'حفظ'; };
    const aud = h('input', { type: 'file', accept: 'audio/*,.opus,.ogg,.m4a,.mp3,.aac' }), star = h('input', { type: 'checkbox' });
    const nOrdI = h('input', { inputmode: orderKeys(), placeholder: 'سيبه فاضي لو ماطلبش' }), note = h('textarea', { rows: 3, placeholder: 'العميل قال إيه بالظبط؟ أي ملاحظة على المنتج أو التوصيل أو التغليف' });
    const zone = shotZone(fromChat ? 'رجعت من الشات؟ دوس هنا واختار آخر لقطة (إجباري)' : 'ارفع سكرين شوت المحادثة (إجباري)', s => { shot = s; }), msg = h('p', { class: 'small', style: 'color:#b3261e' });
    const save = h('button', { class: 'btn primary', style: 'width:100%;margin-top:12px' }, 'حفظ'); let close;
    save.onclick = async () => {
      const a = ans.value, n = note.value.trim().slice(0, 1500);
      if (a === 'nowa') { close(); return noWa('sat', f.id, f.p, f.n); }
      if (!shot) return msg.textContent = 'لازم سكرين شوت.';
      if (a === 'yes' && !r) return msg.textContent = 'اختار التقييم من 1 لـ 5.';
      if (a === 'yes' && n.length < 10) return msg.textContent = 'اكتب العميل قال إيه.';
      let audio = ''; const af = aud.files[0];
      if (af) { if (af.size > 650000) return msg.textContent = 'الفويس كبير (أكتر من دقيقتين تقريباً) — اكتب قال إيه وصوّر الشات بدل ما ترفعه.';
        audio = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result)); fr.onerror = rej; fr.readAsDataURL(af); }); }
      const isStar = star.checked && a === 'yes'; let nOrd = orderNo(nOrdI.value);
      if (nOrd && !orderOk(nOrd)) return msg.textContent = 'رقم الطلب الجديد مش مظبوط.';
      save.disabled = true; nOrd = await realNo(R, brand.id, nOrd); save.disabled = false;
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
      field('رسالة الواتساب', tplSel), h('div', { class: 'ff-files' }, wa), field('رد العميل؟', ans), form, hint, rest, save, msg);
    rest.append(field('🎤 العميل قيّم بفويس؟ ارفعه (اختياري)', aud, 'من الواتساب: دوس مطوّل على الفويس ← مشاركة ← احفظه في الملفات، وارفعه من هنا.'),
      h('label', { class: 'f', style: 'flex-direction:row;gap:8px;align-items:center' }, star, '⭐ تقييم مميز — ينفع نستخدمه في التسويق'),
      field(`💰 طلب تاني؟ رقم الطلب الجديد في ${storeName()} (لو فيه)`, nOrdI, 'بيتحسب بيعة ليك بعد ما نتأكد منه من ' + storeName()), field('تقرير المحادثة (إجباري)', note),
      h('div', { class: 'ff-files' }, chatBtn(f.p, '💬 افتح المحادثة عشان تصوّرها', '')), zone.el);
  }
  // الرقم مفيهوش واتساب
  function noWa(kind, ref, p, n) {
    let close; const out = h('p', { class: 'small' });
    const ok = h('button', { class: 'btn primary', style: 'width:100%' }, 'أيوه، مفيهوش واتساب');
    ok.onclick = async () => { ok.disabled = true;
      try {
        const one = (c, id) => R.one(c, id).catch(() => null);
        const [cust, cart, sat, lead] = await Promise.all([one('customers', p), kind === 'cart' ? one('carts', ref) : null, kind === 'sat' ? one('followups', ref) : null, kind === 'lead' ? one('leads', ref) : null]);
        const row = { p, n: n || '', c: '', rep: em, repName: name, at: F.serverTimestamp(), when: new Date().toISOString(), day: today, st: 'nowa', order: '', verified: false, next: '', note: NOWA, hasProof: false, prev: before({ cust, cart, sat, lead }), ...(kind === 'cart' ? { cart: ref } : kind === 'sat' ? { followup: ref } : kind === 'lead' ? { lead: ref } : {}) };
        const cref = await F.addDoc(col('contacts'), row), sent = pend.filter(x => x.p === p && x.id).map(x => x.id);
        const tries = [];
        if (kind === 'cart') tries.push(F.updateDoc(F.doc(db, 'carts', ref), { st: 'nowa', next: '', lc: today, ln: NOWA }));
        if (kind === 'sat') tries.push(F.updateDoc(F.doc(db, 'followups', ref), { status: 'nowa', doneAt: new Date().toISOString() }));
        if (kind === 'lead') tries.push(F.updateDoc(F.doc(db, 'leads', ref), { status: 'closed', lastNote: NOWA, lastAt: new Date().toISOString() }));
        tries.push(F.updateDoc(F.doc(db, 'customers', p), { st: 'nowa', next: '', lc: today, ln: NOWA }));
        await Promise.allSettled(tries);
        if (kind === 'cust' && (plan.ids || []).includes(p) && !(plan.done || []).includes(p)) { plan.done = [...(plan.done || []), p]; F.updateDoc(F.doc(db, 'plans', plan.id || `${em}__${today}`), { done: plan.done }).catch(() => {}); }
        await markLogged(p); bump(kind === 'cart' ? 'carts' : kind === 'sat' ? 'sat' : kind === 'lead' ? 'follow' : 'cust', false);
        close(); reload();
        undoToast(`${n || '+' + p} اتشال من مهامك`, async () => {
          await giveBack({ ...row, id: cref.id });
          for (const id of sent) F.updateDoc(F.doc(db, 'sends', id), { logged: false }).catch(() => {});
        }, { secs: 20 });
      } catch (x) { ok.disabled = false; out.textContent = 'ما اتحفظش: ' + (x.code || x.message); } };
    close = dialog(h('b', {}, '📵 الرقم مفيهوش واتساب؟'), h('p', { class: 'small', style: 'line-height:1.8' }, `${n || ''} — +${p}`, h('br'), 'العميل هيتشال من مهامك ويروح للإدارة تتصل بيه. دوس بس لو واتساب قالك «الرقم غير مسجل على واتساب».', h('br'), 'لو طلعت غلطة: رجّعه من «📵 اتشالوا من مهامك» تحت في المهام.'),
      ok, h('button', { class: 'btn', type: 'button', style: 'width:100%;margin-top:8px', onclick: () => close() }, 'لأ، سيبه في مهامي'), out);
  }
  // ترجيع اللي اتعلّم بالغلط (قريب أو من أيام): بيرجع لنفس مكانه في المهام
  async function giveBack(c) { await restoreNowa(R, c, { today, satExpire }); await reload(); }
  const backBtn = c => { const b = h('button', { class: 'btn small noprint', type: 'button', onclick: async () => {
    if (!await uiConfirm(`ترجّع ${c.n || '+' + c.p} لمهامك؟ هيظهر تاني وتقدر تبعتله واتساب.`, { ok: 'رجّعه' })) return;
    b.disabled = true; try { await giveBack(c); toast('رجع لمهامك ✓'); } catch (x) { b.disabled = false; toast('ما رجعش: ' + (x.code || x.message)); } } }, '↩️ رجّعه لمهامي'); return b; };
  // آخر 14 يوم: مين اتشال من المهام عشان «مفيهوش واتساب»
  async function removedBox(host) {
    const of = st => R.list('contacts', F.where('rep', '==', em), F.where('st', '==', st));
    const L = M.undone((await Promise.all([of('nowa'), of('undo')])).flat()).filter(x => x.day >= addDays(-14)).sort((a, b) => String(b.when).localeCompare(String(a.when)));
    if (L.length) host.replaceChildren(h('details', { class: 'card' }, h('summary', {}, h('b', {}, `📵 اتشالوا من مهامك: ${L.length}`), h('span', { class: 'sub' }, ' · علّمتهم «مفيهوش واتساب» آخر 14 يوم')),
      L.map(x => h('div', { class: 'r line' }, h('div', { class: 'grow' }, h('b', {}, x.n || 'عميل'), h('div', { class: 'sub', dir: 'ltr', style: 'text-align:end' }, `+${x.p} · ${x.day.slice(5)}`)), viewAs ? null : backBtn(x)))));
  }

  // تقرير اليوم للجروب
  async function sendReport() {
    const C = M.undone(await get(F.query(col('contacts'), F.where('rep', '==', em), F.where('day', '==', today))));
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
  const C = makeCards({ R, team, today, rep: em, watch: !!viewAs, act: { wa: waBtn, custMsg, cartMsg, satMsg, log: logDialog, sat: satDialog, follow: followDialog,
    proofLead: async l => { if (!viewAs) window.open(waHref(l.p), '_blank', 'noopener'); const c = (await R.one('customers', l.p).catch(() => null)) || { id: l.p, n: l.n, c: l.c }; logDialog(c, null, { when: l.from + 'T12:00:00', fromChat: true }); },
    voidLead: async l => { try { await F.updateDoc(F.doc(db, 'leads', l.id), { status: 'void', closedAt: new Date().toISOString() }); l.status = 'void'; draw();
      undoToast(`${l.n || l.p}: اتسجل إنك ماكلمتوش`, async () => { await F.updateDoc(F.doc(db, 'leads', l.id), { status: 'needproof', closedAt: null }); l.status = 'needproof'; draw(); }); } catch { toast('ما اتحفظش'); } } } });
  const back = (t, sub) => h('div', { class: 'card stick r' }, h('button', { class: 'btn', type: 'button', onclick: goHome }, '→ رجوع'), h('div', { class: 'grow', style: 'text-align:end' }, h('div', { class: 'nm' }, t), sub ? h('div', { class: 'sub' }, sub) : null));
  const intro = (t, s) => h('div', { class: 'card gold' }, h('b', {}, t), h('div', { class: 'sub', style: 'margin-top:4px;line-height:1.8' }, s));
  const note = t => h('div', { class: 'card center sub' }, t);
  // اللي اتواصل معاهم الأول وبعدين الباقي (زي القديم)
  const split = (hit, rest, card, doneTx) => [divider('اتواصلت معاهم', hit.length), ...(hit.length ? hit.map(card) : [note('لسه مابعتّش لحد.')]), divider('الباقي', rest.length), ...(rest.length ? rest.map(card) : [h('div', { class: 'card center' }, doneTx)])];

  // بعتّلهم ومستني تقريرهم. full: القايمة كلها، غير كده المتأخر بس (بيظهر فوق أي شاشة)
  function pendList(full) {
    const over = deadline().over && !!team.lockAfterShift, old = pend.filter(x => x.day < today || over), now = full ? pend.filter(x => !old.includes(x)) : [];
    const row = x => h('div', { class: 'r line' }, h('div', { class: 'grow' }, h('b', {}, x.n || x.p), h('div', { class: 'sub' }, `${KIND[x.k] || 'عميل'} · اتبعتله ${x.day < today ? x.day + ' ' : ''}${timeTx(x.at)}`)), chatBtn(x.p, ''), h('button', { class: 'btn g', type: 'button', onclick: () => logPend(x) }, 'اكتب التقرير'));
    return [old.length ? h('div', { class: 'card red' }, h('div', { class: 'nm neg' }, `⛔ بعتّلهم ولسه ما بعتّش تقرير: ${old.length}`), h('div', { class: 'sub' }, 'الدوام خلص عليهم — اكتب تقريرهم الأول، مش هتقدر تبعت لعميل جديد غير لما تخلّصهم.'), old.map(row)) : null,
      now.length ? h('div', { class: 'card gold' }, h('div', { class: 'nm' }, `📨 بعتّلهم النهارده — تابع ردودهم لحد آخر الدوام: ${now.length}`), h('div', { class: 'sub' }, `أول ما العميل يرد كمّل معاه من هنا، واكتب التقرير قبل ${team.shiftEnd || '17:00'}. اللي ما يردّش اكتب تقريره «ما رد».`), now.map(row)) : null].filter(Boolean);
  }
  async function logPend(x) {
    if (x.k === 'cart' && x.ref) { const k = await R.one('carts', x.ref).catch(() => null); if (k) return logDialog({ id: k.p, n: k.n, c: k.c }, k, { when: x.at }); }
    if (x.k === 'sat' && x.ref) { const f = await R.one('followups', x.ref).catch(() => null); if (f) return satDialog(f); }
    const c = (await R.one('customers', x.p).catch(() => null)) || { id: x.p, n: x.n };
    logDialog(c, null, { when: x.at });
  }
  function repliesBox() {
    if (!D.reps.length) return note('مفيش ردود محوّلة ليك دلوقتي ✓');
    return h('div', { class: 'card gold' }, h('div', { class: 'nm' }, `📩 عملاء ردّوا ومحوّلين لك: ${D.reps.length}`), h('div', { class: 'sub' }, 'ردّوا على رقم الشركة — رد عليهم الأول.'),
      D.reps.slice().sort((a, b) => M.atMs(a) - M.atMs(b)).map(r => h('div', { class: 'r line' }, h('div', { class: 'grow' }, h('b', {}, r.n || r.p), h('div', { class: 'sub' }, `حوّله ${r.fromName || ''}${M.atMs(r) ? ' · ' + timeTx(M.atMs(r)) : ''}${r.note ? ' — ' + r.note : ''}`)), chatBtn(r.p, ''),
        h('button', { class: 'btn g', type: 'button', onclick: async () => {
          try { await F.updateDoc(F.doc(db, 'replies', r.id), { status: 'done', doneAt: new Date().toISOString() }); D.reps = D.reps.filter(x => x !== r);
            const c = await R.one('customers', r.p).catch(() => null); draw(); if (c) logDialog(c);
            undoToast(`${r.n || r.p}: اتعلّم إنك رديت عليه`, async () => { await F.updateDoc(F.doc(db, 'replies', r.id), { status: 'open', doneAt: null }); D.reps = [...D.reps, r]; if (!dlgOpen()) draw(); }); } catch { toast('ما اتحفظش'); } } }, 'تم الرد'))));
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
    return h('div', { class: 'card' }, h('div', { class: 'r' }, h('b', { class: 'grow' }, rankTx), streak ? tag(`🔥 ${streak} يوم ورا بعض`, 'warn') : null),
      h('div', { class: 'bars' }, vals.map(v => h('div', {}, h('span', { class: 'sub' }, v.c || ''), h('i', { class: v.d === today ? 'on' : '', style: `height:${Math.max(3, Math.round(70 * v.c / mx))}px` }), h('span', {}, v.s ? '💰' + v.s : ''), h('span', { class: 'sub' }, DAY[new Date(v.d + 'T12:00:00Z').getUTCDay()])))),
      h('div', { class: 'nums' }, h('div', {}, h('div', { class: 'big' }, mC), h('div', { class: 'sub' }, `تواصل الشهر ده${tg.contacts ? ` من ${tg.contacts}` : ''}`)), h('div', {}, h('div', { class: 'big' }, mS), h('div', { class: 'sub' }, `بيعات الشهر${tg.orders ? ` من ${tg.orders}` : ''}`)),
        reps.length > 1 ? h('div', { class: 'grow', style: 'min-width:150px' }, h('div', { class: 'sub' }, 'ترتيب النهارده'), tToday.map((x, i) => h('div', { class: 'r rank' }, h('span', { class: 'grow' }, `${['🥇', '🥈', '🥉'][i] || '•'} ${x.n}`), h('b', {}, x.c)))) : null),
      tg.contacts ? h('div', { class: 'prog' }, h('i', { style: `width:${Math.min(100, Math.round(100 * mC / tg.contacts))}%` })) : null);
  }
  // بيعاتي المؤكدة (بعد التأكد من سلة): بتتقري مرة لكل تحديث
  async function mySales(host) {
    const S = motD, w0 = addDays(-6), m0 = today.slice(0, 8) + '01', from = m0 < w0 ? m0 : w0;
    S.sales ||= Promise.all([get(F.query(col('contacts'), F.where('rep', '==', em), F.where('st', '==', 'sold'))), get(F.query(col('carts'), F.where('rep', '==', em), F.where('outcome', '==', 'won')))])
      .then(([contacts, carts]) => M.salesFrom({ contacts, carts, leads: D.leads }, em, from, today).list);
    const all = await S.sales, wk = all.filter(x => x.day >= w0), mo = all.filter(x => x.day >= m0), val = a => fmt(a.reduce((s, x) => s + x.value, 0));
    host.replaceChildren(h('details', { class: 'card' }, h('summary', {}, h('b', {}, `💰 بيعاتك المؤكدة — الأسبوع: ${wk.length} بـ ${val(wk)} ${curSign()} · الشهر: ${mo.length} بـ ${val(mo)}`)),
      h('div', { class: 'sub', style: 'margin-top:6px' }, `بتتحسب بس بعد ما نتأكد من ${storeName()} — كل طلب مرة واحدة.`),
      mo.length ? h('div', { class: 'table-wrap' }, h('table', {}, h('tr', {}, ['اليوم', 'العميل', 'الطلب', 'القيمة', 'اتحسبت إزاي'].map(x => h('th', {}, x))),
        mo.map(x => h('tr', {}, h('td', {}, x.day.slice(5)), h('td', {}, x.n.trim()), h('td', { dir: 'ltr' }, x.order), h('td', {}, fmt(x.value)), h('td', { class: 'small' }, x.how))))) : h('div', { class: 'sub' }, 'لسه مفيش بيعات مؤكدة الشهر ده — أول بيعة جاية 💪')));
  }

  function hub() {
    const G = groups(), d_ = deadline(), late = d_.mins <= 15;
    const keys = ['cust', 'sat', 'carts'].filter(can), sum = f => keys.reduce((a, k) => a + G[k][f].length, 0), tot = sum('all'), totD = sum('hit');
    const over = pend.filter(x => x.day < today || d_.over).length;
    const wide = (cls, ic, t, n, fn) => h('button', { type: 'button', class: 'cap wide ' + cls, onclick: fn }, h('span', { class: 'ic' }, ic), h('span', { class: 't' }, t), h('span', { class: 'n' }, n));
    const cap = (k, ic, t, g, sub, red) => { const n = g.all.length, d = g.hit.length, full = n && d >= n;
      if (full && !viewAs) once('cheer_' + k, () => setTimeout(() => toast(`عاش! خلّصت ${t} 👏`), 300));
      return h('button', { type: 'button', class: 'cap' + (red ? ' red' : '') + (full ? ' ok' : ''), onclick: () => nav('today', k) }, h('span', { class: 'ic' }, ic), h('span', { class: 't' }, t),
        h('span', { class: 'n' }, n ? ['خلّصت ', h('b', {}, d), ` من ${n}`] : 'مفيش النهارده'), h('span', { class: 'bar' }, h('i', { style: `width:${n ? Math.round(100 * d / n) : 0}%` })), sub ? h('span', { class: 's' }, sub) : null); };
    const sales = h('div'), gone = h('div'); mySales(sales).catch(() => {}); removedBox(gone).catch(() => {});
    return [
      h('div', { class: 'card' }, h('div', { class: 'r' }, h('div', { class: 'grow' }, h('div', { class: 'sub' }, `مهام النهارده ${today}`), h('div', { class: 'big' }, `${totD} / ${tot}`)),
        team.notice?.text ? h('button', { class: 'btn neg', type: 'button', onclick: showNotice }, '⚠️ التعليمات') : null),
        h('div', { class: 'prog' }, h('i', { style: `width:${tot ? Math.round(100 * totD / tot) : 0}%` })),
        dl(d_.over ? `⏰ الدوام خلص الساعة ${d_.end}` : `⏰ الدوام لحد ${d_.end} — فاضل ${d_.txt}`, d_.over ? 'bad' : d_.mins < 90 ? 'warn' : '')),
      motD.sent ? dl([`📤 تقرير النهارده اتبعت الساعة ${timeTx(motD.sent.at)} ✓ — `, h('a', { href: '#', onclick: e => { e.preventDefault(); sendReport(); } }, 'ابعته تاني')])
        : wide(late ? 'red' : 'gold', '📤', 'تقرير اليوم للجروب', [late ? h('b', {}, 'وقته دلوقتي — ') : null, 'دوسة واحدة والتقرير يتجمّع لوحده'], sendReport),
      D.reps.length ? wide('red', '📩', 'عملاء ردّوا ومحوّلين لك', [h('b', {}, D.reps.length), ' — رد عليهم الأول'], () => nav('today', 'reps')) : null,
      pend.length ? wide(over ? 'red' : 'gold', over ? '⛔' : '📨', 'بعتّلهم ومستني تقريرهم', [h('b', {}, pend.length), over ? ` — منهم ${over} الدوام خلص عليهم` : ' — تابع ردودهم واكتب التقرير'], () => nav('today', 'pend')) : null,
      h('div', { class: 'caps' },
        can('cust') ? cap('cust', '👥', 'عملاء اليوم', G.cust, plan.late?.length ? `${plan.late.length} متأخر من أيام فاتت` : 'عملاء قدام نرجّعهم يشتروا', plan.late?.length) : null,
        can('sat') ? cap('sat', '⭐', 'رضا العملاء', G.sat, G.sat.backlog ? `اسألهم عن تجربتهم — و${G.sat.backlog} مستنيين الأيام الجاية` : 'استلموا طلبهم — اسألهم عن تجربتهم') : null,
        can('carts') ? cap('carts', '🛒', 'السلات المتروكة', G.carts, 'سابوا منتجات في السلة ماكملوش') : null,
        can('leads') ? cap('leads', '🔁', 'متابعات النهارده', G.leads, 'افتح المحادثة واكتب لقيت إيه') : null),
      G.need.length ? wide('red', '✍️', 'محتاجين إثبات', [h('b', {}, G.need.length), ' — كلّمتهم قبل كده وماتسجلوش'], () => nav('today', 'need')) : null,
      G.cust.all.length && G.cust.hit.length >= G.cust.all.length && (plan.queue || []).length ? wide('gold', '➕', 'خلّصت عملاء اليوم 👏 هات 5 كمان', `فاضل ${plan.queue.length} عميل في الدور`, async e => {
        const b = e.currentTarget; b.disabled = true; const add = plan.queue.slice(0, 5), rest = plan.queue.slice(5);
        try { await F.updateDoc(F.doc(db, 'plans', plan.id || `${em}__${today}`), { ids: [...plan.ids, ...add], queue: rest }); toast(`اتضاف ${add.length} عملاء ✓`); reload(); } catch (x) { b.disabled = false; toast('ما اتحفظش: ' + (x.code || x.message)); } }) : null,
      viewAs ? null : wide('', '➕', 'طلب إضافة طلب شراء خارجي', 'عميل اشترى عن طريقك والطلب ماتحسبش ليك؟', () => nav('orders')),
      sales, gone, motivation()];
  }
  function section(k) {
    const G = groups();
    if (k === 'cust') { const lateS = new Set(plan.late || []), dueS = new Set(plan.due || []), done = new Set(plan.done || []), rank = c => lateS.has(c.id) ? 0 : dueS.has(c.id) ? 1 : 2;
      const card = c => C.cust(c, { plan: true, done: done.has(c.id), waiting: !done.has(c.id) && sentSet().has(c.id), due: dueS.has(c.id), lateFrom: lateS.has(c.id) ? (plan.lateFrom || {})[c.id] : null });
      const hit = G.cust.hit, rest = G.cust.all.filter(c => !hit.includes(c)).sort((a, b) => rank(a) - rank(b));
      return [back('👥 عملاء اليوم', `خلّصت ${hit.length} من ${G.cust.all.length}`), G.cust.all.some(isProspect) ? intro('عملاء اشتروا قبل كده، وعملاء لسه مااشتروش.', 'اللي مكتوب عنده «ما اشترى» رحّب بيه وساعده في أول طلب، والباقي عرّفهم بالجديد أو بالمنتج اللي بيحبوه.') : intro('عملاء اشتروا مننا قبل كده.', 'كلّمهم نرجّعهم يشتروا تاني: عرّفهم بالجديد أو بالمنتج اللي بيحبوه.'), ...split(hit, rest, card, 'خلّصتهم كلهم 👏')]; }
    if (k === 'carts') { const hit = G.carts.hit, rest = P.byPriority(G.carts.all.filter(x => !hit.includes(x)));
      return [back('🛒 السلات المتروكة', `خلّصت ${hit.length} من ${G.carts.all.length}`), intro('دول عملاء حطوا منتجات في السلة وماكملوش الطلب.', 'اسألهم لو فيه حاجة وقّفتهم (الشحن، الدفع، سؤال عن المنتج) وساعدهم يكمّلوا.'), ...split(hit, rest, C.cart, 'مفيش سلات مستنية 👏')]; }
    if (k === 'sat') { const hit = G.sat.hit, rest = G.sat.all.filter(x => !hit.includes(x));
      return [back('⭐ رضا العملاء', `خلّصت ${hit.length} من ${G.sat.all.length}`), intro('دول عملاء استلموا طلبهم: المندوب سلّمهم امبارح (أو عدّى 10 أيام على تنفيذ الطلب لو شركة الشحن ماحدّثتش).', 'المطلوب نسألهم عن تجربتهم: الطلب وصل في معاده؟ المنتج زي ما توقعوا؟ يقيّموا من 1 لـ 5. مش رسالة بيع — لو فيه مشكلة سجّلها شكوى والإدارة هتتابعها.'), ...split(hit, rest, C.sat, 'مفيش حد مستني 👏')]; }
    if (k === 'leads') { const hit = G.leads.hit, rest = G.leads.all.filter(x => !hit.includes(x)).sort((a, b) => a.until.localeCompare(b.until));
      return [back('🔁 متابعات النهارده', `اتابعت ${hit.length} من ${G.leads.all.length} — افتح المحادثة واكتب لقيت إيه`), divider('محتاجين متابعة', rest.length), ...(rest.length ? rest.map(C.lead) : [h('div', { class: 'card center' }, 'تابعتهم كلهم النهارده 👏')]), divider('اتابعتهم النهارده', hit.length), ...(hit.length ? hit.map(C.lead) : [note('لسه.')])]; }
    if (k === 'need') return [back('✍️ محتاجين إثبات', `${G.need.length} عميل`), G.need.length ? C.needCard(G.need) : note('مفيش حد محتاج إثبات ✓')];
    if (k === 'pend') { const L = pendList(true); return [back('📨 بعتّلهم ومستني تقريرهم', `${pend.length} عميل`), ...(L.length ? L : [note('مفيش حد مستني تقرير ✓')])]; }
    if (k === 'reps') return [back('📩 عملاء ردّوا ومحوّلين لك'), repliesBox()];
    return hub();
  }

  // «تقريري»: كل اللي سجّلته في فترة، مع الإثبات والتعديل والتنزيل
  const RP = { from: today, to: today };
  function reportScreen() {
    const from = h('input', { type: 'date', value: RP.from }), to = h('input', { type: 'date', value: RP.to }), out = h('div', { class: 'stack' });
    const redo = async r => { const cart = r.cart ? await R.one('carts', r.cart).catch(() => null) : null; logDialog({ id: r.p, n: r.n, c: r.c || '' }, cart, { replaces: r.id, fromChat: true }); };
    const run = async () => {
      RP.from = from.value || today; RP.to = to.value || RP.from; out.replaceChildren(note('جاري التحميل…'));
      let all; try { all = await R.list('contacts', F.where('rep', '==', em)); } catch (e) { return out.replaceChildren(h('div', { class: 'card' }, `ما قدرنا نجيب التقرير (${e.code || e.message}).`)); }
      const a = Date.parse(RP.from + 'T00:00:00+03:00'), b = Date.parse(RP.to + 'T23:59:59+03:00') + 999;
      const rows = M.reportRows(M.undone(all).filter(r => { const t = M.atMs(r); return t >= a && t <= b; })), s = M.reportSummary(rows), k = (v, t) => h('div', {}, h('div', { class: 'big' }, v), h('div', { class: 'sub' }, t));
      const csv = () => { const x = h('a', { href: URL.createObjectURL(new Blob([M.reportCsv(rows)], { type: 'text/csv;charset=utf-8' })), download: `تقرير-${name}-${RP.from}-${RP.to}.csv` }); document.body.append(x); x.click(); setTimeout(() => { URL.revokeObjectURL(x.href); x.remove(); }, 500); };
      out.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'kp' }, k(s.total, 'تواصل'), k(s.sold, 'طلبات اتقفلت'), k(s.interested, 'مهتم'), k(s.noanswer, 'ما ردش'), k(s.notint, 'غير مهتم')),
        h('div', { class: 'r noprint', style: 'margin-top:10px' }, h('button', { class: 'btn p', type: 'button', disabled: !rows.length, onclick: csv }, 'تنزيل إكسيل (CSV)'), h('button', { class: 'btn', type: 'button', disabled: !rows.length, onclick: () => printNode(out) }, 'طباعة / PDF'))),
      rows.length ? h('div', { class: 'card table-wrap' }, h('table', { class: 'rep-t' }, h('thead', {}, h('tr', {}, ['الوقت', 'العميل', 'النتيجة', 'رقم الطلب', 'تقرير المحادثة', 'الإثبات'].map(x => h('th', {}, x)))), h('tbody', {}, rows.map(r => h('tr', {},
        h('td', { class: 'small' }, new Date(M.atMs(r)).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Riyadh' })), h('td', {}, r.n || 'عميل', h('div', { class: 'sub', dir: 'ltr' }, '+' + r.p)),
        h('td', {}, ST[r.st] || M.ST[r.st] || r.st, r.rating ? ' ' + '★'.repeat(r.rating) : '', r.star || r.inLib ? tag('⭐ مميز', 'warn') : null, r.hasAudio ? ' 🎤' : '', r.replaces ? h('span', { class: 'sub' }, ' (اتعدّل)') : null,
          P.canRedo(r, today) ? h('div', {}, h('button', { class: 'btn small noprint', type: 'button', onclick: () => redo(r) }, '✏️ رد بعدين؟ عدّل')) : r.st === 'nowa' && !viewAs ? h('div', {}, backBtn(r)) : null),
        h('td', {}, r.order || '', r.st === 'sold' ? [' ', r.verified ? tag('متأكد', 'ok') : tag('بيتراجع')] : null),
        h('td', { class: 'rep-n' }, r.note || '', r.interest ? h('div', { class: 'sub' }, 'مهتم: ' + r.interest) : null, r.objection ? h('div', { class: 'sub' }, 'اعتراض: ' + r.objection) : null),
        h('td', {}, h('button', { class: 'btn small noprint', type: 'button', onclick: () => C.proofDialog(r) }, 'عرض'))))))) : note('مفيش تواصل في الفترة دي.'));
    };
    const quickR = (n, t) => h('button', { class: 'btn', type: 'button', onclick: () => { from.value = addDays(-n); to.value = today; run(); } }, t);
    run();
    return [h('div', { class: 'card' }, h('div', { class: 'nm' }, 'تقريري'), h('div', { class: 'r' }, h('label', { class: 'f grow' }, 'من', from), h('label', { class: 'f grow' }, 'إلى', to)),
      h('div', { class: 'r', style: 'margin-top:8px' }, quickR(0, 'النهارده'), quickR(7, 'آخر 7 أيام'), quickR(30, 'آخر 30 يوم'), h('button', { class: 'btn p', type: 'button', style: 'margin-inline-start:auto', onclick: run }, 'اعرض'))), out];
  }

  // ───── التنقل: نفس شريط القديم تحت (المهام، متابعاتي، تقريري، عميل رد؟)، وزرار الرجوع في الموبايل بيرجّع للمهام ─────
  const TABS = [['today', '📋', 'المهام'], ['leads', '🔁', 'متابعاتي'], ['orders', '🧾', 'طلباتي'], ['report', '📑', 'تقريري'], ['search', '🔎', 'عميل رد؟']];
  const barHost = h('div', { class: 'stack' }), page = h('div', { class: 'stack' }), navEl = h('nav', { class: 'sw-nav' });
  root.append(...[viewBar, barHost, page, navEl].filter(Boolean));
  const top = () => root.scrollIntoView({ block: 'start' });
  function nav(t, s = null) {
    if (t === 'today' && !s && pushed) return goHome();
    tab = t; sec = s; if (!pushed && (s || t !== 'today')) { pushed = true; try { history.pushState({ mahalSales: 1 }, ''); } catch { /* مش مهم */ } }
    draw(); top();
  }
  function goHome() { if (pushed) { try { return history.back(); } catch { /* نكمّل عادي */ } } pushed = false; tab = 'today'; sec = null; draw(); top(); }
  const onPop = () => { if (!root.isConnected) return removeEventListener('popstate', onPop); if (!pushed) return; pushed = false; tab = 'today'; sec = null; draw(); top(); };
  let expired = false;
  function drawBar() { barHost.replaceChildren(...(tab === 'today' && (!sec || sec === 'pend') ? [] : pendList(false))); }
  function draw() {
    drawBar();
    const kids = tab === 'leads' ? C.leadsView(D.leads, viewAs ? 'متابعات ' + name : 'متابعاتي') : tab === 'report' ? reportScreen()
      : tab === 'orders' ? myOrders({ R, D, em, name, brand, viewAs, redraw: () => { if (tab === 'orders') draw(); }, sales: mySales })
      : tab === 'search' ? searchBox({ R, team, em, name, normP, canSend: !viewAs, mine: c => C.cust(c) }) : sec ? section(sec) : hub();
    page.replaceChildren(...kids.flat().filter(Boolean));
    navEl.replaceChildren(...TABS.map(([k, ic, t]) => h('button', { type: 'button', 'aria-current': String(k === tab), onclick: () => nav(k) }, h('span', {}, ic), t)));
    if (tab === 'leads' && !viewAs && !expired) { expired = true; expireLeads(R, D.leads, today); }
  }
  async function reload() { try { await load(); draw(); } catch (e) { toast('⚠️ ' + (e.code || e.message)); } }
  // حاجة بتحصل مرة في اليوم لكل موظف على الجهاز ده
  function once(k, fn) { const key = `mahal_sales_${k}_${em}`; try { if (localStorage.getItem(key) === today) return; localStorage.setItem(key, today); } catch { return; } fn(); }

  // متابعة حية طول ما الشاشة مفتوحة: اللي اتبعتلهم، حالة الرقم المشترك، وتذكير تقرير اليوم
  function live() {
    const subs = [], keyOf = L => L.map(x => x.p).sort().join();
    const on = (q, fn) => { try { subs.push(F.onSnapshot(q, fn, () => {})); } catch { /* المتابعة الحية اختيارية */ } };
    on(F.query(col('sends'), F.where('rep', '==', em), F.where('logged', '==', false)), s => { const was = keyOf(pend); pend = s.docs.map(d => ({ id: d.id, ...d.data() }));
      if (was === keyOf(pend) || !root.isConnected || dlgOpen()) return; if (tab === 'today') draw(); else drawBar(); });
    on(F.doc(db, 'pace', 'wa'), s => { if (s.exists()) pace = s.data(); });
    addEventListener('popstate', onPop);
    let seen = false, n = 0;
    const tm = setInterval(() => {
      if (!root.isConnected) { if (seen || ++n > 2) { clearInterval(tm); subs.forEach(u => u()); removeEventListener('popstate', onPop); } return; }
      seen = true;
      if (ymd() !== today) return refresh(); // يوم جديد والشاشة مفتوحة
      const m = deadline().mins;
      if (m <= 0 && m > -120 && !motD.sent && !dlgOpen()) once('nudge', nudge);
    }, 20000);
  }
  function nudge() {
    const close = dialog(h('div', { class: 'nm' }, `⏰ الساعة ${deadline().end} — وقت تقرير اليوم`), h('p', { class: 'sub', style: 'line-height:1.8' }, 'دوس الزرار والتقرير هيتجمّع لوحده من اللي سجّلته النهارده. اختار جروب الفريق في الواتساب وابعته.'),
      h('button', { class: 'btn p', type: 'button', style: 'width:100%', onclick: () => { close(); sendReport(); } }, '📤 ابعت التقرير للجروب'), h('button', { class: 'btn', type: 'button', style: 'width:100%;margin-top:8px', onclick: () => close() }, 'بعدين'));
  }

  await load();
  draw();
  if (!viewAs && F.onSnapshot) { live(); alerts(R, em, brand, () => { if (root.isConnected && tab === 'today' && !sec && !dlgOpen()) reload(); }); }
  else addEventListener('popstate', onPop);
  // التعليمات الجديدة بتظهر مرة لكل نسخة
  try { if (!viewAs && team.notice?.text && localStorage.getItem('mahal_sales_notice_' + em) !== String(team.notice.v)) setTimeout(showNotice, 300); } catch {}
  return root;
}

// ───── التنبيهات: سلة جديدة، رضا جديد، خطة اليوم، بيعة اتسجلت من الإدارة، وتنبيه الإدارة ─────
// بتشتغل مرة لكل موظف وتفضل طول ما المنصة مفتوحة (حتى لو راح قسم تاني)، زي التطبيق القديم.
const alertsOn = new Set(); let onNew = () => {};
function alerts(R, em, brand, refreshHub) {
  onNew = refreshHub; const key = brand.id + '|' + em; if (alertsOn.has(key)) return; alertsOn.add(key);
  const { F, db } = R, col = c => F.collection(db, c), mine = F.where('rep', '==', em);
  const tell = (title, body, id) => {
    title = say(title); body = say(body);
    const o = { body, icon: 'assets/icon-192.png', badge: 'assets/icon-192.png', tag: 'sales-' + id, renotify: true, lang: pageDir() === 'ltr' ? 'en' : 'ar', dir: pageDir(), data: { link: `#/${brand.id}/sales` } };
    if (!('Notification' in window) || Notification.permission !== 'granted') return toast(title);
    (navigator.serviceWorker?.controller ? navigator.serviceWorker.ready.then(r => r.showNotification(title, o)) : Promise.reject()).catch(() => { try { new Notification(title, o); } catch { toast(title); } });
  };
  // أول قراية هي الموجود فعلًا، والتنبيه للي بييجي بعدها بس
  const watch = (q, fn) => { let first = true; try { F.onSnapshot(q, s => { if (first) { first = false; return; } fn(s); }, () => {}); } catch { /* التنبيه اختياري */ } };
  const fresh = (s, types = ['added']) => s.docChanges().filter(c => types.includes(c.type)).map(c => c.doc.data());
  watch(F.query(col('carts'), mine, F.where('outcome', '==', 'open')), s => { const a = fresh(s); if (!a.length) return; tell(a.length > 1 ? `🛒 ${a.length} سلات متروكة جديدة` : '🛒 سلة متروكة جديدة', a.slice(0, 3).map(k => `${k.n || ''} — ${fmt(k.total)} ${curSign()}`).join('\n'), 'carts'); onNew(); });
  watch(F.query(col('followups'), mine, F.where('status', '==', 'open')), s => { const a = fresh(s); if (!a.length) return; tell(a.length > 1 ? `⭐ ${a.length} عملاء رضا جداد` : '⭐ عميل رضا جديد', a.slice(0, 3).map(f => `${f.n || ''}${f.prod ? ' — ' + f.prod : ''}`).join('\n'), 'sat'); onNew(); });
  watch(F.query(col('plans'), mine), s => fresh(s).filter(p => p.date === ymd() && p.ids?.length).forEach(p => tell('👥 خطة اليوم جاهزة', `${p.ids.length} عميل مستنيينك النهارده`, 'plan')));
  watch(F.query(col('leads'), mine, F.where('status', '==', 'won')), s => fresh(s, ['added', 'modified']).filter(l => l.src === 'admin' && l.verified).forEach(l => tell('💰 اتسجلت لك بيعة', `طلب ${l.order} — ${l.n || ''} ${fmt(l.value)} ${curSign()}`, 'sale' + l.order)));
  let ver = null; // إعدادات الفريق بتتغير لأسباب تانية، فالتنبيه لما رقم نسخة التعليمات يتغير بس
  try { F.onSnapshot(F.doc(db, 'config', 'team'), s => { const t = s.data()?.notice || {}, v = String(t.v || ''); if (ver !== null && v !== ver && t.text) tell('📢 تنبيه من الإدارة', String(t.text).slice(0, 180), 'notice'); ver = v; }, () => {}); } catch { /* التنبيه اختياري */ }
}
