// أدوار العضو بالكلام: سطر واحد (كارت العضو في الإدارة) أو براند براند («صلاحياتي» في حسابي).
import { MODULES, ROLE_LABELS } from './index.js';

export const topRole = m => m.isOwner ? 'المالك: كل البراندات وكل الأقسام' : m.isAdmin ? 'مدير نظام: كل البراندات وكل الأقسام' : null;
// live: الأقسام المفعّلة في البراند بس (اللي العضو شايفها فعلًا)
export function brandRoles(m, b, { live = false } = {}) {
  const x = m.brands?.[b.id]; if (!x) return null;
  const mods = Object.entries(x.modules || {}).map(([id, r]) => {
    const mod = MODULES.find(y => y.id === id && y.scope === 'brand' && !y.always && !y.follows);
    return mod && (!live || b.modules?.[id]?.enabled) ? `${mod.icon} ${mod.name}: ${ROLE_LABELS[r] || r}` : null;
  }).filter(Boolean);
  return [x.brandOwner ? '🔑 مالك البراند' : x.manager ? '👑 مدير البراند' : null, x.secretary ? '🏛️ الأمين العام' : null, x.follower ? '👁️ متابع الفريق' : null, ...mods].filter(Boolean);
}
export function rolesLine(m, brandList) {
  const top = topRole(m); if (top) return top;
  const parts = brandList.map(b => { const r = brandRoles(m, b); return r && `${b.name}: ${r.join(' · ')}`; }).filter(Boolean);
  return parts.length ? parts.join(' — ') : 'لسه مالوش أي دور';
}
