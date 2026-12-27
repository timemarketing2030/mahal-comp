// تذكير مواعيد خطة المحتوى كل يوم الصبح (بيتنادى من taskFollowup): الخطة نفسها قبل يوم تسليمها، وتصوير/تصميم/اعتماد قطع الخطة.
// كل واحد بياخد إشعار واحد للبراند (بيتحدّث بدل ما يتكرر)، ولما اللي عليه يخلص الإشعار بيتشال. dueNotices صافي وله اختبار.
import { STAGES, COLS } from './engine.js';
import { planTimes, planDates, PLAN_STAGES, WORK_STAGES, addD } from './times.js';

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const nextM = d => { const x = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7), 1)); return x.toISOString().slice(0, 7); };
const dm = d => `${+d.slice(8, 10)} ${MONTHS[+d.slice(5, 7) - 1]}`;
const DO = { none: 'اكتب الخطة وابعتها للمراجعة', plan_draft: 'الخطة رجعت بملاحظات، عدّلها وابعتها', plan_review: 'راجع الخطة وابعتها للاعتماد', plan_ok: 'اعتمد الخطة عشان الشغل يتوزّع' };

// rows = صفوف استوديو البراند، content = إعدادات القسم. بيرجّع { send: [{ to, key, title, body }], clear: [{ to, key }] }
export function dueNotices(rows, content, brandId, brandName, today) {
  const T = planTimes(content), send = [], clear = [];
  const team = rows.filter(r => r.s === 'الفريق' && String(r.v?.[0] || '').includes('@') && String(r.v?.[3] || '').trim() !== 'لا')
    .map(r => ({ email: String(r.v[0]).toLowerCase().trim(), roles: String(r.v[2] || '').split(/[,،]/).map(x => x.trim()) }));
  const who = role => team.filter(t => t.roles.includes(role)).map(t => t.email);
  const ix = Object.fromEntries(COLS.map((c, i) => [c, i]));
  const items = rows.filter(r => r.s === 'الأفكار' && +r.o > 1 && /^\d{4}-\d{2}$/.test(String(r.v?.[ix.plan] || '').replace(/^'/, ''))).map(r => {
    let dl = r.v[ix.deadlines]; try { dl = typeof dl === 'string' ? JSON.parse(dl || '{}') : dl || {}; } catch { dl = {}; }
    return { plan: String(r.v[ix.plan]).replace(/^'/, ''), stage: String(r.v[ix.stage]), snooze: String(r.v[ix.snooze_until] || '').replace(/^'/, '').slice(0, 10), dl };
  });
  // 1) الخطة: الشهر الجاي دايمًا، والشهر الحالي لو خطته لسه واقفة في المراجعة أو الاعتماد
  const planNote = {};
  if (!T.off) for (const month of [today.slice(0, 7), nextM(today)]) {
    const mine = items.filter(i => i.plan === month), st = mine.length ? mine[0].stage : 'none';
    if (mine.length ? !PLAN_STAGES.includes(st) : month === today.slice(0, 7)) continue;
    const dates = planDates(month, T), due = dates[st === 'none' ? 'plan_draft' : st];
    if (today < addD(due, -2)) continue;
    const role = st === 'none' ? 'writer' : STAGES[st].role, name = MONTHS[+month.slice(5, 7) - 1];
    const when = today > due ? `ميعادها كان ${dm(due)}` : today === due ? 'ميعادها النهارده' : `ميعادها ${dm(due)}`;
    for (const e of who(role)) planNote[e] = { title: `📅 خطة محتوى ${name} (${brandName}): ${when}`, body: `${DO[st]}. الخطة كلها لازم تبقى معتمدة يوم ${dm(dates.plan_ok)}.` };
    // المتأخر بيوصل كمان للمعتمد والمتابعة (المالك لأ)
    if (today > dates.plan_ok) for (const e of [...who('approver'), ...who('manager').filter(x => !who('owner').includes(x))]) planNote[e] ||= { title: `📅 خطة محتوى ${name} (${brandName}) متأخرة`, body: `كان لازم تبقى معتمدة ${dm(dates.plan_ok)}. واقفة عند: ${st === 'none' ? 'الكتابة' : STAGES[st].label}.` };
  }
  // 2) قطع الخطة اللي عند كل واحد: متأخر، النهارده، بكرة
  for (const t of team) {
    const n = { late: 0, today: 0, tom: 0 }, at = {};
    for (const i of items) {
      const d = String(i.dl[i.stage] || '').slice(0, 10);
      if (!WORK_STAGES.includes(i.stage) || !t.roles.includes(STAGES[i.stage].role) || !d || i.snooze > today || d > addD(today, 1)) continue;
      n[d < today ? 'late' : d === today ? 'today' : 'tom']++; at[STAGES[i.stage].label] = (at[STAGES[i.stage].label] || 0) + 1;
    }
    const total = n.late + n.today + n.tom, key = `studio:due:${brandId}:${t.email}`, pk = `studio:plan:${brandId}:${t.email}`;
    if (total) send.push({ to: t.email, key, title: `⏰ ${total} قطعة محتوى ميعادها ${n.late === total ? 'عدّى' : 'قرّب'} (${brandName})`,
      body: [n.late && `متأخر: ${n.late}`, n.today && `النهارده: ${n.today}`, n.tom && `بكرة: ${n.tom}`].filter(Boolean).join('، ') + ' — ' + Object.entries(at).map(([k, v]) => `${k} ${v}`).join('، ') });
    else clear.push({ to: t.email, key });
    if (planNote[t.email]) send.push({ to: t.email, key: pk, ...planNote[t.email] }); else clear.push({ to: t.email, key: pk });
  }
  return { send, clear };
}

export async function studioDue(db, WS, notifyUsers, clearNotices, today) {
  let sent = 0;
  for (const b of (await db.collection(`${WS}/brands`).get()).docs) {
    const c = b.data().modules?.content;
    if (!c?.enabled || !(c.native || !c.legacyUrl)) continue;
    try {
      const rows = (await db.collection(`${WS}/brands/${b.id}/m/studio/rows`).where('s', 'in', ['الفريق', 'الأفكار']).get()).docs.map(d => d.data());
      const r = dueNotices(rows, c, b.id, b.data().name || b.id, today);
      for (const x of r.clear) await clearNotices(x.key, { to: [x.to] });
      for (const x of r.send) { await notifyUsers([x.to], { type: 'content', title: x.title, body: x.body, key: x.key, brandId: b.id, link: `#/${b.id}/content` }, { email: 'system', name: 'المنصة' }); sent++; }
    } catch (e) { console.warn('studioDue', b.id, e.message); }
  }
  return sent;
}
