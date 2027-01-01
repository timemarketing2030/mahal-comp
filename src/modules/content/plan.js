// «الخطة الشهرية» في استوديو المحتوى: كتابة الخطة سطر سطر، إرسالها للمراجعة، مراجعتها واعتمادها أو إرجاعها،
// ومتابعة قطعها بعد التوزيع. الداتا في الاستوديو نفسه (شيت المسودات + قطع الأفكار)، والإجراءات بسيرفره
// (planDraftSave / planUpload / planEdit / planDecide) بنفس صلاحياته: الكاتب يكتب، المراجع يراجع، المعتمد يعتمد.
import { h, empty } from '../../core/ui.js';
import { uiConfirm, uiError, uiPrompt } from '../../core/dialog.js';
import { remoteDb } from '../../core/remote.js';
import { roleIn } from '../../core/permissions.js';
import { STAGES, OFF_STAGES, piecesFrom, rolesOf, studioApi, pieceDesk, isLate, planFinal, planDone } from './mine.js';
import { weeksCard } from './score.js';
import { readSheetFile, SHEET_ACCEPT } from '../../core/sheet-file.js';
import * as M from './plan-model.js';
import { WORK_TAG, workFiles } from './work-model.js';
import * as TM from './times.js';
import { captionTools } from './caption-tools.js';
import { look, refBtn, folderBtn } from './work.js';
import { storefront } from '../products/model.js';
import { brandSeasons, seasonEvents, SEASON_KINDS } from '../../core/seasons.js';

const ryToday = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
const STATE = { none: 'لسه ماتبعتتش', plan_draft: 'رجعت للكتابة', plan_review: 'عند المراجعة', plan_ok: 'مستنية الاعتماد', live: 'اتعتمدت واتوزعت ✓' };
const NEED = { plan_draft: 'writer', plan_review: 'reviewer', plan_ok: 'approver' };

export async function render(ctx) {
  const { store } = ctx;
  const root = h('div', {}, h('div', { class: 'loading' }, 'بيحمّل من الاستوديو…'));
  (async () => {
    try {
      const R = await remoteDb(store, 'studio', ctx.brand, ctx.member?.email), api = studioApi(ctx, R);
      const em = String(ctx.viewAs?.email || R.email || '').toLowerCase();
      const me = await R.one('rows', 'team__' + em);
      if (!me) return root.replaceChildren(empty('إيميلك مش في فريق الاستوديو.'));
      const roles = rolesOf(me), can = r => roles.includes('admin') || roles.includes(r);
      const ro = !!ctx.viewAs;
      const targets = ctx.brand?.modules?.content?.planTargets || {}; // عدد مستهدف لكل نوع في الشهر (إعداد للبراند)
      const sheet = name => R.list('rows', R.F.where('s', '==', name)).catch(() => []);
      const team = (await sheet('الفريق')).filter(r => String(r.v?.[0] || '').includes('@')).map(r => ({ name: String(r.v[1] || r.v[0]), roles: rolesOf(r) }));
      const who = role => team.filter(t => t.roles.includes(role)).map(t => t.name).join('، ') || '—';
      // في المراجعة قرار واحد بيكفي: لو حد معاه المراجعة والاعتماد بيقفلها لوحده، فالسطر بيقول مين يعتمد ومين يراجع بس
      const waitWho = state => { const l = state === 'plan_review' ? team.filter(t => t.roles.includes('reviewer')) : [], names = x => x.map(t => t.name).join('، '), fin = l.filter(t => t.roles.includes('approver')), rev = l.filter(t => !fin.includes(t));
        return fin.length && rev.length ? `مستنية واحد منهم: ${names(fin)} (يعتمد) أو ${names(rev)} (يراجع)` : 'عند: ' + who(NEED[state]); };
      const toast = m => { const t = h('div', { class: 'ff-toast' }, m); document.body.append(t); setTimeout(() => t.remove(), 4000); };
      // المنتجات لاختيار المنتج: كل اللي ظاهر على متجر البراند الأساسي (سلة أو ووكومرس حسب البراند) بأقسام المتجر.
      // لو المتجر لسه ماتسحبش، بيرجع لكتالوج المنصة.
      let prods = [];
      const first = l => l.find(u => /^https:\/\//.test(u || '')) || '';
      if (ctx.brand?.modules?.products?.enabled) Promise.all([store.mdocs(ctx.brand.id, 'products', 'remote').catch(() => []), store.mdocs(ctx.brand.id, 'products', 'config').catch(() => []), store.mdocs(ctx.brand.id, 'products', 'items').catch(() => [])]).then(([remote, cfg, items]) => {
        const shop = storefront(remote, cfg.find(x => x.id === 'settings') || {}), seen = new Set(), keep = n => n && !seen.has(n) && seen.add(n);
        prods = (shop.length ? shop.map(r => ({ name: String(r.name || ''), cat: String(r.category || 'من غير قسم').trim(), img: first((r.images || []).map(x => typeof x === 'string' ? x : x?.url)), url: first([r.url]) }))
          : items.filter(i => !i.deleted).map(i => ({ name: String(i.name || ''), cat: String(i.category || 'من غير قسم').split('›').pop().trim(), img: first([i.images?.[0]].map(x => typeof x === 'string' ? x : x?.url)), url: first([i.url, ...Object.values(i.links || {}).map(x => x?.url)]) })))
          .filter(x => keep(x.name)).slice(0, 1500); }).catch(() => {});
      const capCtx = (product, type, date, title) => ({ brandName: ctx.brand?.name, market: ctx.brand?.market || 'sa', extra: ctx.brand?.modules?.content?.hashtags || [], product, cat: prods.find(p => p.name === product)?.cat || '', type, date: M.day(date), title, seasons: brandSeasons(ctx.brand) });
      const fridayOk = !!ctx.brand?.modules?.content?.planFriday; // سيرفر الاستوديو بيقبل الجمعة؟ (إعداد)
      const events = m => seasonEvents(brandSeasons(ctx.brand), m);
      const bid = ctx.brand.id, pdrafts = () => store.mdocs(bid, 'content', 'planDrafts').catch(() => []);
      const today = ryToday(), T = TM.planTimes(TM.rulesFor((await store.workspace().catch(() => null))?.planRules, ctx.brand?.modules?.content)), N = T.batches.length, dm = d => d ? `${M.weekday(d)} ${+d.slice(8, 10)}/${+d.slice(5, 7)}` : '—';
      let month = null, redo = '', rows = null, rowsFor = '', saveT = null, dirty = false, savedAt = '', planSheet = null, setup = null;
      // المسودة بتتحفظ على المنصة نفسها (brands/<b>/m/content/planDrafts/<الشهر>)، والإرسال للمراجعة هو اللي بيروح لسيرفر الاستوديو
      const flush = async () => { clearTimeout(saveT); if (!dirty || ro) return; dirty = false; try { await store.setMdoc(bid, 'content', 'planDrafts', rowsFor, { month: rowsFor.slice(0, 7), sent: false, rows: rows.map(r => ({ ...r })), ...(setup ? { setup } : {}) }); savedAt = new Date().toISOString(); } catch (e) { dirty = true; throw new Error(/permission/i.test(e.message) ? 'مش مسموحلك تحفظ في قسم المحتوى على المنصة (دورك مشاهد)' : e.message); } };

      const desk = pieceDesk(ctx, R, api, roles, () => draw());
      let pickF = 'all', shutTimes = null; // فلتر شبكة الصور، وقفل نافذة المواعيد لو الشاشة اترسمت من جديد
      const draw = async () => {
        shutTimes?.(); shutTimes = null;
        const [ideaDocs, draftDocs, archDocs, mine] = await Promise.all([sheet('الأفكار'), sheet(M.SH_DRAFT), sheet(M.SH_ARCH), pdrafts()]);
        const ideas = piecesFrom(ideaDocs);
        const wkCard = weeksCard(ideas, today, Math.max(1, parseInt((await R.one('settings', 'studio').catch(() => null))?.postsPerWeek, 10) || 4));
        const months = [...new Set([...ideas.map(i => String(i.plan || '')), ...M.sheetRows(draftDocs).map(r => r.month), ...mine.map(d => d.id.slice(0, 7)), today.slice(0, 7), M.addMonth(today.slice(0, 7), 1)].filter(x => /^\d{4}-\d{2}$/.test(x)))].sort().reverse();
        // الافتراضي: خطة مستنية حد، وإلا الشهر الجاي (الخطة بتتكتب قبل شهرها)
        const cur = today.slice(0, 7), nxt = M.addMonth(cur, 1);
        month ||= months.find(m => M.planState(ideas, m).state.startsWith('plan_')) || (M.planState(ideas, cur).state === 'live' && M.planState(ideas, nxt).state === 'none' && today.slice(8) <= '15' ? cur : nxt);
        // بمعرّف الشهر على طول: المستند جواه id بتاع شيت جوجل، فالبحث في القايمة بالـ id مايلاقيش الشهر
        planSheet = await store.mdoc(bid, 'studio', 'planSheets', month).catch(() => null);
        const { state, items, live } = M.planState(ideas, month);
        // adding: إضافة على خطة معتمدة (بتتكتب، أو بعتوها وبتتراجع). مسودتها لوحدها، والمعتمد مابيتلمسش
        const adding = live.length > 0 && (state !== 'live' || redo === month), draftId = adding ? M.addId(month) : month;
        const own = mine.find(d => d.id === draftId), legacy = adding ? [] : M.sheetRows(draftDocs, month), base = adding ? M.lastNo(live) : 0;
        // المسودة: بتاعة المنصة أولاً، ولو مفيش يبقى اللي اتكتب في الاستوديو القديم. n = ترتيب السطر بين اللي اتبعتوا (رقم القطعة)
        const draft = own?.rows?.length ? M.uploadable(M.draftRows(own.rows)).map((r, k) => ({ ...r, n: base + k + 1 })) : legacy;
        const pick = h('select', { onchange: async e => { try { await flush(); } catch (x) { toast('⚠️ ' + x.message); } month = e.target.value; rows = null; draw(); } },
          months.map(m => h('option', { value: m, selected: m === month }, `${M.monthName(m)} · ${STATE[M.planState(ideas, m).state]}`)));
        const head = h('div', { class: 'card', style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:center' }, h('strong', {}, '📅 خطة'), pick,
          h('span', { class: 'chip', style: state === 'live' ? 'color:#1b7a3d' : state === 'none' ? '' : 'color:#b26a00' }, STATE[state]),
          NEED[state] ? h('span', { class: 'small muted' }, waitWho(state)) : null, h('span', { style: 'flex:1' }));
        // المواعيد والدفعات وجدول الأسابيع ورا زرار، عشان البوستات نفسها تبقى أول حاجة
        const times = (...cards) => { cards = cards.filter(Boolean); return cards.length ? h('button', { class: 'btn small pg-b', onclick: () => { shutTimes = desk.dialog(h('div', { class: 'pg-times' }, cards)); } }, '⏰ المواعيد') : null; };

        // «جدول النشر الجاي» بيظهر للمتابع في كل حالات الخطة (مش بس لما تبقى شغالة)؛ اللي بيكتب الخطة بيشوف المحرر بس
        // الكاتب يقدر يكمّل خطة بعتها وهي لسه في المراجعة: بيفتح المحرر، والإرسال بيبدّل اللي راح (السيرفر بيسمح بده قبل الاعتماد)
        const canRedo = state === 'plan_review' && can('writer') && !ro, redoing = canRedo && redo === month, addOpen = state === 'live' && adding && can('writer') && !ro;
        const addNote = adding ? h('div', { class: 'card' }, h('strong', {}, '➕ إضافة على خطة معتمدة'), h('div', { class: 'small muted' }, `فيه ${live.length} قطعة معتمدة شغالة زي ما هي، ودي إضافة عليها بتعدّي على المراجعة والاعتماد لوحدها.`), addOpen ? h('button', { class: 'btn small', onclick: async () => { try { await flush(); } catch (x) { toast('⚠️ ' + x.message); return; } redo = ''; rows = null; draw(); } }, 'ارجع من غير إرسال') : null) : '';
        if (state === 'none' || state === 'plan_draft' || redoing || addOpen) {
          if (!can('writer')) return root.replaceChildren(head, planDue(state), wkCard, h('div', { class: 'card' }, empty(`خطة ${M.monthName(month)} لسه بتتكتب عند ${who('writer')}${draft.length ? ` (${draft.length} سطر لحد دلوقتي)` : ''}.`)));
          // إضافة جديدة بتبدأ فاضية (أو من مسودتها لو لسه مااتبعتتش)
          if (!rows || rowsFor !== draftId) { rows = addOpen ? (own?.rows?.length && !own.sent ? M.draftRows(own.rows) : []) : own?.rows?.length ? M.keepRefs(M.draftRows(own.rows), items, base) : legacy.length ? M.draftRows(legacy) : M.itemsAsRows(items); rowsFor = draftId; setup = M.cleanSetup(own?.setup); dirty = false; savedAt = own?.at || legacy[0]?.at || ''; }
          const arch = [...M.sheetRows(archDocs), ...mine.filter(d => d.id.slice(0, 7) !== month).flatMap(d => (d.rows || []).map(r => ({ ...r, month: d.id.slice(0, 7) })))];
          return root.replaceChildren(head, addNote, addOpen ? '' : planDue(state, items), redoing ? h('div', { class: 'card' }, h('div', { class: 'small' }, 'إنت بتكمّل خطة اتبعتت للمراجعة. اللي عند المراجعة هيفضل زي ما هو لحد ما تبعت من جديد.'), h('button', { class: 'btn small', onclick: async () => { try { await flush(); } catch (x) { toast('⚠️ ' + x.message); return; } redo = ''; draw(); } }, 'ارجع من غير إرسال')) : '', editor(addOpen ? [] : items, arch, adding));
        }
        if (state === 'live') { head.append(times(batchCard(items), wkCard));
          if (can('writer') && !ro && month >= cur) head.append(h('button', { class: 'btn small pg-b', title: 'تقدر تضيف عليها منشورات تعدّي على المراجعة والاعتماد، والمعتمد يفضل شغال زي ما هو.', onclick: () => { redo = month; rows = null; draw(); } }, '➕ كمّل الخطة المعتمدة'));
          return root.replaceChildren(liveView(items, head)); }
        const due = times(planDue(state, items), wkCard); if (due) head.append(due);
        root.replaceChildren(head, addNote, shortPlan(own), canRedo ? h('div', { class: 'card' }, h('strong', {}, 'عايز تكمّل الخطة أو تغيّر فيها؟'), h('div', { class: 'small muted' }, `الخطة عند ${who('reviewer')} للمراجعة، وتقدر تفتحها وتبعتها من جديد قبل ما تتراجع.${planSheet?.url ? ' وزرار «اسحب من الشيت» جواها.' : ''}`),
          h('div', { class: 'ff-files' }, h('button', { class: 'btn primary', onclick: async () => {
            const touched = items.filter(i => String(i.log || '').includes('عدّل في الخطة')).length;
            if (touched && !await uiConfirm(`المراجعة عدّلت على ${touched} قطعة. لو بعتّ الخطة من جديد، تعديلاتها هتتبدّل باللي عندك.`, { ok: 'افتح الخطة', danger: true })) return;
            redo = month; rows = null; draw(); } }, '✏️ كمّل الخطة'))) : '', reviewView(state, items, draft));
      };

      // ───── المواعيد: قبل الاعتماد (الخطة + الدفعات المتوقعة)، وبعده (تقدّم كل دفعة) ─────
      const box = (cls, title, ...kids) => h('div', { class: 'sc-week' + cls }, h('b', {}, title), ...kids);
      const line = (l, d, x = '') => h('div', { class: 'small' }, l + ': ', h('b', {}, dm(d)), x ? h('span', { class: 'muted' }, ' · ' + x) : null);
      // الخطة وصلت ناقصة: سطور في المسودة ليها نوع ومن غير كلام ماتبعتتش، فاللي بيراجع لازم يعرف
      const shortPlan = own => { const l = own?.rows || [], e = M.emptyRows(l).length;
        return e ? h('div', { class: 'card', style: 'border-color:#e6a5a0' }, h('strong', { style: 'color:#b3261e' }, `⚠️ الخطة ناقصة: ${l.length - e} من ${l.length} سطر بس مكتوبين`), h('div', { class: 'small' }, `الـ${e} الباقيين لسه فاضيين عند ${who('writer')} وماتبعتوش. لازم تتكمّل قبل الاعتماد، لأن بعده ماينفعش يتضاف عليها.`)) : ''; };
      const planDue = (state, items = []) => {
        if (T.off) return '';
        const D = TM.planDates(month, T), B = TM.batchDates(month, today, T), step = state === 'none' ? 'plan_draft' : state, late = today > D.plan_ok;
        const STEPS = [['plan_draft', 'الكتابة'], ['plan_review', 'المراجعة'], ['plan_ok', 'الاعتماد']], at = STEPS.findIndex(x => x[0] === step);
        return h('div', { class: 'card' }, h('strong', {}, `⏰ مواعيد خطة ${M.monthName(month)}`), ctx.member?.isAdmin && !ctx.viewAs ? h('a', { class: 'small', style: 'margin-inline-start:8px', href: '#/all/admin/planrules' }, '⚙️ عدّل القواعد') : null, late ? h('span', { class: 'chip', style: 'margin-inline-start:8px;color:#b3261e' }, 'الخطة متأخرة عن ميعادها') : null,
          h('div', { class: 'sc-weeks' },
            box(late ? ' short' : '', 'الخطة نفسها', ...STEPS.map(([k, l], i) => {
              const now = i === at; let d = D[k];
              if (i < at) return h('div', { class: 'small' }, `✓ ${l}: `, h('b', {}, i === at - 1 && M.day(items[0]?.stage_since) ? 'خلصت ' + dm(M.day(items[0].stage_since)) : 'خلصت'), h('span', { class: 'muted' }, ' · ' + who(NEED[k])));
              if (now) d = M.day(items[0]?.deadlines?.[k]) || d; // الميعاد الفعلي اللي اتحط لصاحب الخطوة لما وصلته
              if (!now && d < today) return h('div', { class: 'small' }, l + ': ', h('b', {}, 'خلال يوم من وصولها'), h('span', { class: 'muted' }, ` · ${who(NEED[k])} · كان ميعادها ${dm(D[k])}`));
              return line((now ? '👈 ' : '') + l, d, who(NEED[k]) + (d !== D[k] ? ` · كان ميعادها ${dm(D[k])}` : ''));
            })),
            ...B.list.map((b, i) => { const l = items.filter(x => TM.batchOf(x, N) === i + 1), sh = l.filter(x => String(x.needs_shoot) !== 'لا').length;
              return box('', `دفعة ${i + 1} (نشر ${TM.rangeText(i, N)})`, ...(items.length && !l.length ? [h('div', { class: 'small muted' }, 'مفيش قطع في الأيام دي')]
                : [!items.length || sh ? line('🎥 التصوير', b.shoot, who('shooter')) : null, line('🎨 التصميم', b.edit, who('designer'))])); })),
          B.late ? h('div', { class: 'small muted', style: 'margin-top:8px' }, `المواعيد العادية عدّت، فالأيام الباقية متقسمة على ${TM.batchesWord(N)}. المواعيد دي لو الخطة اتعتمدت النهارده، وكل قطعة بتخلص قبل يوم نشرها.`) : null);
      };
      const batchCard = items => {
        const bs = TM.batchProgress(items, today, N), msg = h('p', { class: 'small', style: 'color:#b3261e' });
        const part = (l, x, w) => x.n ? h('div', { class: 'small' }, line(l, x.due, w), h('div', { class: 'camp-bar', style: 'margin:4px 0' }, h('i', { style: `width:${x.done / x.n * 100}%` })), `${x.done} من ${x.n}`, x.late ? h('span', { style: 'color:#b3261e' }, ` · ${x.late} متأخر`) : null) : null;
        const re = !ro && (can('approver') || can('manager')) && items.some(i => [...TM.WORK_STAGES, 'brief', 'review', 'script_ok'].includes(i.stage)) ? h('button', { class: 'btn auto-go' }, '⏰ وزّع المواعيد من جديد') : null;
        if (re) re.onclick = async () => {
          const B = TM.batchDates(month, today, T);
          if (!await uiConfirm(`توزّع مواعيد خطة ${M.monthName(month)} من جديد؟\nاللي لسه ماخلصش بس هو اللي ميعاده هيتغيّر:\n` + B.list.map((b, i) => `دفعة ${i + 1}: التصوير ${dm(b.shoot)}، والتصميم ${dm(b.edit)}`).join('\n') + '\nوأي قطعة نشرها أقرب من كده بتخلص قبل يوم نشرها.', { ok: 'وزّع المواعيد' })) return;
          re.disabled = true; try { const r = await api('planRetime', { month }); toast(`اتوزّعت مواعيد ${r.changed} قطعة ✓`); await draw(); } catch (e) { re.disabled = false; msg.textContent = '⚠️ ' + e.message; } };
        return h('div', { class: 'card' }, h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' }, h('strong', { style: 'flex:1' }, `⏰ التنفيذ على ${TM.batchesWord(N)}`), re ? h('div', { class: 'ff-files' }, re) : null),
          h('div', { class: 'sc-weeks' }, bs.filter(b => b.edit.n).map(b => box(b.edit.done === b.edit.n ? ' ok' : b.shoot.late || b.edit.late ? ' short' : '', `دفعة ${b.n}`, part('🎥 التصوير', b.shoot, who('shooter')), part('🎨 التصميم', b.edit, who('designer'))))), msg);
      };

      const pimg = p => { if (!p?.img) return h('span', { class: 'pl-pimg pl-noimg' }, '🏷️'); const i = h('img', { class: 'pl-pimg', src: p.img, loading: 'lazy', alt: '' }); i.addEventListener('error', () => { i.style.visibility = 'hidden'; }, { once: true }); return i; };
      // ───── اختيار المنتج: بالقسم أو بالبحث، أو «بدون منتج» ─────
      const pickProduct = (r, done) => {
        const d = h('dialog', { class: 'sw-dlg' }), close = () => { d.close(); d.remove(); };
        const cats = [...new Set(prods.map(p => p.cat))].sort(); let cat = '', q = '';
        const list = h('div', { class: 'pl-plist' }), chips = h('div', { class: 'chips' });
        const choose = (name, none) => { r.product = name; r.noProduct = !!none; close(); done(); };
        const card = p => h('button', { class: 'pl-pitem' + (r.product === p.name ? ' on' : ''), title: p.name, onclick: () => choose(p.name) }, pimg(p), h('span', { class: 'pl-pname' }, p.name));
        const fill = () => { const l = prods.filter(p => (!cat || p.cat === cat) && (!q || p.name.toLowerCase().includes(q))), shown = l.slice(0, 120);
          chips.replaceChildren(h('button', { class: 'chip' + (!cat ? ' on' : ''), onclick: () => { cat = ''; fill(); } }, 'كل الأقسام'), ...cats.map(c => h('button', { class: 'chip' + (cat === c ? ' on' : ''), onclick: () => { cat = c; fill(); } }, `${c} (${prods.filter(p => p.cat === c).length})`)));
          // مقسومة أقسام: عنوان القسم وتحته كروت منتجاته بصورها
          const groups = cats.filter(c => shown.some(p => p.cat === c)).map(c => [h('div', { class: 'pl-pcat' }, c), h('div', { class: 'pl-pgrid' }, shown.filter(p => p.cat === c).map(card))]);
          list.replaceChildren(...(l.length ? groups.flat() : [empty('مفيش منتج بالاسم ده.')]),
            ...(l.length > shown.length ? [h('div', { class: 'small muted' }, `و${l.length - shown.length} كمان: اكتب في البحث أو اختار قسم.`)] : [])); };
        const free = h('input', { placeholder: 'أو اكتب اسم تاني (لو مش في القايمة)', value: prods.some(p => p.name === r.product) ? '' : r.product || '' });
        d.append(h('div', { style: 'display:flex;gap:8px;justify-content:space-between;align-items:center' }, h('b', {}, 'اختار المنتج'), h('button', { class: 'btn small', onclick: close }, 'إغلاق ✕')),
          h('button', { class: 'btn', style: 'width:100%;margin:10px 0', onclick: () => choose('', true) }, '🚫 بدون منتج (محتوى عام)'),
          h('input', { placeholder: '🔍 دوّر باسم المنتج', oninput: e => { q = e.target.value.trim().toLowerCase(); fill(); } }), chips, list,
          h('div', { style: 'display:flex;gap:6px;margin-top:10px' }, free, h('button', { class: 'btn', onclick: () => { if (free.value.trim()) choose(free.value.trim()); } }, 'تمام')));
        document.body.append(d); d.showModal(); fill();
      };

      // ───── كتابة الخطة ─────
      const openRows = new Set();
      const editor = (items, arch, adding) => {
        const mk = month, list = h('div', {}), cnt = h('div', { class: 'chips' }), saved = h('span', { class: 'small muted' });
        const msg = h('p', { class: 'small', style: 'color:#b3261e' });
        const note = items.find(i => i.review_note)?.review_note;
        const ev = events(mk), parts = [];
        const hintsOf = k => M.hints(rows, k, mk, today, { friday: fridayOk });
        const paintCounts = () => { const c = M.counts(rows);
          cnt.replaceChildren(...M.PL_TYPES.map(t => h('span', { class: 'chip', style: targets[t] ? (c[t] >= targets[t] ? 'color:#1b7a3d' : 'color:#b26a00') : '' }, `${t}: ${c[t]}${targets[t] ? ' / ' + targets[t] : ''}`)));
          saved.textContent = dirty ? '✏️ فيه تعديلات لسه ماتحفظتش…' : savedAt ? '💾 اتحفظت ' + new Date(savedAt).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''; };
        const paint = () => parts.forEach((p, k) => { if (k < rows.length) p(); }); // بعد مسح سطر الرسم القديم لسه بعدد السطور القديم لحد fill()
        const touch = () => { dirty = true; paintCounts(); paint(); clearTimeout(saveT);
          saveT = setTimeout(() => flush().then(paintCounts).catch(e => { msg.textContent = '⚠️ ' + e.message; }), 3000); };
        const TAG = { season: '🎉 موسم', lead: '⏳ تمهيد موسم', friday: '🕌 الجمعة', daily: '🔁 يومي' };
        const fill = () => {
          parts.length = 0;
          list.replaceChildren(...(rows.length ? rows.map((r, k) => {
            const set = (f, re) => e => { r[f] = e.target.value; touch(); if (re) fill(); };
            const ta = (f, l) => { const el = h('textarea', { rows: f === 'caption' ? 3 : 2, placeholder: l, disabled: ro, oninput: set(f) }); el.value = r[f] || '';
              const lab = h('label', { class: 'f' }, h('span', {}, l), el);
              return f === 'caption' && !ro ? h('div', { class: 'pl-capf' }, lab, captionTools(el, () => capCtx(r.product, r.type, r.date, r.subtitle))) : lab; };
            const hints = h('div', { class: 'chips' }), sum = h('span', { class: 'pl-sum' }), badge = h('span', {});
            parts.push(() => { const hs = hintsOf(k);
              hints.replaceChildren(...hs.map(([t, x]) => h('span', { class: 'chip', style: t === 'bad' ? 'background:#fdecea;color:#b3261e' : 'color:#b26a00' }, x)));
              badge.textContent = hs.some(x => x[0] === 'bad') ? '⛔' : hs.length ? '⚠️' : ''; 
              sum.textContent = String(r.design || r.tov || r.caption || '').split('\n')[0].slice(0, 70) || (r.type ? 'لسه من غير فكرة' : 'اختار النوع'); });
            const types = h('div', { class: 'pl-seg' }, M.PL_TYPES.map(t => h('button', { class: r.type === t ? 'on' : '', disabled: ro, onclick: () => { r.type = t; if (t === 'ريل' && !r.design) r.shoot = 'تصوير'; touch(); fill(); } }, t)));
            const prodB = h('button', { class: 'btn small pl-prodb', disabled: ro, onclick: () => pickProduct(r, () => { touch(); fill(); }) }, r.product ? [prods.find(p => p.name === r.product)?.img ? pimg(prods.find(p => p.name === r.product)) : '🏷️ ', h('span', {}, r.product.slice(0, 40))] : r.noProduct ? '🚫 بدون منتج' : '🏷️ اختار المنتج');
            const det = h('details', { class: 'card pl-row' + (r.tag ? ' pl-' + r.tag : ''), open: openRows.has(r), ontoggle: e => { e.target.open ? openRows.add(r) : openRows.delete(r); } },
              h('summary', {}, h('b', { class: 'pl-n' }, String(k + 1)),
                h('span', { class: 'pl-date' }, M.day(r.date) ? `${M.weekday(r.date)} ${+M.day(r.date).slice(8)}` : r.type === 'ستوري' ? 'طول الشهر' : 'من غير تاريخ'),
                r.type ? h('span', { class: 'chip' }, r.type + (r.type !== 'ستوري' ? ' · ' + r.shoot : '')) : null, r.tag ? h('span', { class: 'chip pl-tagc' }, TAG[r.tag]) : null,
                r.product ? h('span', { class: 'chip' }, '🏷️ ' + r.product.slice(0, 28)) : null, sum, badge),
              h('div', { class: 'pl-top' }, h('input', { type: 'date', value: M.day(r.date), min: mk + '-01', max: mk + '-31', disabled: ro, onchange: set('date', true) }), types,
                r.type && r.type !== 'ستوري' ? h('div', { class: 'pl-seg' }, ['تصميم', 'تصوير'].map(x => h('button', { class: r.shoot === x ? 'on' : '', disabled: ro, onclick: () => { r.shoot = x; touch(); fill(); } }, x))) : null, prodB,
                M.batchOf(r.date) ? h('span', { class: 'small muted' }, 'دفعة ' + M.batchOf(r.date)) : null,
                ro ? null : h('button', { class: 'btn small', title: 'نسخ السطر', onclick: () => { const c = { ...r, date: '' }; delete c.tag; rows.splice(k + 1, 0, c); openRows.add(c); touch(); fill(); } }, '⧉ نسخ'),
                ro ? null : h('button', { class: 'btn small', title: 'مسح السطر', onclick: async () => { if (M.filled(r) && !r.auto && !await uiConfirm(`تمسح سطر ${k + 1}؟`, { ok: 'امسح', danger: true })) return; const at = rows.indexOf(r); if (at < 0) return; rows.splice(at, 1); touch(); fill(); } }, '✕ مسح')),
              r.type ? h('div', { class: 'pl-fields' }, M.PL_TF[r.type].map(([f, l]) => ta(f, l))) : h('div', { class: 'small muted' }, 'اختار النوع الأول، وخاناته هتظهر هنا.'),
              h('div', { class: 'pl-fields' }, h('label', { class: 'f' }, h('span', {}, 'لينك مرجع'), h('input', { value: r.ref || '', dir: 'ltr', placeholder: 'https://', disabled: ro, oninput: set('ref') })), ta('notes', 'ملاحظات')),
              hints);
            return det;
          }) : [h('div', { class: 'card' }, empty('لسه مفيش سطور. دوس «⚡ وزّع شغل الشهر» واختار الأنواع وعددها والمنصة تجهّز هيكل الشهر، أو «➕ سطر».'))]));
          paintCounts(); paint();
        };
        const archMonths = [...new Set(arch.map(r => r.month))].filter(m => m !== mk && /^\d{4}-\d{2}$/.test(m)).sort().reverse();
        const send = h('button', { class: 'btn primary' }, `📤 ابعت الخطة للمراجعة (${who('reviewer')})`);
        send.onclick = async () => {
          const err = M.sendError(rows, mk, { friday: fridayOk }); if (err) { msg.textContent = '⚠️ ' + err; return; }
          const up = M.toUpload(rows), np = prods.length ? M.noProductRows(rows) : [];
          if (np.length && !await uiConfirm(`${np.length} منشور من غير منتج. تبعتهم كده؟\nسطر ${np.slice(0, 12).join('، ')}${np.length > 12 ? '…' : ''}. اختار المنتج من «🏷️ اختار المنتج» في السطر، أو «بدون منتج» لو المنشور مالوش منتج.`, { ok: 'كمّل من غير منتج', cancel: 'ارجع أختار' })) return;
          const nr = M.searchRefRows(rows);
          if (nr.length && !await uiConfirm(`${nr.length} منشور مرجعهم من غير لينك صورة أو فيديو بعينه. تبعتهم كده؟\nسطر ${nr.slice(0, 12).join('، ')}${nr.length > 12 ? '…' : ''}. اللي هيراجع والمصمم مش هيشوفوا صورة للمرجع. حط في «لينك مرجع» لينك الصورة أو الفيديو نفسه.`, { ok: 'كمّل من غير لينكات', cancel: 'ارجع أحط لينكات' })) return;
          if (!await uiConfirm(`تبعت ${up.length} منشور لـ ${who('reviewer')} للمراجعة؟`, { ok: 'ابعت للمراجعة' })) return;
          send.disabled = true; msg.textContent = 'بيبعت للاستوديو…';
          try { dirty = true; await flush(); const r = await api('planUpload', { month: mk, rows: up, ...(adding ? { add: true } : {}) }); if (adding) await store.setMdoc(bid, 'content', 'planDrafts', rowsFor, { sent: true }).catch(() => {}); toast(`اتبعتت ${r.count} منشور ✓`); rows = null; redo = ''; await draw(); }
          catch (e) { send.disabled = false; msg.textContent = '⚠️ ' + e.message; }
        };
        // إعدادات الخطة: اللي بيعمل الخطة بيختار الأنواع وعدد كل نوع، والتوزيع والشيت بيمشوا عليها
        const typesLine = st => M.PL_TYPES.filter(t => st.types[t]).map(t => `${st.types[t]} ${t}`).join('، ');
        const auto = async () => {
          const cur = setup || M.defaultSetup(rows, targets), have = M.counts(rows), d = h('dialog', { class: 'sw-dlg' }), close = () => { d.close(); d.remove(); };
          const inp = Object.fromEntries(M.PL_TYPES.map(t => [t, h('input', { type: 'number', min: 0, max: 60, inputmode: 'numeric', value: cur.types[t] })]));
          const daily = h('input', { type: 'checkbox', checked: cur.dailyStory }), sum = h('div', { class: 'small muted' });
          const read = () => M.cleanSetup({ types: Object.fromEntries(M.PL_TYPES.map(t => [t, inp[t].value])), dailyStory: daily.checked });
          const paintSum = () => { const st = read(); sum.textContent = st ? 'الخطة والشيت هيبقوا: ' + typesLine(st) + '.' : 'اكتب عدد لنوع واحد على الأقل.'; };
          Object.values(inp).forEach(i => { i.oninput = paintSum; }); paintSum();
          const go = h('button', { class: 'btn primary', style: 'width:100%;margin-top:12px', onclick: () => { const st = read(); if (!st) return; setup = st;
            const n = M.autoPlan(rows, mk, { events: ev, friday: fridayOk, setup }); close(); touch(); fill(); dirty = true; flush().then(draw).catch(e => { msg.textContent = '⚠️ ' + e.message; });
            toast(n ? `اتضاف ${n} سطر على إعداداتك. اكتب الأفكار واختار المنتجات.` : 'الإعدادات اتحفظت، والسطور الموجودة مكفّية الأعداد دي.'); } }, '⚡ احفظ ووزّع الشهر');
          d.append(h('h3', { style: 'margin-top:0' }, `إعدادات خطة ${M.monthName(mk)}`),
            h('p', { class: 'small muted' }, 'اختار الأنواع وعدد كل نوع في الشهر. اللي عدده صفر مش هيبقى في الخطة ولا في الشيت. السطور الموجودة بتفضل زي ما هي، والناقص بس بيتضاف.'),
            h('div', { class: 'pl-setup' }, M.PL_TYPES.map(t => h('label', { class: 'f' }, h('span', {}, t + (have[t] ? ` (موجود ${have[t]})` : '')), inp[t]))),
            h('label', { class: 'check', style: 'display:flex;gap:6px;align-items:center;margin:8px 0' }, daily, ' أول ستوري يبقى يومي ثابت (أسئلة وتفاعل)'),
            sum, go, h('button', { class: 'btn', style: 'width:100%;margin-top:8px', onclick: close }, 'إلغاء'));
          document.body.append(d); d.showModal(); };
        // القالب والرفع من شيت: القالب = سطور الشهر زي ما هي (ولو فاضي بيتوزّع الأول)، والمرفوع بيتضاف والمكتوب بيفضل
        // شيت الخطة على جوجل شيت: بيتولد مرة للشهر في فولدر محتوى البراند (بسطور الشهر، ولو فاضي بيتوزّع الأول)، وبعدها الزرار بيفتحه
        const sheetBtn = h('button', { class: 'btn', title: 'جوجل شيت للشهر ده في درايف البراند، يتملى هناك ويتسحب هنا' }, planSheet?.url ? '📄 افتح شيت الخطة' : '📄 صدّر شيت الخطة');
        const makeSheet = async remake => {
          if (!rows.length) M.autoPlan(rows, mk, { events: ev, friday: fridayOk, setup });
          rows.forEach(r => { r.rid ||= M.newRid(); }); touch(); fill();
          sheetBtn.disabled = true; sheetBtn.textContent = '⏳ بيعمل الشيت…';
          try { await flush();
            const L = M.sheetLayout(rows, `خطة محتوى ${M.monthName(mk)}`, prods);
            planSheet = await store.call('planSheet', { brandId: bid, month: mk, action: 'make', remake: !!remake, layout: L, products: M.sheetProducts(prods).slice(0, 800),
              lists: M.sheetLists(L, mk, prods), hide: [L.cols.rid] });
            sheetBtn.textContent = '📄 افتح شيت الخطة'; pullBtn.style.display = '';
            if (await uiConfirm(`شيت الخطة جاهز.\nجدول واحد مترتب حسب النوع، وكل نوع بترتيب أيامه${setup ? ' على إعدادات الخطة (' + typesLine(setup) + ')' : ''}. اختار القسم الأول، وقايمة المنتج هتجيب منتجات القسم ده بس، والصورة ورابط المنتج بيظهروا لوحدهم. وتاب «المنتجات» فيه كل قسم بمنتجاته وصورها. املاه وارجع اضغط «اسحب من الشيت». تصحيح الكابشن بيتكتب في عمود «مراجعة الكابشن».`, { ok: 'افتح الشيت', cancel: 'بعدين' })) window.open(planSheet.url, '_blank', 'noopener');
          } catch (e) { sheetBtn.textContent = planSheet?.url ? '📄 افتح شيت الخطة' : '📄 صدّر شيت الخطة'; uiError(e.message || String(e)); } finally { sheetBtn.disabled = false; } };
        sheetBtn.onclick = () => { if (planSheet?.url) { window.open(planSheet.url, '_blank', 'noopener'); return; } makeSheet(false); };
        // مدير القسم: شيت جديد بالشكل الحالي. القديم بيتسمّى «(قديم)» ويفضل في الدرايف، واللي اتكتب فيه ومااتسحبش مابيتنقلش.
        const remakeBtn = roleIn(ctx.member, bid, 'content') === 'manager' ? h('button', { class: 'btn small', style: planSheet?.url ? '' : 'display:none', title: 'شيت جديد للشهر بسطور الخطة اللي هنا. القديم بيفضل في الدرايف باسم «قديم».', onclick: async () => {
          if (!await uiConfirm('نعمل شيت جديد للشهر ده؟\nهيتعمل بسطور الخطة اللي على المنصة دلوقتي. الشيت القديم هيتسمّى «قديم» ويفضل في الدرايف، وأي حاجة مكتوبة فيه ومااتسحبتش مش هتتنقل، فاسحب الأول لو فيه كتابة جديدة.', { ok: 'اعمل شيت جديد' })) return;
          makeSheet(true); } }, '♻ شيت جديد') : null;
        const pullBtn = h('button', { class: 'btn', style: planSheet?.url ? '' : 'display:none', title: 'يجيب اللي اتكتب في شيت الخطة. مفيش حاجة هنا بتتمسح.' }, '⤵ اسحب من الشيت');
        pullBtn.onclick = async () => { pullBtn.disabled = true; const t0 = pullBtn.textContent; pullBtn.textContent = '⏳ بيسحب…';
          try { const r = await store.call('planSheet', { brandId: bid, month: mk, action: 'read' }); await takeSheet(r.values, true); }
          catch (e) { uiError(e.message || String(e)); } finally { pullBtn.disabled = false; pullBtn.textContent = t0; } };
        const takeSheet = async (text, fromG) => takeRows(M.fromSheet(Array.isArray(text) ? text : M.parseTable(text), mk), fromG);
        const takeRows = async (r, fromG) => {
          if (!r.rows.length) { uiError('مالقيتش سطور في الشيت.\nلازم صف عناوين فيه «الكابشن» أو «الفكرة وشرح التصميم»، وتحته سطور المحتوى. صدّر شيت الخطة من هنا وامشي على عناوينه.'); return; }
          const known = new Set(rows.map(x => x.rid).filter(Boolean)), upd = r.rows.filter(x => x.rid && known.has(x.rid)).length, fresh = r.rows.length - upd;
          const F = fromG ? null : M.fillEmpty(rows, r.rows);
          const c = M.counts(r.rows), kept = rows.length, nod = r.rows.filter(x => !x.date && x.type !== 'ستوري').length;
          const lines = [`${r.rows.length} سطر: ` + M.PL_TYPES.filter(t => c[t]).map(t => `${c[t]} ${t}`).join('، '), fromG ? `${upd} سطر هيتحدّث و${fresh} سطر جديد.` : '', kept ? F && (F.filled || F.dropped) ? `سطورك المكتوبة هتفضل زي ما هي.${F.filled ? ` ${F.filled} سطر فاضي هيتملا من الملف.` : ''}${F.dropped ? ` ${F.dropped} سطر فاضي من التوزيع التلقائي هيتشال.` : ''}` : `السطور اللي عندك (${kept}) هتفضل زي ما هي، مفيش حاجة هتتمسح.` : '', nod ? `${nod} سطر من غير تاريخ، هتحطه من هنا.` : '', r.unknown.length ? 'أعمدة مش هتتنقل: ' + r.unknown.join('، ') : ''].filter(Boolean);
          if (!await uiConfirm((fromG ? 'نسحب شيت الخطة؟' : 'نضيف سطور الشيت للخطة؟') + '\n' + lines.join('\n'), { ok: fromG ? 'اسحب' : 'ضيف السطور' })) return;
          rows.splice(0, rows.length, ...(F ? F.rows : M.mergeSheet(rows, r.rows))); touch(); fill(); toast(fromG ? `اتسحب الشيت ✓ ${upd} اتحدّث و${fresh} جديد.` : `اتضاف ${r.rows.length} سطر ✓ راجعهم وابعت للمراجعة.`); };
        // رفع الخطة ملف من الجهاز (Excel أو CSV أو جدول Word): بيتقري على جهازه ومابيترفعش في حتة، والسطور بتتضاف للمحرر
        const fileIn = h('input', { type: 'file', accept: SHEET_ACCEPT, style: 'display:none', onchange: async () => {
          const f = fileIn.files[0]; fileIn.value = ''; if (!f) return;
          fileBtn.disabled = true; fileBtn.textContent = '⏳ بيقرا الملف…';
          try { await takeRows(M.fromSheets(await readSheetFile(f, M.parseTable), mk)); } catch (e) { uiError(e.message || String(e)); } finally { fileBtn.disabled = false; fileBtn.textContent = '⬆️ ارفع ملف'; } } });
        const fileBtn = h('button', { class: 'btn', title: 'ملف Excel أو CSV أو جدول Word فيه الخطة بصف عناوين', onclick: () => fileIn.click() }, '⬆️ ارفع ملف');
        const pasteSheet = async () => { const t = await uiPrompt('الصق خلايا الشيت هنا\nحدد الجدول كله في جوجل شيت بصف العناوين، انسخه، والصقه.', '', { long: true, ok: 'اقرا السطور' }); if (t && t.trim()) takeSheet(t); };
        fill();
        return h('div', { class: 'st-plan' },
          note ? h('div', { class: 'card', style: 'border-color:#e9c46a;background:#fffaf0' }, h('b', {}, '↩️ الخطة رجعت بملاحظات: '), String(note)) : null,
          ev.length ? h('div', { class: 'card' }, h('strong', {}, `🎉 مواسم ${M.monthName(mk)}`), h('div', { class: 'chips' }, ev.map(e => h('span', { class: 'chip' }, `${SEASON_KINDS[e.season.k]?.[0] || '📌'} ${+e.date.slice(8)}: ${e.type === 'start' ? '' : 'تمهيد '}${e.season.n}`)))) : null,
          ro ? null : h('div', { class: 'card', style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
            h('button', { class: 'btn primary', title: 'تختار الأنواع وعدد كل نوع، والمنصة توزّعهم على الشهر. الشيت بيتصدّر بنفس الإعدادات.', onclick: auto }, setup ? '⚙ إعدادات الخطة والتوزيع' : '⚡ وزّع شغل الشهر'),
            setup ? h('span', { class: 'chip', title: 'إعدادات الخطة' }, '⚙ ' + typesLine(setup)) : null,
            h('button', { class: 'btn', onclick: () => { const r = M.blank(); if (rows.length) r.shoot = rows[rows.length - 1].shoot; rows.push(r); openRows.add(r); touch(); fill(); } }, '➕ سطر'),
            archMonths.length ? h('select', { onchange: async e => { const src = e.target.value; e.target.value = ''; if (!src) return; const a = arch.filter(r => r.month === src);
              if (!await uiConfirm(`يتنسخ ${a.length} سطر من خطة ${M.monthName(src)} كبداية؟ من غير التواريخ.`, { ok: 'انسخ السطور' })) return;
              M.draftRows(a).forEach(o => { o.date = ''; delete o.idea_id; rows.push(o); }); touch(); fill(); } },
              h('option', { value: '' }, '⤵ ابدأ من خطة شهر فات…'), archMonths.map(m => h('option', { value: m }, M.monthName(m)))) : null,
            fileBtn, fileIn, sheetBtn, pullBtn, remakeBtn,
            h('button', { class: 'btn', title: 'لو عندك شيت تاني: انسخ خلاياه والصقها', onclick: pasteSheet }, '📋 الصق من شيت تاني'),
            rows.length ? h('button', { class: 'btn small', onclick: () => { const all = rows.every(r => openRows.has(r)); rows.forEach(r => all ? openRows.delete(r) : openRows.add(r)); fill(); } }, '↕ افتح/اقفل الكل') : null,
            cnt, saved),
          fridayOk ? null : h('div', { class: 'small muted', style: 'margin:0 6px 8px' }, 'الجمعة لسه برّه التوزيع لحد ما سيرفر الاستوديو يقبلها.'),
          list,
          ro ? null : h('div', { class: 'card', style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center' },
            h('button', { class: 'btn', onclick: () => { dirty = true; flush().then(() => { paintCounts(); toast('اتحفظت ✓'); }).catch(e => { msg.textContent = '⚠️ ' + e.message; }); } }, '💾 حفظ'), send,
            h('span', { class: 'small muted' }, '⚠️ اقتراح، و⛔ بيوقف الإرسال (تاريخ ناقص أو برّه الشهر، سطر من غير نوع).'), msg));
      };

      // ───── قطع الخطة (قراية): للمراجعة والاعتماد وبعد التوزيع ─────
      const itemCard = (i, x, edit) => h('div', { class: 'ff-order wk-item' }, look(i, ctx, { cls: 'wk-cover' }), h('div', { class: 'wk-txt' },
        h('div', { class: 'ff-o-head' }, h('b', {}, i.final_idea || i.summary || i.id),
          h('span', { class: 'chip' }, STAGES[i.stage]?.[0] || OFF_STAGES[i.stage] || i.stage)),
        h('div', { class: 'small muted' }, [i.id, M.day(i.publish_date) || 'من غير تاريخ', i.content_type, String(i.needs_shoot) === 'لا' ? 'تصميم' : 'تصوير', i.product, STAGES[i.stage] && i.deadlines?.[i.stage] ? 'يخلص ' + dm(M.day(i.deadlines[i.stage])) : ''].filter(Boolean).join(' · ')),
        x?.tov ? h('div', { class: 'small pre' }, h('b', {}, 'الكلام: '), x.tov) : null,
        x?.subtitle ? h('div', { class: 'small' }, h('b', {}, 'عنوان الريل: '), x.subtitle) : null,
        i.caption || i.brief ? h('div', { class: 'small pre' }, h('b', {}, 'الكابشن: '), String(i.caption || i.brief)) : null,
        i.how_to_apply ? h('div', { class: 'small muted' }, '📝 ', String(i.how_to_apply)) : null,
        h('div', { class: 'ff-files' }, edit ? h('button', { class: 'btn small', onclick: () => edit(i) }, '✏️ عدّل') : null,
          refBtn(i),
          folderBtn(i))));
      const byDate = l => l.slice().sort((a, b) => (M.day(a.publish_date) || '9').localeCompare(M.day(b.publish_date) || '9') || String(a.id).localeCompare(String(b.id)));
      const draftOf = (draft, i) => draft.find(r => Number(r.n) === parseInt(String(i.id).split('-').pop(), 10));

      const reviewView = (state, items, draft) => {
        const mine = can(NEED[state]) && !ro, mk = month;
        const msg = h('p', { class: 'small', style: 'color:#b3261e' }), msgEnd = msg.cloneNode(), say = t => { msg.textContent = msgEnd.textContent = t; }; let busy = false;
        const act = async (btn, action, payload, ok) => { if (busy) return; busy = btn.disabled = true; say('بيحفظ في الاستوديو…');
          try { const r = await api(action, payload); toast(typeof ok === 'function' ? ok(r) : ok); await draw(); } catch (e) { busy = btn.disabled = false; say('⚠️ ' + e.message); } };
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
            f('الفكرة', fin), f('الكابشن', cap), captionTools(cap, () => capCtx(prod.value.trim(), type.value, i.publish_date, i.final_idea)), f('السيناريو والتفاصيل', scr), f('المنتج', prod), f('النوع', type), f('تصوير ولا تصميم', shoot), go, m2);
          document.body.append(d); d.showModal();
        };
        const why = h('textarea', { rows: 2, placeholder: 'ملاحظات الإرجاع (إجباري)' });
        const last = planFinal(state, roles), others = state === 'plan_review' ? team.filter(t => t.roles.includes('reviewer') && !t.roles.includes('approver')).map(t => t.name).join('، ') : '';
        // الزرار فوق القطع وتحتها: اللي بيقرا الخطة لآخرها بيلاقي القرار قدامه، لأن القراية لوحدها مابتتسجلش
        const okBtn = () => h('button', { class: 'btn primary', onclick: e => approve(e.currentTarget) }, !last ? `✅ راجعتها، ابعتها للاعتماد (${who('approver')})` : '✅ اعتمد الخطة ووزّعها على الفريق');
        const approve = async ok => { if (last && !await uiConfirm(`اعتماد خطة ${M.monthName(mk)}؟ ${items.length} قطعة هتتوزع على التصوير والتصميم بمواعيد الدفعات وتتفتحلها فولدرات.` + (others ? `\nالمراجعة مفتوحة كمان عند: ${others}. باعتمادك الخطة مش هتستنى المراجعة دي.` : ''), { ok: 'اعتمد ووزّع' })) return;
          act(ok, 'planDecide', { month: mk, decision: 'approve' }, r => planDone(state, r)); };
        const back = h('button', { class: 'btn' }, `↩️ رجّعها لـ ${who('writer')}`);
        back.onclick = () => { if (!why.value.trim()) { msg.textContent = 'اكتب ملاحظات الإرجاع'; return; } act(back, 'planDecide', { month: mk, decision: 'return', note: why.value.trim() }, 'رجعت للكتابة'); };
        const c = M.counts(items.map(i => ({ type: i.content_type })));
        return h('div', {},
          h('div', { class: 'card' }, h('strong', {}, `${items.length} منشور في الخطة`), h('div', { class: 'chips' }, M.PL_TYPES.filter(t => c[t]).map(t => h('span', { class: 'chip' }, `${t}: ${c[t]}`))),
            mine ? h('div', {}, h('div', { class: 'ff-files', style: 'margin-top:10px' }, okBtn()), h('details', { style: 'margin-top:8px' }, h('summary', {}, '↩️ فيها ملاحظات؟ رجّعها'), why, back), msg)
              : h('div', { class: 'small muted' }, `الخطوة دي عند ${who(NEED[state])}. إنت شايفها قراية بس.`)),
          h('div', { class: 'card' }, byDate(items).map(i => itemCard(i, draftOf(draft, i), mine ? edit : null))),
          mine ? h('div', { class: 'card' }, h('strong', {}, 'خلصت مراجعة الخطة؟'), h('div', { class: 'small muted' }, 'القراية والتعديل لوحدهم مابيقفلوش المراجعة. دوس الزرار عشان تتسجل باسمك.'), h('div', { class: 'ff-files', style: 'margin-top:10px' }, okBtn()), msgEnd) : '');
      };

      // ───── الخطة المعتمدة: شبكة صور بترتيب الأيام، والضغطة على البوست بتفتح كارته كله ─────
      const SHORT = { edit: ['تصميم', '🎨'], shoot: ['تصوير', '🎥'], raw_ok: ['اعتماد التصوير', '🎥'] };
      const liveView = (items, head) => {
        const ok = i => WORK_TAG[i.stage]?.[1] === 'ok', off = i => !STAGES[i.stage] && !ok(i), appr = roles.includes('approver');
        // المعتمد: اللي مستني قراره. غيره: اللي دوره عليه
        const wait = i => !off(i) && desk.canDo(i) && (!can('approver') || STAGES[i.stage]?.[1] === 'approver');
        const waitName = appr ? 'مستني اعتمادك' : can('approver') ? 'مستني الاعتماد' : 'مطلوب منك';
        const F = [['all', 'الكل', () => true], ['wait', waitName, wait], ['late', 'متأخر', i => !ok(i) && isLate(i, today)], ['done', 'خلص', ok]].map(([k, l, f]) => [k, l, items.filter(f)]).filter(([k, , l]) => k === 'all' || l.length);
        const bar = h('div', { class: 'pg-f' }), grid = h('div', { class: 'pg' });
        const cell = i => { const [verb, blank] = SHORT[i.stage] || [], late = !ok(i) && isLate(i, today), d = M.day(i.publish_date), has = workFiles(i).length, st = WORK_TAG[i.stage]?.[0];
          return desk.cell(i, { day: d ? `${M.weekday(d)} ${+d.slice(8, 10)}` : 'من غير تاريخ', late, blank, tag: ['final_ok', 'raw_ok'].includes(i.stage) && wait(i) && appr ? waitName : '',
            sub: (late ? '⏰ ' : '') + (has && st ? i.content_type || '' : off(i) ? OFF_STAGES[i.stage] || i.stage : ok(i) ? st : `عند ${who(STAGES[i.stage][1])} · ${verb || STAGES[i.stage][0]}`) }, who); };
        const fill = () => { const on = F.find(f => f[0] === pickF) || F[0];
          bar.replaceChildren(...F.map(f => h('button', { type: 'button', class: (f === on ? 'on ' : '') + f[0], 'aria-pressed': String(f === on), onclick: () => { pickF = f[0]; fill(); } }, `${f[1]} ${f[2].length}`)));
          grid.replaceChildren(...byDate(on[2]).map(cell)); };
        head.append(bar); fill();
        return h('div', {}, head, grid);
      };

      await draw();
    } catch (e) { root.replaceChildren(h('p', { class: 'err' }, '⚠️ مقدرتش أقرا داتا الاستوديو: ', e.message)); }
  })();
  return root;
}
