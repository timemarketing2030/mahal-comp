// «✏️ عدّل السيو»: عنوان ووصف المنتج في جوجل، بيتقروا من المتجر دلوقتي وبيتحفظوا عليه على طول.
// الترجيع: شريط «تراجع» بعد الحفظ، و«آخر التعديلات» تحت الجدول مكان ثابت.
import { siteCall } from './site-call.js';
import { h, dateShort } from '../../core/ui.js';
import { uiSheet, uiConfirm, uiError, uiAlert } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';

const len = s => s.trim().replace(/\s+/g, ' ').length;
const act = ({ store, brand }, data) => siteCall(store, 'seoEdit', { brandId: brand.id, ...data });

// خانة ومعاها عدّاد حروف بيقول تزوّد كام أو تختصر كام
export function counted(tag, v, lo, hi, cls = '') {
  const el = h(tag, { class: cls, dir: 'auto', ...(tag === 'textarea' ? { rows: 4 } : { autocomplete: 'off' }) }), count = h('span', { class: 'seo-cnt' });
  const draw = () => { const n = len(el.value); count.textContent = !n ? `من ${lo} لـ ${hi} حرف` : n < lo ? `${n} حرف، زوّد ${lo - n}` : n > hi ? `${n} حرف، اختصر ${n - hi}` : `✓ ${n} حرف`; count.className = 'seo-cnt' + (!n ? '' : n < lo || n > hi ? ' bad' : ' good'); };
  const set = x => { el.value = x || ''; draw(); };
  el.addEventListener('input', draw); set(v);
  return { el, count, set };
}
function form(cur, L) {
  const t = counted('input', cur.values.title, L.titleMin, L.titleMax, 'mdlg-in'), d = counted('textarea', cur.values.desc, L.descMin, L.descMax, 'mdlg-in');
  const slug = h('input', { class: 'mdlg-in', dir: 'auto', autocomplete: 'off', value: cur.values.slug || '' }), imgs = cur.images || [];
  const alts = imgs.map(i => [i.id, h('input', { class: 'mdlg-in', dir: 'auto', autocomplete: 'off', placeholder: 'الصورة فيها إيه؟', value: cur.values.alts?.[i.id] || '' }), i.src]);
  return { values: () => ({ title: t.el.value.trim(), desc: d.el.value.trim(), slug: slug.value.trim() || cur.values.slug || '', ...(alts.length ? { alts: Object.fromEntries(alts.map(([id, el]) => [id, el.value.trim()])) } : {}) }),
    el: h('div', { class: 'mdlg-form seo-form', tabindex: '-1' },
      h('label', {}, h('span', { class: 'seo-lab' }, 'العنوان في جوجل', t.count), t.el), h('label', {}, h('span', { class: 'seo-lab' }, 'الوصف في جوجل', d.count), d.el),
      h('details', {}, h('summary', {}, 'رابط الصفحة'), slug, h('small', { class: 'muted' }, 'سيبه زي ما هو لو المنتج ظاهر في جوجل. تغييره ممكن ينزّل ترتيبه فترة.')),
      alts.length ? h('details', {}, h('summary', {}, `وصف الصور (${alts.filter(([, el]) => el.value).length} من ${alts.length} مكتوب)`), alts.map(([, el, src]) => h('label', { class: 'seo-alt' }, h('img', { src, alt: '', loading: 'lazy' }), el))) : null) };
}

// onSaved(رد السيرفر: values و issues): الشاشة بتحدّث الصف
export async function editSeo(ctx, row, onSaved) {
  const cur = await act(ctx, { action: 'get', ref: row.ref }), f = form(cur, cur.limits);
  const saved = await uiSheet(cur.name || row.name, { ok: 'احفظ على المتجر', field: f.el, onOk: async b => {
    const values = f.values();
    const txt = b.textContent; b.disabled = true; b.textContent = 'بيحفظ على المتجر…';
    try { return { value: await act(ctx, { action: 'save', ref: row.ref, values, before: cur.values }) }; }
    catch (e) { return { error: e.message }; } finally { b.disabled = false; b.textContent = txt; }
  } });
  if (!saved) return;
  onSaved(saved);
  if (saved.same) { uiAlert('مفيش تغيير. اللي مكتوب هو اللي على المتجر فعلًا.'); return; }
  undoToast('السيو اتحفظ على المتجر', async () => { onSaved(await act(ctx, { action: 'undo', id: saved.id })); });
}

const what = x => [x.before?.slug !== x.after?.slug && 'رابط الصفحة', JSON.stringify(x.before?.alts || {}) !== JSON.stringify(x.after?.alts || {}) && 'وصف الصور'].filter(Boolean).join(' و');
export function editsLog(ctx, onUndo) {
  const list = h('div', {}), box = h('details', { class: 'card seo-edits' }, h('summary', {}, '🕘 آخر تعديلات السيو'), list);
  let run = 0;
  const load = async () => {
    const me = ++run; let all;
    try { all = await ctx.store.mdocs(ctx.brand.id, 'seo', 'edits'); } catch (e) { list.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + e.message)); return; }
    if (me !== run) return;
    all.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    // الترجيع لآخر تعديل على المنتج بس؛ اللي قبله اتكتب فوقه
    const last = new Set(); for (const x of all) if (!x.undone && ![...last].some(i => all.find(y => y.id === i).ref === x.ref)) last.add(x.id);
    list.replaceChildren(...(all.length ? all.slice(0, 30).map(x => h('div', { class: 'seo-edit' }, h('div', {}, h('b', {}, x.name || x.ref), h('small', { class: 'muted' }, ` ${x.byName || ''} · ${dateShort(x.at)}`),
      h('p', { class: 'small' }, h('span', { class: 'muted' }, 'قبل: '), x.before?.title || 'من غير عنوان', h('br', {}), h('span', { class: 'muted' }, 'بعد: '), x.after?.title || 'من غير عنوان', what(x) ? h('small', { class: 'muted' }, ` · ${what(x)}`) : null)),
      x.undone ? h('span', { class: 'pill' }, 'اترجّع') : last.has(x.id) ? h('button', { class: 'btn small', onclick: async e => {
        const b = e.currentTarget;
        if (!await uiConfirm(`ترجّع السيو القديم على المتجر؟\nالعنوان والوصف ورابط الصفحة ووصف الصور هيرجعوا زي ما كانوا قبل التعديل ده.`, { ok: 'رجّع القديم' })) return;
        b.disabled = true;
        try { const r = await act(ctx, { action: 'undo', id: x.id }); onUndo(x.ref, r); await load(); } catch (err) { b.disabled = false; uiError(err.message); }
      } }, '↩️ رجّع القديم') : null)) : [h('p', { class: 'muted' }, 'لسه مفيش تعديلات من هنا.')]));
  };
  box.addEventListener('toggle', () => { if (box.open) load(); });
  return { el: box, refresh: () => { if (box.open) load(); } };
}
