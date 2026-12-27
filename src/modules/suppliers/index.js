// قايمة الموردين في البراند: للمالك ومدير النظام بس (bossOnly في سجل الأقسام + firestore.rules).
// البيانات: brands/<b>/m/suppliers/list/<id> { name, supplies, contact, phone, city, terms, link, notes, stopped }
import { h, empty } from '../../core/ui.js';
import { uiSheet, uiError } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { localPhone } from '../../core/phone-model.js';
import { cleanSupplier, search, waLink } from './model.js';

export async function render({ store, brand, member, viewAs }) {
  if (!member?.isOwner && !member?.isAdmin) return empty('القسم ده للمالك ومدير النظام بس.');
  const canEdit = !viewAs;
  let all = await store.mdocs(brand.id, 'suppliers', 'list');
  const ui = { q: '', stopped: false };
  const put = async (id, data) => {
    await store.setMdoc(brand.id, 'suppliers', 'list', id, data);
    const i = all.findIndex(s => s.id === id);
    i < 0 ? all.push({ id, ...data }) : (all[i] = { ...all[i], ...data });
  };
  const log = text => store.log('suppliers', text, { brandId: brand.id });

  async function edit(s) {
    const inp = (k, o = {}) => { const e = h(o.long ? 'textarea' : 'input', { class: 'mdlg-in', dir: o.ltr ? 'ltr' : 'auto', autocomplete: 'off', placeholder: o.ph, inputmode: o.mode, maxlength: o.long ? 2000 : 200, ...(o.long ? { rows: 2 } : {}) }); e.value = (k === 'phone' ? localPhone(s?.phone) : s?.[k]) || ''; return e; };
    const F = {
      name: ['اسم المورد أو الشركة', inp('name')],
      supplies: ['بيورّد إيه؟', inp('supplies', { ph: 'مثلًا: زجاجات، كراتين، زيوت' })],
      contact: ['الشخص المسؤول', inp('contact')],
      phone: ['الموبايل', inp('phone', { ltr: true, mode: 'tel', ph: '05… أو +86…' })],
      city: ['المدينة أو الدولة', inp('city')],
      terms: ['طريقة الدفع', inp('terms', { ph: 'مثلًا: نص مقدّم ونص عند الاستلام' })],
      link: ['لينك (موقع أو كتالوج)', inp('link', { ltr: true, mode: 'url' })],
      notes: ['ملاحظات', inp('notes', { long: true })],
    };
    const saved = await uiSheet(s ? `تعديل «${s.name}»` : `مورد جديد لـ ${brand.name}`, {
      ok: 'احفظ', field: h('div', { class: 'mdlg-form', tabindex: '-1' }, Object.values(F).map(([l, el]) => h('label', {}, h('span', {}, l), el))),
      onOk: async b => {
        const r = cleanSupplier(Object.fromEntries(Object.entries(F).map(([k, f]) => [k, f[1].value])), all.filter(o => o.id !== s?.id));
        if (r.error) return r;
        b.disabled = true;
        try { await put(s?.id || 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), { ...r.value, ...(s ? {} : { stopped: false }) }); }
        catch (e) { return { error: 'ماتحفظش: ' + (e.message || e) }; }
        finally { b.disabled = false; }
        return { value: r.value };
      },
    });
    if (!saved) return;
    log(`${s ? 'عدّل بيانات' : 'أضاف'} مورد ${saved.name}`);
    draw();
  }
  async function setStopped(s, stopped, b) {
    b.disabled = true;
    try { await put(s.id, { stopped }); } catch (e) { b.disabled = false; return uiError(e.message || String(e)); }
    log(`${stopped ? 'وقّف' : 'رجّع'} مورد ${s.name}`); draw();
    undoToast(stopped ? `«${s.name}» اتنقل للمتوقفين` : `«${s.name}» رجع للقايمة`, async () => { await put(s.id, { stopped: !stopped }); log(`تراجع عن ${stopped ? 'وقف' : 'رجوع'} مورد ${s.name}`); draw(); });
  }

  const line = (label, v) => v ? h('div', { class: 'sup-l' }, h('small', {}, label), h('span', { dir: 'auto' }, v)) : null;
  const card = s => h('article', { class: 'card sup' },
    h('div', { class: 'sup-h' }, h('b', { dir: 'auto' }, s.name), s.city ? h('span', { class: 'pill' }, s.city) : null),
    s.supplies ? h('p', { class: 'sup-what', dir: 'auto' }, s.supplies) : null,
    line('المسؤول', s.contact), line('الدفع', s.terms), line('ملاحظات', s.notes),
    h('div', { class: 'sup-acts' },
      s.phone ? h('a', { class: 'btn', href: 'tel:' + s.phone }, '📞 ', h('span', { dir: 'ltr' }, localPhone(s.phone))) : null,
      waLink(s.phone) ? h('a', { class: 'btn', href: waLink(s.phone), target: '_blank', rel: 'noopener' }, '💬 واتساب') : null,
      s.link ? h('a', { class: 'btn', href: s.link, target: '_blank', rel: 'noopener' }, '🔗 اللينك') : null,
      canEdit ? h('button', { class: 'btn', onclick: () => edit(s) }, '✏️ تعديل') : null,
      canEdit ? h('button', { class: 'btn', onclick: e => setStopped(s, !s.stopped, e.currentTarget) }, s.stopped ? '↩️ رجّعه' : '⏸️ وقّفه') : null));

  const tabs = h('div', { class: 'tabs' }), box = h('div', { class: 'sup-grid' });
  const q = h('input', { type: 'search', class: 'adm-search', placeholder: '🔍 دوّر بالاسم أو الصنف أو الرقم', 'aria-label': 'بحث في الموردين', oninput: e => { ui.q = e.target.value; draw(); } });
  function draw() {
    const of = st => all.filter(s => !!s.stopped === st), list = search(of(ui.stopped), ui.q);
    tabs.replaceChildren(...[[false, 'الموردين'], [true, 'المتوقفين']].map(([k, l]) => h('button', { class: k === ui.stopped ? 'on' : '', onclick: () => { ui.stopped = k; draw(); } }, `${l} (${of(k).length})`)));
    box.replaceChildren(...(list.length ? list.map(card) : [empty(ui.q ? 'مفيش مورد بالكلام ده.' : ui.stopped ? 'مفيش موردين متوقفين.' : 'لسه مفيش موردين. ابدأ بـ «مورد جديد».')]));
  }
  draw();
  return h('div', { class: 'suppliers' },
    h('div', { class: 'sup-top' }, h('p', { class: 'muted small' }, '🔒 القايمة دي بتظهر للمالك ومدير النظام بس.'),
      canEdit ? h('button', { class: 'primary', onclick: () => edit() }, '+ مورد جديد') : null),
    tabs, q, box);
}
