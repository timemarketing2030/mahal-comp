// «تجهيز الطلبات المجمّع»: برّه البراندات، لأي حد شغله التجهيز في أكتر من براند (workIn في index.js).
// «الكل» = طلبات كل البراندات في قايمة واحدة حسب المطلوب فيها، والضغط على طلب أو على براند بيفتح شاشة تجهيزه الكاملة هنا في مكانها.
// الأرقام من نفس حساب «صفحتي» (fulfillmentTasks)، والإصدار نفسه من شاشة البراند بقواعده.
import { h, empty, brandLogo } from '../core/ui.js';
import { workBrands } from '../core/permissions.js';
import { fulfillmentTasks } from './home.js';

const MAX = 30;
export const countOf = l => l.reduce((n, t) => n + (Number.isFinite(+t.count) ? +t.count : 1), 0);
// [[براند، شغله]] ← مجموعات بنوع الشغل، وجوه كل مجموعة براند براند. المتابعة (شغل حد غيره) تحت
export function groupWork(got) {
  const by = new Map();
  for (const [brand, items] of got) for (const t of items) by.set(t.text, [...(by.get(t.text) || []), { brand, t }]);
  return [...by].map(([text, rows]) => ({ text, icon: rows[0].t.icon, team: rows.every(r => r.t.kind === 'team'), n: countOf(rows.map(r => r.t)), rows })).sort((a, b) => a.team - b.team);
}

export async function render(ctx) {
  const { store, member, user, brandModule } = ctx;
  const brands = workBrands(member, ctx.brands, 'fulfillment');
  const root = h('div', { class: 'ffh' });
  if (!brands.length) { root.append(empty('مفيش تجهيز طلبات عليك في أي براند.')); return root; }
  const got = new Map(), failed = new Set(), waiting = new Set(), bar = h('nav', { class: 'chips pick-brand', 'aria-label': 'البراندات' }), body = h('div', {});
  let now = null, no = 0; // now: البراند المفتوح، أو null = الكل

  const mine = b => (got.get(b.id) || []).filter(t => t.kind !== 'team');
  const btn = (b, label, n) => h('button', { class: 'btn small' + (now === b ? ' primary' : ''), 'aria-pressed': String(now === b), onclick: () => open(b) }, label, n ? h('b', { class: 'ff-count' }, n) : null);
  const drawBar = () => bar.replaceChildren(btn(null, '🗂️ الكل', countOf(brands.flatMap(mine))), ...brands.map(b => btn(b, [brandLogo(b, 18), ' ', b.name], countOf(mine(b)))),
    now ? '' : h('button', { class: 'btn small', disabled: waiting.size > 0, onclick: () => load(true) }, waiting.size ? '⏳ بيحمّل…' : '🔄 حدّث'));

  const row = (b, x, tab) => h('li', {}, h('button', { class: 'ffh-row', onclick: () => open(b, tab) }, brandLogo(b, 24),
    h('span', {}, h('b', {}, x.text), h('small', { class: 'muted' }, ' · ', [b.name, x.sub].filter(Boolean).join(' · '))), h('span', { class: 'muted small' }, 'افتح ←')));
  function drawAll() {
    const gs = groupWork(brands.map(b => [b, got.get(b.id) || []]));
    body.replaceChildren(...[
      ...[...failed].map(b => h('div', { class: 'ff-warn small' }, `⚠️ طلبات ${b.name} ماتقرتش دلوقتي. جرّب «حدّث».`)),
      ...gs.map(g => h('section', { class: 'card', style: 'margin-bottom:12px' }, h('h3', {}, `${g.icon} ${g.text} `, h('b', { class: 'ff-count' + (g.team ? '' : ' warn') }, g.n)),
        h('ul', { class: 'ffh-list' }, g.rows.flatMap(({ brand: b, t }) => t.list?.length
          ? [...t.list.slice(0, MAX).map(x => row(b, x, x.tab || t.tab)), t.list.length > MAX ? row(b, { text: `و${t.list.length - MAX} كمان` }, t.tab) : null].filter(Boolean)
          : [row(b, { text: b.name }, t.tab)])))),
      waiting.size ? h('div', { class: 'muted small' }, `⏳ لسه بيقرا: ${brands.filter(b => waiting.has(b)).map(b => b.name).join('، ')}`)
        : !gs.length && !failed.size ? empty('مفيش طلبات مستنية تجهيز في أي براند 👌') : null].filter(Boolean));
  }
  const draw = () => { drawBar(); if (!now) drawAll(); };
  function load(fresh = false) {
    const my = ++no; failed.clear(); for (const b of brands) waiting.add(b); draw();
    for (const b of brands) fulfillmentTasks({ store, brand: b, member, user, fresh }).then(l => { if (my === no) got.set(b.id, l); }, () => { if (my === no) failed.add(b); })
      .finally(() => { if (my !== no) return; waiting.delete(b); draw(); });
  }
  async function open(b, tab) {
    now = b; drawBar();
    if (!b) return load(); // ممكن يكون أصدر حاجة وهو جوه البراند
    if (tab) sessionStorage.setItem('mahal_tab', tab);
    body.replaceChildren(h('div', { class: 'loading' }, 'بيحمّل…')); scrollTo(0, 0);
    let el; try { el = await brandModule('fulfillment', b); } catch (e) { el = empty('⚠️ ' + e.message); }
    if (now === b) body.replaceChildren(el);
  }
  root.append(bar, body);
  load();
  // نفس تحديث شاشة التجهيز: كل 3 دقايق طول ما «الكل» مفتوح وظاهر
  const timer = setInterval(() => { if (!root.isConnected) return clearInterval(timer); if (!document.hidden && !now && !waiting.size) load(); }, 180000);
  return root;
}
