// ناحية المحل من «طلبات المصنع»: زرار «🏭 ابعت للمصنع» على الطلب (كله أو منتجات منه بالعدد) وحالته وهو هناك (factorySide)،
// وطلب تصنيع منتج للمخزون من غير طلب عميل (stockSide)، واختيار «المنتجات اللي بنصنعها» بالأقسام (madeSheet).
// ناحية المصنع نفسه في factory.js، والسيرفر functions/src/factory.js.
import { h, empty } from '../core/ui.js';
import { uiAlert, uiConfirm, uiError, uiForm, uiPrompt, uiSheet } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { itemOpts, ourName, picBox } from './order-items.js';
import { madeText, pickProducts } from './factory-pick.js';
import { FAC_LABEL, batchRows, isLate, isMade, isOutside, leftOf, madeSet, splitBatch } from '../shared/factory-model.js';

export const dayName = d => d ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(d + 'T12:00:00Z')) : '';
export const agoText = t => { if (!t) return ''; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'دلوقتي' : m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${Math.round(m / 60)} ساعة` : `من ${Math.round(m / 1440)} يوم`; };
const total = j => j.items.reduce((n, i) => n + i.qty, 0);
export const jobName = j => j.stock ? '🗃️ للمخزون' : `طلب ${j.ref}`;
export const madeTag = o => o.made && !o.factory ? h('div', { class: 'fc-back small' }, `✅ رجع من المصنع ${agoText(o.made.at)}. كمّل تجهيزه.`) : null;
export const facState = j => j.cancelled ? ['⛔ الطلب اتلغى في المتجر', 'bad'] : j.status === 'ready' ? ['✅ المصنع خلّصه', 'ok'] : j.status === 'making' ? [`🏭 ${FAC_LABEL}`, 'on'] : [`🏭 ${FAC_LABEL}`, ''];

export function factorySide({ store, brand, can, info, reload }) {
  const call = (action, x) => store.call('factory', { brandId: brand.id, action, ...x });
  const press = async (btn, fn) => { const t = btn.textContent; btn.disabled = true; btn.textContent = '⏳ لحظة…'; try { await fn(); await reload(); return true; } catch (e) { btn.disabled = false; btn.textContent = t; uiError(e.message); return false; } };

  // اختيار المنتجات والعدد: كله متعلّم من الأول، فضغطة واحدة تبعت الطلب كامل
  const leftHere = o => leftOf(o.items, o.factory).map((n, k) => (isOutside(o.items[k], info().not) ? 0 : n)); // اللي مش بنصنعه مابيتبعتش
  // شيت الاختيار: rows = [{ i, max, sub }]، وكله متعلّم. submit(المختار, الملاحظة) بيبعت
  function sheet(q, rows, submit) {
    rows.forEach(r => Object.assign(r, { on: true, n: r.max }));
    const list = h('div', { class: 'fc-pick' }, rows.map(r => {
      const num = h('input', { type: 'number', inputmode: 'numeric', min: 1, max: r.max, value: r.n, 'aria-label': `عدد ${r.i.name}`, oninput: e => { r.n = +e.target.value; } });
      const step = d => () => { r.n = Math.min(r.max, Math.max(1, (Number.isInteger(r.n) ? r.n : 1) + d)); num.value = r.n; };
      const row = h('div', { class: 'fc-row on' },
        h('label', {}, h('input', { type: 'checkbox', checked: true, onchange: e => { r.on = e.target.checked; row.classList.toggle('on', r.on); qty.hidden = !r.on; } }), h('span', {}, h('b', { dir: 'auto' }, r.i.name), ourName(r.i), itemOpts(r.i), r.sub ? h('small', { class: 'muted fc-refs' }, r.sub) : null)));
      const qty = h('div', { class: 'fc-qty' }, r.max > 1 ? [h('button', { type: 'button', 'aria-label': 'قلّل', onclick: step(-1) }, '−'), num, h('button', { type: 'button', 'aria-label': 'زوّد', onclick: step(1) }, '+'), h('small', { class: 'muted' }, `من ${r.max}`)] : h('small', { class: 'muted' }, 'العدد: 1'));
      row.append(qty); return row;
    }));
    const note = h('input', { class: 'mdlg-in', dir: 'auto', autocomplete: 'off', placeholder: 'ملاحظة للمصنع (اختياري)', 'aria-label': 'ملاحظة للمصنع' });
    return uiSheet(q, { ok: `ابعت لـ ${info().to.join(' و')}`, field: h('div', { class: 'fc-sheet', tabindex: '-1' }, list, note), onOk: async b => {
      const pick = rows.filter(x => x.on), bad = pick.find(x => !Number.isInteger(x.n) || x.n < 1 || x.n > x.max);
      if (!pick.length) return { error: 'علّم على منتج واحد على الأقل.' };
      if (bad) return { error: `«${bad.i.name}»: العدد من 1 لـ ${bad.max}.` };
      b.disabled = true;
      try { return { value: await submit(pick, note.value) }; } catch (e) { b.disabled = false; return { error: e.message }; }
    } });
  }
  async function send(o, bid) {
    const left = leftHere(o), skip = o.items.filter(i => isOutside(i, info().not)).length;
    const r = await sheet(`تبعت الطلب ${o.ref} للمصنع؟\nشيل العلامة من أي منتج موجود عندك، وغيّر العدد لو محتاج جزء بس.${skip ? `\n${skip === 1 ? 'فيه منتج' : `فيه ${skip} منتجات`} مش بنصنعه فمش في القايمة.` : ''}`,
      o.items.map((i, k) => ({ i, k, max: left[k] })).filter(x => x.max > 0), (pick, note) => call('send', { id: bid, ref: o.ref, items: pick.map(x => ({ k: x.k, qty: x.n })), note }));
    if (!r) return;
    await reload();
    undoToast(`🏭 الطلب ${o.ref} راح لـ ${r.to.join(' و')}`, async () => { await call('back', { id: r.id }); await reload(); });
  }
  const ready = () => can && info().on && info().to.length > 0;
  const sendBtn = (o, bid) => {
    if (!ready() || o.state === 'done' || !leftHere(o).some(n => n > 0)) return null;
    return h('button', { type: 'button', class: 'pk-btn fc-send', onclick: e => { e.preventDefault(); send(o, bid); } }, o.factory ? '🏭 ابعت الباقي للمصنع' : '🏭 ابعت للمصنع'); };

  // التجميعة كلها: المطلوب تصنيعه من كل الطلبات مجموع بالعدد، بضغطة واحدة
  const nOrders = n => n === 1 ? 'طلب واحد' : n === 2 ? 'طلبين' : n < 11 ? `${n} طلبات` : `${n} طلب`;
  const nPieces = n => n === 1 ? 'قطعة واحدة' : n === 2 ? 'قطعتين' : n < 11 ? `${n} قطع` : `${n} قطعة`;
  async function sendAll(b) {
    const rows = batchRows(b.orders, info().not).map(r => ({ ...r, sub: r.at.length === 1 ? `طلب ${r.at[0].ref}` : `في ${nOrders(r.at.length)}` }));
    if (!rows.length) return;
    const r = await sheet('تبعت المطلوب من التجميعة للمصنع؟\nشيل العلامة من أي منتج موجود عندك. ولو عندك جزء منه قلّل العدد، واللي عندك بيتحسب لأول الطلبات.', rows, (pick, note) => call('sendAll', { id: b.id, orders: splitBatch(pick.map(x => ({ row: x, qty: x.n }))), note }));
    if (!r) return;
    await reload();
    undoToast(`🏭 ${nPieces(r.pieces)} من ${nOrders(r.orders)} راحت لـ ${r.to.join(' و')}`, async () => { const u = await call('backAll', { batch: r.batch }); await reload(); if (u.kept) uiAlert(`المصنع بدأ في ${nOrders(u.kept)} خلاص، ففضلوا عنده. ترجّعهم من «في المصنع».`, { tone: 'warn' }); });
  }
  // من أول طلبين بس، الطلب الواحد ليه زراره
  const allBtn = b => { if (!ready() || !('set' in info())) return null;
    const rows = batchRows(b.orders, info().not), refs = new Set(rows.flatMap(r => r.at.map(a => a.ref)));
    return refs.size < 2 ? null : h('button', { type: 'button', class: 'pk-btn fc-all', onclick: () => sendAll(b) }, '🏭 ابعت المطلوب كله للمصنع', h('small', {}, `${nPieces(rows.reduce((n, r) => n + r.max, 0))} من ${nOrders(refs.size)}`)); };
  // علامة على المنتج نفسه. من غير ما «اللي بنصنعه» يتحدد مابتظهرش، لأنها ساعتها هتبقى على الكل
  const mark = i => info().on && info().set && !isOutside(i, info().not) ? h('span', { class: 'fc-mark' }, '🏭 بيتصنع عندنا') : null;

  // أي منتج بالعدد من غير طلب عميل. «تراجع» بيلغيهم، ومكانه الثابت زرار «الغي الطلب» على كل واحد
  const askBtn = () => !ready() || !('set' in info()) ? null : h('button', { type: 'button', class: 'pk-go fc-ask', onclick: async e => { const b = e.currentTarget; b.disabled = true; let r; try { r = await pickProducts(call); } finally { b.disabled = false; } if (!r) return;
    await reload(); undoToast(madeText(r), async () => { const u = await call('backAll', { batch: r.batch }); await reload(); if (u.kept) uiAlert('المصنع بدأ في جزء منهم خلاص، ففضل عنده. تقدر تلغيه من هنا.', { tone: 'warn' }); }); } }, '➕ اطلب تصنيع منتج');

  const back = async (btn, j) => { const what = j.stock ? `«${j.items[0].name}»` : jobName(j);
    if (j.status !== 'new' && !j.cancelled && !await uiConfirm(`ترجّع ${what} من المصنع؟\nالمصنع بدأ فيه، وهيوصله إشعار يوقف.`, { ok: 'رجّعه' })) return;
    if (await press(btn, () => call('back', { id: j.id }))) undoToast(`${what} رجع من المصنع`, async () => { await call('back', { id: j.id, on: false }); await reload(); });
  };
  // حالة طلبية واحدة. full = في تاب «في المصنع»، بمنتجاتها كلها
  const line = (j, full = false) => { const [text, cls] = facState(j);
    return h('div', { class: 'fc-strip ' + cls }, h('div', { class: 'fc-st' }, h('b', {}, text), isLate(j) ? h('span', { class: 'fc-late' }, '⏰ متأخر') : null),
      h('div', { class: 'small' }, [j.due && j.status !== 'ready' && `هيخلص ${dayName(j.due)}`, j.status === 'ready' ? `خلص ${agoText(j.readyAt)}` : `اتبعت ${agoText(j.at)}`, j.status === 'new' && 'المصنع لسه مابدأش'].filter(Boolean).join(' · ')),
      h('ul', { class: 'fc-items' }, j.items.map(i => h('li', {}, i.done ? '✓ ' : '', h('span', { dir: 'auto' }, i.our || i.name), h('b', {}, ` × ${i.qty}`), i.of > i.qty ? h('small', {}, ` (من ${i.of})`) : null, full ? itemOpts(i) : null))),
      j.note ? h('div', { class: 'small' }, '📝 ' + j.note) : null,
      can && !(j.stock && j.status === 'ready') ? h('div', { class: 'fc-acts' },
        h('button', { type: 'button', class: 'pk-btn', onclick: e => back(e.currentTarget, j) }, j.stock ? 'الغي الطلب' : '↩️ رجّعه من المصنع')) : null); };
  const strip = o => h('div', { class: 'fc-list' }, o.factory.map(j => line(j)));

  function board() {
    const f = info(), ORDER = { ready: 0, making: 1, new: 2 };
    const list = l => h('div', {}, askBtn(), l);
    if (!f.jobs.length) return list(empty(f.to.length ? 'مفيش طلبات في المصنع دلوقتي. من أي طلب دوس «🏭 ابعت للمصنع»، أو اطلب أي منتج من الزرار اللي فوق.' : 'لسه محدش اتحدد «مستلم طلبات المصنع» في البراند ده. مدير النظام بيحدده من الإدارة ← الفريق.'));
    return list(h('div', { class: 'pk-live' }, [...f.jobs].sort((a, b) => !!b.cancelled - !!a.cancelled || ORDER[a.status] - ORDER[b.status] || String(a.at).localeCompare(String(b.at))).map(j => h('div', { class: 'card pk-card' },
      h('div', { class: 'pk-head' }, h('strong', { class: 'pk-title' }, jobName(j)), h('span', { class: 'muted small' }, [j.pickup && '🏬 استلام من الفرع', `${total(j)} قطعة`].filter(Boolean).join(' · '))), j.stock ? h('div', { class: 'fc-pics' }, j.items.map(i => i.ourImg ? picBox(Promise.resolve([i.ourImg]), i.name) : null)) : null, line(j, true), j.stock && j.status === 'ready' ? h('a', { class: 'small', href: `#/${brand.id}/stock` }, 'وصلك؟ زوّد كميته من «المخزون»') : null))));
  }
  return { sendBtn, allBtn, mark, strip, board };
}
export const facStrip = (o, F) => F ? F.strip(o) : h('div', { class: 'fc-strip on' }, h('b', {}, `🏭 ${FAC_LABEL}`), h('div', { class: 'small' }, 'مايتسلّمش للعميل لحد ما المصنع يخلّصه.'));

// ─── «المنتجات اللي بنصنعها» ───
// بالأقسام: القسم الرئيسي بكل اللي تحته، أو فروع منه بس. بيرجّع true لو اتحفظ
export async function madeSheet({ store, brand, reload }) {
  const call = (action, x) => store.call('factory', { brandId: brand.id, action, ...x });
  let d; try { d = await call('made'); } catch (e) { uiError(e.message); return; }
  const on = new Set(d.cfg.cats), mains = d.cats.filter(c => !c.parent).sort((a, b) => b.n - a.n), was = [...on];
  if (!mains.length) return uiError('أقسام المتجر لسه ماتسحبتش. افتح «المخزون» ودوس «حدّث» الأول.');
  const tick = (c, extra = {}) => h('label', { class: 'fc-cat' }, h('input', { type: 'checkbox', checked: on.has(c.id) || !!extra.all, disabled: !!extra.all, onchange: e => { e.target.checked ? on.add(c.id) : on.delete(c.id); extra.redraw?.(); } }), h('span', { dir: 'auto' }, c.name), h('small', { class: 'muted' }, String(c.n)));
  const box = h('div', { class: 'fc-sheet fc-cats', tabindex: '-1' });
  const open = new Set(mains.filter(m => d.cats.some(c => c.parent === m.id && on.has(c.id))).map(m => m.id));
  const draw = () => box.replaceChildren(...mains.map(m => { const subs = d.cats.filter(c => c.parent === m.id), all = on.has(m.id);
    return h('div', { class: 'fc-row' + (all || subs.some(c => on.has(c.id)) ? ' on' : '') }, tick(m, { redraw: draw }),
      subs.length ? h('details', { open: open.has(m.id), ontoggle: e => { e.target.open ? open.add(m.id) : open.delete(m.id); } }, h('summary', { class: 'small' }, all ? 'كل الفروع' : 'اختار فروع بس'), subs.map(c => tick(c, { all, redraw: draw }))) : null); }));
  draw();
  const r = await uiSheet('إيه الأقسام اللي بنصنعها؟\nزرار المصنع هيظهر على منتجاتها بس. منتج لوحده؟ دوّر عليه بالاسم في «المخزون» وغيّره من الكارت.', { ok: 'احفظ', field: box, onOk: async b => { b.disabled = true; try { return { value: await call('madeSet', { cats: [...on] }) }; } catch (e) { b.disabled = false; return { error: e.message }; } } });
  if (!r) return;
  await reload(); undoToast('🏭 اتحفظت الأقسام اللي بنصنعها', async () => { await call('madeSet', { cats: was }); await reload(); });
}

// ─── طلب تصنيع للمخزون ───
// add(r, vid, n): بيزوّد الكمية على المتجر وباقي المنصات (stock.js). where(r, v): أسماء المنصات دي
export function stockSide({ store, brand, can, add, where, redraw, rowOf }) {
  const call = (action, x) => store.call('factory', { brandId: brand.id, action, ...x });
  let s = { on: false, to: [], jobs: [], cfg: null };
  const live = brand.modules?.factory?.enabled === true && can;
  const load = async () => { if (!live) return; try { s = await call('stock'); } catch { s = { on: false, to: [], jobs: [], cfg: null }; } redraw(); }; // السيرفر القديم مابيعرفهاش: القسم مابيظهرش
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); await load(); return true; } catch (e) { btn.disabled = false; uiError(e.message); return false; } };
  const num = v => +String(v).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
  const okNum = v => Number.isInteger(num(v)) && num(v) > 0 && num(v) < 1e5;

  async function make(r, btn) {
    const free = r.variants.filter(v => !s.jobs.some(j => j.pid === r.ref && j.vid === v.id));
    const v = await uiForm(`تطلب تصنيع «${r.name}»؟\nهيروح لـ ${s.to.join(' و')}.${r.variable && !r.variants.length ? ' اكتب المقاس في الملاحظة.' : ''}`, {
      ...(r.variants.length ? { vid: ['المقاس', h('select', {}, free.map(x => h('option', { value: x.id }, `${x.name || 'مقاس'}${x.qty != null ? ` (عندك ${x.qty})` : ''}`)))] } : {}),
      qty: ['العدد', h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: 'مثلًا 20' })], note: ['ملاحظة (اختياري)', h('input', { type: 'text', maxlength: 500, autocomplete: 'off' })] },
    { ok: 'اطلب التصنيع', check: x => okNum(x.qty) ? '' : 'اكتب عدد صحيح.' });
    if (!v) return; let id;
    if (await busy(btn, async () => { ({ id } = await call('make', { ref: r.ref, vid: v.vid || null, qty: num(v.qty), note: v.note })); })) undoToast(`🏭 «${r.name}» × ${num(v.qty)} اتطلب من المصنع`, async () => { await call('back', { id }); await load(); });
  }
  const flag = async (r, made, btn) => { const was = s.cfg.on[r.ref] ? true : s.cfg.off[r.ref] ? false : null;
    if (await busy(btn, () => call('madeSet', { ref: r.ref, made }))) undoToast(made ? `🏭 «${r.name}» بقى من اللي بنصنعه` : `«${r.name}» مابقاش من اللي بنصنعه`, async () => { await call('madeSet', { ref: r.ref, made: was }); await load(); }); };
  // الحجز الأول وبعده الزيادة: لو المتجر رفض، الطلبية بترجع مستنية زي ما كانت
  async function came(j, btn) {
    const r = rowOf(j.pid), v = j.vid ? r?.variants.find(x => x.id === j.vid) : null, i = j.items[0], x = v || r, counted = !!x && (v ? v.known !== false : !r.variable && !r.variants.length) && x.pool != null;
    let n = i.qty;
    if (counted) { const a = await uiPrompt(`وصلك كام من «${i.name}»؟\nالعدد هيتزوّد دلوقتي على ${where(r, v)}. الموجود حاليًا ${x.pool}.`, String(i.qty), { ok: 'زوّد المخزون', tone: 'warn', check: t => okNum(t) ? '' : 'اكتب عدد صحيح.' }); if (a == null) return; n = num(a); }
    else if (!await uiConfirm(`وصلك «${i.name}» × ${i.qty}؟\nالمنتج ده مابيتعدّش على المتجر، فالكمية هناك مش هتتغيّر.`, { ok: 'أيوه، وصل' })) return;
    await busy(btn, async () => { await call('got', { id: j.id }); if (counted) try { await add(r, j.vid, n); } catch (e) { await call('got', { id: j.id, on: false }).catch(() => {}); throw e; } });
  }
  const back = async (j, btn) => { if (j.status !== 'new' && !await uiConfirm(`تلغي طلب تصنيع «${j.items[0].name}»؟\n${j.status === 'ready' ? 'المصنع خلّصه خلاص. لو وصلك دوس «وصلت» بدل كده.' : 'المصنع بدأ فيه، وهيوصله إشعار يوقف.'}`, { ok: 'الغي الطلب', danger: true })) return;
    if (await busy(btn, () => call('back', { id: j.id }))) undoToast('طلب التصنيع اتلغى', async () => { await call('back', { id: j.id, on: false }); await load(); }); };
  const text = j => j.status === 'ready' ? `✅ خلص ${agoText(j.readyAt)}` : [j.status === 'making' ? '🏭 بيتصنّع' : '🏭 المصنع لسه مابدأش', j.due ? `هيخلص ${dayName(j.due)}` : `اتطلب ${agoText(j.at)}`].join(' · ');
  const card = j => { const i = j.items[0]; return h('div', { class: 'fc-strip ' + (j.status === 'ready' ? 'ok' : 'on') }, h('b', { dir: 'auto' }, `${i.name}${i.opts?.length ? ` (${i.opts[0].values.join()})` : ''} × ${i.qty}`), h('div', { class: 'small' }, text(j), isLate(j) ? ' · ⏰ متأخر' : ''), j.note ? h('div', { class: 'small' }, '📝 ' + j.note) : null,
    h('div', { class: 'fc-acts' }, j.status === 'ready' ? h('button', { type: 'button', class: 'pk-go', onclick: e => came(j, e.currentTarget) }, '📥 وصلت، زوّد المخزون') : null, h('button', { type: 'button', class: 'pk-btn', onclick: e => back(j, e.currentTarget) }, 'الغي الطلب'))); };

  // الكروت اللي فوق القايمة: طلبات المخزون المفتوحة، واختيار الأقسام
  function panel() {
    if (!s.on) return '';
    const l = [...s.jobs].sort((a, b) => (b.status === 'ready') - (a.status === 'ready') || String(a.at).localeCompare(String(b.at))), done = l.filter(j => j.status === 'ready').length;
    return h('div', {}, l.length ? h('details', { class: 'stk-prices', open: done > 0 }, h('summary', {}, `🏭 مطلوب من المصنع للمخزون (${l.length})`, done ? h('span', { class: 'stk-n' }, String(done)) : null), h('div', { class: 'fc-mk' }, l.map(card))) : null,
      h('div', { class: 'stk-home small' }, h('span', {}, madeSet(s.cfg) ? '🏭 زرار المصنع ظاهر على اللي بنصنعه بس' : '🏭 لسه ماتحددش إيه اللي بنصنعه، فزرار المصنع ظاهر على الكل'), h('button', { class: 'link', onclick: () => madeSheet({ store, brand, reload: load }) }, 'اختار الأقسام')));
  }
  // سطر المصنع في كارت المنتج. q = فيه بحث، وساعتها بيظهر تغيير المنتج لوحده
  function row(r, q) {
    if (!s.on) return null;
    const made = isMade(r, s.cfg), open = s.jobs.filter(j => j.pid === r.ref), more = made !== false && (r.variants.length ? r.variants.length > open.length : !open.length);
    const flagBtn = q && made != null ? h('button', { type: 'button', class: 'link small', onclick: e => flag(r, !made, e.currentTarget) }, made ? 'مش بنصنعه' : '🏭 ده بنصنعه') : null;
    if (made === false && !flagBtn && !open.length) return null;
    return h('div', { class: 'fc-mkrow' }, open.map(j => h('span', { class: 'small fc-mkon' }, `🏭 مطلوب ${j.items[0].qty}${j.status === 'ready' ? '، خلص' : ''}`)), more && s.to.length ? h('button', { type: 'button', class: 'stk-btn', onclick: e => make(r, e.currentTarget) }, '🏭 اطلب تصنيع') : null, flagBtn);
  }
  return { load, panel, row };
}
