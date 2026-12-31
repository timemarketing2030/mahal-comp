// «المخزون»: شاشة مسؤول المخزون، مكانين بس.
// 1) منتجات المتجر (سلة): صورة واسم ومخزون، وزرار «علّمه نفد».
// 2) المخزون: يزوّد أو يقلّل، والتغيير بينزل على كل منصات البراند، فمابيتحفظش غير بعد تحذير واحد واضح.
// كله من السيرفر (functions/src/stock-desk.js) من غير أسعار ولا تكلفة.
import { h, empty } from '../core/ui.js';
import { uiConfirm, uiError, uiAlert, uiRows, uiPrompt, uiForm } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { stockSide } from './factory-send.js';
import { CONNECTORS } from '../connectors/index.js';

const LOW = 3, PAGE = 40, STALE = 15 * 60e3;
const ui = { tab: 'shop', q: '', f: 'all', cat: '', sub: '', init: false, brand: null, edits: new Map(), n: PAGE };
const cname = t => CONNECTORS[t]?.name || t;
const names = ts => ts.map(cname).join(' و');
const toast = m => { const t = h('div', { class: 'ff-toast stk-toast', role: 'status' }, m); document.body.append(t); setTimeout(() => t.remove(), 4000); };
const norm = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const isOut = r => r.status === 'out' || r.qty === 0;
const fmtAt = iso => iso ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '—';

if (!document.getElementById('stk-css')) document.head.append(h('style', { id: 'stk-css' }, `
.stk { max-width:1100px; padding-bottom:80px; }
.stk .tabs button { font-size:1.05em; padding:11px 20px; }
.stk-bar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin-bottom:12px; }
.stk-bar input { flex:1 1 200px; min-width:0; padding:11px 14px; border:1px solid var(--line); border-radius:12px; background:#fff; font-size:16px; }
.stk-meta { display:flex; gap:10px; align-items:center; justify-content:space-between; margin-bottom:12px; }
.stk-stats { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; margin-bottom:12px; }
.stk-stat { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:10px 6px 9px; cursor:pointer; display:flex; flex-direction:column; align-items:center; gap:1px; min-width:0; color:var(--ink); }
.stk-stat b { font-size:1.55em; line-height:1.25; } .stk-stat span { font-size:.85em; color:var(--muted); }
.stk-stat.st-low b { color:#b45309; } .stk-stat.st-out b { color:#b91c1c; }
.stk-stat.on { border-color:var(--ink); box-shadow:0 0 0 1px var(--ink); } .stk-stat.on span { color:var(--ink); font-weight:600; }
.stk-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(330px,1fr)); gap:10px; }
.stk-card { background:var(--card); border:1px solid var(--line); border-inline-start:4px solid #cfcbc2; border-radius:var(--r); padding:10px 12px; display:grid; grid-template-columns:68px minmax(0,1fr); gap:12px; align-items:center; min-width:0; }
.stk-card.st-ok { border-inline-start-color:#22a352; } .stk-card.st-low { border-inline-start-color:#e08a1e; } .stk-card.st-out { border-inline-start-color:#d23b3b; }
.stk-img { display:grid; place-items:center; background:var(--bg); color:var(--muted); font-size:1.4em; overflow:hidden; }
.stk-img img { width:100%; height:100%; object-fit:cover; display:block; }
.stk-card .stk-img { width:68px; height:68px; border-radius:12px; }
.stk-card.st-out .stk-img img { opacity:.45; }
.stk-in { display:flex; flex-direction:column; gap:8px; min-width:0; }
.stk-name { font-weight:600; line-height:1.45; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; overflow-wrap:anywhere; }
.stk-act { display:flex; align-items:center; justify-content:space-between; gap:8px; }
.stk-qty { display:flex; align-items:baseline; gap:5px; color:var(--muted); font-size:.85em; min-width:0; }
.stk-qty b { font-size:1.6em; line-height:1; color:#15803d; } .stk-qty.st-low b { color:#b45309; } .stk-qty.st-out b, .stk-qty.st-open b { font-size:1.15em; } .stk-qty.st-out b { color:#b91c1c; } .stk-qty.st-open b { color:var(--muted); font-weight:600; }
.stk-card .stk-btn { width:auto; flex:none; min-height:40px; padding:6px 14px; }
.stk-btn { border:1px solid var(--line); background:#fff; border-radius:10px; min-height:44px; padding:8px 12px; cursor:pointer; font-weight:600; width:100%; }
.stk-step button.inf { font-size:1.15em; color:var(--muted); } .stk-card .stk-act { flex-wrap:wrap; }
.stk-card.dirty { border-color:var(--accent); } .stk-card .stk-qty { align-items:center; }
.stk-card .stk-step { gap:4px; } .stk-card .stk-step button { width:38px; height:40px; } .stk .stk-card .stk-step input { width:54px; height:40px; } .stk-card .stk-act > .stk-btn { width:auto; flex:none; padding:6px 10px; white-space:nowrap; }
.stk-two-btn { display:flex; gap:6px; flex:none; } .stk-card .stk-two-btn .stk-btn { padding:6px 10px; white-space:nowrap; }
.stk-btn.stop { color:#b91c1c; border-color:#f3c2c2; } .stk-btn.back { color:#15803d; border-color:#b9e2c5; }
.stk-btn:disabled, .stk-step button:disabled { opacity:.5; cursor:default; }
.stk-warn { background:#fff6e0; border:1px solid #f0d28a; color:#7a4b00; border-radius:12px; padding:12px 14px; margin-bottom:12px; line-height:1.7; }
.stk-list { display:grid; grid-template-columns:repeat(auto-fill,minmax(430px,1fr)); gap:10px; align-items:start; }
.stk-row { background:var(--card); border:1px solid var(--line); border-radius:var(--r); padding:10px 12px; }
.stk-line { display:grid; grid-template-columns:52px minmax(0,1fr) auto; gap:12px; align-items:center; }
.stk-line .stk-img { width:52px; height:52px; border-radius:10px; font-size:1.2em; }
.stk-line.v { grid-template-columns:minmax(0,1fr) auto; padding-top:10px; margin-top:10px; border-top:1px solid var(--line); }
.stk-row.dirty { border-color:var(--accent); box-shadow:0 0 0 1px var(--accent); }
.stk-on { color:var(--muted); font-size:.8em; margin-top:2px; }
.stk-step { display:flex; align-items:center; gap:6px; direction:ltr; }
.stk-step button { width:44px; height:44px; border-radius:12px; border:1px solid var(--line); background:#fff; font-size:1.4em; line-height:1; cursor:pointer; }
.stk .stk-step input { width:66px; height:44px; text-align:center; font-size:17px; font-weight:700; border:1px solid var(--line); border-radius:12px; background:#fff; padding:0; }
.stk-step input.ch { border-color:var(--accent); background:#fffaf0; }
.stk-save { position:fixed; bottom:14px; inset-inline:14px; margin:0 auto; max-width:520px; z-index:45; background:#1d1f23; color:#fff; border-radius:16px; padding:10px 12px 10px 14px; display:flex; gap:10px; align-items:center; justify-content:space-between; box-shadow:0 8px 28px rgba(0,0,0,.28); }
.stk-save button { min-height:44px; border-radius:11px; border:0; padding:0 18px; font-weight:700; cursor:pointer; background:var(--accent); color:#1d1f23; }
.stk-save button.no { background:none; color:#fff; padding:0 8px; font-weight:400; }
.stk-toast { bottom:88px; }
.stk-moves li { display:block; }
.stk-form { background:var(--card); border:1px solid var(--line); border-radius:var(--r); padding:14px; display:grid; gap:12px; max-width:560px; margin-bottom:18px; }
.stk-form h3 { margin:0; font-size:1.1em; } .stk-form p { margin:-6px 0 0; }
.stk-form label { display:grid; gap:5px; font-weight:600; } .stk-form label small { font-weight:400; color:var(--muted); }
.stk-form input[type=text], .stk-form textarea { width:100%; padding:11px 12px; border:1px solid var(--line); border-radius:12px; background:#fff; font-size:16px; font-family:inherit; }
.stk-two { display:grid; grid-template-columns:120px minmax(0,1fr); gap:12px; align-items:stretch; }
.stk-shot { border:1.5px dashed #cfc9bc; border-radius:12px; min-height:120px; display:grid; place-items:center; text-align:center; cursor:pointer; overflow:hidden; font-weight:400 !important; color:var(--muted); background:var(--bg); gap:0 !important; padding:6px; }
.stk-shot img { width:100%; height:100%; max-height:150px; object-fit:cover; border-radius:8px; display:block; } .stk-shot span { font-size:1.7em; display:block; }
.stk-go { min-height:48px; border:0; border-radius:12px; background:var(--ink); color:#fff; font-weight:700; cursor:pointer; font-size:1.02em; } .stk-go:disabled { opacity:.55; }
.stk-ideas { display:grid; grid-template-columns:repeat(auto-fill,minmax(330px,1fr)); gap:10px; }
.stk-idea { background:var(--card); border:1px solid var(--line); border-radius:var(--r); padding:10px 12px; display:grid; grid-template-columns:68px minmax(0,1fr); gap:12px; align-items:start; }
.stk-idea .stk-img { width:68px; height:68px; border-radius:12px; } .stk-idea .pill { align-self:flex-start; }
.stk-idea .stk-act { justify-content:flex-start; flex-wrap:wrap; } .stk-idea .stk-btn { width:auto; min-height:40px; padding:6px 14px; } .stk-btn.yes { background:#15803d; color:#fff; border-color:#15803d; }
.stk-h { margin:0 0 10px; font-size:1em; }
.stk-bar select { flex:0 1 240px; min-width:0; max-width:100%; padding:11px 12px; border:1px solid var(--line); border-radius:12px; background:#fff; color:var(--ink); font-size:16px; font-family:inherit; cursor:pointer; text-overflow:ellipsis; }
.stk-bar select.on { border-color:var(--ink); box-shadow:0 0 0 1px var(--ink); font-weight:600; }
.stk-price { display:flex; flex-wrap:wrap; gap:4px 10px; align-items:baseline; font-size:.9em; color:var(--muted); min-width:0; }
.stk-price b { color:var(--ink); font-size:1.08em; } .stk-price s { opacity:.7; } .stk-price small { font-size:.82em; } .stk-wait { color:#b45309; }
.stk-prices { background:var(--card); border:1px solid var(--line); border-radius:var(--r); padding:10px 12px; margin-bottom:12px; }
.stk-prices summary { cursor:pointer; font-weight:700; min-height:32px; display:flex; align-items:center; gap:8px; } .stk-prices[open] summary { margin-bottom:10px; }
.stk-subs { display:flex; flex-wrap:wrap; gap:6px; margin-bottom:12px; }
.stk-subs button { border:1px solid var(--line); background:var(--card); color:var(--ink); border-radius:999px; padding:7px 13px; min-height:40px; cursor:pointer; font-size:.92em; max-width:100%; }
.stk-subs button small { color:var(--muted); margin-inline-start:5px; } .stk-subs button.on { background:var(--ink); color:#fff; border-color:var(--ink); } .stk-subs button.on small { color:#fff; opacity:.75; }
.stk-home { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin:-4px 0 10px; color:var(--muted); }
.stk-sec { display:flex; align-items:baseline; gap:8px; margin:18px 0 8px; font-size:1.05em; font-weight:700; } .stk-sec:first-child { margin-top:2px; } .stk-sec small { color:var(--muted); font-weight:400; }
.stk-n { display:inline-block; min-width:20px; padding:0 6px; border-radius:10px; background:#d23b3b; color:#fff; font-size:.75em; line-height:20px; margin-inline-start:6px; }
@media (max-width:640px) {
  .stk-grid, .stk-list { grid-template-columns:minmax(0,1fr); }
  .stk-bar select { flex:1 1 100%; }
  .stk-qty { white-space:nowrap; font-size:.78em; } .stk-card .stk-two-btn .stk-btn { padding:6px 8px; font-size:.92em; } .stk-card { gap:10px; padding:10px; }
  .stk .tabs.main { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px; } .stk .tabs.main button { padding:11px 2px; font-size:.9em; white-space:nowrap; margin:0; }
  .stk-ideas { grid-template-columns:minmax(0,1fr); }
  .stk-row > .stk-line:first-child:has(.stk-step) { grid-template-columns:52px minmax(0,1fr); } .stk-row > .stk-line:first-child .stk-step { grid-column:1/-1; justify-content:flex-end; }
}`));

const pic = r => {
  const box = h('div', { class: 'stk-img' }), none = () => box.replaceChildren('🖼️');
  if (r.image) box.append(h('img', { src: r.image, alt: '', loading: 'lazy', onerror: none })); else none();
  return box;
};

export async function render({ store, brand, role }) {
  if (ui.brand !== brand.id) Object.assign(ui, { brand: brand.id, tab: 'shop', q: '', f: 'all', cat: '', sub: '', init: true, n: PAGE, edits: new Map() });
  const can = role === 'keeper' || role === 'manager';
  const call = (action, x = {}) => store.call('stockDesk', { brandId: brand.id, action, ...x });
  let d = await call('list'), refreshing = false, saving = false;
  const root = h('div', { class: 'stk' });
  if (!d.home) { root.append(empty('مفيش متجر أساسي (سلة أو ووكومرس) متربط بالبراند ده لسه. الربط من إدارة البراند ← المتجر والدفع والشحن.')); return root; }
  const shop = cname(d.home);
  if (ui.init) { ui.cat = d.homeCat || ''; ui.sub = ''; ui.init = false; } // أول فتحة: على القسم الافتراضي للبراند لو متحدد
  const top = h('div'), body = h('div'), foot = h('div');
  root.append(top, body, foot);

  const refresh = async (quiet = false) => {
    if (refreshing) return; refreshing = true; draw();
    try { d = await call('refresh'); if (!quiet) toast('✅ القايمة اتحدّثت'); }
    catch (e) { if (!quiet) uiError(e.message); }
    refreshing = false; draw();
  };
  const reload = async () => { d = await call('list'); draw(); };
  const failed = res => (res.others || []).filter(o => !o.ok).map(o => `• ${cname(o.type)}: ${o.error}`);

  // ─── منتجات المتجر ───
  const where = r => [d.home, ...new Set([...r.on, ...r.variants.flatMap(v => v.on)])];
  const flip = async (r, mode, btn) => {
    const out = mode === 'out', on = where(r);
    const ok = await uiConfirm(out ? `«${r.name}» نفدت كميته؟ هيبان للعملاء إنه خلص على ${names(on)}.` : `ترجّع «${r.name}» متوفر؟ هيرجع يتباع على ${shop}، وعلى باقي المنصات بكميته القديمة.`,
      { title: out ? 'نفدت الكمية؟' : 'رجع متوفر؟', ok: out ? 'أيوه، نفدت' : 'أيوه، رجّعه', danger: out });
    if (!ok) return;
    btn.disabled = true; btn.textContent = 'بيتنفّذ…';
    try {
      const bad = failed(await call('change', { ref: r.ref, mode })); await reload();
      bad.length ? uiAlert(`⚠️ اتغيّر على ${shop} بس فيه منصات ماتحدّثتش:\n${bad.join('\n')}`) : toast(out ? '⛔ اتعلّم «نفد»' : '✅ رجع متوفر');
    } catch (e) { draw(); uiError(e.message); }
  };
  const low = r => r.variants.length ? r.variants.some(v => v.qty != null && v.qty <= LOW) : r.qty != null && r.qty > 0 && r.qty <= LOW;
  const state = r => isOut(r) ? 'out' : low(r) ? 'low' : r.qty == null && !r.variants.length ? 'open' : 'ok';
  const qtyBox = r => { const st = state(r);
    return h('div', { class: 'stk-qty st-' + st }, st === 'out' ? h('b', {}, 'نفد') : r.qty == null ? h('b', {}, r.variable || r.variants.length ? 'حسب المقاس' : 'كمية مفتوحة') : [h('b', {}, String(r.qty)), 'في المخزون']); };
  // ─── السعر (شامل الضريبة) وطلب تعديله. التعديل بيتنفذ على المتجر بعد اعتماد مدير القسم ───
  let prices = null;
  const loadPrices = async () => { try { prices = (await call('prices')).prices; } catch { prices = null; } draw(); }; // السيرفر القديم مابيعرفهاش: القسم مابيظهرش
  const money = n => String(Math.round(n * 100) / 100);
  const priceText = p => p.sale != null ? [h('s', {}, money(p.price)), ' ', h('b', {}, money(p.sale))] : h('b', {}, money(p.price));
  const waiting = r => (prices || []).find(x => x.ref === r.ref && x.status === 'new');
  const askPrice = async r => {
    const f = (v, ph) => h('input', { type: 'text', inputmode: 'decimal', dir: 'ltr', maxlength: 10, value: v ?? '', placeholder: ph });
    const v = await uiForm(`«${r.name}»: اكتب السعر شامل الضريبة. الطلب بيروح للاعتماد، والسعر مابيتغيّرش على ${shop} غير بعده.`,
      { price: ['السعر قبل الخصم', f(r.price, '0')], sale: ['السعر بعد الخصم (سيبه فاضي لو مفيش خصم)', f(r.sale, '')], notes: ['السبب (اختياري)', h('input', { type: 'text', maxlength: 300, placeholder: 'المورد زوّد السعر…' })] },
      { title: 'تطلب تعديل السعر؟', ok: 'ابعت الطلب', check: x => !x.price ? 'اكتب السعر قبل الخصم.' : '' });
    if (!v) return;
    try { await call('priceNew', { ref: r.ref, ...v }); toast('✅ طلب تعديل السعر اتبعت للاعتماد'); await loadPrices(); }
    catch (e) { uiError(e.message); }
  };
  const priceLine = r => {
    if (r.price == null) return null;
    const w = waiting(r);
    return h('div', { class: 'stk-price' }, h('span', {}, 'السعر ', priceText(r), h('small', {}, ' شامل الضريبة')),
      w ? h('span', { class: 'stk-wait' }, '⏳ مطلوب ', priceText(w.to))
        : can && prices && !r.variable && !r.variants.length ? h('button', { class: 'link', onclick: () => askPrice(r) }, '✏️ اطلب تعديل') : null);
  };
  const decidePrice = async (x, ok, btn) => {
    let reason = '';
    if (ok) { if (!await uiConfirm(`«${x.name}» سعره هيتغيّر على ${shop} دلوقتي والعملاء هيشوفوه: ${x.to.sale != null ? `${money(x.to.price)} وبعد الخصم ${money(x.to.sale)}` : money(x.to.price)} شامل الضريبة.`, { title: 'تعتمد السعر الجديد؟', ok: 'اعتمد وغيّره' })) return; }
    else { reason = await uiPrompt('السبب هيوصل لصاحب الطلب (اختياري).', '', { title: 'ترفض تعديل السعر؟', ok: 'ارفض', danger: true }); if (reason == null) return; }
    btn.disabled = true; btn.textContent = 'بيتنفّذ…';
    try { await call('priceDecide', { id: x.id, ok, reason }); toast(ok ? `✅ السعر اتغيّر على ${shop}` : 'اترفض'); d = await call('list'); await loadPrices(); }
    catch (e) { draw(); uiError(e.message); }
  };
  const priceCard = x => h('article', { class: 'stk-idea' }, pic(x), h('div', { class: 'stk-in' },
    h('div', { class: 'stk-name', dir: 'auto' }, x.name),
    h('div', { class: 'stk-price' }, h('span', {}, priceText(x.from), ' ← ', priceText(x.to), h('small', {}, ' شامل الضريبة'))),
    h('div', { class: 'muted small', dir: 'auto' }, [x.byName, x.notes].filter(Boolean).join(' · ')),
    x.status === 'new' ? (role === 'manager' ? h('div', { class: 'stk-act' }, h('button', { class: 'stk-btn yes', onclick: e => decidePrice(x, true, e.target) }, '✅ اعتمد'), h('button', { class: 'stk-btn', onclick: e => decidePrice(x, false, e.target) }, 'ارفض')) : h('span', { class: 'pill' }, '⏳ مستني الاعتماد'))
      : h('div', { class: 'muted small', dir: 'auto' }, x.status === 'approved' ? `✅ اتعدّل${x.decidedByName ? ` · ${x.decidedByName}` : ''}` : `✖️ اترفض${x.reason ? ` · ${x.reason}` : ''}`)));
  const pricePanel = () => {
    if (!prices?.length) return '';
    const wait = prices.filter(x => x.status === 'new'), rest = prices.filter(x => x.status !== 'new').slice(0, 12);
    return h('details', { class: 'stk-prices', open: role === 'manager' && wait.length > 0 }, h('summary', {}, '🏷️ طلبات تعديل السعر', wait.length ? h('span', { class: 'stk-n' }, String(wait.length)) : null),
      h('div', { class: 'stk-ideas' }, [...wait, ...rest].map(priceCard)));
  };
  // «🏭 اطلب تصنيع» من غير طلب عميل، واللي خلص بيتزوّد من هنا (factory-send.js)
  const MK = stockSide({ store, brand, can, redraw: () => draw(), rowOf: ref => d.rows.find(r => r.ref === ref), where: (r, v) => names([d.home, ...(v || r).on]),
    add: async (r, vid, n) => { const bad = failed(await call('change', { ref: r.ref, vid: vid || null, mode: 'add', n })); await reload(); bad.length ? uiAlert(`⚠️ اتزوّد على ${shop} بس فيه منصات ماتحدّثتش:\n${bad.join('\n')}`) : toast(`✅ «${r.name}» زاد ${n}`); } });
  const shopCard = r => {
    const out = isOut(r), open = r.qty == null || r.variants.length > 0;
    const toPool = () => { ui.tab = 'pool'; ui.q = r.name; ui.f = 'all'; ui.cat = ''; ui.sub = ''; draw(); };
    const add = h('button', { class: 'stk-btn back', onclick: toPool }, '➕ زوّد');
    // المتوفر: الاتنين مع بعض. اللي نفد: «زوّد» بس (والمفتوح أو أبو مقاسات: «رجّعه متوفر»)
    const btn = !can || r.variable ? null
      : !out ? h('div', { class: 'stk-two-btn' }, add, h('button', { class: 'stk-btn stop', onclick: e => flip(r, 'out', e.target) }, '⛔ نفد'))
      : open && r.qty !== 0 ? h('button', { class: 'stk-btn back', onclick: e => flip(r, 'back', e.target) }, '↩️ رجّعه متوفر')
      : (add.textContent = '➕ زوّد الكمية', add);
    // المنتج اللي من غير مقاسات: العدد بيتعدّل من الكارت نفسه (− و+ أو يتكتب)، والحفظ من الشريط اللي تحت
    const direct = can && !r.variable && !r.variants.length && !(out && r.qty !== 0);
    const dirty = ui.edits.has(r.ref + '|');
    return h('article', { class: 'stk-card st-' + state(r) + (dirty ? ' dirty' : '') }, pic(r), h('div', { class: 'stk-in' },
      h('div', { class: 'stk-name', dir: 'auto', title: r.name }, r.name), priceLine(r),
      direct ? h('div', { class: 'stk-act' }, h('div', { class: 'stk-qty st-' + state(r) }, stepper(r), out ? h('b', {}, 'نفد') : r.qty == null ? 'مفتوحة' : ''), out ? null : h('button', { class: 'stk-btn stop', onclick: e => flip(r, 'out', e.target) }, '⛔ نفد'))
        : h('div', { class: 'stk-act' }, qtyBox(r), btn), MK.row(r, !!ui.q.trim())));
  };

  // ─── المخزون ───
  // التعديل: +/- بيتبعت كفرق (لو اتباع حاجة في النص بيتحسب صح)، والرقم المكتوب بيتبعت زي ما هو
  const stepper = (r, v = null) => {
    const x = v || r, key = r.ref + '|' + (v?.id || ''), base = x.pool ?? null;
    if (v && !v.known) return h('span', { class: 'muted small' }, 'حدّث القايمة');
    const e = ui.edits.get(key), val = e ? e.val : base;
    const set = (nv, mode) => {
      if (nv == null || nv === base) ui.edits.delete(key);
      else ui.edits.set(key, { ref: r.ref, vid: v?.id || null, val: nv, base, name: r.name + (v ? ` · ${v.name}` : ''), on: [d.home, ...x.on], ...(mode === 'typed' || ui.edits.get(key)?.typed || base == null ? { typed: true } : {}) });
      inp.value = nv ?? ''; inp.classList.toggle('ch', ui.edits.has(key));
      inp.closest('.stk-row, .stk-card')?.classList.toggle('dirty', [...ui.edits.keys()].some(k => k.startsWith(r.ref + '|'))); saveBar();
    };
    const label = x.name || r.name;
    // لا نهائي: المتجر مابيعدّش المنتج. على المتجر الأساسي بس
    const setOpen = () => {
      if (base == null) ui.edits.delete(key);
      else ui.edits.set(key, { ref: r.ref, vid: v?.id || null, val: null, open: true, base, name: r.name + (v ? ` · ${v.name}` : ''), on: [d.home] });
      inp.value = ''; inp.classList.toggle('ch', ui.edits.has(key));
      inp.closest('.stk-row, .stk-card')?.classList.toggle('dirty', [...ui.edits.keys()].some(k => k.startsWith(r.ref + '|'))); saveBar();
    };
    const inp = h('input', { type: 'text', inputmode: 'numeric', class: e ? 'ch' : '', value: val ?? '', placeholder: '∞', disabled: !can || saving, 'aria-label': `كمية ${label}`,
      onfocus: ev => ev.target.select(),
      onchange: ev => { const s = ev.target.value.replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).trim(); if (s === '') return set(base); if (!/^\d{1,6}$/.test(s)) { toast('اكتب عدد صحيح'); return set(ui.edits.get(key)?.val ?? base); } set(+s, 'typed'); } });
    // المفتوح مابيتحسبش +1: لازم العدد اللي موجود فعلًا يتكتب (غير كده هيبقى «1» بالغلط)
    const bump = k => () => { const c = ui.edits.get(key)?.val ?? base; if (c == null) { toast('الكمية مفتوحة. اكتب العدد اللي عندك'); inp.focus(); return; } set(Math.max(0, c + k)); };
    return h('div', { class: 'stk-step' },
      h('button', { type: 'button', disabled: !can || saving, 'aria-label': `قلّل ${label}`, onclick: bump(-1) }, '−'), inp,
      h('button', { type: 'button', disabled: !can || saving, 'aria-label': `زوّد ${label}`, onclick: bump(1) }, '+'),
      h('button', { type: 'button', class: 'inf', disabled: !can || saving, title: 'كمية لا نهائية', 'aria-label': `خلّي كمية ${label} لا نهائية`, onclick: setOpen }, '∞'));
  };
  const onText = (r, v = null) => { const x = v || r; return h('div', { class: 'stk-on' }, `على ${names([d.home, ...x.on])}`, x.pool == null ? ' · كمية مفتوحة' : x.pool === 0 ? ' · نفد' : ''); };
  const poolRow = r => h('article', { class: 'stk-row' + ([...ui.edits.keys()].some(k => k.startsWith(r.ref + '|')) ? ' dirty' : '') },
    h('div', { class: 'stk-line' }, pic(r), h('div', {}, h('div', { class: 'stk-name', dir: 'auto', title: r.name }, r.name), r.variants.length ? h('div', { class: 'stk-on' }, `${r.variants.length} مقاس`) : r.variable ? h('div', { class: 'stk-on' }, `ليه مقاسات: كميته من ${shop} نفسها`) : onText(r)),
      r.variants.length || r.variable ? h('span') : stepper(r)),
    r.variants.map(v => h('div', { class: 'stk-line v' }, h('div', {}, h('div', { dir: 'auto' }, v.name || 'مقاس'), onText(r, v)), stepper(r, v))));

  const save = async () => {
    const list = [...ui.edits.entries()], all = [...new Set(list.flatMap(([, e]) => e.on))];
    const ok = await uiConfirm(`الكميات دي هتتغيّر دلوقتي على ${names(all)}. اللي هتكتبه هو اللي العملاء هيقدروا يشتروه.`, {
      title: 'هتغيّر المخزون على كل المنصات', ok: 'أيوه، غيّر المخزون', tone: 'warn',
      body: uiRows('التغييرات', list.map(([, e]) => ({ title: e.name, sub: names(e.on), tag: `${e.base ?? 'مفتوح'} ← ${e.open ? 'لا نهائي' : e.val}` }))) });
    if (!ok) return;
    saving = true; draw();
    const bad = []; let done = 0;
    for (const [i, [key, e]] of list.entries()) {
      saveBar(`بيحفظ ${i + 1} من ${list.length}…`);
      try {
        const res = await call('change', { ref: e.ref, vid: e.vid, ...(e.open ? { mode: 'open' } : e.typed ? { mode: 'set', n: e.val } : { mode: 'add', n: e.val - e.base }) });
        ui.edits.delete(key); done++;
        failed(res).forEach(x => bad.push(`${x} (${e.name})`));
      } catch (err) { bad.push(`• ${e.name}: ${err.message}`); }
    }
    saving = false;
    await reload().catch(() => draw());
    bad.length ? uiAlert(`⚠️ اتحفظ ${done} من ${list.length}، وفيه حاجات ماكملتش:\n${bad.join('\n')}`) : toast(`✅ المخزون اتغيّر (${done})`);
  };
  function saveBar(text) {
    const n = ui.edits.size;
    foot.replaceChildren(...(n && (ui.tab !== 'ideas' || saving) ? [h('div', { class: 'stk-save' }, h('span', { role: 'status' }, text || (n === 1 ? 'تعديل واحد لسه ماتحفظش' : n === 2 ? 'تعديلين لسه ماتحفظوش' : n <= 10 ? `${n} تعديلات لسه ماتحفظوش` : `${n} تعديل لسه ماتحفظوش`)),
      saving ? null : h('div', {}, h('button', { class: 'no', onclick: () => { ui.edits.clear(); draw(); } }, 'إلغاء'), h('button', { onclick: save }, 'احفظ')))] : []));
  }

  // ─── اقتراح منتج: بيتبعت لمدير القسم، ولما يعتمده يدخل طلب في رحلة المنتج ───
  let ideas = null; const draft = { name: '', price: '', notes: '', image: '' };
  const pending = () => (ideas || []).filter(x => x.status === 'new').length;
  const loadIdeas = async () => { try { ideas = (await call('ideas')).ideas; } catch (e) { ideas = []; if (ui.tab === 'ideas') uiError(e.message); } draw(); };
  const shrink = file => new Promise((res, rej) => { const img = new Image();
    img.onload = () => { const r = Math.min(1, 1000 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * r); cv.height = Math.round(img.height * r); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      let q = .72, u = cv.toDataURL('image/jpeg', q); while (u.length > 420000 && q > .3) { q -= .12; u = cv.toDataURL('image/jpeg', q); } URL.revokeObjectURL(img.src); res(u); };
    img.onerror = rej; img.src = URL.createObjectURL(file); });
  function ideaForm() {
    const shot = h('label', { class: 'stk-shot' }), file = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { draft.image = await shrink(f); paint(); } catch { toast('الصورة مش مقروءة. جرّب صورة تانية.'); } } });
    const paint = () => shot.replaceChildren(file, draft.image ? h('img', { src: draft.image, alt: 'صورة المنتج' }) : h('div', {}, h('span', {}, '📷'), 'صورة المنتج'));
    paint();
    const go = h('button', { class: 'stk-go', type: 'button', onclick: async () => {
      if (!draft.name.trim() && !draft.image) { toast('اكتب اسم المنتج أو حط صورته'); return; }
      go.disabled = true; go.textContent = 'بيتبعت…';
      try { await call('ideaNew', { ...draft }); Object.assign(draft, { name: '', price: '', notes: '', image: '' }); toast('✅ الاقتراح اتبعت للاعتماد'); await loadIdeas(); }
      catch (e) { go.disabled = false; go.textContent = 'ابعت الاقتراح'; uiError(e.message); }
    } }, 'ابعت الاقتراح');
    const inp = (k, o) => h('input', { type: 'text', value: draft[k], oninput: e => { draft[k] = e.target.value; }, ...o });
    return h('div', { class: 'stk-form' }, h('h3', {}, '➕ إضافة منتج جديد'), h('p', { class: 'muted small' }, 'اكتب اسمه أو حط صورته. بعد الاعتماد بيدخل رحلة المنتج.'),
      h('div', { class: 'stk-two' }, shot, h('div', { style: 'display:grid;gap:12px;align-content:start' },
        h('label', {}, 'اسم المنتج', inp('name', { placeholder: 'مثلًا: مبخرة خشب صغيرة', maxlength: 300 })),
        h('label', {}, h('span', {}, 'السعر ', h('small', {}, '(اختياري)')), inp('price', { inputmode: 'decimal', placeholder: '0', maxlength: 10 })))),
      h('label', {}, h('span', {}, 'ملاحظة ', h('small', {}, '(اختياري)')), h('textarea', { rows: 2, maxlength: 1000, placeholder: 'العملاء بيسألوا عليه، شوفته فين…', oninput: e => { draft.notes = e.target.value; } }, draft.notes)), go);
  }
  const decide = async (x, ok, btn) => {
    let reason = '';
    if (ok) { if (!await uiConfirm(`«${x.name || 'المنتج المقترح'}» هيدخل طلب جديد في رحلة المنتج وياخد دورته عادي.`, { title: 'تعتمد الاقتراح؟', ok: 'اعتمد' })) return; }
    else { reason = await uiPrompt('السبب هيوصل لصاحب الاقتراح (اختياري).', '', { title: 'ترفض الاقتراح؟', ok: 'ارفض', danger: true, placeholder: 'موجود عندنا، مش مناسب…' }); if (reason == null) return; }
    btn.disabled = true;
    try { const r = await call('ideaDecide', { id: x.id, ok, reason }); toast(ok ? `✅ دخل رحلة المنتج (${r.code})` : 'اترفض'); await loadIdeas(); }
    catch (e) { btn.disabled = false; uiError(e.message); }
  };
  const ideaCard = x => h('article', { class: 'stk-idea' }, pic(x), h('div', { class: 'stk-in' },
    h('div', { class: 'stk-name', dir: 'auto' }, x.name || 'منتج بالصورة'),
    h('div', { class: 'stk-on' }, [x.price != null ? `السعر: ${x.price}` : '', role === 'manager' ? x.byName : '', fmtAt(x.at)].filter(Boolean).join(' · ')),
    x.notes ? h('div', { class: 'small', dir: 'auto' }, x.notes) : null,
    x.status === 'approved' ? h('span', { class: 'pill green' }, `✅ اتعتمد ودخل الرحلة${x.reqCode ? ` · ${x.reqCode}` : ''}`)
      : x.status === 'rejected' ? h('span', { class: 'pill red' }, `ماتعتمدش${x.reason ? `: ${x.reason}` : ''}`)
      : role === 'manager' ? h('div', { class: 'stk-act' }, h('button', { class: 'stk-btn yes', onclick: e => decide(x, true, e.target) }, 'اعتمد'), h('button', { class: 'stk-btn stop', onclick: e => decide(x, false, e.target) }, 'ارفض'))
      : h('span', { class: 'pill orange' }, '⏳ مستني الاعتماد')));
  function ideasView() {
    const wait = (ideas || []).filter(x => x.status === 'new'), rest = (ideas || []).filter(x => x.status !== 'new');
    const sec = (t, l) => l.length ? [h('h3', { class: 'stk-h' }, t), h('div', { class: 'stk-ideas', style: 'margin-bottom:18px' }, l.map(ideaCard))] : [];
    return h('div', {}, ...(role === 'manager' ? sec(`مستني اعتمادك (${wait.length})`, wait) : []), can ? ideaForm() : null,
      ...(ideas == null ? [h('div', { class: 'loading' }, 'بيحمّل…')] : role === 'manager' ? sec('اللي اتاخد فيه قرار', rest) : sec('اقتراحاتي', ideas)));
  }

  // الأقسام: الرئيسي زي ما هو على المتجر، ومنه الفرعي. ui.cat = القسم الرئيسي ('' = الكل)، ui.sub = الفرعي جواه
  const NONE = '-', nameOf = id => id === NONE ? 'من غير قسم' : (d.cats || []).find(c => c.id === id)?.name || (id.startsWith('n:') ? id.slice(2) : 'قسم');
  const mainsOf = r => r.in?.length ? [...new Set(r.in.map(p => p[0]))] : r.cat ? ['n:' + r.cat] : [NONE]; // السيرفر القديم بيبعت cat بس
  const subsOf = (r, m) => { const l = (r.in || []).filter(p => p[0] === m).map(p => p[1] || NONE); return l.length ? l : [NONE]; };
  const tally = (rows, keys) => { const m = new Map(); rows.forEach(r => keys(r).forEach(k => m.set(k, (m.get(k) || 0) + 1))); return [...m].sort((a, b) => (a[0] === NONE) - (b[0] === NONE) || b[1] - a[1] || nameOf(a[0]).localeCompare(nameOf(b[0]), 'ar')); };
  const mains = () => tally(d.rows, mainsOf);
  const inMain = () => ui.cat ? d.rows.filter(r => mainsOf(r).includes(ui.cat)) : d.rows;
  const subs = () => ui.cat ? tally(inMain(), r => subsOf(r, ui.cat)) : [];
  const inCat = () => ui.cat && ui.sub ? inMain().filter(r => subsOf(r, ui.cat).includes(ui.sub)) : inMain();
  const groupOf = r => ui.cat ? ui.sub || subsOf(r, ui.cat)[0] : mainsOf(r)[0];
  const secName = k => ui.cat && k === NONE ? `${nameOf(ui.cat)} (من غير قسم فرعي)` : nameOf(k);
  const setHome = async cat => {
    const prev = d.homeCat || '', put = async c => { await call('homeCat', { cat: c }); d.homeCat = c || null; draw(); };
    try { await put(cat); undoToast(cat ? `الشاشة هتفتح على «${nameOf(cat)}» عند الكل` : 'الشاشة هتفتح على كل الأقسام', () => put(prev)); }
    catch (e) { uiError(e.message); }
  };
  const list = h('div');
  function drawList() {
    const q = norm(ui.q).trim(), pool = ui.tab === 'pool';
    const hit = inCat().filter(r => (!q || norm(r.name + ' ' + r.variants.map(v => v.name).join(' ')).includes(q)) && (ui.f === 'all' || (ui.f === 'out' ? isOut(r) : !isOut(r) && low(r))));
    const order = new Map(tally(hit, r => [groupOf(r)]).map(([c], i) => [c, i]));
    const rows = hit.map((r, i) => [r, i]).sort((a, b) => order.get(groupOf(a[0])) - order.get(groupOf(b[0])) || a[1] - b[1]).map(x => x[0]);
    // كل قسم بعنوانه وعدده، و«اعرض كمان» بيكمّل من مكان ما وقف
    const total = new Map(); rows.forEach(r => total.set(groupOf(r), (total.get(groupOf(r)) || 0) + 1));
    const groups = []; rows.slice(0, ui.n).forEach(r => { const c = groupOf(r), g = groups.at(-1); g && g[0] === c ? g[1].push(r) : groups.push([c, [r]]); });
    list.replaceChildren(...(rows.length ? groups.flatMap(([c, l]) => [h('h3', { class: 'stk-sec', dir: 'auto' }, secName(c), h('small', {}, String(total.get(c)))), h('div', { class: pool ? 'stk-list' : 'stk-grid' }, l.map(pool ? poolRow : shopCard))])
      : [empty(d.rows.length ? 'مفيش منتجات بالبحث ده.' : 'القايمة فاضية. دوس «حدّث».')]),
      ...(rows.length > ui.n ? [h('button', { class: 'stk-btn', style: 'margin-top:12px', onclick: () => { ui.n += PAGE; drawList(); } }, `اعرض كمان (${rows.length - ui.n})`)] : []));
  }
  function draw() {
    const pool = ui.tab === 'pool', go = t => () => { ui.tab = t; ui.n = PAGE; if (t === 'ideas' && ideas == null) loadIdeas(); draw(); };
    const tabs = h('div', { class: 'tabs main' }, h('button', { class: ui.tab === 'shop' ? 'on' : '', onclick: go('shop') }, `${CONNECTORS[d.home]?.icon || '🛍️'} منتجات ${shop}`), h('button', { class: pool ? 'on' : '', onclick: go('pool') }, '🗃️ المخزون'),
      h('button', { class: ui.tab === 'ideas' ? 'on' : '', onclick: go('ideas') }, '➕ إضافة منتج', role === 'manager' && pending() ? h('span', { class: 'stk-n' }, String(pending())) : null));
    if (ui.tab === 'ideas') { top.replaceChildren(tabs); body.replaceChildren(ideasView()); saveBar(); return; }
    const all = mains(); if (ui.cat && !all.some(([c]) => c === ui.cat)) { ui.cat = ''; ui.sub = ''; }
    const sb = subs(); if (ui.sub && !sb.some(([c]) => c === ui.sub)) ui.sub = '';
    const R = inCat(), M = inMain();
    top.replaceChildren(
      tabs,
      pool ? h('div', { class: 'stk-warn', role: 'note' }, h('b', {}, '⚠️ خلي بالك: '), d.others.length ? `المخزون ده بيغذّي كل منصات البراند (${names([d.home, ...d.others])}). أي زيادة أو تقليل بتنزل عليهم كلهم.` : `أي زيادة أو تقليل هنا بتنزل على ${shop} على طول.`,
        role === 'manager' && d.others.length && !d.shared ? h('div', { class: 'small' }, 'البيع على منصة لسه مابيخصمش من الباقي لوحده. ده بيشتغل من رحلة المنتج ← «🧩 الأعمدة والمخزون».') : null) : '',
      h('div', { class: 'stk-stats' }, [['all', ui.cat ? 'منتجات القسم' : 'كل المنتجات', R.length], ['low', 'قرب يخلص', R.filter(r => !isOut(r) && low(r)).length], ['out', 'نفد', R.filter(isOut).length]]
        .map(([k, l, n]) => h('button', { type: 'button', class: `stk-stat st-${k}` + (ui.f === k ? ' on' : ''), 'aria-pressed': String(ui.f === k), onclick: () => { ui.f = k; ui.n = PAGE; draw(); } }, h('b', {}, String(n)), h('span', {}, l)))),
      h('div', { class: 'stk-bar' }, h('input', { type: 'search', placeholder: '🔍 دوّر باسم المنتج', value: ui.q, 'aria-label': 'بحث', oninput: e => { ui.q = e.target.value; ui.n = PAGE; drawList(); } }),
        all.length > 1 ? h('select', { class: ui.cat ? 'on' : '', 'aria-label': 'القسم', onchange: e => { ui.cat = e.target.value; ui.sub = ''; ui.n = PAGE; draw(); } },
          [['', 'كل الأقسام', d.rows.length], ...all.map(([c, n]) => [c, nameOf(c), n])].map(([k, l, n]) => h('option', { value: k, selected: ui.cat === k }, `${l} (${n})`))) : null),
      sb.length > 1 ? h('div', { class: 'stk-subs', role: 'group', 'aria-label': 'الأقسام الفرعية' }, [['', 'الكل', M.length], ...sb.map(([c, n]) => [c, c === NONE ? 'من غير قسم فرعي' : nameOf(c), n])]
        .map(([k, l, n]) => h('button', { type: 'button', class: ui.sub === k ? 'on' : '', 'aria-pressed': String(ui.sub === k), onclick: () => { ui.sub = k; ui.n = PAGE; draw(); } }, l, h('small', {}, String(n))))) : '',
      role === 'manager' && Array.isArray(d.cats) && ui.cat && ui.cat !== NONE ? h('div', { class: 'stk-home small' }, d.homeCat === ui.cat
        ? [h('span', {}, '⭐ الشاشة بتفتح على القسم ده عند الكل'), h('button', { class: 'link', onclick: () => setHome('') }, 'شيله')]
        : h('button', { class: 'link', onclick: () => setHome(ui.cat) }, '☆ خلّي الشاشة تفتح على القسم ده')) : '',
      pool ? '' : MK.panel(), pool ? '' : pricePanel(),
      h('div', { class: 'stk-meta small muted' }, h('span', {}, refreshing ? `بيجيب آخر مخزون من ${shop}…` : `آخر تحديث من ${shop}: ${fmtAt(d.at)}`), h('button', { class: 'link', disabled: refreshing || saving, onclick: () => refresh() }, '🔄 حدّث')));
    drawList(); body.replaceChildren(list, ...(pool && role === 'manager' ? [moves()] : [])); saveBar();
  }
  function moves() {
    const ul = h('ul', { class: 'list stk-moves small' }, h('li', { class: 'muted' }, 'بيحمّل…'));
    return h('details', { class: 'card', style: 'margin-top:16px', ontoggle: async e => {
      if (!e.target.open) return;
      try { const { moves: m } = await call('moves'); ul.replaceChildren(...(m.length ? m.map(x => h('li', {}, h('b', { dir: 'auto' }, x.name), ` · ${x.act === 'out' ? 'نفدت الكمية' : x.act === 'back' ? 'رجع متوفر' : `${x.from ?? 'مفتوح'} ← ${x.to}`}`, h('div', { class: 'muted' }, `${x.byName || ''} · ${fmtAt(x.at)}`))) : [h('li', { class: 'muted' }, 'مفيش حركات لسه.')])); }
      catch (err) { ul.replaceChildren(h('li', { class: 'err' }, err.message)); }
    } }, h('summary', {}, '🧾 آخر الحركات'), ul);
  }
  draw();
  loadPrices(); MK.load();
  if (role === 'manager') loadIdeas(); // عدّاد «مستني اعتمادك» على التاب
  // القايمة قديمة؟ تتحدّث لوحدها والشاشة مفتوحة
  if (!d.at || Date.now() - Date.parse(d.at) > STALE) refresh(true);
  return root;
}
