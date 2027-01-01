// «الكامبينات» في استوديو المحتوى: الكامبين الواحدة جواها قطع (فيديوهات وصور)، كل قطعة ماشية في مراحلها
// (بريف ← مراجعة ← تصوير/تصميم ← اعتماد الإعلانات ← اترفعت). من هنا: فتح كامبين، إضافة قطعة، ملاحظة، إيقاف/تشغيل، قفل.
// الداتا في الاستوديو والإجراءات بسيرفره (campCreate / campEdit / campAdd / campNote / campHold / campClose) بنفس صلاحياته.
import { h, empty } from '../../core/ui.js';
import { uiConfirm } from '../../core/dialog.js';
import { remoteDb } from '../../core/remote.js';
import { STAGES, OFF_STAGES, CAMP_ROLES, piecesFrom, rolesOf, studioApi, pieceInfo } from './mine.js';
import * as M from './plan-model.js';
import { look, folderBtn, linkBtn } from './work.js';
import { refFiles, workFiles } from './work-model.js';
import { campSteps } from '../ads/camps-model.js';
import { briefBox, shape } from './camp-work.js';
import { pickFromLibrary } from './camp-pick.js';
import { viewFiles } from '../../core/file-view.js';
import { AD_PLATFORMS, openSlots, pieceSizes, platformFiles, readTerms, setPlatforms, sizeState } from '../../shared/camp-sizes.js';
import { loadShop, sectionPicker } from './section-pick.js';
import { platformPicker, termsPicker } from './terms-pick.js';

const ryToday = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
const DEAD = ['rejected', 'archived', 'merged'];
const dayText = d => `${+M.day(d).slice(8)} ${M.monthName(M.day(d).slice(0, 7)).split(' ')[0]}`;
const dots = l => l.filter(Boolean).flatMap((x, i) => i ? [' · ', x] : [x]); // كل جزء لوحده عشان الترجمة تمسكه
const daysText = n => n === 1 ? 'يوم' : n === 2 ? 'يومين' : n < 11 ? `${n} أيام` : `${n} يوم`;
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

        // «⋯»: الحاجات اللي مش كل يوم، عشان ماتتداسش بالغلط
        const menu = (label, ...btns) => { const l = btns.filter(Boolean); if (!l.length) return null; const m = h('details', { class: 'cm-more', onclick: e => { if (e.target.closest('.cm-menu .btn')) m.open = false; }, onfocusout: e => { if (e.relatedTarget && !m.contains(e.relatedTarget)) m.open = false; } }, h('summary', { 'aria-label': label, title: label }, '⋯'), h('div', { class: 'cm-menu' }, l)); return m; };
        const info = (p, c) => dialog(pieceInfo(p), briefBox(c, p));
        // مقاسات القطعة: اللي وصل عليه ✓ والناقص باين
        const sizeChips = (p, c) => { const files = workFiles(p), want = pieceSizes(c, p.content_type), st = sizeState(want, files); if (!want.length) return null; const started = files.length > 0;
          return h('div', { class: 'cm-sizes' }, st.list.map(s => h('span', { class: 'cm-size' + (s.ok ? ' ok' : '') }, s.ok ? '✓ ' : '', `${s.name} ${s.ratio}`)), started && st.missing.length ? h('small', { class: 'cm-miss' }, `ناقص ${st.missing.map(s => s.name).join('، ')}${st.missing[0].platforms.length ? ' عشان ' + [...new Set(st.missing.flatMap(s => s.platforms))].join('، ') : ''}`) : null, started && st.unknown ? h('small', { class: 'muted' }, `${st.unknown} ملف مقاسه مش معروف`) : null); };
        // وقت الرفع على الإعلانات: ملفات كل منصة لوحدها
        const byPlatform = (p, c) => { if (!['camp_ok', 'camp_ready', 'camp_done'].includes(p.stage)) return null; const l = platformFiles(c, p.content_type, workFiles(p)); if (!l.length) return null;
          return h('div', { class: 'cm-plats' }, h('small', { class: 'muted' }, 'ملفات كل منصة:'), l.map(x => h('button', { type: 'button', class: 'btn small' + (x.missing.length ? ' miss' : ''), disabled: !x.files.length || null, onclick: () => viewFiles(x.files, x.files[0].id) }, `⬇️ ${x.name}`, x.missing.length ? ` (ناقص ${x.missing.map(s => s.name).join('، ')})` : ''))); };
        const piece = (p, c) => h('div', { class: 'cm-piece' }, look(p, ctx, { cls: 'cm-cover' }), h('div', { class: 'cm-x' },
          h('button', { type: 'button', class: 'cm-t no-dialect', dir: 'auto', onclick: () => info(p, c) }, p.final_idea || p.summary || p.id),
          h('small', { class: 'muted' }, dots([p.content_type, STAGES[p.stage] && owners(p.stage) ? 'عند ' + owners(p.stage) : '', isLate(p) ? 'متأخرة' : '', p.publish_date && STAGES[p.stage] ? 'الميعاد ' + dayText(p.publish_date) : ''])),
          sizeChips(p, c), byPlatform(p, c)),
          h('span', { class: 'cm-st ' + (p.stage === 'camp_done' ? 'ok' : p.stage === 'camp_ready' ? 'go' : isLate(p) || p.stage === 'camp_hold' ? 'no' : '') }, label(p)),
          menu('كل إجراءات القطعة', h('button', { class: 'btn small', onclick: () => info(p, c) }, '👁️ التفاصيل والسجل'),
            ro ? null : h('button', { class: 'btn small', onclick: () => ask(`ملاحظة على ${p.id}`, 'الملاحظة', '💬 ابعت الملاحظة', 'campNote', { id: p.id }) }, '💬 ملاحظة'),
            ro || !canHold ? null : p.stage === 'camp_hold' ? h('button', { class: 'btn small', onclick: () => ask(`تشغيل ${p.id} تاني`, 'ملاحظة (اختياري)', '▶ شغّلها', 'campHold', { id: p.id, hold: false }, false) }, '▶ شغّلها')
              : STAGES[p.stage] ? h('button', { class: 'btn small', onclick: () => ask(`إيقاف ${p.id}`, 'سبب الإيقاف', '⏸ وقّفها', 'campHold', { id: p.id, hold: true }) }, '⏸ وقّفها') : null,
            folderBtn(p)));

        // قطعة جديدة: فكرة من الأول، أو من المكتبة (زي ما هو / تعديل عليه / حاجة شبهه)
        const MODES = { edit: ['✏️ تعديل عليه', 'بيروح للمصمم على طول بالتعديل المطلوب.', 'التعديل المطلوب', 'مثلًا: غيّر أول 3 ثواني، وحط السعر الجديد'], like: ['✨ حاجة شبهه', 'فكرة جديدة والفيديو ده مرجعها، وبتبدأ من البريف.', 'إيه اللي يتغير؟', 'مثلًا: نفس الفكرة بس على البخور'], use: ['✓ زي ما هو', 'بيروح لاعتماد الإعلانات على طول.', 'ملاحظة', 'اختياري'] };
        const addPiece = (c, type0 = '') => { const sum = h('textarea', { rows: 2, placeholder: 'فكرة القطعة' }), how = h('textarea', { rows: 3, placeholder: 'تفاصيل التنفيذ (اختياري)' });
          const type = h('select', { onchange: () => brief() }, h('option', { value: '' }, '—'), TYPES.map(t => h('option', { value: t, selected: t === type0 }, t))), shoot = h('select', {}, [['', '—'], ['نعم', 'تصوير'], ['لا', 'تصميم']].map(([v, l]) => h('option', { value: v }, l)));
          const due = h('input', { type: 'date', value: M.day(c.due) < today ? today : M.day(c.due) }), link = h('input', { dir: 'ltr', placeholder: 'https://' }), first = h('div', { class: 'small muted' });
          const howF = field('التنفيذ', how), shootF = field('تصوير ولا تصميم', shoot), linkF = field('لينك مرجع', link), pickBox = h('div', { class: 'cm-picked' }), sizes = h('div', {}); let pick = null, mode = '', auto = '';
          const brief = () => { const b = briefBox(c, { content_type: type.value, needs_shoot: mode === 'edit' ? 'لا' : shoot.value }); sizes.replaceChildren(...(b && mode !== 'use' ? [b] : [])); };
          const paint = () => { const m = MODES[mode];
            first.textContent = m ? m[1] : `بتبدأ عند ${owners('brief') || 'كاتب المحتوى'} (البريف والسيناريو).`; howF.firstChild.textContent = m ? m[2] : 'التنفيذ'; how.placeholder = m ? m[3] : 'تفاصيل التنفيذ (اختياري)';
            linkF.hidden = !!pick; shootF.hidden = mode === 'edit' || mode === 'use';
            pickBox.replaceChildren(...(pick ? [h('div', { class: 'cm-piece' }, h('span', { class: 'wk cm-cover' }, pick.thumb ? h('img', { src: pick.thumb, alt: '' }) : h('span', { class: 'wk-ic' }, '🎬')), h('div', { class: 'cm-x' }, h('b', { class: 'no-dialect', dir: 'auto' }, pick.name), h('small', { class: 'muted' }, 'من المكتبة')), h('button', { type: 'button', class: 'btn small', onclick: () => { pick = null; mode = ''; paint(); } }, 'شيله')),
              h('div', { class: 'sec-subs', role: 'group', 'aria-label': 'المطلوب من الملف ده' }, Object.entries(MODES).map(([k, x]) => h('button', { type: 'button', class: 'sec-b' + (k === mode ? ' on' : ''), 'aria-pressed': String(k === mode), onclick: () => { mode = k; paint(); } }, x[0])))] : [h('button', { type: 'button', class: 'btn', style: 'width:100%', onclick: () => pickFromLibrary(ctx, R, ideas, x => { pick = x; mode ||= 'edit'; if (!sum.value.trim() || sum.value === auto) sum.value = auto = x.name.replace(/\.[A-Za-z0-9]{2,5}$/, '').slice(0, 120); type.value ||= x.kind === 'video' ? 'فيديو' : 'تصميم مفرد'; paint(); }) }, '📚 اختار فيديو أو صورة من المكتبة')])); brief(); };
          shoot.onchange = brief; paint();
          const msg = h('p', { class: 'small', style: 'color:#b3261e' }), go = h('button', { class: 'btn primary', style: 'width:100%;margin-top:10px' }, '➕ ضيف القطعة');
          let close; go.onclick = () => { if (!sum.value.trim()) { msg.textContent = 'اكتب فكرة القطعة'; return; } if (mode === 'edit' && !how.value.trim()) { msg.textContent = 'اكتب التعديل المطلوب'; return; }
            run(go, msg, 'campAdd', { campaign: c.id, summary: sum.value.trim(), how_to_apply: how.value.trim(), content_type: type.value, needs_shoot: shoot.value, due: due.value, link: link.value.trim(), ...(pick ? { pick, mode } : {}) }, () => close()); };
          close = dialog(h('b', {}, 'قطعة جديدة في «', h('span', { class: 'no-dialect' }, c.name), '»'), first, pickBox,
            field('الفكرة', sum), howF, field('النوع', type), shootF, field('الميعاد', due), linkF, sizes, go, msg); };

        const editCamp = c => { const name = h('input', { value: c.name }), due = h('input', { type: 'date', value: M.day(c.due) }), plats = new Set(readTerms(c.note).platforms), note = h('textarea', { rows: 7 }); note.value = setPlatforms(c.note, []);
          const msg = h('p', { class: 'small', style: 'color:#b3261e' }), go = h('button', { class: 'btn primary', style: 'width:100%;margin-top:10px' }, 'احفظ التعديل');
          let close; go.onclick = () => { if (!name.value.trim()) { msg.textContent = 'اكتب اسم الكامبين'; return; } if (!due.value) { msg.textContent = 'حدد ميعاد الكامبين'; return; }
            run(go, msg, 'campEdit', { id: c.id, name: name.value.trim(), due: due.value, note: setPlatforms(note.value, [...plats]) }, () => close()); };
          close = dialog(h('b', {}, 'عدّل الكامبين'), field('الاسم', name), field('الميعاد', due), h('div', { class: 'small muted' }, 'لو غيّرت الميعاد، القطع الشغالة اللي على نفس الميعاد بتتحرك معاه.'), h('div', { style: 'margin-top:10px' }, platformPicker(plats)), field('الشروط والتفاصيل', note), go, msg); };

        const campCard = c => {
          const ps = ideas.filter(i => i.campaign === c.id && !DEAD.includes(i.stage)), gone = ideas.filter(i => i.campaign === c.id && DEAD.includes(i.stage)), g = M.campProgress(ps, today), s = campSteps(ps), t = readTerms(c.note), active = c.status === 'active', slots = active ? openSlots(c, ps) : [], want = t.need.reduce((a, x) => a + x.n, 0);
          const msg = h('span', { class: 'small', style: 'color:#b3261e' }), due = M.day(c.due), gap = due ? Math.round((Date.parse(due) - Date.parse(today)) / 864e5) : null, over = active && gap != null && gap < 0;
          const closeB = h('button', { class: 'btn small' }, active ? '✅ اقفل الكامبين' : '↩️ افتحها تاني');
          closeB.onclick = async () => { if (active && !await uiConfirm(g.working ? `تقفل الكامبين؟ لسه فيه ${g.working} قطعة شغالة.` : 'تقفل الكامبين؟\nهتتنقل للمقفولة، وتقدر تفتحها تاني من هناك.', { ok: 'اقفل الكامبين' })) return; run(closeB, msg, 'campClose', { id: c.id, reopen: !active }); };
          const fact = (k, ...v) => h('div', {}, h('dt', {}, k), h('dd', {}, v)), tags = l => h('span', { class: 'cm-tags' }, l.map(x => h('span', {}, x)));
          const secs = String(c.product || '').split(' + ').filter(Boolean), refs = t.links.slice(0, 3);
          const refRow = u => { const p = { id: 'ref', link: u, stage: '' }, f = refFiles(p)[0]; return h('div', { class: 'cm-ref' }, f ? look(p, ctx, { cls: 'cm-cover' }) : null, h('span', { class: 'cm-x' }, h('b', {}, 'المرجع'), linkBtn(u, 'افتح اللينك', 'المرجع', 'wk-link'))); };
          const list = ps.slice().sort((a, b) => (a.stage === 'camp_done') - (b.stage === 'camp_done') || M.day(a.publish_date).localeCompare(M.day(b.publish_date)) || String(a.id).localeCompare(String(b.id))), all = openSet.has(c.id), few = all ? list : list.slice(0, 5);
          const step = (n, text, cls = '') => h('li', { class: (n ? 'on ' : '') + cls }, h('b', {}, n), h('span', {}, text));
          return h('article', { class: 'card camp-card cm', 'data-camp': c.id },
            h('header', { class: 'cm-head' }, h('div', { class: 'cm-x' }, h('div', { class: 'cm-name' }, h('b', { class: 'no-dialect', dir: 'auto' }, c.name),
                h('span', { class: 'cm-st ' + (over ? 'no' : 'ok') }, !active ? 'مقفولة ✓' : over ? `فات ميعادها من ${daysText(-gap)}` : 'شغالة'), g.late ? h('span', { class: 'cm-st no' }, `${g.late} متأخرة`) : null, g.held ? h('span', { class: 'cm-st no' }, `${g.held} موقوفة`) : null),
              h('small', { class: 'muted' }, dots([active && gap > 0 ? `فاضل ${daysText(gap)}` : active && gap === 0 ? 'ميعادها النهارده' : '', due ? 'الميعاد ' + dayText(due) : '', c.by_name ? 'فتحها ' + c.by_name : '']))),
              ro ? null : h('div', { class: 'cm-act' }, active ? h('button', { class: 'btn primary', onclick: () => addPiece(c) }, '+ قطعة جديدة') : null, canCamp ? menu('كل إجراءات الكامبين', active ? h('button', { class: 'btn small', onclick: () => editCamp(c) }, '✏️ عدّل الميعاد والمنصات') : null, closeB) : null)),
            msg,
            h('div', { class: 'cm-body' },
              h('section', { class: 'cm-facts' }, h('dl', {},
                fact('المنصات', t.platforms.length ? tags(AD_PLATFORMS.filter(p => t.platforms.includes(p.id)).map(p => p.name)) : active && canCamp && !ro ? h('button', { type: 'button', class: 'btn small', onclick: () => editCamp(c) }, 'حدد المنصات') : 'مش محددة'),
                secs.length ? fact('بيروّج لـ', tags(secs)) : null, t.facts.map(([k, v]) => fact(k === 'العرض أو الخصم' ? 'العرض' : k === 'شروط لازم تتنفذ' ? 'الشروط' : k, v)), t.rest ? fact('ملاحظات', h('span', { class: 'pre no-dialect' }, t.rest)) : null), refs.map(refRow)),
              h('section', { class: 'cm-work' }, h('h4', {}, 'القطع ', h('small', { class: 'muted' }, dots([want ? `المطلوب ${want}` : '', ps.length ? `اترفع ${g.done} من ${g.total}` : 'لسه محدش بدأ']))),
                ps.length ? h('ol', { class: 'cm-steps' }, step(s.work, 'بتتعمل'), step(s.wait, 'مستنية الاعتماد'), step(s.ready, 'جاهزة للرفع'), step(s.up, 'اترفعت', 'ok')) : null,
                few.map(p => piece(p, c)), list.length > 5 ? h('button', { type: 'button', class: 'btn small', onclick: () => { all ? openSet.delete(c.id) : openSet.add(c.id); paint(); } }, all ? 'اعرض أقل' : `اعرض كل القطع (${list.length})`) : null,
                slots.map(x => h('div', { class: 'cm-new' }, x.sizes[0] ? shape(x.sizes[0].ratio) : null, h('span', { class: 'cm-x' }, h('b', {}, x.left > 1 ? `${x.left} × ${x.type}` : x.type), h('small', { class: 'muted' }, x.sizes.length ? x.sizes.map(z => `${z.name} ${z.ratio}`).join('، ') : 'مطلوب ولسه محدش بدأه')), ro ? null : h('button', { type: 'button', class: 'btn', onclick: () => addPiece(c, x.type) }, 'ابدأ القطعة'))),
                !ps.length && !slots.length ? empty('لسه مفيش قطع في الكامبين دي.') : null, gone.length ? h('details', { class: 'small' }, h('summary', {}, `المؤرشفة والمرفوضة (${gone.length})`), gone.map(p => piece(p, c))) : null)));
        };

        const newCamp = () => { const name = h('input', { placeholder: 'اسم الكامبين' }), pick = sectionPicker(shop), due = h('input', { type: 'date', min: today });
          const terms = termsPicker(), msg = h('p', { class: 'small', style: 'color:#b3261e' }), go = h('button', { class: 'btn primary', style: 'width:100%;margin-top:10px' }, '📣 افتح الكامبين');
          let close; go.onclick = () => { if (!name.value.trim()) { msg.textContent = 'اكتب اسم الكامبين'; return; } if (!due.value) { msg.textContent = 'حدد ميعاد الكامبين'; return; }
            run(go, msg, 'campCreate', { name: name.value.trim(), product: pick.value(), due: due.value, note: terms.value() }, () => close()); };
          close = dialog(h('b', {}, 'كامبين جديدة'), field('الاسم', name), pick.el, field('الميعاد', due), terms.el, go, msg); };

        const paint = () => root.replaceChildren(
          h('div', { class: 'cm-top' }, h('h3', {}, 'الكامبينز ', h('small', { class: 'muted' }, `${act.length} شغالة`)),
            canCamp ? h('button', { class: 'btn', disabled: ro || null, title: ro ? 'الزرار ظاهر عنده وشغال؛ مقفول هنا عشان انت في وضع المشاهدة' : null, onclick: newCamp }, '+ كامبين جديدة') : null),
          ...(act.length ? act.map(campCard) : [h('div', { class: 'card' }, empty('مفيش كامبينات شغالة دلوقتي.'))]),
          ...(old.length ? [h('details', { class: 'card cm-old', open: showDone, ontoggle: e => { showDone = e.target.open; } }, h('summary', {}, h('strong', {}, `الكامبينز المقفولة (${old.length})`)), old.map(campCard))] : []));
        paint();
      };
      if (jump) showDone = true;
      await draw();
      if (jump) requestAnimationFrame(() => [...root.querySelectorAll('.camp-card')].find(x => x.dataset.camp === jump)?.scrollIntoView({ block: 'start' }));
    } catch (e) { root.replaceChildren(h('p', { class: 'err' }, '⚠️ مقدرتش أقرا داتا الاستوديو: ', e.message)); }
  })();
  return root;
}
