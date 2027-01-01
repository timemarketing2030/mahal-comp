// نسخة تلقائية من functions/src/task-stage.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// «المهمة واقفة فين»: من أوقات المهمة نفسها، أيًا كان المكان اللي اتعملت أو اتعلّمت منه (مهمة مباشرة، مهام الفريق، الشات، المساعد، ملاحظة على شغل).
// من غير firebase: السيرفر والواجهة والوضع التجريبي نفس المنطق.
// viewedAt = ظهرت على شاشة صاحبها، seenAt = داس «استلمت» (أو بدأ يعلّم فيها)، startedAt = داس «شغال عليها»، kids = اللي وزّعه منها على غيره (task-link.js)، stepAt = آخر مهمة فرعية اتعلّمت
export const STAGE_TIMES = ['at', 'assignedAt', 'viewedAt', 'seenAt', 'startedAt', 'stepAt', 'nudgedAt', 'reworkAt', 'reopenedAt', 'doneAt', 'followOkAt', 'approvedAt'];
export const msOf = v => (v == null ? 0 : v.toMillis ? v.toMillis() : v.toDate ? v.toDate().getTime() : typeof v.seconds === 'number' ? v.seconds * 1000 : new Date(v).getTime() || 0);
const isoOf = v => { const m = msOf(v); return m ? new Date(m).toISOString() : null; };
export const stageTimes = t => Object.fromEntries(STAGE_TIMES.filter(k => t[k]).map(k => [k, isoOf(t[k])]));

// بتتقفل من مكان الشغل نفسه (أو لوحدها)، فمفيش حد بيعتمدها. selfClose = نفس العلامة في القوايم اللي مابتبعتش ref
const SELF_CLOSE = ['plan', 'pieceEdit', 'socialHand', 'handoff', 'escalation', 'infScripts', 'push-setup'];
export const selfClosed = t => !!t?.selfClose || SELF_CLOSE.includes(t?.ref?.kind);
// خلصت وفعلًا فيه حد لازم يعتمدها: متابع، أو اللي اتبعتله الشغل، أو شخص تاني نزّلها (مش المنصة ولا المساعد ولا هو لنفسه)
export const needsOk = t => !!t?.done && !t.approvedAt && !t.cancelled && !selfClosed(t) && !!(t.follow || (t.reviewers || []).some(Boolean) || (String(t.by || '').includes('@') && t.by !== t.assignee));

// { key, icon, label, since, at? }: since = من امتى واقفة في المرحلة دي، at = المهمة الفرعية اللي واقف عندها
export function taskStage(t) {
  const S = t.steps || [], n = S.filter(s => s.done).length, cur = S.find(s => !s.done)?.text || '';
  const back = msOf(t.reworkAt), last = (...l) => Math.max(0, ...l.map(msOf));
  if (t.cancelled) return { key: 'cancelled', icon: '🚫', label: 'اتلغت', since: 0 };
  if (t.approvedAt) return { key: 'approved', icon: '👍', label: 'اتعتمدت', since: msOf(t.approvedAt) };
  if (t.done && t.followOkAt) return { key: 'done', icon: '👁️', label: 'المتابع اعتمدها ومستنية الاعتماد النهائي', at: t.byName || '', since: msOf(t.followOkAt) };
  if (t.done && !needsOk(t)) return { key: 'done', icon: '✅', label: 'خلصت', since: msOf(t.doneAt) };
  if (t.done) return { key: 'done', icon: '✅', label: t.follow ? 'خلصت ومستنية اعتماد المتابع' : 'خلصت ومستنية اعتماد', at: t.follow ? t.followName || '' : '', since: msOf(t.doneAt) };
  const re = back ? 'رجعت للتعديل، و' : '';
  if (n && msOf(t.stepAt || S.filter(s => s.done).map(s => s.done).sort().pop()) >= back) return { key: 'doing', icon: '🪜', label: `شغال فيها: ${n} من ${S.length}`, at: cur, since: last(t.stepAt, ...S.map(s => s.done), t.reopenedAt) };
  const K = t.seenAt ? (t.kids || []).filter(k => k.key !== 'cancelled') : [], wait = K.filter(k => !['done', 'approved'].includes(k.key));
  if (wait.length) return { key: 'doing', icon: '👥', label: `شغال عليها: ${K.length - wait.length} من ${K.length} خلص من اللي وزّعه`, at: `«${wait[0].title}» مع ${wait[0].assigneeName}`, since: last(t.startedAt || t.seenAt, t.reopenedAt) };
  if (K.length) return { key: 'doing', icon: '👥', label: 'اللي وزّعه خلص، وفاضل يقفلها', at: S.length ? cur : '', since: 0 };
  if (t.startedAt) return { key: 'doing', icon: '▶️', label: re + 'شغال عليها', at: S.length ? cur : '', since: last(t.startedAt, t.reopenedAt) };
  if (t.seenAt) return { key: 'got', icon: '✋', label: re + 'استلمها', at: S.length ? cur : '', since: last(t.seenAt, t.reopenedAt) };
  if (t.viewedAt) return { key: 'viewed', icon: '👁️', label: re + 'شافها ولسه مااستلمهاش', since: msOf(t.viewedAt) };
  return { key: 'new', icon: '⏳', label: re + 'لسه ماشافهاش', since: last(t.at, t.assignedAt, t.reworkAt) };
}
// «استلمت» أو الظهور على شاشة صاحبها. بيرجّع اللي يتكتب، أو null لو مفيش جديد. اللي بيتعلّم فيه شغل يبقى اتستلم
export const gotPatch = (t, now, viewOnly = false) => {
  const up = { ...(t.viewedAt ? {} : { viewedAt: now }), ...(viewOnly || t.seenAt ? {} : { seenAt: now }) };
  return Object.keys(up).length ? up : null;
};

// «الإنجاز» (لوحة الأمين العام): كام مهمة نزلت وكام اتقفلت كل يوم آخر n يوم بتوقيت الرياض. الملغية مابتتحسبش
const riyadhDay = ms => new Date(ms + 3 * 36e5).toISOString().slice(0, 10);
export function taskFlow(tasks, n = 14, now = Date.now()) {
  const days = Array.from({ length: n }, (_, i) => ({ date: riyadhDay(now - (n - 1 - i) * 864e5), opened: 0, closed: 0 })), by = Object.fromEntries(days.map(d => [d.date, d]));
  for (const t of tasks) {
    if (t.cancelled) continue;
    const a = msOf(t.at), d = t.done ? msOf(t.doneAt) : 0;
    if (a && by[riyadhDay(a)]) by[riyadhDay(a)].opened++;
    if (d && by[riyadhDay(d)]) by[riyadhDay(d)].closed++;
  }
  return days;
}


// «الرواس» للأمين العام من أيام الحسابات [{ date, revenue, ads, orders }]: نِسب وأعداد طلبات بس، من غير أي مبلغ.
// month/today = رواس الشهر والنهارده، last7/prev7 = آخر 7 أيام واللي قبلهم، best = أحسن يوم، days = رواس كل يوم (null = مفيش صرف)
export function roasView(days, day) {
  const ratio = l => { const ads = l.reduce((n, d) => n + (d.ads || 0), 0); return ads ? Math.round(l.reduce((n, d) => n + (d.revenue || 0), 0) / ads * 100) / 100 : null; };
  const upTo = days.filter(d => d.date <= day), list = upTo.map(d => ({ date: d.date, roas: ratio([d]), orders: d.orders || 0 }));
  const best = list.filter(d => d.roas != null).sort((a, b) => b.roas - a.roas)[0] || null;
  return { month: ratio(upTo), today: ratio(upTo.filter(d => d.date === day)), last7: ratio(upTo.slice(-7)), prev7: upTo.length > 7 ? ratio(upTo.slice(-14, -7)) : null,
    best: best && { date: best.date, roas: best.roas }, orders: { today: list.find(d => d.date === day)?.orders || 0, month: list.reduce((n, d) => n + d.orders, 0) }, days: list.map(({ date, roas }) => ({ date, roas })) };
}
