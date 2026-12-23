// فريق الاستوديو من أدوار المنصة: المنطق (logic.cjs) بياخد الناس وتخصصاتهم من صفوف «الفريق» جوه بيانات البراند.
// أي حد ليه دور في «استوديو المحتوى» بيتعمله صف لوحده، فالبراند الجديد بيشتغل من أول يوم من غير تظبيط.
// التخصص: اللي مدير النظام اختاره للعضو في البراند (brands[b].studio)، وإلا الافتراضي بتاع دوره.
// الصفوف المنقولة من نظام قديم (من غير p) مابتتغيرش إلا لو اتحدد للعضو تخصص من الإدارة.
import { modRole } from '../roles.js';

export const TEAM = 'الفريق', IDEAS = 'الأفكار';
const TEAM_HEAD = ['email', 'الاسم', 'الأدوار', 'نشط', 'القسم', 'المسمى'];
export const SPECS = ['admin', 'approver', 'manager', 'writer', 'reviewer', 'shooter', 'designer', 'publisher', 'ads', 'adsok', 'tags', 'owner', 'member'];
export const ROLE_SPECS = {
  manager: ['admin', 'approver', 'reviewer', 'manager'],
  approver: ['approver', 'reviewer'],
  member: ['member', 'writer', 'shooter', 'designer', 'publisher', 'tags'],
  viewer: ['viewer'],
};
const custom = (m, b) => { const l = m?.brands?.[b]?.studio; return Array.isArray(l) ? l.filter(x => SPECS.includes(x)) : []; };

// تخصصات العضو في البراند (null = مالوش دور في الاستوديو)
export function specsOf(m, brandId) {
  const role = m && !m.disabled ? modRole(m, brandId, 'content') : null;
  if (!role) return null;
  const own = custom(m, brandId);
  if (own.length && role !== 'viewer') return own;
  if (m.isAdmin) return ['admin'];
  if (m.isOwner) return ['owner'];
  const base = ROLE_SPECS[role] || ROLE_SPECS.viewer;
  return role !== 'viewer' && ['media_buyer', 'manager'].includes(modRole(m, brandId, 'ads')) ? [...base, 'ads'] : base;
}

// الصفوف الناقصة أو اللي اتغيرت: rows = مستندات البراند دلوقتي، members = [{ email, … }], cols = أعمدة شيت الأفكار
export function teamPlan(rows, members, brandId, cols) {
  const out = [], by = new Map(rows.map(r => [r.id, r]));
  const put = (id, s, o, v, extra = {}) => out.push({ id, s, o, v, u: (by.get(id)?.u || 0) + 1, ...extra });
  if (!rows.some(r => r.s === IDEAS)) put('ideas__#head', IDEAS, 1, cols);
  const team = rows.filter(r => r.s === TEAM), people = team.filter(r => String(r.v?.[0] || '').includes('@'));
  if (!team.length) put('team__#head', TEAM, 1, TEAM_HEAD);
  const moved = people.some(r => !r.p); // فريق منقول من نظام قديم: المالك ومدير النظام مابيتضافوش لوحدهم
  let o = team.reduce((a, r) => Math.max(a, +r.o || 0), 1);
  for (const m of members) {
    const email = String(m.email || '').trim().toLowerCase();
    if (!email || email.includes('/')) continue;
    const old = people.find(r => String(r.v[0]).trim().toLowerCase() === email), specs = specsOf(m, brandId), own = custom(m, brandId).length > 0;
    if (!old) {
      if (!specs || (moved && (m.isAdmin || m.isOwner) && !own)) continue;
      put('team__' + email, TEAM, ++o, [email, m.name || email.split('@')[0], specs.join(','), 'نعم', '', ''], { p: true });
      continue;
    }
    if (!old.p && !(own && specs)) continue;
    const v = [old.v[0], m.name || old.v[1], specs ? specs.join(',') : old.v[2], specs ? 'نعم' : 'لا', old.v[4] || '', old.v[5] || ''];
    if (JSON.stringify(v) !== JSON.stringify([0, 1, 2, 3, 4, 5].map(i => old.v[i] ?? ''))) put(old.id, TEAM, old.o, v, { p: true });
  }
  const all = new Set(members.map(m => String(m.email || '').trim().toLowerCase())); // اللي اتشال من فريق المنصة
  for (const r of people) if (r.p && !all.has(String(r.v[0]).toLowerCase()) && r.v[3] !== 'لا') put(r.id, TEAM, r.o, [...r.v.slice(0, 3), 'لا', r.v[4] || '', r.v[5] || ''], { p: true });
  return out;
}
export const merge = (rows, plan) => { const by = new Map(rows.map(r => [r.id, r])); for (const p of plan) by.set(p.id, p); return [...by.values()]; };
