// صفحتي: أول صفحة لكل واحد. ترحيب باسمه + جملة تحفيزية + مهامه من كل البراندات.
// المالك مراقب (مالوش مهام): بيشوف نظرة على البراندات بدل المهام. مدير النظام: مهامه وتحتها النظرة.
// مهام الأنظمة نفسها (التجهيز، المبيعات…) لسه في رئيسية كل براند، وفيه لينك ليها تحت.
import { h, card, empty } from '../core/ui.js';
import { taskRow } from './home.js';
import { moduleById } from './index.js';

// جملة اليوم: بتتغير كل يوم، وثابتة طول اليوم
const LINES = [
  'كل مهمة بتخلّصها النهارده خطوة لقدّام للبراند كله 💪',
  'الشغل الصغير المظبوط كل يوم بيعمل فرق كبير آخر الشهر.',
  'ابدأ بأصعب حاجة، والباقي هيمشي لوحده.',
  'العميل اللي بنخدمه كويس النهارده هو اللي هيرجع بكرة.',
  'خلّص، راجع، وبعدين اللي بعده. خطوة خطوة.',
  'إحنا فريق واحد: نجاحك هو نجاح الكل 🤝',
  'يوم جديد وفرصة جديدة تعمل حاجة تفتخر بيها.',
  'التفاصيل الصغيرة هي اللي بتفرّقنا عن غيرنا.',
  'مفيش حاجة اسمها مستحيل، فيه حاجة لسه ماتعملتش.',
  'ركّز على اللي في إيدك النهارده، وبكرة هييجي أحسن.',
];
const riyadh = () => new Date(Date.now() + 3 * 36e5);
export const lineOfDay = (d = riyadh()) => LINES[Math.floor(d.getTime() / 864e5) % LINES.length];
const greeting = (hr = riyadh().getUTCHours()) => hr < 12 ? 'صباح الخير' : hr < 18 ? 'أهلًا' : 'مساء الخير';

export async function render(ctx) {
  const { store, user, member, brands } = ctx;
  const wrap = h('div', { class: 'grid' });
  const first = String(member?.name || user.name || '').trim(); // الاسم كامل (عشان «أبو فهد» مايبقاش «أبو» بس)
  const hello = card(`${greeting()}${first ? ' يا ' + first : ''} 👋`, h('p', { class: 'motto' }, lineOfDay()));
  hello.style.gridColumn = '1 / -1';
  wrap.append(hello);
  // المالك مراقب: نظرة على البراندات بس
  if (member?.isOwner) {
    const ov = await import('./overview.js');
    wrap.append(...(await ov.render(ctx)).children);
    return wrap;
  }
  const tasks = await store.tasks(user.email).catch(() => []);
  const open = tasks.filter(t => !t.done && !t.cancelled)
    .sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')));
  const name = id => brands.find(b => b.id === id)?.name || id;
  const groups = new Map();
  for (const t of open) { const k = t.brandId || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(t); }
  if (!open.length) wrap.append(card('📋 مهامك', empty('مفيش مهام مفتوحة عليك دلوقتي 👌')));
  for (const [b, ts] of groups) {
    wrap.append(card(`${b ? name(b) : 'عامة'} · ${ts.length}`,
      h('ul', { class: 'list' }, ts.map(t => taskRow(store, { task: t, icon: moduleById(t.module)?.icon || '📌' })))));
  }
  if (brands.length) wrap.append(card('مهام الأنظمة', h('p', { class: 'muted small' }, 'المستني منك في التجهيز والمبيعات وغيرهم بيظهر في رئيسية كل براند:'),
    h('div', { class: 'chips' }, brands.map(b => h('a', { class: 'btn', href: `#/${b.id}/home` }, b.name)))));
  // مدير النظام: تحت مهامه نظرة على البراندات
  if (member?.isAdmin && brands.length > 1) { const ov = await import('./overview.js'); wrap.append(...(await ov.render(ctx)).children); }
  return wrap;
}
