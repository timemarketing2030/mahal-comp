// «التودو»: بند لوحده تحت «صفحتي»، فيه «قايمة النهارده» (الثابت بالدور + اللي العضو بيكتبه لنفسه)، و«إنجاز قوايم الفريق» في متابعة الفريق.
// البنود والمواعيد في core/todo-model.js، والتعديل من الإدارة ← قوايم الشغل (todo-admin.js).
import { swapOk } from '../core/task-files.js';
import { h, card, empty } from '../core/ui.js';
import { sharedBox } from './shared-todo.js';
import { uiConfirm, uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { doneToast, reopen } from '../core/task-undo.js';
import { taskSteps } from '../core/task-steps.js';
import { openTask } from '../core/task-card.js';
import { placeLink } from '../core/task-place.js';
import { canGet, gotBtn, markViewed } from '../core/task-stage.js';
import { startBtn, closeOk } from '../core/task-link.js';
import { openKids } from '../shared/task-link.js';
import { inFocus, isLeader, roleIn } from '../core/permissions.js';
import { moduleById } from './index.js';
import { stepsLeft, parseRoutines, brandItems, periodOf, dayKey, weekKey, itemState, progress, ownList, staleOwn, listKey, subsKey, freshSubs, dueText, dayText, weekEnd, isLater, TODO_MAX } from '../core/todo-model.js';

// أسامي الناس على مراحل رحلة المنتج (عشان نعرف مين عليه مرحلة). اللي مالوش قراية في المنتجات = مفيش
async function dutyCheck(store, brand) {
  const raw = await store.mdoc(brand.id, 'products', 'config', 'journey').catch(() => null);
  if (!raw) return () => false;
  const J = await import('./products/journey.js'), cfg = J.normalize(raw);
  return email => J.dutiesOf(cfg, email).length > 0;
}
const itemsOf = (R, m, b, duty) => brandItems(R, m, b, { duty: duty(String(m.email || '').toLowerCase()), focus: id => inFocus(m, b.id, id) });

// tasks: المهام المفتوحة اللي نزّلها مدير. نفس المهمة في كل حتة، فاللي يقفلها من مكانها بتتقفل هنا والعكس
// onShare(بند): زرار 👥 على البنود الشخصية، وبيرجّع true لو البند اتنقل لقايمة مشتركة
export async function todoCard({ store, user, member, brands, tasks = [], onShare = null }) {
  const email = String(user.email || '').toLowerCase(), view = !!user.realEmail; // «شوف بعينه» = قراية بس
  const R = parseRoutines((await store.workspace().catch(() => ({})))?.routines), me = { ...member, email };
  const [own, ...groups] = await Promise.all([
    view ? {} : store.todoOwn(email).catch(() => null),
    ...brands.map(async b => {
      const items = itemsOf(R, me, b, roleIn(member, b.id, 'products') ? await dutyCheck(store, b) : () => false);
      if (!items.length) return null;
      const g = { b, items, marks: {}, stat: new Map() };
      const load = async (every, day) => { if (items.some(i => i.every === every)) Object.assign(g.marks, (await store.todoDay(email, b.id, day))?.marks); };
      try { await Promise.all([load('day', dayKey()), load('week', weekKey())]); } catch (e) { console.warn('todo marks', e); g.off = true; }
      return g;
    })]);
  // القواعد لسه مانزلتش على السيرفر (أو القراية وقعت): الكارت مايظهرش بدل ما الضغطات تضيع
  const gs = groups.filter(g => g && !g.off);
  if (own === null && !gs.length && !tasks.length) return null;
  const { taskRow } = await import('./home.js'), opened = new Set();
  let work = [...tasks];
  // اللي خلص النهارده (من هنا أو من أي مكان تاني) بيفضل متعلّم لآخر اليوم
  store.doneTasks(email).then(l => { const ms = v => v?.toDate ? v.toDate().getTime() : Date.parse(v || 0) || 0;
    work.push(...l.filter(t => !t.cancelled && t.ref?.kind !== 'handoff' && dayKey(ms(t.doneAt)) === dayKey() && (!t.brandId || brands.some(b => b.id === t.brandId)) && !work.some(x => x.id === t.id))); draw(); }).catch(e => console.warn('todo done', e.message));
  const mine = own || {}, el = h('section', { class: 'card td-card', style: 'grid-column:1/-1' });
  const totalOf = (g, i) => g.items.filter(x => x.every === i.every).length;
  const save = (g, i, v) => store.markTodo({ email, name: member?.name || user.name || '', brandId: g.b.id, day: periodOf(i), total: totalOf(g, i) }, { [i.id]: v });

  // المربع بيعلّم، والكلام بيفتح الشغل نفسه (لينك المكان أو تفاصيل المهمة). اللي مالوش مكان السطر كله بيعلّم
  const line = ({ done, text, sub, count, onclick, extra, href, open, under }) => {
    const off = view || !onclick, words = h('span', { class: 'td-text' }, text, sub ? h('small', { class: 'muted' }, ' · ' + sub) : null), split = href || open;
    return h('li', { class: 'td-item' + (done ? ' done' : '') + (under ? ' td-has' : '') },
      h('button', { type: 'button', class: 'td-tick' + (split ? ' only' : ''), role: 'checkbox', 'aria-checked': String(!!done), 'aria-label': text, disabled: off, onclick }, h('span', { class: 'td-box' }, done ? '✓' : ''), split ? null : words),
      href ? h('a', { class: 'td-go', href, title: 'افتح مكان الشغل' }, words, h('span', { class: 'td-arr' }, '‹')) : null,
      open ? h('button', { type: 'button', class: 'td-go', 'aria-expanded': String(open.on), onclick: open.toggle }, words, h('span', { class: 'td-arr td-more-b' }, open.on ? 'اقفل ▴' : 'فرعية ▾')) : null,
      count > 0 ? h('b', { class: 'ff-count', title: 'المستني دلوقتي' }, count) : null, extra, under);
  };

  // المهام الفرعية تحت بند شخصي: محفوظة جوه البند نفسه. seen: شكلها وقت العرض (تحت بند ثابت العلامة بتتجدد مع البند)
  const ownSubs = (x, { seen = l => l, after = null } = {}) => taskSteps(store, { steps: seen(x.steps || []), done: x.done }, { me: null, add: opened.has(x.id),
    save: async (op, s) => { const l = seen(mine[x.id]?.steps || []); const next = op === 'add' ? [...l, { id: 's' + Date.now().toString(36), text: s, done: null }] : op === 'drop' ? l.filter(y => y.id !== s.id) : l.map(y => y.id === s.id ? { ...y, done: op === 'on' ? new Date().toISOString() : null } : y);
      await setOwn(x.id, { steps: next }); return next; },
    after: after || (async op => { const y = mine[x.id]; if (op === 'on' && y && !y.done && !stepsLeft(y)) await tickOwn({ ...y, id: x.id }); }) });
  // الحاجات الفعلية تحت البند الثابت (كل منتج أو قطعة باسمها)، وكل واحدة بتفتح مكانها. المقفول بيعرض أول 3
  const PEEK = 3, FULL = 20;
  const jump = r => () => { if (r.tab) sessionStorage.setItem('mahal_tab', r.tab); if (r.item) sessionStorage.setItem('mahal_jitem', r.item); };
  const liveRows = (rows, on, key) => { const n = on ? FULL : PEEK, left = rows.length - n;
    return h('ul', { class: 'td-live' }, rows.slice(0, n).map(r => h('li', {}, h('a', { href: r.href, onclick: jump(r) }, h('span', { class: 'td-text' }, r.text, r.sub ? h('small', { class: 'muted' }, ' · ' + r.sub) : null), h('span', { class: 'td-arr' }, '‹')))),
      left > 0 ? h('li', {}, on ? h('span', { class: 'muted small' }, `و${left} كمان في مكان الشغل`) : h('button', { type: 'button', class: 'td-rest', onclick: toggle(key).toggle }, `＋ ${left} كمان`)) : null); };
  const toggle = id => ({ on: opened.has(id), toggle: () => { opened.has(id) ? opened.delete(id) : opened.add(id); draw(); } });

  // ===== مهمة من مدير =====
  const setTask = (t, done) => { Object.assign(t, { done, doneAt: done ? new Date().toISOString() : null }); draw(); };
  const finish = async t => { await store.call('teamTask', { action: 'done', id: t.id, note: '' }); setTask(t, true); doneToast(store, t, () => setTask(t, false)); };
  async function tickTask(t) {
    const left = stepsLeft(t);
    try {
      if (t.done) { if (await uiConfirm(`«${t.title}» هترجع في مهامك${t.by && t.by !== 'system' ? `، و${t.byName || 'اللي نزّلها'} هيوصله إنها لسه ماخلصتش` : ''}.`, { title: 'ترجّعها مفتوحة؟', ok: 'رجّعها' })) { await reopen(store, t); setTask(t, false); } return; }
      if (left && !await uiConfirm(`لسه فيها ${left === 1 ? 'مهمة فرعية واحدة' : left + ' مهام فرعية'} ماتعلّمتش.`, { title: 'تقفل المهمة كلها؟', ok: 'اقفلها' })) return;
      if (!await closeOk(t) || !await swapOk(t)) return;
      await finish(t);
    } catch (e) { uiError(e.message); }
  }
  const taskLine = t => {
    const b = t.brandId && brands.find(x => x.id === t.brandId), on = opened.has(t.id), n = t.steps?.length || 0;
    const steps = (n || on) && !t.done ? taskSteps(store, t, { off: view, me: email, add: on && !view, after: async op => { draw(); if (op === 'on' && !stepsLeft(t) && !t.done) await finish(t); } }) : null;
    const more = on ? h('ul', { class: 'list tasks td-more' }, t.done ? h('li', {}, h('div', {}, t.details || 'المهمة خلصت.', ' ', h('button', { type: 'button', class: 'tk-more-b', onclick: () => openTask(t, { after: draw }) }, '🕘 الكارت والسجل'), ' ', placeLink(t, { member, brands }, { cls: 'td-open' }))) : taskRow(store, { task: t, icon: moduleById(t.module)?.icon || '📌' }, { inList: true, onState: d => setTask(t, d), lead: isLeader(member), onChange: draw })) : null;
    return line({ done: !!t.done, text: (t.priority === 'high' ? '🔥 ' : '') + t.title, onclick: t.approvedAt ? null : () => tickTask(t),
      sub: [t.byName ? 'من ' + t.byName : '', brands.length > 1 && b ? b.name : '', n ? `${n - stepsLeft(t)} من ${n}` : '', t.kids?.length ? `👥 ${t.kids.length - openKids(t).length} من ${t.kids.length} خلص من الموزّع` : '', t.reworkNote && !t.done ? '↩️ محتاجة تعديل' : '', t.done ? '' : dueText(t.due)].filter(Boolean).join(' · '),
      extra: view || t.done ? null : canGet(t) ? gotBtn(store, t, draw, 'pill td-got') : startBtn(store, t, draw, 'pill td-got'), open: toggle(t.id), under: steps || more ? h('div', { class: 'td-under' }, steps, more) : null });
  };

  async function tick(g, i) {
    const before = g.marks[i.id], next = itemState(before, g.stat.get(i.src)).done ? null : new Date().toISOString();
    const put = async v => { const old = g.marks[i.id]; v ? (g.marks[i.id] = v) : delete g.marks[i.id]; draw(); try { await save(g, i, v); } catch (e) { old ? (g.marks[i.id] = old) : delete g.marks[i.id]; draw(); throw e; } };
    try { await put(next); undoToast(next ? `«${i.text}» خلص` : `«${i.text}» رجع مفتوح`, () => put(before || null)); } catch (e) { uiError(e.message); }
  }
  const setOwn = async (id, v) => { // v = الجديد، null = مسح
    const old = mine[id]; v ? (mine[id] = { ...old, ...v }) : delete mine[id]; draw();
    try { await store.setTodoOwn(email, { ...Object.fromEntries(staleOwn(mine).map(k => [k, null])), [id]: v }); }
    catch (e) { old ? (mine[id] = old) : delete mine[id]; draw(); throw e; }
  };
  async function tickOwn(x) {
    const done = x.done ? '' : new Date().toISOString();
    try { await setOwn(x.id, { done }); undoToast(done ? `«${x.text}» خلص` : `«${x.text}» رجع مفتوح`, () => setOwn(x.id, { done: x.done || '' })); } catch (e) { uiError(e.message); }
  }
  const dueEdit = x => h('label', { class: 'td-due td-place' }, '📅 الميعاد', h('input', { type: 'date', value: x.due || '', onchange: e => setOwn(x.id, { due: e.target.value }).catch(err => uiError(err.message)) }));
  // بند جديد لنفسه: الكلام، والميعاد، والمهام الفرعية من نفس المكان
  const input = h('input', { class: 'td-input', maxlength: TODO_MAX, placeholder: 'ضيف حاجة لنفسك…', 'aria-label': 'بند جديد لنفسك' });
  const due = h('input', { type: 'date', 'aria-label': 'الميعاد', onchange: () => drawDue() }), quick = h('span', { class: 'td-quick' }), subsBox = h('div', { class: 'td-newsubs' });
  const setDue = v => { due.value = due.value === v ? '' : v; drawDue(); };
  function drawDue() { quick.replaceChildren(...[['النهارده', dayKey()], ['بكرة', dayKey(Date.now() + 864e5)]].map(([l, v]) => h('button', { type: 'button', class: 'td-chip' + (due.value === v ? ' on' : ''), 'aria-pressed': String(due.value === v), onclick: () => setDue(v) }, l))); }
  const subIn = () => [...subsBox.querySelectorAll('input')];
  const addSub = () => { const i = h('input', { class: 'td-input', maxlength: TODO_MAX, placeholder: 'مهمة فرعية…', 'aria-label': 'مهمة فرعية', onkeydown: e => { if (e.key === 'Enter' && i.value.trim()) { e.preventDefault(); addSub(); } } });
    const row = h('div', { class: 'td-newsub' }, i, h('button', { type: 'button', class: 'td-del', title: 'شيلها', 'aria-label': 'شيل المهمة الفرعية', onclick: () => row.remove() }, '✕')); subsBox.append(row); i.focus(); };
  drawDue();
  const add = h('form', { class: 'td-new', onsubmit: async e => {
    e.preventDefault(); const text = input.value.trim(); if (!text) return input.focus();
    const now = Date.now().toString(36), steps = subIn().map(i => i.value.trim()).filter(Boolean).map((t, n) => ({ id: `s${now}${n}`, text: t, done: null })), day = due.value, rows = [...subsBox.children];
    input.value = ''; due.value = ''; drawDue(); subsBox.replaceChildren();
    try { await setOwn('o' + now, { text, at: new Date().toISOString(), done: '', ...(day ? { due: day } : {}), ...(steps.length ? { steps } : {}) }); }
    catch (x) { input.value = text; due.value = day; drawDue(); subsBox.replaceChildren(...rows); uiError(x.message); }
    input.focus();
  } }, h('div', { class: 'td-add' }, input, h('button', { class: 'primary' }, 'ضيف')), subsBox,
    h('div', { class: 'td-opts' }, h('label', { class: 'td-due' }, '📅', due), quick, h('button', { type: 'button', class: 'td-chip', onclick: addSub }, '＋ مهمة فرعية')));
  const listEl = h('div', {}), count = h('span', { class: 'td-count' }), bar = h('i', {});

  function draw() {
    const row = (g, i) => { const n = g.stat.get(i.src), s = itemState(g.marks[i.id], n);
      const key = subsKey(g.b.id, i), on = opened.has(key), rows = g.stat.get(listKey(i)) || [], can = own !== null && !view, seen = l => freshSubs(l, i), subs = seen(mine[key]?.steps);
      const under = s.done ? null : [rows.length ? liveRows(rows, on, key) : null,
        can && (subs.length || on) ? ownSubs({ ...mine[key], id: key, done: '' }, { seen, after: async op => { if (op === 'on' && !(n > 0) && !stepsLeft({ steps: seen(mine[key]?.steps) }) && !itemState(g.marks[i.id], n).done) await tick(g, i); } }) : null,
        on && i.go ? h('a', { class: 'td-open td-place', href: i.go }, 'افتح مكان الشغل ←') : null].filter(Boolean);
      return line({ done: s.done, text: i.text, sub: [gs.length > 1 ? g.b.name : '', subs.length && !s.done ? `${subs.length - stepsLeft({ steps: subs })} من ${subs.length}` : '', s.auto ? 'خلص لوحده' : '', !s.done && n === undefined && g.stat.has(listKey(i)) && !rows.length ? 'مفيش حاجة واقفة دلوقتي' : ''].filter(Boolean).join(' · '), count: n,
        href: view || !s.done ? null : i.go, open: view || s.done ? null : toggle(key), under: under?.length ? h('div', { class: 'td-under' }, under) : null, onclick: s.auto && n === 0 ? null : () => tick(g, i) }); };
    const of = every => gs.flatMap(g => g.items.filter(i => i.every === every).map(i => [g, i]));
    const day = of('day'), week = of('week'), o = ownList(mine);
    const done = day.filter(([g, i]) => itemState(g.marks[i.id], g.stat.get(i.src)).done).length + o.filter(x => x.done).length + work.filter(t => t.done).length, all = day.length + o.filter(x => !isLater(x)).length + work.length; // اللي ميعاده بعدين مش محسوب على النهارده
    count.textContent = all ? `${done} من ${all}` : ''; bar.style.width = (all ? Math.round(done / all * 100) : 0) + '%';
    const sec = (t, rows, note) => rows.length || note ? h('div', { class: 'td-sec' }, h('h4', {}, t), rows.length ? h('ul', {}, rows) : null, note) : null;
    listEl.replaceChildren(...[
      work.length ? h('div', { class: 'td-work' }, sec('مطلوب منك', work.map(taskLine))) : null,
      h('div', { class: 'td-cols' }, ...[sec(`كل يوم · ${dayText(dayKey())}`, day.map(x => row(...x))), sec(`الأسبوع ده · لحد ${dayText(weekEnd())}`, week.map(x => row(...x))),
        own === null || view ? null : sec('بتاعتي (بتظهرلك إنت بس)', o.map(x => line({ done: !!x.done, text: x.text, onclick: () => tickOwn(x), sub: [x.done ? '' : dueText(x.due), x.steps?.length ? `${x.steps.length - stepsLeft(x)} من ${x.steps.length}` : ''].filter(Boolean).join(' · '),
          open: x.done ? null : toggle(x.id), under: !x.done && (x.steps?.length || opened.has(x.id)) ? h('div', { class: 'td-under' }, ownSubs(x), opened.has(x.id) ? dueEdit(x) : null) : null,
          extra: [onShare && !x.done ? h('button', { type: 'button', class: 'td-del td-share', title: 'شاركه مع حد', 'aria-label': 'شارك ' + x.text, onclick: async () => {
            try { if (await onShare(x)) await setOwn(x.id, null); } catch (e) { uiError(e.message); }
          } }, '👥') : null, h('button', { type: 'button', class: 'td-del', title: 'امسح البند', 'aria-label': 'امسح ' + x.text, onclick: async () => {
            if (!await uiConfirm(`تمسح «${x.text}»؟ مش هيرجع تاني.`, { ok: 'امسح', danger: true })) return;
            try { await setOwn(x.id, null); } catch (e) { uiError(e.message); }
          } }, '✕')] })), add)].filter(Boolean)),
      view ? h('p', { class: 'muted small' }, 'إنت فاتح بعينه: قراية بس، واللي كاتبه لنفسه مابيظهرش.') : null].filter(Boolean));
  }
  el.append(h('div', { class: 'td-head' }, h('h3', {}, '✅ قايمة النهارده'), count), h('div', { class: 'td-bar' }, bar), listEl);
  draw();
  // العدّادات بتوصل قسم قسم: لو بيكتب في القايمة دلوقتي الرسم بيستنى لحد ما يخلص، عشان الكلام مايضيعش
  const typing = () => listEl.contains(document.activeElement) && /^(INPUT|SELECT)$/.test(document.activeElement.tagName) || [...listEl.querySelectorAll('.td-subadd input')].some(i => i.value.trim());
  let waiting = false;
  const calmDraw = () => { if (typing()) { waiting = true; return; } waiting = false; draw(); };
  listEl.addEventListener('focusout', () => setTimeout(() => { if (waiting) calmDraw(); }, 200));
  return { el, stats(brandId, stat) {
    const g = gs.find(x => x.b.id === brandId); if (!g) return;
    g.stat = stat; calmDraw();
    if (view) return;
    // اللي خلص لوحده (أو رجع عليه شغل) بيتسجل عشان المدير يشوفه
    for (const i of g.items) {
      const n = stat.get(i.src), m = g.marks[i.id], v = n === 0 && !m ? 'auto' : n > 0 && m === 'auto' ? null : undefined;
      if (v === undefined) continue;
      v ? (g.marks[i.id] = v) : delete g.marks[i.id];
      save(g, i, v).catch(e => console.warn('todo auto', e));
    }
  } };
}

// صفحة «التودو»: القايمة، والعدّادات بتوصلها من نفس قراية لوحات البراندات في «صفحتي»
export async function render(ctx) {
  const { store, user, member, brands } = ctx, wrap = h('div', { class: 'grid' });
  const open = (await store.tasks(user.email).catch(() => [])).filter(t => !t.done && !t.cancelled && (!t.brandId || brands.some(b => b.id === t.brandId)))
    .sort((a, b) => String(a.due || '9999').localeCompare(String(b.due || '9999')));
  const hand = open.filter(t => t.ref?.kind === 'handoff'), shared = user.realEmail ? null : sharedBox({ store, user });
  markViewed(store, user, open);
  const todo = await todoCard({ ...ctx, tasks: open.filter(t => !hand.includes(t)), onShare: shared && (x => shared.share(x)) });
  // طلب محوّل من التجهيز بيتقفل بقرار (مش علامة)، فمكانه لوحة البراند في «صفحتي»
  if (hand.length) wrap.append(card(null, h('a', { class: 'td-open', href: '#/all/mytasks' }, `🔴 ${hand.length === 1 ? 'طلب واقف' : hand.length + ' طلبات واقفة'} على ردك. افتحها من «صفحتي» ←`)));
  wrap.append(todo ? todo.el : card('📝 التودو', empty('مفيش قايمة ليك لسه.')), shared?.el || '');
  if (!todo) return wrap;
  const { collectTasks } = await import('./home.js');
  for (const b of brands) { const stat = new Map(); const put = () => todo.stats(b.id, stat); collectTasks({ store, brand: b, member, user, mine: [], stat, onPart: put }).then(put).catch(e => console.warn('todo stats', e)); }
  return wrap;
}

// كل عضو خلّص كام من قايمته النهارده والأسبوع ده، والفاضل عليه. بنوده الشخصية مابتظهرش.
export function teamTodos({ store, member, brands, give: onGive = null }) {
  const box = h('div', {}, h('div', { class: 'muted small' }, 'بيحمّل…'));
  (async () => {
    const [ws, people] = await Promise.all([store.workspace().catch(() => ({})), store.call('teamTask', { action: 'people' }).catch(() => [])]);
    const R = parseRoutines(ws?.routines), secs = [];
    for (const b of brands) {
      const [duty, day, week] = await Promise.all([dutyCheck(store, b), store.todoTeam(b.id, dayKey()), store.todoTeam(b.id, weekKey())]).catch(e => { console.warn('todo team', e); return []; });
      if (!day) continue;
      const doc = (l, e) => l.find(d => d.email === e);
      const pl = (Array.isArray(people) ? people : []).filter(p => p.brands?.[b.id] && !(p.isOwner && !p.isAdmin) && p.email !== member.email);
      const rows = pl.map(p => { const items = itemsOf(R, p, b, duty); return { email: p.email, name: p.name || p.email, items, d: progress(items.filter(i => i.every === 'day'), doc(day, p.email)?.marks), w: progress(items.filter(i => i.every === 'week'), doc(week, p.email)?.marks),
        left: items.filter(i => !doc(i.every === 'week' ? week : day, p.email)?.marks?.[i.id]) }; }).filter(r => r.items.length);
      // متابع الفريق مابيقراش أدوار الناس، فبيشوف اللي بدأ يعلّم في قايمته بس
      if (!pl.length) for (const e of new Set([...day, ...week].map(x => x.email))) {
        if (e === member.email) continue;
        const n = x => ({ done: Object.keys(x?.marks || {}).length, total: x?.total || 0 }), d = doc(day, e), w = doc(week, e);
        rows.push({ name: (d || w).name || e, d: n(d), w: n(w), left: [], items: [] });
      }
      if (!rows.length) continue;
      rows.sort((x, y) => (x.d.total ? x.d.done / x.d.total : 1) - (y.d.total ? y.d.done / y.d.total : 1));
      secs.push(h('div', {}, brands.length > 1 ? h('h4', {}, b.name) : null, h('ul', { class: 'td-team' }, rows.map(r => {
        const nums = h('span', { class: 'td-nums' }, r.d.total ? h('span', { class: 'pill ' + (r.d.done >= r.d.total ? 'green' : r.d.done ? 'orange' : 'gray') }, `النهارده ${r.d.done} من ${r.d.total}`) : null, r.w.total ? h('span', { class: 'pill gray' }, `الأسبوع ${r.w.done} من ${r.w.total}`) : null);
        const give = r.email && onGive ? h('button', { type: 'button', class: 'btn small td-give', onclick: () => onGive(r.email) }, '＋ نزّله شغل النهارده') : r.email && isLeader(member) ? h('a', { class: 'btn small td-give', href: '#/all/tasks', onclick: () => sessionStorage.setItem('mahal_task_prefill', JSON.stringify({ who: r.email, due: dayKey() })) }, '＋ نزّله شغل النهارده') : null;
        return h('li', {}, r.left.length ? h('details', {}, h('summary', {}, h('b', {}, r.name), nums), h('ul', {}, r.left.map(i => h('li', {}, i.text, i.every === 'week' ? h('small', { class: 'muted' }, ' · أسبوعي') : null))), give) : h('div', { class: 'td-full' }, h('b', {}, r.name), nums, give));
      }))));
    }
    if (!secs.length) return box.remove();
    box.className = 'card td-gap'; box.replaceChildren(h('h3', {}, '✅ إنجاز قوايم الفريق'), h('p', { class: 'muted small' }, 'البنود الثابتة بس، واللي كل واحد كاتبه لنفسه مابيظهرش هنا. دوس على الاسم تشوف الفاضل.'), ...secs);
  })().catch(e => { console.warn('todo team', e); box.remove(); });
  return box;
}
