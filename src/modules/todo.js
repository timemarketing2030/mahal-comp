// «قايمة النهارده» في صفحتي (الثابت بالدور + اللي العضو بيكتبه لنفسه)، و«إنجاز قوايم الفريق» في متابعة الفريق.
// البنود والمواعيد في core/todo-model.js، والتعديل من الإدارة ← قوايم الشغل (todo-admin.js).
import { h } from '../core/ui.js';
import { uiConfirm, uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { inFocus, roleIn } from '../core/permissions.js';
import { parseRoutines, brandItems, periodOf, dayKey, weekKey, itemState, progress, ownList, staleOwn, TODO_MAX } from '../core/todo-model.js';

// أسامي الناس على مراحل رحلة المنتج (عشان نعرف مين عليه مرحلة). اللي مالوش قراية في المنتجات = مفيش
async function dutyCheck(store, brand) {
  const raw = await store.mdoc(brand.id, 'products', 'config', 'journey').catch(() => null);
  if (!raw) return () => false;
  const J = await import('./products/journey.js'), cfg = J.normalize(raw);
  return email => J.dutiesOf(cfg, email).length > 0;
}
const itemsOf = (R, m, b, duty) => brandItems(R, m, b, { duty: duty(String(m.email || '').toLowerCase()), focus: id => inFocus(m, b.id, id) });

export async function todoCard({ store, user, member, brands }) {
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
  if (own === null && !gs.length) return null;
  const mine = own || {}, el = h('section', { class: 'card td-card', style: 'grid-column:1/-1' });
  const totalOf = (g, i) => g.items.filter(x => x.every === i.every).length;
  const save = (g, i, v) => store.markTodo({ email, name: member?.name || user.name || '', brandId: g.b.id, day: periodOf(i), total: totalOf(g, i) }, { [i.id]: v });

  const line = ({ done, text, sub, count, onclick, extra }) => h('li', { class: 'td-item' + (done ? ' done' : '') },
    h('button', { type: 'button', class: 'td-tick', role: 'checkbox', 'aria-checked': String(!!done), 'aria-label': text, disabled: view || !onclick, onclick },
      h('span', { class: 'td-box' }, done ? '✓' : ''), h('span', { class: 'td-text' }, text, sub ? h('small', { class: 'muted' }, ' · ' + sub) : null)),
    count > 0 ? h('b', { class: 'ff-count', title: 'المستني دلوقتي' }, count) : null, extra);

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
  const input = h('input', { class: 'td-input', maxlength: TODO_MAX, placeholder: 'ضيف حاجة لنفسك…', 'aria-label': 'بند جديد لنفسك' });
  const add = h('form', { class: 'td-add', onsubmit: async e => {
    e.preventDefault(); const text = input.value.trim(); if (!text) return input.focus();
    input.value = '';
    try { await setOwn('o' + Date.now().toString(36), { text, at: new Date().toISOString(), done: '' }); } catch (x) { input.value = text; uiError(x.message); }
    input.focus();
  } }, input, h('button', { class: 'primary' }, 'ضيف'));
  const listEl = h('div', {}), count = h('span', { class: 'td-count' }), bar = h('i', {});

  function draw() {
    const row = (g, i) => { const n = g.stat.get(i.src), s = itemState(g.marks[i.id], n);
      return line({ done: s.done, text: i.text, sub: [gs.length > 1 ? g.b.name : '', s.auto ? 'خلص لوحده' : ''].filter(Boolean).join(' · '), count: n, onclick: s.auto && n === 0 ? null : () => tick(g, i) }); };
    const of = every => gs.flatMap(g => g.items.filter(i => i.every === every).map(i => [g, i]));
    const day = of('day'), week = of('week'), o = ownList(mine);
    const done = day.filter(([g, i]) => itemState(g.marks[i.id], g.stat.get(i.src)).done).length + o.filter(x => x.done).length, all = day.length + o.length;
    count.textContent = all ? `${done} من ${all}` : ''; bar.style.width = (all ? Math.round(done / all * 100) : 0) + '%';
    const sec = (t, rows, note) => rows.length || note ? h('div', { class: 'td-sec' }, h('h4', {}, t), rows.length ? h('ul', {}, rows) : null, note) : null;
    listEl.replaceChildren(...[
      h('div', { class: 'td-cols' }, ...[sec('كل يوم', day.map(x => row(...x))), sec('الأسبوع ده', week.map(x => row(...x))),
        own === null || view ? null : sec('بتاعتي (بتظهرلك إنت بس)', o.map(x => line({ done: !!x.done, text: x.text, onclick: () => tickOwn(x),
          extra: h('button', { type: 'button', class: 'td-del', title: 'امسح البند', 'aria-label': 'امسح ' + x.text, onclick: async () => {
            if (!await uiConfirm(`تمسح «${x.text}»؟ مش هيرجع تاني.`, { ok: 'امسح', danger: true })) return;
            try { await setOwn(x.id, null); } catch (e) { uiError(e.message); }
          } }, '✕') })), add)].filter(Boolean)),
      view ? h('p', { class: 'muted small' }, 'إنت فاتح بعينه: قراية بس، واللي كاتبه لنفسه مابيظهرش.') : null].filter(Boolean));
  }
  el.append(h('div', { class: 'td-head' }, h('h3', {}, '✅ قايمة النهارده'), count), h('div', { class: 'td-bar' }, bar), listEl);
  draw();
  return { el, stats(brandId, stat) {
    const g = gs.find(x => x.b.id === brandId); if (!g) return;
    g.stat = stat; draw();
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

// كل عضو خلّص كام من قايمته النهارده والأسبوع ده، والفاضل عليه. بنوده الشخصية مابتظهرش.
export function teamTodos({ store, member, brands }) {
  const box = h('div', {}, h('div', { class: 'muted small' }, 'بيحمّل…'));
  (async () => {
    const [ws, people] = await Promise.all([store.workspace().catch(() => ({})), store.call('teamTask', { action: 'people' }).catch(() => [])]);
    const R = parseRoutines(ws?.routines), secs = [];
    for (const b of brands) {
      const [duty, day, week] = await Promise.all([dutyCheck(store, b), store.todoTeam(b.id, dayKey()), store.todoTeam(b.id, weekKey())]).catch(e => { console.warn('todo team', e); return []; });
      if (!day) continue;
      const doc = (l, e) => l.find(d => d.email === e);
      const pl = (Array.isArray(people) ? people : []).filter(p => p.brands?.[b.id] && !(p.isOwner && !p.isAdmin) && p.email !== member.email);
      const rows = pl.map(p => { const items = itemsOf(R, p, b, duty); return { name: p.name || p.email, items, d: progress(items.filter(i => i.every === 'day'), doc(day, p.email)?.marks), w: progress(items.filter(i => i.every === 'week'), doc(week, p.email)?.marks),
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
        return h('li', {}, r.left.length ? h('details', {}, h('summary', {}, h('b', {}, r.name), nums), h('ul', {}, r.left.map(i => h('li', {}, i.text, i.every === 'week' ? h('small', { class: 'muted' }, ' · أسبوعي') : null)))) : h('div', { class: 'td-full' }, h('b', {}, r.name), nums));
      }))));
    }
    if (!secs.length) return box.remove();
    box.className = 'card td-gap'; box.replaceChildren(h('h3', {}, '✅ إنجاز قوايم الفريق'), h('p', { class: 'muted small' }, 'البنود الثابتة بس، واللي كل واحد كاتبه لنفسه مابيظهرش هنا. دوس على الاسم تشوف الفاضل.'), ...secs);
  })().catch(e => { console.warn('todo team', e); box.remove(); });
  return box;
}
