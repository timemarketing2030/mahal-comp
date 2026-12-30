// اختيارات العميل جوه المنتج («محتوى البوكس»، المقاس، نص مكتوب…) بشكل واحد لكل المنصات: opts: [{ name, values: ['…'] }]
// سلة بتبعت القيمة بأشكال: كائن (radio)، قايمة (checkbox)، نص (كتابة وتاريخ)، أو values في منتجات الشحنة. السعر مابيتاخدش: بيظهر للمجهز.
const text = v => { const t = String((v && typeof v === 'object' ? v.name || v.value || v.option_value : v) ?? '').trim(); return /^https?:\/\//.test(t) ? 'ملف مرفق (في لوحة المتجر)' : t.slice(0, 300); };
const opt = (name, v) => ({ name: String(name || '').replace(/\s*:\s*$/, '').trim(), values: (Array.isArray(v) ? v : [v]).map(text).filter(Boolean) });

export const sallaOpts = i => (Array.isArray(i?.options) ? i.options : []).map(o => opt(o?.name, o?.values ?? o?.value)).filter(o => o.values.length);
// ووكومرس: الإضافات في meta_data. اللي بيبدأ بـ _ داخلي، وقيمة المقاس اللي في اسم المنتج أصلًا مابتتكررش.
export const wooOpts = i => (Array.isArray(i?.meta_data) ? i.meta_data : []).filter(m => m?.key && !/^_/.test(m.key) && ['string', 'number'].includes(typeof (m.display_value ?? m.value)))
  .map(m => opt(m.display_key || m.key, String(m.display_value ?? m.value).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '))).filter(o => o.values.length && !String(i.name || '').includes(o.values[0]));
// i.our وi.ourImg = اسم المنتج وصورته عندنا لما اسمه على المنصة مختلف (item-names.js)
export const withOpts = (row, opts, i) => ({ ...row, ...(opts?.length ? { opts } : {}), ...(i?.our ? { our: i.our, ...(i.ourImg ? { ourImg: i.ourImg } : {}) } : {}) });

// منتجات الطلب اللي بتتنقل للتجميعة والتجهيز: الاسم والكمية والاختيارات، من غير أسعار
export const slimItems = items => (Array.isArray(items) ? items : []).slice(0, 60).map(i => withOpts({ name: i.name, qty: i.qty ?? i.quantity }, i.opts || sallaOpts(i), i));
