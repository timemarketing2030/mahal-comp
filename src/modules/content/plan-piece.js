// قطعة في خطة لسه بتتراجع: كارتها في القايمة، ونافذتها (الكلام بخاناته وجنبه شات التعديل). بتتفتح من «الخطة» ومن إشعار التعديل ومن الشات.
import { h } from '../../core/ui.js';
import { uiConfirm } from '../../core/dialog.js';
import { linksOf, onlySearch } from '../../shared/ref-link.js';
import { planAsked } from '../../shared/piece-chat.js';
import { brandSeasons } from '../../core/seasons.js';
import { STAGES } from './mine.js';
import * as M from './plan-model.js';
import { lookOf } from './work-model.js';
import { look, refBtn, folderBtn } from './work.js';
import { captionTools } from './caption-tools.js';
import { pieceChat } from './piece-chat.js';

const isSearch = i => !lookOf(i)?.files.length && !!onlySearch(i);
// المرجع مرة واحدة: صورته لو ليه صورة (والضغطة بتفتحه)، وإلا زرار البحث بس من غير خانة صورة فاضية
const pic = (i, ctx, cls) => lookOf(i)?.files.length || linksOf(i)[0] && !isSearch(i) ? look(i, ctx, { cls }) : null;
const ref = i => pic(i, null, '') ? null : refBtn(i);
const row = (label, v, cls = '') => String(v || '').trim() ? h('div', { class: 'pp-row ' + cls }, h('b', {}, label), h('div', { class: 'pre no-dialect' }, String(v).trim())) : null;
// اسم كل خانة حسب نوع المنشور (نفس أسماء شاشة الكتابة)
const label = (type, f, or) => (M.PL_TF[type] || []).find(x => x[0] === f)?.[1] || or;
function words(i) {
  const t = M.pieceText(i), type = i.content_type, miss = M.noCaption(type, t.caption);
  return [row(t.title ? 'الفكرة' : label(type, 'design', 'الفكرة'), t.title ? t.design : ''), row(label(type, 'tov', 'الكلام'), t.tov),
    miss ? h('div', { class: 'pp-row pp-miss' }, h('b', {}, '⚠️ الكابشن لسه ماتكتبش')) : row(type === 'ستوري' && /^الاختيارات/.test(t.caption) ? '' : label(type, 'caption', 'الكابشن'), t.caption),
    row('الهدف', t.goal, 'muted'), row('ملاحظات', t.notes, 'muted')];
}
const askBox = (i, who) => planAsked(i) ? h('div', { class: 'pp-row pp-askbox' }, h('b', {}, `✏️ مطلوب تعديل${who ? ' من ' + who : ''}`), h('div', { class: 'pre no-dialect' }, String(i.review_note || ''))) : null;
const meta = i => [i.content_type, String(i.needs_shoot) !== 'لا' ? 'تصوير' : i.content_type === 'ستوري' ? '' : 'تصميم', i.product].filter(Boolean).join(' · ');
const when = i => { const d = M.day(i.publish_date); return d ? `${M.weekday(d)} ${+d.slice(8, 10)}/${+d.slice(5, 7)}` : 'من غير تاريخ'; };

export function planCard(i, ctx, { edit, writer, open, chat }) {
  const t = M.pieceText(i), p = pic(i, ctx, 'wk-cover');
  return h('div', { class: 'ff-order wk-item pp' + (p ? '' : ' pp-nopic') }, p, h('div', { class: 'wk-txt' },
    h('b', { class: 'no-dialect' }, t.title || t.design || i.id),
    h('div', { class: 'small muted' }, `📅 ${when(i)} · ${meta(i)} · ${i.id}`),
    askBox(i, writer), words(i),
    h('div', { class: 'ff-files' }, edit ? h('button', { class: 'btn small', onclick: () => open('') }, '✏️ عدّل') : null, chat ? h('button', { class: 'btn small', onclick: () => open('chat') }, '💬 شات التعديل') : null, ref(i), folderBtn(i))));
}

// d = { ctx, R, api, roles, toast, redraw, card, prods }. at = 'chat' بيفتح على الشات
export function openPlanPiece(d, i, at = '') {
  const { ctx, R, api, roles } = d, ro = !!ctx.viewAs, admin = roles.includes('admin'), me = String(R.email || ctx.user?.email || '').toLowerCase();
  const judge = !ro && i.stage !== 'plan_draft' && (admin || roles.includes(STAGES[i.stage]?.[1])), asked = planAsked(i), fix = !ro && asked && roles.includes('writer');
  const msg = h('p', { class: 'small', style: 'color:#b3261e', role: 'status' }), t = M.pieceText(i), refresh = () => Promise.resolve(d.redraw()).catch(() => {});
  let close, base = '';
  const save = async (btn, done) => { const v = read(); if (!v.design && !v.tov) { msg.textContent = 'اكتب الفكرة أو الكلام'; return; }
    btn.disabled = true; msg.textContent = 'بيحفظ…';
    try { await api('planEdit', { month: String(i.plan || '').replace(/^'/, ''), id: i.id, changes: [{ id: i.id, fields: M.pieceFields(i, v), ...(done ? { done: true } : {}) }] }); base = JSON.stringify(v); close(); d.toast(done ? 'التعديل اتسلّم للمراجعة ✓' : 'اتحفظ ✓'); await refresh(); }
    catch (e) { btn.disabled = false; msg.textContent = '⚠️ ' + e.message; } };
  const ta = (v, rows) => { const e = h('textarea', { rows, class: 'no-dialect' }); e.value = v || ''; return e; }, field = (l, el) => h('label', { class: 'f' }, h('span', {}, l), el);
  const el = { design: ta(t.design, 3), tov: ta(t.tov, 4), subtitle: h('input', { value: t.subtitle }), caption: ta(t.caption, 3), ref: ta(i.link, 2), product: h('input', { value: i.product || '', list: 'ppProds' }) };
  el.ref.dir = 'auto';
  const type = h('select', {}, M.PL_TYPES.map(x => h('option', { value: x, selected: i.content_type === x }, x))), shoot = h('select', {}, [['نعم', 'تصوير'], ['لا', 'تصميم']].map(([v, l]) => h('option', { value: v, selected: (String(i.needs_shoot) === 'لا' ? 'لا' : 'نعم') === v }, l)));
  const read = () => ({ ...Object.fromEntries(Object.entries(el).map(([k, e]) => [k, e.value.trim()])), type: type.value, shoot: shoot.value });
  const capCtx = () => ({ brandName: ctx.brand?.name, market: ctx.brand?.market || 'sa', extra: ctx.brand?.modules?.content?.hashtags || [], product: el.product.value.trim(), cat: '', type: type.value, date: M.day(i.publish_date), title: el.design.value, seasons: brandSeasons(ctx.brand) });
  const fields = h('div', {}), paint = () => fields.replaceChildren(...M.PL_TF[type.value].flatMap(([f, l]) => [field(l, el[f]), f === 'caption' && type.value !== 'ستوري' ? captionTools(el.caption, capCtx) : null]).filter(Boolean),
    field('لينك المرجع', el.ref), field('المنتج', el.product), h('div', { class: 'pp-two' }, field('النوع', type), field('تصوير ولا تصميم', shoot)));
  type.onchange = paint;
  const undo = asked && !ro && String(i.deadlines?.back || '').split('|')[1] === me ? h('button', { class: 'btn small', onclick: async e => { e.target.disabled = true; try { await api('editUndo', { id: i.id }); close(); d.toast('طلب التعديل اتلغى'); await refresh(); } catch (x) { e.target.disabled = false; msg.textContent = '⚠️ ' + x.message; } } }, '↩️ الغي طلب التعديل') : null;
  let body;
  if (judge || fix) {
    if (!M.PL_TF[type.value]) type.value = 'بوست'; paint(); base = JSON.stringify(read());
    body = [fields, h('datalist', { id: 'ppProds' }, d.prods.map(n => h('option', { value: n }))), h('div', { class: 'ff-files', style: 'margin-top:12px' },
      fix ? h('button', { class: 'btn primary', onclick: e => save(e.target, true) }, '✅ احفظ وسلّم التعديل') : null, judge ? h('button', { class: 'btn' + (fix ? '' : ' primary'), onclick: e => save(e.target, false) }, '💾 احفظ') : null)];
  } else body = words(i);
  const sent = h('div', { class: 'pc-sent', role: 'status', hidden: true }), talk = R.native && !ro ? pieceChat(ctx, api, i, {
    edited: (note, turn) => { sent.hidden = false; sent.replaceChildren(h('b', {}, `✏️ التعديل وصل لـ${turn.names.slice(0, 2).join(' و') || 'كاتب الخطة'}`), h('div', { class: 'small' }, 'القطعة مكانها في الخطة، وهتعرف لما التعديل يخلص.')); refresh(); },
    undone: () => { sent.hidden = true; refresh(); } }) : null;
  const main = h('div', { class: 'pc-main pp' }, h('b', { class: 'pp-t no-dialect' }, t.title || t.design || i.id), h('div', { class: 'small muted' }, [i.id, when(i), meta(i), STAGES[i.stage]?.[0]].filter(Boolean).join(' · ')),
    askBox(i), undo, sent, h('div', { class: 'pp-ref' }, pic(i, ctx, 'wk-cover'), ref(i)), body, msg);
  close = d.card(main, talk);
  const dlg = main.closest('dialog'), leave = async () => { if (base && JSON.stringify(read()) !== base && !await uiConfirm('تقفل من غير حفظ؟\nالكلام اللي عدّلته هنا لسه مااتحفظش.', { ok: 'اقفل من غير حفظ', cancel: 'ارجع أكمّل', danger: true })) return; close(); };
  const shut = dlg.querySelector(':scope > div:first-child > button:not(.pc-go)'); // زرار الإغلاق وEsc بيسألوا لو فيه كلام مااتحفظش
  dlg.addEventListener('click', e => { if (shut?.contains(e.target)) { e.stopPropagation(); leave(); } }, true); dlg.addEventListener('cancel', e => { if (e.target !== dlg) return; e.preventDefault(); leave(); });
  if (at === 'chat' && talk) setTimeout(() => talk.scrollIntoView({ block: 'nearest' }), 50);
}
