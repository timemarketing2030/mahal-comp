// «شروط الكامبين وهدفها»: نقاط يتختار منها (الهدف، العرض، الجمهور، القطع ومقاساتها، الشروط) وخانة قصيرة للي مش موجود فيها.
import { h } from '../../core/ui.js';
import { TERMS, PIECES, SIZES, toggleTerm, termsText } from './terms-model.js';

export function termsPicker() {
  let picked = {}; const pieces = Object.fromEntries(PIECES.map(([t, size]) => [t, { n: 0, size }]));
  const extra = h('textarea', { rows: 2, placeholder: 'اكتبها هنا (اختياري)' });
  const group = g => { const box = h('div', { class: 'sec-g', role: 'group', 'aria-label': g.label });
    const fill = () => { const cur = picked[g.id] || {};
      box.replaceChildren(h('b', {}, g.label, g.one ? '' : h('small', { class: 'muted' }, ' (ممكن أكتر من واحد)')),
        h('div', { class: 'sec-subs' }, g.opts.map(([o]) => h('button', { type: 'button', class: 'sec-b' + (o in cur ? ' on' : ''), 'aria-pressed': String(o in cur), onclick: () => { picked = toggleTerm(picked, g, o); fill(); } }, o in cur ? '✓ ' : '', o))),
        ...g.opts.filter(([o, ask]) => ask && o in cur).map(([o, ask]) => h('input', { value: cur[o], placeholder: `${o}: ${ask}`, 'aria-label': o, oninput: e => { picked[g.id][o] = e.target.value; } }))); };
    fill(); return box; };
  const piece = ([t]) => { const p = pieces[t], n = h('b', { class: 'tp-n' }, '0'), row = h('div', { class: 'tp-row' });
    const size = h('select', { 'aria-label': 'مقاس ' + t, onchange: e => { p.size = e.target.value; } }, SIZES.map(s => h('option', { value: s, selected: s === p.size }, s)));
    const step = d => { p.n = Math.min(50, Math.max(0, p.n + d)); n.textContent = p.n; row.classList.toggle('on', p.n > 0); };
    row.append(h('span', { class: 'tp-t' }, t), h('button', { type: 'button', class: 'sec-b', 'aria-label': `زوّد ${t}`, onclick: () => step(1) }, '+'), n, h('button', { type: 'button', class: 'sec-b', 'aria-label': `قلّل ${t}`, onclick: () => step(-1) }, '−'), size);
    return row; };
  const [goal, offer, who, must] = TERMS.map(group);
  const el = h('div', { class: 'sec-pick' }, h('div', { class: 'f' }, h('span', {}, 'شروط الكامبين وهدفها')), goal, offer, who,
    h('div', { class: 'sec-g', role: 'group', 'aria-label': 'القطع المطلوبة' }, h('b', {}, 'القطع المطلوبة ', h('small', { class: 'muted' }, '(العدد والمقاس)')), PIECES.map(piece)),
    must, h('label', { class: 'f' }, h('span', {}, 'حاجة تانية مش موجودة فوق؟'), extra));
  return { el, value: () => termsText(picked, pieces, extra.value) };
}
