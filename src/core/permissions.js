import { MODULES } from '../modules/index.js';
import { brandHas } from '../connectors/index.js';

// شكل العضو:
// { email, name, isOwner, isAdmin, brands: { <brandId>: { modules: { <moduleId>: <role> } } } }
// المالك ومدير النظام بيشوفوا كل حاجة. الباقي حسب دوره في كل قسم في كل براند.

export function brandsFor(member, brands) {
  if (!member) return [];
  brands = brands.filter(b => !b.archived);
  if (member.isOwner || member.isAdmin) return brands;
  return brands.filter(b => member.brands?.[b.id]);
}

export function roleIn(member, brandId, moduleId) {
  if (!member) return null;
  if (member.isOwner || member.isAdmin) return 'manager';
  const mods = member.brands?.[brandId]?.modules || {};
  if (mods[moduleId]) return mods[moduleId];
  const inh = MODULES.find(m => m.id === moduleId)?.inherit;
  return (inh && inh.map[mods[inh.from]]) || null;
}

// الأقسام اللي تظهر للشخص ده في البراند ده
export function modulesFor(member, brand) {
  return MODULES.filter(m => {
    if (m.scope === 'workspace') {
      if (m.adminOnly) return !!(member?.isAdmin || member?.isOwner);
      // anyRole: القسم بيظهر لو الشخص ليه دور في القسم ده في أي براند
      if (m.anyRole) return !!(member?.isAdmin || member?.isOwner || Object.values(member?.brands || {}).some(b => b?.modules?.[m.anyRole]));
      if (m.leaders) return isLeader(member);
      return true;
    }
    if (!m.always && brand.modules?.[m.id]?.enabled !== true) return false;
    if (m.requires && !m.requires.every(c => brandHas(brand, c))) return false;
    return m.always || (m.everyone && !!brandsFor(member, [brand]).length) || !!roleIn(member, brand.id, m.id);
  });
}

export function can(member, brandId, moduleId, minRole) {
  const role = roleIn(member, brandId, moduleId);
  if (!role) return false;
  if (role === 'manager') return true;
  const mod = MODULES.find(m => m.id === moduleId);
  const order = mod?.roles || [];
  return order.indexOf(role) >= order.indexOf(minRole);
}

// «قائد»: المالك أو مدير النظام أو مدير براند (brands[b].manager) أو مدير قسم في أي براند.
// هو اللي يستخدم المساعد الذكي وينزّل مهام. نفس قرار canUseAssistant في السيرفر (functions/src/assistant.js).
export function isLeader(member) {
  if (!member) return false;
  if (member.isOwner || member.isAdmin) return true;
  return Object.values(member.brands || {}).some(b => b?.manager || Object.values(b?.modules || {}).includes('manager'));
}
