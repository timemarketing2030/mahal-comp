// ربط كامبينز الاستوديو بحملات منصات الإعلان (منطق صافي): بالاختيار اليدوي (عمود ads)، وإلا بالاسم لوحده.
const norm = v => String(v || '').toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '');
export const adKey = c => `${c.platform}:${c.campaignId}`;
const r2 = x => Math.round(x * 100) / 100;
// { list: حملاتها في الفترة، auto: اتربطت بالاسم، ids: المتختارة }
export function linkedAds(camp, campaigns = []) {
  const raw = String(camp.ads || '').trim(), ids = raw && raw !== '-' ? raw.split(',').filter(Boolean) : [];
  if (raw) return { ids, auto: false, list: campaigns.filter(c => ids.includes(adKey(c))) };
  const n = norm(camp.name); if (n.length < 4) return { ids, auto: true, list: [] };
  return { ids, auto: true, list: campaigns.filter(c => { const a = norm(c.name); return a === n || a.includes(n); }) };
}
export function adTotals(list) {
  const t = { spend: 0, purchases: 0, value: 0, orders: 0, revenue: 0 };
  for (const c of list) for (const k in t) t[k] += +c[k] || 0;
  return { ...t, roas: t.spend && t.orders ? r2(t.revenue / t.spend) : null, platRoas: t.spend && t.value ? r2(t.value / t.spend) : null };
}
// القطع بالمكان: اترفعت، جاهزة للرفع (اتعتمدت)، مستنية الاعتماد، ولسه بتتعمل
export function campSteps(pieces) {
  const live = pieces.filter(p => !['rejected', 'archived', 'merged'].includes(p.stage)), n = (...s) => live.filter(p => s.includes(p.stage)).length;
  const up = n('camp_done'), ready = n('camp_ready'), wait = n('camp_ok'), held = n('camp_hold');
  return { up, ready, wait, held, work: live.length - up - ready - wait - held, total: live.length };
}
// الشغل الجاهز الأول، عشان الميديا باير يشوف اللي يرفعه
const ORD = ['camp_ready', 'camp_ok', 'camp_done'];
export const showFirst = pieces => pieces.filter(p => !['rejected', 'archived', 'merged'].includes(p.stage)).sort((a, b) => (ORD.indexOf(a.stage) + 1 || 9) - (ORD.indexOf(b.stage) + 1 || 9));
