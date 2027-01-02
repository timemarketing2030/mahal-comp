// «يومية المبيعات»: إجمالي كل يوم للفرع ولكل تطبيق توصيل، مكتوب بالإيد. الأرقام بتدخل في صافي الربح (addDaily في accounting.js).
// التطبيق اللي يتربط وطلباته تيجي لوحدها بيختفي من خانات الكتابة. البيانات والحسبة في shared/daily-model.js.
import { h, money, empty } from '../core/ui.js';
import { uiPrompt, uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { CONNECTORS } from '../connectors/index.js';
import { BRANCH, MAIN, SOURCES, TAX_PCT, pct, entryId, branchesOf, isDay, isLive, cleanEntry, daysOf, LIVE_SOURCES, liveEntries, withLive } from '../shared/daily-model.js';

const riyadh = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
const dayName = d => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d));
const srcLabel = s => s === BRANCH ? '🏪 مبيعات الفرع' : `${CONNECTORS[s]?.icon || ''} ${CONNECTORS[s]?.name || s}`;
const same = (a, b) => (a?.orders || 0) === (b?.orders || 0) && (a?.total || 0) === (b?.total || 0);
const own = name => name === MAIN.name ? '' : 'no-dialect'; // الاسم اللي كتبه صاحبه مايتترجمش
const ui = {}; // آخر يوم وفرع مفتوحين لكل براند

export async function render({ store, brand, role }) {
  const canEdit = ['cashier', 'manager'].includes(role), boss = role === 'manager', cur = brand.currency || 'SAR';
  const m = v => money(v, cur), tax = pct(brand.modules?.daysales?.taxPct, TAX_PCT);
  const at = ui[brand.id] ||= { date: riyadh(), branch: null };
  let cfg = await store.mdoc(brand.id, 'daysales', 'config', 'main') || {}, entries = [], orders = [], blind = false, turn = 0;
  const linked = LIVE_SOURCES.filter(s => isLive(brand, s)); // قنوات طلباتها بتيجي لوحدها
  const fed = (brand.channels || []).some(c => LIVE_SOURCES.includes(c.type) && (c.liveAt || c.status === 'live')); // جاله طلبات من ربط، حتى لو القناة موقوفة دلوقتي
  const root = h('div', { class: 'dsl' });
  const open = () => branchesOf(cfg).filter(b => !b.off);
  const load = async () => { const ym = at.date.slice(0, 7); entries = await store.mrange(brand.id, 'daysales', 'days', 'date', ym + '-01', ym + '-31');
    blind = false; orders = [];
    // الكاشير ممكن مايكونش مسموحله يشوف الطلبات، فالشهر بيظهر بالمكتوب بس
    if (fed) try { orders = await store.ordersSince(brand.id, new Date(Date.parse(ym + '-01') - 3 * 36e5).toISOString()); } catch { blind = true; } };
  const put = (source, v, date = at.date, branch = at.branch) => store.setMdoc(brand.id, 'daysales', 'days', entryId(date, branch, source),
    { date, branch, source, orders: v?.orders || 0, total: v?.total || 0, deleted: !v });
  const go = async date => { if (!isDay(date) || date > riyadh()) return draw(); const t = ++turn, ym = at.date.slice(0, 7); at.date = date; if (ym !== date.slice(0, 7)) await load(); if (t === turn) draw(); };
  const saveBranches = async branches => { await store.setMdoc(brand.id, 'daysales', 'config', 'main', { branches }); cfg = { ...cfg, branches }; draw(); };

  function form() {
    const old = s => entries.find(e => e.date === at.date && e.branch === at.branch && e.source === s && !e.deleted);
    const auto = linked, rows = SOURCES.filter(s => !auto.includes(s) || old(s)), box = {};
    const msg = h('p', { class: 'small', role: 'status' }), sum = h('b');
    const read = () => Object.fromEntries(rows.map(s => { try { return [s, cleanEntry({ orders: box[s].orders.value, total: box[s].total.value })]; } catch (e) { throw new Error(`${srcLabel(s)}: ${e.message}`); } }));
    const total = () => { try { msg.textContent = ''; const v = Object.values(read()).filter(Boolean); sum.textContent = m(v.reduce((a, x) => a + x.total, 0)); } catch { sum.textContent = '—'; } };
    const cell = (s, k, label) => box[s][k] = h('input', { inputmode: k === 'orders' ? 'numeric' : 'decimal', dir: 'ltr', autocomplete: 'off', value: old(s)?.[k] || '', disabled: !canEdit, placeholder: '0', 'aria-label': `${srcLabel(s)}: ${label}`, oninput: total });
    const list = rows.map(s => { box[s] = {}; return h('div', { class: 'dsl-row' }, h('b', {}, srcLabel(s)), h('label', {}, h('small', { class: 'muted' }, 'الطلبات'), cell(s, 'orders', 'الطلبات')), h('label', {}, h('small', { class: 'muted' }, 'الإجمالي'), cell(s, 'total', 'الإجمالي'))); });
    const btn = h('button', { type: 'button', class: 'primary', onclick: async () => {
      let v; try { v = read(); } catch (e) { msg.textContent = '⚠️ ' + e.message; msg.className = 'small err'; return; }
      const date = at.date, branch = at.branch, before = Object.fromEntries(rows.map(s => [s, old(s)])), diff = rows.filter(s => !same(before[s], v[s]));
      if (!diff.length) { msg.textContent = 'مفيش حاجة اتغيّرت.'; msg.className = 'small muted'; return; }
      btn.disabled = true;
      try {
        for (const s of diff) await put(s, v[s], date, branch);
        store.log('daysales', `كتب مبيعات يوم ${date}`, { brandId: brand.id });
        await load(); draw();
        undoToast('✅ اتحفظت مبيعات اليوم', async () => { for (const s of diff) await put(s, before[s], date, branch); await load(); draw(); });
      } catch (e) { btn.disabled = false; uiError(e.message); }
    } }, 'احفظ اليوم');
    total();
    return h('section', { class: 'card' },
      h('div', { class: 'dsl-top' }, h('h3', {}, dayName(at.date)), h('input', { type: 'date', value: at.date, max: riyadh(), 'aria-label': 'اليوم', onchange: e => go(e.target.value) })),
      open().length > 1 ? h('div', { class: 'tabs' }, open().map(b => h('button', { type: 'button', class: own(b.name) + (b.id === at.branch ? ' on' : ''), onclick: () => { at.branch = b.id; draw(); } }, b.name))) : null,
      list,
      auto.length ? h('p', { class: 'muted small' }, `🔗 ${auto.map(srcLabel).join('، ')}: الطلبات بتيجي لوحدها من الربط.`) : null,
      h('p', { class: 'dsl-sum' }, 'مجموع اليوم: ', sum), canEdit ? btn : null, msg,
      h('p', { class: 'muted small' }, tax ? `اكتب الإجمالي شامل الضريبة (${tax}%) وقبل عمولة التطبيق.` : 'اكتب الإجمالي قبل عمولة التطبيق.'));
  }

  function month() {
    const many = branchesOf(cfg).length > 1, all = withLive(entries, liveEntries(cfg, orders, at.date.slice(0, 7))), days = daysOf(all), t = days.reduce((a, d) => ({ orders: a.orders + d.orders, total: a.total + d.total }), { orders: 0, total: 0 });
    const per = (key, label) => { const by = {}; for (const e of all) if (!e.deleted) by[e[key] ?? ''] = (by[e[key] ?? ''] || 0) + (+e.total || 0);
      return Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => h('li', {}, label(k), h('b', {}, m(v)))); };
    const kpi = (label, v) => h('div', { class: 'kpi' }, h('b', {}, v), h('span', {}, label));
    const name = id => { if (!id) return 'طلبات فرعها مش متحدد'; const n = branchesOf(cfg).find(b => b.id === id)?.name || id; return h('span', { class: own(n) }, n); };
    return h('section', { class: 'card' }, h('h3', {}, new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(at.date))),
      h('div', { class: 'kpis' }, kpi('المبيعات', m(t.total)), kpi('الطلبات', t.orders), kpi('متوسط الطلب', t.orders ? m(t.total / t.orders) : '—')),
      blind ? h('p', { class: 'muted small' }, 'الأرقام دي من غير الطلبات اللي بتيجي لوحدها من الربط.') : null,
      days.length ? [h('div', { class: 'dsl-by' }, h('div', {}, h('h4', {}, 'حسب المصدر'), h('ul', { class: 'list' }, per('source', srcLabel))), many ? h('div', {}, h('h4', {}, 'حسب الفرع'), h('ul', { class: 'list' }, per('branch', name))) : null),
        h('h4', {}, 'يوم بيوم'),
        h('ul', { class: 'list dsl-days' }, days.map(d => h('li', {}, h('button', { type: 'button', class: 'link', onclick: () => go(d.date).then(() => root.scrollIntoView({ behavior: 'smooth' })) }, dayName(d.date)),
          h('span', {}, h('b', {}, m(d.total)), h('small', { class: 'muted' }, `${d.orders} طلب`)))))] : empty('لسه مفيش مبيعات في الشهر ده.'));
  }

  function branches() {
    const list = branchesOf(cfg);
    const set = (b, patch) => saveBranches(list.map(x => x.id === b.id ? { ...x, ...patch } : x));
    const run = f => async () => { try { await f(); } catch (e) { uiError(e.message); } };
    const run2 = f => async e => { try { await f(e); } catch (x) { uiError(x.message); } };
    const ask = (title, def, self) => uiPrompt(title, def, { ok: 'احفظ', check: v => !v ? 'اكتب اسم الفرع.' : list.some(x => x.id !== self && x.name === v) ? 'فيه فرع بنفس الاسم.' : null }).then(v => v?.trim().slice(0, 40));
    // أكتر من فرع ومعاهم ربط مباشر: رقم كل فرع عند القناة، عشان كل طلب يتحسب على فرعه
    const chans = list.length > 1 ? linked : [], codes = b => chans.length ? h('div', { class: 'dsl-codes' }, chans.map(s => h('label', {}, h('small', { class: 'muted' }, srcLabel(s)),
      h('input', { dir: 'auto', autocomplete: 'off', class: 'no-dialect', value: b.codes?.[s] || '', placeholder: 'رقم الفرع أو اسمه', onchange: run2(async e => { await set(b, { codes: { ...b.codes, [s]: e.target.value.trim().slice(0, 60) } }); }) })))) : null;
    return h('section', { class: 'card' }, h('h3', {}, 'الفروع'),
      chans.length ? h('p', { class: 'muted small' }, 'اكتب رقم كل فرع زي ما هو عند التطبيق أو الموقع، عشان كل طلب ييجي لوحده يتحسب على فرعه.') : null,
      h('ul', { class: 'list' }, list.map(b => h('li', {}, h('span', {}, h('span', { class: own(b.name) }, b.name), b.off ? h('span', { class: 'pill gray' }, 'موقوف') : null), h('span', { class: 'chips' },
        h('button', { type: 'button', class: 'link', onclick: run(async () => { const n = await ask('اسم الفرع', b.name, b.id); if (n) await set(b, { name: n }); }) }, 'غيّر الاسم'),
        b.off || open().length > 1 ? h('button', { type: 'button', class: 'link', onclick: run(async () => { await set(b, { off: !b.off }); undoToast(b.off ? 'الفرع اشتغل' : 'الفرع اتوقف، وأرقامه القديمة محفوظة', () => set(b, { off: !!b.off })); }) }, b.off ? 'شغّله' : 'وقّفه') : null), codes(b)))),
      h('button', { type: 'button', class: 'btn', onclick: run(async () => { const n = await ask('اسم الفرع الجديد', ''); if (n) await saveBranches([...list, { id: 'b' + Date.now().toString(36), name: n }]); }) }, '+ ضيف فرع'));
  }

  function draw() {
    if (!open().some(b => b.id === at.branch)) at.branch = open()[0]?.id || branchesOf(cfg)[0].id;
    root.replaceChildren(form(), month(), ...(boss ? [branches()] : []));
  }
  await load(); draw();
  return root;
}
