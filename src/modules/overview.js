// «كل البراندات»: كل براند في كارت لوحده، بأرقامه وقنواته، وتدخل عليه بضغطة.
import { h, card, money, brandMark, brandLogo } from '../core/ui.js';
import { CONNECTORS } from '../connectors/index.js';
import { roleIn, modulesFor } from '../core/permissions.js';
import { skipSet, isMirror } from '../core/mirror.js';

// يوم الرياض (زي رئيسية البراند) عشان «النهارده» يبقى نفس الرقم في كل الشاشات
const ry = t => new Date(new Date(t).getTime() + 3 * 36e5).toISOString().slice(0, 10);

// الدخول على البراند بيغيّر العنوان بنفسه (ومش بيعتمد على اللينك بس)، ولو العنوان هو هو بيعيد الفتح
const go = (href, refresh) => e => { e.preventDefault(); if (location.hash === href) refresh?.(); else location.hash = href; };
export async function render({ store, member, brands, refresh }) {
  const today = ry(Date.now());
  // الكروت بتظهر على طول، وأرقام الطلبات بتكمّل لما توصل (كانت الصفحة كلها مستنية طلبات كل البراندات)
  const cards = brands.map(b => {
    const or = roleIn(member, b.id, 'orders'), canOrders = !!or && b.modules?.orders?.enabled;
    const kpis = h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('b', {}, '…'), h('span', {}, 'طلبات النهارده')));
    if (canOrders) store.orders(b.id, { limit: 200 }).catch(() => []).then(orders => {
      // طلبات «النسخة» مابتتحسبش (الأصلي بييجي من منصته)
      const skip = skipSet(b);
      const todays = orders.filter(o => o.createdAt && !isMirror(o, skip) && ry(o.createdAt) === today);
      kpis.replaceChildren(
        h('div', { class: 'kpi' }, h('b', {}, todays.length), h('span', {}, 'طلبات النهارده')),
        or === 'manager' ? h('div', { class: 'kpi' }, h('b', {}, money(todays.reduce((s, o) => s + (+o.total || 0), 0), b.currency)), h('span', {}, 'مبيعات النهارده')) : null); // الفلوس للإدارة بس
    });
    const mods = modulesFor(member, b).filter(m => m.scope === 'brand' && !m.always && !m.under);
    return h('section', { class: 'card brand-card', style: `border-top:4px solid ${b.identity?.primary || '#2b2f36'}` },
      h('h3', { style: 'cursor:pointer', onclick: go(`#/${b.id}/home`, refresh) }, brandLogo(b, 36), ' ', b.name),
      b.tagline ? h('p', { class: 'muted small' }, b.tagline) : null,
      canOrders ? kpis : null,
      h('div', { class: 'chips' }, (b.channels || []).map(ch => h('span', { class: 'chip' + (ch.status === 'off' ? ' off' : '') }, CONNECTORS[ch.type]?.icon || '🔌', ' ', CONNECTORS[ch.type]?.name || ch.type))),
      h('div', { class: 'chips', style: 'margin-top:10px' },
        h('a', { class: 'btn primary', href: `#/${b.id}/home`, role: 'button', onclick: go(`#/${b.id}/home`, refresh) }, 'ادخل على البراند'),
        mods.slice(0, 4).map(m => h('a', { class: 'chip', href: `#/${b.id}/${m.id}`, onclick: go(`#/${b.id}/${m.id}`, refresh) }, m.icon, ' ', m.name))));
  });
  return h('div', { class: 'grid' }, cards);
}
