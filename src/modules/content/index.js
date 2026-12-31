// استوديو المحتوى: تابات. «الاستوديو» = النظام الحالي جوه إطار (لينكه في brand.modules.content.legacyUrl، لكل براند لوحده)
// لحد ما ينتقل، و«البلوجرز» = قسم influencers (صلاحياته وبياناته لوحدهم، بس بيظهر هنا جوه المحتوى).
// أي قسم في index.js عنده parent: 'content' بيبقى تاب هنا.
import { h } from '../../core/ui.js';
import { MODULES, modLabel } from '../index.js';
import { roleIn } from '../../core/permissions.js';
import { studioNative } from '../../core/remote.js';
import { viewPicker } from './view-size.js';

export async function render(ctx) {
  const { brand, member } = ctx;
  const studioUrl = brand.modules?.content?.enabled && roleIn(member, brand.id, 'content') ? brand.modules?.content?.legacyUrl : null;
  const kids = MODULES.filter(m => m.parent === 'content' && brand.modules?.[m.id]?.enabled && !brand.modules[m.id].hidden && roleIn(member, brand.id, m.id)).map(m => ({ ...m, name: modLabel(brand, m) }));
  // الاستوديو جوه المنصة (native): التابات شغالة من قاعدة المنصة ودالة studio، وإطار النظام القديم بيختفي
  const native = studioNative(brand) && brand.modules?.content?.enabled && !!roleIn(member, brand.id, 'content');
  const mine = native || (studioUrl && brand.modules?.content?.betaNative) ? [{ id: 'content-mine', name: 'مطلوب مني', icon: '📋', local: true, load: () => import('./mine.js') },
    { id: 'content-board', name: 'خط الإنتاج', icon: '🗂️', local: true, load: () => import('./board.js') },
    { id: 'content-ideas', name: 'أفكاري', icon: '💡', local: true, load: () => import('./ideas.js') },
    { id: 'content-plan', name: 'الخطة', icon: '📅', local: true, load: () => import('./plan.js') },
    { id: 'content-camps', name: 'الكامبينز', icon: '📣', local: true, load: () => import('./camps.js') },
    ...(native ? [{ id: 'content-results', name: 'نتائج المنشورات', icon: '📈', local: true, load: () => import('./results.js') }] : [])] : [];
  // «النشر» (جدولة على حسابات البراند في OneUp): لأي حد ليه دور في الاستوديو، والجدولة نفسها للمعتمد والمدير
  const publish = brand.modules?.content?.enabled && roleIn(member, brand.id, 'content') ? [{ id: 'content-publish', name: 'النشر', icon: '🗓️', local: true, load: () => import('./publish.js') }] : [];
  const move = member?.isAdmin && studioUrl ? [{ id: 'content-migrate', name: 'نقل الاستوديو', icon: '🚚', local: true, load: () => import('./migrate.js') }] : [];
  const tabs = [...(studioUrl && !native ? [{ id: 'content', name: 'الاستوديو', icon: '🎬' }] : []), ...mine, ...publish, ...kids, ...move];
  if (!tabs.length) return h('div', { class: 'planned' }, h('div', { class: 'big' }, '🎬'), h('h2', {}, 'استوديو المحتوى'), h('p', {}, 'القسم ده لسه مش متاح للبراند ده.'), h('span', { class: 'pill' }, 'قريبًا'));
  // الموظف بيبدأ من «مطلوب مني» (شغله هو)، والمدير من الاستوديو
  const want = sessionStorage.getItem('mahal_tab'); // جاي من «صفحتي»: content:<تاب>
  if (want?.startsWith('content:')) sessionStorage.removeItem('mahal_tab');
  const [wantTab, wantPiece] = (want || '').split('~'); // content:<تاب>~<قطعة>: بيفتح كارتها على طول (إشعار الشات والتعديل)
  if (wantPiece && wantTab.startsWith('content:')) sessionStorage.setItem('mahal_piece', wantPiece);
  // المكتبة بقت قسم لوحدها (طلب اسلام 31-12): لينكاتها القديمة من الشات والمهام بتتحوّل عليها
  const lib = `#/${brand.id}/library`;
  if (want === 'content:content-media' && mine.length) { setTimeout(() => location.replace(lib)); return h('div', { class: 'loading' }, 'بيحمّل…'); }
  let active = tabs.find(t => t.id === ctx.tab) || (want?.startsWith('content:') && tabs.find(t => t.id === wantTab.slice(8))) || (ctx.role === 'viewer' && tabs.find(t => ['content-results', 'content-publish'].includes(t.id))) || (ctx.role !== 'manager' && tabs.find(t => t.id === 'content-mine')) || tabs[0];

  // التابات اليومية، والباقي تحت «المزيد» (بيفضل مفتوح طول ما حد شغال على تاب جواه)
  const MAIN = ['content', 'content-mine', 'content-board', 'content-plan', 'content-camps'], rest = tabs.filter(t => !MAIN.includes(t.id)), fold = rest.length > 1 && tabs.length > 5;
  const first = fold ? MAIN.map(id => tabs.find(t => t.id === id)).filter(Boolean) : tabs;
  let more = false;
  const tabBtn = x => h('button', { class: x === active ? 'on' : '', onclick: () => { more = false; show(x); } }, x.icon, ' ', x.name);
  const drawBar = () => { const inside = fold && rest.includes(active), open = more || inside;
    bar.replaceChildren(...(tabs.length > 1 ? first.map(tabBtn) : []), ...(mine.length ? [h('a', { class: 'tab-out', href: lib }, '📚 مكتبة الإبداع')] : []), ...(fold ? [h('button', { class: inside ? 'on' : '', 'aria-expanded': String(open), onclick: () => { more = !more; drawBar(); } }, '⋯ المزيد')] : []), ...(SIZED.includes(active.id) ? [size] : []));
    sub.hidden = !(fold && open); sub.replaceChildren(...(sub.hidden ? [] : rest.map(tabBtn))); };
  const bar = h('div', { class: 'tabs' }), sub = h('div', { class: 'tabs sub-tabs', hidden: true });
  const body = h('div', { class: 'content-body' }), size = viewPicker(body), SIZED = ['content-mine', 'content-board', 'content-ideas', 'content-plan', 'content-camps'];
  async function show(t) {
    active = t;
    if (!t.local && location.hash !== `#/${brand.id}/${t.id}`) history.replaceState(null, '', `#/${brand.id}/${t.id}`);
    drawBar();
    // الاستوديو لوحده على الموبايل بياخد الشاشة كلها زي أي نظام قديم
    document.body.classList.toggle('legacy-on', t.id === 'content' && tabs.length === 1);
    if (t.id === 'content') {
      body.replaceChildren(h('div', { class: 'legacy', style: tabs.length > 1 ? 'height:calc(100vh - 150px)' : null },
        h('div', { class: 'legacy-bar' }, 'استوديو المحتوى: النظام الحالي شغال هنا لحد ما ينتقل للمنصة.', h('a', { href: studioUrl, target: '_blank', rel: 'noopener' }, 'افتحه في صفحة لوحده ↗')),
        h('iframe', { src: studioUrl, title: 'استوديو المحتوى', allow: 'clipboard-write; notifications', 'data-sso': 'studio' }),
        h('button', { class: 'legacy-fab', title: 'قايمة المنصة', onclick: e => { e.stopPropagation(); document.body.classList.toggle('nav-open'); } }, '☰')));
      return;
    }
    body.replaceChildren(h('div', { class: 'loading' }, 'بيحمّل…'));
    const m = await t.load();
    body.replaceChildren(await m.render({ ...ctx, role: roleIn(member, brand.id, t.id), goTab: id => { const x = tabs.find(y => y.id === id); if (x) show(x); } }));
  }
  await show(active);
  return h('div', {}, bar, sub, body);
}
