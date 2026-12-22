// الترتيب المركزي للموظف المثالي من برّه القسم (لوحة المالك بتعرض أداء كل واحد من غير ما تفتح القسم).
// نفس خطوات computeCentral في index.js: قواعد كل براند + أرقام الشهر + الحضور من سجل الدخول + أرقام الاستوديو، وبعدين combineCentral.
import { mergeRules, starRolesOf, scoreMonth, combineCentral, attendanceFromSessions, workDaysIn, localParts, DEFAULT_RULES } from './rules.js';

const GENERAL = ['weights', 'cap', 'minDays', 'shiftStart', 'shiftEnd', 'tz', 'workDays', 'visibility', 'reward', 'trackSince', 'successMargin'];
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o?.[k] !== undefined).map(k => [k, o[k]]));
const parse = j => { try { return JSON.parse(j || '{}'); } catch { return {}; } };
const nextYm = ym => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
const dropNull = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v != null));
export const ymNow = () => localParts(new Date(), DEFAULT_RULES.tz).ymd.slice(0, 7);

export async function centralRows(store, brands, ym = ymNow()) {
  const ws = await store.workspace().catch(() => ({}));
  const central = parse(ws?.starRules);
  const rulesFor = o => mergeRules({ ...o, ...pick(central, GENERAL) });
  const CR = mergeRules(pick(central, GENERAL));
  const [members, sessions] = await Promise.all([
    store.members().catch(() => []),
    store.sessions ? store.sessions({ since: ym + '-01T00:00:00Z' }).catch(() => null) : null]);
  const end = nextYm(ym) + '-01T00:00:00Z';
  const auto = sessions ? attendanceFromSessions(CR, sessions.filter(s => s.start < end), ym, { people: members.map(m => m.email) }) : null;
  const final = ym < ymNow();
  const parts = await Promise.all(brands.map(async B => {
    const docs = coll => store.mdocs(B.id, 'star', coll).catch(() => []);
    const [cfg, inputs] = await Promise.all([docs('config'), docs('inputs')]);
    const R = rulesFor(parse(cfg.find(d => d.id === 'rules')?.json));
    const ppl = members.map(m => ({ email: m.email, name: m.name || m.email, roles: starRolesOf(R, m, B) })).filter(p => p.roles.length);
    const input = structuredClone(inputs.find(d => d.id === ym) || {});
    if (auto) for (const [e, a] of Object.entries(auto)) input.attendance = { ...input.attendance, [e]: { ...a, ...(input.attendance?.[e] || {}) } };
    if (B.modules?.content?.enabled && (B.modules?.content?.legacyUrl || B.modules?.content?.native)) {
      const studio = await import('../content/score.js').then(m => m.starInputs(store, ym, B)).catch(() => null);
      if (studio) for (const p of ppl.filter(x => x.roles.includes('content'))) {
        const c = studio[p.email.toLowerCase()]; if (!c) continue;
        const { name, returned, ...nums } = c;
        input.numbers = { ...input.numbers, [p.email]: { ...input.numbers?.[p.email], content: { ...dropNull(nums), ...dropNull(input.numbers?.[p.email]?.content) } } };
        if (returned != null && input.penalties?.[p.email]?.content?.returned == null)
          input.penalties = { ...input.penalties, [p.email]: { ...input.penalties?.[p.email], content: { ...input.penalties?.[p.email]?.content, returned } } };
      }
    }
    return { brand: { id: B.id, name: B.name }, rules: R, rows: scoreMonth(R, ppl, input, { workDays: workDaysIn(R, ym), final }), loads: input.loads || {} };
  }));
  return combineCentral(CR, parts, { final });
}
