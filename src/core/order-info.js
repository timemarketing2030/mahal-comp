// معلومات طلب مشتركة بين الشاشات: لينكه في لوحة المتجر، واسم طريقة الدفع بالعربي.
export const PAY_NAMES = { tabby: 'تابي', tabby_installment: 'تابي', tamara: 'تمارا', tamara_installment: 'تمارا', mada: 'مدى', credit_card: 'بطاقة ائتمان', cc: 'بطاقة ائتمان', creditcard: 'بطاقة ائتمان', visa: 'فيزا', mastercard: 'ماستركارد',
  apple_pay: 'Apple Pay', stc_pay: 'STC Pay', cod: 'الدفع عند الاستلام', bank: 'تحويل بنكي', bank_transfer: 'تحويل بنكي', moyasar: 'ميسّر', paypal: 'PayPal', unknown: 'مش معروفة' };
export const payName = k => (k ? PAY_NAMES[String(k).toLowerCase()] || String(k) : '');
// طريقة الدفع من الطلب الموحّد (سلة: method، ووكومرس وغيرها: method أو اسم الخدمة)
export const payOf = o => { const m = o?.payment?.method || o?.checks?.paymentMethod || (o?.payment?.provider !== o?.channel && o?.payment?.provider); return payName(m) || (o?.checks?.cod ? PAY_NAMES.cod : ''); };

// لوحة سلة الجديدة بتفتح الطلب برقمه الداخلي بس. لينك urls.admin اللي الـ API بيرجّعه (orders/order/<رقم مشفّر>) بقى بيفتح قايمة الطلبات (اتجرب 2026-12-26).
export const sallaOrderUrl = (id, fallback = null) => (/^\d+$/.test(String(id ?? '')) ? `https://s.salla.sa/orders/${id}` : /^https:\/\//.test(fallback || '') ? fallback : null);
