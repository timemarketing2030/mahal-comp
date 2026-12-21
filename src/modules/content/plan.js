// «الخطة الشهرية» في استوديو المحتوى: كتابة الخطة سطر سطر، إرسالها للمراجعة، مراجعتها واعتمادها أو إرجاعها،
// ومتابعة قطعها بعد التوزيع. الداتا في الاستوديو نفسه (شيت المسودات + قطع الأفكار)، والإجراءات بسيرفره
// (planDraftSave / planUpload / planEdit / planDecide) بنفس صلاحياته: الكاتب يكتب، المراجع يراجع، المعتمد يعتمد.
import { h, empty } from '../../core/ui.js';
import { remoteDb } from '../../core/remote.js';
import { STAGES, OFF_STAGES, piecesFrom, rolesOf, studioApi } from './mine.js';
import * as M from './plan-model.js';

const ryToday = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
const STATE = { none: 'لسه ماتبعتتش', plan_draft: 'رجعت للكتابة', plan_review: 'عند المراجعة', plan_ok: 'مستنية الاعتماد', live: 'اتعتمدت واتوزعت ✓' };
const NEED = { plan_draft: 'writer', plan_review: 'reviewer', plan_ok: 'approver' };

export async function render(ctx) {
  const { store } = ctx;
  const root = h('div', {}, h('div', { class: 'loading' }, 'بيحمّل من الاستوديو…'));
  (async () => {
    try {
      const R = await remoteDb(store, 'studio'), api = studioApi(ctx, R);
      const em = String(ctx.viewAs?.email || R.email || '').toLowerCase();
      const me = await R.one('rows', 'team__' + em);
      if (!me) return root.replaceChildren(empty('إيميلك مش في فريق الاستوديو.'));
      const roles = rolesOf(me), can = r => roles.includes('admin') || roles.includes(r);
      const ro = !!ctx.viewAs;
      const targets = ctx.brand?.modules?.content?.planTargets || {}; // عدد مستهدف لكل نوع في الشهر (إعداد للبراند)
      const sheet = name => R.list('rows', R.F.where('s', '==', name)).catch(() => []);
      const team = (await sheet('الفريق')).filter(r => String(r.v?.[0] || '').includes('@')).map(r => ({ name: String(r.v[1] || r.v[0]), roles: rolesOf(r) }));
      const who = role => team.filter(t => t.roles.includes(role)).map(t => t.name).join('، ') || '—';
      const toast = m => { const t = h('div', { class: 'ff-toast' }, m); document.body.append(t); setTimeout(() => t.remove(), 4000); };
      let prods = [];
      if (ctx.brand?.modules?.products?.enabled) store.mdocs(ctx.brand.id, 'products', 'items').then(l => { prods = [...new Set(l.filter(i => !i.deleted).map(i => i.name).filter(Boolean))].slice(0, 800); }).catch(() => {});

      const today = ryToday();
      let month = null, rows = null, rowsFor = '', saveT = null, dirty = false, savedAt = '';
      const flush = async () => { clearTimeout(saveT); if (!dirty || ro) return; dirty = false; const r = await api('planDraftSave', { month: rowsFor, rows }); savedAt = r.at; };

      const draw = async () => {
        const [ideaDocs, draftDocs, archDocs] = await Promise.all([sheet('الأفكار'), sheet(M.SH_DRAFT), sheet(M.SH_ARCH)]);
        const ideas = piecesFrom(ideaDocs);
        const months = [...new Set([...ideas.map(i => String(i.plan || '')), ...M.sheetRows(draftDocs).map(r => r.month), today.slice(0, 7), M.addMonth(today.slice(0, 7), 1)].filter(x => /^\d{4}-\d{2}$/.test(x)))].sort().reverse();
        // الافتراضي: خطة مستنية حد، وإلا الشهر الجاي (الخطة بتتكتب قبل شهرها)
        const cur = today.slice(0, 7), nxt = M.addMonth(cur, 1);
        month ||= months.find(m => M.planState(ideas, m).state.startsWith('plan_')) || (M.planState(ideas, cur).state === 'live' && M.planState(ideas, nxt).state === 'none' && today.slice(8) <= '15' ? cur : nxt);
        const { state, items } = M.planState(ideas, month);
        const draft = M.sheetRows(draftDocs, month);
        const pick = h('select', { onchange: async e => { try { await flush(); } catch (x) { toast('⚠️ ' + x.message); } month = e.target.value; rows = null; draw(); } },
          months.map(m => h('option', { value: m, selected: m === month }, `${M.monthName(m)} · ${STATE[M.planState(ideas, m).state]}`)));
        const head = h('div', { class: 'card', style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:center' }, h('strong', {}, '📅 خطة'), pick,
          h('span', { class: 'chip', style: state === 'live' ? 'color:#1b7a3d' : state === 'none' ? '' : 'color:#b26a00' }, STATE[state]),
          NEED[state] ? h('span', { class: 'small muted' }, 'عند: ' + who(NEED[state])) : null);

        if (state === 'none' || state === 'plan_draft') {
          if (!can('writer')) return root.replaceChildren(head, h('div', { class: 'card' }, empty(`خطة ${M.monthName(month)} لسه بتتكتب عند ${who('writer')}${draft.length ? ` (${draft.length} سطر لحد دلوقتي)` : ''}.`)));
          if (!rows || rowsFor !== month) { rows = draft.length ? M.draftRows(draft) : M.itemsAsRows(items); rowsFor = month; dirty = false; savedAt = draft[0]?.at || ''; }
          return root.replaceChildren(head, editor(items, M.sheetRows(archDocs)));
        }
        if (state === 'live') return root.replaceChildren(head, liveView(items));
        root.replaceChildren(head, reviewView(state, items, draft));
      };

      // ───── كتابة الخطة ─────
      const editor = (items, arch) => {
        const mk = month, list = h('div', {}), cnt = h('div', { class: 'chips' }), saved = h('span', { class: 'small muted' });
        const msg = h('p', { class: 'small', style: 'color:#b3261e' });
        const note = items.find(i => i.review_note)?.review_note;
        const hintEls = [];
        const paintCounts = () => { const c = M.counts(rows);
          cnt.replaceChildren(...M.PL_TYPES.map(t => h('span', { class: 'chip', style: targets[t] ? (c[t] >= targets[t] ? 'color:#1b7a3d' : 'color:#b26a00') : '' }, `${t}: ${c[t]}${targets[t] ? ' / ' + targets[t] : ''}`)));
          saved.textContent = dirty ? '✏️ فيه تعديلات لسه ماتحفظتش…' : savedAt ? '💾 اتحفظت ' + new Date(savedAt).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''; };
        const paintHints = () => hintEls.forEach((el, k) => el.replaceChildren(...M.hints(rows, k, mk, today).map(([t, x]) => h('span', { class: 'chip', style: t === 'bad' ? 'background:#fdecea;color:#b3261e' : 'color:#b26a00' }, x))));
        const touch = () => { dirty = true; paintCounts(); paintHints(); clearTimeout(saveT);
          saveT = setTimeout(() => flush().then(paintCounts).catch(e => { dirty = true; msg.textContent = '⚠️ ' + e.message; }), 4000); };
        const fill = () => {
          hintEls.length = 0;
          list.replaceChildren(h('datalist', { id: 'plProds' }, prods.map(n => h('option', { value: n }))), ...(rows.length ? rows.map((r, k) => {
            const set = (f, re) => e => { r[f] = e.target.value; if (f === 'type' && r.type === 'ريل' && r.shoot === 'تصميم' && !r.design) r.shoot = 'تصوير'; touch(); if (re) fill(); };
            const ta = (f, l) => { const el = h('textarea', { rows: 2, placeholder: l, disabled: ro, oninput: set(f) }); el.value = r[f] || ''; return h('label', { class: 'f' }, h('span', {}, l), el); };
            const hints = h('div', { class: 'chips' }); hintEls.push(hints);
            return h('div', { class: 'card pl-row' },
              h('div', { class: 'pl-top' }, h('b', {}, String(k + 1)),
                h('input', { type: 'date', value: M.day(r.date), min: mk + '-01', max: mk + '-31', disabled: ro, onchange: set('date') }),
                h('select', { disabled: ro, onchange: set('type', true) }, h('option', { value: '' }, '— النوع —'), M.PL_TYPES.map(t => h('option', { value: t, selected: r.type === t }, t))),
                r.type ? h('select', { disabled: ro, onchange: set('shoot') }, ['تصميم', 'تصوير'].map(x => h('option', { value: x, selected: r.shoot === x }, x))) : null,
                h('input', { list: 'plProds', value: r.product || '', placeholder: 'المنتج', disabled: ro, oninput: set('product'), style: 'flex:1;min-width:140px' }),
                M.batchOf(r.date) ? h('span', { class: 'small muted' }, 'دفعة ' + M.batchOf(r.date)) : null,
                ro ? null : h('button', { class: 'btn small', title: 'نسخ السطر', onclick: () => { rows.splice(k + 1, 0, { ...r, date: '' }); touch(); fill(); } }, '⧉'),
                ro ? null : h('button', { class: 'btn small', title: 'مسح السطر', onclick: () => { if (M.filled(r) && !confirm(`تمسح سطر ${k + 1}؟`)) return; rows.splice(k, 1); touch(); fill(); } }, '✕')),
              r.type ? h('div', { class: 'pl-fields' }, M.PL_TF[r.type].map(([f, l]) => ta(f, l))) : h('div', { class: 'small muted' }, 'اختار النوع الأول، وخاناته هتظهر هنا.'),
              h('div', { class: 'pl-fields' }, h('label', { class: 'f' }, h('span', {}, 'لينك مرجع'), h('input', { value: r.ref || '', dir: 'ltr', placeholder: 'https://', disabled: ro, oninput: set('ref') })), ta('notes', 'ملاحظات')),
              hints);
          }) : [h('div', { class: 'card' }, empty('لسه مفيش سطور. دوس «➕ سطر» أو ابدأ من خطة شهر فات.'))]));
          paintCounts(); paintHints();
        };
        const archMonths = [...new Set(arch.map(r => r.month))].filter(m => m !== mk && /^\d{4}-\d{2}$/.test(m)).sort().reverse();
        const send = h('button', { class: 'btn primary' }, `📤 ابعت الخطة للمراجعة (${who('reviewer')})`);
        send.onclick = async () => {
          const err = M.sendError(rows, mk); if (err) { msg.textContent = '⚠️ ' + err; return; }
          const up = M.toUpload(rows);
          if (!confirm(`تبعت ${up.length} منشور لـ ${who('reviewer')} للمراجعة؟`)) return;
          send.disabled = true; msg.textContent = 'بيبعت للاستوديو…';
          try { dirty = true; await flush(); const r = await api('planUpload', { month: mk, rows: up }); toast(`اتبعتت ${r.count} منشور ✓`); rows = null; await draw(); }
          catch (e) { send.disabled = false; msg.textContent = '⚠️ ' + e.message; }
        };
        fill();
        return h('div', { class: 'st-plan' },
          note ? h('div', { class: 'card', style: 'border-color:#e9c46a;background:#fffaf0' }, h('b', {}, '↩️ الخطة رجعت بملاحظات: '), String(note)) : null,
          ro ? null : h('div', { class: 'card', style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
            h('button', { class: 'btn', onclick: () => { const r = M.blank(); if (rows.length) r.shoot = rows[rows.length - 1].shoot; rows.push(r); touch(); fill(); } }, '➕ سطر'),
            h('button', { class: 'btn', title: 'يوزّع التواريخ على أيام الشهر من غير الجمعة', onclick: () => {
              if (!rows.some(r => r.type !== 'ستوري')) return toast('مفيش سطور');
              if (rows.some(r => r.date) && !confirm('هيتغيّر تاريخ السطور (غير الستوري) ويتوزعوا بالتساوي على الشهر من غير الجمعة. تكمل؟')) return;
              M.spread(rows, mk); touch(); fill(); } }, '📅 وزّع التواريخ'),
            archMonths.length ? h('select', { onchange: e => { const src = e.target.value; e.target.value = ''; if (!src) return; const a = arch.filter(r => r.month === src);
              if (!confirm(`يتنسخ ${a.length} سطر من خطة ${M.monthName(src)} كبداية (من غير التواريخ)؟`)) return;
              M.draftRows(a).forEach(o => { o.date = ''; delete o.idea_id; rows.push(o); }); touch(); fill(); } },
              h('option', { value: '' }, '⤵ ابدأ من خطة شهر فات…'), archMonths.map(m => h('option', { value: m }, M.monthName(m)))) : null,
            cnt, saved),
          list,
          ro ? null : h('div', { class: 'card', style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
            h('button', { class: 'btn', onclick: () => { dirty = true; flush().then(() => { paintCounts(); toast('اتحفظت ✓'); }).catch(e => { msg.textContent = '⚠️ ' + e.message; }); } }, '💾 حفظ'), send,
            h('span', { class: 'small muted' }, 'التنبيهات الصفرا اقتراحات. الحمرا (الجمعة، تاريخ برّه الشهر، سطر من غير نوع) بتوقف الإرسال.'), msg));
      };

      // ───── قطع الخطة (قراية): للمراجعة والاعتماد وبعد التوزيع ─────
      const itemCard = (i, x, edit) => h('div', { class: 'ff-order' },
        h('div', { class: 'ff-o-head' }, h('b', {}, i.final_idea || i.summary || i.id),
          h('span', { class: 'chip' }, STAGES[i.stage]?.[0] || OFF_STAGES[i.stage] || i.stage)),
        h('div', { class: 'small muted' }, [i.id, M.day(i.publish_date) || 'من غير تاريخ', i.content_type, String(i.needs_shoot) === 'لا' ? 'تصميم' : 'تصوير', i.product].filter(Boolean).join(' · ')),
        x?.tov ? h('div', { class: 'small pre' }, h('b', {}, 'الكلام: '), x.tov) : null,
        x?.subtitle ? h('div', { class: 'small' }, h('b', {}, 'عنوان الريل: '), x.subtitle) : null,
        i.caption || i.brief ? h('div', { class: 'small pre' }, h('b', {}, 'الكابشن: '), String(i.caption || i.brief)) : null,
        i.how_to_apply ? h('div', { class: 'small muted' }, '📝 ', String(i.how_to_apply)) : null,
        h('div', { class: 'ff-files' }, edit ? h('button', { class: 'btn small', onclick: () => edit(i) }, '✏️ عدّل') : null,
          /^https?:\/\//.test(String(i.link || '')) ? h('a', { class: 'btn small', href: String(i.link), target: '_blank', rel: 'noopener' }, '🔗 المرجع') : null,
          i.folder ? h('a', { class: 'btn small', href: String(i.folder), target: '_blank', rel: 'noopener' }, '📁 الفولدر') : null));
      const byDate = l => l.slice().sort((a, b) => (M.day(a.publish_date) || '9').localeCompare(M.day(b.publish_date) || '9') || String(a.id).localeCompare(String(b.id)));
      const draftOf = (draft, i) => draft.find(r => Number(r.n) === parseInt(String(i.id).split('-').pop(), 10));

      const reviewView = (state, items, draft) => {
        const mine = can(NEED[state]) && !ro, mk = month;
        const msg = h('p', { class: 'small', style: 'color:#b3261e' });
        const act = async (btn, action, payload, ok) => { btn.disabled = true; msg.textContent = 'بيحفظ في الاستوديو…';
          try { await api(action, payload); toast(ok); await draw(); } catch (e) { btn.disabled = false; msg.textContent = '⚠️ ' + e.message; } };
        const edit = i => {
          const d = h('dialog', { class: 'sw-dlg' }), close = () => { d.close(); d.remove(); }, m2 = h('p', { class: 'small', style: 'color:#b3261e' });
          const fin = h('textarea', { rows: 2 }), cap = h('textarea', { rows: 4 }), scr = h('textarea', { rows: 5 }); fin.value = i.final_idea || ''; cap.value = i.caption || i.brief || ''; scr.value = i.script || '';
          const prod = h('input', { value: i.product || '' });
          const type = h('select', {}, M.PL_TYPES.map(t => h('option', { value: t, selected: i.content_type === t }, t)));
          const shoot = h('select', {}, [['نعم', 'تصوير'], ['لا', 'تصميم']].map(([v, l]) => h('option', { value: v, selected: (String(i.needs_shoot) === 'لا' ? 'لا' : 'نعم') === v }, l)));
          const f = (l, el) => h('label', { class: 'f' }, h('span', {}, l), el);
          const go = h('button', { class: 'btn primary', style: 'width:100%;margin-top:12px' }, '💾 احفظ التعديل');
          go.onclick = async () => { go.disabled = true; m2.textContent = 'بيحفظ…';
            try { await api('planEdit', { month: mk, changes: [{ id: i.id, fields: { final_idea: fin.value.trim(), caption: cap.value.trim(), brief: cap.value.trim(), script: scr.value.trim(), product: prod.value.trim(), content_type: type.value, needs_shoot: shoot.value } }] });
              close(); toast('اتحفظ ✓'); await draw(); } catch (e) { go.disabled = false; m2.textContent = '⚠️ ' + e.message; } };
          d.append(h('div', { style: 'text-align:end' }, h('button', { class: 'btn small', onclick: close }, 'إغلاق ✕')), h('b', {}, `${i.id} · ${M.day(i.publish_date) || 'من غير تاريخ'}`),
            f('الفكرة', fin), f('الكابشن', cap), f('السيناريو والتفاصيل', scr), f('المنتج', prod), f('النوع', type), f('تصوير ولا تصميم', shoot), go, m2);
          document.body.append(d); d.showModal();
        };
        const why = h('textarea', { rows: 2, placeholder: 'ملاحظات الإرجاع (إجباري)' });
        const ok = h('button', { class: 'btn primary' }, state === 'plan_review' ? `✅ راجعتها، ابعتها للاعتماد (${who('approver')})` : '✅ اعتمد الخطة ووزّعها على الفريق');
        ok.onclick = () => { if (state === 'plan_ok' && !confirm(`اعتماد خطة ${M.monthName(mk)}: ${items.length} قطعة هتتوزع على التصوير والتصميم بمواعيد الدفعات وتتفتحلها فولدرات. تكمل؟`)) return;
          act(ok, 'planDecide', { month: mk, decision: 'approve' }, state === 'plan_ok' ? 'الخطة اتعتمدت واتوزعت ✓' : 'اتبعتت للاعتماد ✓'); };
        const back = h('button', { class: 'btn' }, `↩️ رجّعها لـ ${who('writer')}`);
        back.onclick = () => { if (!why.value.trim()) { msg.textContent = 'اكتب ملاحظات الإرجاع'; return; } act(back, 'planDecide', { month: mk, decision: 'return', note: why.value.trim() }, 'رجعت للكتابة'); };
        const c = M.counts(items.map(i => ({ type: i.content_type })));
        return h('div', {},
          h('div', { class: 'card' }, h('strong', {}, `${items.length} منشور في الخطة`), h('div', { class: 'chips' }, M.PL_TYPES.filter(t => c[t]).map(t => h('span', { class: 'chip' }, `${t}: ${c[t]}`))),
            mine ? h('div', {}, h('div', { class: 'ff-files', style: 'margin-top:10px' }, ok), h('details', { style: 'margin-top:8px' }, h('summary', {}, '↩️ فيها ملاحظات؟ رجّعها'), why, back), msg)
              : h('div', { class: 'small muted' }, `الخطوة دي عند ${who(NEED[state])}. إنت شايفها قراية بس.`)),
          h('div', { class: 'card' }, byDate(items).map(i => itemCard(i, draftOf(draft, i), mine ? edit : null))));
      };

      const liveView = items => {
        const groups = Object.entries(items.reduce((a, i) => { const k = STAGES[i.stage]?.[0] || OFF_STAGES[i.stage] || i.stage; (a[k] ||= []).push(i); return a; }, {}));
        const done = items.filter(i => ['published', 'camp_done'].includes(i.stage)).length, late = items.filter(i => STAGES[i.stage] && i.deadlines?.[i.stage] && M.day(i.deadlines[i.stage]) < today).length;
        return h('div', {},
          h('div', { class: 'card' }, h('strong', {}, `${items.length} قطعة · اتنشر ${done}`), late ? h('span', { class: 'chip', style: 'margin-inline-start:8px;color:#b3261e' }, `${late} متأخرة`) : null,
            h('div', { class: 'chips' }, groups.map(([k, l]) => h('span', { class: 'chip' }, `${k}: ${l.length}`))),
            h('div', { class: 'small muted' }, 'الشغل على كل قطعة من «مطلوب مني» و«خط الإنتاج».')),
          h('div', { class: 'card' }, byDate(items).map(i => itemCard(i))));
      };

      await draw();
    } catch (e) { root.replaceChildren(h('p', { class: 'err' }, '⚠️ مقدرتش أقرا داتا الاستوديو: ', e.message)); }
  })();
  return root;
}
