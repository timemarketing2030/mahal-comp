// فريق تطبيق المبيعات بقى بيتعمل من فريق المنصة (الإدارة ← الفريق) بدل شاشته اللي جوه التطبيق.
// دور القسم في المنصة ← دور التطبيق: مدير القسم أو مدير النظام = مدير النظام، المالك أو مشاهد = مالك (قراية بس)،
// سيلز / خدمة عملاء / الاتنين = موظف بالاختصاصات دي. بيتكتب في config/team (managedBy: 'mahal')، والتطبيق بيعرض الفريق قراية بس.
import { remoteDb, salesReady } from '../../core/remote.js';

const ALL = ['cust', 'carts', 'sat', 'leads'];
// الموظف اللي من غير اختصاصات في التطبيق = كل الاختصاصات (زي التطبيق نفسه)
const scopeOf = (t, e) => { const x = (t.scope || {})[e]; return Array.isArray(x) && x.length ? x : ALL; };
export const AGENT_SCOPE = { sales_agent: ['cust', 'carts', 'leads'], service_agent: ['sat'], agent: ['cust', 'carts', 'sat', 'leads'] };

// cur: فريق التطبيق دلوقتي. مدير القسم اللي شغال موظف في التطبيق بيفضل موظف (عشان شغله وعملاؤه مايتشالوش)
export function wantedTeam(members, brandId, cur = {}) {
  const admins = [], names = {}, viewers = {}, reps = {}, scope = {};
  for (const m of members) {
    const e = String(m.email || '').toLowerCase(); if (!e || m.disabled) continue;
    const n = m.name || e.split('@')[0];
    const r = m.brands?.[brandId]?.modules?.sales;
    if (m.isOwner && r !== 'manager') viewers[e] = n;
    else if (r === 'manager' && (cur.reps || {})[e]) { reps[e] = n; scope[e] = scopeOf(cur, e); }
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
  r: Object.entries(t.reps || {}).map(([e]) => [e, [...scopeOf(t, e)].sort().join(',')]).sort() });

// الفرق بين فريق التطبيق دلوقتي وفريق المنصة، بكلام مفهوم
const SCOPE_AR = { cust: 'عملاء قدام', carts: 'سلات', sat: 'رضا', leads: 'متابعات' };
export function teamDiff(cur, want) {
  const role = (t, e) => (t.admins || []).includes(e) ? 'مدير النظام' : (t.viewers || {})[e] ? 'مالك' : (t.reps || {})[e] ? 'موظف (' + scopeOf(t, e).map(x => SCOPE_AR[x] || x).join('، ') + ')' : null;
  const all = new Set([...(cur.admins || []), ...Object.keys(cur.viewers || {}), ...Object.keys(cur.reps || {}), ...want.admins, ...Object.keys(want.viewers), ...Object.keys(want.reps)]);
  const out = [];
  for (const e of all) { const a = role(cur, e), b = role(want, e); if (a !== b) out.push({ email: e, from: a, to: b }); }
  return out;
}

export async function syncSalesTeam(store, brand, { force = false } = {}) {
  if (!salesReady(brand)) return { ok: true, changed: false };
  const R = await remoteDb(store, 'sales', brand), old = await R.one('config', 'team'), cur = old || {};
  if (R.native && !old) force = true; // براند جديد على المنصة: مفيش فريق قديم نسأل عنه
  const { team, problems } = wantedTeam(await store.members(), brand.id, cur);
  const same = canon(cur) === canon(team);
  if (same && cur.managedBy === 'mahal') return { ok: true, changed: false };
  if (problems.length) return { ok: false, problems };
  if (cur.managedBy !== 'mahal' && !force) return { ok: false, needsAdopt: true, diff: teamDiff(cur, team) };
  const ref = R.F.doc(R.db, 'config', 'team'), data = { ...team, managedBy: 'mahal', syncedAt: new Date().toISOString() };
  await (old ? R.F.updateDoc(ref, data) : R.F.setDoc(ref, data));
  return { ok: true, changed: true };
}
