// براند جديد: الاسم والنوع والمعرّف في شاشة واحدة. النوع بيشغّل أقسامه لوحده (القايمة في shared/brand-types.js).
import { h, langSelect } from '../core/ui.js';
import { moduleById, navOf } from './index.js';
import { BRAND_TYPES, idFrom, newBrand } from '../shared/brand-types.js';

const names = t => t.modules.map(id => { const m = moduleById(id === 'orders' ? 'channels' : id); return id === 'products' ? navOf(m).name : m.name; }).join('، ');

// used: كل المعرّفات الموجودة (والمؤرشفة) · owners: [{ email, label, full }] اللي ينفع يبقوا مالكين · create(brand, ownerEmail): بيحفظ ويفتح البراند
export function newBrandForm({ used, owners = null, create }) {
  let touched = false;
  const err = h('p', { class: 'small err', role: 'alert', hidden: true }), more = h('p', { class: 'muted small', 'aria-live': 'polite' });
  const id = h('input', { dir: 'ltr', maxlength: 31, autocapitalize: 'none', autocomplete: 'off', placeholder: 'my-brand', oninput: () => { touched = !!id.value; } });
  const name = h('input', { maxlength: 60, autocomplete: 'off', oninput: () => { if (!touched) id.value = idFrom(name.value); } });
  const show = t => { more.textContent = t.modules.length ? `هيشتغل لوحده: ${names(t)}.${t.modules.some(m => moduleById(m).requires) ? ' واللي محتاج متجر بيظهر في القايمة بعد ما تربطه.' : ''}` : 'هيبدأ من غير أقسام، وتشغّلها من «خصائص البراند».'; };
  const pick = h('div', { class: 'nb-types' }, BRAND_TYPES.map((t, i) => h('label', { class: 'nb-type' },
    h('input', { type: 'radio', name: 'nb-type', value: t.id, checked: i === 0, onchange: () => show(t) }), h('span', { class: 'ic' }, t.icon), h('span', {}, h('b', {}, t.name), h('small', { class: 'muted' }, t.hint)))));
  const own = owners && h('select', {}, h('option', { value: '' }, 'من غير مالك دلوقتي'), owners.map(o => h('option', { value: o.email, disabled: o.full }, o.label)));
  const lang = langSelect('eg');
  const go = h('button', { class: 'primary' }, '+ أضف البراند');
  show(BRAND_TYPES[0]);
  return h('form', { class: 'nb', oninput: () => { err.hidden = true; }, onsubmit: async e => {
    e.preventDefault(); if (go.disabled) return; err.hidden = true; go.disabled = true;
    try { await create(newBrand({ id: id.value.trim().toLowerCase(), name: name.value, lang: lang.value, type: pick.querySelector('input:checked').value }, used), own?.value || null); }
    catch (x) { err.textContent = '⚠️ ' + x.message; err.hidden = false; } finally { go.disabled = false; }
  } }, h('div', { class: 'bx-grid' }, h('label', { class: 'field' }, h('span', {}, 'اسم البراند'), name), h('label', { class: 'field' }, h('span', {}, 'المعرّف بالإنجليزي (بيظهر في اللينك)'), id), h('label', { class: 'field' }, h('span', {}, 'لغة المنصة للبراند وفريقه'), lang)),
    h('fieldset', {}, h('legend', {}, 'نوع البراند'), pick), more,
    own ? h('label', { class: 'field' }, h('span', {}, 'هتسلّمه لمين؟ (مالك البراند، بيكمّل الربط والفريق بنفسه)'), own) : null, err, go);
}
