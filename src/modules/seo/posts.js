// «📝 المقالات»: مقالات موقع ووردبريس بتتكتب وتتعدل وتتنشر من هنا (السيرفر: seoPosts). الجديد بينزل مسودة، والنشر بزرار لوحده.
import { h, empty, dateShort } from '../../core/ui.js';
import { uiConfirm, uiError, uiPrompt, uiAlert } from '../../core/dialog.js';
import { prepChatFile } from '../../core/store.js';
import { undoToast } from '../../core/undo.js';
import { counted } from './edit-seo.js';
import { bodyEditor } from './post-body.js';

const ST = { publish: ['منشور', 'green'], draft: ['مسودة', 'orange'], pending: ['مستني مراجعة', 'orange'], future: ['مجدول', 'orange'] };
const pill = s => h('span', { class: 'pill ' + (ST[s]?.[1] || '') }, ST[s]?.[0] || s);
const st = { q: '', show: 'all' };
export const hasPosts = brand => (brand.channels || []).some(c => c.type === 'woocommerce');
export const NOT_ON = () => h('div', { class: 'card' }, h('b', {}, 'الموقع مش متربط بالمنصة لسه.'), h('p', { class: 'muted' }, 'الربط مرة واحدة من مدير النظام: الإدارة ← جوجل (سيرش كونسول وأناليتكس) ← «اربط المقالات والأقسام».'));
const act = ({ store, brand }, data) => store.call('seoPosts', { brandId: brand.id, ...data });

export function postsTab(ctx) {
  const wrap = h('div', {}), show = (...x) => wrap.replaceChildren(...x.flat().filter(Boolean));
  const fail = e => show(h('p', { class: 'err' }, '⚠️ ' + e.message), h('button', { class: 'btn', onclick: list }, 'رجوع للمقالات'));
  async function list() {
    show(h('p', { class: 'muted' }, 'بيقرا المقالات من الموقع…'));
    let r; try { r = await act(ctx, { action: 'list' }); } catch (e) { return fail(e); }
    if (!r.linked) return show(NOT_ON());
    const box = h('div', {}), chips = h('div', { class: 'chips' }), q = h('input', { type: 'search', placeholder: 'دوّر باسم المقال', value: st.q, oninput: () => { st.q = q.value; draw(); } });
    const draw = () => {
      const pub = r.rows.filter(x => x.status === 'publish').length, all = [['all', `الكل (${r.rows.length})`], ['publish', `المنشور (${pub})`], ['draft', `المسودات (${r.rows.length - pub})`]];
      chips.replaceChildren(...all.map(([k, l]) => h('button', { class: k === st.show ? 'on' : '', onclick: () => { st.show = k; draw(); } }, l)));
      const rows = r.rows.filter(x => (st.show === 'all' || (x.status === 'publish') === (st.show === 'publish')) && x.title.toLowerCase().includes(st.q.trim().toLowerCase()));
      box.replaceChildren(rows.length ? h('div', { class: 'card seo-posts' }, rows.map(x => h('div', { class: 'seo-edit' }, h('div', {}, h('b', {}, x.title || 'من غير عنوان'), ' ', pill(x.status), h('small', { class: 'muted' }, ` آخر تعديل ${dateShort(x.modified + 'Z')}`)),
        h('div', { class: 'seo-btns' }, r.canEdit ? h('button', { class: 'btn small', onclick: () => open(x.id) }, '✏️ عدّل') : null, x.status === 'publish' ? h('a', { class: 'btn small', href: x.link, target: '_blank', rel: 'noopener' }, 'افتحه') : null)))) : empty('مفيش مقالات هنا.'));
    };
    draw();
    show(h('div', { class: 'row seo-tools' }, q, r.canEdit ? h('button', { class: 'btn primary', onclick: () => open(null) }, '➕ مقال جديد') : null), chips, box);
  }
  async function open(id) {
    show(h('p', { class: 'muted' }, 'بيفتح المقال…'));
    try { show(editor(ctx, await act(ctx, { action: 'get', ...(id ? { id } : {}) }), { list, open })); } catch (e) { fail(e); }
  }
  list();
  return wrap;
}

function editor(ctx, r, nav) {
  let p = r.post;
  const L = r.limits, live = () => p?.status === 'publish';
  const title = h('input', { value: p?.title || '', placeholder: 'عنوان المقال', dir: 'auto' }), slug = h('input', { value: p?.slug || '', dir: 'auto', placeholder: 'بيتكتب لوحده من العنوان' });
  const cat = h('select', {}, h('option', { value: '' }, 'اختار القسم'), r.cats.map(c => h('option', { value: c.id }, c.name))); cat.value = p?.categories?.[0] || '';
  const sT = counted('input', p?.seo?.title, L.titleMin, L.titleMax), sD = counted('textarea', p?.seo?.desc, L.descMin, L.descMax);
  const pickImage = () => new Promise(res => { const f = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' }); f.addEventListener('change', () => res(f.files[0] || null)); f.addEventListener('cancel', () => res(null)); f.click(); });
  const upload = async () => {
    const raw = await pickImage(); if (!raw) return null;
    const f = await prepChatFile(raw); // بتتصغّر لـ 1600 بكسل عشان الصفحة تفتح بسرعة
    if (f.size > 5e6) throw new Error('الصورة أكبر من 5 ميجا. صغّرها الأول.');
    const alt = await uiPrompt('وصف الصورة لجوجل؟ جملة قصيرة تقول الصورة فيها إيه.', title.value, { ok: 'ارفع' }); if (alt == null) return null;
    say('بيرفع الصورة…'); const x = await act(ctx, { action: 'image', name: f.name, type: f.type, alt, data: f.data }); say(''); return { ...x, alt };
  };
  const body = bodyEditor(p?.content || '', { upload });
  let media = p?.media || 0, image = p?.image || null;
  const cover = h('div', { class: 'seo-cover' }), msg = h('span', { class: 'small muted', role: 'status' }), say = t => { msg.textContent = t; };
  const drawCover = () => cover.replaceChildren(image ? h('img', { src: image, alt: '' }) : h('span', { class: 'muted small' }, media ? 'فيه صورة' : 'من غير صورة'),
    h('button', { class: 'btn small', onclick: async () => { try { const x = await upload(); if (x) { media = x.id; image = x.url; drawCover(); } } catch (e) { say(''); uiError(e.message); } } }, media ? 'غيّر الصورة' : 'ارفع صورة'));
  drawCover();
  const base = () => ({ title: p?.title || '', slug: p?.slug || '', cat: String(p?.categories?.[0] || ''), media: p?.media || 0, sT: p?.seo?.title || '', sD: p?.seo?.desc || '' });
  let was = base();
  const values = () => {
    const v = {};
    if (title.value.trim() !== was.title) v.title = title.value.trim();
    if (!live() && slug.value.trim() !== was.slug) v.slug = slug.value.trim();
    if (cat.value !== was.cat && cat.value) v.category = +cat.value;
    if (media !== was.media) v.media = media;
    if (body.changed()) v.content = body.html();
    if (r.canMeta && (sT.el.value.trim() !== was.sT || sD.el.value.trim() !== was.sD)) v.seo = { title: sT.el.value.trim(), desc: sD.el.value.trim() };
    return v;
  };
  const dirty = () => Object.keys(values()).length > 0;
  const btns = h('div', { class: 'row seo-savebar' });
  const busy = async (text, fn) => { for (const b of btns.querySelectorAll('button')) b.disabled = true; say(text); try { await fn(); } catch (e) { say(''); uiError(e.message); } for (const b of btns.querySelectorAll('button')) b.disabled = false; };
  const undo = async () => { await act(ctx, { action: 'undo', id: p.id }); await nav.open(p.id); };
  const save = (status, done) => busy('بيحفظ على الموقع…', async () => {
    const v = { ...values(), ...(status ? { status } : {}) };
    if (!p && !v.title) throw new Error('اكتب عنوان المقال.');
    if (!Object.keys(v).length) { say('مفيش تغيير يتحفظ.'); return; }
    const fresh = !p, x = await act(ctx, { action: 'save', ...(p ? { id: p.id, modified: p.modified } : {}), values: v });
    p = { ...p, ...x.post }; title.value = p.title; slug.value = p.slug; if (p.seo) { sT.set(p.seo.title); sD.set(p.seo.desc); }
    body.mark(); was = base(); drawBtns(); say(done);
    if (!fresh) undoToast(done, undo);
  });
  const drawBtns = () => {
    slug.disabled = live(); head.replaceChildren(h('button', { class: 'btn', onclick: async () => { if (!dirty() || await uiConfirm('تسيب المقال من غير حفظ؟ الكلام اللي غيّرته هيضيع.', { ok: 'سيبه', danger: true })) nav.list(); } }, '→ كل المقالات'), p ? pill(p.status) : pill('draft'), live() ? h('a', { class: 'btn small', href: p.link, target: '_blank', rel: 'noopener' }, 'افتحه') : '');
    btns.replaceChildren(...[
      h('button', { class: 'btn primary', onclick: () => save(null, live() ? 'اتحفظ على الموقع' : 'المسودة اتحفظت') }, live() ? 'احفظ على الموقع' : 'احفظ المسودة'),
      p && !live() ? h('button', { class: 'btn', onclick: async () => { if (await uiConfirm('تنشر المقال على الموقع؟ هيظهر للعملاء ولجوجل على طول.', { ok: 'انشر' })) save('publish', 'المقال اتنشر'); } }, '🚀 انشر') : null,
      live() ? h('button', { class: 'btn', onclick: async () => { if (await uiConfirm('ترجّع المقال مسودة؟ هيختفي من الموقع، ولينكه في جوجل هيدّي «غير موجود» لحد ما يتنشر تاني.', { ok: 'رجّعه مسودة' })) save('draft', 'المقال بقى مسودة'); } }, 'رجّعه مسودة') : null,
      p?.last ? h('button', { class: 'btn', onclick: async () => { if (await uiConfirm('ترجّع النسخة اللي قبل آخر حفظ؟ المقال كله هيرجع زي ما كان، على الموقع نفسه.', { ok: 'رجّعها' })) busy('بيرجّع…', undo); } }, '↩️ رجّع اللي قبل آخر حفظ') : null,
      p && !live() ? h('button', { class: 'btn', onclick: async () => { if (await uiConfirm('تنقل المسودة لسلة مهملات الموقع؟ بتفضل هناك 30 يوم وبعدها بتتمسح.', { ok: 'انقلها', danger: true })) busy('بينقل…', async () => { await act(ctx, { action: 'trash', id: p.id }); nav.list(); }); } }, '🗑️') : null, msg].filter(Boolean));
  };
  const head = h('div', { class: 'row seo-tools' }), F = (l, el, extra) => h('label', { class: 'field' }, h('span', { class: 'seo-lab' }, l, extra), el);
  drawBtns();
  return h('div', { class: 'seo-post' }, head,
    h('div', { class: 'card' }, F('العنوان', title), h('div', { class: 'field' }, h('span', {}, 'المقال'), body.el)),
    r.canMeta ? h('div', { class: 'card' }, h('h4', {}, 'شكله في جوجل'), F('العنوان في جوجل', sT.el, sT.count), F('الوصف في جوجل', sD.el, sD.count)) : null,
    h('div', { class: 'card seo-post-more' }, F('القسم', cat), F(live() ? 'رابط الصفحة (مابيتغيرش بعد النشر)' : 'رابط الصفحة', slug), h('div', { class: 'field' }, h('span', {}, 'صورة المقال'), cover)),
    btns);
}
