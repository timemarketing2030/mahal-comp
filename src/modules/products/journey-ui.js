// شاشات رحلة المنتج جوه قسم المنتجات: مطلوب مني · الطلبات · المتابعة · إعدادات الرحلة.
// كل خطوة بتتبعت للسيرفر (journeyAct) وهو اللي بيتأكد إنها دور الشخص ومرحلته. المنطق في journey.js.
import { h, money, empty } from '../../core/ui.js';
import { workNotes } from '../../core/notes.js';
import * as J from './journey.js';
import { hasRoleIn } from '../../core/permissions.js';

const toast = msg => { const t = h('div', { class: 'ff-toast', style: 'white-space:pre-line' }, msg); document.body.append(t); setTimeout(() => t.remove(), 4000); };
const days = iso => iso ? Math.floor((Date.now() - Date.parse(iso)) / 864e5) : null;
const ago = iso => { const d = days(iso); return d == null ? '' : d <= 0 ? 'النهارده' : d === 1 ? 'من امبارح' : `من ${d} يوم`; };
const fmt = iso => iso ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '';
const thumb = u => { const i = h('img', { class: 'prd-thumb', src: u, loading: 'lazy', alt: '' }); i.addEventListener('error', () => { i.style.visibility = 'hidden'; }, { once: true }); return i; };
const fileToB64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f); });

if (!document.getElementById('jr-css')) document.head.append(h('style', { id: 'jr-css' }, `
.jr .task { display:flex; gap:10px; align-items:center; justify-content:space-between; border:1px solid var(--line); border-radius:12px; padding:10px 12px; margin:8px 0; background:#fff; }
.jr .task.ret { border-color:#d9822b; background:#fff8ef; }
.jr .task .t1 { font-weight:700; } .jr .task .t2 { font-size:.85em; color:var(--muted); }
.jr .chips { display:flex; flex-wrap:wrap; gap:4px; } .jr .chip { font-size:.78em; padding:2px 8px; border-radius:20px; background:#f1efe9; white-space:nowrap; }
.jr .chip.done { background:#e5f3e8; color:#1e7a34; } .jr .chip.open { background:#fff1d6; color:#8a5a00; font-weight:600; } .jr .chip.ret { background:#fde3e1; color:#b3261e; font-weight:600; }
.jr table.board td, .jr table.board th { padding:4px 6px; white-space:nowrap; font-size:.9em; } .jr table.board td.c { text-align:center; }
.jr-form .ro { background:#f7f5f0; border-radius:10px; padding:8px 10px; margin:6px 0; font-size:.92em; }
.jr-form .ro b { font-weight:600; } .jr-form .ret { background:#fff3e6; border:1px solid #f0b46c; border-radius:10px; padding:8px 10px; margin:8px 0; }
.jr-form table.rows input { width:100%; padding:5px; } .jr-form .sec { margin:6px 0; } .jr-form .sec small { display:block; }
.jr-form .chk { position:sticky; bottom:0; max-height:40vh; overflow:auto; box-shadow:0 -2px 8px rgba(0,0,0,.06); border-radius:10px; padding:8px 10px; margin:8px 0; border:1px solid #e6d28a; background:#fff8dc; }
.jr-form .chk.ok { border-color:#9fd3a8; background:#eaf6ec; } .jr-form .chk .r { font-size:.9em; margin:2px 0; white-space:pre-line; }
.jr-form .chk .r.bad { color:#b45309; font-weight:600; } .jr-form .chk .r.good { color:#1e7a34; } .jr-form .chk .r.info { color:#5a4e42; }
.jr-form .cnt { font-size:.8em; margin-inline-start:6px; padding:1px 6px; border-radius:8px; background:#f1efe9; font-weight:600; } .jr-form .cnt.bad { background:#fde3e1; color:#b3261e; } .jr-form .cnt.good { background:#e5f3e8; color:#1e7a34; }
.jr-form .kws span { display:inline-block; margin:2px; padding:1px 8px; border-radius:12px; background:#ede4d6; font-size:.85em; } .jr-form .kws span.used { background:#d9ead3; color:#1e8449; text-decoration:line-through; font-weight:600; }
.jr-form .prefix { color:#8a8178; font-size:.88em; } .jr-form details.rules { font-size:.88em; margin:6px 0; } .jr-form details.rules li { margin:2px 0; }
.jr-lines input { width:100%; min-width:70px; padding:5px; } .jr-lines td { padding:2px 3px; vertical-align:top; }
`));

const ui = { view: null, reqOpen: true };

// ─────────── التاب الرئيسي ───────────
export function journeyTab(env) {
  const { state, member, brand, can } = env;
  const cfg = J.normalize(state.journey || {});
  const who = { email: (env.user?.email || member?.email || '').toLowerCase(), name: member?.name, isMgr: can.settings };
  const duties = J.dutiesOf(cfg, who.email);
  const items = state.items, reqs = state.requests || [];
  const mine = J.myTasks(cfg, who, reqs, items);
  const allOpen = J.myTasks(cfg, who, reqs, items, { all: true });
  const inJ = items.filter(i => i.status === 'journey');
  const openReqs = reqs.filter(r => !r.closed);
  // الإدارة بتشوف كله. المشاهد: المتابعة بس. الكاتب والمعتمد: «مطلوب مني»، و«الطلبات» لو دوره يعمل طلبات أو يسعّر.
  const reqDuty = duties.some(d => d === 'request' || d === 'pricing' || d?.id === 'request' || d?.id === 'pricing');
  const views = (can.full
    ? [['mine', `📥 مطلوب مني (${mine.length})`], ['reqs', `📝 الطلبات (${openReqs.length})`], ['board', `🗂️ المتابعة (${inJ.length})`], ['cfg', '⚙️ إعدادات الرحلة']]
    : can.viewOnly ? [['board', `🗂️ المتابعة (${inJ.length})`]]
    : [['mine', `📥 مطلوب مني (${mine.length})`], reqDuty && ['reqs', `📝 الطلبات (${openReqs.length})`]]).filter(Boolean);
  if (!views.some(([k]) => k === ui.view)) ui.view = can.full ? (mine.length ? 'mine' : 'board') : views[0][0];
  const body = ui.view === 'reqs' ? reqsView(env, cfg, who) : ui.view === 'board' ? boardView(env, cfg, who, allOpen) : ui.view === 'cfg' ? settingsView(env, cfg) : mineView(env, cfg, who, mine);
  const noCfg = !state.journey && can.settings ? h('div', { class: 'card small' }, '👋 الرحلة لسه مالهاش إعدادات للبراند ده. ابدأ من «⚙️ إعدادات الرحلة»: حدّد مين على كل مرحلة وبادئات الأكواد، أو انقل الشغل الحالي من النظام القديم.') : null;
  return h('div', { class: 'jr' },
    h('div', { class: 'tabs small-tabs' }, views.map(([k, l]) => h('button', { class: ui.view === k ? 'on' : '', onclick: () => { ui.view = k; env.redraw(false); } }, l))),
    noCfg,
    !duties.length && !who.isMgr ? h('p', { class: 'muted small' }, 'اسمك مش على أي مرحلة في الرحلة؛ بتشوف المتابعة بس.') : null,
    body);
}

const stepChip = (cfg, doc, s) => {
  const st = J.stepState(cfg, doc, s), r = (doc.journey ? doc.journey.steps : doc.steps)?.[s.id]?.returned;
  return h('span', { class: 'chip ' + (r && st !== 'done' ? 'ret' : st), title: s.name + (st === 'done' ? ' ✓' : st === 'open' ? ' (دوره دلوقتي)' : ' (مستني)') }, (st === 'done' ? '✓ ' : r ? '↩️ ' : '') + s.icon + ' ' + s.name);
};

// ─────────── مطلوب مني ───────────
function mineView(env, cfg, who, mine) {
  if (!mine.length) return empty('مفيش حاجة مستنياك دلوقتي 👌');
  return h('div', {}, mine.map(t => {
    const ret = (t.doc.journey ? t.doc.journey.steps : t.doc.steps)?.[t.step.id]?.returned;
    return h('div', { class: 'task' + (ret ? ' ret' : '') },
      h('div', {},
        h('div', { class: 't1' }, t.step.icon, ' ', t.step.name, ' · ', t.kind === 'item' ? h('span', { dir: 'ltr' }, t.doc.sku) : t.doc.code, ' ', t.doc.name || ''),
        h('div', { class: 't2' }, t.kind === 'item' && t.doc.category ? t.doc.category + ' · ' : '', 'مستني ', ago(t.since)),
        ret ? h('div', { class: 'small', style: 'color:#b3261e' }, '↩️ رجعت لك: ', ret.note, ' — ', ret.byName || '') : null),
      h('button', { class: 'primary', onclick: () => stepDialog(env, cfg, who, t.kind, t.doc, t.step) }, 'افتح'));
  }));
}

// ─────────── الطلبات ───────────
function reqsView(env, cfg, who) {
  const { state } = env;
  const list = (state.requests || []).filter(r => ui.reqOpen ? !r.closed : r.closed).sort((a, b) => String(b.code).localeCompare(String(a.code), 'en', { numeric: true }));
  const canNew = J.canStep(cfg, who, 'request') || J.canStep(cfg, who, 'pricing');
  return h('div', {},
    h('div', { class: 'bar' },
      canNew ? h('button', { class: 'primary', onclick: () => newRequest(env, cfg) }, '➕ طلب جديد') : null,
      h('div', { class: 'tabs small-tabs' }, [[true, 'مفتوح'], [false, 'مقفول']].map(([k, l]) => h('button', { class: ui.reqOpen === k ? 'on' : '', onclick: () => { ui.reqOpen = k; env.redraw(false); } }, l)))),
    list.length ? h('div', {}, list.map(r => {
      const pr = J.reqProgress(cfg, r, state.items);
      return h('div', { class: 'task' },
        h('div', {},
          h('div', { class: 't1' }, r.code, ' · ', r.name, r.category ? h('span', { class: 'muted small' }, ' — ', r.category) : null),
          h('div', { class: 'chips', style: 'margin:4px 0' }, J.stepsOn(cfg, 'request').map(s => stepChip(cfg, r, s))),
          h('div', { class: 't2' }, `${pr.lines} بند في التسعير · ${pr.products} منتج اتبدأ · ${pr.ready} خلص الرحلة`, r.createdByName ? ` · عمله ${r.createdByName}` : '', r.createdAt ? ` ${ago(r.createdAt)}` : '')),
        h('button', { class: 'btn', onclick: () => requestDialog(env, cfg, who, r) }, 'افتح'));
    })) : empty(ui.reqOpen ? 'مفيش طلبات مفتوحة.' : 'مفيش طلبات مقفولة.'));
}

function newRequest(env, cfg) {
  const f = { name: '', category: '', notes: '' };
  const cats = h('datalist', { id: 'jr-cats' }, cfg.categories.map(c => h('option', { value: c })));
  const box = modal(h('h3', {}, '➕ طلب منتج جديد'), cats,
    h('label', {}, 'بتدوّر على إيه؟'), h('input', { onchange: e => { f.name = e.target.value; } }),
    h('label', {}, 'القسم'), h('input', { list: 'jr-cats', onchange: e => { f.category = e.target.value; } }),
    h('label', {}, 'ملاحظات'), h('textarea', { rows: 3, onchange: e => { f.notes = e.target.value; } }),
    h('div', { class: 'bar' }, h('button', { class: 'primary', onclick: async e => {
      e.target.disabled = true;
      try { const r = await call(env, { act: 'reqNew', ...f }); box.close(); toast('✅ ' + r.code); env.redraw(); }
      catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; }
    } }, '💾 احفظ'), h('button', { class: 'btn', onclick: () => box.close() }, 'إلغاء')));
}

const call = (env, data) => env.store.call('journeyAct', { brandId: env.brand.id, ...data });

// الطلب: المراحل + سطور التسعير
async function requestDialog(env, cfg, who, r) {
  const { brand, state } = env;
  const cur = brand.currency || 'SAR';
  const canPrice = J.canStep(cfg, who, 'pricing');
  const pricing = J.stepById(cfg, 'pricing');
  const prState = pricing ? J.stepState(cfg, r, pricing) : 'open';
  const box = modal(h('h3', {}, `📝 ${r.code} · ${r.name}`));
  const inner = box.firstChild;
  const draw = async () => {
    let costs = {};
    if (canPrice || env.can.costAccess) costs = (await call(env, { act: 'costs', id: r.code }).catch(() => ({ lines: {} }))).lines || {};
    const lines = h('tbody');
    const row = (L = {}) => {
      const v = { ...L, cost: costs[L.id] ?? null, props: { ...(L.props || {}) } };
      const started = !!L.sku;
      // خصائص القسم (زي الجنس للعطور) من إعدادات الرحلة
      const propEls = J.propsFor(cfg, v.category || r.category).map(p => started || !canPrice ? (v.props[p.label] ? h('span', { class: 'pill gray' }, p.label + ': ' + v.props[p.label]) : null)
        : p.options.length ? h('select', { title: p.label, onchange: e => { v.props[p.label] = e.target.value; dirty = true; } }, h('option', { value: '' }, p.label + (p.required ? ' *' : '')), p.options.map(o => h('option', { value: o, selected: v.props[p.label] === o }, o)))
        : h('input', { placeholder: p.label + (p.required ? ' *' : ''), value: v.props[p.label] || '', onchange: e => { v.props[p.label] = e.target.value; dirty = true; } }));
      const inp = (k, ph, w) => h('input', { value: v[k] ?? '', placeholder: ph, readonly: started || !canPrice, dir: ['price', 'salePrice', 'cost', 'weight'].includes(k) ? 'ltr' : 'auto', style: w ? `min-width:${w}px` : null, onchange: e => { v[k] = e.target.value; dirty = true; } });
      let dirty = false;
      const save = async () => {
        if (!dirty) return;
        const x = await call(env, { act: 'line', id: r.code, line: { id: L.id, name: v.name, size: v.size, price: v.price, salePrice: v.salePrice, cost: v.cost, weight: v.weight, notes: v.notes, skuWanted: v.skuWanted, category: v.category, props: v.props, sizeOf: v.sizeOf } });
        const isNew = !L.id; Object.assign(L, x.line); dirty = false;
        r.lines = isNew ? [...(r.lines || []), L] : (r.lines || []).map(l => l.id === L.id ? L : l);
      };
      const prof = v.cost != null && (v.salePrice || v.price) ? ((+(v.salePrice || v.price)) / 1.15 - +v.cost) : null;
      return h('tr', {},
        h('td', {}, inp('name', 'اسم المنتج', 180), propEls.some(Boolean) ? h('div', { class: 'chips', style: 'margin-top:4px' }, propEls) : null, v.sizeOf ? h('div', { class: 'small muted' }, 'وزن تاني من ', h('b', { dir: 'ltr' }, v.sizeOf)) : null), h('td', {}, inp('size', 'الحجم/الوزن')), h('td', {}, inp('price', 'قبل الخصم')), h('td', {}, inp('salePrice', 'بعد الخصم')),
        canPrice || env.can.costAccess ? h('td', {}, inp('cost', 'التكلفة')) : null,
        h('td', { class: 'small ' + (prof == null ? '' : prof < 0 ? 'neg' : 'pos') }, prof == null ? '' : money(prof, cur)),
        h('td', {}, h('textarea', { rows: 1, readonly: started || !canPrice, placeholder: 'ملاحظات (نوتات…)', onchange: e => { v.notes = e.target.value; dirty = true; } }, v.notes || '')),
        h('td', {}, started ? h('div', {}, h('b', { dir: 'ltr' }, '✅ ', L.sku), canPrice && !r.closed ? h('button', { class: 'link', title: 'سطر جديد بنفس الاسم والخصائص والملاحظات لحجم تاني، والنوتات بتتاخد من المنتج ده', onclick: () => { lines.append(row({ name: L.name, category: L.category, props: L.props, notes: L.notes, sizeOf: L.sku })); } }, ' ➕ وزن تاني') : null) : canPrice ? h('div', { class: 'bar', style: 'margin:0' },
          h('button', { class: 'btn', title: 'احفظ السطر', onclick: async e => { e.target.disabled = true; try { await save(); toast('✅ اتحفظ'); await draw(); } catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; } } }, '💾'),
          L.id ? h('button', { class: 'primary', title: 'يتعمل منتج بكود جديد في الكتالوج ويبدأ رحلته', disabled: prState === 'waiting' && !who.isMgr, onclick: async e => {
            e.target.disabled = true;
            try { await save(); const x = await call(env, { act: 'start', id: r.code, lineId: L.id }); toast(`🚀 ${x.sku} بدأ رحلته`); r.lines = (r.lines || []).map(l => l.id === L.id ? { ...l, sku: x.sku } : l); await env.reload(); draw(); }
            catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; }
          } }, '🚀 ابدأ') : null,
          L.id ? h('button', { class: 'link', title: 'امسح السطر', onclick: async () => { if (!confirm('تمسح السطر ده؟')) return; await call(env, { act: 'lineDel', id: r.code, lineId: L.id }); r.lines = r.lines.filter(l => l.id !== L.id); draw(); } }, '✖') : null) : ''));
    };
    lines.replaceChildren(...(r.lines || []).map(row), ...(canPrice && !r.closed ? [row({})] : []));
    const made = state.items.filter(i => i.journey?.req === r.code);
    inner.replaceChildren(...[h('h3', {}, `📝 ${r.code} · ${r.name}`),
      h('div', { class: 'ro' }, r.category ? [h('b', {}, 'القسم: '), r.category, ' · '] : null, r.notes ? [h('b', {}, 'ملاحظات: '), r.notes] : null),
      h('div', { class: 'jr' }, h('div', { class: 'chips' }, J.stepsOn(cfg, 'request').map(s => {
        const st = J.stepState(cfg, r, s);
        const open = J.canStep(cfg, who, s.id) && s.kind !== 'pricing';
        return h('button', { class: 'link', disabled: !open && st !== 'done', onclick: () => s.kind !== 'pricing' && stepDialog(env, cfg, who, 'req', r, s) }, stepChip(cfg, r, s));
      }))),
      readOnlyRequest(cfg, r),
      h('h4', {}, '💰 التسعير', prState === 'waiting' ? h('span', { class: 'muted small' }, ' (مستني الاقتراحات والكلمات المفتاحية)') : null),
      h('div', { class: 'table-wrap jr-lines' }, h('table', {}, h('thead', {}, h('tr', {}, ['المنتج', 'الحجم', 'السعر', 'بعد الخصم', (canPrice || env.can.costAccess) && 'التكلفة', 'الربح', 'ملاحظات', ''].filter(x => x !== false).map(x => h('th', {}, x)))), lines)),
      canPrice ? h('p', { class: 'muted small' }, 'اكتب البند ودوس 💾، وبعدين «🚀 ابدأ» = يتعمله كود جديد ويدخل الكتالوج «في الرحلة» ويبدأ الوصف والصور والسيو مع بعض.') : null,
      made.length ? h('div', {}, h('h4', {}, 'المنتجات اللي اتبدأت'), h('ul', {}, made.map(i => h('li', {}, h('b', { dir: 'ltr' }, i.sku), ' ', i.name, ' — ', J.whereIs(cfg, i).label)))) : null,
      h('div', { class: 'bar' },
        canPrice ? h('button', { class: 'btn', onclick: async () => { if (!confirm(r.closed ? 'تفتح الطلب تاني؟' : 'تقفل الطلب؟ (مش هيظهر في المفتوح)')) return; await call(env, { act: 'reqClose', id: r.code, open: !!r.closed }); box.close(); env.redraw(); } }, r.closed ? '🔓 افتح الطلب' : '🔒 اقفل الطلب') : null,
        h('button', { class: 'btn', onclick: () => { box.close(); env.redraw(); } }, 'إغلاق'))].filter(Boolean));
  };
  await draw();
}

function readOnlyRequest(cfg, r) {
  const d = r.data || {};
  const parts = [];
  if (d.suggestions?.length) parts.push(h('div', {}, h('b', {}, '💡 الاقتراحات: '), h('ul', {}, d.suggestions.map(s => h('li', {}, s.name || '', s.offer ? ` · ${s.offer}` : '', s.link ? [' · ', h('a', { href: s.link, target: '_blank', rel: 'noopener' }, 'لينك ↗')] : '')))));
  if (d.noteDesc) parts.push(h('div', {}, h('b', {}, 'على الوصف: '), d.noteDesc));
  if (d.noteSeo) parts.push(h('div', {}, h('b', {}, 'على السيو: '), d.noteSeo));
  if (d.keywords?.length) parts.push(h('div', {}, h('b', {}, '🔑 الكلمات المفتاحية: '), d.keywords.join('، ')));
  if (d.competitors?.length) parts.push(h('div', {}, h('b', {}, '🔎 المنافسين: '), d.competitors.map((u, i) => [i ? ' · ' : '', /^https?:/.test(u) ? h('a', { href: u, target: '_blank', rel: 'noopener' }, 'منافس ' + (i + 1)) : u])));
  return parts.length ? h('div', { class: 'ro' }, parts) : null;
}

// ─────────── فورم مرحلة ───────────
export function stepDialog(env, cfg, who, kind, doc, step) {
  const { state, brand } = env;
  const isItem = kind === 'item';
  const st = J.stepState(cfg, doc, step);
  const mineStep = J.canStep(cfg, who, step.id);
  const editable = mineStep && (st === 'open' || (who.isMgr && step.kind !== 'pricing'));
  const vals = {};
  const req = isItem ? (state.requests || []).find(r => r.code === doc.journey?.req) : null;
  const ret = (isItem ? doc.journey?.steps : doc.steps)?.[step.id]?.returned;
  // 📏 العدّاد والتشيك: بيتحسبوا وانت بتكتب بنفس قواعد السيرفر
  const rules = cfg.rules || J.rulesOf({});
  const COUNT = { seoTitle: [rules.seo.titleMin, rules.seo.titleMax], seoSlug: [0, rules.seo.urlMax], seoDesc: [rules.seo.descMin, rules.seo.descMax] };
  const counters = {};
  const counter = key => (counters[key] = h('span', { class: 'cnt' }));
  const chkBox = h('div', { class: 'chk' });
  const kwBox = h('div', { class: 'kws' });
  const prevDiv = h('div', { style: 'margin-top:8px' });
  const prevBox = h('details', { class: 'ro' }, h('summary', {}, '👁️ معاينة الوصف النهائي (زي ما هيترفع على المتجر)'), prevDiv);
  const keywords = req?.data?.keywords || [];
  const refresh = () => {
    if (!step.checks) return;
    let after = doc;
    try { after = J.applyPatch(doc, J.fieldsPatch(step, doc, vals, isItem, cfg)); } catch {}
    const rows = J.stepChecks(cfg, step, after, { req });
    const bad = rows.filter(r => !r[2]);
    chkBox.className = 'chk' + (bad.length ? '' : ' ok');
    chkBox.replaceChildren(h('b', {}, bad.length ? `📏 التشيك: فاضل ${bad.length}` : '📏 التشيك: ✅ كله تمام، تقدر تدوس «خلصت»'),
      ...[...bad, ...rows.filter(r => r[2])].map(r => h('div', { class: 'r ' + (!r[2] ? 'bad' : r[3] === 'info' ? 'info' : 'good') }, r[1])));
    const d = after.journey?.data || after.data || {};
    // الوصف بيتبني عندنا بنفس دالة السيرفر (النصوص متأمّنة واللينكات https بس)
    prevDiv.innerHTML = typeof after.description === 'string' ? after.description : '';
    const len = k => String((k === 'seoTitle' || k === 'seoDesc' ? String(after[k] || '').replace(/\s+/g, ' ') : after[k]) || '').trim().length;
    for (const [k, [lo, hi]] of Object.entries(COUNT)) if (counters[k]) { const n = len(k); counters[k].textContent = `${n}/${hi}`; counters[k].className = 'cnt ' + (!n ? '' : n < lo || n > hi ? 'bad' : 'good'); }
    if (counters.sentence) {
      const tpl = J.templateFor(cfg, doc.category);
      const sc = tpl ? J.sentenceChecks(rules, tpl, d.sections || {}, { name: doc.name, qty: d.size, keywords }) : null;
      const n = sc?.len || 0;
      counters.sentence.textContent = `${n}/${rules.sentence.max} حرف` + (sc?.prefix ? ` (جملتك ${sc.bodyLen} من ${sc.lo}–${sc.hi})` : '');
      counters.sentence.className = 'cnt ' + (!n ? '' : n < rules.sentence.min || n > rules.sentence.max ? 'bad' : 'good');
      if (sc) kwBox.replaceChildren(sc.kws.length ? h('small', { class: 'muted' }, '🔑 الكلمات المفتاحية (المشطوبة اتستخدمت): ') : null, ...sc.kws.map(k => h('span', { class: k.used ? 'used' : '' }, k.k, k.name ? ' (في الاسم)' : '')));
    }
    if (step.checks === 'seo' && !counters.sentence) {
      const used = t => J.normAr(t);
      const all = [after.seoTitle, after.seoDesc].map(x => used(x || '')).join(' ');
      const kws = J.keywordsOf(keywords);
      kwBox.replaceChildren(kws.length ? h('small', { class: 'muted' }, '🔑 الكلمات المفتاحية (المشطوبة موجودة في العنوان أو الوصف): ') : null, ...kws.map(k => h('span', { class: all.includes(used(k)) ? 'used' : '' }, k)));
    }
  };
  const rulesList = step.checks ? h('details', { class: 'rules' }, h('summary', {}, '📋 قواعد المرحلة دي'), h('ul', {}, J.rulesText(rules, step.checks).map(t => h('li', {}, t)))) : null;
  const fieldEl = f => {
    const cur = J.getVal(doc, f.key);
    const set = v => { vals[f.key] = v; };
    const lab = h('label', {}, f.label, f.required ? ' *' : '');
    if (f.type === 'rows') {
      const rows = structuredClone(Array.isArray(cur) ? cur : []); if (editable) rows.push({});
      const tb = h('tbody');
      const fill = () => tb.replaceChildren(...rows.map((r, i) => h('tr', {}, f.cols.map(([k, l]) => h('td', {}, h('input', { value: r[k] || '', placeholder: l, readonly: !editable, dir: k === 'link' ? 'ltr' : 'auto', onchange: e => { r[k] = e.target.value; set(rows); if (i === rows.length - 1 && editable) { rows.push({}); fill(); } } }))))));
      fill();
      return h('div', {}, lab, h('table', { class: 'rows' }, h('thead', {}, h('tr', {}, f.cols.map(([, l]) => h('th', {}, l)))), tb));
    }
    if (f.type === 'sections') {
      const tpl = J.templateFor(cfg, doc.category);
      if (tpl?.length) {
        const secs = { ...(isItem ? doc.journey?.data?.sections : doc.data?.sections) || {} };
        return h('div', {}, lab, h('small', { class: 'muted' }, 'كل قسم في الوصف لوحده؛ الوصف النهائي بيتبني منهم بالترتيب.'),
          tpl.map(s => {
            const isSent = String(s.label).trim() === rules.sentence.labels.sentence;
            const prefix = isSent ? J.withWeight(doc.name, doc.journey?.data?.size) : '';
            return h('div', { class: 'sec' }, h('b', {}, s.label), isSent ? counter('sentence') : null, s.hint ? h('small', { class: 'muted' }, s.hint) : null,
              isSent && prefix ? h('div', { class: 'prefix' }, '🔒 بيتحط في أول الجملة لوحده: «', prefix, '» (مايتكتبش تاني)') : null,
              h('textarea', { rows: isSent ? 4 : 3, readonly: !editable, onchange: e => { secs[s.n] = e.target.value; set({ sections: secs }); } }, secs[s.n] || ''));
          }));
      }
      return h('div', {}, lab, h('textarea', { rows: 8, readonly: !editable, onchange: e => set({ html: e.target.value }) }, cur || ''));
    }
    if (f.type === 'images') return imagesField(env, doc, editable, set, lab);
    if (f.type === 'links') {
      const rows = structuredClone(Array.isArray(cur) ? cur : []); if (editable) rows.push({ w: '', u: '' });
      const tb = h('tbody');
      const fill = () => tb.replaceChildren(...rows.map((r, i) => h('tr', {},
        h('td', {}, h('input', { value: r.w || '', placeholder: 'الكلمة زي ما هي في الوصف', readonly: !editable, onchange: e => { r.w = e.target.value; set(rows.filter(x => x.w || x.u)); } })),
        h('td', {}, h('input', { value: r.u || '', placeholder: 'https://…', dir: 'ltr', readonly: !editable, onchange: e => { r.u = e.target.value; set(rows.filter(x => x.w || x.u)); } })),
        editable ? h('td', {}, h('button', { class: 'link small', title: 'شيل', onclick: () => { rows.splice(i, 1); set(rows.filter(x => x.w || x.u)); fill(); refresh(); } }, '✕')) : null)));
      fill();
      return h('div', {}, lab, h('small', { class: 'muted' }, ' اللينك بيتحط على أول مكان للكلمة في الوصف.'),
        h('table', { class: 'rows' }, h('thead', {}, h('tr', {}, h('th', {}, 'الكلمة'), h('th', {}, 'اللينك'), editable ? h('th', {}, '') : null)), tb),
        editable ? h('button', { class: 'btn small', onclick: () => { rows.push({ w: '', u: '' }); fill(); } }, '➕ لينك') : null);
    }
    if (COUNT[f.key]) lab.append(counter(f.key));
    if (f.type === 'area' || f.type === 'html' || f.type === 'list') return h('div', {}, lab, h('textarea', { rows: f.type === 'list' ? 4 : 4, readonly: !editable, placeholder: f.type === 'list' ? 'كل واحدة في سطر' : '', onchange: e => set(e.target.value) }, Array.isArray(cur) ? cur.join('\n') : cur || ''));
    if (COUNT[f.key]) lab.append(counter(f.key));
    return h('div', {}, lab, h('input', { value: cur ?? '', readonly: !editable, dir: f.type === 'url' || f.key === 'seoSlug' ? 'ltr' : 'auto', onchange: e => set(e.target.value) }));
  };
  const send = async (op, extra = {}, btn) => {
    if (btn) btn.disabled = true;
    try {
      const r = await call(env, { act: 'step', kind, id: isItem ? doc.id : doc.code, step: step.id, op, values: vals, ...extra });
      toast(op === 'save' ? '✅ اتحفظ' : op === 'return' ? '↩️ رجعت' : r.status === 'ready' ? '✅ اتعتمد وبقى جاهز للرفع في الكتالوج' : '✅ خلصت · ' + r.where);
      if (op !== 'save') { box.close(); env.redraw(); }
    } catch (err) { toast('⚠️ ' + err.message); }
    if (btn) btn.disabled = false;
  };
  const others = J.stepsOn(cfg, step.on).filter(s => s.id !== step.id && s.kind !== 'pricing' && s.kind !== 'approve' && (step.kind === 'approve' || step.after.includes(s.id)));
  const retBox = (step.kind === 'review' || step.kind === 'approve') && mineStep && st === 'open' ? (() => {
    let to = others[0]?.id, note = '';
    return h('details', { class: 'ret' }, h('summary', {}, '↩️ رجّع مرحلة لصاحبها بملاحظة'),
      h('select', { onchange: e => { to = e.target.value; } }, others.map(s => h('option', { value: s.id }, s.icon + ' ' + s.name))),
      h('textarea', { rows: 2, placeholder: 'إيه اللي محتاج يتعدل؟', style: 'width:100%', onchange: e => { note = e.target.value; } }),
      h('button', { class: 'btn', onclick: e => send('return', { to, note }, e.target) }, '↩️ رجّع'));
  })() : null;
  const head = isItem
    ? h('div', { class: 'ro' }, h('b', { dir: 'ltr' }, doc.sku), ' · ', doc.name, doc.category ? ' · ' + doc.category : '',
        doc.price ? [' · ', money(doc.salePrice || doc.price, brand.currency || 'SAR')] : '', doc.journey?.data?.size ? ' · ' + doc.journey.data.size : '',
        Object.entries(doc.journey?.data?.props || {}).map(([k, x]) => ` · ${k}: ${x}`), doc.journey?.data?.sizeOf ? [' · وزن تاني من ', h('b', { dir: 'ltr' }, doc.journey.data.sizeOf)] : null,
        doc.journey?.data?.notes ? h('div', {}, h('b', {}, 'ملاحظات التسعير: '), doc.journey.data.notes) : null,
        doc.journey?.data?.fragNotes ? h('div', {}, h('b', {}, '🌸 النوتات: '), ['top', 'heart', 'base'].map(k => doc.journey.data.fragNotes[k]).filter(Boolean).join(' · '), doc.journey.data.notesFrom ? h('span', { class: 'muted small' }, ` (تلقائي من ${doc.journey.data.notesFrom}، راجعها)`) : null) : null,
        who.isMgr && doc.journey?.log?.length ? h('details', { class: 'small' }, h('summary', {}, `🕓 سجل المنتج (${doc.journey.log.length})`), h('ul', {}, [...doc.journey.log].reverse().slice(0, 60).map(l => h('li', {}, fmt(l.at), ' · ', l.byName || l.by || '', ': ', l.text)))) : null,
        who.isMgr && (doc.journey?.files || doc.journey?.filesError || Object.keys(J.legacyFileLinks(doc)).length) ? h('div', { class: 'small' }, '📁 ملفات الدرايف: ',
          [['desc', '✍️ الوصف'], ['seo', '🔍 السيو'], ['final', '📋 جاهز للرفع']].map(([k, l]) => [l, doc.journey.files?.[k] || J.legacyFileLinks(doc)[k], !doc.journey.files?.[k]]).filter(x => x[1]).map(([l, u, old]) => h('a', { href: u, target: '_blank', rel: 'noopener', style: 'margin-inline-end:8px' }, l + (old ? ' (القديم)' : ''))),
          doc.journey.filesError ? h('span', { class: 'muted' }, ' ⚠️ ', doc.journey.filesError) : null) : null)
    : h('div', { class: 'ro' }, h('b', {}, doc.code), ' · ', doc.name, doc.category ? ' · ' + doc.category : '', doc.notes ? h('div', {}, doc.notes) : null);
  const prevSummary = isItem ? h('div', {},
    req ? readOnlyRequest(cfg, req) : null,
    J.stepsOn(cfg, 'product').filter(s => s.id !== step.id && (step.kind === 'review' || step.kind === 'approve') && J.isDone(doc, s.id) && s.fields.length).map(s => h('details', { class: 'ro', open: step.after.includes(s.id) }, h('summary', {}, s.icon, ' ', s.name, ' ✓ ', h('span', { class: 'muted small' }, doc.journey.steps[s.id]?.byName || '')),
      s.fields.map(f => { const v = J.getVal(doc, f.key); return v == null || v === '' || (Array.isArray(v) && !v.length) ? null : h('div', {}, h('b', {}, f.label, ': '), f.type === 'images' ? h('span', {}, v.map(u => thumb(u))) : f.key === 'description' ? h('div', { class: 'desc-prev' }, ...htmlPreview(v)) : Array.isArray(v) ? v.map(x => typeof x === 'object' ? Object.values(x).filter(Boolean).join(' · ') : x).join('، ') : String(v)); })))) : null;
  // «عدّل وأعتمد»: المراجع يصلّح خانة في مرحلة بيراجعها من غير ما يرجّعها (الخانات البسيطة؛ الوصف نفسه بيرجع لصاحبه)
  const SIMPLE = ['text', 'area', 'list', 'url'];
  const fixBoxes = isItem && step.kind === 'review' && mineStep && st === 'open' ? step.after.map(id => J.stepById(cfg, id)).filter(s => s && J.isDone(doc, s.id) && s.fields.some(f => SIMPLE.includes(f.type))).map(s => {
    const fv = {};
    return h('details', { class: 'ret' }, h('summary', {}, `✏️ عدّل «${s.name}» بنفسك من غير ما ترجّعها`),
      s.fields.filter(f => SIMPLE.includes(f.type)).map(f => { const cur = J.getVal(doc, f.key); const val = Array.isArray(cur) ? cur.join('\n') : cur ?? '';
        const set = e => { fv[f.key] = f.type === 'list' ? e.target.value.split('\n').map(x => x.trim()).filter(Boolean) : e.target.value; };
        return h('label', { style: 'display:block' }, f.label, f.type === 'text' || f.type === 'url' ? h('input', { value: val, style: 'width:100%', onchange: set }) : h('textarea', { rows: f.type === 'list' ? 4 : 3, style: 'width:100%', onchange: set }, val)); }),
      h('button', { class: 'btn', onclick: async e => {
        e.target.disabled = true;
        try { await call(env, { act: 'step', kind, id: doc.id, step: step.id, op: 'fix', target: s.id, values: fv }); toast('✅ اتعدّل. كمّل المراجعة.'); box.close(); await env.reload?.(); env.redraw(); }
        catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; }
      } }, '💾 احفظ التعديل'));
  }) : null;
  const box = modal(h('div', { class: 'jr-form' },
    h('h3', {}, step.icon, ' ', step.name, st === 'done' ? ' ✓' : ''),
    head,
    ret && st !== 'done' ? h('div', { class: 'ret' }, '↩️ ', h('b', {}, 'رجعت لك: '), ret.note, h('div', { class: 'small muted' }, ret.byName || '', ' · ', fmt(ret.at))) : null,
    prevSummary,
    workNotes({ store: env.store, member: env.member, user: env.user, brand, module: 'products', ref: { id: doc.id, label: (isItem ? doc.sku : doc.code) + ' · ' + doc.name }, suggest: J.peopleOf(cfg, step.id) }),
    rulesList,
    step.checks ? kwBox : null,
    step.fields.map(fieldEl),
    step.checks ? prevBox : null,
    step.checks ? chkBox : null,
    !mineStep ? h('p', { class: 'muted small' }, 'المرحلة دي مش دورك؛ بتشوفها بس.') : st === 'waiting' && !who.isMgr ? h('p', { class: 'muted small' }, 'المرحلة دي لسه مستنية مراحل قبلها.') : st === 'done' && !who.isMgr ? h('p', { class: 'muted small' }, 'خلصت. لو محتاجة تعديل المراجع يرجّعها لك.') : null,
    fixBoxes,
    retBox,
    h('div', { class: 'bar' },
      editable && step.fields.length ? h('button', { class: 'btn', onclick: e => send('save', {}, e.target) }, '💾 احفظ') : null,
      editable && st !== 'done' ? h('button', { class: 'primary', onclick: e => send('done', {}, e.target) }, step.kind === 'approve' ? '✅ اعتمد (جاهز للرفع)' : step.kind === 'review' ? '✅ تمام، اتراجع' : '✅ خلصت') : null,
      h('button', { class: 'btn', onclick: () => box.close() }, 'إغلاق'))));
  if (step.checks) {
    const form = box.querySelector?.('.jr-form') || box;
    let tm = null;
    form.addEventListener('input', e => { if (e.target.matches('input,textarea')) { e.target.dispatchEvent(new Event('change')); clearTimeout(tm); tm = setTimeout(refresh, 120); } });
    refresh();
  }
  return box;
}
// معاينة الوصف من غير ما نحط HTML جاي من بيانات: نصوص بس بعناوين
function htmlPreview(html) {
  const d = new DOMParser().parseFromString(String(html || ''), 'text/html');
  return [...d.body.querySelectorAll('h1,h2,h3,h4,p,li')].slice(0, 60).map(n => /^H/.test(n.tagName) ? h('b', { style: 'display:block;margin-top:4px' }, n.textContent) : h('div', {}, n.textContent));
}

function imagesField(env, doc, editable, set, lab) {
  const { store, brand } = env;
  const imgs = [...(doc.images || [])];
  const box = h('div', {}), msg = h('small', { class: 'muted' });
  const draw = () => box.replaceChildren(lab, h('div', { class: 'prd-gal' }, imgs.map((u, i) => h('figure', { class: i === 0 ? 'main' : '' }, h('a', { href: u, target: '_blank', rel: 'noopener' }, thumb(u)),
    editable ? h('div', { class: 'acts' }, h('button', { disabled: i === 0, onclick: () => { [imgs[i - 1], imgs[i]] = [imgs[i], imgs[i - 1]]; set([...imgs]); draw(); } }, '→'),
      h('button', { onclick: () => { imgs.splice(i, 1); set([...imgs]); draw(); } }, '✖'),
      h('button', { disabled: i === imgs.length - 1, onclick: () => { [imgs[i + 1], imgs[i]] = [imgs[i], imgs[i + 1]]; set([...imgs]); draw(); } }, '←')) : null))),
    editable ? h('div', { class: 'bar' },
      h('button', { class: 'btn', onclick: async e => {
        e.target.disabled = true; msg.textContent = 'بيدوّر على فولدر المنتج…';
        try { const [r] = (await store.call('productImages', { brandId: brand.id, ids: [doc.id] })).results; if (r.error) throw new Error(r.error);
          const fresh = (await store.mdocs(brand.id, 'products', 'items')).find(x => x.id === doc.id) || {};
          imgs.splice(0, imgs.length, ...(fresh.images || [])); set([...imgs]); msg.textContent = r.count ? `✅ ${r.count} صورة` : 'مفيش فولدر صور باسم الكود لسه.'; draw(); }
        catch (err) { msg.textContent = '⚠️ ' + err.message; e.target.disabled = false; }
      } }, '📂 هات من الدرايف'),
      h('label', { class: 'btn', style: 'display:inline-block;margin:0;font-weight:normal;cursor:pointer' }, '⬆️ ارفع صور', h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, style: 'display:none', onchange: async e => {
        const files = [...e.target.files].slice(0, 10 - imgs.length);
        for (const [n, f] of files.entries()) {
          if (f.size > 7e6) { msg.textContent = `⚠️ ${f.name} أكبر من 7 ميجا`; continue; }
          msg.textContent = `بيرفع ${n + 1} من ${files.length}…`;
          try { const r = await store.call('productImageUpload', { brandId: brand.id, id: doc.id, fileName: f.name, data: await fileToB64(f) }); imgs.push(r.url); set([...imgs]); draw(); }
          catch (err) { msg.textContent = '⚠️ ' + err.message; return; }
        }
        msg.textContent = '✅ اترفعت على فولدر المنتج في الدرايف'; e.target.value = '';
      } })),
      doc.imagesFolder ? h('a', { href: doc.imagesFolder, target: '_blank', rel: 'noopener', class: 'small' }, '📁 فولدره') : null) : null,
    msg);
  draw();
  return box;
}

// ─────────── المتابعة ───────────
function boardView(env, cfg, who, allOpen) {
  const { state } = env;
  const steps = J.stepsOn(cfg, 'product');
  const list = state.items.filter(i => i.status === 'journey' && !i.deleted).sort((a, b) => String(J.since(a) || '').localeCompare(String(J.since(b) || '')));
  const recent = state.items.filter(i => i.journey && i.status !== 'journey' && !i.deleted && i.journey.doneAt && days(i.journey.doneAt) <= 14);
  // عدد اللي مستني عند كل مرحلة
  // وأقدم واحد واقف بقاله كام يوم (⚠️ لو عدّى حد البراند rules.staleDays)
  const stale = cfg.rules?.staleDays ?? 3;
  const waiting = steps.map(s => { const ts = allOpen.filter(t => t.kind === 'item' && t.step.id === s.id); return [s, ts.length, ts.reduce((m, t) => Math.max(m, days(t.since) || 0), 0)]; });
  const cell = (it, s) => {
    const stt = J.stepState(cfg, it, s), r = it.journey?.steps?.[s.id];
    const can = J.canStep(cfg, who, s.id) || who.isMgr;
    const txt = stt === 'done' ? '✅' : r?.returned ? '↩️' : stt === 'open' ? `⏳${days(J.since(it)) ? ' ' + days(J.since(it)) + 'ي' : ''}` : '·';
    return h('td', { class: 'c', title: stt === 'done' ? `${r?.byName || ''} ${fmt(r?.at)}` : r?.returned ? r.returned.note : '' },
      can && stt !== 'waiting' ? h('button', { class: 'link', onclick: () => stepDialog(env, cfg, who, 'item', it, s) }, txt) : txt);
  };
  return h('div', {},
    h('div', { class: 'chips', style: 'margin:6px 0' }, waiting.map(([s, n, d]) => h('span', { class: 'chip ' + (n ? 'open' : ''), style: n && d > stale ? 'border-color:#c0392b;color:#c0392b;font-weight:bold' : '', title: n && d > stale ? `واقف أكتر من ${stale} أيام` : '' }, `${s.icon} ${s.name}: ${n}` + (n && d ? ` · أقدمهم ${d} يوم` + (d > stale ? ' ⚠️' : '') : '')))),
    list.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'board' },
      h('thead', {}, h('tr', {}, h('th', {}, 'الكود'), h('th', {}, 'المنتج'), h('th', {}, 'الطلب'), steps.map(s => h('th', { title: s.name }, s.icon)), h('th', {}, 'عند مين'))),
      h('tbody', {}, list.map(it => h('tr', {},
        h('td', { dir: 'ltr' }, it.sku), h('td', {}, it.name), h('td', { class: 'small' }, it.journey?.req || ''),
        it.journey?.pending ? h('td', { colspan: steps.length, class: 'small muted' }, '⏳ مستني يبدأ (🚀 من التسعير)', J.canStep(cfg, who, 'pricing') ? h('button', { class: 'link', onclick: async () => { await call(env, { act: 'launch', id: it.id }); env.redraw(); } }, ' 🚀 ابدأ') : null) : steps.map(s => cell(it, s)),
        h('td', { class: 'small' }, J.whereIs(cfg, it).label)))))) : empty('مفيش منتجات في الرحلة دلوقتي.'),
    recent.length ? h('details', { style: 'margin-top:10px' }, h('summary', {}, `✅ خلصوا الرحلة آخر أسبوعين (${recent.length})`),
      h('ul', {}, recent.map(i => h('li', {}, h('b', { dir: 'ltr' }, i.sku), ' ', i.name, ' · ', fmt(i.journey.doneAt), ' · ', i.status === 'ready' ? '✅ جاهز للرفع' : '🟢 على المتجر')))) : null,
    h('p', { class: 'muted small' }, '✅ خلص · ⏳ دوره دلوقتي (بالأيام) · ↩️ رجع بملاحظة · مستني مرحلة قبله. المنتج بعد الاعتماد بيبقى «جاهز للرفع» في الكتالوج وبيترفع من هناك.'));
}

// ─────────── إعدادات الرحلة (مدير القسم) ───────────
// 📏 أرقام القواعد للبراند (اللي مايتكتبش بياخد القيمة الافتراضية)
const RULE_KEYS = [['seo.titleMin', 'عنوان السيو: أقل حروف'], ['seo.titleMax', 'عنوان السيو: أكتر حروف'], ['seo.descMin', 'وصف السيو: أقل حروف'], ['seo.descMax', 'وصف السيو: أكتر حروف'],
  ['seo.urlMax', 'الرابط: أكتر حروف'], ['seo.tagsMin', 'الوسوم: أقل عدد'], ['seo.tagsMax', 'الوسوم: أكتر عدد'], ['seo.altsMin', 'Alt: أقل عدد'], ['seo.altMax', 'Alt: أكتر حروف'],
  ['sentence.min', 'الجملة: أقل حروف'], ['sentence.max', 'الجملة: أكتر حروف'], ['sentence.keywords', 'الجملة: كام كلمة مفتاحية'], ['minLinks', 'الهيبرة: أقل عدد لينكات'], ['staleDays', 'تنبيه وتذكير التأخير: بعد كام يوم (0 = من غير تذكير)']];
function rulesCard(s, save) {
  const R = J.rulesOf(s);
  const get = k => k.split('.').reduce((o, x) => o?.[x], R);
  const put = (k, v) => { const ks = k.split('.'); s.rules ||= {}; let o = s.rules; for (const x of ks.slice(0, -1)) o = (o[x] ||= {}); if (v === '' || v == null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = +v; };
  return h('div', { class: 'card' }, h('h3', {}, '📏 قواعد الوصف والسيو'),
    h('p', { class: 'muted small' }, 'الأرقام دي بتظهر للفريق جوه فورم الوصف والسيو (العدّاد والتشيك)، و«خلصت» مابتشتغلش غير لما كله يبقى ✅.'),
    h('table', {}, h('tbody', {}, RULE_KEYS.map(([k, l]) => h('tr', {}, h('td', {}, l), h('td', {}, h('input', { type: 'number', min: 0, value: get(k), style: 'width:80px', onchange: e => put(k, e.target.value) })))))),
    h('label', { class: 'small', style: 'display:block;margin-top:8px' }, 'ختم آخر الوصف (اسم البراند أو جملة الضمان، فاضي = من غير ختم)',
      h('input', { type: 'text', value: s.design?.seal || '', style: 'width:100%', onchange: e => { s.design = { ...(s.design || {}), seal: e.target.value.trim() }; } })),
    h('button', { class: 'primary', onclick: e => save('عدّل قواعد الوصف والسيو', e.target) }, '💾 احفظ'));
}
// ملفات الدرايف للمنتجات اللي خلصت مراحلها قبل ما الملفات تتعمل (أو ملف ناقص منها)
// خصائص بتتسأل عند التسعير حسب القسم (زي الجنس للعطور)
function propsCard(s, save) {
  const txt = (s.props || []).map(p => [p.label, (p.options || []).join('،'), (p.cats || []).join('،'), p.required ? 'لازم' : ''].join('|').replace(/\|+$/, '')).join('\n');
  const parse = v => String(v).split('\n').map(l => l.split('|').map(x => x.trim())).filter(x => x[0]).map(([label, o, c, r]) => ({ label, options: (o || '').split(/[,،]/).map(x => x.trim()).filter(Boolean), cats: (c || '').split(/[,،]/).map(x => x.trim()).filter(Boolean), required: !!r }));
  return h('div', { class: 'card' }, h('h3', {}, '🏷️ خصائص المنتج عند التسعير'),
    h('p', { class: 'muted small' }, 'سطر لكل خاصية: «الاسم|الاختيارات|الأقسام|لازم». مثال: «الجنس|رجالي،نسائي،للجنسين|العطور،مخمريات|لازم». الأقسام فاضية = كل الأقسام، و«لازم» = «🚀 ابدأ» مايشتغلش من غيرها.'),
    h('textarea', { rows: 4, dir: 'auto', style: 'width:100%', onchange: e => { s.props = parse(e.target.value); } }, txt),
    h('button', { class: 'primary', onclick: e => save('عدّل خصائص المنتج عند التسعير', e.target) }, '💾 احفظ'));
}
function filesCard(env) {
  const { store, brand, state } = env;
  const due = () => state.items.filter(i => i.journey && !i.deleted).map(i => [i, J.driveFilesDue(i).filter(f => !i.journey.files?.[f.key] && !J.legacyFileLinks(i)[f.key])]).filter(([, f]) => f.length);
  const out = h('p', { class: 'muted small' });
  const n = due().length;
  return h('div', { class: 'card' }, h('h3', {}, '📁 ملفات الدرايف'),
    h('p', { class: 'muted small' }, 'بعد ما الوصف أو السيو أو الاعتماد يخلص، المنصة بتكتب ملف في فولدر المنتج على الدرايف لوحدها. الزرار ده للمنتجات اللي خلصت قبل كده أو ملفها ماتعملش. المنتجات المنقولة من النظام القديم ملفاتها القديمة موجودة ومش بتتعمل تاني.'),
    h('p', {}, n ? `${n} منتج ناقصه ملفات.` : '✅ كل المنتجات ملفاتها موجودة.'),
    n ? h('button', { class: 'btn', onclick: async e => {
      e.target.disabled = true; const list = due(); let ok = 0; const bad = [];
      for (const [k, [it]] of list.entries()) {
        out.textContent = `بيعمل ملفات ${it.sku} (${k + 1} من ${list.length})…`;
        try { await store.call('journeyAct', { brandId: brand.id, act: 'files', id: it.id }); ok++; } catch (err) { bad.push(`${it.sku}: ${err.message}`); if (bad.length >= 3) break; }
      }
      out.textContent = `✅ اتعمل ${ok} منتج` + (bad.length ? ` · ⚠️ ${bad.join(' · ')}` : '');
      if (ok) env.reload ? env.reload() : env.redraw();
    } }, '📁 اعمل الملفات الناقصة') : null, out);
}
function settingsView(env, cfg) {
  const { store, brand, state } = env;
  const s = structuredClone(state.journey || {});
  const steps = J.normalize(s).steps;
  s.people ||= {}; s.prefixes ||= {}; s.templates ||= {};
  const save = async (what, btn) => { btn && (btn.disabled = true); try { const { id, at, by, ...rest } = s; await store.setMdoc(brand.id, 'products', 'config', 'journey', rest); store.log('products', what, { brandId: brand.id }); toast('✅ اتحفظ'); env.redraw(); } catch (e) { toast('⚠️ ' + e.message); btn && (btn.disabled = false); } };
  const membersList = h('datalist', { id: 'jr-members' });
  store.members?.().then(ms => {
    const mine = ms.filter(m => hasRoleIn(m, brand));
    membersList.replaceChildren(...mine.map(m => h('option', { value: m.email }, m.name || m.email)));
    // الأسماء بتتحفظ مع الإعدادات عشان «عند مين» تظهر بالاسم للفريق كله (الفريق مايقدرش يقرا قايمة الأعضاء)
    s.names = Object.fromEntries(mine.filter(m => m.name).map(m => [m.email.toLowerCase(), m.name]));
  }).catch(() => {});
  const duty = d => h('tr', {}, h('td', {}, d.icon, ' ', d.name), h('td', {}, h('textarea', { rows: 1, dir: 'ltr', placeholder: 'إيميل، إيميل', style: 'width:100%;min-width:260px', onchange: e => { s.people[d.id] = e.target.value.split(/[\s,،]+/).map(x => x.trim().toLowerCase()).filter(x => x.includes('@')); } }, (s.people[d.id] || []).join(', '))));
  const kv = (obj, sep = '=') => Object.entries(obj || {}).map(([k, v]) => k + sep + v).join('\n');
  const parseKv = txt => Object.fromEntries(String(txt).split('\n').map(l => l.split('=')).filter(x => x.length >= 2 && x[0].trim() && x[1].trim()).map(([k, ...v]) => [k.trim(), v.join('=').trim()]));
  const tplText = Object.entries(s.templates).map(([c, t]) => `# ${c}\n` + t.map(x => `${x.n}|${x.label}${x.hint ? '|' + x.hint : ''}`).join('\n')).join('\n\n');
  const parseTpl = txt => { const out = {}; let cur = null; for (const l of String(txt).split('\n')) { const t = l.trim(); if (!t) continue; if (t.startsWith('#')) { cur = t.slice(1).trim(); out[cur] = []; continue; } if (!cur) continue; const [n, label, hint] = t.split('|').map(x => x?.trim()); if (n && label) out[cur].push({ n, label, ...(hint ? { hint } : {}) }); } return out; };
  const legacyOut = h('div', { class: 'small' });
  const sync = brand.modules?.products?.legacyV2?.sync === true;
  return h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:16px;align-items:start' }, membersList,
    h('div', { class: 'card' }, h('h3', {}, '👥 مين على كل مرحلة'),
      h('p', { class: 'muted small' }, 'اكتب إيميل الشخص (أو أكتر) قدام كل مرحلة. الفريق دوره في قسم المنتجات «مشاهد» ويكفي يبقى اسمه هنا عشان يشتغل على مرحلته. مدير القسم بيقدر على كل المراحل.'),
      h('table', {}, h('tbody', {}, [J.REQUEST_DUTY, ...steps].map(duty)), h('tfoot', {}, h('tr', {}, h('td', { colspan: 2 }, h('input', { list: 'jr-members', placeholder: '🔎 دوّر على إيميل عضو وانسخه', dir: 'ltr', style: 'width:100%' }))))),
      h('button', { class: 'primary', onclick: e => save('عدّل مين على مراحل رحلة المنتج', e.target) }, '💾 احفظ')),
    h('div', {},
      h('div', { class: 'card' }, h('h3', {}, '🔢 الأقسام وبادئات الأكواد'),
        h('p', { class: 'muted small' }, 'سطر لكل قسم: «القسم=البادئة» (زي «دهن العود=Dhn_»). المنتج الجديد بياخد أكبر رقم + 1. «*=Gen_» لأي قسم مش مكتوب.'),
        h('textarea', { rows: 6, dir: 'auto', style: 'width:100%', onchange: e => { s.prefixes = parseKv(e.target.value); s.categories = Object.keys(s.prefixes).filter(k => k !== '*'); } }, kv(s.prefixes)),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.requireCost !== false, onchange: e => { s.requireCost = e.target.checked; } }), ' التكلفة لازم قبل «🚀 ابدأ»'),
        h('button', { class: 'primary', onclick: e => save('عدّل بادئات أكواد المنتجات', e.target) }, '💾 احفظ')),
      h('div', { class: 'card' }, h('h3', {}, '✍️ قوالب الوصف لكل قسم'),
        h('p', { class: 'muted small' }, 'سطر «# القسم» وتحته أقسام الوصف: «رقم|العنوان|توضيح للكاتب (اختياري)». القسم اللي مالوش قالب بيتكتب وصفه في خانة واحدة.'),
        h('textarea', { rows: 10, dir: 'auto', style: 'width:100%', onchange: e => { s.templates = parseTpl(e.target.value); } }, tplText),
        h('button', { class: 'primary', onclick: e => save('عدّل قوالب الوصف', e.target) }, '💾 احفظ'))),
    rulesCard(s, save),
    propsCard(s, save),
    filesCard(env),
    h('div', { class: 'card' }, h('h3', {}, '📦 النقل من النظام القديم'),
      h('p', { class: 'muted small' }, 'بيقرا الطلبات والمنتجات من تطبيق المنتجات القديم (من غير ما يغيّر فيه حاجة) ويكتبها هنا بنفس المرحلة اللي كل منتج واقف فيها. المنتجات اللي اتبدأت هنا مابتتلمسش.'),
      h('div', { class: 'bar' },
        h('button', { class: 'btn', onclick: async e => { e.target.disabled = true; legacyOut.textContent = 'بيقرا…'; try { const r = await store.call('journeyLegacy', { brandId: brand.id, dryRun: true }); legacyOut.replaceChildren(stats(r)); } catch (err) { legacyOut.textContent = '⚠️ ' + err.message; } e.target.disabled = false; } }, '👀 شوف اللي هيتنقل'),
        h('button', { class: 'primary', onclick: async e => { if (!confirm('تنقل الطلبات والمنتجات من النظام القديم دلوقتي؟ (القديم مش هيتغير)')) return; e.target.disabled = true; legacyOut.textContent = 'بينقل… (ممكن ياخد دقيقة)'; try { const r = await store.call('journeyLegacy', { brandId: brand.id, dryRun: false }); legacyOut.replaceChildren(stats(r)); env.redraw(); } catch (err) { legacyOut.textContent = '⚠️ ' + err.message; e.target.disabled = false; } } }, '📥 انقل دلوقتي')),
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: sync, onchange: async e => { try { await store.call('journeyLegacy', { brandId: brand.id, sync: e.target.checked }); toast(e.target.checked ? '✅ المزامنة شغالة كل 15 دقيقة' : '⏸️ المزامنة وقفت'); } catch (err) { toast('⚠️ ' + err.message); e.target.checked = !e.target.checked; } } }),
        ' حدّث من القديم كل 15 دقيقة (لحد يوم التحويل)'),
      state.legacySync?.at ? h('p', { class: 'muted small' }, 'آخر نقل: ', fmt(state.legacySync.at), state.legacySync.error ? h('span', { class: 'neg' }, ' ⚠️ ' + state.legacySync.error) : '') : null,
      legacyOut));
}
const stats = r => h('ul', {}, [
  [`${r.stats.products} منتج`, `(${r.stats.inJourney} في الرحلة، منهم ${r.stats.pending} لسه مابدأش · ${r.stats.ready} خلص)`],
  [`${r.stats.requests} طلب`, ''], [`${r.stats.newInCatalog} منتج جديد على الكتالوج`, ''],
  r.stats.skippedMahal ? [`${r.stats.skippedMahal} اتساب`, 'لأنه اتبدأ في المنصة'] : null,
  r.config ? [`${r.config.prefixes} بادئة كود و${r.config.templates} قالب وصف`, ''] : null,
].filter(Boolean).map(([a, b]) => h('li', {}, h('b', {}, a), ' ', b)).concat(r.dryRun ? [h('li', { class: 'muted' }, 'دي معاينة؛ مفيش حاجة اتكتبت.')] : [h('li', {}, '✅ اتنقل.')]));

function modal(...children) {
  const inner = h('div', {}, ...children);
  const m = h('div', { class: 'prd-modal', onclick: e => { if (e.target === m) close(); } }, inner);
  const close = () => m.remove();
  document.body.append(m);
  m.close = close;
  return m;
}
