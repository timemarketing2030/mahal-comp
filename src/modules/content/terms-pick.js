// «شروط الكامبين وهدفها»: نقاط يتختار منها (الهدف، العرض، الجمهور، القطع ومقاساتها، الشروط) وخانة قصيرة للي مش موجود فيها.
import { h } from '../../core/ui.js';
import { AD_PLATFORMS, sizesFor } from '../../shared/camp-sizes.js';
import { TERMS, PIECES, SIZES, toggleTerm, termsText } from './terms-model.js';

// أزرار «الإعلان هينزل فين؟». on = المختار (بيتغير مكانه)، change = بعد كل ضغطة
export function platformPicker(on, change = () => {}) {
  const box = h('div', { class: 'sec-g', role: 'group', 'aria-label': 'منصات الإعلان' });
  const fill = () => box.replaceChildren(h('b', {}, 'الإعلان هينزل فين؟ ', h('small', { class: 'muted' }, '(المقاسات بتتحدد لوحدها)')),
    h('div', { class: 'sec-subs' }, AD_PLATFORMS.map(p => h('button', { type: 'button', class: 'sec-b' + (on.has(p.id) ? ' on' : ''), 'aria-pressed': String(on.has(p.id)), onclick: () => { on.delete(p.id) || on.add(p.id); fill(); change(); } }, on.has(p.id) ? '✓ ' : '', p.name))));
  fill(); return box;
}
export function termsPicker() {
  let picked = {}; const pieces = Object.fromEntries(PIECES.map(([t, size]) => [t, { n: 0, size }]));
  const plats = new Set(), draws = [], ref = h('input', { dir: 'ltr', inputmode: 'url', placeholder: 'https://' });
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
    const auto = h('small', { class: 'tp-s muted' });
    draws.push(() => { const l = sizesFor([...plats], t); size.hidden = !!l.length; auto.hidden = !l.length; auto.textContent = l.map(s => `${s.name} ${s.ratio}`).join('، '); });
    row.append(h('span', { class: 'tp-t' }, t), h('button', { type: 'button', class: 'sec-b', 'aria-label': `زوّد ${t}`, onclick: () => step(1) }, '+'), n, h('button', { type: 'button', class: 'sec-b', 'aria-label': `قلّل ${t}`, onclick: () => step(-1) }, '−'), size, auto);
    return row; };
  const [goal, offer, who, must] = TERMS.map(group);
  const rows = PIECES.map(piece), plat = platformPicker(plats, () => draws.forEach(f => f())); draws.forEach(f => f());
  const el = h('div', { class: 'sec-pick' }, plat, h('div', { class: 'f' }, h('span', {}, 'شروط الكامبين وهدفها')), goal, offer, who,
    h('div', { class: 'sec-g', role: 'group', 'aria-label': 'القطع المطلوبة' }, h('b', {}, 'القطع المطلوبة ', h('small', { class: 'muted' }, '(العدد والمقاس)')), rows),
    must, h('label', { class: 'f' }, h('span', {}, 'لينك مرجع (فيديو زي اللي عايزه)'), ref), h('label', { class: 'f' }, h('span', {}, 'حاجة تانية مش موجودة فوق؟'), extra));
  return { el, value: () => termsText(picked, pieces, [ref.value.trim(), extra.value.trim()].filter(Boolean).join('\n'), [...plats]) };
}
