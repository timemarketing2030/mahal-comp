// «اختار من المكتبة» للكامبين: فيديوهات وصور المكتبة (الاستوديو والمرفوع عام والبلوجرز لمن له دور فيه)، والمختار بيرجع لفورم القطعة.
import { h, empty } from '../../core/ui.js';
import { roleIn } from '../../core/permissions.js';
import { mediaItems, sheetRows, day } from './plan-model.js';
import { libraryItems } from './library-model.js';
import { filePic, openFile } from './work.js';
import { fileView } from './work-model.js';
import { ratioOf, RATIOS } from '../../shared/camp-sizes.js';

async function items(ctx, R, ideas) {
  const { store, brand } = ctx, see = brand.modules?.influencers?.enabled && roleIn(ctx.member, brand.id, 'influencers'), inf = c => see ? store.mdocs(brand.id, 'influencers', c).catch(() => []) : [];
  const [lib, own, media, people] = await Promise.all([R.list('rows', R.F.where('s', '==', 'مكتبة الميديا')).catch(() => []), store.mdocs(brand.id, 'content', 'media').catch(() => []), inf('media'), inf('people')]);
  return libraryItems(mediaItems([...own.map(d => ({ ...d, own: true })), ...sheetRows(lib)], ideas), ideas, media, people).filter(i => i.kind !== 'file' && /^https:\/\//.test(String(i.url || '')));
}
// مقاس الملف من صورته المصغّرة (بنفس نسبته)، لو مش متسجّل
const ratioFrom = it => it.ratio || ratioOf(+it.w, +it.h) || new Promise(ok => { const src = fileView({ ...it, file_id: it.file_id || '' }).thumb; if (!src) return ok(''); const i = new Image(), t = setTimeout(() => ok(''), 6000); i.onload = () => { clearTimeout(t); ok(ratioOf(i.naturalWidth, i.naturalHeight)); }; i.onerror = () => { clearTimeout(t); ok(''); }; i.src = src; });

export function pickFromLibrary(ctx, R, ideas, done) {
  const q = h('input', { placeholder: '🔍 دوّر بالاسم أو المنتج', oninput: () => { shown = 24; draw(); } }), tabs = h('div', { class: 'sec-subs' }), grid = h('div', { class: 'md-grid' }, h('div', { class: 'loading' }, 'بيحمّل المكتبة…')), more = h('div', { style: 'text-align:center;margin-top:10px' });
  const d = h('dialog', { class: 'sw-dlg cm-pick' }), close = () => { d.close(); d.remove(); }; let all = [], kind = 'video', shown = 24;
  const card = it => { const pic = h('div', { role: 'button', tabindex: 0, class: 'md-thumb wk-plain', 'aria-label': 'شغّل الملف', onclick: e => openFile(it, e.currentTarget), onkeydown: e => { if (e.target === e.currentTarget && e.key === 'Enter') openFile(it, e.currentTarget); } }, filePic(it, ctx.brand.id));
    return h('div', { class: 'md-card' }, pic, h('b', { class: 'small no-dialect', dir: 'auto' }, String(it.title || it.name || '').slice(0, 60)), h('div', { class: 'small muted' }, [it.sub === 'raw' ? 'خام' : 'نهائي', it.ratio && RATIOS[it.ratio] ? RATIOS[it.ratio].name : '', day(it.at)].filter(Boolean).join(' · ')),
      h('button', { type: 'button', class: 'btn small primary', onclick: async e => { e.currentTarget.disabled = true; const v = fileView({ ...it, file_id: it.file_id || '' }); done({ file_id: String(it.file_id || ''), name: String(it.title || it.name || ''), mime: it.mime || (it.kind === 'video' ? 'video/mp4' : 'image/jpeg'), size: it.size || 0, url: it.url, thumb: v.thumb || '', view: it.view || '', ratio: await ratioFrom(it), kind: it.kind, product: it.product || '' }, it); close(); } }, 'اختاره')); };
  const draw = () => {
    const t = q.value.trim().toLowerCase(), l = all.filter(i => i.kind === kind && (!t || [i.name, i.title, i.product, i.note, i.person, i.idea_id].join(' ').toLowerCase().includes(t)));
    tabs.replaceChildren(...[['video', 'فيديوهات'], ['image', 'صور وتصاميم']].map(([k, n]) => h('button', { type: 'button', class: 'sec-b' + (k === kind ? ' on' : ''), onclick: () => { kind = k; shown = 24; draw(); } }, `${n} (${all.filter(i => i.kind === k).length})`)));
    grid.replaceChildren(...(l.length ? l.slice(0, shown).map(card) : [empty(t ? 'مفيش حاجة بالاسم ده في المكتبة.' : 'لسه مفيش ملفات من النوع ده في المكتبة.')]));
    more.replaceChildren(...(l.length > shown ? [h('button', { type: 'button', class: 'btn', onclick: () => { shown += 24; draw(); } }, `اعرض كمان (${l.length - shown})`)] : []));
  };
  d.append(h('div', { style: 'text-align:end' }, h('button', { class: 'btn small', onclick: close }, 'إغلاق ✕')), h('b', {}, '📚 اختار من المكتبة'), q, tabs, grid, more); document.body.append(d); d.showModal();
  items(ctx, R, ideas).then(l => { all = l; if (!l.some(i => i.kind === 'video') && l.length) kind = 'image'; draw(); }).catch(e => grid.replaceChildren(h('p', { class: 'err' }, '⚠️ المكتبة مافتحتش: ', e.message)));
}
