// مهامي: كل المهام اللي عليّا من كل البراندات في مكان واحد (على مستوى المنصة، مش جوه براند).
// مهام الأنظمة نفسها (التجهيز، المبيعات…) لسه في رئيسية كل براند، وفيه لينك ليها تحت.
import { h, card, empty } from '../core/ui.js';
import { taskRow } from './home.js';
import { moduleById } from './index.js';

export async function render({ store, user, brands }) {
  const wrap = h('div', { class: 'grid' });
  const tasks = await store.tasks(user.email).catch(() => []);
  const open = tasks.filter(t => !t.done && !t.cancelled)
    .sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')));
  const name = id => brands.find(b => b.id === id)?.name || id;
  const groups = new Map();
  for (const t of open) { const k = t.brandId || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
  if (!open.length) wrap.append(card('📋 مهامي', empty('مفيش مهام مفتوحة عليك دلوقتي 👌')));
  for (const [b, ts] of groups) {
    wrap.append(card(`${b ? name(b) : 'عامة'} · ${ts.length}`,
      h('ul', { class: 'list' }, ts.map(t => taskRow(store, { task: t, icon: moduleById(t.module)?.icon || '📌' })))));
  }
  if (brands.length) wrap.append(card('مهام الأنظمة', h('p', { class: 'muted small' }, 'المستني منك في التجهيز والمبيعات وغيرهم بيظهر في رئيسية كل براند:'),
    h('div', { class: 'chips' }, brands.map(b => h('a', { class: 'btn', href: `#/${b.id}/home` }, b.name)))));
  return wrap;
}
