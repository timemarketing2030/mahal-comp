// «الكامبينات» في استوديو المحتوى: الكامبين الواحدة جواها قطع (فيديوهات وصور)، كل قطعة ماشية في مراحلها
// (بريف ← مراجعة ← تصوير/تصميم ← اعتماد الإعلانات ← اترفعت). من هنا: فتح كامبين، إضافة قطعة، ملاحظة، إيقاف/تشغيل، قفل.
// الداتا في الاستوديو والإجراءات بسيرفره (campCreate / campAdd / campNote / campHold / campClose) بنفس صلاحياته.
import { h, empty } from '../../core/ui.js';
import { uiConfirm } from '../../core/dialog.js';
import { remoteDb } from '../../core/remote.js';
import { STAGES, OFF_STAGES, CAMP_ROLES, piecesFrom, rolesOf, studioApi, pieceInfo } from './mine.js';
import * as M from './plan-model.js';
import { look, folderBtn } from './work.js';
import { loadShop, sectionPicker } from './section-pick.js';
import { termsPicker } from './terms-pick.js';

const ryToday = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
const TYPES = ['ريل', 'بوست', 'ستوري', 'كاروسيل', 'تصميم مفرد', 'فيديو'];

export async function render(ctx) {
  const { store } = ctx;
  const root = h('div', {}, h('div', { class: 'loading' }, 'بيحمّل من الاستوديو…'));
  (async () => {
    try {
      const R = await remoteDb(store, 'studio', ctx.brand, ctx.member?.email), api = studioApi(ctx, R);
      const em = String(ctx.viewAs?.email || R.email || '').toLowerCase();
      const me = await R.one('rows', 'team__' + em);
      if (!me) return root.replaceChildren(empty('إيميلك مش في فريق الاستوديو.'));
      const roles = rolesOf(me), can = r => roles.includes('admin') || roles.includes(r), ro = !!ctx.viewAs;
      const canCamp = CAMP_ROLES.some(can), canHold = can('approver') || can('owner');
      const sheet = name => R.list('rows', R.F.where('s', '==', name)).catch(() => []);
      const team = (await sheet('الفريق')).filter(r => String(r.v?.[0] || '').includes('@')).map(r => ({ name: String(r.v[1] || r.v[0]), roles: rolesOf(r) }));
      const owners = st => team.filter(t => t.roles.includes(STAGES[st]?.[1])).map(t => t.name).join('، ');
      const toast = m => { const t = h('div', { class: 'ff-toast' }, m); document.body.append(t); setTimeout(() => t.remove(), 4000); };
      const shop = loadShop(ctx); // أقسام المتجر ومنتجاته لاختيار «الكامبين على إيه»
      const today = ryToday(), openSet = new Set(), jump = sessionStorage.getItem('mahal_camp'); // جاي من داشبورد الإعلانات على كامبين بعينها
      sessionStorage.removeItem('mahal_camp'); if (jump) openSet.add(jump);
      let showDone = false;
      const field = (l, el) => h('label', { class: 'f' }, h('span', {}, l), el);
      const dialog = (...kids) => { const d = h('dialog', { class: 'sw-dlg' }), close = () => { d.close(); d.remove(); };
        d.append(h('div', { style: 'text-align:end' }, h('button', { class: 'btn small', onclick: close }, 'إغلاق ✕')), ...kids); document.body.append(d); d.showModal(); return close; };
      const run = async (btn, msg, action, payload, done) => { btn.disabled = true; msg.textContent = 'بيحفظ في الاستوديو…';
        try { await api(action, payload); done?.(); toast('اتحفظ ✓'); await draw(); } catch (e) { btn.disabled = false; msg.textContent = '⚠️ ' + e.message; } };
      // حوار بسيط: سؤال واحد بنص
      const ask = (title, ph, label, action, payload, need = true) => { const t = h('textarea', { rows: 3, placeholder: ph }), msg = h('p', { class: 'small', style: 'color:#b3261e' }), go = h('button', { class: 'btn primary', style: 'width:100%;margin-top:10px' }, label);
        let close; go.onclick = () => { if (need && !t.value.trim()) { msg.textContent = 'اكتب ' + ph; return; } run(go, msg, action, { ...payload, note: t.value.trim() }, () => close()); };
        close = dialog(h('b', {}, title), t, go, msg); };

      const draw = async () => {
        const [ideaDocs, campDocs] = await Promise.all([sheet('الأفكار'), sheet('الكامبينات')]);
        const ideas = piecesFrom(ideaDocs), camps = M.sortCamps(M.sheetRows(campDocs).filter(c => c.id));
        const act = camps.filter(c => c.status === 'active'), old = camps.filter(c => c.status !== 'active');
        const label = p => STAGES[p.stage]?.[0] || OFF_STAGES[p.stage] || p.stage;
        const isLate = p => STAGES[p.stage] && p.deadlines?.[p.stage] && M.day(p.deadlines[p.stage]) < today;

        const piece = p => h('div', { class: 'ff-order wk-item' }, look(p, ctx, { cls: 'wk-cover' }), h('div', { class: 'wk-txt' },
          h('div', { class: 'ff-o-head' }, h('b', {}, p.final_idea || p.summary || p.id), h('span', { class: 'chip', style: p.stage === 'camp_done' ? 'color:#1b7a3d' : p.stage === 'camp_hold' ? 'color:#b3261e' : '' }, label(p)),
            isLate(p) ? h('span', { class: 'chip', style: 'background:#fdecea;color:#b3261e' }, '⏰ متأخرة') : null),
          h('div', { class: 'small muted' }, [p.id, p.content_type, STAGES[p.stage] && owners(p.stage) ? 'عند ' + owners(p.stage) : '', p.publish_date ? 'الميعاد ' + M.day(p.publish_date) : '', p.created_by_name ? 'كتبها ' + p.created_by_name : ''].filter(Boolean).join(' · ')),
          h('div', { class: 'ff-files' }, h('button', { class: 'btn small', onclick: () => dialog(pieceInfo(p)) }, '👁️ التفاصيل والسجل'),
            ro ? null : h('button', { class: 'btn small', onclick: () => ask(`ملاحظة على ${p.id}`, 'الملاحظة', '💬 ابعت الملاحظة', 'campNote', { id: p.id }) }, '💬 ملاحظة'),
            ro || !canHold ? null : p.stage === 'camp_hold' ? h('button', { class: 'btn small', onclick: () => ask(`تشغيل ${p.id} تاني`, 'ملاحظة (اختياري)', '▶ شغّلها', 'campHold', { id: p.id, hold: false }, false) }, '▶ شغّلها')
              : STAGES[p.stage] ? h('button', { class: 'btn small', onclick: () => ask(`إيقاف ${p.id}`, 'سبب الإيقاف', '⏸ وقّفها', 'campHold', { id: p.id, hold: true }) }, '⏸ وقّفها') : null,
            folderBtn(p, '📁'))));

        const addPiece = c => { const sum = h('textarea', { rows: 3, placeholder: 'فكرة القطعة' }), how = h('textarea', { rows: 2, placeholder: 'تفاصيل التنفيذ (اختياري)' });
          const type = h('select', {}, h('option', { value: '' }, '—'), TYPES.map(t => h('option', { value: t }, t))), shoot = h('select', {}, [['', '—'], ['نعم', 'تصوير'], ['لا', 'تصميم']].map(([v, l]) => h('option', { value: v }, l)));
          const due = h('input', { type: 'date', value: M.day(c.due) }), link = h('input', { dir: 'ltr', placeholder: 'https://' });
          const msg = h('p', { class: 'small', style: 'color:#b3261e' }), go = h('button', { class: 'btn primary', style: 'width:100%;margin-top:10px' }, '➕ ضيف القطعة');
          let close; go.onclick = () => { if (!sum.value.trim()) { msg.textContent = 'اكتب فكرة القطعة'; return; }
            run(go, msg, 'campAdd', { campaign: c.id, summary: sum.value.trim(), how_to_apply: how.value.trim(), content_type: type.value, needs_shoot: shoot.value, due: due.value, link: link.value.trim() }, () => close()); };
          close = dialog(h('b', {}, `قطعة جديدة في «${c.name}»`), h('div', { class: 'small muted' }, `بتبدأ عند ${owners('brief') || 'كاتب المحتوى'} (البريف والسيناريو).`),
            field('الفكرة', sum), field('التنفيذ', how), field('النوع', type), field('تصوير ولا تصميم', shoot), field('الميعاد', due), field('لينك مرجع', link), go, msg); };

        const campCard = c => {
          const ps = ideas.filter(i => i.campaign === c.id), g = M.campProgress(ps, today), active = c.status === 'active';
          const body = h('div', {});
          const fill = () => body.replaceChildren(...(ps.length ? ps.slice().sort((a, b) => M.day(a.publish_date).localeCompare(M.day(b.publish_date)) || String(a.id).localeCompare(String(b.id))).map(piece) : [empty('لسه مفيش قطع في الكامبين دي.')]));
          const det = h('details', { open: openSet.has(c.id), ontoggle: e => { e.target.open ? openSet.add(c.id) : openSet.delete(c.id); if (e.target.open) fill(); } }, h('summary', {}, `القطع (${ps.length})`), body);
          if (openSet.has(c.id)) fill();
          const msg = h('span', { class: 'small', style: 'color:#b3261e' });
          const closeB = h('button', { class: 'btn small' }, active ? '✅ اقفل الكامبين' : '↩️ افتحها تاني');
          closeB.onclick = async () => { if (active && g.working && !await uiConfirm(`تقفل الكامبين؟ لسه فيه ${g.working} قطعة شغالة.`, { ok: 'اقفل الكامبين' })) return; run(closeB, msg, 'campClose', { id: c.id, reopen: !active }); };
          const overdue = active && M.day(c.due) && M.day(c.due) < today;
          return h('div', { class: 'card camp-card', 'data-camp': c.id },
            h('div', { class: 'ff-o-head' }, h('b', { style: 'font-size:1.05em' }, '📣 ', c.name), h('span', { class: 'chip', style: active ? '' : 'color:#1b7a3d' }, active ? 'شغالة' : 'مقفولة ✓'),
              g.late ? h('span', { class: 'chip', style: 'background:#fdecea;color:#b3261e' }, `${g.late} متأخرة`) : null, g.held ? h('span', { class: 'chip', style: 'color:#b3261e' }, `⏸ ${g.held} موقوفة`) : null),
            h('div', { class: 'small muted' }, [M.day(c.due) ? 'الميعاد ' + M.day(c.due) + (overdue ? ' (فات)' : '') : '', c.by_name ? 'فتحها ' + c.by_name : ''].filter(Boolean).join(' · ')),
            c.product ? h('div', { class: 'small' }, '🏷️ ', String(c.product)) : null,
            c.note ? h('div', { class: 'small pre' }, String(c.note)) : null,
            h('div', { class: 'camp-bar' }, h('i', { style: `width:${g.pct}%` })), h('div', { class: 'small muted' }, `${g.done} من ${g.total} اترفعت على الإعلانات (${g.pct}%)`),
            ro ? null : h('div', { class: 'ff-files' }, active ? h('button', { class: 'btn small primary', onclick: () => addPiece(c) }, '➕ قطعة جديدة') : null, canCamp ? closeB : null, msg),
            det);
        };

        const newCamp = () => { const name = h('input', { placeholder: 'اسم الكامبين' }), pick = sectionPicker(shop), due = h('input', { type: 'date', min: today });
          const terms = termsPicker(), msg = h('p', { class: 'small', style: 'color:#b3261e' }), go = h('button', { class: 'btn primary', style: 'width:100%;margin-top:10px' }, '📣 افتح الكامبين');
          let close; go.onclick = () => { if (!name.value.trim()) { msg.textContent = 'اكتب اسم الكامبين'; return; } if (!due.value) { msg.textContent = 'حدد ميعاد الكامبين'; return; }
            run(go, msg, 'campCreate', { name: name.value.trim(), product: pick.value(), due: due.value, note: terms.value() }, () => close()); };
          close = dialog(h('b', {}, 'كامبين جديدة'), field('الاسم', name), pick.el, field('الميعاد', due), terms.el, go, msg); };

        root.replaceChildren(
          h('div', { class: 'card', style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:center' }, h('strong', {}, `📣 الكامبينز الشغالة: ${act.length}`),
            canCamp ? h('button', { class: 'btn primary', disabled: ro || null, title: ro ? 'الزرار ظاهر عنده وشغال؛ مقفول هنا عشان انت في وضع المشاهدة' : null, onclick: newCamp }, '➕ كامبين جديدة') : null,
            h('span', { class: 'small muted' }, 'الشغل على كل قطعة (كتابة، تصوير، اعتماد الإعلانات) من «مطلوب مني».')),
          ...(act.length ? act.map(campCard) : [h('div', { class: 'card' }, empty('مفيش كامبينات شغالة دلوقتي.'))]),
          ...(old.length ? [h('details', { class: 'card', open: showDone, ontoggle: e => { showDone = e.target.open; } }, h('summary', {}, h('strong', {}, `الكامبينز المقفولة (${old.length})`)), old.map(campCard))] : []));
      };
      if (jump) showDone = true;
      await draw();
      if (jump) requestAnimationFrame(() => [...root.querySelectorAll('.camp-card')].find(x => x.dataset.camp === jump)?.scrollIntoView({ block: 'start' }));
    } catch (e) { root.replaceChildren(h('p', { class: 'err' }, '⚠️ مقدرتش أقرا داتا الاستوديو: ', e.message)); }
  })();
  return root;
}
