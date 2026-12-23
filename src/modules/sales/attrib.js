// مبيعات فريق السيلز في الحسابات: تطبيق المبيعات على Firebase تاني، فمدير المبيعات (أو المالك/مدير النظام) لما يفتح
// المبيعات أو الحسابات، المتصفح بيقرا الطلبات اللي الموظفين علّموها «اشترى» برقم الطلب (followups src=rep)
// ويبعتها للسيرفر (salesAttr) يسجلها باسم الموظف. مرة كل ساعة بالكتير. أي براند ليه تطبيق مبيعات مربوط.
import { remoteDb, salesReady } from '../../core/remote.js';
import { roleIn } from '../../core/permissions.js';

const EVERY = 60 * 60e3;
export function canSyncAttrib(brand, member) {
  return salesReady(brand) && roleIn(member, brand.id, 'sales') === 'manager';
}
export async function syncSalesAttrib(store, brand, { force = false } = {}) {
  const key = 'mahal_attr_' + brand.id;
  if (!force && Date.now() - (+localStorage.getItem(key) || 0) < EVERY) return null;
  const R = await remoteDb(store, 'sales', brand);
  const fus = await R.list('followups', R.F.where('src', '==', 'rep'));
  const rows = fus.map(f => ({ order: String(f.order || f.id.replace(/^r/, '')), by: f.soldBy || f.rep, at: f.orderAt || null, phone: f.p || '' })).filter(r => r.order && r.by);
  const out = await store.call('salesAttr', { brandId: brand.id, rows });
  localStorage.setItem(key, String(Date.now()));
  return out;
}
