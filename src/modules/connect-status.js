// إدارة البراند ← «حالة الربط»: المربوط والناقص في البراند ده. قراية بس، وكل سطر بيفتح مكان ربطه. ملخص كل البراندات في «الإدارة ← إدارة البراندات».
import { h, card } from '../core/ui.js';
import { brandStatus } from './connect-status-model.js';

const PILL = { ok: ['green', 'مربوط'], warn: ['red', 'فيه مشكلة'], off: ['gray', 'ناقص'], unknown: ['orange', 'مش معروف'] };

export async function statusData(store) {
  const read = (name, data) => store.call(name, data).catch(() => null);
  const [ads, soc, one] = await Promise.all([read('adPlatforms', {}), read('socialConnect', { action: 'status' }), read('oneup', { action: 'status' })]);
  return { platforms: ads?.platforms || null, conns: soc?.conns || null, oneup: one ? one.categories || [] : null };
}
export const statusText = s => [`${s.ok} مربوط`, s.warn ? `${s.warn} فيه مشكلة` : '', s.off ? `${s.off} ناقص` : '', s.unknown ? `${s.unknown} مش معروف` : ''].filter(Boolean).join(' · ');

// go(<صفحة>): يفتح صفحة الربط في «إدارة البراند»
export function connectStatusView({ brand: b, data, go }) {
  const s = brandStatus(b, data);
  const line = r => { const [color, label] = PILL[r.st];
    return h('li', { class: 'cs-row' }, h('span', { class: 'cs-n' }, r.icon, ' ', h('b', {}, r.name), r.text ? h('small', { class: r.st === 'warn' ? 'err' : 'muted' }, r.text) : null),
      h('span', { class: 'pill ' + color }, label), r.go && r.st !== 'ok' ? h('button', { type: 'button', class: 'link', 'aria-label': `افتح ربط ${r.name}`, onclick: () => go(r.go === 'brand' ? 'store' : r.go) }, 'اربط ←') : null); };
  return card('🔌 حالة الربط', h('p', { class: s.warn ? 'small err' : 'small' }, statusText(s)), h('p', { class: 'muted small' }, '«ناقص» مش معناها لازم يتربط، ممكن البراند مايكونش محتاجه.'),
    h('div', { class: 'cs-grid' }, s.groups.map(g => h('section', {}, h('h4', {}, g.name), g.note ? h('p', { class: 'muted small' }, g.note) : null, h('ul', { class: 'list' }, g.rows.map(line))))));
}
