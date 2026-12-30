// نسخة تلقائية من functions/src/invoice-model.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// الفاتورة الضريبية المبسطة لطلبات متجر البراند: إعداداتها (brand.invoice)، والضريبة، ورمز QR. من غير شبكة ومشترك مع الواجهة.
// QR هنا المرحلة الأولى (TLV: البائع، الرقم الضريبي، الوقت، الإجمالي، الضريبة). الربط بمنصة «فاتورة» (المرحلة التانية: ختم وإرسال) مش هنا.
const t = (v, n) => String(v ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, n);
const r2 = v => Math.round((Number(v) || 0) * 100) / 100;
export const VAT_RE = /^3\d{13}3$/;
export const INVOICE_FIELDS = { name: 120, vat: 15, cr: 20, address: 200, city: 60, phone: 30, email: 80, site: 80, instagram: 60, tiktok: 60, snapchat: 60, x: 60, facebook: 60, youtube: 60, note: 300, prefix: 8 };
export const INVOICE_SOCIAL = { instagram: 'إنستجرام', tiktok: 'تيك توك', snapchat: 'سناب شات', x: 'إكس', facebook: 'فيسبوك', youtube: 'يوتيوب' };
// لينك أو @اسم ← الاسم بس، والموقع من غير https
const bare = v => v.replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
const handle = v => (/[/]/.test(v) ? bare(v).split('/').pop() : v).replace(/^@+/, '').trim();
// اللي ممكن يتخفي من الفاتورة. البائع والرقم الضريبي والضريبة مش من هنا: لازم يبانوا على الفاتورة الضريبية
export const INVOICE_SHOW = { logo: 'لوجو البراند', images: 'صور المنتجات', phone: 'رقم العميل', email: 'إيميل العميل', ship: 'شركة الشحن ورقم الشحنة', pay: 'طريقة الدفع' };
const clamp = (v, d, a, b) => { const n = Number(v); return v === '' || v == null || !Number.isFinite(n) ? d : Math.min(b, Math.max(a, Math.round(n))); };

export function cleanInvoice(d = {}) {
  const o = Object.fromEntries(Object.entries(INVOICE_FIELDS).map(([k, n]) => [k, t(d[k], n)]));
  o.vat = o.vat.replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/\s/g, '');
  o.site = bare(o.site); for (const k of Object.keys(INVOICE_SOCIAL)) o[k] = handle(t(d[k], 200)).slice(0, 60);
  o.prefix = o.prefix.replace(/[^A-Za-z0-9-]/g, '');
  o.hide = Object.keys(INVOICE_SHOW).filter(k => (Array.isArray(d.hide) ? d.hide : []).includes(k));
  o.top = clamp(d.top, 18, 0, 45); o.bottom = clamp(d.bottom, 8, 0, 40); // مكان الكلام على شكل البراند: % من طول الصفحة
  return o;
}
export function invoiceErrors(o) {
  return [o.vat && !VAT_RE.test(o.vat) && 'الرقم الضريبي لازم يكون 15 رقم، يبدأ بـ 3 وينتهي بـ 3',
    o.vat && !o.name && 'اكتب اسم البائع زي ما هو في شهادة الضريبة'].filter(Boolean);
}
export const taxReady = inv => !!inv?.name && VAT_RE.test(inv?.vat || '');

// متجر مسجّل في الضريبة ومش بيفصلها في الطلب = أسعاره شاملة الضريبة: بنطلّعها من جوه السعر والإجمالي بيفضل زي ما العميل دفعه
export function splitTax(i, pct = 15) {
  if (Number(i.tax) || !Number(i.total) || i.abroad) return i;
  const k = 1 + pct / 100, net = v => r2(v / k), shipping = net(i.shipping), fees = net(i.fees), discount = net(i.discount);
  const items = i.items.map(x => { const total = net(x.total); return { ...x, price: net(x.price), total, tax: r2(x.total - total), taxPct: pct, withTax: r2(x.total) }; });
  // الإجمالي الفرعي = مجموع السطور، والضريبة هي الباقي، عشان الفاتورة تقفل بالهللة. لو الأرقام مش راكبة (تقريب كبير) الضريبة من الإجمالي
  let subTotal = r2(items.reduce((s, x) => s + x.total, 0)), tax = r2(i.total - subTotal - shipping - fees + discount);
  const real = r2(i.total - i.total / k);
  if (Math.abs(tax - real) > 0.01 * (items.length + 3)) { tax = real; subTotal = r2(i.total - tax - shipping - fees + discount); }
  return { ...i, taxPct: pct, tax, shipping, fees, discount, subTotal, items };
}

// QR المرحلة الأولى: TLV بالبايت ثم base64
export function zatcaTlv({ name, vat, at, total, tax }) {
  const enc = new TextEncoder(), out = [];
  [name, vat, new Date(at).toISOString().replace(/\.\d+Z$/, 'Z'), r2(total).toFixed(2), r2(tax).toFixed(2)].forEach((v, k) => { const b = enc.encode(String(v)); if (b.length > 255) throw new Error('بيانات الفاتورة طويلة'); out.push(k + 1, b.length, ...b); });
  return btoa(String.fromCharCode(...out));
}

// الفاتورة قبل ما تاخد رقم: ضريبية لو بيانات البائع كاملة والعملة ريال، وإلا فاتورة عادية برقم الطلب
export function draftInvoice(i, inv) {
  const seller = Object.fromEntries(['name', 'vat', 'cr', 'address', 'city', 'phone', 'email', 'site', ...Object.keys(INVOICE_SOCIAL), 'note'].map(k => [k, inv[k] || '']));
  return taxReady(inv) && i.currency === 'SAR' ? { ...splitTax(i), kind: 'tax', seller } : { ...i, kind: 'plain', seller: { ...seller, vat: '' } };
}
export function stampInvoice(draft, n, at, prefix) {
  const x = { ...draft, number: `${prefix || 'INV'}-${String(n).padStart(6, '0')}`, issuedAt: at };
  return { ...x, qr: zatcaTlv({ name: x.seller.name, vat: x.seller.vat, at, total: x.total, tax: x.tax }) };
}
