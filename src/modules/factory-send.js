// ناحية المحل من «طلبات المصنع»: زرار «🏭 ابعت للمصنع» على الطلب (كله أو منتجات منه بالعدد)، وحالته وهو هناك، واستلامه لما يخلص.
// ناحية المصنع نفسه في factory.js، والسيرفر functions/src/factory.js.
import { h, empty } from '../core/ui.js';
import { uiConfirm, uiError, uiSheet } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { itemOpts, ourName } from './order-items.js';
import { FAC_LABEL, isLate, leftOf } from '../shared/factory-model.js';

export const dayName = d => d ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d + 'T12:00:00Z')) : '';
export const agoText = t => { if (!t) return ''; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'دلوقتي' : m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${Math.round(m / 60)} ساعة` : `من ${Math.round(m / 1440)} يوم`; };
const total = j => j.items.reduce((n, i) => n + i.qty, 0);
export const facState = j => j.cancelled ? ['⛔ الطلب اتلغى في المتجر', 'bad'] : j.status === 'ready' ? ['✅ خلص، استلمه من المصنع', 'ok'] : j.status === 'making' ? [`🏭 ${FAC_LABEL}`, 'on'] : [`🏭 ${FAC_LABEL}`, ''];

export function factorySide({ store, brand, can, info, reload }) {
  const call = (action, x) => store.call('factory', { brandId: brand.id, action, ...x });
  const press = async (btn, fn) => { const t = btn.textContent; btn.disabled = true; btn.textContent = '⏳ لحظة…'; try { await fn(); await reload(); return true; } catch (e) { btn.disabled = false; btn.textContent = t; uiError(e.message); return false; } };

  // اختيار المنتجات والعدد: كله متعلّم من الأول، فضغطة واحدة تبعت الطلب كامل
  async function send(o, bid) {
    const left = leftOf(o.items, o.factory), rows = o.items.map((i, k) => ({ i, k, max: left[k], on: left[k] > 0, n: left[k] })).filter(r => r.max > 0);
    const list = h('div', { class: 'fc-pick' }, rows.map(r => {
      const num = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: r.max, value: r.n, 'aria-label': `عدد ${r.i.name}`, oninput: e => { r.n = +e.target.value; } });
      const step = d => () => { r.n = Math.min(r.max, Math.max(1, (Number.isInteger(r.n) ? r.n : 1) + d)); num.value = r.n; };
      const row = h('div', { class: 'fc-row on' },
        h('label', {}, h('input', { type: 'checkbox', checked: true, onchange: e => { r.on = e.target.checked; row.classList.toggle('on', r.on); qty.hidden = !r.on; } }), h('span', {}, h('b', { dir: 'auto' }, r.i.name), ourName(r.i), itemOpts(r.i))));
      const qty = h('div', { class: 'fc-qty' }, r.max > 1 ? [h('button', { type: 'button', 'aria-label': 'قلّل', onclick: step(-1) }, '−'), num, h('button', { type: 'button', 'aria-label': 'زوّد', onclick: step(1) }, '+'), h('small', { class: 'muted' }, `من ${r.max}`)] : h('small', { class: 'muted' }, 'العدد: 1'));
      row.append(qty); return row;
    }));
    const note = h('input', { class: 'mdlg-in', dir: 'auto', autocomplete: 'off', placeholder: 'ملاحظة للمصنع (اختياري)', 'aria-label': 'ملاحظة للمصنع' });
    const r = await uiSheet(`تبعت الطلب ${o.ref} للمصنع؟\nشيل العلامة من أي منتج موجود عندك، وغيّر العدد لو محتاج جزء بس.`, { ok: `ابعت لـ ${info().to.join(' و')}`, field: h('div', { class: 'fc-sheet', tabindex: '-1' }, list, note), onOk: async b => {
      const pick = rows.filter(x => x.on), bad = pick.find(x => !Number.isInteger(x.n) || x.n < 1 || x.n > x.max);
      if (!pick.length) return { error: 'علّم على منتج واحد على الأقل.' };
      if (bad) return { error: `«${bad.i.name}»: العدد من 1 لـ ${bad.max}.` };
      b.disabled = true;
      try { return { value: await call('send', { id: bid, ref: o.ref, items: pick.map(x => ({ k: x.k, qty: x.n })), note: note.value }) }; } catch (e) { b.disabled = false; return { error: e.message }; }
    } });
    if (!r) return;
    await reload();
    undoToast(`🏭 الطلب ${o.ref} راح لـ ${r.to.join(' و')}`, async () => { await call('back', { id: r.id }); await reload(); });
  }
  const sendBtn = (o, bid) => { const f = info();
    if (!can || !f.on || !f.to.length || o.state === 'done' || !leftOf(o.items, o.factory).some(n => n > 0)) return null;
    return h('button', { type: 'button', class: 'pk-btn fc-send', onclick: e => { e.preventDefault(); send(o, bid); } }, o.factory ? '🏭 ابعت الباقي للمصنع' : '🏭 ابعت للمصنع'); };

  const got = async (btn, j) => { if (await press(btn, () => call('got', { id: j.id }))) undoToast(`📥 استلمت ${j.ref} من المصنع. كمّل تجهيزه.`, async () => { await call('got', { id: j.id, on: false }); await reload(); }); };
  const back = async (btn, j) => {
    if (j.status !== 'new' && !j.cancelled && !await uiConfirm(`ترجّع ${j.ref} من المصنع؟\n${j.status === 'ready' ? 'المصنع خلّصه خلاص. لو وصلك دوس «استلمته» بدل كده.' : 'المصنع بدأ فيه، وهيوصله إشعار يوقف.'}`, { ok: 'رجّعه' })) return;
    if (await press(btn, () => call('back', { id: j.id }))) undoToast(`${j.ref} رجع من المصنع`, async () => { await call('back', { id: j.id, on: false }); await reload(); });
  };
  // حالة طلبية واحدة. full = في تاب «في المصنع»، بمنتجاتها كلها
  const line = (j, full = false) => { const [text, cls] = facState(j);
    return h('div', { class: 'fc-strip ' + cls }, h('div', { class: 'fc-st' }, h('b', {}, text), isLate(j) ? h('span', { class: 'fc-late' }, '⏰ متأخر') : null),
      h('div', { class: 'small' }, [j.due && j.status !== 'ready' && `هيخلص ${dayName(j.due)}`, j.status === 'ready' ? `خلص ${agoText(j.readyAt)}` : `اتبعت ${agoText(j.at)}`, j.status === 'new' && 'المصنع لسه مابدأش'].filter(Boolean).join(' · ')),
      h('ul', { class: 'fc-items' }, j.items.map(i => h('li', {}, i.done ? '✓ ' : '', h('span', { dir: 'auto' }, i.our || i.name), h('b', {}, ` × ${i.qty}`), i.of > i.qty ? h('small', {}, ` (من ${i.of})`) : null, full ? itemOpts(i) : null))),
      j.note ? h('div', { class: 'small' }, '📝 ' + j.note) : null,
      can ? h('div', { class: 'fc-acts' }, j.status === 'ready' && !j.cancelled ? h('button', { type: 'button', class: 'pk-go', onclick: e => got(e.currentTarget, j) }, '📥 استلمته من المصنع') : null,
        h('button', { type: 'button', class: 'pk-btn', onclick: e => back(e.currentTarget, j) }, '↩️ رجّعه من المصنع')) : null); };
  const strip = o => h('div', { class: 'fc-list' }, o.factory.map(j => line(j)));

  function board() {
    const f = info(), ORDER = { ready: 0, making: 1, new: 2 };
    if (!f.jobs.length) return empty(f.to.length ? 'مفيش طلبات في المصنع دلوقتي. من أي طلب دوس «🏭 ابعت للمصنع».' : 'لسه محدش اتحدد «مستلم طلبات المصنع» في البراند ده. مدير النظام بيحدده من الإدارة ← الفريق.');
    return h('div', { class: 'pk-live' }, [...f.jobs].sort((a, b) => !!b.cancelled - !!a.cancelled || ORDER[a.status] - ORDER[b.status] || String(a.at).localeCompare(String(b.at))).map(j => h('div', { class: 'card pk-card' },
      h('div', { class: 'pk-head' }, h('strong', { class: 'pk-title' }, `طلب ${j.ref}`), h('span', { class: 'muted small' }, [j.pickup && '🏬 استلام من الفرع', `${total(j)} قطعة`].filter(Boolean).join(' · '))), line(j, true))));
  }
  return { sendBtn, strip, board };
}
export const facStrip = (o, F) => F ? F.strip(o) : h('div', { class: 'fc-strip on' }, h('b', {}, `🏭 ${FAC_LABEL}`), h('div', { class: 'small' }, 'مايتسلّمش للعميل لحد ما المحل يستلمه من المصنع.'));
