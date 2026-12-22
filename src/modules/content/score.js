// أرقام شغل المحتوى من الاستوديو: مصدر للموظف المثالي (مش تاب). التقييم نفسه مركزي في قسم «الموظف المثالي»،
// وهنا بس بنحسب أرقام كل شخص في الشهر بنفس حساب الاستوديو، بمفاتيح مقاييس دور «المحتوى» هناك.
// + كارت «جدول النشر الجاي» اللي بيظهر في تاب الخطة الشهرية (تخطيط، مش تقييم).
import { h } from '../../core/ui.js';
import { remoteDb } from '../../core/remote.js';
import { STAGES, piecesFrom, rolesOf } from './mine.js';
import * as M from './plan-model.js';

const iso = t => t?.toDate ? t.toDate().toISOString() : t;

// { email: { name, onTimePct, delivered, stars, ideas, replyMin, returned } } لشهر ym. القيمة null = مفيش بيانات للمقياس ده.
export async function starInputs(store, ym, brand) {
  const R = await remoteDb(store, 'studio', brand);
  const sheet = name => R.list('rows', R.F.where('s', '==', name)).catch(() => []);
  const [from, to] = M.monthRange(ym);
  const [ideaDocs, teamDocs, resDocs, chatDocs] = await Promise.all([sheet('الأفكار'), sheet('الفريق'), R.list('results').catch(() => []),
    R.list('chat', R.F.where('at', '>=', R.F.Timestamp.fromDate(new Date(from + 'T00:00:00+03:00')))).catch(() => [])]);
  const team = teamDocs.filter(r => String(r.v?.[0] || '').includes('@')).map(r => ({ email: String(r.v[0]).toLowerCase().trim(), name: String(r.v[1] || r.v[0]), roles: rolesOf(r) }));
  const results = Object.fromEntries(resDocs.map(d => [d.id, { ...d, at: iso(d.at) }]));
  const rows = M.scoreMonth(piecesFrom(ideaDocs), team, chatDocs.map(m => ({ ...m, at: iso(m.at) })), results, from, to, STAGES);
  return Object.fromEntries(rows.map(r => [r.email, M.starRow(r)]));
}

export function weeksCard(ideas, today, target) {
  const wk = M.weeksAhead(ideas, today, 4);
  return h('div', { class: 'card' }, h('strong', {}, '📅 جدول النشر الجاي'), h('span', { class: 'small muted', style: 'margin-inline-start:8px' }, `الهدف ${target} منشور في الأسبوع (من غير قطع الكامبينات)`),
    h('div', { class: 'sc-weeks' }, wk.map((w, k) => h('div', { class: 'sc-week' + (w.n >= target ? ' ok' : k ? ' short' : '') },
      h('b', {}, k === 0 ? 'الأسبوع ده' : k === 1 ? 'الأسبوع الجاي' : `بعد ${k} أسابيع`), h('div', { class: 'small muted' }, `${w.from.slice(5)} ← ${w.to.slice(5)}`),
      h('div', { style: 'font-size:1.3em' }, `${w.n} / ${target}`), h('div', { class: 'camp-bar' }, h('i', { style: `width:${Math.min(100, w.n / target * 100)}%` })),
      w.n < target ? h('div', { class: 'small', style: 'color:#b3261e' }, `ناقص ${target - w.n}`) : null))));
}
