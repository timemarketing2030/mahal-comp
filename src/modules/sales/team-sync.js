// فريق تطبيق المبيعات بقى بيتعمل من فريق المنصة (الإدارة ← الفريق) بدل شاشته اللي جوه التطبيق.
// دور القسم في المنصة ← دور التطبيق: مدير القسم أو مدير النظام = مدير النظام، المالك أو مشاهد = مالك (قراية بس)،
// سيلز / خدمة عملاء / الاتنين = موظف بالاختصاصات دي. بيتكتب في config/team (managedBy: 'mahal')، والتطبيق بيعرض الفريق قراية بس.
import { remoteDb } from '../../core/remote.js';

export const AGENT_SCOPE = { sales_agent: ['cust', 'carts', 'leads'], service_agent: ['sat'], agent: ['cust', 'carts', 'sat', 'leads'] };

export function wantedTeam(members, brandId) {
  const admins = [], names = {}, viewers = {}, reps = {}, scope = {};
  for (const m of members) {
    const e = String(m.email || '').toLowerCase(); if (!e || m.disabled) continue;
    const n = m.name || e.split('@')[0];
    const r = m.brands?.[brandId]?.modules?.sales;
    if (m.isOwner && r !== 'manager') viewers[e] = n;
    else if (m.isAdmin || r === 'manager') { admins.push(e); names[e] = n; }
    else if (r === 'viewer') viewers[e] = n;
    else if (AGENT_SCOPE[r]) { reps[e] = n; scope[e] = AGENT_SCOPE[r]; }
  }
  const problems = [];
  if (!Object.keys(reps).some(e => scope[e].includes('carts'))) problems.push('لازم يبقى فيه موظف سيلز واحد على الأقل (السلات).');
  if (!Object.keys(reps).some(e => scope[e].includes('sat'))) problems.push('لازم يبقى فيه موظف خدمة عملاء واحد على الأقل (الرضا).');
  return { team: { admins: admins.sort(), names, viewers, reps, scope }, problems };
}

const canon = t => JSON.stringify({ a: [...(t.admins || [])].sort(), v: Object.keys(t.viewers || {}).sort(),
  r: Object.entries(t.reps || {}).map(([e]) => [e, [...((t.scope || {})[e] || [])].sort().join(',')]).sort() });

// الفرق بين فريق التطبيق دلوقتي وفريق المنصة، بكلام مفهوم
export function teamDiff(cur, want) {
  const role = (t, e) => (t.admins || []).includes(e) ? 'مدير النظام' : (t.viewers || {})[e] ? 'مالك' : (t.reps || {})[e] ? 'موظف (' + ((t.scope || {})[e] || []).join('،') + ')' : null;
  const all = new Set([...(cur.admins || []), ...Object.keys(cur.viewers || {}), ...Object.keys(cur.reps || {}), ...want.admins, ...Object.keys(want.viewers), ...Object.keys(want.reps)]);
  const out = [];
  for (const e of all) { const a = role(cur, e), b = role(want, e); if (a !== b) out.push({ email: e, from: a, to: b }); }
  return out;
}

export async function syncSalesTeam(store, brandId, { force = false } = {}) {
  const R = await remoteDb(store, 'sales');
  const cur = (await R.one('config', 'team')) || {};
  const { team, problems } = wantedTeam(await store.members(), brandId);
  const same = canon(cur) === canon(team);
  if (same && cur.managedBy === 'mahal') return { ok: true, changed: false };
  if (problems.length) return { ok: false, problems };
  if (cur.managedBy !== 'mahal' && !force) return { ok: false, needsAdopt: true, diff: teamDiff(cur, team) };
  await R.F.updateDoc(R.F.doc(R.db, 'config', 'team'), { ...team, managedBy: 'mahal', syncedAt: new Date().toISOString() });
  return { ok: true, changed: true };
}
