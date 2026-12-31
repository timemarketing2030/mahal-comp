// «طلب شراء خارجي» (القواعد في ext-model.js): تاب «طلباتي» عند الموظف (فورم الطلب، اللي طلبه، وبيعاته المؤكدة)،
// وكارت الموافقة عند مدير المبيعات. registerOrder هو نفسه اللي ورا «سجّل طلب لموظف» في «إدارة».
import { h } from '../../core/ui.js';
import { curSign } from '../../core/currency.js';
import { storeName, orderOk, orderNo, orderKeys, orderSample, isSalla } from '../../core/store-name.js';
import { uiConfirm, uiPrompt } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { FIREBASE } from '../../core/config.js';
import * as X from './ext-model.js';
import { fmt, tag, toast, field, repName } from './cards.js';

const API = `https://europe-west1-${FIREBASE.projectId}.cloudfunctions.net/salesSalla`;
const errTx = e => e?.code === 'permission-denied' ? 'مالكش صلاحية على ده في المبيعات' : (e?.message || e?.code || 'حصلت مشكلة');
async function salesApi(R, brandId, action, args) {
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await R.token() }, body: JSON.stringify({ action, args, brandId }) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status)); return j;
}
// الرقم زي ما هو مكتوب في المتجر («35» ممكن يكون «ab35» هناك)، لأن المزامنة والحسابات بيقارنوا بيه. المتجر مش بيرد أو مش لاقيه = اللي اتكتب
export async function realNo(R, brandId, o) { if (!o || isSalla()) return o; try { const r = await salesApi(R, brandId, 'order', { ref: o }); return r.found ? String(r.order.ref) : o; } catch { return o; } }
// الإشعار زيادة: الطلب نفسه محفوظ وظاهر في الشاشتين، فلو ماوصلش مانوقفش الشغل
const ping = (R, brandId, action, args) => salesApi(R, brandId, action, args).catch(e => console.warn('ext order notice', e.message));

// بيسجّل الطلب باسم الموظف، والمزامنة بتكمّله من المتجر. extra(batch, same): كتابات زيادة في نفس الحفظة.
// بيرجّع 'ok'، أو 'same' (متسجل له أصلًا)، أو null (لغى)
export async function registerOrder(R, team, { order, em, note = '' }, extra = () => {}) {
  const { F } = R, nm = repName(team, em), eq = (c, k) => R.list(c, F.where(k, '==', order));
  const [leads, contacts, carts] = await Promise.all([eq('leads', 'order'), eq('contacts', 'order'), eq('carts', 'wonOrder')]);
  const own = X.ownersOf(order, { leads, contacts, carts }), others = own.filter(x => x.rep !== em), b = F.writeBatch(R.db);
  if (own.length && !others.length) { extra(b, true); await b.commit(); return 'same'; }
  if (others.length && !await uiConfirm(`تنقله لـ${nm}؟ الطلب ده متسجل دلوقتي لـ${[...new Set(others.map(x => repName(team, x.rep)))].join(' و')}.`, { ok: 'انقله' })) return null;
  for (const x of others) if (x.id !== X.admId(order)) b.update(F.doc(R.db, x.col, x.id), X.dropPatch(x, nm));
  b.set(F.doc(R.db, 'leads', X.admId(order)), { order, rep: em, repName: nm, src: 'admin', status: 'pending', check: 'pending', verified: false, note: String(note).slice(0, 200), by: R.email, lastAt: new Date().toISOString(), touches: 0 });
  extra(b, false); await b.commit();
  return 'ok';
}

const line = (r, right, extra) => h('div', { class: 'r line' }, h('div', { class: 'grow' }, h('b', { dir: 'ltr' }, '#' + r.reqOrder), r.n ? h('span', { class: 'no-dialect' }, ' ' + r.n) : null,
  h('div', { class: 'sub' }, [r.value ? `${fmt(r.value)} ${curSign()}` : null, r.orderDate || null, r.how].filter(Boolean).join(' · ')), extra), right);
const said = (label, t) => t ? h('div', { class: 'sub' }, label + ' ', h('span', { class: 'no-dialect' }, t)) : null;

// ───── الموظف: «طلباتي» ─────
// env: { R, D, em, name, brand, viewAs, redraw, sales } — sales(host): كارت البيعات المؤكدة
export function myOrders({ R, D, em, name, brand, viewAs, redraw, sales }) {
  const { F } = R, L = X.myRequests(D.leads), doc = id => F.doc(R.db, 'leads', id), sold = h('div');
  const patch = async (r, p) => { await F.updateDoc(doc(r.id), p); Object.assign(r, p); redraw(); };
  const withdraw = async (r, btn) => { btn.disabled = true;
    try { await patch(r, { status: 'withdrawn' }); undoToast(`سحبت طلب إضافة #${r.reqOrder}`, () => patch(r, { status: 'asked' })); } catch (e) { btn.disabled = false; toast('ما اتحفظش: ' + errTx(e)); } };
  Promise.resolve(sales(sold)).catch(() => {});
  return [viewAs ? null : askForm(), h('div', { class: 'card' }, h('div', { class: 'nm' }, 'اللي طلبت إضافته'),
    L.length ? L.slice(0, 30).map(r => { const [c, t] = X.reqState(r, D.leads);
      return line(r, [tag(t, c), r.status === 'asked' && !viewAs ? h('button', { class: 'btn small', type: 'button', onclick: e => withdraw(r, e.currentTarget) }, 'اسحبه') : null], [said('ملاحظتك:', r.note), said('رد المدير:', r.reply)]); })
      : h('div', { class: 'sub', style: 'margin-top:6px' }, 'لسه ماطلبتش إضافة أي طلب.')), sold];

  function askForm() {
    const ord = h('input', { inputmode: orderKeys(), dir: 'ltr', placeholder: 'مثال: ' + orderSample() }), how = h('select', {}, h('option', { value: '' }, 'اختار'), X.HOW.map(x => h('option', { value: x }, x)));
    const note = h('textarea', { rows: 2, placeholder: 'مثال: كلّمني على الواتساب وطلب من اللينك اللي بعتّهوله' }), out = h('div', { class: 'small', role: 'status', style: 'margin-top:8px' });
    const go = h('button', { class: 'btn p', type: 'button', style: 'width:100%;margin-top:12px' }, 'ابعت للمدير يوافق');
    const tx = (t, bad) => { out.style.color = bad ? '#b3261e' : ''; out.textContent = t; };
    let seen = null, tm; // آخر رقم اتفحص في المتجر
    const look = async o => { if (seen?.o === o) return seen.r; const r = await salesApi(R, brand.id, 'order', { ref: o }); seen = { o, r }; return r; };
    const tell = r => r.found ? tx(`✓ ${r.customerName || ''} · ${String(r.order.date).slice(0, 10)} · ${fmt(r.order.total)} ${curSign()}`) : tx(`الرقم ده مش موجود في ${storeName()}، راجعه.`, true);
    ord.oninput = () => { clearTimeout(tm); tx(''); const o = orderNo(ord.value); if (!orderOk(o)) return;
      tm = setTimeout(async () => { tx(`بيتأكد من ${storeName()}…`); try { const r = await look(o); if (orderNo(ord.value) === o) tell(r); } catch { tx(''); } }, 700); };
    go.onclick = async () => {
      let o = orderNo(ord.value); if (!orderOk(o)) return tx(`اكتب رقم الطلب من ${storeName()} صح زي ما هو مكتوب هناك (مثال: ${orderSample()}).`, true);
      if (!how.value) return tx('اختار العميل اشترى إزاي.', true);
      clearTimeout(tm); go.disabled = true;
      try {
        let r = null; try { r = await look(o); } catch { /* المتجر مش بيرد: المدير بيراجع بنفسه */ }
        if (r && !r.found) return tell(r);
        if (r) o = String(r.order.ref);
        const eq = (c, k) => R.list(c, F.where('rep', '==', em), F.where(k, '==', o)).catch(() => []);
        const [contacts, carts] = await Promise.all([eq('contacts', 'order'), eq('carts', 'wonOrder')]), no = X.askBlock(o, em, { leads: D.leads, contacts, carts });
        if (no) return tx(no, true);
        const id = X.reqId(o, em), q = X.newRequest({ order: o, em, name, how: how.value, note: note.value, found: r });
        await F.setDoc(doc(id), q); D.leads = [...D.leads.filter(l => l.id !== id), { id, ...q }];
        ping(R, brand.id, 'extAsk', { id }); toast('اتبعت للمدير ✓'); redraw();
      } catch (e) { tx('ما اتحفظش: ' + errTx(e), true); } finally { go.disabled = false; }
    };
    return h('div', { class: 'card gold' }, h('div', { class: 'nm' }, '➕ طلب إضافة طلب شراء خارجي'),
      h('div', { class: 'sub', style: 'margin-top:4px;line-height:1.8' }, 'عميل اشترى عن طريقك والطلب ماتحسبش ليك؟ اكتب رقم الطلب، ولما المدير يوافق يتسجل بيعة باسمك.'),
      field('رقم الطلب', ord), field('العميل اشترى إزاي؟', how), field('ملاحظة للمدير (اختياري)', note), out, go);
  }
}

// ───── المدير: طلبات مستنية موافقته (بتظهر فوق التابات طول ما فيه حاجة مستنية) ─────
export async function approvals(env, box) {
  const { R, team, brand, canWrite, redraw } = env, { F } = R;
  const L = X.waiting(await R.list('leads', F.where('status', '==', 'asked')));
  if (!L.length) return box.replaceChildren();
  const who = r => r.repName || repName(team, r.rep), ref = r => F.doc(R.db, 'leads', r.id), stamp = () => ({ decidedBy: R.email, decidedAt: new Date().toISOString() });
  const run = async (btn, f) => { btn.disabled = true; try { await f(); } catch (e) { toast('ما اتحفظش: ' + errTx(e)); } finally { btn.disabled = false; } };
  const after = async (r, t) => { ping(R, brand.id, 'extDone', { id: r.id }); toast(t); await approvals(env, box); redraw(); };
  // الموظف ممكن يكون سحب الطلب والشاشة مفتوحة
  const still = async r => { if ((await R.one('leads', r.id))?.status === 'asked') return true; toast('الطلب ده اتسحب أو اترد عليه قبل كده'); await approvals(env, box); return false; };
  const yes = (r, btn) => run(btn, async () => { if (!await still(r)) return;
    const res = await registerOrder(R, team, { order: r.reqOrder, em: r.rep, note: `طلب شراء خارجي: ${r.how}` }, (b, same) => b.update(ref(r), { status: 'approved', same, ...stamp() }));
    if (res) await after(r, res === 'same' ? `الطلب ده متسجل لـ${who(r)} أصلًا` : `اتسجل لـ${who(r)} ✓ وهيتأكد مع سحب ${storeName()}`); });
  const no = async (r, btn) => {
    const reply = await uiPrompt(`ترفض إضافة طلب ${r.reqOrder} لـ${who(r)}؟ اكتب السبب، هيظهر عنده.`, '', { ok: 'ارفض', check: v => v ? null : 'اكتب السبب عشان الموظف يعرف.' }); if (reply === null) return;
    await run(btn, async () => { if (!await still(r)) return; await F.updateDoc(ref(r), { status: 'declined', reply: String(reply).trim().slice(0, 300), ...stamp() }); await after(r, 'اترفض، والسبب ظهر عند الموظف'); }); };
  box.replaceChildren(h('div', { class: 'sw wide', style: 'min-height:0;margin-bottom:12px' }, h('div', { class: 'card gold' }, h('div', { class: 'nm' }, `➕ طلبات شراء خارجي مستنية موافقتك: ${L.length}`),
    h('div', { class: 'sub' }, 'الموظف بيقول إن العميل اشترى عن طريقه. لو وافقت الطلب يتسجل بيعة باسمه.'),
    L.map(r => line(r, canWrite ? [h('button', { class: 'btn g', type: 'button', onclick: e => yes(r, e.currentTarget) }, 'وافق'), h('button', { class: 'btn', type: 'button', onclick: e => no(r, e.currentTarget) }, 'ارفض')] : null,
      [h('div', { class: 'sub' }, 'طلبه ', h('b', {}, who(r)), r.checked ? null : ` · ⚠️ ماتأكدناش من الرقم في ${storeName()}`), said('ملاحظته:', r.note)])))));
}
