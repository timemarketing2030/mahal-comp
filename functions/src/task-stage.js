// «المهمة واقفة فين»: من أوقات المهمة نفسها، أيًا كان المكان اللي اتعملت أو اتعلّمت منه (مهمة مباشرة، مهام الفريق، الشات، المساعد، ملاحظة على شغل).
// من غير firebase: السيرفر والواجهة والوضع التجريبي نفس المنطق.
// viewedAt = ظهرت على شاشة صاحبها، seenAt = داس «استلمت» (أو بدأ يعلّم فيها)، stepAt = آخر مهمة فرعية اتعلّمت
export const STAGE_TIMES = ['at', 'viewedAt', 'seenAt', 'stepAt', 'nudgedAt', 'reworkAt', 'reopenedAt', 'doneAt', 'approvedAt'];
export const msOf = v => (v == null ? 0 : v.toMillis ? v.toMillis() : v.toDate ? v.toDate().getTime() : typeof v.seconds === 'number' ? v.seconds * 1000 : new Date(v).getTime() || 0);
const isoOf = v => { const m = msOf(v); return m ? new Date(m).toISOString() : null; };
export const stageTimes = t => Object.fromEntries(STAGE_TIMES.filter(k => t[k]).map(k => [k, isoOf(t[k])]));

// { key, icon, label, since, at? }: since = من امتى واقفة في المرحلة دي، at = المهمة الفرعية اللي واقف عندها
export function taskStage(t) {
  const S = t.steps || [], n = S.filter(s => s.done).length, cur = S.find(s => !s.done)?.text || '';
  const back = msOf(t.reworkAt), last = (...l) => Math.max(0, ...l.map(msOf));
  if (t.cancelled) return { key: 'cancelled', icon: '🚫', label: 'اتلغت', since: 0 };
  if (t.approvedAt) return { key: 'approved', icon: '👍', label: 'اتعتمدت', since: msOf(t.approvedAt) };
  if (t.done) return { key: 'done', icon: '✅', label: 'خلصت ومستنية اعتماد', since: msOf(t.doneAt) };
  const re = back ? 'رجعت للتعديل، و' : '';
  if (n && msOf(t.stepAt || S.filter(s => s.done).map(s => s.done).sort().pop()) >= back) return { key: 'doing', icon: '🪜', label: `شغال فيها: ${n} من ${S.length}`, at: cur, since: last(t.stepAt, ...S.map(s => s.done), t.reopenedAt) };
  if (t.seenAt) return { key: 'got', icon: '✋', label: re + 'استلمها', at: S.length ? cur : '', since: last(t.seenAt, t.reopenedAt) };
  if (t.viewedAt) return { key: 'viewed', icon: '👁️', label: re + 'شافها ولسه مااستلمهاش', since: msOf(t.viewedAt) };
  return { key: 'new', icon: '⏳', label: re + 'لسه ماشافهاش', since: last(t.at, t.reworkAt) };
}
// «استلمت» أو الظهور على شاشة صاحبها. بيرجّع اللي يتكتب، أو null لو مفيش جديد. اللي بيتعلّم فيه شغل يبقى اتستلم
export const gotPatch = (t, now, viewOnly = false) => {
  const up = { ...(t.viewedAt ? {} : { viewedAt: now }), ...(viewOnly || t.seenAt ? {} : { seenAt: now }) };
  return Object.keys(up).length ? up : null;
};
