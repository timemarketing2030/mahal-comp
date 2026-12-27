// دور الشخص في قسم جوه براند (نفس منطق firestore.rules ← role و src/core/permissions.js ← roleIn):
// المالك ومدير النظام = مدير. مدير البراند (brands[b].manager) = مدير كل الأقسام ما عدا الحسابات،
// حتى الأقسام اللي اتفعّلت بعد ما اتعلّم مدير براند. غير كده: الدور المكتوب في القسم.
export const PRIVATE_MODULES = ['accounting', 'suppliers'];
// للمالك ومدير النظام بس: مفيش دور بيفتحها حتى لو مكتوب (نفس bossOnly في src/modules/index.js)
export const BOSS_MODULES = ['suppliers'];
export function modRole(m, brandId, mod) {
  if (!m) return null;
  if (m.isAdmin || m.isOwner) return 'manager';
  if (BOSS_MODULES.includes(mod)) return null;
  const b = m.brands?.[brandId];
  if (!b) return null;
  if (b.manager && !PRIVATE_MODULES.includes(mod)) return 'manager';
  return b.modules?.[mod] || null;
}
// ليه دور في القسم ده في أي براند؟
export const anyRole = (m, mod) => !!m && (m.isAdmin || m.isOwner || Object.keys(m.brands || {}).some(b => modRole(m, b, mod)));
