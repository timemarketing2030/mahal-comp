// دور الشخص في قسم جوه براند (نفس منطق firestore.rules ← role و src/core/permissions.js ← roleIn):
// المالك ومدير النظام = مدير. مدير البراند (brands[b].manager) = مدير كل الأقسام ما عدا الحسابات،
// حتى الأقسام اللي اتفعّلت بعد ما اتعلّم مدير براند. غير كده: الدور المكتوب في القسم.
// مالك البراند (brands[b].brandOwner، ودايمًا معاها manager) = كل اللي عند المدير جوه براندُه، وفوقه 4 اختيارات
// مدير النظام يقفلها من ownerOff: accounting (الحسابات)، connect (يربط بنفسه)، team (مدير البراند والأدوار الجاهزة)، traits (شكل البراند وخصائصه وإيه يظهر).
export const PRIVATE_MODULES = ['accounting'];
// للمالك ومدير النظام ومدير البراند بس: مفيش دور بيفتحها حتى لو مكتوب (نفس managersOnly في src/modules/index.js)
export const MANAGER_MODULES = ['suppliers'];
export const OWNER_OPTS = ['accounting', 'connect', 'team', 'traits'];
export const brandOwnerOf = (m, brandId) => { const b = brandId && m?.brands?.[brandId]; return !!b && b.brandOwner === true && b.manager === true; };
export const ownerCan = (m, brandId, what) => brandOwnerOf(m, brandId) && !(m.brands[brandId].ownerOff || []).includes(what);
// يربط متاجر وحسابات البراند ده: مدير النظام، أو مالك البراند جوه براندُه بس
export const canConnect = (m, brandId) => !!m && !m.disabled && !!brandId && (m.isAdmin === true || ownerCan(m, brandId, 'connect'));
export const canTraits = (m, brandId) => !!m && !m.disabled && !!brandId && (m.isAdmin === true || ownerCan(m, brandId, 'traits'));
export function modRole(m, brandId, mod) {
  if (!m) return null;
  if (m.isAdmin || m.isOwner) return 'manager';
  const b = m.brands?.[brandId];
  if (!b) return null;
  if (b.manager && (!PRIVATE_MODULES.includes(mod) || ownerCan(m, brandId, 'accounting'))) return 'manager';
  return MANAGER_MODULES.includes(mod) ? null : b.modules?.[mod] || null;
}
// ليه دور في القسم ده في أي براند؟
export const anyRole = (m, mod) => !!m && (m.isAdmin || m.isOwner || Object.keys(m.brands || {}).some(b => modRole(m, b, mod)));
