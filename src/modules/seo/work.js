// «🧹 شغل السيو»: بنود شغل جاية من مراجعة سيرش كونسول والـ AEO (الفهرسة، 404، الوسوم، المدونة).
// كل بند مستند في brands/<b>/m/seo/work/<id>: {group, title, detail, urls:[{u, label}], priority, order, status, note}
// اللي ليه دور غير «مشاهد» في القسم يعلّم البند خلص أو مش هيتعمل ويكتب ملاحظة. البنود بتتضاف من المراجعة، ومن زرار «نزّلها شغل» في الفرص والمنتجات، أو بإيد.
// track: {kind:'query'|'page', key, base} ← الرقم يوم الإضافة (على 28 يوم)، وبيتقارن برقمه دلوقتي.
import { h, empty } from '../../core/ui.js';
import { uiError } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { ui, call, n0, pos, path } from './parts.js';
import { bringBack, editWork, PR, takeOut } from './work-edit.js';

const ST = { open: ['مفتوح', 'gray'], done: ['خلص', 'green'], skip: ['مش هيتعمل', 'gray'] };

export async function workTab(ctx) {
  const { store, brand, role } = ctx;
  const canEdit = role && role !== 'viewer';
  const wrap = h('div', { class: 'seo-work' });
  let now = {};
  const draw = async () => {
    let items, gone;
    try { const all = await store.mdocs(brand.id, 'seo', 'work'); items = all.filter(i => !i.removed); gone = all.filter(i => i.removed); }
    catch (e) { wrap.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + e.message)); return; }
    if (!items.length && !gone.length) { wrap.replaceChildren(empty('مفيش بنود شغل سيو لسه. نزّلها من «💡 الفرص» أو «🛍️ المنتجات في جوجل»، أو ضيف واحد بإيدك.'), adder() || ''); return; }
    const count = s => items.filter(i => (i.status || 'open') === s).length;
    const bar = h('div', { class: 'chips' }, [['open', `مفتوح (${count('open')})`], ['done', `خلص (${count('done')})`], ['skip', `مش هيتعمل (${count('skip')})`], ['all', 'الكل'], ...(gone.length ? [['gone', `اتشالت (${gone.length})`]] : [])]
      .map(([k, l]) => h('button', { class: k === ui.show ? 'on' : '', onclick: () => { ui.show = k; draw(); } }, l)));
    if (ui.show === 'gone' && !gone.length) { ui.show = 'open'; return draw(); }
    if (ui.show === 'gone') return wrap.replaceChildren(bar, h('div', { class: 'card' }, gone.map(i => h('div', { class: 'row seo-gone' }, h('span', {}, i.title),
      canEdit ? h('button', { class: 'btn ghost', onclick: async () => { try { await bringBack(ctx, i.id); await draw(); } catch (e) { uiError(e.message); } } }, '↩️ رجّعها للشغل') : null))));
    const list = items.filter(i => ui.show === 'all' || (i.status || 'open') === ui.show)
      .sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || String(a.title).localeCompare(String(b.title)));
    const groups = [...new Set(list.map(i => i.group || 'عام'))];
    wrap.replaceChildren(bar, ...(list.length ? groups.map(g => h('div', { class: 'card' }, h('h4', {}, g),
      list.filter(i => (i.group || 'عام') === g).map(i => item(i)))) : [empty('مفيش بنود هنا.')]), adder() || '');
  };
  const adder = () => {
    if (!canEdit) return null;
    const t = h('input', { placeholder: 'المطلوب', style: 'flex:2;min-width:180px' }), u = h('input', { placeholder: 'لينك الصفحة (اختياري)', dir: 'ltr', style: 'flex:1;min-width:140px' });
    return h('div', { class: 'card' }, h('h4', {}, '➕ بند جديد'), h('div', { class: 'row' }, t, u, h('button', { class: 'btn', onclick: async () => {
      if (!t.value.trim()) return;
      const url = u.value.trim();
      try { await store.setMdoc(brand.id, 'seo', 'work', 'm' + Date.now().toString(36), { group: 'بنود مضافة', title: t.value.trim().slice(0, 200), urls: /^https?:\/\//.test(url) ? [{ u: url }] : [], priority: 'normal', order: 60, status: 'open', src: 'manual', addedAt: new Date().toISOString() }); await draw(); }
      catch (e) { uiError(e.message); }
    } }, 'ضيف')));
  };
  // قبل ← دلوقتي للبنود اللي ليها رقم (كلمة أو صفحة)
  const effect = i => {
    const b = i.track?.base, n = now[i.id];
    if (!b || !n) return null;
    const up = n.clicks > b.clicks || (n.clicks === b.clicks && n.position && b.position && n.position < b.position), same = n.clicks === b.clicks && n.position === b.position;
    return h('p', { class: 'small ' + (same ? 'muted' : up ? 'pos' : 'neg') }, `📏 يوم الإضافة: ${n0(b.clicks)} نقرة، ترتيب ${pos(b.position)} · آخر 28 يوم: ${n0(n.clicks)} نقرة، ترتيب ${pos(n.position)}`);
  };
  const item = i => {
    const st = i.status || 'open';
    const note = h('textarea', { rows: 2, placeholder: 'ملاحظة (اللي اتعمل أو ليه مش هيتعمل)', value: i.note || '' });
    const save = async status => {
      try { await store.setMdoc(brand.id, 'seo', 'work', i.id, { status, note: note.value.trim().slice(0, 1000) }); await draw();
        undoToast(`«${String(i.title).slice(0, 40)}» اتنقل لـ«${ST[status][0]}»`, async () => { await store.setMdoc(brand.id, 'seo', 'work', i.id, { status: st, note: i.note || '' }); await draw(); }); }
      catch (e) { uiError(e.message); }
    };
    return h('details', { class: 'rules-group', open: st === 'open' && i.priority === 'high' },
      h('summary', {}, h('span', { class: 'pill ' + ST[st][1] }, ST[st][0]), ' ', PR[i.priority] || '', ' ', h('b', {}, i.title)),
      i.detail ? h('p', { style: 'white-space:pre-line' }, i.detail) : null,
      effect(i),
      i.urls?.length ? h('ul', { class: 'small' }, i.urls.map(x => h('li', {}, h('a', { href: x.u, target: '_blank', rel: 'noopener' }, x.label || path(x.u))))) : null,
      i.note && st !== 'open' ? h('p', { class: 'muted small' }, '📝 ', i.note, i.by ? ` — ${i.by}` : '') : null,
      canEdit ? h('div', { class: 'row' }, note,
        st === 'open'
          ? [h('button', { class: 'btn', onclick: () => save('done') }, '✅ خلصت'), h('button', { class: 'btn ghost', onclick: () => save('skip') }, 'مش هيتعمل')]
          : h('button', { class: 'btn ghost', onclick: () => save('open') }, '↩️ رجّعه مفتوح'),
        h('button', { class: 'btn ghost', onclick: () => editWork(ctx, i.id, draw).catch(e => uiError(e.message)) }, '✏️ عدّل'),
        h('button', { class: 'btn ghost', onclick: () => takeOut(ctx, i.id, draw).catch(e => uiError(e.message)) }, '🗑️ شيلها من الشغل')) : null);
  };
  await draw();
  // الأرقام بتيجي بعد البنود عشان القايمة ماتستناش جوجل
  call(store, brand.id, 'track', { days: 28 }).then(r => { now = r.now || {}; if (Object.keys(now).length && !wrap.contains(document.activeElement)) draw(); }).catch(() => {});
  return wrap;
}
