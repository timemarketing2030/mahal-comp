// «📝 المقالات»: مقالات موقع ووردبريس بتتكتب وتتعدل وتتنشر من هنا (السيرفر: seoPosts). الجديد بينزل مسودة، والنشر بزرار لوحده.
import { siteCall } from './site-call.js';
import { h, empty, dateShort } from '../../core/ui.js';
import { uiConfirm, uiError, uiPrompt, uiAlert } from '../../core/dialog.js';
import { prepChatFile } from '../../core/store.js';
import { undoToast } from '../../core/undo.js';
import { counted } from './edit-seo.js';
import { bodyEditor } from './post-body.js';
import { postChecks, blockers, KW_MAX } from '../../shared/post-checks.js';

const ST = { publish: ['منشور', 'green'], draft: ['مسودة', 'orange'], pending: ['مستني مراجعة', 'orange'], future: ['مجدول', 'orange'] };
const pill = s => h('span', { class: 'pill ' + (ST[s]?.[1] || '') }, ST[s]?.[0] || s);
const st = { q: '', show: 'all' };
export const hasPosts = brand => (brand.channels || []).some(c => c.type === 'woocommerce');
export const NOT_ON = () => h('div', { class: 'card' }, h('b', {}, 'الموقع مش متربط بالمنصة لسه.'), h('p', { class: 'muted' }, 'الربط مرة واحدة من مدير النظام: الإدارة ← جوجل (سيرش كونسول وأناليتكس) ← «اربط المقالات والأقسام».'));
const act = ({ store, brand }, data) => siteCall(store, 'seoPosts', { brandId: brand.id, ...data });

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
  const title = h('input', { class: 'seo-title', value: p?.title || '', placeholder: 'عنوان المقال', dir: 'auto', 'aria-label': 'عنوان المقال' }), slug = h('input', { value: p?.slug || '', dir: 'auto', placeholder: 'بيتكتب لوحده من العنوان' });
  const cat = h('select', {}, h('option', { value: '' }, 'اختار القسم'), r.cats.map(c => h('option', { value: c.id }, c.name))); cat.value = p?.categories?.[0] || '';
  const sT = counted('input', p?.seo?.title, L.titleMin, L.titleMax), sD = counted('textarea', p?.seo?.desc, L.descMin, L.descMax), kw = h('input', { value: p?.seo?.kw || '', dir: 'auto', maxlength: KW_MAX, placeholder: 'اللي الناس بتكتبه في جوجل' });
  const pickImage = () => new Promise(res => { const f = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' }); f.addEventListener('change', () => res(f.files[0] || null)); f.addEventListener('cancel', () => res(null)); f.click(); });
  const upload = async file => {
    const raw = file || await pickImage(); if (!raw) return null;
    const f = await prepChatFile(raw); // بتتصغّر لـ 1600 بكسل عشان الصفحة تفتح بسرعة
    if (f.size > 5e6) throw new Error('الصورة أكبر من 5 ميجا. صغّرها الأول.');
    const alt = await uiPrompt('وصف الصورة لجوجل؟ جملة قصيرة تقول الصورة فيها إيه.', title.value, { ok: 'ارفع' }); if (alt == null) return null;
    say('بيرفع الصورة…'); const x = await act(ctx, { action: 'image', name: f.name, type: f.type, alt, data: f.data }); say(''); return { ...x, alt };
  };
  const body = bodyEditor(p?.content || '', { upload, onTick: () => review() });
  let media = p?.media || 0, image = p?.image || null;
  const cover = h('div', { class: 'seo-cover' }), msg = h('span', { class: 'small muted', role: 'status' }), say = t => { msg.textContent = t; };
  const setCover = async file => { try { const x = await upload(file); if (x) { media = x.id; image = x.url; drawCover(); review(); } } catch (e) { say(''); uiError(e.message); } };
  const drawCover = () => cover.replaceChildren(...(media ? [image ? h('img', { src: image, alt: 'صورة المقال' }) : h('p', { class: 'muted small' }, 'فيه صورة على الموقع'), h('div', { class: 'seo-btns' }, h('button', { type: 'button', class: 'btn small', onclick: () => setCover() }, 'غيّر الصورة'),
    h('button', { type: 'button', class: 'btn small', onclick: () => { const old = [media, image]; media = 0; image = null; drawCover(); review(); undoToast('صورة المقال اتشالت', () => { [media, image] = old; drawCover(); review(); }); } }, 'شيلها'))]
    : [h('button', { type: 'button', class: 'seo-drop', onclick: () => setCover() }, h('b', {}, '🖼️ صورة المقال'), h('small', { class: 'muted' }, 'دوس هنا أو اسحب الصورة. بتظهر فوق المقال وفي المشاركات.'))]));
  cover.addEventListener('dragover', e => e.preventDefault());
  cover.addEventListener('drop', e => { e.preventDefault(); const f = [...e.dataTransfer.files].find(x => /^image\//.test(x.type)); if (f) setCover(f); });
  drawCover();
  const base = () => ({ title: p?.title || '', slug: p?.slug || '', cat: String(p?.categories?.[0] || ''), media: p?.media || 0, sT: p?.seo?.title || '', sD: p?.seo?.desc || '', kw: p?.seo?.kw || '' });
  let was = base();
  const values = () => {
    const v = {};
    if (title.value.trim() !== was.title) v.title = title.value.trim();
    if (!live() && slug.value.trim() !== was.slug) v.slug = slug.value.trim();
    if (cat.value !== was.cat && cat.value) v.category = +cat.value;
    if (media !== was.media) v.media = media;
    if (body.changed()) v.content = body.html();
    if (r.canMeta && (sT.el.value.trim() !== was.sT || sD.el.value.trim() !== was.sD || kw.value.trim() !== was.kw)) v.seo = { title: sT.el.value.trim(), desc: sD.el.value.trim(), ...(kw.value.trim() !== was.kw ? { kw: kw.value.trim() } : {}) }; // من غير ما تتغيّر ماتتبعتش، عشان ماتمسحش كلمة متسجلة على الموقع
    return v;
  };
  // الفحص وشكل المقال في جوجل بيتحدّثوا وهي بتكتب
  const checks = h('div', {}), snip = h('div', { class: 'seo-snip', dir: 'rtl' });
  const checked = () => postChecks({ title: title.value, content: body.html(), media, seo: { title: sT.el.value, desc: sD.el.value }, kw: kw.value, host: r.host }, L, r.canMeta);
  const review = () => {
    const list = checked(), row = c => h('li', { class: c.ok ? 'ok' : c.must ? 'must' : 'tip' }, c.ok ? '✓ ' : c.must ? '✕ ' : '• ', c.text), left = list.filter(c => !c.ok), must = blockers(list).length;
    checks.replaceChildren(h('p', { class: must ? 'err' : 'pos' }, must ? `ناقص ${must} قبل النشر` : 'جاهز للنشر'), h('ul', { class: 'seo-checks' }, left.sort((a, b) => b.must - a.must).map(row)),
      h('details', {}, h('summary', {}, `المظبوط (${list.length - left.length})`), h('ul', { class: 'seo-checks' }, list.filter(c => c.ok).map(row))));
    snip.replaceChildren(h('small', { class: 'muted', dir: 'ltr' }, `${r.host || ''}${slug.value ? ' › ' + slug.value : ''}`), h('b', {}, sT.el.value.trim() || title.value || 'عنوان المقال'), h('p', {}, sD.el.value.trim() || 'الوصف في جوجل هيظهر هنا.'));
  };
  for (const el of [title, sT.el, sD.el, kw, slug]) el.addEventListener('input', () => review());
  const dirty = () => Object.keys(values()).length > 0;
  const btns = h('div', { class: 'row seo-savebar' });
  const busy = async (text, fn) => { for (const b of btns.querySelectorAll('button')) b.disabled = true; say(text); try { await fn(); } catch (e) { say(''); uiError(e.message); } for (const b of btns.querySelectorAll('button')) b.disabled = false; };
  const undo = async () => { await act(ctx, { action: 'undo', id: p.id }); await nav.open(p.id); };
  const save = (status, done) => busy('بيحفظ على الموقع…', async () => {
    const v = { ...values(), ...(status ? { status } : {}) };
    if (!p && !v.title) throw new Error('اكتب عنوان المقال.');
    if (!Object.keys(v).length) { say('مفيش تغيير يتحفظ.'); return; }
    const fresh = !p, x = await act(ctx, { action: 'save', ...(p ? { id: p.id, modified: p.modified } : {}), values: v });
    p = { ...p, ...x.post }; title.value = p.title; slug.value = p.slug; if (p.seo) { sT.set(p.seo.title); sD.set(p.seo.desc); kw.value = p.seo.kw || ''; }
    body.mark(); was = base(); drawBtns(); review(); say(done);
    if (!fresh) undoToast(done, undo);
  });
  const drawBtns = () => {
    slug.disabled = live(); head.replaceChildren(h('button', { class: 'btn', onclick: async () => { if (!dirty() || await uiConfirm('تسيب المقال من غير حفظ؟ الكلام اللي غيّرته هيضيع.', { ok: 'سيبه', danger: true })) nav.list(); } }, '→ كل المقالات'), p ? pill(p.status) : pill('draft'), live() ? h('a', { class: 'btn small', href: p.link, target: '_blank', rel: 'noopener' }, 'افتحه') : '');
    btns.replaceChildren(...[
      h('button', { class: 'btn primary', onclick: () => save(null, live() ? 'اتحفظ على الموقع' : 'المسودة اتحفظت') }, live() ? 'احفظ على الموقع' : 'احفظ المسودة'),
      p && !live() ? h('button', { class: 'btn', onclick: async () => { const no = blockers(checked()); if (no.length) { uiAlert(`المقال لسه مش جاهز للنشر. الناقص:\n${no.join('\n')}`, { tone: 'warn' }); return; } if (await uiConfirm('تنشر المقال على الموقع؟ هيظهر للعملاء ولجوجل على طول.', { ok: 'انشر' })) save('publish', 'المقال اتنشر'); } }, '🚀 انشر') : null,
      live() ? h('button', { class: 'btn', onclick: async () => { if (await uiConfirm('ترجّع المقال مسودة؟ هيختفي من الموقع، ولينكه في جوجل هيدّي «غير موجود» لحد ما يتنشر تاني.', { ok: 'رجّعه مسودة' })) save('draft', 'المقال بقى مسودة'); } }, 'رجّعه مسودة') : null,
      p?.last ? h('button', { class: 'btn', onclick: async () => { if (await uiConfirm('ترجّع النسخة اللي قبل آخر حفظ؟ المقال كله هيرجع زي ما كان، على الموقع نفسه.', { ok: 'رجّعها' })) busy('بيرجّع…', undo); } }, '↩️ رجّع اللي قبل آخر حفظ') : null,
      p && !live() ? h('button', { class: 'btn', onclick: async () => { if (await uiConfirm('تنقل المسودة لسلة مهملات الموقع؟ بتفضل هناك 30 يوم وبعدها بتتمسح.', { ok: 'انقلها', danger: true })) busy('بينقل…', async () => { await act(ctx, { action: 'trash', id: p.id }); nav.list(); }); } }, '🗑️') : null, msg].filter(Boolean));
  };
  const head = h('div', { class: 'row seo-tools' }), F = (l, el, extra) => h('label', { class: 'field' }, h('span', { class: 'seo-lab' }, l, extra), el);
  drawBtns(); review();
  return h('div', { class: 'seo-post' }, head, h('div', { class: 'seo-write' },
    h('div', { class: 'card' }, cover, title, body.el),
    h('aside', {},
      h('div', { class: 'card' }, h('h4', {}, 'فحص المقال'), F('الكلمة المفتاحية', kw), checks),
      r.canMeta ? h('div', { class: 'card' }, h('h4', {}, 'شكله في جوجل'), snip, F('العنوان في جوجل', sT.el, sT.count), F('الوصف في جوجل', sD.el, sD.count)) : null,
      h('div', { class: 'card' }, F('القسم', cat), F(live() ? 'رابط الصفحة (مابيتغيرش بعد النشر)' : 'رابط الصفحة', slug)))),
    btns);
}
