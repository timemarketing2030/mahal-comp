// صفحتي: أول صفحة لكل واحد. ترحيب باسمه + جملة تحفيزية + مهامه من كل البراندات.
// المالك مراقب (مالوش مهام): بيشوف نظرة على البراندات بدل المهام. مدير النظام: مهامه وتحتها النظرة.
// وتحتها مهام الأنظمة نفسها (التجهيز، المبيعات…) من كل براند، زي رئيسية البراند.
import { h, card, empty, brandLogo } from '../core/ui.js';
import { taskRow, taskBoard, collectTasks, stillLoading, sharedBoard, sharedKeys } from './home.js';
import { moduleById } from './index.js';
import { modulesFor, isLeader, homeOrders } from '../core/permissions.js';
import { recentOrders } from './order-items.js';
import { STATUS } from './orders.js';
import { dialect } from '../core/dialect.js';
import { reopenBtn } from '../core/task-undo.js';
import { filesGrid, reviewBox } from '../core/task-files.js';
import { taskTitle } from '../core/task-card.js';
import { markViewed } from '../core/task-stage.js';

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
// نفس الفكرة بالسعودي (للي جنسيته سعودي)
const LINES_SA = [
  'كل مهمة تخلّصها اليوم خطوة لقدّام للبراند كله 💪',
  'الشغل الصغير المضبوط كل يوم يسوي فرق كبير آخر الشهر.',
  'ابدأ بأصعب شي، والباقي يمشي لحاله.',
  'العميل اللي نخدمه زين اليوم هو اللي بيرجع بكرة.',
  'خلّص، راجع، وبعدها اللي بعده. خطوة خطوة.',
  'حنا فريق واحد: نجاحك هو نجاح الكل 🤝',
  'يوم جديد وفرصة جديدة تسوي شي تفتخر فيه.',
  'التفاصيل الصغيرة هي اللي تميّزنا عن غيرنا.',
  'ما فيه شي مستحيل، فيه شي للحين ما انسوى.',
  'ركّز على اللي في يدك اليوم، وبكرة بيجي أحسن.',
];
const LINES_BY = { sa: LINES_SA, ar: [
  'كل مهمة تنجزها اليوم خطوة إلى الأمام للبراند كله 💪',
  'العمل الصغير المتقن كل يوم يصنع فرقًا كبيرًا آخر الشهر.',
  'ابدأ بأصعب شيء، والباقي يسير وحده.',
  'العميل الذي نخدمه جيدًا اليوم هو من يعود غدًا.',
  'أنجز، راجع، ثم انتقل إلى ما بعده. خطوة خطوة.',
  'نحن فريق واحد: نجاحك نجاح للجميع 🤝',
  'يوم جديد وفرصة جديدة لعمل تفتخر به.',
  'التفاصيل الصغيرة هي ما يميّزنا عن غيرنا.',
  'لا شيء مستحيل، هناك أشياء لم تُنجَز بعد.',
  'ركّز على ما في يدك اليوم، والغد أجمل.',
] };
const HELLO = { sa: 'هلا والله', ar: 'أهلًا بك', sd: 'حبابك' };
const riyadh = () => new Date(Date.now() + 3 * 36e5);
export const lineOfDay = (d = riyadh(), l = dialect()) => { const L = LINES_BY[l] || LINES; return L[Math.floor(d.getTime() / 864e5) % L.length]; };
const greeting = (hr = riyadh().getUTCHours()) => hr < 12 ? 'صباح الخير' : hr < 18 ? (HELLO[dialect()] || 'أهلًا') : 'مساء الخير';

// المهام اللي خلصت آخر 14 يوم: اللي اتقفلت بالغلط بترجع مفتوحة من هنا (قبل ما تتعتمد). بتتقري لما يفتحها بس.
const DONE_DAYS = 14;
const at = v => v?.toDate ? v.toDate().getTime() : Date.parse(v || 0) || 0;
// ok: المعتمدة لوحدها (مقفولة هي وشاتها)، وغيرها اللي لسه مستني
function doneBox(store, user, refresh, ok = false) {
  const list = h('ul', { class: 'list tasks' }), d = h('details', { class: 'card', style: 'grid-column:1/-1' }, h('summary', {}, h('b', {}, ok ? '👍 مهام اتعتمدت' : '✓ مهام خلصتها'), h('span', { class: 'muted small' }, ok ? ' · آخر أسبوعين' : ' · آخر أسبوعين، ولو واحدة اتقفلت بالغلط رجّعها')), list);
  const load = async () => {
    list.replaceChildren(h('li', { class: 'muted small' }, '⏳ بيحمّل…'));
    let rows; try { rows = await store.doneTasks(user.email); } catch (e) { return list.replaceChildren(h('li', { class: 'small' }, '⚠️ ' + e.message)); }
    rows = rows.filter(t => !t.cancelled && !!t.approvedAt === ok && at(ok ? t.approvedAt : t.doneAt) > Date.now() - DONE_DAYS * 864e5).sort((a, b) => at(b.doneAt) - at(a.doneAt));
    list.replaceChildren(...(rows.length ? rows.map(t => h('li', { class: 'task-own' },
      h('div', {}, taskTitle(t), h('small', { class: 'muted' }, [t.byName ? 'من ' + t.byName : '', 'خلصت ' + new Date(at(t.doneAt)).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'Asia/Riyadh' })].filter(Boolean).join(' · ')), filesGrid(t)),
      h('div', { class: 'chips' }, t.approvedAt ? h('span', { class: 'pill green' }, /^👍/.test(t.note || '') ? t.note : '👍 اتعتمدت') : user.realEmail ? null : reopenBtn(store, t, refresh)))) : [h('li', { class: 'muted small' }, ok ? 'مفيش مهام اتعتمدت آخر أسبوعين.' : 'مفيش مهام خلصت ومستنية آخر أسبوعين.')]));
  };
  d.addEventListener('toggle', () => { if (d.open) load(); });
  return d;
}

// آخر طلبات البراند لمديره في أول صفحة بيفتحها (طلب اسلام 29-12: كانت في رئيسية البراند بس، ومدير البراند بيفتح على «صفحتي»).
// بالدور لأي براند (homeOrders في permissions.js).
function ordersCard(store, member, b, many) {
  const last = h('div', {}, h('div', { class: 'muted small' }, 'بيحمّل…'));
  recentOrders({ store, member, brand: b, max: many ? 3 : 6, STATUS }).then(el => last.replaceChildren(el), () => last.replaceChildren(h('div', { class: 'muted small' }, 'الطلبات مش متاحة دلوقتي.')));
  return h('section', { class: 'card ro-card' }, h('h3', {}, many ? `📦 آخر طلبات ${b.name} ` : '📦 آخر الطلبات ', h('a', { class: 'small', href: `#/${b.id}/orders` }, 'كل الطلبات ←')), last);
}

export async function render(ctx) {
  const { store, user, member, brands } = ctx;
  const wrap = h('div', { class: 'grid' });
  const first = String(member?.name || user.name || '').trim(); // الاسم كامل (عشان «أبو فهد» مايبقاش «أبو» بس)
  const hello = card(`${greeting()}${first ? ' يا ' + first : ''} 👋`, h('p', { class: 'motto' }, lineOfDay()),
    modulesFor(member, { id: 'all', modules: {} }).some(m => m.id === 'todo') ? h('a', { class: 'btn td-give', href: '#/all/todo' }, '📝 افتح التودو بتاعك ←') : null);
  hello.style.gridColumn = '1 / -1';
  wrap.append(hello);
  // الشغل اللي اتبعتله يعتمده: صور وملفات بزرارين، فوق كل حاجة
  wrap.append(...reviewBox(ctx));
  // المالك مراقب: لوحة المالك (بعنا كام، كسبنا كام، فيه حاجة واقفة، الفريق) بدل المهام
  if (member?.isOwner && !member?.isAdmin) {
    const own = await import('./owner.js');
    wrap.append(await own.renderHome(ctx));
    return wrap;
  }
  // مدير النظام: لوج حركة الفريق (مين فتح ومين قفل وقعد قد إيه) فوق مهامه
  if (member?.isAdmin) { const { teamMoves } = await import('./team-moves.js'); wrap.append(teamMoves(ctx)); }
  const tasks = await store.tasks(user.email).catch(() => []);
  // مهمة على براند مالوش دور فيه ماتظهرلوش (قرار اسلام)
  const open = tasks.filter(t => !t.done && !t.cancelled && (!t.brandId || brands.some(b => b.id === t.brandId)))
    .sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')));
  markViewed(store, user, open);
  // مهام عامة (من غير براند) في كارت لوحدها، ومهام كل براند جوه لوحته
  const general = open.filter(t => !t.brandId);
  if (general.length) wrap.append(card(`📋 مهام عامة من مديرك · ${general.length}`,
    h('ul', { class: 'list tasks' }, general.map(t => taskRow(store, { task: t, icon: moduleById(t.module)?.icon || '📌' }, { lead: isLeader(member) })))));
  // اللي نفس شغله في أكتر من براند: كارت واحد فوق بيجمّعه من كل البراندات (sharedBoard)، ولوحة كل براند تحته بأقسامها والباقي
  const up = brands.length > 1 ? sharedKeys(member, brands, open) : null, got = new Map(), waiting = new Set(brands.map(b => b.id));
  const all = up && h('div', {}), allCard = up && card('🗂️ شغلك من كل البراندات', all);
  const drawAll = () => { if (!up) return;
    const el = sharedBoard(store, member, brands, got, up);
    allCard.hidden = !el && up.size < 2;
    all.replaceChildren(...[el, waiting.size ? stillLoading() : el ? null : h('p', { class: 'muted small' }, 'مفيش حاجة مستنياك في الأقسام اللي عندك في أكتر من براند 👌')].filter(Boolean)); };
  if (up) { allCard.style.gridColumn = '1 / -1'; wrap.append(allCard); drawAll(); }
  // لوحة لكل براند: أقسامك بعدّاد، وشغلك مقسّم حسب القسم، وكل سطر بيودّي على مكانه
  for (const b of brands) {
    const mine = open.filter(t => t.brandId === b.id);
    const box = h('div', {}, taskBoard(store, b, member, [], { loading: true }), h('div', { class: 'muted small' }, '⏳ بيجمع المستني منك من الأقسام…'));
    const c = card(null, h('h3', { class: 'my-brand' }, h('a', { href: `#/${b.id}/home` }, brandLogo(b, 28), ' ', b.name), brands.length > 1 ? null : h('span', { class: 'muted small' }, ' · شغلك النهارده')), box);
    c.style.gridColumn = '1 / -1';
    wrap.append(c);
    if (homeOrders(member, b)) wrap.append(ordersCard(store, member, b, brands.length > 1));
    const put = (items, end) => { got.set(b.id, items); if (end) waiting.delete(b.id); drawAll();
      if (end || items.length) box.replaceChildren(...[taskBoard(store, b, member, items, { up }), end ? null : stillLoading()].filter(Boolean)); };
    collectTasks({ store, brand: b, member, user, mine, onPart: items => put(items) }).then(items => put(items, true))
      .catch(() => { waiting.delete(b.id); drawAll(); box.lastChild?.remove(); });
  }
  wrap.append(...[false, true].map(ok => doneBox(store, user, () => window.dispatchEvent(new HashChangeEvent('hashchange')), ok)));
  // مدير النظام: تحت مهامه نظرة على البراندات
  if (member?.isAdmin && brands.length > 1) { const ov = await import('./overview.js'); wrap.append(...(await ov.render(ctx)).children); }
  return wrap;
}
