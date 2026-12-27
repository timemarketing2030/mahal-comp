// لوحة «الأمين العام»: «متابعة الفريق» بصلاحيات أكبر ومعاها مديرين البراندات (طلب اسلام 2026-12-27).
// فوق: كل المهام في كل البراندات بالأرقام. بعدها كارت لكل براند: مديره (داوم؟ وعليه إيه)، شغل فريقه، والحاجات الواقفة فيه.
// وتحت: المهام بالشخص (follow.js) مع فكّره / اعتمد / رجّعها. لمدير النظام على كل البراندات، ولأي حد عليه brands[b].secretary على برانداته.
import { h, card, empty, brandLogo } from '../core/ui.js';
import { seesSecretary, isSecretary } from '../core/permissions.js';
import { taskStage } from '../core/task-stage.js';
import { chatAbout } from '../core/chat.js';
import { isOnline } from './sessions-view.js';
import { managersOf } from './star/brand-success.js';
import { collectTasks } from './home.js';
import { teamWork } from './follow.js';

const low = e => String(e || '').toLowerCase();
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
const hm = iso => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(new Date(iso));

// أرقام المهام: المفتوح، اللي لسه مااستلمش، المتأخر، واللي خلص ومستني اعتماد
export function taskCounts(tasks, day) {
  const open = tasks.filter(t => !t.done && !t.cancelled);
  return { all: open.length, wait: open.filter(t => ['new', 'viewed'].includes(taskStage(t).key)).length,
    late: open.filter(t => t.due && String(t.due).slice(0, 10) < day).length, done: tasks.filter(t => t.done && !t.approvedAt && !t.cancelled).length };
}
const KINDS = [['all', 'مفتوحة', 'blue'], ['late', 'متأخرة', 'red'], ['wait', 'لسه مااستلموش', 'orange'], ['done', 'مستنية اعتماد', 'green']];

export async function render({ store, member, brands: mine, user }) {
  if (!seesSecretary(member)) return card('الأمين العام', empty('اللوحة دي للأمين العام ومدير النظام بس.'));
  const brands = member.isAdmin ? mine : mine.filter(b => isSecretary(member, b.id));
  const me = low(user.email), ro = !!user.realEmail, day = today();
  const stats = h('div', { class: 'tk-stats sg-stats' }), cards = h('div', { class: 'sg-brands' }, h('div', { class: 'muted small' }, 'بيحمّل…')), tabs = h('div', { class: 'tabs' });
  const teamHead = h('h3', { class: 'tk-team-h' }, '👁️ المهام بالشخص');
  let tasks = [], people = [], ses = null, pick = null;
  const stuck = new Map();

  // الضغط على أي رقم بينزّلك على المهام نفسها متفلترة
  const open = (brand, kind) => { pick = brand; team.filter(brand); team.show(kind); drawTabs(); teamHead.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const drawTabs = () => tabs.replaceChildren(...(brands.length > 1 ? [[null, 'كل البراندات'], ...brands.map(b => [b.id, b.name])] : []).map(([id, name]) =>
    h('button', { type: 'button', class: pick === id ? 'on' : '', onclick: () => { pick = id; team.filter(id); drawTabs(); } }, name)));

  const manager = (b, m) => {
    const e = low(m.email), c = taskCounts(tasks.filter(t => low(t.assignee) === e && t.brandId === b.id), day);
    const s = ses?.filter(x => low(x.email) === e), first = s?.map(x => x.start).sort()[0];
    const seen = !ses ? '' : s.some(isOnline) ? '🟢 فاتح المنصة دلوقتي' : first ? `دخل النهارده ${hm(first)}` : 'مادخلش النهارده';
    return h('div', { class: 'sg-mgr' },
      h('div', { class: 'sg-who' }, h('b', {}, '👑 ', m.name || m.email), h('small', { class: 'muted' }, [seen, c.all ? `عليه ${c.all} مفتوحة` : 'مفيش مهام عليه', c.late ? `${c.late} متأخرة` : ''].filter(Boolean).join(' · '))),
      ro || e === me ? null : h('div', { class: 'chips' },
        h('button', { type: 'button', class: 'btn small', onclick: () => chatAbout({ to: [e], names: { [e]: m.name || e } }) }, '💬 كلّمه'),
        h('a', { class: 'btn small', href: '#/all/tasks', onclick: () => sessionStorage.setItem('mahal_task_prefill', JSON.stringify({ who: m.email })) }, '＋ نزّله مهمة')));
  };
  function draw() {
    const others = tasks.filter(t => low(t.assignee) !== me), T = taskCounts(others, day);
    stats.replaceChildren(...KINDS.map(([k, l, c]) => h('button', { type: 'button', class: 'tk-stat ' + c, onclick: () => open(null, k) }, h('b', {}, T[k]), h('span', {}, l))));
    cards.replaceChildren(...brands.map(b => {
      const ms = managersOf(people, b.id), c = taskCounts(others.filter(t => t.brandId === b.id), day), st = stuck.get(b.id);
      return h('section', { class: 'card sg-brand' },
        h('div', { class: 'sg-h' }, h('h3', {}, brandLogo(b, 26), ' ', b.name), h('a', { class: 'link', href: `#/${b.id}/brandtasks` }, 'مهام الفريق ←')),
        ms.length ? ms.map(m => manager(b, m)) : h('p', { class: 'muted small' }, people.length ? 'مفيش مدير متحدد للبراند ده.' : 'بيحمّل…'),
        h('div', { class: 'sg-nums' }, KINDS.map(([k, l, col]) => h('button', { type: 'button', class: 'pill ' + (c[k] ? col : 'gray'), onclick: () => open(b.id, k) }, `${l} `, h('b', {}, c[k])))),
        !st ? h('small', { class: 'muted' }, 'بيشوف فيه حاجة واقفة…')
          : st.length ? h('details', { class: 'sg-stuck' }, h('summary', {}, `⚠️ محتاج متابعة (${st.length})`), h('ul', {}, st.map(t => h('li', {}, h('a', { href: t.href, onclick: () => t.tab && sessionStorage.setItem('mahal_tab', t.tab) }, t.icon, ' ', t.text, t.count != null && t.count !== '!' ? h('b', {}, ' ' + t.count) : null)))))
          : h('small', { class: 'muted' }, '✓ مفيش حاجة واقفة في أقسامه'));
    }));
    if (!brands.length) cards.replaceChildren(empty('مفيش براندات عندك لسه.'));
  }

  const team = teamWork({ store, member, brands, user, todosLast: true, onData: l => { tasks = l; draw(); },
    tag: e => brands.some(b => managersOf(people, b.id).some(m => low(m.email) === low(e))) ? h('span', { class: 'pill purple' }, '👑 مدير براند') : null });
  drawTabs();
  store.call('teamTask', { action: 'people' }).then(l => { people = Array.isArray(l) ? l : []; draw(); team.redraw(); }).catch(e => cards.replaceChildren(empty('⚠️ ' + (e.message || 'الفريق ماحمّلش'))));
  // الحضور بيقراه مدير النظام بس (firestore.rules ← sessions)، وغيره بيشوف الكارت من غيره
  if (member.isAdmin) store.sessions({ since: new Date(Date.parse(day + 'T00:00:00+03:00')).toISOString() }).then(l => { ses = l; draw(); }).catch(e => console.warn('secretary sessions', e));
  for (const b of brands) collectTasks({ store, brand: b, member, user, mine: [] }).then(l => l.filter(t => t.warn || t.kind === 'team')).catch(() => []).then(l => { stuck.set(b.id, l); draw(); });

  return h('div', { class: 'sg' }, stats,
    h('div', { class: 'sg-h' }, h('h3', {}, '👑 مدراء البراندات'), ro ? null : h('a', { class: 'btn primary', href: '#/all/tasks' }, '✅ نزّل مهمة')),
    cards, teamHead, tabs, team.el);
}
