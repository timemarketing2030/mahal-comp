// مقاسات قطعة الكامبين جوه كارتها: البريف للمصوّر والمصمم، وخانة لكل مقاس وقت الرفع (المقاس بيتقري من الملف نفسه).
import { h } from '../../core/ui.js';
import { sheetRows } from './plan-model.js';
import { measure } from './preview.js';
import { workFiles } from './work-model.js';
import { RATIOS, pieceSizes, ratioOf, sizeBrief, sizeState } from '../../shared/camp-sizes.js';

// كامبين القطعة (من صفوف الاستوديو)، وnull لو مش قطعة كامبين
export const campOf = async (R, p) => !p.campaign ? null : sheetRows(await R.list('rows', R.F.where('s', '==', 'الكامبينات')).catch(() => [])).find(c => String(c.id) === String(p.campaign)) || null;
// شكل المقاس: مستطيل صغير بنفس النسبة
export const shape = r => { const [w, t] = (RATIOS[r] || RATIOS['1:1']).px, k = 30 / Math.max(w, t); return h('span', { class: 'cm-box', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(w * k)}px;height:${Math.round(t * k)}px` })); };

const WHO = { shooter: 'للمصوّر', designer: 'للمصمم والمونتاج' };
export function briefBox(camp, p) {
  const only = { shoot: 'shooter', raw_ok: 'shooter', edit: 'designer', final_ok: 'designer', camp_ok: 'designer', camp_ready: 'designer' }[p.stage];
  const who = only ? [only] : String(p.needs_shoot) === 'لا' ? ['designer'] : ['shooter', 'designer'];
  const l = who.map(w => [WHO[w], sizeBrief(camp, p.content_type, w)]).filter(x => x[1].length); if (!l.length) return null;
  return h('div', { class: 'cm-brief' }, h('b', {}, '📐 بريف المقاسات'), l.map(([t, lines]) => h('div', {}, h('small', { class: 'muted' }, t), lines.map(x => h('div', {}, x)))));
}
// مكان البريف في الكارت: بيتملي لما الكامبين تتقري
export function briefSlot(R, p) { if (!p.campaign) return null; const box = h('div', {}); campOf(R, p).then(c => { const b = c && briefBox(c, p); if (b) box.append(b); }).catch(() => {}); return box; }

// خانات المقاسات وقت الرفع. بيرجّع { el, set(files), left(), meta(file), done(file), missing() }
export function sizeSlots(R, p, onDrop) {
  const box = h('div', { class: 'cm-slots', hidden: true }), info = new Map(), up = new Set(); let sizes = [], files = [], seq = 0;
  const label = r => `${RATIOS[r].name} ${r}`;
  const draw = () => {
    box.hidden = !sizes.length; if (!sizes.length) return;
    const st = sizeState(sizes, [...workFiles(p), ...[...up].map(ratio => ({ ratio }))]), here = r => files.filter(f => info.get(f) === r);
    const odd = files.filter(f => info.has(f) && !sizes.some(s => s.ratio === info.get(f)));
    box.replaceChildren(h('b', {}, 'المقاسات المطلوبة'), ...st.list.map(s => h('div', { class: 'cm-slot' }, shape(s.ratio), h('span', { class: 'cm-x' }, h('b', {}, label(s.ratio)), h('small', { class: 'muted' }, here(s.ratio).length ? here(s.ratio).map(f => f.name).join('، ') : s.platforms.join('، ') || `${s.px[0]}×${s.px[1]}`)),
      h('span', { class: 'cm-st ' + (here(s.ratio).length ? 'go' : s.ok ? 'ok' : 'no') }, here(s.ratio).length ? 'جاهز للرفع' : s.ok ? '✓ وصل' : 'ناقص'))),
      ...odd.map(f => h('div', { class: 'cm-odd' }, h('span', { class: 'no-dialect', dir: 'auto' }, f.name), h('span', {}, info.get(f) ? `مقاسه ${label(info.get(f))} ومش مطلوب في الكامبين دي.` : 'ماعرفناش مقاسه. اختاره:'),
        info.get(f) ? null : h('select', { 'aria-label': 'مقاس الملف', onchange: e => { info.set(f, e.target.value); draw(); } }, h('option', { value: '' }, 'مقاس تاني'), sizes.map(s => h('option', { value: s.ratio }, label(s.ratio)))),
        h('button', { type: 'button', class: 'btn small', onclick: () => { files = files.filter(x => x !== f); onDrop(f); draw(); } }, 'شيله'))));
  };
  const ready = campOf(R, p).then(c => { sizes = c ? pieceSizes(c, p.content_type) : []; draw(); }).catch(() => {});
  return { el: box,
    async set(l) { const my = ++seq; files = l; await ready; for (const f of l) if (!info.has(f)) { const m = await measure(f); info.set(f, m ? ratioOf(m.w, m.h) : ''); if (my === seq) draw(); } if (my === seq) draw(); },
    ready: async () => { await ready; for (const f of files) if (!info.has(f)) { const m = await measure(f); info.set(f, m ? ratioOf(m.w, m.h) : ''); } },
    ratio: f => info.get(f) || '', done: f => { if (info.get(f)) up.add(info.get(f)); files = files.filter(x => x !== f); draw(); },
    count: r => workFiles(p).filter(f => (f.ratio || '') === r).length,
    missing: async () => { await ready; return sizeState(sizes, [...workFiles(p), ...[...up].map(ratio => ({ ratio }))]).missing.map(s => label(s.ratio)); } };
}
