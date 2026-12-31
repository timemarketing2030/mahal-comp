// المنتجات: كتالوج موحّد لكل براند (شيت جوه المنصة) هو المصدر لباقي الأقسام (الحسابات بتاخد التكلفة منه).
// منه بترفع على المنصات (سلة عن طريق تطبيقنا، ووكومرس بالـ API) الحقول اللي اتغيرت بس، وبتسحب منتجات
// كل منصة لنسخة جوه المنصة تقارنها بالكتالوج وتستورد منها.
// البيانات: brands/<b>/m/products/items/<id> · costs/<id> (التكلفة، للمدير والحسابات بس) · remote/<منصة>_<رقم> (السيرفر بيكتبها)
//           config/settings (أعمدة البراند الخاصة وإعدادات كل منصة)
import { h, money, empty } from '../../core/ui.js';
import { uiAlert, uiConfirm } from '../../core/dialog.js';
import { roleIn, productChannels, hasFocus } from '../../core/permissions.js';
import { CONNECTORS } from '../../connectors/index.js';
import * as P from './model.js';
import * as J from './journey.js';
import { journeyTab, doneView, finishedOf } from './journey-ui.js';
import { targetsView, undecided } from './targets.js';
import { readyOn } from './market.js';

// المنصات وقدراتها من مكان واحد (P.CAPS في model.js): أي منصة بيع جديدة بتظهر هنا لوحدها
const CHANNELS = P.PRODUCT_CHANNELS;
const PUSH_CHANNELS = P.PUSH_CHANNELS;
const STATUS = { journey: '🧭 في الرحلة', draft: '📝 مسودة', ready: '✅ جاهز للرفع', live: '🟢 ظاهر', hidden: '🙈 مخفي', out: '⛔ خلص', paused: '⏸️ موقوف' };
const FIELD_TYPES = { text: 'نص', num: 'رقم', money: 'مبلغ', list: 'قايمة (بفاصلة)', bool: 'نعم/لا' };
const toast = msg => { const t = h('div', { class: 'ff-toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3500); };
const fmtAt = iso => iso ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '—';
// صورة صغيرة بتختفي لو اللينك مش شغال
const thumb = (u, cls = 'prd-thumb') => { const i = h('img', { class: cls, src: u, loading: 'lazy', alt: '' }); i.addEventListener('error', () => { i.style.visibility = 'hidden'; }, { once: true }); return i; };
const fileToB64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f); });
const show = v => Array.isArray(v) ? (v.length ? v.length + ' ' : '—') : v == null || v === '' ? '—' : String(v).length > 60 ? P.stripHtml(v).slice(0, 60) + '…' : v;

if (!document.getElementById('prd-css')) document.head.append(h('style', { id: 'prd-css' }, `
.prd .bar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin:8px 0; }
.prd .bar input[type=search] { padding:7px 10px; min-width:220px; }
.prd table.prd-grid td { padding:2px 4px; white-space:nowrap; } .prd table.prd-grid th { white-space:nowrap; font-size:.85em; }
.prd table.prd-grid input, .prd table.prd-grid select { border:1px solid transparent; background:transparent; padding:5px 6px; width:100%; min-width:70px; font:inherit; }
.prd table.prd-grid input:focus, .prd table.prd-grid select:focus { border-color:var(--brand); background:#fff; outline:none; }
.prd table.prd-grid input.w-name { min-width:220px; } .prd table.prd-grid td:nth-child(4) input { min-width:110px; } .prd table.prd-grid input.w-sku { min-width:110px; } .prd table.prd-grid td.num input { text-align:end; }
.prd table.prd-grid tr.sel { background:#faf6e8; } .prd .pos { color:#1e7a34; } .prd .neg { color:#b3261e; }
.prd .dot { font-size:.8em; } .prd .links a { margin-inline-end:6px; text-decoration:none; }
.prd-modal { position:fixed; inset:0; background:#0006; z-index:40; display:flex; align-items:flex-start; justify-content:center; padding:4vh 10px; overflow:auto; }
.prd-modal > div { background:#fff; border-radius:14px; padding:16px 18px; width:min(860px,100%); }
.prd-modal textarea { width:100%; min-height:120px; font:inherit; } .prd-modal label { display:block; margin:8px 0 3px; font-weight:600; font-size:.9em; }
.prd-modal input[type=text], .prd-modal input:not([type]) { width:100%; padding:7px; }
.prd .diff td { vertical-align:top; } .prd .diff .l { color:#1f3b8a; } .prd .diff .r { color:#7a4a00; }
.prd .muted-row { color:var(--muted); }
.prd-thumb { width:36px; height:36px; object-fit:cover; border-radius:6px; background:#eee; vertical-align:middle; }
.prd-gal { display:flex; flex-wrap:wrap; gap:8px; margin:6px 0; } .prd-gal figure { margin:0; position:relative; width:96px; }
.prd-gal img { width:96px; height:96px; object-fit:cover; border-radius:8px; border:1px solid var(--line); background:#f3f3f3; display:block; }
.prd-gal figure.main img { border:2px solid var(--brand); } .prd-gal .acts { display:flex; justify-content:space-between; font-size:.85em; }
.prd-gal .acts button { border:0; background:none; cursor:pointer; padding:2px 4px; }
`));

const ui = { detail: null, q: '', status: 'all', sel: new Set(), channel: null, cmp: 'all', rstat: 'live' };

export async function render(ctx) {
  const { brand, member, role } = ctx;
  // الإدارة = مدير القسم أو مدير البراند (والمالك ومدير النظام بييجوا هنا «مدير»): الكتالوج والمنصات والإعدادات.
  // الموظف شغله في «رحلة المنتج» بس: المشاهد المتابعة، والكاتب والمعتمد «مطلوب مني».
  if (ctx.channel) ui.cmp = ctx.cmp || null; // أول تاب في المنصة (الكتالوج في المتجر الأساسي)، أو اللي اللينك طالبه
  const mgr = role === 'manager' || !!member?.brands?.[brand.id]?.manager;
  const can = {
    full: mgr,
    viewOnly: !mgr && role === 'viewer',
    edit: mgr,
    push: mgr,
    costAccess: role === 'manager' || !!roleIn(member, brand.id, 'accounting'),
    get cost() { return this.costAccess && ui.detail; },
    settings: mgr,
    // مدير متحددله أقسام يركّز عليها: رحلة المنتج بتفتحله على المتابعة (زي المتابع) + شغله هو، من غير تابات الإعدادات
    lite: mgr && hasFocus(member, brand.id),
  };
  // المالك بيشوف ملخص التكلفة والربح، والتفاصيل (عمود التكلفة والربح) لما يفتحها
  can.summary = can.costAccess;
  if (ui.detail == null) ui.detail = !(member?.isOwner && !member?.isAdmin);
  // channel: القسم مفتوح جوه مساحة منصة في «المنصات» (منتجات المنصة دي بس، من غير التابات). من القايمة: رحلة المنتج على طول
  const channel = ctx.channel || null;
  const live = CHANNELS.filter(t => (brand.channels || []).some(c => c.type === t && ['live', 'on'].includes(c.status)));
  ui.channel = live.includes(ui.channel) ? ui.channel : live[0] || null;
  const body = h('div', {});
  const state = ctx.shared || {}; // «المنصات» بتشارك نفس الداتا بين المنصات عشان التنقل مايقراش كله من الأول
  const load = async () => {
    const [items, costs, remote, cfg, requests] = await Promise.all([
      ctx.store.mdocs(brand.id, 'products', 'items'),
      can.costAccess ? ctx.store.mdocs(brand.id, 'products', 'costs').catch(() => []) : [],
      ctx.store.mdocs(brand.id, 'products', 'remote').catch(() => []),
      ctx.store.mdocs(brand.id, 'products', 'config').catch(() => []),
      ctx.store.mdocs(brand.id, 'products', 'requests').catch(() => []),
    ]);
    state.requests = requests.map(r => ({ ...r, code: r.code || r.id }));
    state.journey = cfg.find(x => x.id === 'journey') || null;
    const cost = new Map(costs.map(c => [c.id, c.cost]));
    state.items = items.filter(x => !x.deleted).map(x => ({ ...x, cost: cost.get(x.id) ?? null }));
    state.src = new Map(state.items.map(x => [x.id, P.srcSig(x)])); // المحتوى قبل أي تعديل (عشان نعرف التعديل يخص أنهي منصة)
    state.remote = remote.map(r => ({ ...r, cost: cost.get('remote__' + r.id) ?? null }));
    state.items = P.withStoreCost(state.items, state.remote);
    state.settings = cfg.find(x => x.id === 'settings') || {};
    state.pulls = Object.fromEntries(cfg.filter(x => x.id.startsWith('pull_')).map(x => [x.id.slice(5), x]));
  };
  const draw = async (reload = true) => {
    if (reload || !state.items) { try { await load(); } catch (e) { body.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + e.message)); } }
    // الكتالوج (الأصل) جوه المتجر الأساسي (سلة أو ووكومرس) في «المنصات». لو البراند مالوش متجر أساسي متربط بيفضل تاب هنا
    const home = live.find(t => P.isPrimary(t, state.settings?.channels?.[t] || {}));
    body.replaceChildren(h('p', { class: 'muted' }, 'بيحمّل…'));
    try {
      if (!state.items) await load();
      const env = { ...ctx, channel, can, live, state, redraw: draw, reload: load, save: it => saveItem(env, it) };
      env.seen = can.full ? live : live.filter(c => productChannels(member, brand).includes(c)); // المنصات اللي الشخص يشوف حالة المنتجات عليها
      // الكتالوج و«يترفع فين؟» و«اللي خلصت» وإعدادات المنتجات مكانهم «المنتجات» جوه المتجر الأساسي. من غير متجر أساسي بيفضلوا هنا
      env.home = home || null;
      env.extra = home ? [] : [['catalog', '📋 الكتالوج', () => catalogTab(env)], ['cols', '⚙️ إعدادات المنتجات', () => settingsTab(env)]];
      body.replaceChildren(channel ? channelSpace(env, channel) : journeyTab(env));
    } catch (e) { body.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + e.message)); }
  };
  await draw(!state.items);
  const mine = channel ? [] : productChannels(member, brand);
  return h('div', { class: 'prd' }, tabsNote(brand, mine), body);
}

// سطر بيدلّ على مكان منتجات كل منصة (بقت جوه «المنصات»)
const tabsNote = (brand, types) => types.length ? h('p', { class: 'muted small' }, 'منتجات كل منصة جوه مساحتها في «المنصات»: ',
  types.flatMap((t, i) => [i ? ' · ' : null, h('a', { href: `#/${brand.id}/channels`, onclick: () => sessionStorage.setItem('mahal_tab', 'products:' + t) }, `${CONNECTORS[t]?.icon || ''} ${CONNECTORS[t]?.name || t}`)])) : null;

// أعمدة البراند الخاصة (زي نوتات العطر ونوع العود)
const customFields = s => (s.fields || []).filter(f => f && f.id && f.label);

// ─────────── حفظ ───────────
async function saveItem(env, it, what) {
  const { store, brand, can, state, live } = env;
  // تعديل في الاسم أو الوصف أو الصور: كل منصة بتاخد باله ويستنى الرفع عندها (وغير الأساسية يعدّي على «🧩 تجهيز»)
  if (it.id) { const pc = P.keepSrc(it, state?.src?.get(it.id), live || []); if (pc) it.perChannel = pc; }
  const { cost, storeCost, id, at, by, ...rest } = it;
  const key = id || P.itemId(it.sku);
  await store.setMdoc(brand.id, 'products', 'items', key, { ...rest, sku: P.stripHtml(it.sku), deleted: !!it.deleted });
  // التكلفة اللي جاية من المتجر ومحدش غيّرها ماتتحفظش في الكتالوج، عشان تفضل تتحدّث مع المتجر
  if (can.costAccess && 'cost' in it && !(storeCost != null && cost === storeCost)) await store.setMdoc(brand.id, 'products', 'costs', key, { cost: cost ?? null, sku: it.sku }).then(() => { delete it.storeCost; });
  if (what) store.log('products', what, { brandId: brand.id });
  it.id = key;
  return key;
}
const parseVal = (type, v) => {
  const s = String(v ?? '').trim();
  if (type === 'money' || type === 'num') return s === '' ? null : P.toNum(s);
  if (type === 'int') return s === '' ? null : Math.round(P.toNum(s) ?? 0);
  if (type === 'list') return s ? s.split(/\n|،|,(?!\S*\/)/).map(x => x.trim()).filter(Boolean) : [];
  if (type === 'bool') return /^(1|true|yes|نعم|اه|✔|✓)$/i.test(s);
  return s;
};

// ─────────── الكتالوج (الشيت) ───────────
function catalogTab(env) {
  const { brand, can, state, redraw, live } = env;
  const cur = brand.currency || 'SAR';
  const cf = customFields(state.settings);
  const items = state.items;
  const jcfg = J.normalize(state.journey || {});
  const cols = [['sku', 'الكود', 'text', 'w-sku'], ['name', 'الاسم', 'text', 'w-name'], ['category', 'القسم', 'text'],
    ['price', 'السعر', 'money'], ['salePrice', 'بعد الخصم', 'money'], ...(can.cost ? [['cost', 'التكلفة', 'money']] : []),
    ['qty', 'الكمية', 'int'], ['weight', 'الوزن', 'num'], ...cf.map(f => ['c:' + f.id, f.label, f.type || 'text'])];

  const q = h('input', { type: 'search', placeholder: 'دوّر بالاسم أو الكود أو القسم', value: ui.q, oninput: e => { ui.q = e.target.value; fill(); } });
  const counts = Object.fromEntries(Object.keys(STATUS).map(k => [k, items.filter(i => (i.status || 'draft') === k).length]));
  const filt = h('select', { onchange: e => { ui.status = e.target.value; fill(); } },
    h('option', { value: 'all' }, `كل الحالات (${items.length})`),
    Object.entries(STATUS).filter(([k]) => counts[k]).map(([k, l]) => h('option', { value: k, selected: ui.status === k }, `${l} (${counts[k]})`)),
    h('option', { value: 'notlinked', selected: ui.status === 'notlinked' }, '🔗 مش مرفوع على أي منصة'));
  const selInfo = h('b', {});
  const tbody = h('tbody');
  const rowsNow = () => {
    const s = ui.q.trim().toLowerCase();
    return items.filter(i => (ui.status === 'all' || (ui.status === 'notlinked' ? !Object.keys(i.links || {}).length : (i.status || 'draft') === ui.status))
      && (!s || [i.name, i.sku, i.category].some(x => String(x || '').toLowerCase().includes(s))))
      .sort((a, b) => String(a.sku).localeCompare(String(b.sku), 'en', { numeric: true }));
  };
  const cellInput = (it, [key, , type, cls]) => {
    const custom = key.startsWith('c:');
    const val = custom ? it.custom?.[key.slice(2)] : it[key];
    const locked = !can.edit || (key === 'sku' && it.id);
    if (type === 'bool') return h('input', { type: 'checkbox', checked: !!val, disabled: locked, onchange: e => commit(it, key, e.target.checked) });
    return h('input', { class: cls || '', value: Array.isArray(val) ? val.join('، ') : val ?? '', dir: ['money', 'num', 'int'].includes(type) || key === 'sku' ? 'ltr' : 'auto',
      inputmode: ['money', 'num', 'int'].includes(type) ? 'decimal' : null, readonly: locked, placeholder: key === 'qty' ? '∞' : null, title: key === 'sku' && it.id ? 'الكود مابيتغيرش بعد الإضافة' : null,
      onchange: e => commit(it, key, parseVal(type, e.target.value)) });
  };
  const commit = async (it, key, v) => {
    if (key.startsWith('c:')) it.custom = { ...(it.custom || {}), [key.slice(2)]: v };
    else it[key] = v;
    try { await saveItem(env, it); fillRowProfit(it); } catch (e) { toast('⚠️ ' + e.message); }
  };
  const profitCell = new Map();
  const rule = P.profitRule(brand); // قاعدة الربح بتاعة البراند (قواعد الشغل ← المنتجات)
  const fillRowProfit = it => {
    const td = profitCell.get(it); if (!td) return;
    const pr = P.profit(it, 15, rule), be = P.breakEven(it, 15, rule);
    td.className = pr == null ? 'num' : pr < 0 ? 'num neg' : 'num pos'; td.textContent = pr == null ? '—' : money(pr, cur);
    td.title = be == null ? '' : `أقل سعر مايخسرش (شامل الضريبة): ${money(be, cur)}${P.freeShip(it) ? ' · شحنه مجاني' : ''}`;
  };
  const fill = () => {
    const rows = rowsNow();
    const shown = rows.slice(0, 400);
    tbody.replaceChildren(...shown.map(it => {
      const pTd = h('td', {}); profitCell.set(it, pTd);
      const tr = h('tr', { class: ui.sel.has(it.id) ? 'sel' : '' },
        can.edit && h('td', {}, h('input', { type: 'checkbox', checked: ui.sel.has(it.id), onchange: e => { e.target.checked ? ui.sel.add(it.id) : ui.sel.delete(it.id); tr.className = e.target.checked ? 'sel' : ''; selInfo.textContent = ui.sel.size ? `${ui.sel.size} مختار` : ''; } })),
        h('td', { title: `${(it.images || []).length} صورة` }, it.images?.length ? thumb(it.images[0]) : h('span', { class: 'muted small' }, '—')),
        cols.map(c => h('td', { class: ['money', 'num', 'int'].includes(c[2]) ? 'num' : '' }, cellInput(it, c))),
        can.cost ? pTd : null,
        h('td', {}, it.status === 'journey' ? h('span', { class: 'small', title: 'الحالة بتتغير من رحلة المنتج' }, J.whereIs(jcfg, it).label)
          : h('select', { disabled: !can.edit, onchange: e => commit(it, 'status', e.target.value) }, Object.entries(STATUS).filter(([k]) => k !== 'journey').map(([k, l]) => h('option', { value: k, selected: (it.status || 'draft') === k }, l)))),
        h('td', { class: 'links' }, CHANNELS.filter(c => it.links?.[c]).map(c => h('a', { href: it.links[c].url || '#', target: '_blank', rel: 'noopener', title: CONNECTORS[c]?.name }, CONNECTORS[c]?.icon || c))),
        h('td', {}, h('button', { class: 'link', onclick: () => details(env, it) }, '✏️ التفاصيل')));
      fillRowProfit(it);
      return tr;
    }), ...(rows.length > shown.length ? [h('tr', {}, h('td', { colspan: 99, class: 'muted' }, `ظاهر ${shown.length} من ${rows.length}. دوّر عشان تلاقي الباقي.`))] : []),
    ...(!rows.length ? [h('tr', {}, h('td', { colspan: 99, class: 'muted' }, 'مفيش منتجات بالبحث ده.'))] : []));
    selInfo.textContent = ui.sel.size ? `${ui.sel.size} مختار` : '';
  };
  fill();

  const addBtn = can.edit ? h('button', { class: 'primary', onclick: () => details(env, { sku: '', name: '', status: 'draft', custom: {}, ...(can.cost ? { cost: null } : {}) }) }, '➕ منتج') : null;
  const pasteBtn = can.edit ? h('button', { class: 'btn', onclick: () => pasteDialog(env) }, '📥 لصق من إكسل / شيت') : null;
  const csvBtn = can.edit && h('button', { class: 'btn', onclick: () => exportCsv(env, cols) }, '⬇️ نزّل CSV');
  const selAll = can.edit && h('button', { class: 'btn', onclick: () => { const r = rowsNow(); const all = r.every(i => ui.sel.has(i.id)); r.forEach(i => all ? ui.sel.delete(i.id) : ui.sel.add(i.id)); fill(); } }, '☑️ اختار الظاهر');
  const pushBtn = can.push && live.some(c => PUSH_CHANNELS.includes(c)) ? h('button', { class: 'primary', onclick: () => { if (!ui.sel.size) return toast('اختار منتجات الأول'); pushDialog(env, [...ui.sel]); } }, '🚀 ارفع المختارين') : null;
  const driveBtn = can.edit ? h('button', { class: 'btn', title: 'صور كل منتج مختار من فولدره على الدرايف', onclick: async e => {
    if (!ui.sel.size) return toast('اختار منتجات الأول');
    e.target.disabled = true; e.target.textContent = 'بيجيب الصور…';
    try {
      const r = await env.store.call('productImages', { brandId: brand.id, ids: [...ui.sel].slice(0, 100) });
      const got = r.results.filter(x => x.count), bad = r.results.filter(x => x.error), none = r.results.filter(x => !x.count && !x.error);
      toast(`🖼️ ${got.length} منتج اتجابت صوره${none.length ? ` · ${none.length} مالهمش فولدر صور` : ''}${bad.length ? ` · ⚠️ ${bad[0].error}` : ''}`); redraw();
    } catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; e.target.textContent = '📂 صور من الدرايف'; }
  } }, '📂 صور من الدرايف') : null;
  const delBtn = can.edit ? h('button', { class: 'btn', onclick: async () => {
    if (!ui.sel.size) return toast('اختار منتجات الأول');
    if (!await uiConfirm(`تمسح ${ui.sel.size} منتج من الكتالوج؟ (مش هيتمسحوا من المتجر)`, { ok: 'امسح من الكتالوج', danger: true })) return;
    for (const id of ui.sel) { const it = items.find(x => x.id === id); if (it) await env.store.setMdoc(brand.id, 'products', 'items', id, { ...stripMeta(it), deleted: true }); }
    env.store.log('products', `مسح ${ui.sel.size} منتج من الكتالوج`, { brandId: brand.id }); ui.sel.clear(); redraw();
  } }, '🗑️') : null;

  const head = h('tr', {}, can.edit ? h('th', {}, '') : null, h('th', {}, '🖼️'), cols.map(c => h('th', {}, c[1])), can.cost ? h('th', { title: 'صافي الربح بقاعدة البراند: السعر من غير الضريبة − التكلفة − الشحن علينا لو مجاني − عمولة الدفع − التسويق (قواعد الشغل ← المنتجات)' }, 'صافي الربح') : null, h('th', {}, 'الحالة'), h('th', {}, 'على'), h('th', {}, ''));
  const summary = can.summary ? (() => {
    const rule = P.profitRule(brand);
    const withCost = items.filter(i => i.cost != null && P.profit(i, 15, rule) != null);
    const margins = withCost.map(i => P.profit(i, 15, rule) / ((P.toNum(i.salePrice) ?? P.toNum(i.price)) / 1.15));
    const avg = margins.length ? Math.round(margins.reduce((a, b) => a + b, 0) / margins.length * 100) : null;
    const loss = withCost.filter(i => P.profit(i, 15, rule) < 0);
    const kpi = (v, l, cls = '') => h('div', { class: 'kpi ' + cls }, h('b', {}, v), h('span', {}, l));
    return h('div', {},
      h('div', { class: 'kpis', style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:8px 0' },
        kpi(items.length, 'منتج في الكتالوج'), kpi(items.filter(i => i.status === 'live').length, 'ظاهر على المتجر'),
        kpi(items.filter(i => i.status === 'journey').length, 'في رحلة المنتج'), kpi(items.filter(i => i.status === 'ready').length, 'جاهز للرفع'),
        kpi(avg == null ? '—' : avg + '%', 'متوسط هامش الربح'), kpi(loss.length, 'ربحه بالسالب', loss.length ? 'neg' : ''),
        kpi(items.length - withCost.length, 'من غير تكلفة')),
      h('button', { class: 'link small', onclick: () => { ui.detail = !ui.detail; redraw(false); } }, ui.detail ? '🙈 خبّي التكلفة والربح' : '👁️ اعرض التكلفة والربح لكل منتج'));
  })() : null;
  return h('div', {}, summary,
    !items.length ? h('div', { class: 'card small' }, h('p', {}, 'الكتالوج فاضي. تقدر تبدأ بـ:'), h('ul', {},
      h('li', {}, '🔄 «📦 منتجاتها» ← اسحب منتجات المتجر، وبعدين «🔗 مش مربوطة بالكتالوج» ← «استورد».'),
      h('li', {}, '📥 الصق صفوف من إكسل أو جوجل شيت (أول سطر عناوين الأعمدة).'),
      h('li', {}, '➕ ضيف منتج بإيدك.'))) : null,
    h('div', { class: 'bar' }, addBtn, pasteBtn, csvBtn, selAll, driveBtn, pushBtn, delBtn, selInfo),
    h('div', { class: 'bar' }, q, filt),
    h('div', { class: 'table-wrap' }, h('table', { class: 'prd-grid' }, h('thead', {}, head), tbody)),
    h('p', { class: 'muted small' }, 'التعديل بيتحفظ أول ما تسيب الخانة. الأسعار هنا = اللي العميل بيدفعه (شامل الضريبة). الوصف والسيو والصور والوسوم من «✏️ التفاصيل».'));
}
const stripMeta = ({ cost, storeCost, at, by, id, ...x }) => x;

// ─────────── تفاصيل منتج (كل الحقول) ───────────
function details(env, it) {
  const { can, state } = env;
  const isNew = !it.id;
  const d = structuredClone(it);
  const cf = customFields(state.settings);
  const f = (key, label, type = 'text', opts = {}) => {
    const val = key.startsWith('c:') ? d.custom?.[key.slice(2)] : d[key];
    const set = v => { if (key.startsWith('c:')) d.custom = { ...(d.custom || {}), [key.slice(2)]: v }; else d[key] = v; };
    const el = opts.area || type === 'list'
      ? h('textarea', { rows: opts.rows || 3, dir: opts.ltr ? 'ltr' : 'auto', readonly: !can.edit, onchange: e => set(parseVal(type, e.target.value)) }, Array.isArray(val) ? val.join(type === 'list' && opts.ltr ? '\n' : '، ') : val ?? '')
      : type === 'bool' ? h('input', { type: 'checkbox', checked: !!val, disabled: !can.edit, onchange: e => set(e.target.checked) })
      : h('input', { value: val ?? '', dir: opts.ltr || ['money', 'num', 'int'].includes(type) ? 'ltr' : 'auto', readonly: !can.edit || (key === 'sku' && !isNew), onchange: e => set(parseVal(type, e.target.value)) });
    return h('div', {}, h('label', {}, label), el, opts.hint ? h('small', { class: 'muted' }, opts.hint) : null);
  };
  const remotes = CHANNELS.filter(c => d.links?.[c]).map(c => h('li', {}, CONNECTORS[c]?.name, ' · ', d.links[c].url ? h('a', { href: d.links[c].url, target: '_blank', rel: 'noopener' }, 'صفحته ↗') : `#${d.links[c].ref}`, d.links[c].pushedAt ? ` · آخر رفع ${fmtAt(d.links[c].pushedAt)}` : ''));
  const grid2 = (...xs) => h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:0 12px' }, ...xs);
  const box = modal(h('h3', {}, isNew ? '➕ منتج جديد' : `✏️ ${d.name || d.sku}`),
    grid2(f('sku', 'الكود (SKU)', 'text', { ltr: true, hint: isNew ? 'مابيتغيرش بعد الحفظ' : '' }), f('name', 'الاسم'), f('category', 'القسم', 'text', { hint: 'زي اسمه على المتجر بالظبط' }),
      f('price', 'السعر قبل الخصم (شامل الضريبة)', 'money'), f('salePrice', 'السعر بعد الخصم', 'money'), can.cost ? f('cost', 'التكلفة', 'money') : null,
      f('qty', 'الكمية (فاضي = غير محدودة)', 'int'), f('weight', 'الوزن بالكيلو', 'num'), f('subtitle', 'العنوان الفرعي (35 حرف لسلة)')),
    f('description', 'الوصف (نص أو HTML)', 'text', { area: true, rows: 6 }),
    grid2(f('seoTitle', 'عنوان السيو'), f('seoSlug', 'رابط السيو', 'text', { ltr: true })),
    f('seoDesc', 'وصف السيو', 'text', { area: true, rows: 2 }),
    f('tags', 'الوسوم (بفاصلة)', 'list'),
    gallery(env, d, isNew),
    cf.length ? h('div', {}, h('h4', {}, 'أعمدة البراند'), grid2(...cf.map(x => f('c:' + x.id, x.label, x.type || 'text')))) : null,
    h('div', {}, h('label', {}, 'الحالة'), h('select', { disabled: !can.edit, onchange: e => { d.status = e.target.value; } }, Object.entries(STATUS).map(([k, l]) => h('option', { value: k, selected: (d.status || 'draft') === k }, l)))),
    can.push ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!d.allowLoss, onchange: e => { d.allowLoss = e.target.checked; } }), ' ارفعه حتى لو الربح بالسالب') : null,
    remotes.length ? h('ul', { class: 'small' }, remotes) : null,
    perChannelBox(env, d),
    h('div', { class: 'bar' },
      can.edit ? h('button', { class: 'primary', onclick: async () => {
        if (!P.stripHtml(d.sku) || !P.stripHtml(d.name)) return toast('⚠️ الكود والاسم لازم');
        if (isNew && state.items.some(x => P.skuKey(x.sku) === P.skuKey(d.sku))) return toast('⚠️ الكود ده موجود');
        // منصة اتشالت من منتج مرفوع عليها: يتسأل يخفيه هناك ولا يسيبه. ومنصة اتضافت: مايفضلش مخفي عليها
        const was = isNew ? null : state.items.find(x => x.id === d.id), on = (x, c) => P.wantsOn(x, c, env.brand, state.settings?.channels?.[c] || {});
        const gone = was ? (env.live || []).filter(c => on(was, c) && !on(d, c) && onChannel(env, was, c)) : [];
        if (was) for (const c of env.live || []) if (!on(was, c) && on(d, c) && d.perChannel?.[c]?.off && was.perChannel?.[c]?.off) d.perChannel[c].off = false;
        try { await saveItem(env, d, `${isNew ? 'أضاف' : 'عدّل'} منتج ${d.sku}`); box.close(); toast('✅ اتحفظ'); await env.redraw(); for (const c of gone) await askHide(env, d, c); } catch (e) { toast('⚠️ ' + e.message); }
      } }, '💾 احفظ') : null,
      h('button', { class: 'btn', onclick: () => box.close() }, 'إغلاق')));
}
// تعديل خاص للمنتج على منصة واحدة (بيغلب قاعدة سعر المنصة): سعر، سعر بعد الخصم، كمية، أو «مايتعرضش عليها»
const onChannel = (env, it, c) => P.match([it], (env.state.remote || []).filter(r => r.channel === c), c).rows[0]?.remote || (it.links?.[c]?.ref ? { ref: it.links[c].ref, url: it.links[c].url } : null);
// «تخفيه هناك ولا تسيبه؟» المنتج مابيتمسحش من المنصة في الحالتين. الإخفاء من هنا لسلة وووكومرس بس، والباقي من لوحته
function askHide(env, it, c) {
  const nm = CONNECTORS[c]?.name || c, r = onChannel(env, it, c), can = !!P.CAPS[c]?.primary && !P.isVariant(it, c);
  if (!r || r.status === 'hidden') return null;
  return new Promise(done => {
    const end = () => { box.close(); done(); };
    const hide = async e => {
      e.target.disabled = true; e.target.textContent = 'بيخفيه…';
      try {
        await saveItem(env, { ...it, perChannel: { ...it.perChannel, [c]: { ...it.perChannel?.[c], off: true } } });
        const x = await env.store.call('productsPush', { brandId: env.brand.id, channel: c, ids: [it.id], dryRun: false, only: 'status' }), p = x.plan[0] || {};
        if (!p.ok && p.action !== 'same') throw new Error(p.error || p.problems?.join('، ') || 'المنصة ماردتش');
        toast(`🙈 ${it.sku} اتخفى على ${nm}`); end(); env.redraw();
      } catch (err) { e.target.disabled = false; e.target.textContent = `🙈 اخفيه على ${nm}`; toast('⚠️ ' + err.message); }
    };
    const box = modal(h('h3', {}, `${it.sku} لسه ظاهر على ${nm}`),
      h('p', {}, `شلت ${nm} من منصات المنتج ده وهو مرفوع عليها. `, can ? 'تخفيه هناك ولا تسيبه؟ في الحالتين مش هيتمسح.' : `الإخفاء على ${nm} بيتعمل من لوحتها، ومن هنا هنسيبه زي ما هو.`, ' ', r.url ? h('a', { href: r.url, target: '_blank', rel: 'noopener' }, 'صفحته ↗') : null),
      h('div', { class: 'bar' }, can ? h('button', { class: 'primary', onclick: hide }, `🙈 اخفيه على ${nm}`) : null, h('button', { class: 'btn', onclick: end }, can ? 'سيبه ظاهر' : 'تمام')));
  });
}
function perChannelBox(env, d) {
  const { can, live, state } = env;
  const chs = (live || []).filter(c => P.CAPS[c]?.push);
  if (!chs.length) return null;
  d.perChannel ||= {};
  const wants = c => P.wantsOn(d, c, env.brand, state.settings?.channels?.[c] || {});
  const row = c => {
    const o = d.perChannel[c] ||= {};
    const auto = P.forChannel({ ...d, perChannel: {} }, c, state.settings?.channels?.[c] || {});
    const inp = (k, ph) => h('input', { value: o[k] ?? '', placeholder: ph, dir: 'ltr', inputmode: 'decimal', readonly: !can.edit, onchange: e => { o[k] = P.toNum(e.target.value); } });
    return h('tr', {}, h('td', {}, `${CONNECTORS[c]?.icon || ''} ${CONNECTORS[c]?.name}`),
      h('td', {}, inp('price', auto.price ?? '—')), h('td', {}, P.CAPS[c].singlePrice ? h('span', { class: 'muted small' }, 'سعر واحد') : inp('salePrice', auto.salePrice ?? '—')), h('td', {}, inp('qty', auto.qty ?? '∞')),
      h('td', {}, h('input', { type: 'checkbox', checked: !!o.off, disabled: !can.edit, onchange: e => { o.off = e.target.checked; } })),
      h('td', {}, h('input', { type: 'checkbox', checked: wants(c), disabled: !can.edit, onchange: e => { d.targets = { ...(d.targets || Object.fromEntries(live.map(x => [x, wants(x)]))), [c]: e.target.checked }; } })));
  };
  return h('details', { class: 'card' }, h('summary', {}, '🛒 يترفع فين، وسعر وكمية كل منصة'),
    h('p', { class: 'muted small' }, 'الفاضي بياخد من الكتالوج بقاعدة سعر المنصة (الرقم الباهت هو اللي هيتبعت). اكتب رقم عشان يغلب القاعدة للمنتج ده بس.'),
    h('table', {}, h('thead', {}, h('tr', {}, ['المنصة', 'السعر', 'بعد الخصم', 'الكمية', 'مخفي عليها', '🎯 يترفع عليها'].map(x => h('th', {}, x)))), h('tbody', {}, chs.map(row))));
}
// صور المنتج: أول صورة الرئيسية. ترتيب ومسح، وهات من فولدره على الدرايف، وارفع صور جديدة لفولدره، أو حط رابط.
function gallery(env, d, isNew) {
  const { can, store, brand } = env;
  const box = h('div', {});
  const msg = h('small', { class: 'muted' });
  d.images ||= [];
  const draw = () => box.replaceChildren(
    h('label', {}, `الصور (${d.images.length}/10) — أول واحدة هي الرئيسية`),
    h('div', { class: 'prd-gal' }, d.images.map((u, i) => h('figure', { class: i === 0 ? 'main' : '' },
      h('a', { href: u, target: '_blank', rel: 'noopener' }, thumb(u, '')),
      can.edit ? h('div', { class: 'acts' },
        h('button', { title: 'قدّم', disabled: i === 0, onclick: () => { [d.images[i - 1], d.images[i]] = [d.images[i], d.images[i - 1]]; draw(); } }, '→'),
        h('button', { title: 'شيلها من المنتج (الملف بيفضل في الدرايف)', onclick: () => { d.images.splice(i, 1); draw(); } }, '✖'),
        h('button', { title: 'أخّر', disabled: i === d.images.length - 1, onclick: () => { [d.images[i + 1], d.images[i]] = [d.images[i], d.images[i + 1]]; draw(); } }, '←')) : null))),
    can.edit ? h('div', { class: 'bar' },
      h('button', { class: 'btn', disabled: isNew, title: isNew ? 'احفظ المنتج الأول' : '', onclick: async e => {
        e.target.disabled = true; msg.textContent = 'بيدوّر على فولدر المنتج…';
        try {
          const [r] = (await store.call('productImages', { brandId: brand.id, ids: [d.id] })).results;
          if (r.error) throw new Error(r.error);
          const fresh = (await store.mdocs(brand.id, 'products', 'items')).find(x => x.id === d.id) || {};
          if (r.count) d.images = fresh.images || d.images;
          d.imagesFolder = fresh.imagesFolder || r.folder || d.imagesFolder;
          msg.textContent = r.count ? `✅ ${r.count} صورة من الدرايف` : 'مفيش صور: مش لاقي فولدر اسمه بيبدأ بالكود جوه فولدر صور البراند.'; draw();
        } catch (err) { msg.textContent = '⚠️ ' + err.message; e.target.disabled = false; }
      } }, '📂 هات من الدرايف'),
      h('label', { class: 'btn', style: 'display:inline-block;margin:0;font-weight:normal;' + (isNew ? 'opacity:.5;pointer-events:none' : 'cursor:pointer') }, '⬆️ ارفع صور',
        h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, style: 'display:none', onchange: async e => {
          const files = [...e.target.files].slice(0, 10 - d.images.length);
          for (const [n, f] of files.entries()) {
            if (f.size > 7e6) { msg.textContent = `⚠️ ${f.name} أكبر من 7 ميجا`; continue; }
            msg.textContent = `بيرفع ${n + 1} من ${files.length}…`;
            try { const r = await store.call('productImageUpload', { brandId: brand.id, id: d.id, fileName: f.name, data: await fileToB64(f) }); d.images.push(r.url); d.imagesFolder = r.folder || d.imagesFolder; draw(); }
            catch (err) { msg.textContent = '⚠️ ' + err.message; return; }
          }
          msg.textContent = '✅ اترفعت على فولدر المنتج في الدرايف'; e.target.value = '';
        } })),
      h('input', { placeholder: 'أو الصق رابط صورة https://…', dir: 'ltr', style: 'flex:1;min-width:200px', onchange: e => { const u = e.target.value.trim(); if (/^https:\/\//.test(u)) { d.images.push(u); e.target.value = ''; draw(); } else if (u) toast('⚠️ الرابط لازم يبدأ بـ https://'); } }),
      d.imagesFolder ? h('a', { href: d.imagesFolder, target: '_blank', rel: 'noopener', class: 'small' }, '📁 فولدره') : null) : null,
    msg);
  draw();
  return box;
}

function modal(...children) {
  const inner = h('div', {}, ...children);
  // الضغط برّه بيقفل بس لو مفيش كتابة جوه الحوار، ولازم الضغطة تبدأ وتخلص برّه (تحديد نص بالماوس مايقفلش)
  let downOut = false, touched = false;
  const m = h('div', { class: 'prd-modal', onmousedown: e => { downOut = e.target === m; }, onclick: e => { if (e.target === m && downOut && !touched) close(); } }, inner);
  m.addEventListener('input', () => { touched = true; });
  m.addEventListener('change', () => { touched = true; });
  const close = () => m.remove();
  document.body.append(m);
  m.close = close;
  return m;
}

// ─────────── لصق من إكسل/شيت ───────────
function pasteDialog(env) {
  const { state, can } = env;
  const cf = customFields(state.settings);
  const known = [...P.FIELDS.map(f => [f[0], f[1], f[2]]), ['seoSlug', 'رابط السيو', 'text'], ...cf.map(f => ['c:' + f.id, f.label, f.type || 'text'])]
    .filter(f => f[0] !== 'cost' || can.cost);
  const ta = h('textarea', { rows: 10, dir: 'auto', placeholder: 'انسخ الصفوف من إكسل أو جوجل شيت والصقها هنا. أول سطر = عناوين الأعمدة (الكود، الاسم، السعر…).' });
  const out = h('div', { class: 'small' });
  let parsed = null;
  const parse = () => {
    const lines = ta.value.replace(/\r/g, '').split('\n').filter(l => l.trim());
    if (lines.length < 2) { out.textContent = 'محتاج سطر عناوين وسطر بيانات على الأقل.'; return; }
    const sep = lines[0].includes('\t') ? '\t' : ',';
    const head = lines[0].split(sep).map(x => x.trim());
    const map = head.map(t => { const n = t.replace(/\s+/g, ' ').toLowerCase(); return known.find(k => k[1].toLowerCase() === n || k[0].toLowerCase() === n || (n.length > 2 && k[1].toLowerCase().startsWith(n))) || null; });
    const skuCol = map.findIndex(m => m?.[0] === 'sku');
    if (skuCol < 0) { out.textContent = '⚠️ مش لاقي عمود «الكود».'; return; }
    const bySku = new Map(state.items.map(i => [P.skuKey(i.sku), i]));
    parsed = lines.slice(1).map(l => l.split(sep)).filter(c => (c[skuCol] || '').trim()).map(c => {
      const sku = c[skuCol].trim();
      const old = bySku.get(P.skuKey(sku));
      const it = old ? structuredClone(old) : { sku, status: 'draft', custom: {} };
      map.forEach((m, i) => { if (!m || m[0] === 'sku' || c[i] == null || c[i].trim() === '') return; const v = parseVal(m[2], c[i]); if (m[0].startsWith('c:')) it.custom = { ...(it.custom || {}), [m[0].slice(2)]: v }; else it[m[0]] = v; });
      return { it, isNew: !old };
    });
    out.replaceChildren(h('div', {}, h('p', {}, `الأعمدة اللي اتعرفت: ${map.filter(Boolean).map(m => m[1]).join('، ') || '—'}`),
      map.some(m => !m) ? h('p', { class: 'muted' }, `اتجاهلت: ${head.filter((_, i) => !map[i]).join('، ')}`) : null,
      h('p', {}, h('b', {}, `${parsed.filter(x => x.isNew).length} جديد · ${parsed.filter(x => !x.isNew).length} هيتحدّث`))));
  };
  const box = modal(h('h3', {}, '📥 لصق من إكسل / جوجل شيت'), ta, h('div', { class: 'bar' }, h('button', { class: 'btn', onclick: parse }, '👀 شوف'),
    h('button', { class: 'primary', onclick: async e => {
      parse(); if (!parsed?.length) return;
      e.target.disabled = true; e.target.textContent = 'بيحفظ…';
      for (const { it } of parsed) await saveItem(env, it);
      env.store.log('products', `لصق ${parsed.length} منتج في الكتالوج`, { brandId: env.brand.id });
      box.close(); toast(`✅ اتحفظ ${parsed.length}`); env.redraw();
    } }, '💾 احفظ'), h('button', { class: 'btn', onclick: () => box.close() }, 'إلغاء')), out,
    h('p', { class: 'muted small' }, 'الأعمدة المعروفة: ' + known.map(k => k[1]).join('، ') + '. الخانة الفاضية مابتمسحش القيمة القديمة.'));
}

function exportCsv({ state, brand }, cols) {
  const extra = [['subtitle', 'العنوان الفرعي'], ['description', 'الوصف'], ['seoTitle', 'عنوان السيو'], ['seoDesc', 'وصف السيو'], ['seoSlug', 'رابط السيو'], ['tags', 'الوسوم'], ['images', 'الصور'], ['status', 'الحالة']];
  const all = [...cols.map(c => [c[0], c[1]]), ...extra];
  const esc = v => { const s = Array.isArray(v) ? v.join(' | ') : v == null ? '' : String(v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const rows = [all.map(c => c[1]), ...state.items.map(it => all.map(([k]) => esc(k.startsWith('c:') ? it.custom?.[k.slice(2)] : it[k])))];
  const blob = new Blob(['\ufeff' + rows.map(r => r.join(',')).join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = h('a', { href: URL.createObjectURL(blob), download: `منتجات-${brand.name}-${new Date().toISOString().slice(0, 10)}.csv` });
  document.body.append(a); a.click(); a.remove();
}

// ─────────── الرفع على المنصة (معاينة ثم تنفيذ) ───────────
async function pushDialog(env, ids) {
  const { store, brand } = env;
  const live = env.live.filter(c => PUSH_CHANNELS.includes(c));
  if (!live.length) return toast('مفيش منصة متربطة نقدر نرفع عليها.');
  let channel = live.includes(env.channel) ? env.channel : live.includes(ui.channel) ? ui.channel : live[0];
  const out = h('div', {}, h('p', { class: 'muted' }, 'بيجهّز المعاينة (بيسحب منتجات المنصة الأول عشان يقارن)…'));
  // جوه مساحة منصة: الرفع على المنصة دي بس
  const pick = live.length > 1 && !env.channel ? h('div', { class: 'tabs small-tabs' }, live.map(c => h('button', { class: c === channel ? 'on' : '', onclick: () => { channel = c; box.close(); ui.channel = c; pushDialog(env, ids); } }, CONNECTORS[c]?.name))) : null;
  const box = modal(h('h3', {}, `🚀 الرفع على ${CONNECTORS[channel]?.name}`), pick, out);
  const ACT = { create: '🆕 هيتعمل جديد', update: '✏️ هيتحدّث', variant: '🧩 خيار جوه المنتج الأساسي', same: '✔️ زي ما هو', blocked: '⛔ ناقص', skip: '—' };
  const table = plan => h('div', { class: 'table-wrap' }, h('table', { class: 'diff' }, h('thead', {}, h('tr', {}, ['المنتج', 'اللي هيحصل', 'التفاصيل', ''].map(x => h('th', {}, x)))),
    h('tbody', {}, plan.map(p => h('tr', {}, h('td', {}, h('b', {}, p.sku), ' ', p.name || ''), h('td', {}, ACT[p.action] || p.action),
      h('td', { class: 'small' }, p.problems?.join('، ') || (p.changes || []).map(c => c.field === 'variant' ? `خيار جديد «${c.local}»` : `${P.FIELD_LABEL[c.field] || c.field}: ${show(c.remote)} ← ${show(c.local)}`).join(' · ') || '', p.warn ? h('div', { class: 'neg' }, '⚠️ ' + p.warn) : null, p.error ? h('div', { class: 'neg' }, '⚠️ ' + p.error) : null),
      h('td', {}, p.ok === true ? '✅' : p.ok === false ? '❌' : ''))))));
  try {
    const r = await store.call('productsPush', { brandId: brand.id, channel, ids, dryRun: true });
    const n = a => r.plan.filter(p => p.action === a).length;
    const go = n('create') + n('update') + n('variant');
    out.replaceChildren(h('p', {}, h('b', {}, `${n('create')} جديد · ${n('update')} هيتحدّث (الحقول اللي اتغيرت بس)${n('variant') ? ` · ${n('variant')} خيار جوه منتج` : ''} · ${n('same')} زي ما هو · ${n('blocked')} ناقص`)),
      table(r.plan),
      h('div', { class: 'bar' }, go ? h('button', { class: 'primary', onclick: async e => {
        e.target.disabled = true; e.target.textContent = 'بيرفع… (ممكن ياخد دقايق)';
        try {
          const x = await store.call('productsPush', { brandId: brand.id, channel, ids, dryRun: false });
          const ok = x.plan.filter(p => p.ok).length, bad = x.plan.filter(p => p.ok === false).length;
          out.replaceChildren(h('p', {}, h('b', {}, `✅ ${ok} اتعمل${bad ? ` · ❌ ${bad} فشل` : ''}`)), table(x.plan), h('button', { class: 'btn', onclick: () => { box.close(); env.redraw(); } }, 'تمام'));
        } catch (err) { e.target.disabled = false; e.target.textContent = `🚀 نفّذ (${go})`; toast('⚠️ ' + err.message); }
      } }, `🚀 نفّذ (${go})`) : null, h('button', { class: 'btn', onclick: () => box.close() }, 'إغلاق')));
  } catch (e) { out.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + e.message), h('button', { class: 'btn', onclick: () => box.close() }, 'إغلاق')); }
}

// ─────────── المنصات: نسخة من منتجات كل منصة + المقارنة + الاستيراد ───────────
// ─────────── مساحة منصة واحدة: منتجاتها ومخزونها، المقارنة والربط، الرفع، المستني يتضاف، إعداداتها ───────────
function channelSpace(env, channel) {
  const { brand, store, can, state, redraw } = env;
  const remotes = (state.remote || []).filter(r => r.channel === channel);
  const pull = state.pulls[channel];
  const chSet = state.settings?.channels?.[channel] || {};
  const opts = { ...chSet, brandName: brand.name };
  const primary = P.isPrimary(channel, chSet);
  const { rows, onlyRemote } = P.match(state.items, remotes, channel, opts);
  const withDiff = rows.filter(r => r.remote && r.diffs.length);
  const notThere = rows.filter(r => !r.remote);
  const sameN = rows.filter(r => r.remote && !r.diffs.length).length;

  const pullBtn = can.edit ? h('button', { class: 'primary', onclick: async e => {
    e.target.disabled = true; e.target.textContent = 'بيسحب…';
    try { const r = await store.call('productsPull', { brandId: brand.id, channel }); toast(`✅ ${r.count} منتج`); redraw(); }
    catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; e.target.textContent = `🔄 اسحب من ${CONNECTORS[channel]?.name}`; }
  } }, `🔄 اسحب من ${CONNECTORS[channel]?.name}`) : null;

  // المتجر الأساسي: اللي خلص الرحلة بيروحله على طول. أي منصة تانية: «ربع رحلة» تجهيز (عنوان ووصف وصور وسعر) الأول
  const onIt = new Set(rows.filter(r => r.remote).map(r => r.item.id));
  const prepped = i => primary || (P.prepDone(i, channel) && !P.editedSince(i, channel).length);
  const waiting = P.pendingOn(state.items || [], channel, brand, chSet).filter(i => !onIt.has(i.id));
  const ready = waiting.filter(prepped), toPrep = waiting.filter(i => !prepped(i));
  // منتجات على المنصة فعلًا واتعدّل محتواها: تتظبط بقواعد المنصة (edits)، وبعدها تستنى الرفع (pend)
  const onNow = primary ? [] : rows.filter(r => r.remote).map(r => r.item);
  const edits = onNow.filter(i => P.editedSince(i, channel).length), pend = onNow.filter(i => i.perChannel?.[channel]?.pending && !edits.includes(i));
  const nm = CONNECTORS[channel]?.name || channel;
  // المتجر الأساسي: الكتالوج (الأصل) هو أول حاجة جواه
  const homeCat = primary && can.full;
  const fin = homeCat ? finishedOf(state.items || []) : [];
  const homeViews = homeCat ? [['catalog', `📋 الكتالوج (${(state.items || []).length})`], env.live.length > 1 && ['where', `🎯 يترفع فين؟ (${undecided(state.items, env.live).length})`], ['done', `✨ اللي خلصت (${fin.length})`]] : [];
  const views = can.edit ? [...homeViews, ['all', `📦 كل منتجاتها (${remotes.length})`], ['diff', `✏️ مختلف عن الكتالوج (${withDiff.length})`], ['remote', `🔗 مش مربوطة بالكتالوج (${onlyRemote.length})`], ['local', `🏷️ لسه مش عليها (${notThere.length})`], !primary && ['prep', `🧩 تجهيز لـ ${nm} (${toPrep.length + edits.length})`], ['ready', `🛒 مستني الرفع (${ready.length + pend.length})`], can.settings && ['cfg', '⚙️ إعداداتها']].filter(Boolean)
    : [...homeViews, ['all', `📦 كل منتجاتها (${remotes.length})`], !primary && ['prep', `🧩 تجهيز لـ ${nm} (${toPrep.length + edits.length})`], ['ready', `🛒 مستني الرفع (${ready.length + pend.length})`]].filter(Boolean);
  if (!views.some(v => v[0] === ui.cmp)) ui.cmp = homeCat ? 'catalog' : 'all';
  const take = async (it, remote, fields) => {
    const n = P.importRow(remote, it, fields);
    if (it) n.perChannel = P.tookFrom(n, channel, fields, state.src?.get(it.id)); // القيمة جاية من المنصة نفسها، فمش تعديل عليها
    await saveItem(env, { ...n, id: it?.id }, it ? `خد ${fields ? fields.map(f => P.FIELD_LABEL[f]).join('، ') : 'كل الحقول'} لـ ${n.sku} من ${CONNECTORS[channel]?.name}` : null);
  };
  // فلتر حالة المنتج على المنصة (للاستيراد والنسخة الكاملة): الافتراضي «ظاهر» بس
  const rCount = k => list => k === 'all' ? list.length : list.filter(r => r.status === k).length;
  const byStat = list => ui.rstat === 'all' ? list : list.filter(r => r.status === ui.rstat);
  const statBar = list => h('div', { class: 'tabs small-tabs' }, [['live', '🟢 ظاهر'], ['out', '⛔ خلص'], ['hidden', '🙈 مخفي/مسودة'], ['all', 'الكل']]
    .map(([k, l]) => h('button', { class: ui.rstat === k ? 'on' : '', onclick: () => { ui.rstat = k; redraw(false); } }, `${l} (${rCount(k)(list)})`)));
  let content;
  if (ui.cmp === 'catalog' && homeCat) content = catalogTab(env);
  else if (ui.cmp === 'where' && homeCat) content = targetsView(env);
  else if (ui.cmp === 'done' && homeCat) content = h('div', { class: 'jr' }, h('p', { class: 'muted small' }, 'المنتجات اللي خلصت رحلتها، وقدام كل واحد حالته على كل منصة.'), doneView(env, fin));
  else if (ui.cmp === 'diff') {
    content = withDiff.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'diff' },
      h('thead', {}, h('tr', {}, ['المنتج', 'الحقل', 'في الكتالوج', `على ${CONNECTORS[channel]?.name}`, ''].map(x => h('th', {}, x)))),
      h('tbody', {}, withDiff.flatMap(({ item, remote, diffs }) => diffs.map((d, i) => h('tr', {},
        i === 0 ? h('td', { rowspan: diffs.length }, h('b', {}, item.sku), h('div', { class: 'small' }, item.name),
          can.edit ? h('button', { class: 'link small', onclick: async () => { await take(item, remote, diffs.map(x => x.field).filter(f => !(['price', 'salePrice'].includes(f) && P.priceAdjusted(item, channel, chSet)))); redraw(); } }, '⬅️ خد كله من المنصة') : null,
          can.push ? h('button', { class: 'link small', onclick: () => pushDialog(env, [item.id]) }, '🚀 ارفع اللي في الكتالوج') : null) : null,
        h('td', {}, P.FIELD_LABEL[d.field] || d.field), h('td', { class: 'l' }, show(d.local)), h('td', { class: 'r' }, show(d.remote)),
        h('td', {}, can.edit && (d.field !== 'cost' || can.cost) && !(['price', 'salePrice'].includes(d.field) && P.priceAdjusted(item, channel, chSet)) ? h('button', { class: 'link small', onclick: async () => { await take(item, remote, [d.field]); redraw(); } }, '⬅️ خد ده') : null))))))) 
      : empty(remotes.length ? `مفيش فروق في الحقول المتربطة (${sameN} منتج زي بعض).` : 'دوس «اسحب» الأول.');
  } else if (ui.cmp === 'remote') {
    const sel = new Set();
    const shown = byStat(onlyRemote);
    content = onlyRemote.length ? h('div', {}, statBar(onlyRemote),
      can.edit && shown.length ? h('div', { class: 'bar' },
        h('button', { class: 'primary', onclick: async e => {
          const list = sel.size ? shown.filter(r => sel.has(r.ref)) : shown;
          if (!await uiConfirm(`تستورد ${list.length} منتج من ${CONNECTORS[channel]?.name} للكتالوج؟`, { ok: 'استورد' })) return;
          e.target.disabled = true; e.target.textContent = 'بيستورد…';
          const bySku = new Map(state.items.map(i => [P.skuKey(i.sku), i]));
          for (const r of list) { const n = P.importRow(r); if (!can.costAccess) delete n.cost; const ex = bySku.get(P.skuKey(n.sku)); const up = ex && P.importRow(r, ex); await saveItem(env, ex ? { ...up, id: ex.id, perChannel: P.tookFrom(up, channel, null, state.src?.get(ex.id)) } : n); }
          store.log('products', `استورد ${list.length} منتج من ${CONNECTORS[channel]?.name}`, { brandId: brand.id }); toast(`✅ ${list.length}`); redraw();
        } }, `📥 استورد المختار (أو الـ ${shown.length} اللي ظاهرين هنا لو مفيش اختيار)`)) : null,
      h('p', { class: 'muted small' }, 'لو المنتج موجود في الكتالوج بكود تاني (زي أكواد أمازون التلقائية)، اربطه بدل ما تستورده عشان مايتكررش.'),
      can.edit ? h('div', { class: 'bar' }, h('button', { class: 'btn', onclick: () => bulkLink(env, channel) }, `🤖 اقترح الربط بالجملة (${onlyRemote.length})`),
        h('span', { class: 'small muted' }, 'المساعد بيطابق بالاسم والحجم والسعر، وانت بتراجع وتوافق مرة واحدة. مفيش حاجة بتتحفظ قبل موافقتك')) : null,
      remoteTable(shown, sel, brand, can.cost, can.edit ? linkPicker(env, channel) : null)) : empty('كل منتجات المنصة موجودة في الكتالوج.');
  } else if (ui.cmp === 'local') {
    const wants = i => P.wantsOn(i, channel, brand, chSet), go = notThere.filter(r => wants(r.item) && prepped(r.item));
    const choose = async it => { try { await saveItem(env, { ...it, targets: { ...Object.fromEntries(env.live.map(c => [c, P.wantsOn(it, c, brand, state.settings?.channels?.[c] || {})])), [channel]: true } }, `اختار ${it.sku} لـ ${nm}`); toast(`✅ ${it.sku} اتحدد لـ ${nm}`); redraw(); } catch (e) { toast('⚠️ ' + e.message); } };
    content = notThere.length ? h('div', {},
      can.push && go.length ? h('div', { class: 'bar' }, h('button', { class: 'primary', onclick: () => pushDialog(env, go.map(r => r.item.id)) }, `🚀 ارفع المتحدد والجاهز على ${nm} (${go.length})`)) : null,
      h('ul', {}, notThere.map(({ item }) => h('li', {}, h('b', { dir: 'ltr' }, item.sku), ' ', item.name || '', ' ', h('span', { class: 'small muted' }, STATUS[item.status || 'draft']), ' ',
        wants(item) ? h('span', { class: 'small pos' }, '🎯 متحدد ليها') : can.edit ? h('button', { class: 'link small', onclick: () => choose(item) }, `➕ حدده لـ ${nm}`) : null))))
      : empty('كل منتجات الكتالوج موجودة على المنصة.');
  } else if (ui.cmp === 'prep') content = h('div', {}, edits.length ? editsList(env, channel, edits, opts) : null, toPrep.length || !edits.length ? prepList(env, channel, toPrep, opts) : null);
  else if (ui.cmp === 'ready') content = h('div', {}, pend.length ? pendingEdits(env, channel, pend, remotes) : null,
    can.push && P.CAPS[channel]?.create && ready.length ? h('div', { class: 'bar' }, h('button', { class: 'primary', onclick: () => pushDialog(env, ready.map(i => i.id)) }, `🚀 ضيفهم على ${nm} (${ready.length})`),
      h('span', { class: 'small muted' }, 'معاينة الأول: اللي ناقصه تصنيف أو خصائص بيظهر «⛔ ناقص» ومش هيترفع')) : null,
    pend.length && !ready.length ? null : readyOn(env, channel, i => !onIt.has(i.id) && prepped(i)));
  else if (ui.cmp === 'cfg') content = h('div', {}, channelSettings(env, channel), homeCat ? settingsTab(env) : null);
  else content = remotes.length ? h('div', {}, statBar(remotes), remoteTable(byStat(remotes), null, brand, can.cost)) : empty(pull ? 'مفيش منتجات على المنصة دي.' : 'لسه ماتسحبش منتجات المنصة دي.');

  const toPush = P.CAPS[channel]?.push ? [...withDiff.filter(r => P.wantsOn(r.item, channel, brand, chSet) || !r.item.targets), ...(P.CAPS[channel].create ? notThere.filter(r => P.wantsOn(r.item, channel, brand, chSet) && prepped(r.item)) : [])].map(r => r.item.id) : [];
  const pushBtn = can.push && toPush.length ? h('button', { class: 'btn', onclick: () => pushDialog(env, toPush) }, `🚀 ارفع الفروق على ${CONNECTORS[channel]?.name} (${toPush.length})`) : null;
  // التابات مجموعات: صف رئيسي قصير (الأصل ← الرفع ← المطابقة ← اللي خلصت ← الإعدادات)، وتحته تابات المجموعة المفتوحة بس
  const has = k => views.find(v => v[0] === k);
  const grp = (id, label, keys, n) => { const vs = keys.map(has).filter(Boolean); return vs.length ? { id, label, vs, n } : null; };
  const upG = grp('up', '🚀 الرفع', ['ready', 'prep', 'where', 'local'], ready.length + pend.length + (primary ? 0 : toPrep.length + edits.length));
  const matchG = grp('match', primary ? `🔄 المطابقة مع ${nm}` : `📦 منتجات ${nm}`, primary ? ['diff', 'remote', 'all'] : ['all', 'diff', 'remote'], primary ? withDiff.length : remotes.length);
  const groups = [grp('catalog', `📋 الكتالوج`, ['catalog'], (state.items || []).length), ...(primary ? [upG, matchG] : [matchG, upG]), grp('done', '✨ اللي خلصت', ['done'], fin.length), grp('cfg', '⚙️ الإعدادات', ['cfg'], null)].filter(Boolean);
  const cur = groups.find(g => g.vs.some(v => v[0] === ui.cmp)) || groups[0];
  const subs = cur.vs.length > 1 ? h('div', { class: 'tabs sub-tabs' }, cur.vs.map(([k, l]) => h('button', { class: ui.cmp === k ? 'on' : '', onclick: () => { ui.cmp = k; redraw(false); } }, l))) : null;
  // السحب ورفع الفروق مكانهم مجموعة المطابقة بس، عشان باقي الشاشات تفضل رايقة
  const syncBar = cur.id === 'match' ? h('div', { class: 'bar' }, pullBtn, pushBtn, h('span', { class: 'small muted' }, pull ? `آخر سحب ${fmtAt(pull.at)} · ${pull.count} منتج` : 'لسه ماتسحبش', ' · ', capsNote(channel))) : null;
  return h('div', {},
    h('div', { class: 'tabs' }, groups.map(g => h('button', { class: cur === g ? 'on' : '', onclick: () => { ui.cmp = g.vs[0][0]; redraw(false); } }, g.label, g.n != null ? ` (${g.n})` : ''))),
    subs,
    syncBar,
    content,
    cur.id === 'match' ? h('p', { class: 'muted small' }, 'المقارنة بالرابط المحفوظ أو بالكود (SKU). الخانة الفاضية في الكتالوج مش بتتحسب فرق. «⬅️ خد» بيكتب قيمة المنصة في الكتالوج، و«🚀 ارفع» بيكتب قيمة الكتالوج على المنصة.') : null);
}
function remoteTable(list, sel, brand, showCost, linkCell = null) {
  const cur = brand.currency || 'SAR';
  return h('div', { class: 'table-wrap' }, h('table', { class: 'prd-grid' },
    h('thead', {}, h('tr', {}, sel ? h('th', {}, '') : null, ['الكود', 'الاسم', 'القسم', 'السعر', 'بعد الخصم', showCost && 'التكلفة', 'الكمية', 'الحالة', ''].filter(x => x !== false).map(x => h('th', {}, x)))),
    h('tbody', {}, (list || []).slice(0, 500).map(r => h('tr', {},
      sel ? h('td', {}, h('input', { type: 'checkbox', onchange: e => e.target.checked ? sel.add(r.ref) : sel.delete(r.ref) })) : null,
      h('td', { dir: 'ltr' }, r.sku || '—'), h('td', {}, r.name), h('td', {}, r.category || '—'), h('td', {}, r.price != null ? money(r.price, cur) : '—'),
      h('td', {}, r.salePrice != null ? money(r.salePrice, cur) : '—'), showCost ? h('td', {}, r.cost != null ? money(r.cost, cur) : '—') : null, h('td', {}, r.qty ?? '∞'),
      h('td', {}, STATUS[r.status] || r.status), h('td', {}, r.url ? h('a', { href: r.url, target: '_blank', rel: 'noopener' }, '↗') : null, linkCell ? linkCell(r) : null))))));
}
// ─────────── تعديل على منتج مرفوع (منصة غير المتجر الأساسي) ───────────
const fieldsTxt = fs => (fs || []).map(f => ({ name: 'الاسم', description: 'الوصف', images: 'الصور' })[f] || f).join('، ');
// اتعدّل في الكتالوج ← يعدّي على قواعد المنصة الأول
function editsList(env, channel, list, opts) {
  const nm = CONNECTORS[channel]?.name || channel;
  return h('section', { class: 'card' }, h('h4', {}, `✏️ منتجات على ${nm} واتعدّلت (${list.length})`),
    h('p', { class: 'muted small' }, `التعديل حصل في الكتالوج بعد ما المنتج اتجهز لـ ${nm}. ظبّطه بقواعدها، وبعدها بيروح «مستني الرفع».`),
    h('table', { class: 'diff' }, h('tbody', {}, list.map(it => h('tr', {}, h('td', {}, h('b', { dir: 'ltr' }, it.sku), h('div', { class: 'small' }, it.name || '')),
      h('td', { class: 'small' }, 'اتغيّر: ', h('b', {}, fieldsTxt(P.editedSince(it, channel)))),
      h('td', {}, env.can.edit ? h('button', { class: 'primary', onclick: () => prepDialog(env, it, channel, opts, true) }, '🧩 ظبّط التعديل') : null))))));
}
// اتظبط ومستني الرفع. المنصات دي بنحدّث عليها السعر والكمية بس من هنا، فالمحتوى بيتنسخ ويتحط من لوحتها ويتعلّم
function pendingEdits(env, channel, list, remotes) {
  const nm = CONNECTORS[channel]?.name || channel, byRef = new Map(remotes.map(r => [String(r.ref), r]));
  const opts = { ...(env.state.settings?.channels?.[channel] || {}), brandName: env.brand.name };
  const copy = (label, txt) => h('button', { class: 'link small', onclick: () => navigator.clipboard.writeText(txt).then(() => toast('📋 اتنسخ'), () => toast('⚠️ المتصفح منع النسخ')) }, label);
  return h('section', { class: 'card' }, h('h4', {}, `✏️ تعديلات مستنية الرفع (${list.length})`),
    h('p', { class: 'muted small' }, `الاسم والوصف والصور لمنتج موجود على ${nm} لسه بيتحدّثوا من لوحتها: انسخ، حدّثه هناك، وعلّم «✓ اترفع». السعر والكمية بيترفعوا من هنا عادي.`),
    h('table', { class: 'diff' }, h('tbody', {}, list.map(it => {
      const p = it.perChannel[channel].pending, d = P.channelDraft(it, channel, opts), url = it.links?.[channel]?.url || byRef.get(String(it.links?.[channel]?.ref))?.url;
      return h('tr', {}, h('td', {}, h('b', { dir: 'ltr' }, it.sku), h('div', { class: 'small' }, it.name || '')),
        h('td', { class: 'small' }, fieldsTxt(p.fields), ' ', p.fields.includes('name') ? copy('📋 الاسم', d.name) : null, ' ', p.fields.includes('description') ? copy('📋 الوصف', P.stripHtml(d.description)) : null, ' ',
          p.fields.includes('images') ? d.images.map((u, i) => [h('a', { href: u, target: '_blank', rel: 'noopener' }, `🖼️ ${i + 1}`), ' ']) : null, url ? h('a', { href: url, target: '_blank', rel: 'noopener' }, 'صفحته ↗') : null),
        h('td', {}, env.can.edit ? h('button', { class: 'primary', onclick: async () => {
          const next = { ...it, perChannel: { ...it.perChannel, [channel]: { ...it.perChannel[channel], pending: null } } };
          try { await saveItem(env, next, `رفع تعديل ${it.sku} على ${nm}`); it.perChannel = next.perChannel; toast('✅ اتعلّم'); env.redraw(false); } catch (e) { toast('⚠️ ' + e.message); }
        } }, '✓ اترفع') : null));
    }))));
}
// ─────────── «ربع الرحلة»: تجهيز المنتج لمنصة غير المتجر الأساسي ───────────
function prepList(env, channel, list, opts) {
  if (!list.length) return empty('مفيش منتجات مستنية تتجهز للمنصة دي.');
  const nm = CONNECTORS[channel]?.name || channel;
  return h('div', {},
    h('p', { class: 'muted small' }, `المنتجات اللي خلصت الرحلة ولسه ماتجهزتش لـ ${nm}: عنوان بقالب المنصة، وصف بصياغة مختلفة (عشان جوجل)، الصور حسب قواعدها، والسعر بقاعدتها. بعد «✅ جاهز» بتروح «مستني الرفع».`),
    env.can.edit ? prepBulk(env, channel, list, opts) : null,
    h('div', { class: 'table-wrap' }, h('table', { class: 'diff' },
      h('thead', {}, h('tr', {}, ['المنتج', 'العنوان على المنصة', 'السعر عليها', 'الناقص', ''].map(x => h('th', {}, x)))),
      h('tbody', {}, list.map(it => {
        const d = P.channelDraft(it, channel, opts), f = P.forChannel(it, channel, opts), pr = P.prepProblems(it, channel, opts);
        return h('tr', {}, h('td', {}, h('b', { dir: 'ltr' }, it.sku), h('div', { class: 'small' }, it.name || '')), h('td', { class: 'small' }, d.name),
          h('td', {}, f.price != null ? money(f.price, env.brand.currency || 'SAR') : '—'),
          h('td', { class: 'small' }, pr.length ? h('span', { class: 'neg' }, pr.join(' · ')) : '✓ كامل'),
          h('td', {}, env.can.edit ? h('button', { class: 'primary', onclick: () => prepDialog(env, it, channel, opts) }, '🧩 جهّزه') : null));
      })))));
}
// بالجملة: صور على مقاس المنصة + صياغة الوصف (لو المنصة طالباها) لكل اللي لسه ناقصه، واحد ورا التاني. مابيعلّمش «جاهز».
function prepBulk(env, channel, list, opts) {
  const nm = CONNECTORS[channel]?.name || channel, spec = P.imageSpec(channel, opts);
  const need = list.filter(it => (spec && (it.images?.length || it.perChannel?.[channel]?.images?.length) && !P.imagesReady(it, channel, opts)) || (opts.rewrite && !it.perChannel?.[channel]?.description && it.description));
  if (!need.length) return null;
  const st = h('span', { class: 'small muted' }, `${need.length} منتج ناقصه صور على مقاس ${nm}${opts.rewrite ? ' أو صياغة وصف' : ''}. بيتجهزوا ويتحفظوا، وانت بتراجع كل واحد من «🧩 جهّزه» قبل «✅ جاهز».`);
  let stop = false;
  const btn = h('button', { class: 'btn', onclick: async () => {
    if (btn.dataset.run) { stop = true; btn.textContent = 'بيقف بعد اللي شغال…'; return; }
    if (!await uiConfirm(`نجهّز ${need.length} منتج لـ ${nm}؟${spec?.ai !== 'off' ? '\nشيل الخلفية بالذكاء بيستهلك من حساب Gemini.' : ''}`, { ok: 'جهّز' })) return;
    btn.dataset.run = '1'; btn.textContent = '⏹️ وقّف'; stop = false;
    let ok = 0; const errs = [];
    for (const [i, it] of need.entries()) {
      if (stop) break;
      st.textContent = `بيجهّز ${i + 1}/${need.length}: ${it.sku}…`;
      const images = !!spec && !P.imagesReady(it, channel, opts) && !!(it.images?.length || it.perChannel?.[channel]?.images?.length);
      const rewrite = !!opts.rewrite && !it.perChannel?.[channel]?.description && !!it.description;
      try {
        const r = await env.store.call('productsPrepMedia', { brandId: env.brand.id, id: it.id, channel, images, rewrite });
        const bad = (r.images?.images || []).filter(x => x.error);
        if (bad.length || r.textError) errs.push(`${it.sku}: ${[...bad.map(x => x.error), r.textError].filter(Boolean)[0]}`);
        ok++;
      } catch (e) { errs.push(`${it.sku}: ${e.message}`); }
    }
    delete btn.dataset.run;
    toast(`✅ اتجهز ${ok} منتج` + (errs.length ? ` · ⚠️ ${errs.length} فيهم ملاحظات` : ''));
    if (errs.length) uiAlert(`${errs.length} منتج فيهم ملاحظات:\n` + errs.slice(0, 15).join('\n'), { tone: 'warn' });
    env.redraw(true);
  } }, `🪄 جهّز صور ووصف الكل (${need.length})`);
  return h('div', { class: 'bar' }, btn, st);
}
// onIt: المنتج على المنصة فعلًا، وده تجهيز لتعديل حصل عليه
function prepDialog(env, it, channel, opts, onIt = false) {
  const { store, brand, can } = env;
  const nm = CONNECTORS[channel]?.name || channel;
  const d = structuredClone(it);
  d.perChannel ||= {}; const o = d.perChannel[channel] ||= {};
  const draft = P.channelDraft(d, channel, opts);
  o.name ||= draft.name;
  const all = [...new Set([...(o.images || []), ...(o.imagesFixed || []), ...(it.images || [])])];
  const spec = P.imageSpec(channel, opts), fixedSet = new Set(o.imagesFixed || []), badges = {};
  const pickImgs = new Set((o.images?.length ? o.images : draft.images));
  const maxI = P.toNum(opts.maxImages);
  const probs = h('div', { class: 'small' });
  const refresh = () => { o.images = all.filter(u => pickImgs.has(u)); const pr = [...P.prepProblems(d, channel, opts), ...(P.CAPS[channel]?.create ? P.listingProblems(d, channel, opts) : [])]; probs.replaceChildren(pr.length ? h('span', { class: 'neg' }, '⚠️ ' + pr.join(' · ')) : h('span', {}, '✓ كامل')); };
  const desc = h('textarea', { rows: 8, dir: 'auto', style: 'width:100%', placeholder: P.stripHtml(it.description || '').slice(0, 400), oninput: e => { o.description = e.target.value; refresh(); } }, o.description || '');
  const priceAuto = P.forChannel({ ...it, perChannel: {} }, channel, opts);
  const num = (k, ph) => h('input', { value: o[k] ?? '', placeholder: ph ?? '', dir: 'ltr', inputmode: 'decimal', onchange: e => { o[k] = P.toNum(e.target.value); refresh(); } });
  const imgs = h('div', { style: 'display:flex;flex-wrap:wrap;gap:8px' });
  const drawImgs = () => imgs.replaceChildren(...all.map(u => {
    const box = h('input', { type: 'checkbox', checked: pickImgs.has(u), onchange: e => { e.target.checked ? pickImgs.add(u) : pickImgs.delete(u); if (maxI && pickImgs.size > maxI) { pickImgs.delete(u); e.target.checked = false; toast(`أقصى ${maxI} صور`); } refresh(); } });
    const tag = fixedSet.has(u) ? (badges[u] || '✓ مقاس المنصة') : 'أصلية';
    return h('label', { style: 'display:flex;flex-direction:column;align-items:center;gap:2px;max-width:110px', title: tag }, h('img', { src: u, style: 'width:96px;height:96px;object-fit:contain;background:#f4f4f4;border-radius:8px;border:1px solid ' + (fixedSet.has(u) ? '#2a8' : '#ddd'), loading: 'lazy' }),
      h('span', { class: 'small muted', style: 'text-align:center' }, tag), box);
  }));
  drawImgs();
  const aiSel = spec ? h('select', {}, [['', `الذكاء: افتراضي المنصة (${{ main: 'الرئيسية بس', all: 'كل الصور', off: 'من غير' }[spec.ai]})`], ['main', 'شيل الخلفية للرئيسية بس'], ['all', 'شيل الخلفية لكل الصور'], ['off', 'مقاس وخلفية بيضا من غير ذكاء']].map(([v, l]) => h('option', { value: v }, l))) : null;
  const fixBtn = spec ? h('div', { class: 'bar' }, h('button', { class: 'btn', onclick: async e => {
    e.target.disabled = true; const t0 = e.target.textContent; e.target.textContent = 'بيجهّز الصور… (ممكن دقيقة)';
    try {
      const r = (await store.call('productsPrepMedia', { brandId: brand.id, id: it.id, channel, images: true, ai: aiSel.value || null })).images;
      const ok = r.images.filter(x => x.url);
      for (const x of r.images) if (x.url) badges[x.url] = (x.ai ? '🪄 ' : '') + (x.white ? '⚪ خلفية بيضا' : '⚠️ الخلفية مش بيضا') + (x.error ? ' · ' + x.error : '');
      o.imagesFixed = ok.map(x => x.url); o.imagesFrom = ok.map(x => x.src); o.imagesFor = P.specSig(spec);
      fixedSet.clear(); o.imagesFixed.forEach(u => fixedSet.add(u));
      const fresh = r.images.map(x => x.url || x.src);
      all.unshift(...fresh.filter(u => !all.includes(u)));
      pickImgs.clear(); fresh.forEach(u => pickImgs.add(u));
      drawImgs(); refresh();
      const bad = r.images.filter(x => x.error);
      toast(`✅ ${ok.length} صورة على مقاس ${spec.w}×${spec.h}` + (bad.length ? ` · ⚠️ ${bad.length} فيها ملاحظة` : ''));
    } catch (err) { toast('⚠️ ' + err.message); }
    e.target.disabled = false; e.target.textContent = t0;
  } }, `🪄 جهّز الصور لمقاس ${nm} (${spec.w}×${spec.h})`), aiSel,
    h('span', { class: 'small muted' }, 'الصور الجديدة بتتحفظ في فولدر المنتج على الدرايف، والأصلية مابتتلمسش. راجع إن الذكاء ماغيّرش شكل المنتج.')) : null;
  const save = async done => {
    refresh();
    if (done) { const pr = P.prepProblems(d, channel, opts); if (pr.length && !await uiConfirm('تعلّمه جاهز برضه؟ لسه ناقص: ' + pr.join('، '), { ok: 'علّمه جاهز' })) return; }
    o.prep = done ? { done: true, at: new Date().toISOString(), by: env.user?.email || env.member?.email || null } : (o.prep || null);
    if (done) {
      const ed = P.editedSince(it, channel);
      if (onIt && ed.length && !P.CAPS[channel]?.primary) o.pending = { fields: [...new Set([...(o.pending?.fields || []), ...ed])], at: new Date().toISOString() };
      o.src = { ...P.srcSig(it), ...(o.src?.price != null ? { price: o.src.price } : {}) }; // السعر بيترفع لوحده
    }
    if (!o.description) o.description = null;
    try { await saveItem(env, d, `${done ? 'جهّز' : 'عدّل تجهيز'} ${it.sku} لـ ${nm}`); it.perChannel = d.perChannel; box.close(); toast(done ? `✅ ${it.sku} جاهز لـ ${nm}` : '✅ اتحفظ'); env.redraw(false); }
    catch (e) { toast('⚠️ ' + e.message); }
  };
  const ed = P.editedSince(it, channel);
  const box = modal(h('h3', {}, `🧩 تجهيز ${it.sku} لـ ${nm}`),
    ed.length ? h('div', { class: 'card small' }, '✏️ اتغيّر في الكتالوج: ', h('b', {}, fieldsTxt(ed)), '. اللي مكتوب هنا هو نسخة المنصة القديمة، فراجعه على الجديد.',
      ed.includes('name') ? h('div', {}, 'الاسم الجديد: ', h('b', {}, it.name || '')) : null,
      ed.includes('description') ? h('details', {}, h('summary', {}, 'الوصف الجديد'), h('div', { style: 'white-space:pre-line' }, P.stripHtml(it.description || ''))) : null,
      ed.includes('images') ? h('div', {}, 'الصور الجديدة تحت: علّمها أو جهّزها لمقاس المنصة.') : null) : null,
    h('label', {}, `العنوان على ${nm}${opts.maxTitle ? ` (الحد ${opts.maxTitle} حرف)` : ''}`),
    h('input', { value: o.name || '', dir: 'auto', style: 'width:100%', oninput: e => { o.name = e.target.value; refresh(); } }),
    h('label', {}, 'الوصف على المنصة دي (صياغة مختلفة عن المتجر عشان جوجل). فاضي = نفس وصف الكتالوج'),
    desc,
    h('div', { class: 'bar' }, h('button', { class: 'btn', onclick: async e => {
      e.target.disabled = true; const t0 = e.target.textContent; e.target.textContent = 'بيكتب…';
      try { const r = await store.call('productsRewrite', { brandId: brand.id, id: it.id, channel }); desc.value = o.description = r.text; refresh(); }
      catch (err) { toast('⚠️ ' + err.message); }
      e.target.disabled = false; e.target.textContent = t0;
    } }, '✍️ اكتب صياغة جديدة بالمساعد'), h('span', { class: 'small muted' }, 'راجعها قبل ما تحفظ')),
    h('label', {}, `الصور (${opts.minImages ? `أقل حاجة ${opts.minImages}` : ''}${opts.minImages && maxI ? ' · ' : ''}${maxI ? `أقصى ${maxI}` : ''})${opts.imageNote ? ' — ' + opts.imageNote : ''}`),
    all.length ? imgs : h('p', { class: 'muted small' }, 'المنتج مالوش صور في الكتالوج.'),
    all.length ? fixBtn : null,
    h('label', {}, `السعر على ${nm} (فاضي = بقاعدة المنصة: ${priceAuto.price ?? '—'}${priceAuto.salePrice != null ? ' / ' + priceAuto.salePrice : ''})`),
    h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:8px' }, num('price', 'السعر'), P.CAPS[channel]?.singlePrice ? h('span') : num('salePrice', 'بعد الخصم'), num('qty', 'الكمية')),
    listingEditor(env, channel, o.listing ||= {}, { itemId: it.id, onChange: refresh }),
    probs,
    h('div', { class: 'bar' }, h('button', { class: 'primary', onclick: () => save(true) }, `✅ جاهز لـ ${nm}`),
      h('button', { class: 'btn', onclick: () => save(false) }, '💾 احفظ من غير ما يخلص'), h('button', { class: 'btn', onclick: () => box.close() }, 'إغلاق')));
  refresh();
}

// ─────────── بيانات الإضافة على منصة (تصنيف، ماركة، خصائص) ───────────
// L = listing (بيتعدّل في مكانه). بيتستخدم في «🧩 تجهيز» لكل منتج، وفي إعدادات المنصة كافتراضي لكل المنتجات.
// القوايم (التصنيفات والماركات والخصائص) بتيجي من المنصة نفسها بدالة productsChannelMeta.
function listingEditor(env, channel, L, { itemId = null, isDefault = false, onChange = () => {} } = {}) {
  const { store, brand } = env;
  if (!P.CAPS[channel]?.create || P.CAPS[channel]?.primary) return null;
  L.attrs ||= {};
  const meta = (op, q = '', extra = {}) => store.call('productsChannelMeta', { brandId: brand.id, channel, op, q, ...extra }).then(r => r.list || []);
  const nm = CONNECTORS[channel]?.name || channel;
  const changed = () => onChange(L);
  const busy = async (btn, fn) => { const t = btn.textContent; btn.disabled = true; btn.textContent = '…'; try { await fn(); } catch (e) { toast('⚠️ ' + e.message); } btn.disabled = false; btn.textContent = t; };
  // بحث + اختيار من نتايج المنصة
  const picker = (label, op, cur, set, { min = 0, ph = 'دوّر…' } = {}) => {
    const q = h('input', { placeholder: ph, dir: 'auto', style: 'flex:1;min-width:160px' });
    const sel = h('select', { style: 'flex:2;min-width:200px', onchange: e => { const o = e.target.selectedOptions[0]; if (o?.value) { set({ id: o.value, name: o.textContent, extra: o.dataset.x || null }); changed(); } } },
      h('option', { value: '' }, cur ? `✓ ${cur}` : '— اختار —'));
    const go = h('button', { class: 'btn', onclick: e => busy(e.target, async () => {
      if (q.value.trim().length < min) return toast(`اكتب ${min} حروف على الأقل`);
      const list = await meta(op, q.value.trim());
      sel.replaceChildren(h('option', { value: '' }, list.length ? `${list.length} نتيجة — اختار` : 'مفيش نتايج'), ...list.map(x => h('option', { value: x.id, 'data-x': x.productType || '' }, x.name)));
      if (list.length) sel.focus();
    }) }, '🔎');
    q.addEventListener('keydown', e => { if (e.key === 'Enter') go.click(); });
    return h('div', {}, h('label', {}, label), h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' }, q, go, sel));
  };
  const attrsBox = h('div', {});
  let liveFields = null; // الخصائص من المنصة (بالاختيارات)، بتتحمّل لما التصنيف يتحدد
  const drawAttrs = () => {
    const fields = liveFields || L.fields || [];
    if (!L.category) return attrsBox.replaceChildren(h('p', { class: 'muted small' }, 'اختار التصنيف الأول عشان تظهر خصائصه.'));
    if (!fields.length) return attrsBox.replaceChildren(h('p', { class: 'muted small' }, liveFields ? 'التصنيف ده مالوش خصائص زيادة.' : 'بيحمّل الخصائص…'));
    const shown = [...fields].sort((a, b) => (b.required ? 1 : 0) - (a.required ? 1 : 0)).slice(0, channel === 'amazon' ? 60 : 40);
    attrsBox.replaceChildren(h('label', {}, `خصائص ${nm} (${fields.filter(f => f.required).length} إجباري)`),
      h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px' }, shown.map(f => {
        const cur = L.attrs[f.id];
        const lab = h('span', { class: 'small' }, (f.required ? '⭐ ' : '') + (f.name || f.id));
        let input;
        if (f.options?.length) {
          input = h('select', { onchange: e => { const o = e.target.selectedOptions[0]; if (!o.value) delete L.attrs[f.id]; else L.attrs[f.id] = { id: o.value, name: o.textContent }; changed(); } },
            h('option', { value: '' }, '—'), f.options.map(o => h('option', { value: o.id, selected: String(cur?.id ?? cur ?? '') === String(o.id) }, o.name)));
          if (f.custom) input = h('div', {}, input, h('input', { placeholder: 'أو اكتب قيمة', dir: 'auto', value: typeof cur === 'string' ? cur : '', onchange: e => { const v = e.target.value.trim(); if (v) L.attrs[f.id] = v; changed(); } }));
        } else input = h('input', { dir: 'auto', value: typeof cur === 'object' ? cur?.name || '' : cur ?? '', title: f.hint || '', onchange: e => { const v = e.target.value.trim(); if (v) L.attrs[f.id] = v; else delete L.attrs[f.id]; changed(); } });
        return h('label', { style: 'display:flex;flex-direction:column;gap:2px' }, lab, input);
      })),
      fields.length > shown.length ? h('p', { class: 'muted small' }, `ظاهر ${shown.length} من ${fields.length} (الإجباري الأول).`) : null);
  };
  const loadAttrs = async () => {
    if (!L.category) return drawAttrs();
    liveFields = null; drawAttrs();
    try {
      liveFields = await meta('attributes', L.category);
      L.fields = liveFields.map(({ id, name, required, lang, multi, custom }) => ({ id, name, required: !!required, ...(lang ? { lang: true } : {}), ...(multi ? { multi: true } : {}), ...(custom ? { custom: true } : {}) }));
      changed();
    } catch (e) { liveFields = L.fields || []; toast('⚠️ ' + e.message); }
    drawAttrs();
  };
  const catLabel = channel === 'amazon' ? 'نوع المنتج على أمازون (Product Type) — دوّر بالإنجليزي زي perfume أو fragrance' : channel === 'noon' ? 'التصنيف على نون (family-type-subtype)' : 'التصنيف على ترينديول (آخر مستوى)';
  const cat = picker(catLabel, 'categories', L.categoryName || L.category, x => { L.category = x.id; L.categoryName = x.name; L.attrs = {}; loadAttrs(); }, { min: channel === 'amazon' ? 2 : 0 });
  const brandBox = channel === 'trendyol'
    ? picker('الماركة على ترينديول (دوّر بالاسم)', 'brands', L.brandName || L.brand, x => { L.brand = x.id; L.brandName = x.name; }, { min: 2, ph: brand.name })
    : h('div', {}, h('label', {}, `الماركة على ${nm} (بالاسم زي ما هي مسجلة عندهم)`), h('input', { value: L.brandName || '', placeholder: brand.name, dir: 'auto', onchange: e => { L.brandName = e.target.value.trim(); changed(); } }));
  const asinBox = channel === 'amazon' ? h('div', {},
    picker('لو المنتج موجود على أمازون من قبل (من بائع تاني أو من الماركة): دوّر بالباركود أو الاسم أو ASIN واختاره، وساعتها بنضيف عرض بس من غير محتوى', 'catalog', L.asin ? `ASIN ${L.asin}` : '', x => { L.asin = x.id; if (x.extra && !L.category) { L.category = x.extra; L.categoryName = x.extra; } asinNote.textContent = `ASIN: ${x.id}`; }, { min: 2 }),
    h('div', { class: 'small' }, (() => { const n = h('span', {}, L.asin ? `ASIN: ${L.asin} ` : ''); return n; })(), L.asin ? h('button', { class: 'link small', onclick: e => { delete L.asin; e.target.parentNode.textContent = 'اتشال الـ ASIN'; changed(); } }, '✖ شيله') : null)) : null;
  const asinNote = h('span', { class: 'small' });
  const barcode = h('div', {}, h('label', {}, channel === 'trendyol' ? 'الباركود (فاضي = الكود)' : 'الباركود EAN/UPC لو موجود (فاضي = منتج من غير باركود)'),
    h('input', { value: L.barcode || '', dir: 'ltr', onchange: e => { L.barcode = e.target.value.trim(); changed(); } }));
  const validate = channel === 'amazon' && itemId ? h('div', { class: 'bar' }, h('button', { class: 'btn', onclick: e => busy(e.target, async () => {
    const r = await store.call('productsChannelMeta', { brandId: brand.id, channel, op: 'validate', id: itemId });
    const v = r.list || {};
    toast(v.errors?.length ? '⚠️ أمازون: ' + v.errors.slice(0, 3).join(' | ') : '✅ أمازون قبلت المعاينة' + (v.warnings?.length ? ' (فيه ملاحظات)' : ''));
    vOut.replaceChildren(...(v.errors || []).map(x => h('div', { class: 'neg small' }, '⛔ ' + x)), ...(v.warnings || []).slice(0, 5).map(x => h('div', { class: 'small muted' }, 'ℹ️ ' + x)));
  }) }, '🔍 جرّب على أمازون من غير ما تضيف'), h('span', { class: 'small muted' }, 'احفظ الأول')) : null;
  const vOut = h('div', {});
  // ترينديول: عنوان الشحن والمرتجع (في الإعدادات بس)
  const addr = channel === 'trendyol' && isDefault ? h('div', {}, h('label', {}, 'عنوان الشحن والمرتجع على ترينديول (فاضي = الافتراضي عندهم)'),
    h('div', { style: 'display:flex;gap:6px;flex-wrap:wrap' }, h('button', { class: 'btn', onclick: e => busy(e.target, async () => {
      const list = await meta('addresses');
      const mk = (k, flag) => h('select', { onchange: ev => { L[k] = ev.target.value || null; changed(); } }, h('option', { value: '' }, flag === 'shipment' ? 'عنوان الشحن: الافتراضي' : 'عنوان المرتجع: الافتراضي'),
        list.filter(a => a[flag]).map(a => h('option', { value: a.id, selected: String(L[k]) === a.id }, a.name)));
      e.target.replaceWith(mk('shipmentAddressId', 'shipment'), mk('returningAddressId', 'returning'));
    }) }, '📍 هات عناويني من ترينديول'))) : null;
  const wrap = h('div', { class: 'card', style: 'margin:8px 0' }, h('h4', {}, isDefault ? `🆕 الافتراضي لأي منتج جديد على ${nm}` : `🆕 بيانات الإضافة على ${nm}`),
    isDefault ? h('p', { class: 'muted small' }, 'اللي تختاره هنا بيتحط على كل منتج جديد، وتقدر تغيّره لمنتج لوحده من «🧩 تجهيز».') : h('p', { class: 'muted small' }, 'الفاضي بياخد من إعدادات المنصة.'),
    asinBox, asinNote, cat, brandBox, barcode, attrsBox, addr, validate, vOut);
  if (L.category) loadAttrs(); else drawAttrs();
  return wrap;
}

// ربط بالجملة: اقتراحات المساعد في جدول، كل سطر تقدر تغيّر منتجه أو تشيل علامته، وبعدين «اربط» مرة واحدة
async function bulkLink(env, channel) {
  const { store, brand, state } = env;
  const nm = CONNECTORS[channel]?.name || channel;
  const out = h('div', {}, h('p', { class: 'muted' }, 'المساعد بيطابق… (ممكن ياخد دقيقة)'));
  const box = modal(h('h3', {}, `🤖 ربط منتجات ${nm} بالكتالوج`), out);
  let list;
  try { list = (await store.call('productsMatch', { brandId: brand.id, channel })).list || []; }
  catch (e) { return out.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + e.message), h('button', { class: 'btn', onclick: () => box.close() }, 'إغلاق')); }
  if (!list.length) return out.replaceChildren(h('p', {}, 'مفيش منتجات مش مربوطة.'), h('button', { class: 'btn', onclick: () => box.close() }, 'إغلاق'));
  const free = state.items.filter(i => !i.deleted && !i.links?.[channel]).sort((a, b) => String(a.sku).localeCompare(String(b.sku), 'en', { numeric: true }));
  const byId = new Map(free.map(i => [i.id, i]));
  const rem = new Map((state.remote || []).filter(r => r.channel === channel).map(r => [String(r.ref), r]));
  const pick = new Map(list.filter(m => m.id && m.confidence >= 70).map(m => [m.ref, m.id]));
  const choice = new Map(list.filter(m => m.id).map(m => [m.ref, m.id]));
  const info = h('b', {});
  const dupes = () => { const c = new Map(); for (const [, id] of pick) c.set(id, (c.get(id) || 0) + 1); return new Set([...c].filter(([, n]) => n > 1).map(([id]) => id)); };
  const rows = h('tbody');
  const draw = () => {
    const d = dupes();
    info.textContent = `${pick.size} مختار للربط${d.size ? ` · ⚠️ ${d.size} منتج كتالوج متختار لأكتر من منتج` : ''}`;
    rows.replaceChildren(...list.map(m => {
      const id = choice.get(m.ref) || '';
      return h('tr', { class: pick.has(m.ref) ? 'sel' : '' },
        h('td', {}, h('input', { type: 'checkbox', checked: pick.has(m.ref), disabled: !id, onchange: e => { e.target.checked && choice.get(m.ref) ? pick.set(m.ref, choice.get(m.ref)) : pick.delete(m.ref); draw(); } })),
        h('td', {}, h('div', {}, m.name || rem.get(m.ref)?.name || ''), h('div', { class: 'small muted', dir: 'ltr' }, m.remoteSku || m.ref, rem.get(m.ref)?.price != null ? ` · ${rem.get(m.ref).price}` : '')),
        h('td', {}, h('select', { class: id && d.has(id) && pick.has(m.ref) ? 'neg' : '', onchange: e => { const v = e.target.value; if (v) { choice.set(m.ref, v); pick.set(m.ref, v); } else { choice.delete(m.ref); pick.delete(m.ref); } draw(); } },
          h('option', { value: '' }, '— مش موجود في الكتالوج —'), free.map(i => h('option', { value: i.id, selected: i.id === id }, `${i.sku} — ${i.name || ''}${i.price != null ? ' · ' + i.price : ''}`)))),
        h('td', { class: 'num ' + (m.confidence >= 80 ? 'pos' : m.confidence >= 50 ? '' : 'neg') }, m.id ? m.confidence + '%' : '—'),
        h('td', { class: 'small muted' }, m.why || ''));
    }));
  };
  draw();
  out.replaceChildren(
    h('p', { class: 'small muted' }, 'المتعلّم ✓ هو اللي ثقته 70% أو أكتر. راجع، غيّر المنتج من القايمة لو غلط، وشيل العلامة عن اللي مش متأكد منه.'),
    h('div', { class: 'bar' }, info, h('button', { class: 'link small', onclick: () => { for (const [ref, id] of choice) pick.set(ref, id); draw(); } }, 'علّم كل المقترح'), h('button', { class: 'link small', onclick: () => { pick.clear(); draw(); } }, 'شيل الكل')),
    h('div', { class: 'table-wrap', style: 'max-height:60vh' }, h('table', { class: 'diff' }, h('thead', {}, h('tr', {}, ['', `على ${nm}`, 'في الكتالوج', 'الثقة', 'ليه'].map(x => h('th', {}, x)))), rows)),
    h('div', { class: 'bar' }, h('button', { class: 'primary', onclick: async e => {
      if (!pick.size) return toast('مفيش حاجة متختارة');
      if (dupes().size && !await uiConfirm('تربط برضه؟ فيه منتج كتالوج متختار لأكتر من منتج على المنصة (آخر واحد هو اللي هيتربط).', { ok: 'اربط برضه' })) return;
      e.target.disabled = true; e.target.textContent = 'بيربط…';
      let ok = 0;
      for (const [ref, id] of pick) {
        const it = byId.get(id); if (!it) continue;
        const r = rem.get(ref) || { ref };
        try { await saveItem(env, { ...it, links: { ...(it.links || {}), [channel]: { ref: String(ref), url: r.url || null, linkedAt: new Date().toISOString() } } }); it.links = { ...(it.links || {}), [channel]: { ref: String(ref) } }; ok++; }
        catch (err) { toast('⚠️ ' + err.message); }
      }
      store.log('products', `ربط بالجملة: ${ok} منتج على ${nm}`, { brandId: brand.id });
      toast(`✅ اتربط ${ok} منتج`); box.close(); env.redraw();
    } }, '✅ اربط المختار'), h('button', { class: 'btn', onclick: () => box.close() }, 'إلغاء')));
}

// ربط منتج على المنصة بمنتج موجود في الكتالوج (لما الكود على المنصة مختلف، زي أكواد أمازون التلقائية)
function linkPicker(env, channel) {
  const { state, brand } = env;
  const free = state.items.filter(i => !i.deleted && !i.links?.[channel]);
  const listId = `link-${channel}`;
  const dl = h('datalist', { id: listId }, free.map(i => h('option', { value: `${i.sku} — ${i.name || ''}` })));
  return r => h('span', {}, dl.isConnected ? null : dl, h('input', { list: listId, placeholder: '🔗 اربط بمنتج في الكتالوج', style: 'min-width:220px', onchange: async e => {
    const sku = e.target.value.split(' — ')[0].trim();
    const it = free.find(i => P.skuKey(i.sku) === P.skuKey(sku));
    if (!it) return toast('⚠️ اختار منتج من القايمة');
    if (e.target.dataset.busy) return; e.target.dataset.busy = '1';
    try {
      await saveItem(env, { ...it, links: { ...(it.links || {}), [channel]: { ref: String(r.ref), url: r.url || null, linkedAt: new Date().toISOString() } } }, `ربط ${it.sku} بـ ${r.sku} على ${CONNECTORS[channel]?.name}`);
      it.links = { ...(it.links || {}), [channel]: { ref: String(r.ref) } }; toast(`✅ ${it.sku} اتربط`); env.redraw(false);
    } catch (err) { delete e.target.dataset.busy; toast('⚠️ ' + err.message); }
  } }));
}

// إيه اللي بيتعمل من هنا على كل منصة (من P.CAPS)
function capsNote(c) {
  const k = P.CAPS[c];
  if (!k) return 'المنصة دي لسه مالهاش منتجات هنا.';
  return [k.pull ? 'بنسحب منتجاتها ومخزونها' + (k.auto ? ' كل 6 ساعات' : '') : null, k.push ? (k.create ? k.primary ? 'بنرفع عليها الجديد والتعديلات' : 'بنرفع عليها الجديد وتعديل السعر والكمية' : 'بنحدّث الموجود عليها (السعر والكمية)') : 'قراءة بس لحد دلوقتي'].filter(Boolean).join(' · ');
}
// إعدادات منصة واحدة (جوه مساحتها): الضريبة، قاعدة السعر والكمية، الأقسام، والحقول الثابتة للمنتج الجديد
function channelSettings(env, c) {
  const { brand, store, state, redraw } = env;
  const s = structuredClone(state.settings || {});
  s.channels ||= {};
  const o = s.channels[c] ||= {};
  const def = c === 'salla' ? 15 : 0;
  return h('div', { class: 'card', style: 'max-width:720px' }, h('h4', {}, `${CONNECTORS[c]?.icon || ''} إعدادات ${CONNECTORS[c]?.name}`),
    h('p', { class: 'muted small' }, capsNote(c)),
    h('label', {}, 'الأسعار على المنصة دي من غير ضريبة بنسبة (%) — 0 لو السعر عليها شامل الضريبة'),
    h('input', { value: o.taxPct ?? def, dir: 'ltr', inputmode: 'decimal', onchange: e => { o.taxPct = P.toNum(e.target.value) ?? def; } }),
    h('label', {}, 'قاعدة السعر على المنصة دي: سعر الكتالوج + نسبة % + مبلغ ثابت، وبعدين تقريب لفوق لأقرب (مثلاً 5). فاضي = نفس سعر الكتالوج'),
    h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:8px' },
      ...[['markupPct', 'زيادة %'], ['markupAdd', 'مبلغ ثابت'], ['roundTo', 'تقريب لأقرب']].map(([k, ph]) => h('input', { value: o[k] ?? '', placeholder: ph, dir: 'ltr', inputmode: 'decimal', onchange: e => { o[k] = P.toNum(e.target.value); } }))),
    h('label', {}, 'أقصى كمية تتعرض على المنصة دي (فاضي = كل المخزون)'),
    h('input', { value: o.qtyMax ?? '', dir: 'ltr', inputmode: 'numeric', onchange: e => { o.qtyMax = P.toNum(e.target.value); } }),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: P.isPrimary(c, o), onchange: e => { o.primary = e.target.checked; } }), ' متجر أساسي (المنتج بيروحله زي الكتالوج من غير تجهيز)'),
    h('h4', {}, '🧩 ربع الرحلة (لو مش متجر أساسي)'),
    h('label', {}, 'قالب العنوان: {name} اسم المنتج، {brand} البراند، وأي عمود زي {weight} أو أعمدة البراند. فاضي = نفس الاسم'),
    h('input', { value: o.titleTpl || '', dir: 'auto', placeholder: '{name} - {brand}', onchange: e => { o.titleTpl = e.target.value.trim(); } }),
    h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,150px),1fr));gap:8px' },
      ...[['maxTitle', 'أقصى طول للعنوان'], ['minImages', 'أقل عدد صور'], ['maxImages', 'أقصى عدد صور']].map(([k, ph]) => h('input', { value: o[k] ?? '', placeholder: ph, title: ph, dir: 'ltr', inputmode: 'numeric', onchange: e => { o[k] = P.toNum(e.target.value); } }))),
    P.IMG_SPEC[c] || o.imageSpec ? (() => { const sp = o.imageSpec ||= {}, def = P.imageSpec(c, {}) || {};
      return h('div', {}, h('label', {}, `مقاس صور المنصة (فاضي = الافتراضي ${def.w || '—'}×${def.h || '—'}، والمنتج واخد ${Math.round((def.fill || 0.85) * 100)}% من الصورة)`),
        h('div', { style: 'display:grid;grid-template-columns:repeat(4,1fr);gap:8px' },
          ...[['w', 'العرض'], ['h', 'الطول']].map(([k, ph]) => h('input', { value: sp[k] ?? '', placeholder: ph, dir: 'ltr', inputmode: 'numeric', onchange: e => { sp[k] = P.toNum(e.target.value); } })),
          h('input', { value: sp.fill != null ? Math.round(sp.fill * 100) : '', placeholder: 'المنتج %', dir: 'ltr', inputmode: 'numeric', onchange: e => { const v = P.toNum(e.target.value); sp.fill = v == null ? null : v / 100; } }),
          h('select', { onchange: e => { sp.ai = e.target.value || null; } }, [['', `شيل الخلفية: افتراضي (${{ main: 'الرئيسية', all: 'الكل', off: 'من غير' }[def.ai] || '—'})`], ['main', 'شيل الخلفية للرئيسية'], ['all', 'شيل الخلفية للكل'], ['off', 'من غير ذكاء']]
            .map(([v, l]) => h('option', { value: v, selected: (sp.ai || '') === v }, l))))); })() : null,
    h('label', {}, 'قاعدة الصور اللي المراجع يتأكد منها (زي «الأولى خلفية بيضا 1000×1000»)'),
    h('input', { value: o.imageNote || '', dir: 'auto', onchange: e => { o.imageNote = e.target.value.trim(); } }),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!o.rewrite, onchange: e => { o.rewrite = e.target.checked; } }), ' الوصف لازم صياغة مختلفة عن المتجر (عشان جوجل)'),
    h('label', {}, 'تعليمات الصياغة للمساعد (اختياري، زي «نقاط قصيرة، من غير لينكات، اذكر الوزن»)'),
    h('textarea', { rows: 2, dir: 'auto', onchange: e => { o.contentRule = e.target.value; } }, o.contentRule || ''),
    P.isPrimary(c, o) ? null : listingEditor(env, c, o.listing ||= {}, { isDefault: true }),
    ...(P.CAPS[c]?.fields || []).map(f => h('div', {}, h('label', {}, f.label), h('input', { value: o[f.id] || '', dir: f.ltr ? 'ltr' : 'auto', onchange: e => { o[f.id] = e.target.value.trim(); } }))),
    c === 'salla' ? h('div', {}, h('label', {}, 'رقم الماركة على سلة (بتتحط على المنتج الجديد)'), h('input', { value: o.brandRef || '', dir: 'ltr', onchange: e => { o.brandRef = e.target.value.trim(); } })) : null,
    h('label', {}, 'أرقام الأقسام: سطر لكل قسم «الاسم=الرقم» (اللي مش مكتوب بيتعرف لوحده من أسماء الأقسام على المنصة). وقسم من رقم الكود: «Oud_001-005=الرقم» يعني الأكواد من 1 لـ 5 بتاخد القسم ده كمان'),
    h('textarea', { rows: 3, dir: 'auto', onchange: e => { o.categoryMap = e.target.value; } }, o.categoryMap || ''),
    c === 'salla' ? h('div', {}, h('label', {}, 'عنوان العرض للمنتج اللي شحنه مجاني (بيتحط على المنتج الجديد، زي «توصيل مجاني»)'),
      h('input', { value: o.freeShipTitle || '', dir: 'auto', onchange: e => { o.freeShipTitle = e.target.value.trim(); } })) : null,
    h('label', {}, 'حقول ثابتة لأي منتج جديد على المنصة: سطر «المفتاح=القيمة» بنفس أسماء الـ API (زي mahly_category_id=…)'),
    h('textarea', { rows: 2, dir: 'ltr', onchange: e => { o.defaults = e.target.value; } }, o.defaults || ''),
    h('label', {}, 'حقول ثابتة حسب القسم (زي تصنيف جوجل): سطر «القسم: المفتاح=القيمة». القسم بالاسم كله أو أوله. وزن الشحن للقسم: «weight=0.2» بالكيلو'),
    h('textarea', { rows: 2, dir: 'auto', onchange: e => { o.catDefaults = e.target.value; } }, o.catDefaults || ''),
    h('div', { class: 'bar' }, h('button', { class: 'primary', onclick: async () => { const { id, at, by, ...rest } = s; await store.setMdoc(brand.id, 'products', 'config', 'settings', rest); store.log('products', `عدّل إعدادات ${CONNECTORS[c]?.name} في المنتجات`, { brandId: brand.id }); toast('✅ اتحفظ'); redraw(); } }, '💾 احفظ')));
  
}
// «مخزون واحد لكل المنصات» + تنبيه الفروق
function stockCard(env, s, save) {
  const { state, live, redraw, brand } = env;
  s.stock ||= {}; s.alerts ||= {};
  const home = live.find(t => P.isPrimary(t, s.channels?.[t] || {}));
  const homeName = CONNECTORS[home]?.name || '';
  const baseline = home ? h('button', { class: 'btn', onclick: async e => {
    const rem = new Map((state.remote || []).filter(r => r.channel === home).map(r => [String(r.ref), r]));
    const { rows } = P.match(state.items, [...rem.values()], home);
    const list = rows.filter(r => r.remote && r.remote.qty != null && P.toNum(r.item.qty) !== P.toNum(r.remote.qty));
    if (!list.length) return toast(`كميات الكتالوج زي ${homeName} بالظبط`);
    if (!await uiConfirm(`تاخد الكمية من ${homeName} لـ ${list.length} منتج في الكتالوج؟`, { ok: 'خد الكميات' })) return;
    e.target.disabled = true;
    for (const { item, remote } of list) await saveItem(env, { ...item, qty: remote.qty });
    env.store.log('products', `خد الكميات من ${homeName} (${list.length} منتج)`, { brandId: brand.id });
    toast(`✅ ${list.length}`); redraw();
  } }, `⬅️ خد كميات الكتالوج من ${homeName} (نقطة البداية)`) : null;
  return h('div', { class: 'card' }, h('h4', {}, '📦 مخزون واحد لكل المنصات'),
    h('p', { class: 'muted small' }, 'الكمية في الكتالوج هي الأصل: أي بيعة على أي منصة بتخصم منها، والإلغاء بيرجّعها، وكل 10 دقايق الكمية الجديدة بتتبعت لكل المنصات المربوطة. مخزون FBA (أمازون) وFBN (نون) مش داخل لأنه في مخازنهم. المنتج اللي كميته «∞» مابيتخصمش.'),
    h('ol', { class: 'small' }, h('li', {}, 'خد الكميات من المتجر الأساسي مرة (عشان البداية تبقى صح).'), h('li', {}, 'شغّل المخزون الواحد. الطلبات اللي قبل التشغيل مابتتحسبش.')),
    baseline,
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!s.stock.shared, onchange: async e => {
      s.stock.shared = e.target.checked;
      if (e.target.checked && !s.stock.since) s.stock.since = new Date().toISOString();
      if (!e.target.checked) delete s.stock.since;
      await save(e.target.checked ? 'شغّل المخزون الواحد لكل المنصات' : 'وقّف المخزون الواحد'); redraw();
    } }), ' شغّال', s.stock.since ? h('span', { class: 'small muted' }, ` (من ${new Date(s.stock.since).toLocaleString('ar-EG')})`) : null),
    h('h4', {}, '🔔 تنبيه الفروق'),
    h('p', { class: 'muted small' }, 'بعد كل سحب (كل 6 ساعات): لو سعر أو كمية على منصة غير الكتالوج، أو منتج خلص عليها، بيوصل إشعار لمسؤول المنصة ومدير قسم المنتجات. الجديد بس.'),
    h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !s.alerts.off, onchange: async e => { s.alerts.off = !e.target.checked; await save(e.target.checked ? 'شغّل تنبيه فروق المنصات' : 'وقّف تنبيه فروق المنصات'); } }), ' شغّال'),
    h('h4', {}, '🛒 تنبيه «مستني الرفع»'),
    h('p', { class: 'muted small' }, 'أول ما منتج أو تعديل يستنى الرفع على منصة، بيوصل إشعار لمسؤولها (بيتراجع كل نص ساعة). ولو قعد من غير رفع بيتصعّد لمدير قسم المنتجات.'),
    h('label', {}, 'يتصعّد بعد كام يوم (0 = من غير تصعيد) ', h('input', { type: 'number', min: 0, max: 60, style: 'width:80px', value: s.alerts.waitDays ?? 3, onchange: async e => { s.alerts.waitDays = Math.max(0, P.toNum(e.target.value) ?? 3); await save(`تصعيد «مستني الرفع» بعد ${s.alerts.waitDays} يوم`); } })));
}
// ─────────── الإعدادات: أعمدة البراند الخاصة (إعدادات كل منصة جوه تابها) ───────────
function settingsTab(env) {
  const { brand, store, state, redraw, live } = env;
  const s = structuredClone(state.settings || {});
  s.fields ||= []; s.channels ||= {};
  const save = async what => { const { id, at, by, ...rest } = s; await store.setMdoc(brand.id, 'products', 'config', 'settings', rest); store.log('products', what, { brandId: brand.id }); toast('✅ اتحفظ'); };
  const list = h('tbody');
  const fillFields = () => list.replaceChildren(...s.fields.map((f, i) => h('tr', {},
    h('td', {}, h('input', { value: f.label || '', placeholder: 'اسم العمود', onchange: e => { f.label = e.target.value.trim(); if (!f.id) f.id = 'f' + Date.now().toString(36); } })),
    h('td', {}, h('select', { onchange: e => { f.type = e.target.value; } }, Object.entries(FIELD_TYPES).map(([k, l]) => h('option', { value: k, selected: (f.type || 'text') === k }, l)))),
    h('td', {}, h('button', { class: 'link', onclick: async () => { if (await uiConfirm(`تشيل عمود «${f.label}»؟ (القيم اللي فيه بتفضل محفوظة لو رجّعته)`, { ok: 'شيل العمود', danger: true })) { s.fields.splice(i, 1); fillFields(); } } }, '✖')))));
  fillFields();
  // كل إعداد سؤال بسيط بيتفتح لوحده، عشان الشاشة ماتبقاش زحمة
  const box = (q, hint, ...kids) => h('details', { class: 'card', style: 'margin:8px 0' }, h('summary', { style: 'cursor:pointer' }, h('b', {}, q), h('div', { class: 'muted small' }, hint)), h('div', { style: 'margin-top:10px' }, kids));
  return h('div', { style: 'max-width:720px' },
    h('h4', { style: 'margin:18px 0 2px' }, '⚙️ إعدادات المنتجات كلها'),
    h('p', { class: 'muted small', style: 'margin:0' }, 'بتتظبط مرة واحدة وبتمشي على كل المنصات. دوس على السؤال اللي عايزه.'),
    box('🧩 عايز خانة زيادة في بيانات المنتج؟', 'زي نوتات العطر أو نوع العود أو المورد. بتظهر عمود في الكتالوج للبراند ده بس.',
      h('div', { class: 'table-wrap' }, h('table', {}, list)),
      h('div', { class: 'bar' }, h('button', { class: 'btn', onclick: () => { s.fields.push({ id: 'f' + Date.now().toString(36), label: '', type: 'text' }); fillFields(); } }, '➕ خانة'),
        h('button', { class: 'primary', onclick: async () => { s.fields = s.fields.filter(f => f.label); await save('عدّل أعمدة المنتجات'); redraw(); } }, '💾 احفظ الخانات'))),
    box('🖼️ صور المنتجات محفوظة فين؟', 'فولدر الدرايف اللي المصمم بيرفع فيه. سيبه فاضي لو مش عايز تغيّر المكان.',
      h('p', { class: 'muted small' }, 'جواه فولدر لكل منتج اسمه بيبدأ بالكود (زي «Oud_001 — عود مروكي»)، ولو جواه فولدر «صور» أو pic بياخد منه. فاضي = فولدر «صور المنتجات» بتاع البراند.'),
      h('input', { value: s.imagesRoot || '', dir: 'ltr', placeholder: brand.storage?.products?.url || 'لينك الفولدر', style: 'width:100%', onchange: e => { s.imagesRoot = e.target.value.trim(); } }),
      h('button', { class: 'primary', style: 'margin-top:8px', onclick: async () => { await save('غيّر فولدر صور المنتجات'); redraw(); } }, '💾 احفظ')),
    box('📦 المخزون والتنبيهات', `المخزون الواحد ${s.stock?.shared ? 'شغّال' : 'مقفول'} · تنبيه الفروق ${s.alerts?.off ? 'مقفول' : 'شغّال'} · تصعيد «مستني الرفع» بعد ${s.alerts?.waitDays ?? 3} يوم`,
      stockCard(env, s, save)),
    h('p', { class: 'muted small' }, 'المنتج الجديد بيترفع ظاهر ولا مخفي حسب «قواعد الشغل ← المنتجات» في إعدادات البراند.'));
}
