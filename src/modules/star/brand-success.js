// «نجاح البراند»: رقم لوحده لمدير البراند، برّه ترتيب الموظفين (قرار اسلام 2026-12-22). بيبان للمالك ومدير النظام بس لأن فيه الربح.
// 3 أجزاء بوزن متساوي: المبيعات قدام تارجت الشهر + صافي الربح + متوسط أداء الفريق. الجزء اللي رقمه مش متاح بيتشال والباقي بيتوزّع عليه.
// ملف صافي (من غير متصفح ولا Firebase) عشان يتختبر.
import { goalsCfg } from '../ads/goals-model.js';

const clamp = v => Math.max(0, Math.min(1, v));

// brand: مستند البراند · sum: البراند من accountingSummary (من أول الشهر لحد to) · rows: الترتيب المركزي · managers: إيميلات مديري البراند ده
export function brandSuccess({ brand, sum = null, rows = [], managers = [], to, marginTarget = 10 }) {
  const ym = to.slice(0, 7), [y, m] = ym.split('-').map(Number);
  const month = new Date(Date.UTC(y, m, 0)).getUTCDate(), T = sum?.totals;
  const target = goalsCfg(brand.modules?.ads || {}, ym).target;
  const due = target ? target * +to.slice(8, 10) / month : null; // المطلوب لحد النهارده مش الشهر كله
  const team = rows.filter(r => r.score != null && !managers.includes(r.email) && r.roles.some(x => x.brandId === brand.id));
  const margin = T?.revenue > 0 ? T.net / T.revenue : T && T.net < 0 ? -1 : null;
  const parts = [
    { id: 'sales', label: 'المبيعات', ratio: T && due ? clamp(T.revenue / due) : null, why: T ? 'مفيش تارجت مبيعات' : 'الحسابات مش متاحة' },
    { id: 'profit', label: 'الربح', ratio: margin == null || !(marginTarget > 0) ? null : clamp(margin * 100 / marginTarget), why: T ? 'مفيش مبيعات' : 'الحسابات مش متاحة' },
    { id: 'team', label: 'الفريق', ratio: team.length ? clamp(team.reduce((a, r) => a + r.score, 0) / team.length / 100) : null, why: 'مفيش أرقام للفريق' },
  ];
  const ok = parts.filter(p => p.ratio != null);
  return { brandId: brand.id, brandName: brand.name, managers, parts, partial: ok.length < parts.length, target, due, revenue: T?.revenue ?? null, net: T?.net ?? null,
    score: ok.length ? Math.round(100 * ok.reduce((a, p) => a + p.ratio, 0) / ok.length) : null };
}

export const successText = s => s.parts.map(p => `${p.label} ${p.ratio == null ? '— (' + p.why + ')' : Math.round(p.ratio * 100) + '%'}`).join(' · ');

export const managersOf = (members, brandId) => members.filter(m => !m.isOwner && !m.isAdmin && m.brands?.[brandId]?.manager && !m.brands[brandId].brandOwner); // مالك البراند مابيتقيّمش
