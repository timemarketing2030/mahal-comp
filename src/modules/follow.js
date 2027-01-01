// متابعة الفريق: مهام الفريق المفتوحة مقسّمة بالشخص، والمتأخر فوق، مع «⏰ فكّره» لكل مهمة.
// وكل مهمة قدامها وضعها: صاحبها شافها واستلمها ولا لأ، وواقفة عند إيه ومن امتى (core/task-stage.js)، من أي مكان اتنزّلت.
// للقادة ولمتابع الفريق (brands[b].follower). المتابع قراية وتذكير بس، والاعتماد للي نزّلها أو قائد فريقها.
import { h, card, empty } from '../core/ui.js';
import { canNudge } from '../core/permissions.js';
import { MODULES } from './index.js';
import { canUnapprove, unapproveBtn } from '../core/task-undo.js';
import { chatAboutTask, taskOther } from '../core/chat.js';
import { teamTodos } from './todo.js';
import { moveDueBtn, canMoveDue, dueAskBox, movedText } from '../core/task-due.js';
import { taskTitle } from '../core/task-card.js';
import { filesGrid } from '../core/task-files.js';
import { needsOk } from '../shared/task-stage.js';
import { stageLine, taskStage, judgeBtns, canJudge } from '../core/task-stage.js';

const today = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10); // يوم الرياض
const dueDay = t => String(t.due || '').slice(0, 10);
const lateDays = t => dueDay(t) && dueDay(t) < today() ? Math.max(1, Math.round((Date.parse(today()) - Date.parse(dueDay(t))) / 864e5)) : 0;

export async function render({ store, member, brands, user }) {
  if (!canNudge(member)) return card('متابعة الفريق', empty('القسم ده للمديرين ومتابع الفريق بس.'));
  return teamWork({ store, member, brands, user }).el;
}

// brandId: مهام البراند ده بس («مهام الفريق» جوه البراند). give(email): «نزّله شغل» يملا الفورم اللي في نفس الصفحة
// onData(tasks): كل ما المهام تتحمّل (لوحة الأمين العام بتحسب منها). tag(email): علامة جنب الاسم. filter(id, who): براند واحد (وشخص واحد) من اللي اتحمّل. show(k): التاب. todosLast: قوايم الفريق تحت المهام
export function teamWork({ store, member, brands, user, brandId = null, give = null, onData = null, tag = null, todosLast = false }) {
  const me = String(user?.email || member?.email || '').toLowerCase();
  const ui = { only: 'all', brand: null, who: null };
  const box = h('div', { class: 'fl' }, h('div', { class: 'muted small' }, 'بيحمّل…'));
  let all = [], okd = null; // okd: المعتمد آخر شهر، بيتجاب لما التاب بتاعه يتفتح
  const brandName = id => id ? brands.find(b => b.id === id)?.name || id : 'عامة';
  const modName = id => { const m = MODULES.find(x => x.id === id); return m ? `${m.icon} ${m.name}` : ''; };

  const row = t => {
    const d = t.done ? 0 : lateDays(t), st = h('small', { class: 'muted' });
    const b = h('button', { type: 'button', class: 'pill' }, '⏰ فكّره');
    b.onclick = async () => {
      b.disabled = true; st.textContent = '';
      try { await store.call('teamTask', { action: 'remind', id: t.id }); st.textContent = '✓ اتبعتله تذكير'; }
      catch (e) { st.textContent = '⚠️ ' + (e.message || 'ماتبعتش'); b.disabled = false; }
    };
    return h('li', { class: 'tk-row fl-row' + (d ? ' late' : '') },
      h('div', { class: 'tk-main' }, taskTitle(t, { after: () => refresh() }),
        h('small', { class: 'muted' }, [brandId ? '' : brandName(t.brandId), modName(t.module), t.byName ? 'من ' + t.byName : '', t.done ? '' : dueDay(t) ? (d ? `متأخرة ${d} يوم` : dueDay(t) === today() ? 'ميعادها النهارده' : 'ميعادها ' + dueDay(t)) : 'من غير ميعاد', movedText(t)].filter(Boolean).join(' · ')), t.done && t.note ? h('small', { class: 'tk-note' }, ' · 💬 ', t.note) : null, stageLine(t), filesGrid(t, { pick: !user?.realEmail && canJudge(t, member, me) }), user?.realEmail ? null : dueAskBox(store, t, { judge: canMoveDue(t, member, me), after: () => draw() })),
      h('div', { class: 'tk-side' }, st, !user?.realEmail && !t.dueAsk && canMoveDue(t, member, me) ? moveDueBtn(store, t, () => draw(), 'pill') : null, taskOther(t) && !t.approvedAt && !user?.realEmail ? h('button', { type: 'button', class: 'pill', title: 'ابعتله رسالة في الشات عن المهمة دي (بمنشن)', onclick: ev => chatAboutTask(t, ev) }, '💬') : null, user?.realEmail ? null : t.approvedAt ? canUnapprove(t, me, member) ? unapproveBtn(store, t, () => refresh()) : null : t.done ? canJudge(t, member, me) ? judgeBtns(store, t, () => refresh()) : null : b));
  };

  function draw() {
    if (ui.only === 'ask' && !all.some(t => t.dueAsk && !t.done)) ui.only = 'all'; // آخر طلب اترد عليه
    if (ui.only === 'ok' && !okd) loadOk();
    const mine = (ui.only === 'ok' ? [...all, ...okd || []] : all).filter(t => (!ui.brand || t.brandId === ui.brand) && (!ui.who || String(t.assignee || '').toLowerCase() === ui.who) && String(t.assignee || '').toLowerCase() !== me);
    const open = mine.filter(t => !t.done), late = open.filter(lateDays), is = (...k) => t => k.includes(taskStage(t).key);
    const sets = { all: open, late, ask: open.filter(t => t.dueAsk), wait: open.filter(is('new', 'viewed')), done: mine.filter(needsOk), ok: mine.filter(t => t.approvedAt) }, shown = sets[ui.only];
    const groups = new Map();
    for (const t of shown) groups.set(t.assignee, [...(groups.get(t.assignee) || []), t]);
    const people = [...groups.entries()].map(([e, ts]) => ({ e, name: ts[0].assigneeName || e.split('@')[0], ts: ts.sort((a, b) => !!a.done - !!b.done || lateDays(b) - lateDays(a) || String(a.due || '9').localeCompare(String(b.due || '9'))), late: ts.filter(t => !t.done && lateDays(t)).length }))
      .sort((a, b) => b.late - a.late || b.ts.length - a.ts.length);
    box.replaceChildren(
      h('div', { class: 'tabs' }, [['all', `كل المفتوح (${open.length})`], ['wait', `⏳ لسه مااستلمش (${sets.wait.length})`], ['late', `⏰ المتأخر (${late.length})`], ...(sets.ask.length ? [['ask', `📅 طالب وقت (${sets.ask.length})`]] : []), ['done', `✅ مستني اعتماد (${sets.done.length})`], ['ok', '👍 المعتمدة' + (okd && ui.only === 'ok' ? ` (${sets.ok.length})` : '')]].map(([k, l]) =>
        h('button', { type: 'button', class: ui.only === k ? 'on' : '', onclick: () => { ui.only = k; draw(); } }, l))),
      ...(people.length ? people.map(p => h('section', { class: 'card fl-person' },
        h('h3', {}, p.name, ' ', tag?.(p.e) || null, ' ', h('small', { class: 'muted' }, `${p.ts.length} مهمة${p.late ? ` · ${p.late} متأخرة` : ''}`)),
        h('ul', { class: 'tk-rows' }, p.ts.map(row))))
        : [empty(ui.only === 'late' ? '👌 مفيش مهام متأخرة عند الفريق.' : ui.only === 'wait' ? '👌 كل المهام اتستلمت.' : ui.only === 'done' ? 'مفيش شغل مستني اعتماد.' : ui.only === 'ok' ? okd ? 'مفيش مهام اتعتمدت آخر شهر.' : 'بيحمّل…' : 'مفيش مهام مفتوحة عند الفريق دلوقتي.')]));
  }

  const todos = teamTodos({ store, member, brands, give });
  async function loadOk() { try { const l = await store.call('teamTask', { action: 'open', approved: true, ...(brandId ? { brandId } : {}) }); okd = l.filter(t => t.approvedAt); } catch (e) { okd = []; console.warn('approved tasks', e.message); } draw(); }
  const refresh = () => store.call('teamTask', { action: 'open', review: true, ...(brandId ? { brandId } : {}) }).then(l => { all = (Array.isArray(l) ? l : []).filter(t => !brandId || t.brandId === brandId); okd = null; draw(); onData?.(all); })
    .catch(e => box.replaceChildren(empty('⚠️ ' + (e.message || 'المهام ماحمّلتش'))));
  refresh();
  return { refresh, redraw: () => draw(), filter: (id, who = null) => { ui.brand = id; ui.who = who; draw(); }, show: k => { ui.only = k; draw(); }, el: h('div', {}, h('p', { class: 'muted small' }, 'مهام الفريق اللي تقدر تتابعها من أي مكان اتنزّلت، وكل واحدة واقفة فين. دوس على الوضع تشوف خط السير بالأوقات. «⏰ فكّره» بيبعت للشخص تذكير في تذكيراته (مرة كل ساعة بالكتير).'), ...(todosLast ? [box, todos] : [todos, box])) };
}
