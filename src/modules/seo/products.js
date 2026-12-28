// «🛍️ المنتجات في جوجل»: كل منتج شغال في المتجر الأساسي قصاد أرقامه في جوجل، وناقصه إيه، ومتفهرس ولا لأ.
import { h, empty, dateShort } from '../../core/ui.js';
import { uiError } from '../../core/dialog.js';
import { editSeo, editsLog } from './edit-seo.js';
import { ui, n0, pos, call, loader, table, toWork, workIds, canEdit, forget, kpi, kpis, NOT_LINKED } from './parts.js';

const VIEWS = [['none', 'مش ظاهرين خالص'], ['seen', 'بيظهروا من غير نقر'], ['clicked', 'بيجيبوا نقرات'], ['issues', 'السيو ناقص'], ['all', 'الكل']];
const idx = x => !x ? h('span', { class: 'muted' }, 'مااتفحصش') : x.error ? h('span', { class: 'err' }, x.error)
  : h('span', {}, h('span', { class: 'pill ' + (x.verdict === 'PASS' ? 'green' : 'orange') }, x.verdict === 'PASS' ? 'متفهرس' : 'مش متفهرس'), x.verdict !== 'PASS' && x.coverage ? h('small', { class: 'muted' }, ' ' + x.coverage) : null, x.link ? h('a', { href: x.link, target: '_blank', rel: 'noopener', class: 'small' }, ' افتح الفحص') : null);

export function productsTab(ctx) {
  return loader(async fresh => {
    const [r, ids] = await Promise.all([call(ctx.store, ctx.brand.id, 'products', { fresh }), workIds(ctx)]);
    if (!r.linked || r.noGsc) return NOT_LINKED();
    if (r.noStore || !r.counts?.live) return empty(r.noStore ? 'البراند ده مالوش متجر سلة أو ووكومرس متربط.' : 'مفيش منتجات مسحوبة من المتجر لسه. اسحبها من قسم المنتجات الأول.');
    const c = r.counts, chips = h('div', { class: 'chips' }), box = h('div', {}), msg = h('span', { class: 'small muted' });
    const q = h('input', { type: 'search', placeholder: 'دوّر باسم المنتج أو الكود', value: ui.prodQ, oninput: () => { ui.prodQ = q.value; ui.prodN = 30; draw(); } });
    const rows = () => r.rows.filter(x => (ui.prod === 'all' || (ui.prod === 'issues' ? x.issues.length : x.state === ui.prod)) && (!ui.prodQ || `${x.name} ${x.sku}`.toLowerCase().includes(ui.prodQ.trim().toLowerCase())));
    const check = h('button', { class: 'btn', onclick: async () => {
      const list = rows().filter(x => !x.index).slice(0, 10);
      if (!list.length) { msg.textContent = 'كل اللي في القايمة دي اتفحصوا قبل كده.'; return; }
      check.disabled = true; msg.textContent = `بيسأل جوجل عن ${list.length} منتجات…`;
      try {
        const out = await ctx.store.call('seoSearch', { brandId: ctx.brand.id, part: 'inspect', refs: list.map(x => x.ref) });
        for (const x of list) x.index = out.results?.[x.ref] || x.index;
        const bad = list.filter(x => x.index && !x.index.error && x.index.verdict !== 'PASS').length, err = list.filter(x => x.index?.error).length;
        msg.textContent = `اتفحص ${list.length - err}: ${bad} مش متفهرسين${err ? ` · ${err} مانفعش فحصهم` : ''}.`;
        for (const d of [7, 28, 90]) if (d !== ui.days) forget(ctx.brand.id, 'products');
        draw();
      } catch (e) { msg.textContent = '⚠️ ' + e.message; }
      check.disabled = false;
    } }, '🔍 افحص فهرسة أول 10');
    const work = x => toWork(ctx, { type: 'product', key: 'p' + x.ref, group: 'منتجات محتاجة سيو', priority: x.state === 'none' ? 'high' : 'normal', title: x.name,
      detail: [x.state === 'none' ? `مش ظاهر في جوجل خالص من ${r.from}.` : `ظهر ${n0(x.impressions)} مرة وجاب ${n0(x.clicks)} نقرة.`, x.issues.length ? 'الناقص: ' + x.issues.join('، ') + '.' : '',
        x.index && !x.index.error && x.index.verdict !== 'PASS' ? `مش متفهرس (${x.index.coverage || 'من غير سبب'}): بعد التعديل افحص اللينك في سيرش كونسول واطلب فهرسة.` : ''].filter(Boolean).join('\n'), urls: [{ u: x.url, label: x.name }] }, ids);
    // بعد الحفظ: الصف بيتحدّث في مكانه، والعدّادات بتتظبط لما الأرقام تتحمّل تاني
    const saved = (ref, res) => {
      const x = r.rows.find(y => y.ref === String(ref));
      if (x) { x.seoTitle = res.values.title || null; x.seoDesc = res.values.desc || null; if (res.url) x.url = res.url; x.justSaved = true; x.issues = [...res.issues, ...x.issues.filter(i => !/سيو|^عنوان/.test(i))]; }
      forget(ctx.brand.id, 'products'); log.refresh(); draw();
    };
    const log = editsLog(ctx, saved);
    const edit = x => !canEdit(ctx.role) ? null : h('button', { class: 'btn small', onclick: async e => {
      const b = e.currentTarget, t = b.textContent; b.disabled = true; b.textContent = 'بيقرا من المتجر…';
      try { await editSeo(ctx, x, res => saved(x.ref, res)); } catch (err) { uiError(err.message); } finally { b.disabled = false; b.textContent = t; }
    } }, '✏️ عدّل السيو');
    const seoCell = x => h('div', { class: 'seo-now' }, x.seoTitle ? h('span', {}, x.seoTitle) : null,
      x.justSaved ? h('small', { class: 'pos' }, '✓ متحدّث على المتجر') : null,
      x.issues.length ? h('small', { class: 'warn-text' }, x.issues.join('، ')) : x.seoTitle && !x.justSaved ? '✅' : null);
    const draw = () => {
      const count = { none: c.none, seen: c.seen, clicked: c.clicked, issues: c.issues, all: c.live };
      chips.replaceChildren(...VIEWS.map(([k, l]) => h('button', { class: k === ui.prod ? 'on' : '', onclick: () => { ui.prod = k; ui.prodN = 30; draw(); } }, `${l} (${count[k]})`)));
      const list = rows();
      box.replaceChildren(table('', ['المنتج', 'النقرات', 'الظهور', 'الترتيب', 'السيو', 'الفهرسة', ''], list.slice(0, ui.prodN).map(x => [
        h('span', {}, h('a', { href: x.url, target: '_blank', rel: 'noopener' }, x.name), x.sku ? h('small', { class: 'muted' }, ' ' + x.sku) : null),
        n0(x.clicks), n0(x.impressions), pos(x.position), seoCell(x), idx(x.index), h('div', { class: 'seo-btns' }, edit(x), work(x))])) || empty('مفيش منتجات هنا.'));
      if (list.length > ui.prodN) box.append(h('button', { class: 'btn', onclick: () => { ui.prodN += 50; draw(); } }, `اعرض أكتر (${list.length - ui.prodN})`));
    };
    draw();
    const blind = [!r.sees.title && 'عنوان السيو', !r.sees.desc && 'وصف السيو'].filter(Boolean);
    return [
      h('p', { class: 'muted small' }, `المنتجات المتاحة للبيع بس${r.pulledAt ? ` (آخر سحب من المتجر ${dateShort(r.pulledAt)})` : ''} · أرقام جوجل من ${r.from} لـ ${r.to}`),
      kpis(kpi('منتج متاح للبيع', n0(c.live)), kpi('ظاهرين في جوجل', n0(c.live - c.none)), kpi('بيجيبوا نقرات', n0(c.clicked)), kpi('السيو بتاعهم ناقص', n0(c.issues))),
      blind.length ? h('p', { class: 'muted small' }, `المتجر مابيرجّعش ${blind.join(' و')}، فمش داخلين في «السيو ناقص».`) : null,
      chips, h('div', { class: 'row seo-tools' }, q, canEdit(ctx.role) ? check : null, msg), box, log.el];
  });
}
