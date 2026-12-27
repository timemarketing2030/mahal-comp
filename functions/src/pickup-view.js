// استلامات الفرع زي ما بتوصل للشاشات (من غير أي اعتماد على السيرفر، عشان الوضع التجريبي بيستخدمها). الشغل نفسه في pickups.js
import { withOpts } from './item-options.js';

export const PICKUP_DAYS = 14; // اللي اتسلّم بيفضل ظاهر كام يوم
export const pickupsCol = (db, WS, brandId) => db.collection(`${WS}/brands/${brandId}/pickups`);

// اللي بيوصل للشاشات: من غير الإجمالي ولا لينك المتجر، والمبلغ بس للي هيتحصّل من العميل
export const pickupView = p => ({ ref: String(p.ref), customer: p.customer || '', city: p.city || '', gift: !!p.gift, pickup: true, paid: !!p.paid, due: p.paid ? 0 : p.due || 0, state: p.state || 'wait', at: p.at || null,
  missedAt: p.missedAt || null, missedBy: p.missedBy || '', doneAt: p.doneAt || null, doneBy: p.doneBy || '', collected: p.collected || 0, closed: !!p.closedAt, statusError: p.statusError || null,
  items: (Array.isArray(p.items) ? p.items : p.items ? [p.items] : []).map(i => (typeof i === 'string' ? { name: i, qty: 1 } : withOpts({ name: i.name || '', qty: i.qty || 1 }, i.opts))) });

export async function listPickups(db, WS, brandId, days = PICKUP_DAYS) {
  const c = pickupsCol(db, WS, brandId), [open, fin] = await Promise.all([c.where('open', '==', true).get(), c.where('doneAt', '>=', new Date(Date.now() - days * 864e5).toISOString()).get()]);
  return [...open.docs.map(d => d.data()).sort((a, b) => String(a.at).localeCompare(String(b.at))), ...fin.docs.map(d => d.data()).filter(p => !p.open).sort((a, b) => String(b.doneAt).localeCompare(String(a.doneAt)))];
}
