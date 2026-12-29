// الإدارة ← «حالة الربط»: كل براند وقدامه المربوط والناقص. قراية بس، وكل سطر بيفتح مكان ربطه.
import { h, card, brandLogo } from '../core/ui.js';
import { brandStatus } from './connect-status-model.js';

const PILL = { ok: ['green', 'مربوط'], warn: ['red', 'فيه مشكلة'], off: ['gray', 'ناقص'], unknown: ['orange', 'مش معروف'] };

export async function connectStatusView({ store }, redraw, go) {
  const read = (name, data) => store.call(name, data).catch(() => null);
  const [brands, ads, soc, one] = await Promise.all([store.brands(), read('adPlatforms', {}), read('socialConnect', { action: 'status' }), read('oneup', { action: 'status' })]);
  const data = { platforms: ads?.platforms || null, conns: soc?.conns || null, oneup: one ? one.categories || [] : null };
  const open = (b, r) => r.go === 'brand' ? go('brand:' + b.id, 'channels') : go(r.go);
  const line = (b, r) => { const [color, label] = PILL[r.st];
    return h('li', { class: 'cs-row' }, h('span', { class: 'cs-n' }, r.icon, ' ', h('b', {}, r.name), r.text ? h('small', { class: r.st === 'warn' ? 'err' : 'muted' }, r.text) : null),
      h('span', { class: 'pill ' + color }, label), r.go && r.st !== 'ok' ? h('button', { type: 'button', class: 'link', 'aria-label': `${b.name}: افتح ربط ${r.name}`, onclick: () => open(b, r) }, 'اربط ←') : null); };
  const box = b => { const s = brandStatus(b, data);
    const sum = [`${s.ok} مربوط`, s.warn ? `${s.warn} فيه مشكلة` : '', s.off ? `${s.off} ناقص` : '', s.unknown ? `${s.unknown} مش معروف` : ''].filter(Boolean).join(' · ');
    return h('details', { class: 'card cs-brand', open: brands.length < 2 || s.warn > 0 || s.off > 0 }, h('summary', {}, brandLogo(b, 24), ' ', h('b', {}, b.name), ' ', h('small', { class: s.warn ? 'err' : 'muted' }, sum)),
      h('div', { class: 'cs-grid' }, s.groups.map(g => h('section', {}, h('h4', {}, g.name), g.note ? h('p', { class: 'muted small' }, g.note) : null, h('ul', { class: 'list' }, g.rows.map(r => line(b, r))))))); };
  return h('div', {}, card('🔌 حالة الربط', h('p', { class: 'muted small' }, 'المربوط والناقص لكل براند. أي براند جديد بيظهر هنا لوحده. «ناقص» مش معناها لازم يتربط، ممكن البراند مايكونش محتاجه.')),
    brands.filter(b => !b.archived).map(box));
}
