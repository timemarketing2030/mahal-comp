import { h, card, money, empty, dateShort } from '../core/ui.js';
import { CONNECTORS } from '../connectors/index.js';
import { moduleById } from './index.js';
import { roleIn } from '../core/permissions.js';

export async function render({ store, brand, member, user }) {
  const [tasks, orders] = await Promise.all([
    store.tasks(user.email),
    roleIn(member, brand.id, 'orders') ? store.orders(brand.id, { limit: 200 }) : Promise.resolve([]),
  ]);
  const mine = tasks.filter(t => t.brandId === brand.id);
  const today = new Date().toISOString().slice(0, 10);
  const todays = orders.filter(o => o.createdAt?.slice(0, 10) === today);
  const live = orders.filter(o => !['cancelled', 'refunded', 'failed'].includes(o.status));

  const wrap = h('div', { class: 'grid' });
  wrap.append(card(`أهلاً ${member.name || ''} 👋`,
    h('p', { class: 'muted' }, `${brand.name}${brand.tagline ? ' · ' + brand.tagline : ''}`)));

  wrap.append(card('مهامي',
    mine.length ? h('ul', { class: 'list' }, mine.map(t =>
      h('li', {}, h('span', {}, moduleById(t.module)?.icon || '•', ' ', t.title), h('small', { class: 'muted' }, dateShort(t.due)))))
      : empty('مفيش مهام عليك في البراند ده 🎉')));

  if (roleIn(member, brand.id, 'orders')) {
    wrap.append(card('ملخص الطلبات',
      h('div', { class: 'kpis' },
        kpi('طلبات النهارده', todays.length),
        kpi('مبيعات النهارده', money(todays.reduce((s, o) => s + (+o.total || 0), 0), brand.currency)),
        kpi('آخر 200 طلب', money(live.reduce((s, o) => s + (+o.total || 0), 0), brand.currency)))));
  }

  wrap.append(card('القنوات المتوصّلة',
    h('div', { class: 'chips' }, (brand.channels || []).map(ch => {
      const c = CONNECTORS[ch.type];
      return h('span', { class: 'chip' + (ch.status === 'off' ? ' off' : '') }, c?.icon || '🔌', ' ', c?.name || ch.type, ch.label ? h('small', {}, ' ', ch.label) : null);
    }))));
  return wrap;
}

const kpi = (label, value) => h('div', { class: 'kpi' }, h('b', {}, value), h('span', {}, label));
