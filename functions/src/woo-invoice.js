// بيانات فاتورة طلب ووكومرس بنفس شكل بيانات فاتورة سلة (bundleInvoices)، والشاشة بترسمها. من غير شبكة.
// ووكومرس بيدّي سعر الصنف من غير ضريبة: subtotal قبل الخصم وtotal بعده، والإجماليات بتتاخد من الطلب زي ما هي مابتتحسبش.
const n = v => Number(v) || 0, r2 = v => Math.round(v * 100) / 100, t = v => String(v ?? '').trim();
const sum = (l, f) => r2((l || []).reduce((s, x) => s + n(f(x)), 0));
export function wooInvoice(o, row = {}) {
  // abroad: شحن بره السعودية من غير ضريبة = مش سعر شامل، فمابنطلّعش منه ضريبة
  const b = o.billing || {}, a = o.shipping?.address_1 ? o.shipping : b, tax = n(o.total_tax);
  const pct = n((o.tax_lines || []).find(x => n(x.rate_percent))?.rate_percent) || (tax ? 15 : 0);
  return {
    ref: String(row.ref ?? o.number), number: String(o.number ?? o.id), currency: o.currency || 'SAR',
    orderDate: o.date_created_gmt ? o.date_created_gmt + 'Z' : null, issuedAt: o.date_paid_gmt ? o.date_paid_gmt + 'Z' : o.date_created_gmt ? o.date_created_gmt + 'Z' : null,
    payment: t(o.payment_method_title || o.payment_method), paid: o.date_paid_gmt || o.date_paid ? n(o.total) : 0,
    customer: { name: [a.first_name, a.last_name].map(t).filter(Boolean).join(' ') || [b.first_name, b.last_name].map(t).filter(Boolean).join(' '), phone: t(a.phone || b.phone), email: t(b.email),
      city: t(a.city), country: !a.country || a.country === 'SA' ? 'السعودية' : t(a.country), address: [a.address_1, a.address_2, a.postcode].map(t).filter(Boolean).join('، ') },
    ship: { courier: t(row.courier), tracking: t(row.tracking) },
    items: (o.line_items || []).map(i => { const q = n(i.quantity) || 1, sub = n(i.subtotal), st = n(i.subtotal_tax);
      return { name: t(i.name), qty: q, price: r2(sub / q), total: r2(sub), tax: tax ? r2(st) : null, taxPct: pct, withTax: tax ? r2(sub + st) : null, imgUrl: t(i.image?.src) }; }),
    abroad: !!a.country && a.country !== 'SA',
    subTotal: sum(o.line_items, i => i.subtotal), shipping: n(o.shipping_total), fees: sum(o.fee_lines, f => f.total), discount: n(o.discount_total), tax, taxPct: pct, total: n(o.total),
  };
}
