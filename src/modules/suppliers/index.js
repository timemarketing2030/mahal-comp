// قايمة الموردين في البراند: للمالك ومدير النظام ومدير البراند بس (managersOnly في سجل الأقسام + firestore.rules).
// ولوحة «الموردين المجمّعة» لكل البراندات (renderAll) للمالك ومدير النظام.
// البيانات: brands/<b>/m/suppliers/list/<id> { name, phone, supplies, city, email, contact, terms, link, notes, photos: [{ id, t }], stopped }
// صور الأصناف: t مصغّرة جوه المورد (القايمة تفتح بسرعة)، والكبيرة في m/suppliers/photos/<id> { supplierId, data } وبتتحمّل وقت ما تتفتح.
// متخزنة هنا مش على الدرايف عشان فولدر البراند متشارك مع الفريق.
import { h, empty, brandLabel } from '../../core/ui.js';
import { uiSheet, uiError } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { localPhone } from '../../core/phone-model.js';
import { cleanSupplier, search, waLink, parseVcard, uniqTel, isUrl } from './model.js';

// اختيار جهة اتصال من الموبايل نفسه (كروم أندرويد). الآيفون والكمبيوتر مالهمش الميزة دي، فبياخدوا كارت جهة الاتصال (.vcf)
const canPick = () => 'contacts' in navigator && 'ContactsManager' in window;
function contactPicker(onPick) {
  const note = h('small', { class: 'muted' }), more = h('div', { class: 'chips' });
  const use = c => {
    const tel = uniqTel(c?.tel); more.replaceChildren();
    if (!tel.length) { note.textContent = 'جهة الاتصال دي مفيهاش رقم.'; return; }
    note.textContent = tel.length > 1 ? 'ليه أكتر من رقم، اختار:' : ''; onPick(c.name, tel[0]);
    if (tel.length > 1) more.replaceChildren(...tel.map(t => h('button', { type: 'button', class: 'chip', dir: 'ltr', onclick: () => onPick('', t) }, localPhone(t))));
  };
  const file = h('input', { type: 'file', accept: '.vcf,text/vcard,text/x-vcard', hidden: true, onchange: async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const c = f.size < 5e6 ? parseVcard(await f.text()) : null;
    c ? use(c) : (note.textContent = 'الملف ده مش جهة اتصال (.vcf).');
  } });
  const b = h('button', { type: 'button', class: 'btn', onclick: async () => {
    if (!canPick()) return file.click();
    try { const [c] = await navigator.contacts.select(['name', 'tel']); if (c) use({ name: c.name?.[0] || '', tel: c.tel }); }
    catch { note.textContent = 'مقدرتش أفتح جهات الاتصال. اكتب الرقم بإيدك.'; }
  } }, canPick() ? '📇 من جهات الاتصال' : '📇 من ملف جهة اتصال');
  if (!canPick()) note.textContent = 'من تطبيق جهات الاتصال: مشاركة ← حفظ في الملفات، وبعدها اختاره هنا.';
  return h('div', { class: 'sup-pick' }, b, file, note, more);
}

// صورة من الموبايل بتتصغّر قبل الحفظ
const MAX_PHOTOS = 8;
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const at = (max, q, limit) => {
    const r = Math.min(1, max / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(bmp.width * r)); cv.height = Math.max(1, Math.round(bmp.height * r));
    const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(bmp, 0, 0, cv.width, cv.height);
    let u = cv.toDataURL('image/jpeg', q); while (u.length > limit && q > .3) { q -= .12; u = cv.toDataURL('image/jpeg', q); }
    return u;
  };
  try { return { t: at(200, .7, 20000), data: at(1280, .8, 600000) }; } finally { bmp.close(); }
}
const newId = k => k + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// صور الأصناف جوه الفورم: list هي اللي بتتحفظ، والجديد معاه data لحد ما يتحفظ
function photoField(list) {
  const note = h('small', { class: 'muted' }), box = h('div', { class: 'sup-photos' });
  const file = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async e => {
    const files = [...e.target.files]; e.target.value = ''; note.textContent = 'بيجهّز الصور…'; let bad = 0;
    for (const f of files.slice(0, MAX_PHOTOS - list.length)) { try { list.push({ id: newId('p'), ...await shrink(f) }); } catch { bad++; } }
    note.textContent = bad ? 'فيه صورة مقدرتش أقراها. جرّب صورة JPG.' : files.length && list.length >= MAX_PHOTOS ? `أقصى عدد ${MAX_PHOTOS} صور.` : ''; draw();
  } });
  const add = h('button', { type: 'button', class: 'btn', onclick: () => file.click() }, '📷 ضيف صور');
  const draw = () => { add.hidden = list.length >= MAX_PHOTOS; box.replaceChildren(...list.map(p => h('span', { class: 'sup-ph' }, h('img', { src: p.t, alt: 'صورة صنف' }),
    h('button', { type: 'button', title: 'شيل الصورة', 'aria-label': 'شيل الصورة', onclick: () => { list.splice(list.indexOf(p), 1); draw(); } }, '✕')))); };
  draw();
  return h('div', { class: 'sup-pick' }, h('span', { class: 'sup-lbl' }, 'صور الأصناف'), box, add, file, note);
}

export async function render(ctx) {
  if (ctx.role !== 'manager') return empty('القسم ده للمالك ومدير البراند بس.');
  return board(ctx, [ctx.brand], false);
}
// كل البراندات في لوحة واحدة
export async function renderAll(ctx) {
  if (!ctx.member?.isOwner && !ctx.member?.isAdmin) return empty('القسم ده للمالك ومدير النظام بس.');
  return board(ctx, ctx.brands, true);
}

async function board({ store, viewAs }, brands, multi) {
  const canEdit = !viewAs, brandOf = id => brands.find(b => b.id === id);
  const all = (await Promise.all(brands.map(async b => (await store.mdocs(b.id, 'suppliers', 'list')).map(s => ({ ...s, brandId: b.id }))))).flat();
  const ui = { q: '', stopped: false, brand: '' };
  const put = async (brandId, id, data) => {
    await store.setMdoc(brandId, 'suppliers', 'list', id, data);
    const i = all.findIndex(s => s.id === id && s.brandId === brandId);
    i < 0 ? all.push({ id, brandId, ...data }) : (all[i] = { ...all[i], ...data });
  };
  const log = (brandId, text) => store.log('suppliers', text, { brandId });

  async function edit(s) {
    const inp = (k, o = {}) => { const e = h(o.long ? 'textarea' : 'input', { class: 'mdlg-in', dir: o.ltr ? 'ltr' : 'auto', autocomplete: 'off', placeholder: o.ph, inputmode: o.mode, maxlength: o.long ? 2000 : 200, ...(o.long ? { rows: 2 } : {}) }); e.value = (k === 'phone' ? localPhone(s?.phone) : s?.[k]) || ''; return e; };
    const F = {
      name: ['اسم المورد', inp('name')],
      phone: ['رقم الجوال', inp('phone', { ltr: true, mode: 'tel', ph: '05… أو +86…' })],
      supplies: ['الصنف أو الأصناف', inp('supplies', { ph: 'مثلًا: زجاجات، كراتين، زيوت' })],
      city: ['الموقع', inp('city', { ph: 'المدينة أو العنوان أو لينك الخريطة' })],
      email: ['الإيميل', inp('email', { ltr: true, mode: 'email' })],
    };
    const X = {
      contact: ['الشخص المسؤول', inp('contact')],
      terms: ['طريقة الدفع', inp('terms', { ph: 'مثلًا: نص مقدّم ونص عند الاستلام' })],
      link: ['الموقع الإلكتروني أو الكتالوج', inp('link', { ltr: true, mode: 'url' })],
      notes: ['ملاحظات', inp('notes', { long: true })],
    };
    const which = !s && multi ? h('select', { class: 'mdlg-in' }, h('option', { value: '' }, '— اختار البراند —'), brands.map(b => h('option', { value: b.id, selected: b.id === ui.brand }, brandLabel(b)))) : null;
    const pick = contactPicker((name, tel) => {
      F.phone[1].value = localPhone(tel);
      const to = !F.name[1].value.trim() ? F.name[1] : !X.contact[1].value.trim() ? X.contact[1] : null;
      if (name && to) to.value = name;
    });
    const photos = (s?.photos || []).map(p => ({ ...p })), field = ([l, el]) => h('label', {}, h('span', {}, l), el);
    const extra = h('details', { class: 'sup-extra', open: Object.keys(X).some(k => s?.[k]) }, h('summary', {}, 'تفاصيل زيادة (اختياري)'), Object.values(X).map(field));
    const saved = await uiSheet(s ? `تعديل «${s.name}»` : multi ? 'مورد جديد' : `مورد جديد لـ ${brands[0].name}`, {
      ok: 'احفظ', field: h('div', { class: 'mdlg-form', tabindex: '-1' }, which ? field(['البراند', which]) : null,
        field(F.name), field(F.phone), pick, field(F.supplies), photoField(photos), field(F.city), field(F.email), extra),
      onOk: async b => {
        const brandId = s?.brandId || (which ? which.value : brands[0].id);
        if (!brandId) return { error: 'اختار البراند.' };
        const r = cleanSupplier(Object.fromEntries(Object.entries({ ...F, ...X }).map(([k, f]) => [k, f[1].value])), all.filter(o => o.brandId === brandId && o.id !== s?.id));
        if (r.error) return r;
        b.disabled = true; b.textContent = 'بيحفظ…';
        try {
          const id = s?.id || newId('s');
          for (const p of photos) if (p.data) { await store.setMdoc(brandId, 'suppliers', 'photos', p.id, { supplierId: id, data: p.data }); delete p.data; }
          await put(brandId, id, { ...r.value, photos: photos.map(({ id, t }) => ({ id, t })), ...(s ? {} : { stopped: false }) });
          // الصورة اللي اتشالت: نسختها الكبيرة بتتفضّى (المورد نفسه اتحفظ خلاص)
          for (const p of s?.photos || []) if (!photos.some(x => x.id === p.id)) store.setMdoc(brandId, 'suppliers', 'photos', p.id, { data: null }).catch(() => {});
        } catch (e) { return { error: 'ماتحفظش: ' + (e.message || e) }; }
        finally { b.disabled = false; b.textContent = 'احفظ'; }
        return { value: { ...r.value, brandId } };
      },
    });
    if (!saved) return;
    log(saved.brandId, `${s ? 'عدّل بيانات' : 'أضاف'} مورد ${saved.name}`);
    draw();
  }
  async function setStopped(s, stopped, b) {
    b.disabled = true;
    try { await put(s.brandId, s.id, { stopped }); } catch (e) { b.disabled = false; return uiError(e.message || String(e)); }
    log(s.brandId, `${stopped ? 'وقّف' : 'رجّع'} مورد ${s.name}`); draw();
    undoToast(stopped ? `«${s.name}» اتنقل للمتوقفين` : `«${s.name}» رجع للقايمة`, async () => { await put(s.brandId, s.id, { stopped: !stopped }); log(s.brandId, `تراجع عن ${stopped ? 'وقف' : 'رجوع'} مورد ${s.name}`); draw(); });
  }
  // المصغّرة بتظهر على طول، والكبيرة بتحل محلها لما تتحمّل
  function zoom(s, p) {
    const img = h('img', { src: p.t, alt: 'صورة صنف من ' + s.name, style: { width: 'min(92vw, 900px)', height: 'auto', maxHeight: '86vh', objectFit: 'contain' } });
    const d = h('dialog', { class: 'oi-zoom', 'aria-label': s.name, onclick: () => d.close(), onclose: () => d.remove() }, img);
    document.body.append(d); d.showModal();
    store.mdoc(s.brandId, 'suppliers', 'photos', p.id).then(x => { if (x?.data) img.src = x.data; }).catch(() => {});
  }

  const line = (label, v) => v ? h('div', { class: 'sup-l' }, h('small', {}, label), h('span', { dir: 'auto' }, v)) : null;
  const card = s => {
    const map = isUrl(s.city);
    return h('article', { class: 'card sup' },
      h('div', { class: 'sup-h' }, h('b', { dir: 'auto' }, s.name), multi ? h('span', { class: 'pill' }, brandLabel(brandOf(s.brandId))) : null),
      s.supplies ? h('p', { class: 'sup-what', dir: 'auto' }, s.supplies) : null,
      s.photos?.length ? h('div', { class: 'sup-photos' }, s.photos.map(p => h('button', { type: 'button', class: 'sup-ph', title: 'كبّر الصورة', onclick: () => zoom(s, p) }, h('img', { src: p.t, alt: 'صورة صنف', loading: 'lazy' })))) : null,
      line('الموقع', map ? null : s.city), line('الإيميل', s.email), line('المسؤول', s.contact), line('الدفع', s.terms), line('ملاحظات', s.notes),
      h('div', { class: 'sup-acts' },
        s.phone ? h('a', { class: 'btn', href: 'tel:' + s.phone }, '📞 ', h('span', { dir: 'ltr' }, localPhone(s.phone))) : null,
        waLink(s.phone) ? h('a', { class: 'btn', href: waLink(s.phone), target: '_blank', rel: 'noopener' }, '💬 واتساب') : null,
        s.email ? h('a', { class: 'btn', href: 'mailto:' + s.email }, '✉️ إيميل') : null,
        map ? h('a', { class: 'btn', href: s.city, target: '_blank', rel: 'noopener' }, '📍 الموقع') : null,
        s.link ? h('a', { class: 'btn', href: s.link, target: '_blank', rel: 'noopener' }, '🔗 اللينك') : null,
        canEdit ? h('button', { class: 'btn', onclick: () => edit(s) }, '✏️ تعديل') : null,
        canEdit ? h('button', { class: 'btn', onclick: e => setStopped(s, !s.stopped, e.currentTarget) }, s.stopped ? '↩️ رجّعه' : '⏸️ وقّفه') : null));
  };

  const tabs = h('div', { class: 'tabs' }), byBrand = h('div', { class: 'tabs sub-tabs' }), box = h('div', { class: 'sup-grid' });
  const q = h('input', { type: 'search', class: 'adm-search', placeholder: '🔍 دوّر بالاسم أو الصنف أو الرقم', 'aria-label': 'بحث في الموردين', oninput: e => { ui.q = e.target.value; draw(); } });
  function draw() {
    const of = (st, b = ui.brand) => all.filter(s => !!s.stopped === st && (!b || s.brandId === b)), list = search(of(ui.stopped), ui.q);
    const tab = (on, l, n, go) => h('button', { class: on ? 'on' : '', onclick: () => { go(); draw(); } }, `${l} (${n})`);
    tabs.replaceChildren(...[[false, 'الموردين'], [true, 'المتوقفين']].map(([k, l]) => tab(k === ui.stopped, l, of(k).length, () => { ui.stopped = k; })));
    if (multi) byBrand.replaceChildren(...[{ id: '', name: 'كل البراندات' }, ...brands].map(b => tab(b.id === ui.brand, b.id ? brandLabel(b) : b.name, all.filter(s => !!s.stopped === ui.stopped && (!b.id || s.brandId === b.id)).length, () => { ui.brand = b.id; })));
    box.replaceChildren(...(list.length ? list.map(card) : [empty(ui.q ? 'مفيش مورد بالكلام ده.' : ui.stopped ? 'مفيش موردين متوقفين.' : 'لسه مفيش موردين. ابدأ بـ «مورد جديد».')]));
  }
  draw();
  return h('div', { class: 'suppliers' },
    h('div', { class: 'sup-top' }, h('p', { class: 'muted small' }, multi ? '🔒 موردين كل البراندات في مكان واحد. اللوحة دي للمالك ومدير النظام بس.' : '🔒 القايمة دي بتظهر للإدارة بس: المالك ومدير النظام ومدير البراند.'),
      canEdit ? h('button', { class: 'primary', onclick: () => edit() }, '+ مورد جديد') : null),
    tabs, multi ? byBrand : null, q, box);
}
