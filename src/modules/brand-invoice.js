// إدارة البراند ← الفاتورة: بيانات البائع اللي بتبان على فواتير متجر البراند، وشكل الفاتورة (ورقة البراند) لو عايز يرفعه، ومعاينة.
import { h, brandLogoUrl } from '../core/ui.js';
import { uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { INVOICE_SHOW, INVOICE_SOCIAL, cleanInvoice, invoiceErrors, taxReady, draftInvoice, stampInvoice } from '../shared/invoice-model.js';
import { orderInvoiceFile } from './order-invoice.js';
import { toFile } from './fulfillment-files.js';

const FIELDS = [
  ['name', 'اسم البائع', 'زي ما هو في شهادة ضريبة القيمة المضافة'], ['vat', 'الرقم الضريبي', '15 رقم. من غيره بتطلع فاتورة عادية', { inputmode: 'numeric', dir: 'ltr', maxlength: 20 }],
  ['cr', 'السجل التجاري', 'اختياري', { dir: 'ltr' }], ['city', 'المدينة', ''], ['address', 'العنوان', 'الحي والشارع والرمز البريدي'],
  ['phone', 'رقم التواصل', '', { dir: 'ltr', inputmode: 'tel' }], ['email', 'الإيميل', 'اختياري', { dir: 'ltr', inputmode: 'email' }], ['site', 'الموقع', 'example.com', { dir: 'ltr', inputmode: 'url' }], ['prefix', 'أول رقم الفاتورة', 'INV يعني INV-000001', { dir: 'ltr', maxlength: 8 }],
];
const SAMPLE = { ref: '1234', number: '1234', currency: 'SAR', payment: 'بطاقة', paid: 180, total: 180, tax: 0, taxPct: 0, shipping: 25, fees: 0, discount: 0, subTotal: 155,
  customer: { name: 'عميل للمعاينة', city: 'الرياض', country: 'السعودية', address: 'حي النرجس، شارع تجريبي', phone: '0500000000', email: 'name@example.com' }, ship: { courier: 'شركة الشحن', tracking: '123456789' },
  items: [{ name: 'منتج للمعاينة', qty: 1, price: 95, total: 95, tax: null, withTax: null }, { name: 'منتج تاني للمعاينة', qty: 2, price: 30, total: 60, tax: null, withTax: null }] };

export function invoiceView({ store, brand: b, onChange }) {
  const root = h('div', { class: 'bi' });
  let v = { ...cleanInvoice(b.invoice || {}) }, busy = false;
  const send = d => store.call('brandSetup', { brandId: b.id, ...d });
  const run = async (btn, fn) => { if (busy) return; busy = true; const t = btn.textContent; btn.disabled = true; btn.textContent = '⏳ لحظة…'; try { await fn(); } catch (e) { uiError(e.message); } finally { busy = false; btn.disabled = false; btn.textContent = t; } };
  const setTpl = t => { b.invoice = { ...(b.invoice || {}), template: t }; draw(); };
  const others = !(b.channels || []).some(c => c.type === 'woocommerce');

  function draw() {
    const tpl = b.invoice?.template || null, state = h('p', { class: 'small' }), prev = h('div', { class: 'bi-prev' });
    const paint = () => { const e = invoiceErrors(cleanInvoice(v)); state.className = 'small ' + (e.length ? 'err' : taxReady(cleanInvoice(v)) ? 'pos' : 'muted');
      state.textContent = e.length ? '⚠️ ' + e.join('، ') : taxReady(cleanInvoice(v)) ? '✓ هتطلع «فاتورة ضريبية مبسطة» برقم مسلسل ورمز QR' : 'من غير اسم البائع والرقم الضريبي بتطلع فاتورة عادية برقم الطلب'; };
    const field = ([k, label, hint, attrs = {}]) => h('label', { class: 'field' }, h('span', {}, label), h('input', { ...attrs, value: v[k] || '', placeholder: hint, oninput: e => { v[k] = e.target.value; paint(); } }));
    const pct = (k, label) => h('label', { class: 'field' }, h('span', {}, label), h('input', { type: 'number', min: 0, max: 45, value: String(v[k]), oninput: e => { v[k] = e.target.value; } }));
    const save = h('button', { class: 'btn primary', onclick: e => run(e.currentTarget, async () => { const r = await send({ action: 'invoiceSave', invoice: v }); b.invoice = r.invoice; v = { ...cleanInvoice(r.invoice) }; onChange?.(); draw(); root.querySelector('.bi-acts').append(h('span', { class: 'pos small', role: 'status' }, '✓ اتحفظت')); }) }, '💾 احفظ');
    const file = h('input', { type: 'file', accept: 'application/pdf,image/png,image/jpeg', hidden: true, onchange: () => { const f = file.files[0]; if (!f) return; run(pick, async () => {
      if (f.size > 3 * 1024 * 1024) throw new Error('الملف كبير (الحد 3 ميجا)');
      const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(new Error('الملف ماتقراش')); r.readAsDataURL(f); });
      const r = await send({ action: 'invoiceTemplate', name: f.name, file: data }); setTpl(r.template); }); } });
    const pick = h('button', { class: 'btn', onclick: () => file.click() }, tpl ? '📎 بدّل الملف' : '📎 ارفع شكل فاتورتك');
    const drop = tpl ? h('button', { class: 'btn', onclick: e => run(e.currentTarget, async () => { await send({ action: 'invoiceTemplate', remove: true }); setTpl(null); undoToast('شكل الفاتورة اتشال', async () => { const r = await send({ action: 'invoiceTemplate', restore: true }); setTpl(r.template); }); }) }, 'شيله وارجع لشكل المنصة') : null;
    const show = h('button', { class: 'btn', onclick: e => run(e.currentTarget, async () => {
      const inv = cleanInvoice(v), err = invoiceErrors(inv); if (err.length) throw new Error(err.join('، '));
      const at = new Date().toISOString(), d = draftInvoice({ ...SAMPLE, orderDate: at, issuedAt: at }, { ...inv, name: inv.name || b.name });
      const f = await orderInvoiceFile(d.kind === 'tax' ? stampInvoice(d, 1, at, inv.prefix) : d, { hide: inv.hide, logo: brandLogoUrl(b), template: tpl });
      const pdf = f.pdf || (await send({ action: 'invoicePreview', pages: f.pages, invoice: inv })).pdf, url = URL.createObjectURL(toFile(pdf, 'معاينة الفاتورة.pdf', 'application/pdf'));
      prev.replaceChildren(h('a', { class: 'btn small', href: url, target: '_blank', rel: 'noopener' }, '📄 افتح المعاينة PDF'), ...f.imgs.map(src => h('img', { src, alt: 'معاينة الفاتورة' }))); prev.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }) }, '👁️ معاينة');
    root.replaceChildren(
      h('section', { class: 'card' }, h('h3', {}, 'بيانات البائع على الفاتورة'),
        h('p', { class: 'muted small' }, others ? 'البيانات دي بتتكتب على فواتير متجر ووكومرس. فواتير سلة وأمازون بتيجي من المنصة نفسها.' : 'بتتكتب على كل فاتورة جديدة تطلع لطلبات المتجر. الفواتير اللي طلعت قبل كده مابتتغيرش.'),
        h('div', { class: 'bi-grid' }, FIELDS.map(field)),
        h('h4', {}, 'السوشيال (اللي تسيبه فاضي مابيبانش)'), h('div', { class: 'bi-grid' }, Object.entries(INVOICE_SOCIAL).map(([k, name]) => field([k, name, 'اسم الحساب أو اللينك', { dir: 'ltr' }]))),
        h('label', { class: 'field' }, h('span', {}, 'ملاحظة آخر الفاتورة'), h('textarea', { rows: 2, maxlength: 300, placeholder: 'اختياري، زي سياسة الاسترجاع', oninput: e => { v.note = e.target.value; } }, v.note || '')), state),
      h('section', { class: 'card' }, h('h3', {}, 'إيه اللي يبان على الفاتورة'),
        h('div', { class: 'bi-checks' }, Object.entries(INVOICE_SHOW).map(([k, name]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !v.hide.includes(k), onchange: e => { v.hide = e.target.checked ? v.hide.filter(x => x !== k) : [...v.hide, k]; } }), name)))),
      h('section', { class: 'card' }, h('h3', {}, 'شكل الفاتورة'),
        h('p', { class: 'muted small' }, 'ارفع ورقة البراند الفاضية (PDF أو صورة A4) والمنصة تكتب بيانات الطلب عليها. من غيرها بيتستخدم شكل المنصة.'),
        tpl ? h('p', { class: 'pos small' }, '✓ شغال: ', h('bdi', {}, tpl.name)) : null,
        h('div', { class: 'chips' }, pick, drop, file),
        tpl ? h('div', { class: 'bi-grid' }, pct('top', 'سيب من فوق للترويسة (%)'), pct('bottom', 'سيب من تحت (%)')) : null),
      h('div', { class: 'chips bi-acts' }, save, show), prev);
    paint();
  }
  draw(); return root;
}
