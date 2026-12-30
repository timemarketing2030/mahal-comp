// ملف لوحده من غير مكتبات السيرفر، عشان الوضع التجريبي يفتحه في المتصفح
import { withOpts } from './item-options.js';

// اللي بيوصل لشاشة المجهز: من غير أسعار ولا لينك لوحة المتجر
export function packView(id, b) {
  const p = b.pack || {};
  return { id, channel: b.channel, status: p.status || 'new', at: p.at || null, byName: p.byName || '', note: p.note || '', seenAt: p.seenAt || null, doneAt: p.doneAt || null, doneBy: p.doneBy || '',
    orders: (b.orders || []).map(o => ({ ref: String(o.ref), customer: o.customer || '', city: o.city || '', courier: String(o.courier || '').replace(/\s*\(.*\)$/, ''), tracking: o.tracking || '', gift: !!o.gift, ...(o.invoice ? { invoice: true } : {}),
      ...(o.pickup ? { pickup: true, paid: !!o.paid, due: o.due || 0 } : {}), // المبلغ بس للي هيتحصّل من العميل في المحل
      items: Array.isArray(o.items) ? o.items.map(i => (typeof i === 'string' ? { name: i, qty: 1 } : withOpts({ name: i.name || '', qty: i.qty || 1 }, i.opts, i))) : o.items ? [{ name: String(o.items), qty: 1 }] : [], ready: !!p.ticks?.[String(o.ref)],
      // وقت تجهيز الطلب: وقت علامته، ولو التجميعة اتقفلت من غير علامة يبقى وقت القفل
      readyAt: typeof p.ticks?.[String(o.ref)] === 'string' ? p.ticks[String(o.ref)] : p.status === 'done' ? p.doneAt || null : null })) };
}
