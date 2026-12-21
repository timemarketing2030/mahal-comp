// «التقييم» في استوديو المحتوى (للمالك والمتابعة والمدير): تقييم الفريق الشهري بنفس حساب الاستوديو
// (سلّم كام، في الميعاد، رجعتله، النجوم، سرعة الرد على المنشن، الأفكار) + جدول النشر للأسابيع الجاية مقابل الهدف.
import { h, empty } from '../../core/ui.js';
import { remoteDb } from '../../core/remote.js';
import { STAGES, piecesFrom, rolesOf } from './mine.js';
import * as M from './plan-model.js';

const ryToday = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
const iso = t => t?.toDate ? t.toDate().toISOString() : t;

export async function render(ctx) {
  const { store } = ctx;
  const root = h('div', {}, h('div', { class: 'loading' }, 'بيحمّل من الاستوديو…'));
  (async () => {
    try {
      const R = await remoteDb(store, 'studio');
      const em = String(ctx.viewAs?.email || R.email || '').toLowerCase();
      const me = await R.one('rows', 'team__' + em);
      if (!me) return root.replaceChildren(empty('إيميلك مش في فريق الاستوديو.'));
      if (!['owner', 'manager', 'admin'].some(r => rolesOf(me).includes(r))) return root.replaceChildren(h('div', { class: 'card' }, empty('تقييم الفريق للمالك والمتابعة ومدير النظام بس.')));
      const sheet = name => R.list('rows', R.F.where('s', '==', name)).catch(() => []);
      const today = ryToday(), now = today.slice(0, 7), prev = M.addMonth(now, -1);
      let month = +today.slice(8) <= 5 ? prev : now;
      const [ideaDocs, teamDocs, resDocs, settings] = await Promise.all([sheet('الأفكار'), sheet('الفريق'), R.list('results').catch(() => []), R.one('settings', 'studio').catch(() => null)]);
      const ideas = piecesFrom(ideaDocs);
      const team = teamDocs.filter(r => String(r.v?.[0] || '').includes('@')).map(r => ({ email: String(r.v[0]).toLowerCase().trim(), name: String(r.v[1] || r.v[0]), roles: rolesOf(r) }));
      const results = Object.fromEntries(resDocs.map(d => [d.id, { ...d, at: iso(d.at) }]));
      const target = Math.max(1, parseInt(settings?.postsPerWeek, 10) || 4);
      const th = t => h('th', {}, t), td = (...c) => h('td', {}, ...c);

      const draw = async () => {
        const [from, to] = M.monthRange(month);
        const chat = (await R.list('chat', R.F.where('at', '>=', R.F.Timestamp.fromDate(new Date(from + 'T00:00:00+03:00')))).catch(() => [])).map(m => ({ ...m, at: iso(m.at) }));
        const list = M.scoreMonth(ideas, team, chat, results, from, to, STAGES).sort((a, b) => b.done - a.done);
        const wk = M.weeksAhead(ideas, today, 4);
        const pick = h('select', { onchange: e => { month = e.target.value; draw(); } }, [now, prev, M.addMonth(now, -2)].map(m => h('option', { value: m, selected: m === month }, M.monthName(m) + (m === now ? ' (لحد النهارده)' : ''))));
        root.replaceChildren(
          h('div', { class: 'card' }, h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:center' }, h('strong', {}, '📋 تقييم الفريق الشهري'), pick),
            list.length ? h('div', { class: 'tw', style: 'overflow-x:auto;margin-top:8px' }, h('table', { class: 'sc-table' },
              h('tr', {}, ['الاسم', 'سلّم', 'في الميعاد', 'رجعتله', 'متوسط النجوم', 'سرعة الرد على المنشن', 'أفكار (اتقبل/الكل)'].map(th)),
              list.map(r => h('tr', {}, td(h('b', {}, r.name)), td(String(r.done)),
                td(r.onTimePct == null ? '—' : h('span', {}, h('b', { style: 'color:' + (r.onTimePct >= 80 ? '#2e7d32' : r.onTimePct >= 60 ? '#b26a00' : '#b3261e') }, r.onTimePct + '%'), h('small', { class: 'muted' }, ` (${r.onTime}/${r.withDue})`))),
                td(r.returned ? String(r.returned) : '—'), td(r.avgStars == null ? '—' : r.avgStars.toFixed(1) + ' ★'),
                td(r.ment ? M.fmtMin(r.replyMin) + (r.ment > r.replied ? ` (${r.ment - r.replied} من غير رد)` : '') : '—'), td(r.ideas ? `${r.ideasOk}/${r.ideas}` : '—'))))) : empty('مفيش نشاط متسجل في الشهر ده.'),
            h('div', { class: 'small muted', style: 'margin-top:8px' }, '«في الميعاد» = التسليم قبل أو في يوم ديدلاين المرحلة. «رجعتله» = مرات رجوع الشغل بملاحظات لمرحلته. النجوم = تقييم المعتمد للتنفيذ اللي شارك فيه.')),
          h('div', { class: 'card' }, h('strong', {}, '📅 جدول النشر الجاي'), h('span', { class: 'small muted', style: 'margin-inline-start:8px' }, `الهدف ${target} منشور في الأسبوع (من غير قطع الكامبينات)`),
            h('div', { class: 'sc-weeks' }, wk.map((w, k) => h('div', { class: 'sc-week' + (w.n >= target ? ' ok' : k ? ' short' : '') },
              h('b', {}, k === 0 ? 'الأسبوع ده' : k === 1 ? 'الأسبوع الجاي' : `بعد ${k} أسابيع`), h('div', { class: 'small muted' }, `${w.from.slice(5)} ← ${w.to.slice(5)}`),
              h('div', { style: 'font-size:1.3em' }, `${w.n} / ${target}`), h('div', { class: 'camp-bar' }, h('i', { style: `width:${Math.min(100, w.n / target * 100)}%` })),
              w.n < target ? h('div', { class: 'small', style: 'color:#b3261e' }, `ناقص ${target - w.n}`) : null)))));
      };
      await draw();
    } catch (e) { root.replaceChildren(h('p', { class: 'err' }, '⚠️ مقدرتش أقرا داتا الاستوديو: ', e.message)); }
  })();
  return root;
}
