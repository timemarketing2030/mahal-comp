// «🗂️ الأقسام»: الكلام اللي فوق منتجات القسم وعنوانه ووصفه في جوجل، على موقع ووردبريس نفسه (السيرفر: seoPosts).
import { siteCall } from './site-call.js';
import { h, empty } from '../../core/ui.js';
import { uiConfirm, uiError } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { counted } from './edit-seo.js';
import { bodyEditor } from './post-body.js';
import { NOT_ON } from './posts.js';

const act = ({ store, brand }, data) => siteCall(store, 'seoPosts', { brandId: brand.id, ...data });

export function catsTab(ctx) {
  const wrap = h('div', {}), show = (...x) => wrap.replaceChildren(...x.flat().filter(Boolean));
  const fail = e => show(h('p', { class: 'err' }, '⚠️ ' + e.message), h('button', { class: 'btn', onclick: list }, 'رجوع للأقسام'));
  async function list() {
    show(h('p', { class: 'muted' }, 'بيقرا الأقسام من الموقع…'));
    let r; try { r = await act(ctx, { action: 'cats' }); } catch (e) { return fail(e); }
    if (!r.linked) return show(NOT_ON());
    const rows = r.rows.sort((a, b) => b.count - a.count);
    show(h('p', { class: 'muted small' }, 'الأقسام اللي فيها منتجات أكتر فوق. كلام القسم بيساعد جوجل يفهم الصفحة.'), rows.length ? h('div', { class: 'card seo-posts' }, rows.map(x => h('div', { class: 'seo-edit' },
      h('div', {}, h('b', {}, x.name), h('small', { class: 'muted' }, ` ${x.count} منتج · `), x.words ? h('small', { class: 'muted' }, `${x.words} كلمة`) : h('small', { class: 'warn-text' }, 'من غير كلام')),
      h('div', { class: 'seo-btns' }, r.canEdit ? h('button', { class: 'btn small', onclick: () => open(x.id) }, '✏️ عدّل') : null, h('a', { class: 'btn small', href: x.link, target: '_blank', rel: 'noopener' }, 'افتحه'))))) : empty('مفيش أقسام على الموقع.'));
  }
  async function open(id) {
    show(h('p', { class: 'muted' }, 'بيفتح القسم…'));
    try { show(editor(await act(ctx, { action: 'cat', id }))); } catch (e) { fail(e); }
  }
  function editor({ cat: c, canMeta, limits: L }) {
    const sT = counted('input', c.seo?.title, L.titleMin, L.titleMax), sD = counted('textarea', c.seo?.desc, L.descMin, L.descMax), body = bodyEditor(c.content, {});
    const msg = h('span', { class: 'small muted', role: 'status' }), say = t => { msg.textContent = t; }, val = x => x.el.value.trim();
    const values = () => ({ ...(body.changed() ? { content: body.html() } : {}), ...(canMeta && (val(sT) !== (c.seo.title || '') || val(sD) !== (c.seo.desc || '')) ? { seo: { title: val(sT), desc: val(sD) } } : {}) });
    const undo = async () => { await act(ctx, { action: 'catUndo', id: c.id }); await open(c.id); };
    const run = (text, fn) => async () => { const bs = bar.querySelectorAll('button'); bs.forEach(b => { b.disabled = true; }); say(text); try { await fn(); } catch (e) { say(''); uiError(e.message); } bs.forEach(b => { b.disabled = false; }); };
    const bar = h('div', { class: 'row seo-savebar' },
      h('button', { class: 'btn primary', onclick: run('بيحفظ على الموقع…', async () => {
        const v = values(); if (!Object.keys(v).length) { say('مفيش تغيير يتحفظ.'); return; }
        await act(ctx, { action: 'catSave', id: c.id, was: c.content, values: v }); await open(c.id); undoToast('القسم اتحفظ على الموقع', undo);
      }) }, 'احفظ على الموقع'),
      c.last ? h('button', { class: 'btn', onclick: async () => { if (await uiConfirm('ترجّع القسم زي ما كان قبل آخر حفظ؟ الكلام والسيو هيرجعوا على الموقع نفسه.', { ok: 'رجّعه' })) run('بيرجّع…', undo)(); } }, '↩️ رجّع اللي قبل آخر حفظ') : null, msg);
    return h('div', { class: 'seo-post' }, h('div', { class: 'row seo-tools' }, h('button', { class: 'btn', onclick: async () => { if (!Object.keys(values()).length || await uiConfirm('تسيب القسم من غير حفظ؟ الكلام اللي غيّرته هيضيع.', { ok: 'سيبه', danger: true })) list(); } }, '→ كل الأقسام'), h('b', {}, c.name), h('a', { class: 'btn small', href: c.link, target: '_blank', rel: 'noopener' }, 'افتحه')),
      canMeta ? h('div', { class: 'card' }, h('h4', {}, 'شكله في جوجل'), h('label', { class: 'field' }, h('span', { class: 'seo-lab' }, 'العنوان في جوجل', sT.count), sT.el), h('label', { class: 'field' }, h('span', { class: 'seo-lab' }, 'الوصف في جوجل', sD.count), sD.el)) : null,
      h('div', { class: 'card' }, h('div', { class: 'field' }, h('span', {}, 'كلام القسم'), body.el)), bar);
  }
  list();
  return wrap;
}
