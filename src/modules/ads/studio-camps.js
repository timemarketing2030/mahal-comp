// «📣 الكامبينز» جوه داشبورد الإعلانات: كامبينز الاستوديو الشغالة بصور قطعها ووصلت لفين، ومعاها صرف وعائد حملاتها على المنصات في الفترة المختارة.
// القراية من صفوف الاستوديو لأي حد ليه دور في المحتوى (نفس قواعد القراية)، والربط بيتسجل بدالة studio (campLink).
import { h } from '../../core/ui.js';
import { remoteDb, studioNative } from '../../core/remote.js';
import { roleIn } from '../../core/permissions.js';
import { sectionShown } from '../../shared/brand-traits.js';
import { CAMP_ROLES, piecesFrom, rolesOf, studioApi } from '../content/mine.js';
import { sheetRows, sortCamps, campProgress, day } from '../content/plan-model.js';
import { look } from '../content/work.js';
import { linkedAds, adTotals, adKey, campSteps, showFirst } from './camps-model.js';

const PLAT = { meta: '📘 ميتا', snap: '👻 سناب', tiktok: '🎬 تيك توك', google: '🔍 جوجل' };
export function studioCamps(ctx) {
  const { store, brand, member } = ctx;
  const on = studioNative(brand) && sectionShown(brand, 'content') && !!roleIn(member, brand.id, 'content');
  let R = null, data = null;
  const load = () => data ||= (async () => {
    R = await remoteDb(store, 'studio', brand, member?.email); const sheet = n => R.list('rows', R.F.where('s', '==', n));
    const [ideas, camps, team] = await Promise.all([sheet('الأفكار'), sheet('الكامبينات'), sheet('الفريق').catch(() => [])]);
    const em = String(ctx.viewAs?.email || member?.email || '').toLowerCase(), roles = rolesOf(team.find(r => r.id === 'team__' + em));
    return { ideas: piecesFrom(ideas).filter(p => p.campaign), camps: sortCamps(sheetRows(camps).filter(c => c.id)), edit: !ctx.viewAs && CAMP_ROLES.some(r => roles.includes(r)) };
  })();
  const open = id => { sessionStorage.setItem('mahal_tab', 'content:content-camps'); sessionStorage.setItem('mahal_camp', id); location.hash = `#/${brand.id}/content`; };

  function card(campaigns, m) {
    if (!on) return null;
    const box = h('section', { class: 'ac', hidden: true });
    const draw = async () => {
      let d; try { d = await load(); } catch (e) { console.warn('ads camps', e.message); return; }
      const today = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10), act = d.camps.filter(c => c.status === 'active'), old = d.camps.filter(c => c.status !== 'active');
      const linkDlg = c => {
        const cur = linkedAds(c, campaigns), pick = new Set(cur.auto ? cur.list.map(adKey) : cur.ids), msg = h('p', { class: 'small err' }), go = h('button', { class: 'btn primary', style: 'width:100%;margin-top:10px' }, 'احفظ الربط');
        const d2 = h('dialog', { class: 'sw-dlg' }), close = () => { d2.close(); d2.remove(); };
        go.onclick = async () => { go.disabled = true; msg.textContent = '';
          try { const ads = pick.size ? [...pick] : '-'; await studioApi(ctx, R)('campLink', { id: c.id, ads }); c.ads = ads === '-' ? '-' : ads.join(','); close(); draw(); } catch (e) { go.disabled = false; msg.textContent = '⚠️ ' + e.message; } };
        d2.append(h('div', { style: 'text-align:end' }, h('button', { class: 'btn small', onclick: close }, 'إغلاق ✕')), h('b', {}, '🔗 حملات «', h('span', { class: 'no-dialect' }, c.name), '» على المنصات'),
          h('p', { class: 'small muted' }, 'علّم الحملات اللي شغالة بمحتوى الكامبين دي، وصرفها وعائدها هيظهروا هنا. القايمة فيها الحملات اللي ليها صرف في الفترة المختارة.'),
          h('div', { class: 'ac-pick' }, campaigns.filter(x => x.campaignId).map(x => h('label', {}, h('input', { type: 'checkbox', checked: pick.has(adKey(x)), onchange: e => pick[e.target.checked ? 'add' : 'delete'](adKey(x)) }), h('span', { class: 'no-dialect', dir: 'auto' }, x.name || x.campaignId), h('small', { class: 'muted' }, PLAT[x.platform] || x.platform, ' · ', m(x.spend))))), go, msg);
        document.body.append(d2); d2.showModal(); };
      const one = c => {
        const ps = d.ideas.filter(p => String(p.campaign) === String(c.id)), g = campProgress(ps, today), s = campSteps(ps), a = linkedAds(c, campaigns), t = adTotals(a.list), over = c.status === 'active' && day(c.due) && day(c.due) < today;
        const chip = (n, text, cls = '') => n ? h('span', { class: 'chip ' + cls }, `${text}: ${n}`) : null, pics = showFirst(ps);
        const num = (label, v) => h('div', {}, h('b', {}, v), h('small', {}, label));
        return h('article', { class: 'card ac-c' },
          h('div', { class: 'ac-h' }, h('b', { class: 'no-dialect', dir: 'auto' }, c.name), day(c.due) ? h('small', { class: over ? 'neg' : 'muted' }, `الميعاد ${day(c.due)}${over ? ' (فات)' : ''}`) : null),
          pics.length ? h('div', { class: 'wk-row' }, pics.slice(0, 8).map(p => look(p, ctx, { cls: 'ac-p' })), pics.length > 8 ? h('button', { type: 'button', class: 'ac-more', onclick: () => open(c.id) }, `+${pics.length - 8}`) : null) : h('p', { class: 'small muted' }, 'لسه مفيش قطع في الكامبين دي.'),
          h('div', { class: 'camp-bar', title: `${g.pct}%` }, h('i', { style: `width:${g.pct}%` })),
          h('div', { class: 'chips' }, chip(s.ready, 'جاهزة للرفع', 'ac-go'), chip(s.up, 'اترفعت', 'ac-ok'), chip(s.wait, 'مستنية الاعتماد'), chip(s.work, 'بتتعمل'), chip(s.held, 'موقوفة'), chip(g.late, 'متأخرة', 'ac-bad')),
          a.list.length ? h('div', { class: 'ac-n' }, num('الصرف', m(t.spend)), num('مبيعات المتجر', t.orders ? m(t.revenue) : '—'), num('العائد الحقيقي', t.roas == null ? '—' : t.roas + '×'), num('عائد المنصة', t.platRoas == null ? (a.list.length === 1 && a.list[0].roas != null ? a.list[0].roas + '×' : '—') : t.platRoas + '×')) : null,
          h('p', { class: 'small muted' }, a.list.length ? [a.auto ? 'اتربطت بالاسم: ' : 'مربوطة بـ: ', h('span', { class: 'no-dialect' }, a.list.map(x => x.name || x.campaignId).join('، '))] : a.ids.length ? 'الحملات المربوطة مالهاش صرف في الفترة دي.' : campaigns.length ? 'مش مربوطة بحملة إعلان، فصرفها مش باين هنا.' : 'مفيش حملات ليها صرف في الفترة دي.'),
          h('div', { class: 'ff-files' }, h('button', { class: 'btn small', onclick: () => open(c.id) }, '📣 افتحها في الاستوديو'), d.edit && campaigns.length ? h('button', { class: 'btn small', onclick: () => linkDlg(c) }, a.list.length || a.ids.length ? '🔗 عدّل الربط' : '🔗 اربطها بحملة') : null)); };
      box.hidden = !d.camps.length;
      box.replaceChildren(h('h4', {}, `📣 الكامبينز (${act.length} شغالة)`), act.length ? h('div', { class: 'ac-g' }, act.map(one)) : h('p', { class: 'small muted' }, 'مفيش كامبينز شغالة دلوقتي.'),
        old.length ? h('details', { class: 'ac-old', ontoggle: e => { if (e.target.open && !e.target.dataset.done) { e.target.dataset.done = 1; e.target.append(h('div', { class: 'ac-g' }, old.slice(0, 12).map(one))); } } }, h('summary', {}, `المقفولة (${old.length})`)) : '');
    };
    draw(); return box;
  }
  return { card };
}
