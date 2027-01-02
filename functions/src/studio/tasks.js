// مواعيد خطة المحتوى كمهام في تودو كل واحد: مهمة لكل دفعة (تصوير/تصميم/اعتماد) ولكل خطوة في الخطة نفسها، بميعادها.
// بتتعمل لوحدها، وميعادها بيتغيّر مع الخطة، وبتتقفل لوحدها لما الشغل يتسلّم فعلًا في الاستوديو. اللي يعلّمها «خلصت» والشغل واقف بترجع مفتوحة.
// التذكير يوم الميعاد والمتأخر والتصعيد لمدير البراند من taskFollowup زي أي مهمة. planTasks وdiffTasks صافيين ولهم اختبار.
import { STAGES, COLS, apply } from './engine.js';
import { planTimes, planDates, batchOf, batchList, rulesFor, PLAN_STAGES, addD, noDesign } from './times.js';

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
const nextM = d => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 1)).toISOString().slice(0, 7);
const nm = mk => MONTHS[+mk.slice(5, 7) - 1], unq = v => String(v ?? '').replace(/^'/, '');
export const dayName = d => `${DAYS[new Date(d + 'T12:00:00Z').getUTCDay()]} ${+d.slice(8, 10)}/${+d.slice(5, 7)}`;
const WORK = [['shoot', '🎥 التصوير', 'shooter'], ['raw_ok', '✅ اعتماد التصوير الخام', 'approver'], ['edit', '🎨 التصميم والمونتاج', 'designer'], ['final_ok', '✅ اعتماد التنفيذ', 'approver']];
const PLAN = { plan_draft: ['📅 اكتب خطة محتوى', 'اكتب الخطة وابعتها للمراجعة من تاب «الخطة الشهرية».'], plan_review: ['📅 راجع خطة محتوى', 'راجع الخطة وابعتها للاعتماد من تاب «الخطة الشهرية».'], both: ['📅 راجع واعتمد خطة محتوى', 'راجع الخطة واعتمدها من تاب «الخطة الشهرية»، والشغل يتوزّع على طول.'], plan_ok: ['📅 اعتمد خطة محتوى', 'اعتمد الخطة من تاب «الخطة الشهرية» عشان الشغل يتوزّع بمواعيده.'] };
const ADD = { plan_draft: '📅 عدّل الإضافة على خطة محتوى', plan_review: '📅 راجع الإضافة على خطة محتوى', both: '📅 راجع واعتمد الإضافة على خطة محتوى', plan_ok: '📅 اعتمد الإضافة على خطة محتوى' };
const DEAD = ['rejected', 'archived', 'merged'], AFTER = { shoot: ['raw_ok', 'edit', 'final_ok', 'ready', 'published', 'camp_ok', 'camp_ready', 'camp_done'], raw_ok: ['edit', 'final_ok', 'ready', 'published', 'camp_ok', 'camp_ready', 'camp_done'], edit: ['final_ok', 'ready', 'published', 'camp_ok', 'camp_ready', 'camp_done'], final_ok: ['ready', 'published', 'camp_ok', 'camp_ready', 'camp_done'] };
// مين اعتمد القطعة في الخطوة دي (من سجلها): آخر سطر «اعتماد … ← …»
const lastBy = (log, is) => { let l = log; try { l = typeof l === 'string' ? JSON.parse(l || '[]') : l; } catch { l = []; } return String((Array.isArray(l) ? l : []).filter(x => is(String(x?.text || ''))).pop()?.by || ''); };
const okBy = (log, k) => lastBy(log, t => t.startsWith(STAGES[k].label + ' ← '));
const pcs = n => `${n} ${n > 2 && n < 11 ? 'قطع' : 'قطعة'}`;
// عدد كل نوع: «6 بوست، 2 ريل»
const kinds = set => { const m = {}; set.forEach(i => { m[i.type || 'قطعة'] = (m[i.type || 'قطعة'] || 0) + 1; }); return Object.entries(m).map(([k, n]) => `${n} ${k}`).join('، '); };
const slug = e => String(e).replace(/\//g, '_');

// المهام المطلوبة دلوقتي من صفوف الاستوديو: [{ id, assignee, assigneeName, title, details, due, left, step, month }]
// rules = القواعد الشغالة للبراند (rulesFor في times.js)
export function planTasks(rows, rules, brandId, today) {
  const T = planTimes(rules), ix = Object.fromEntries(COLS.map((c, i) => [c, i])), out = [];
  const team = rows.filter(r => r.s === 'الفريق' && String(r.v?.[0] || '').includes('@') && String(r.v?.[3] || '').trim() !== 'لا')
    .map(r => ({ email: String(r.v[0]).toLowerCase().trim(), name: String(r.v[1] || r.v[0]), roles: String(r.v[2] || '').split(/[,،]/).map(x => x.trim()) }));
  const put = (role, key, month, t) => team.filter(p => p.roles.includes(role)).forEach(p => out.push({ id: slug(`plan~${brandId}~${month}~${key}~${p.email}`), assignee: p.email, assigneeName: p.name, ...(typeof t === 'function' ? t(p) : t) }));
  const items = rows.filter(r => r.s === 'الأفكار' && +r.o > 1 && /^\d{4}-\d{2}$/.test(unq(r.v?.[ix.plan]))).map(r => {
    let dl = r.v[ix.deadlines]; try { dl = typeof dl === 'string' ? JSON.parse(dl || '{}') : dl || {}; } catch { dl = {}; }
    return { id: String(r.v[0]), plan: unq(r.v[ix.plan]), stage: String(r.v[ix.stage]), needs_shoot: r.v[ix.needs_shoot], publish_date: unq(r.v[ix.publish_date]).slice(0, 10), title: String(r.v[ix.final_idea] || r.v[ix.summary] || '').split('\n')[0].slice(0, 70), type: String(r.v[ix.content_type] || ''), deadlines: dl, log: r.v[ix.log] };
  });
  const cur = today.slice(0, 7), next = nextM(today);
  // 1) الخطة نفسها: الشهر الجاي دايمًا، والحالي لو خطته لسه ماتعتمدتش
  if (!T.off) for (const month of [cur, next]) {
    const mine = items.filter(i => i.plan === month), st = mine.length ? (mine.find(i => PLAN_STAGES.includes(i.stage)) || mine[0]).stage : month === next ? 'plan_draft' : '';
    if (!PLAN_STAGES.includes(st)) continue;
    // إضافة على خطة معتمدة بتتسمّى إضافة، عشان ماتبانش إن الخطة اللي اتعتمدت رجعت. واللي معاه المراجعة والاعتماد بيخلّصهم بضغطة واحدة
    const wait = mine.filter(i => PLAN_STAGES.includes(i.stage)).length, add = wait && wait < mine.length;
    put(STAGES[st].role, st, month, p => { const key = st === 'plan_review' && p.roles.includes('approver') ? 'both' : st, [head, text] = PLAN[key];
      return { month, step: true, add: !!add, left: 1, title: add ? `${ADD[key]} ${nm(month)} (${wait} ${wait > 2 && wait < 11 ? 'قطع' : 'قطعة'})` : `${head} ${nm(month)}`, due: planDates(month, T)[st],
        details: `${add ? 'الخطة اللي اتعتمدت شغالة زي ما هي، ودي قطع جديدة عليها.\n' : ''}${text}\nالخطة كلها لازم تبقى معتمدة يوم ${dayName(planDates(month, T).plan_ok)}.` }; });
  }
  // الخطة اللي اتعتمدت: مين اعتمدها، عشان يبان عند باقي المعتمدين لما مهمتهم تتقفل
  out.planOk = Object.fromEntries([...new Set(items.map(i => i.plan))].filter(m => !items.some(i => i.plan === m && PLAN_STAGES.includes(i.stage))).map(m => [m, items.filter(i => i.plan === m).map(i => lastBy(i.log, t => /^(راجع و)?اعتمد الخطة الشهرية/.test(t))).filter(Boolean).pop() || '']));
  // 2) دفعات التنفيذ للخطط المعتمدة (من الشهر اللي فات لقدام)
  for (const month of [...new Set(items.map(i => i.plan))].filter(m => nextM(m + '-01') >= cur)) {
    const mine = items.filter(i => i.plan === month && !DEAD.includes(i.stage) && !PLAN_STAGES.includes(i.stage));
    const N = T.batches.length;
    for (const n of batchList(mine, N)) for (const [k, label, role] of WORK) {
      const set = mine.filter(i => batchOf(i, N) === n && !(['edit', 'final_ok'].includes(k) && noDesign(i)) && (!['shoot', 'raw_ok'].includes(k) || String(i.needs_shoot) !== 'لا'));
      // الاعتماد بيبان بس لما قطعة تبقى مستنياه فعلًا. اعتمدها أي حد = بتتقفل عند كل المعتمدين ومعاها اسمه، وبتفتح تاني مع القطع الجديدة
      const ok = k.endsWith('_ok'), past = set.filter(i => AFTER[k].includes(i.stage)), left = ok ? set.filter(i => i.stage === k) : set.filter(i => !AFTER[k].includes(i.stage));
      // اللي لسه ماتصوّرش مش على المصمم: بيدخل مهمته أول ما تصويره يتعتمد (ولو كانت اتقفلت بتفتح تاني)
      const wait = k === 'edit' ? left.filter(i => ['shoot', 'raw_ok'].includes(i.stage)) : [], mineN = set.length - wait.length;
      if (wait.length) left.splice(0, left.length, ...left.filter(i => !wait.includes(i)));
      const due = (left.length ? left : set).map(i => String(i.deadlines[k] || '').slice(0, 10)).filter(Boolean).sort().pop();
      if (!set.length || !due) continue;
      const line = i => [i.type, i.title].filter(Boolean).join(': '), head = `${label}: دفعة ${n} من خطة ${nm(month)}`;
      if (!ok) { put(role, `b${n}-${k}`, month, { month, left: left.length, due, ...(k === 'edit' ? { add: left.some(i => String(i.needs_shoot) !== 'لا'), idle: !past.length } : {}), title: `${head} (${k === 'edit' ? kinds(mineN ? set.filter(i => !wait.includes(i)) : set) : pcs(set.length)})`,
        details: 'بتتقفل لوحدها لما كل القطع تتسلّم من الاستوديو.\n' + (wait.length ? `وفيه ${kinds(wait)} عند التصوير، هيتضافوا هنا بعد ما يتصوّروا.\n` : '') + left.slice(0, 15).map(i => `• ${line(i)}${i.publish_date ? ` (نشر ${dayName(i.publish_date)})` : ''}`).join('\n') }); continue; }
      const who = past.map(i => [i, okBy(i.log, k)]).filter(x => x[1]), sum = {}; who.forEach(([, e]) => { sum[e] = (sum[e] || 0) + 1; });
      put(role, `b${n}-${k}`, month, { month, step: true, quiet: true, ok: true, left: left.length, due, okNote: who.length ? `👍 اعتمدها ${Object.entries(sum).map(([e, c]) => `${e} (${pcs(c)})`).join(' + ')}` : '', title: `${head} (${pcs(left.length || set.length)})`,
        details: [left.length ? 'القطع دي مستنية اعتمادك دلوقتي، وبتتقفل لوحدها أول ما أي معتمد يعتمدها.' : 'مفيش قطع مستنية اعتماد دلوقتي، وهتفتح لوحدها لما قطعة جديدة توصل.',
          ...left.slice(0, 15).map(i => `• ${line(i)}${i.publish_date ? ` (نشر ${dayName(i.publish_date)})` : ''}`), ...who.slice(0, 15).map(([i, e]) => `👍 ${line(i)} (اعتمدها ${e})`)].join('\n') });
    }
  }
  return out;
}

// الفرق بين المطلوب والموجود: { create: [مهمة], patch: [{ id, up }], close: [ids], tell: { إيميل: [مهام] } }
export function diffTasks(want, have, brandId, today, now) {
  const by = new Map(have.map(t => [t.id, t])), ids = new Set(want.map(t => t.id)), create = [], patch = [], close = [], tell = {};
  const say = t => { if (!t.quiet) (tell[t.assignee] ||= []).push(t); }, DONE = { done: true, doneAt: now, approvedAt: now, note: 'اتقفلت لوحدها: الشغل اتسلّم في الاستوديو' };
  for (const w of want) {
    const t = by.get(w.id), core = { title: w.title, details: w.details, assigneeName: w.assigneeName };
    const late = w.due <= today ? addD(today, 1) : w.due; // مهمة جديدة وميعادها عدّى: يوم من النهارده
    if (!t) { if (!w.left) continue; const due = w.step ? late : w.due;
      create.push({ id: w.id, ...core, assignee: w.assignee, brandId, module: 'content', due, priority: 'high', ref: { kind: 'plan', month: w.month, label: `خطة ${nm(w.month)}` }, by: 'system', byName: 'خطة المحتوى', done: false, at: now }); say({ ...w, due }); continue; }
    const up = {};
    for (const [k, v] of Object.entries(core)) if (t[k] !== v) up[k] = v;
    if (w.left && (t.done || t.cancelled)) { Object.assign(up, { done: false, cancelled: false, doneAt: null, approvedAt: null, note: null, reopenedAt: now, overdueNotified: false, escalatedAt: null, due: w.step ? late : w.due }); say({ ...w, due: up.due, back: !w.add }); }
    else if (!w.left && !t.done) { // اعتماد اتفتح ومفيش حاجة اتعتمدت (القطع لسه في الشغل أو رجعت): بيتشال من غير ما يتحسب «اتعتمدت»
      Object.assign(up, w.idle ? { ...DONE, approvedAt: null, cancelled: true, note: 'مستنية التصوير، وهتفتح لوحدها لما يخلص' } : !w.ok ? DONE : w.okNote ? { ...DONE, note: w.okNote } : { ...DONE, approvedAt: null, cancelled: true, note: 'مفيش قطع مستنية اعتماد دلوقتي' }); close.push(w.id); }
    else if (w.left && t.due !== w.due && (!w.step || w.due > today)) { Object.assign(up, { due: w.due, overdueNotified: false, escalatedAt: null }); say(w); }
    if (Object.keys(up).length) patch.push({ id: w.id, up });
  }
  for (const t of have) if (!ids.has(t.id) && !t.done && !t.cancelled) { const who = /~plan_(ok|review)~/.test(t.id) && want.planOk?.[t.ref?.month]; patch.push({ id: t.id, up: who ? { ...DONE, note: `👍 اعتمدها ${who}` } : DONE }); close.push(t.id); }
  return { create, patch, close, tell };
}
export const tellText = (list, brandName) => ({ title: `📅 مواعيدك في خطة المحتوى (${brandName})`,
  body: list.slice().sort((a, b) => a.due.localeCompare(b.due)).map(t => `${t.back ? '↩️ لسه مفتوحة: ' : ''}${t.title} ← ${dayName(t.due)}`).join('\n') });

// d = { db, WS, notifyUsers, clearNotices }. rows = صفوف الاستوديو لو موجودة عند اللي بينادي
export async function syncPlanTasks({ db, WS, notifyUsers, clearNotices }, brandId, brand, rows, today, general) {
  general ||= (await db.doc(WS).get()).data()?.planRules;
  rows ||= (await db.collection(`${WS}/brands/${brandId}/m/studio/rows`).where('s', 'in', ['الفريق', 'الأفكار']).get()).docs.map(d => d.data());
  const col = db.collection(`${WS}/tasks`), now = new Date();
  const have = (await col.where('brandId', '==', brandId).where('ref.kind', '==', 'plan').get()).docs.map(d => ({ id: d.id, ...d.data() }));
  const r = diffTasks(planTasks(rows, rulesFor(general, brand.modules?.content), brandId, today), have, brandId, today, now);
  const ops = [...r.create.map(({ id, ...t }) => b => b.set(col.doc(id), t)), ...r.patch.map(p => b => b.update(col.doc(p.id), p.up))];
  for (let i = 0; i < ops.length; i += 400) { const b = db.batch(); ops.slice(i, i + 400).forEach(f => f(b)); await b.commit(); }
  for (const id of r.close) for (const k of ['taskdue:', 'taskoverdue:']) await clearNotices(k + id);
  for (const [e, l] of Object.entries(r.tell)) await notifyUsers([e], { type: 'task', key: `studio:dates:${brandId}:${e}`, ...tellText(l, brand.name || brandId), long: true, brandId, link: '#/all/todo' }, { email: 'system', name: 'خطة المحتوى' });
  return { created: r.create.length, changed: r.patch.length };
}
// كل يوم الصبح لكل البراندات (بيتنادى من taskFollowup قبل التذكيرات) + تنبيه قبل الميعاد (planRemind، الافتراضي يوم)
export async function studioDaily(d, today) {
  const general = (await d.db.doc(d.WS).get()).data()?.planRules || {};
  for (const b of (await d.db.collection(`${d.WS}/brands`).get()).docs) {
    const brand = b.data(), c = brand.modules?.content;
    if (!c?.enabled || !(c.native || !c.legacyUrl)) continue;
    try {
      await syncPlanTasks(d, b.id, brand, null, today, general);
      const n = planTimes(rulesFor(general, c)).remind; if (!n) continue;
      const tom = (await d.db.collection(`${d.WS}/tasks`).where('brandId', '==', b.id).where('ref.kind', '==', 'plan').get()).docs.map(x => ({ id: x.id, ...x.data() })).filter(t => !t.done && !t.cancelled && t.due === addD(today, n));
      for (const t of tom) await d.notifyUsers([t.assignee], { type: 'task', key: 'taskdue:' + t.id, title: `⏰ ${n === 1 ? 'بكرة آخر ميعاد' : `باقي ${n === 2 ? 'يومين' : n + ' أيام'} على`}: ${t.title}`, body: t.details, brandId: b.id, link: '#/all/todo' }, { email: 'system', name: 'خطة المحتوى' });
    } catch (e) { console.warn('studioDaily', b.id, e.message); }
  }
}
export const PLAN_ACTIONS = ['save', 'advance', 'sendBack', 'pieceEdit', 'editUndo', 'reschedule', 'archiveIdea', 'unarchiveIdea', 'merge', 'planUpload', 'planEdit', 'planDecide', 'planRetime'];
export const rowsAfter = (docs, changes) => apply(docs, changes);
