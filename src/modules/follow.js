// متابعة الفريق: مهام الفريق المفتوحة مقسّمة بالشخص، والمتأخر فوق، مع «⏰ فكّره» لكل مهمة.
// للقادة ولمتابع الفريق (brands[b].follower). قراية وتذكير بس: التنزيل والاعتماد من «مهمة مباشرة».
import { h, card, empty } from '../core/ui.js';
import { canNudge } from '../core/permissions.js';
import { MODULES } from './index.js';
import { chatAboutTask, taskOther } from '../core/chat.js';
import { teamTodos } from './todo.js';
import { stepsLine } from '../core/todo-model.js';

const today = () => new Date().toISOString().slice(0, 10);
const dueDay = t => String(t.due || '').slice(0, 10);
const lateDays = t => dueDay(t) && dueDay(t) < today() ? Math.max(1, Math.round((Date.parse(today()) - Date.parse(dueDay(t))) / 864e5)) : 0;

export async function render({ store, member, brands, user }) {
  if (!canNudge(member)) return card('متابعة الفريق', empty('القسم ده للمديرين ومتابع الفريق بس.'));
  return teamWork({ store, member, brands, user }).el;
}

// brandId: مهام البراند ده بس («مهام الفريق» جوه البراند). give(email): «نزّله شغل» يملا الفورم اللي في نفس الصفحة
export function teamWork({ store, member, brands, user, brandId = null, give = null }) {
  const me = String(user?.email || member?.email || '').toLowerCase();
  const ui = { only: 'all' };
  const box = h('div', { class: 'fl' }, h('div', { class: 'muted small' }, 'بيحمّل…'));
  let all = [];
  const brandName = id => id ? brands.find(b => b.id === id)?.name || id : 'عامة';
  const modName = id => { const m = MODULES.find(x => x.id === id); return m ? `${m.icon} ${m.name}` : ''; };

  const row = t => {
    const d = lateDays(t), st = h('small', { class: 'muted' });
    const b = h('button', { type: 'button', class: 'pill' }, '⏰ فكّره');
    b.onclick = async () => {
      b.disabled = true; st.textContent = '';
      try { await store.call('teamTask', { action: 'remind', id: t.id }); st.textContent = '✓ اتبعتله تذكير'; }
      catch (e) { st.textContent = '⚠️ ' + (e.message || 'ماتبعتش'); b.disabled = false; }
    };
    return h('li', { class: 'tk-row fl-row' + (d ? ' late' : '') },
      h('div', { class: 'tk-main' }, h('div', { class: 'tk-title' }, t.title),
        h('small', { class: 'muted' }, [brandId ? '' : brandName(t.brandId), modName(t.module), t.byName ? 'من ' + t.byName : '', stepsLine(t), dueDay(t) ? (d ? `متأخرة ${d} يوم` : dueDay(t) === today() ? 'ميعادها النهارده' : 'ميعادها ' + dueDay(t)) : 'من غير ميعاد'].filter(Boolean).join(' · '))),
      h('div', { class: 'tk-side' }, st, taskOther(t) && !user?.realEmail ? h('button', { type: 'button', class: 'pill', title: 'ابعتله رسالة في الشات عن المهمة دي (بمنشن)', onclick: ev => chatAboutTask(t, ev) }, '💬') : null, user?.realEmail ? null : b));
  };

  function draw() {
    const mine = all.filter(t => String(t.assignee || '').toLowerCase() !== me);
    const late = mine.filter(lateDays), shown = ui.only === 'late' ? late : mine;
    const groups = new Map();
    for (const t of shown) groups.set(t.assignee, [...(groups.get(t.assignee) || []), t]);
    const people = [...groups.entries()].map(([e, ts]) => ({ e, name: ts[0].assigneeName || e.split('@')[0], ts: ts.sort((a, b) => lateDays(b) - lateDays(a) || String(a.due || '9').localeCompare(String(b.due || '9'))), late: ts.filter(lateDays).length }))
      .sort((a, b) => b.late - a.late || b.ts.length - a.ts.length);
    box.replaceChildren(
      h('div', { class: 'tabs' }, [['all', `كل المفتوح (${mine.length})`], ['late', `⏰ المتأخر (${late.length})`]].map(([k, l]) =>
        h('button', { type: 'button', class: ui.only === k ? 'on' : '', onclick: () => { ui.only = k; draw(); } }, l))),
      ...(people.length ? people.map(p => h('section', { class: 'card fl-person' },
        h('h3', {}, p.name, ' ', h('small', { class: 'muted' }, `${p.ts.length} مهمة${p.late ? ` · ${p.late} متأخرة` : ''}`)),
        h('ul', { class: 'tk-rows' }, p.ts.map(row))))
        : [empty(ui.only === 'late' ? '👌 مفيش مهام متأخرة عند الفريق.' : 'مفيش مهام مفتوحة عند الفريق دلوقتي.')]));
  }

  const refresh = () => store.call('teamTask', { action: 'open' }).then(l => { all = (Array.isArray(l) ? l : []).filter(t => !brandId || t.brandId === brandId); draw(); })
    .catch(e => box.replaceChildren(empty('⚠️ ' + (e.message || 'المهام ماحمّلتش'))));
  refresh();
  return { refresh, el: h('div', {}, h('p', { class: 'muted small' }, 'مهام الفريق المفتوحة اللي تقدر تتابعها. «⏰ فكّره» بيبعت للشخص تذكير في تذكيراته (مرة كل ساعة بالكتير).'), teamTodos({ store, member, brands, give }), box) };
}
