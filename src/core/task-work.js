// «اللي اتعمل في المنصة» في كارت المهمة: كل حاجة صاحبها عملها، والضغط بيفتحها في مكانها. البيانات من taskFile work (functions/src/task-work.js).
import { h, safeHref } from './ui.js';
import { moduleById } from '../modules/index.js';
import { roleIn } from './permissions.js';
import { when } from './task-stage.js';

const SHORT = 8;
// رحلة المنتج بتفتح الطلب أو المنتج نفسه (journey-ui.js بيقرا mahal_jopen)
const jump = r => () => { if (r.module === 'products' && r.open) { sessionStorage.setItem('mahal_tab', 'journey:' + (r.kind === 'req' ? 'reqs' : 'mine')); sessionStorage.setItem('mahal_jopen', JSON.stringify({ code: r.code, kind: r.kind, step: r.step || '' })); } };
export function workDone(rows, t, { brands = [], member, go }) {
  const box = h('div', { class: 'tw' });
  const row = r => {
    const m = moduleById(r.module), can = r.brandId && m && roleIn(member, r.brandId, r.module), brand = !t.brandId && brands.find(b => b.id === r.brandId)?.name;
    const href = r.url ? safeHref(r.url) : can ? `#/${r.brandId}/${r.module}` : '', label = r.url || r.open ? 'افتحه' : 'افتح القسم';
    return h('li', {}, r.img ? h('img', { src: r.img, alt: '', loading: 'lazy', onerror: e => e.target.remove() }) : h('span', { class: 'tw-ic', 'aria-hidden': 'true' }, m?.icon || '•'),
      h('div', {}, r.name ? h('b', { class: 'no-dialect', dir: 'auto' }, r.name) : null, h('div', { class: r.name ? 'small' : '' }, r.code ? [h('span', { class: 'muted no-dialect', dir: 'ltr' }, r.code), ' · '] : null, r.acts.join(' · ')),
        r.where ? h('div', { class: 'small tw-at' }, r.where) : null, h('small', { class: 'muted' }, [when(r.at), brand, r.other && m?.name].filter(Boolean).join(' · '))),
      href ? h('a', { class: 'btn', href, ...(r.url ? { target: '_blank', rel: 'noopener' } : { onclick: () => { jump(r)(); go(); } }) }, label) : null);
  };
  const main = rows.filter(r => !r.late && !r.other), late = rows.filter(r => r.late && !r.other), other = rows.filter(r => r.other);
  const draw = all => box.replaceChildren(...[
    main.length ? h('ul', { class: 'tw-l' }, (all ? main : main.slice(0, SHORT)).map(row)) : null,
    !all && main.length > SHORT ? h('button', { type: 'button', class: 'btn', onclick: () => draw(true) }, `اعرض الكل (${main.length})`) : null,
    ...[[late, 'بعد ما قال خلصت'], [other, 'في أقسام تانية']].map(([l, name]) => l.length ? h('details', { open: !main.length }, h('summary', {}, `${name} (${l.length})`), h('ul', { class: 'tw-l' }, l.map(row))) : null),
    h('p', { class: 'muted small' }, 'متجمّع لوحده من سجل المنصة: الحاجات المذكورة في المهمة أو اللي من قسمها.'),
  ].filter(Boolean));
  draw(false);
  return box;
}
