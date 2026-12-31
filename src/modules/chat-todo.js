// «📝 تودو» من الشات: لنفسك (بينزل في بنودك الشخصية ومحدش بيشوفه)، أو لحد في المحادثة لو إنت مسؤول عنه
// (بينزل في التودو بتاعه مهام عادية، والقايمة بتتبعت كارت في المحادثة بيتعلّم منه).
import { h } from '../core/ui.js';
import { uiSheet, uiConfirm, uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { doneToast } from '../core/task-undo.js';
import { approved } from '../core/task-land.js';
import { isLeader } from '../core/permissions.js';
import { parseWork, dueText, dayKey, TODO_MAX } from '../core/todo-model.js';
import { loadDueRules, autoDue } from '../core/task-due.js';
import { targetsFor } from './tasks.js';
import { markViewed } from '../core/task-stage.js';

const boss = m => !!(m?.isOwner || m?.isAdmin);
const isMgr = p => Object.values(p?.brands || {}).some(b => b?.manager);
export const MAX_ITEMS = 20;

// نص القايمة في الرسالة (بيظهر في الإشعار والنسخ والتحويل، والكارت بيظهر بداله في المحادثة)
export const todoText = (name, items, due) => [`📝 تودو لـ @${name}${due ? ' · ' + dueText(due).replace(/^\S+\s/, '') : ''}`,
  ...items.flatMap(i => ['☐ ' + i.title, ...i.steps.map(s => '   - ' + s)])].join('\n');

export const chip = (label, on, run) => h('button', { type: 'button', class: 'td-chip' + (on ? ' on' : ''), 'aria-pressed': String(!!on), onclick: run }, label);
// محرر البنود بمهامها الفرعية (التودو من الشات والتودو المشترك). read() = { ready: [{ title, steps }], error? }
export function workEditor(start = []) {
  let work = start.slice(0, MAX_ITEMS).map(w => ({ ...w, steps: [...w.steps] })); if (!work.length) work = [{ title: '', steps: [] }];
  const list = h('div', { class: 'ct-list' });
  const focus = (i, k = null) => { const it = list.children[i]; (k === null ? it?.querySelector('.ct-title') : it?.querySelectorAll('.ct-sub')[k])?.focus(); };
  function drawList() {
    list.replaceChildren(...work.map((w, i) => h('div', { class: 'ct-item' },
      h('div', { class: 'td-newsub ct-main' }, h('input', { class: 'td-input ct-title', maxlength: TODO_MAX, value: w.title, placeholder: i ? 'بند تاني…' : 'المطلوب إيه؟', 'aria-label': `بند ${i + 1}`, oninput: e => { w.title = e.target.value; },
        onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (w.title.trim() && work.length < MAX_ITEMS) { work.splice(i + 1, 0, { title: '', steps: [] }); drawList(); focus(i + 1); } } },
        onpaste: e => { const l = parseWork(e.clipboardData?.getData('text')); if (l.length + (l[0]?.steps.length || 0) < 2) return; e.preventDefault(); work.splice(i, 1, ...(w.title.trim() ? [w] : []), ...l); work = work.slice(0, MAX_ITEMS); drawList(); } }),
        work.length > 1 ? h('button', { type: 'button', class: 'td-del', title: 'شيل البند', 'aria-label': `شيل بند ${i + 1}`, onclick: () => { work.splice(i, 1); drawList(); } }, '✕') : null),
      w.steps.map((s, k) => h('div', { class: 'td-newsub' }, h('input', { class: 'td-input ct-sub', maxlength: TODO_MAX, value: s, placeholder: 'مهمة فرعية…', 'aria-label': `مهمة فرعية ${k + 1}`, oninput: e => { w.steps[k] = e.target.value; },
        onkeydown: e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (w.steps[k].trim()) { w.steps.splice(k + 1, 0, ''); drawList(); focus(i, k + 1); } } } }),
        h('button', { type: 'button', class: 'td-del', title: 'شيلها', 'aria-label': 'شيل المهمة الفرعية', onclick: () => { w.steps.splice(k, 1); drawList(); } }, '✕'))),
      h('button', { type: 'button', class: 'td-rest ct-addsub', onclick: () => { w.steps.push(''); drawList(); focus(i, w.steps.length - 1); } }, '＋ مهمة فرعية'))),
    ...(work.length < MAX_ITEMS ? [chip('＋ بند تاني', false, () => { work.push({ title: '', steps: [] }); drawList(); focus(work.length - 1); })] : []));
  }
  drawList();
  return { el: list, read() {
    const items = work.map(w => ({ title: w.title.trim(), steps: w.steps.map(x => x.trim()).filter(Boolean) }));
    if (items.some(i => !i.title && i.steps.length)) return { ready: [], error: 'فيه مهام فرعية من غير بند فوقها.' };
    return { ready: items.filter(i => i.title) };
  } };
}

// here: إيميلات اللي في المحادثة. chatId: قناة قسم أو براند بتحدد «فين» لوحدها
export async function newTodo({ store, member, user, brands, chatId, here, text = '', send }) {
  const me = String(user.email).toLowerCase(), self = !(member?.isOwner && !member?.isAdmin); // المالك المراقب مالوش قايمة
  if (user.realEmail) return uiError('إنت فاتح المنصة بعين حد تاني. اقفل «شوف بعينه» الأول.');
  let people = [];
  if (isLeader(member)) {
    const all = await store.call('teamTask', { action: 'people' }).catch(() => []);
    people = all.filter(p => p.email !== me && !p.isOwner && (!here || here.has(p.email)) && (boss(member) || (!isMgr(p) && targetsFor(member, p, brands).length)));
  }
  if (!self && !people.length) return uiError('مفيش حد في المحادثة دي تقدر تعمله تودو.');
  const [kind, cb, cm] = String(chatId).split('~'), brandHint = kind === 'b' || kind === 'bm' ? cb : null;
  const dm = kind === 'dm' && people.length === 1 ? people[0].email : null;
  const st = { who: dm || (self ? me : people[0].email), brand: null, due: '' };
  const ed = workEditor(parseWork(text)), list = ed.el;
  const whoBox = h('div', {}), whereBox = h('div', {}), dueBox = h('div', { class: 'td-opts' });
  const where = () => { const p = people.find(x => x.email === st.who); if (!p) return [];
    return [...targetsFor(member, p, brands).map(t => ({ id: t.brand.id, name: t.brand.name, t })), ...(boss(member) ? [{ id: '', name: '🗂️ عامة' }] : [])]; };
  function drawWho() {
    const l = [...(self ? [[me, '🙋 لنفسي']] : []), ...people.map(p => [p.email, p.name || p.email])];
    whoBox.replaceChildren(h('b', { class: 'ct-h' }, 'لمين؟'), h('div', { class: 'td-quick' }, l.map(([e, n]) => chip(n, st.who === e, () => { st.who = e; st.brand = null; drawWho(); drawDue(); }))),
      h('small', { class: 'muted' }, st.who === me ? 'بيظهرلك إنت بس في «التودو»، ومش بيتبعت في المحادثة.' : 'هينزل في التودو بتاعه، والقايمة هتظهر هنا للي في المحادثة.'));
    const w = where(); if (st.brand === null) st.brand = (w.find(x => x.id === brandHint) || w[0])?.id ?? '';
    whereBox.replaceChildren(...(w.length > 1 ? [h('b', { class: 'ct-h' }, 'فين؟'), h('div', { class: 'td-quick' }, w.map(x => chip(x.name, x.id === st.brand, () => { st.brand = x.id; drawWho(); drawDue(); })))] : []));
  }
  // مهمة لحد تاني من غير ميعاد بتاخد الميعاد التلقائي (الإدارة ← مواعيد المهام). بنودك الشخصية ممكن تفضل من غير
  let rulesOf = null; loadDueRules(store, brands).then(r => { rulesOf = r; drawDue(); });
  const auto = () => st.who !== me && rulesOf ? autoDue(rulesOf(st.brand)) : '';
  function drawDue() {
    const set = v => { st.due = v; drawDue(); };
    dueBox.replaceChildren(h('label', { class: 'td-due' }, '📅', h('input', { type: 'date', value: st.due, min: dayKey(), 'aria-label': 'الميعاد', onchange: e => set(e.target.value) })),
      ...[['النهارده', dayKey()], ['بكرة', dayKey(Date.now() + 864e5)]].map(([l, v]) => chip(l, st.due === v, () => set(st.due === v ? '' : v))), !st.due && auto() ? h('small', { class: 'muted' }, 'لو مااخترتش: ', dueText(auto()).replace(/^\S+\s/, '')) : '');
  }
  drawWho(); drawDue();
  // اتحفظت المهام والرسالة وقعت: الضغطة التانية بتبعت الرسالة بس، من غير ما تنزّل المهام مرتين
  let made = null;
  return uiSheet('📝 تودو جديد', { ok: 'ضيف للتودو', field: h('div', { class: 'ct-form' }, whoBox, whereBox, h('b', { class: 'ct-h' }, 'المطلوب'), list, h('b', { class: 'ct-h' }, 'الميعاد'), dueBox),
    onOk: async b => {
      const { ready, error } = ed.read(); if (error) return { error };
      if (!ready.length) return { error: 'اكتب المطلوب.' };
      if (st.due && st.due < dayKey()) return { error: 'الميعاد في يوم فات.' };
      b.disabled = true;
      try {
        if (st.who === me && !made) {
          const now = Date.now().toString(36), at = new Date().toISOString();
          const own = Object.fromEntries(ready.map((i, n) => [`o${now}${n}`, { text: i.title, at, done: '', ...(st.due ? { due: st.due } : {}), ...(i.steps.length ? { steps: i.steps.map((t, k) => ({ id: `s${now}${n}_${k}`, text: t, done: null })) } : {}) }]));
          await store.setTodoOwn(me, own);
          undoToast(ready.length === 1 ? 'اتضاف للتودو بتاعك' : `اتضاف ${ready.length} بنود للتودو بتاعك`, () => store.setTodoOwn(me, Object.fromEntries(Object.keys(own).map(k => [k, null]))));
          return { value: true };
        }
        if (!made) {
          const p = people.find(x => x.email === st.who), w = where().find(x => x.id === st.brand);
          // قناة قسم: المهمة على القسم ده لو ينفع، وإلا «عام» في البراند، وإلا أول قسم مسؤول عنه
          const mods = w?.t?.mods.map(m => m.id) || [], module = kind === 'bm' && st.brand === cb && mods.includes(cm) ? cm : w?.t && !w.t.general ? mods[0] : null;
          const r = await store.call('teamTask', { action: 'create', notify: false, tasks: ready.map(i => ({ assignee: st.who, ...i, details: '', brandId: st.brand || null, module: module || null, due: st.due || null, priority: 'normal' })) });
          made = { ids: r.ids || [], to: st.who, text: todoText(p.name || p.email, ready, st.due || auto()) };
        }
        await send(made.text, { mentions: [made.to], taskIds: made.ids });
        return { value: true };
      } catch (e) { b.disabled = false; return { error: made ? `المهام نزلت في التودو بتاعه، بس الرسالة ماتبعتتش (${e.message}). دوس تاني تتبعت.` : e.message }; }
    } });
}

// كارت القايمة جوه المحادثة. الحالة جاية من السيرفر على الرسالة نفسها، فأي تعليم من التودو بيظهر هنا والعكس
export function todoCard({ store, m, me, judge, ro = false, errText = e => e.message }) {
  const L = (m.tasks || []).map(t => t.moved ? { ...t, cancelled: true } : t), open = L.filter(t => t.state === 'open' && !t.cancelled), live = L.filter(t => !t.cancelled), mine = L[0]?.assignee === me;
  if (mine) markViewed(store, { email: me, realEmail: ro }, open.map(t => ({ ...t, viewedAt: t.got })));
  const wait = mine ? open.filter(t => !t.got || t.got === 'viewed') : [], G = open.map(t => t.got || (t.steps?.some(s => s.done) ? 'got' : ''));
  const state = mine || !open.length ? '' : G.every(g => g === 'got') ? '✋ استلمها' : G.every(Boolean) ? '👁️ شافها' : '⏳ لسه ماشافهاش';
  const err = h('small', { class: 'ct-err', role: 'alert' });
  const run = async (b, data) => { b.disabled = true; err.textContent = ''; try { return await store.call('teamTask', data) || true; } catch (e) { err.textContent = '⚠️ ' + errText(e); b.disabled = false; return null; } };
  const tick = (on, label, off, onclick, n = '') => h('button', { type: 'button', class: 'td-tick', role: 'checkbox', 'aria-checked': String(on), disabled: off, onclick: ev => { ev.stopPropagation(); onclick(ev.currentTarget); } }, h('span', { class: 'td-box' }, on ? '✓' : n), h('span', { class: 'td-text' }, label));
  const done = async (b, t) => { if (await run(b, { action: 'done', id: t.id, note: '' })) doneToast(store, t, () => {}); };
  const row = t => {
    const on = t.state !== 'open', S = t.steps || [], left = S.filter(s => !s.done).length;
    return h('li', { class: 'td-item td-has' + (on ? ' done' : '') + (t.cancelled ? ' gone' : '') },
      tick(on, [t.title, h('small', { class: 'muted' }, [t.moved ? `اتوجّهت لـ ${t.moved}` : t.cancelled ? 'اتلغت' : '', S.length ? `${S.length - left} من ${S.length}` : '', t.state === 'approved' ? '👍 اتعتمدت' : ''].filter(Boolean).map(x => ' · ' + x).join(''))], !mine || t.cancelled || t.state === 'approved', async b => {
        if (on) { await run(b, { action: 'reopen', id: t.id }); return; }
        if (left && !await uiConfirm(`لسه فيها ${left === 1 ? 'مهمة فرعية واحدة' : left + ' مهام فرعية'} ماتعلّمتش.`, { title: 'تقفل البند كله؟', ok: 'اقفله' })) return;
        await done(b, t);
      }),
      judge && t.state === 'done' ? h('button', { type: 'button', class: 'pill ok', onclick: ev => { ev.stopPropagation(); run(ev.currentTarget, { action: 'approve', id: t.id }).then(r => r && approved(store, t, () => {}, r)); } }, '👍 اعتمد') : null,
      S.length && !on ? h('ul', { class: 'td-steps' }, S.map((s, i) => h('li', { class: s.done ? 'done' : '' }, tick(!!s.done, s.text, !mine, async b => {
        const r = await run(b, { action: 'step', id: t.id, step: s.id, done: !s.done });
        if (r && !s.done && left === 1) await done(b, t);
      }, i + 1)))) : null);
  };
  return h('div', { class: 'msg-task' }, h('div', { class: 'tcard ct-card' + (open.length ? '' : ' st-approved') },
    h('b', {}, `📝 تودو ${mine ? 'ليك' : 'لـ' + (L[0]?.assigneeName || '')}`), h('small', { class: 'muted' }, [`${live.length - open.length} من ${live.length}`, open.length && L[0]?.due ? dueText(L[0].due) : '', state].filter(Boolean).join(' · ')),
    h('div', { class: 'td-bar' }, h('i', { style: { width: (live.length ? Math.round((live.length - open.length) / live.length * 100) : 0) + '%' } })),
    h('ul', { class: 'ct-rows' }, L.map(row)), err,
    h('span', { class: 'chips' }, wait.length && !ro ? h('button', { type: 'button', class: 'pill ok', onclick: async ev => { ev.stopPropagation(); const b = ev.currentTarget; for (const t of wait) if (!await run(b, { action: 'seen', id: t.id })) return; b.remove(); } }, '✋ استلمت') : null, h('a', { class: 'pill', href: mine ? '#/all/todo' : '#/all/tasks' }, mine ? 'افتح التودو' : 'متابعة المهام'))));
}
