// «تودو مشترك»: قايمة باسم حاجة معيّنة مع حد أو أكتر، وكلهم يشوفوها ويعلّموا ويضيفوا (لحظي). محدش بره القايمة بيشوفها.
// القواعد كلها في functions/src/shared-todo.js، والكتابة من teamTask action 'share'.
import { h, empty } from '../core/ui.js';
import { uiSheet, uiConfirm, uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { taskSteps } from '../core/task-steps.js';
import { dueText, dayKey, stepsLeft, TODO_MAX } from '../core/todo-model.js';
import { chip, workEditor } from './chat-todo.js';

const names = (d, me) => d.members.filter(e => e !== me).map(e => d.names?.[e] || e);

export function sharedBox({ store, user }) {
  const me = String(user.email || '').toLowerCase(), el = h('section', { class: 'card st-card', style: 'grid-column:1/-1', hidden: true });
  const opened = new Set(), forms = new Map();
  let lists = [], people = null, waiting = false;
  const act = async data => { const r = await store.call('teamTask', { action: 'share', ...data }); lists = lists.filter(l => l.id !== r.id); if (r.doc?.members.includes(me)) lists.push({ id: r.id, ...r.doc }); draw(); return r; };
  const safe = f => async (...a) => { try { return await f(...a); } catch (e) { uiError(e.message); draw(); } };

  // ===== اختيار الناس، والقايمة الجديدة =====
  async function whoBox(on) {
    people ||= await store.call('teamTask', { action: 'sharePeople' });
    const box = h('div', { class: 'td-quick' }), extra = [...on].filter(([e]) => !people.some(p => p.email === e)).map(([email, name]) => ({ email, name })), all = [...people, ...extra];
    const paint = () => box.replaceChildren(...(all.length ? all.map(p => chip(p.name, on.has(p.email), () => { on.has(p.email) ? on.delete(p.email) : on.set(p.email, p.name); paint(); })) : [h('span', { class: 'muted small' }, 'مفيش زمايل معاك في نفس البراند لسه.')]));
    paint(); return h('div', {}, h('b', { class: 'ct-h' }, 'مع مين؟ (واحد أو أكتر)'), box);
  }
  const titleIn = v => h('input', { class: 'td-input', maxlength: TODO_MAX, value: v, placeholder: 'مثلًا: نقل المحل', 'aria-label': 'القايمة عن إيه' });
  const sheet = (title, ok, kids, data) => uiSheet(title, { ok, field: h('div', { class: 'ct-form', tabindex: '-1' }, kids), onOk: async b => {
    const d = data(); if (d.error) return d;
    b.disabled = true;
    try { await act(d); return { value: true }; } catch (e) { b.disabled = false; return { error: e.message }; }
  } });
  const create = safe(async () => {
    const on = new Map(), who = await whoBox(on), title = titleIn(''), ed = workEditor(), due = h('input', { type: 'date', 'aria-label': 'الميعاد', onchange: () => paint() }), q = h('span', { class: 'td-quick' });
    const paint = () => q.replaceChildren(...[['النهارده', dayKey()], ['بكرة', dayKey(Date.now() + 864e5)]].map(([l, v]) => chip(l, due.value === v, () => { due.value = due.value === v ? '' : v; paint(); })));
    paint();
    await sheet('👥 تودو مشترك جديد', 'شاركها', [who, h('div', {}, h('b', { class: 'ct-h' }, 'عن إيه؟'), title), h('b', { class: 'ct-h' }, 'البنود'), ed.el, h('b', { class: 'ct-h' }, 'الميعاد'), h('div', { class: 'td-opts' }, h('label', { class: 'td-due' }, '📅', due), q)], () => {
      const { ready, error } = ed.read();
      return error ? { error } : !on.size ? { error: 'اختار حد واحد على الأقل.' } : !title.value.trim() ? { error: 'اكتب القايمة عن إيه.' } : { op: 'create', title: title.value, with: [...on.keys()], items: ready.map(i => ({ ...i, due: due.value })) };
    });
  });
  // بند شخصي موجود: بيتنقل بمهامه الفرعية وميعاده
  async function share(x) {
    const on = new Map(), who = await whoBox(on), title = titleIn(x.text), items = x.steps?.length ? x.steps.map(s => ({ title: s.text, done: s.done, due: x.due })) : [{ title: x.text, due: x.due }];
    return sheet('👥 شارك البند', 'شاركه', [who, h('div', {}, h('b', { class: 'ct-h' }, 'اسم القايمة'), title), h('small', { class: 'muted' }, 'هيتنقل من «بتاعتي» لقايمة مشتركة تحت، وكل اللي اخترتهم يشوفوه ويعلّموا عليه.')],
      () => (!on.size ? { error: 'اختار حد واحد على الأقل.' } : { op: 'create', title: title.value.trim() || x.text, with: [...on.keys()], items }));
  }
  const editPeople = safe(async d => {
    const on = new Map(d.members.filter(e => e !== me).map(e => [e, d.names?.[e] || e]));
    await sheet(`👥 مين معاك في «${d.title}»`, 'احفظ', [await whoBox(on), h('small', { class: 'muted' }, 'اللي تشيله القايمة بتختفي من عنده.')], () => ({ op: 'people', id: d.id, with: [...on.keys()] }));
  });

  // ===== الرسم =====
  const tick = safe(async (d, i) => { const done = !i.done, left = stepsLeft(i);
    if (done && left && !await uiConfirm(`لسه فيه ${left === 1 ? 'مهمة فرعية واحدة' : left + ' مهام فرعية'} ماتعلّمتش.`, { title: 'تقفل البند كله؟', ok: 'اقفله' })) return draw();
    await act({ op: 'tick', id: d.id, item: i.id, done }); undoToast(done ? `«${i.text}» خلص` : `«${i.text}» رجع مفتوح`, () => act({ op: 'tick', id: d.id, item: i.id, done: !done })); });
  const itemRow = (d, i) => {
    const key = d.id + i.id, on = opened.has(key) && !i.done, S = i.steps || [];
    const words = h('span', { class: 'td-text' }, i.text, h('small', { class: 'muted' }, [i.done ? (i.doneBy ? `✓ ${i.doneBy === me ? 'إنت' : d.names?.[i.doneBy] || i.doneBy}` : '') : dueText(i.due), S.length ? `${S.length - stepsLeft(i)} من ${S.length}` : ''].filter(Boolean).map(x => ' · ' + x).join('')));
    const under = !i.done && (S.length || on) ? h('div', { class: 'td-under' }, taskSteps(store, { steps: S }, { me: null, add: on, save: async (op, s) => {
      const r = await act({ op: 'step', id: d.id, item: i.id, ...(op === 'add' ? { add: s } : { step: s.id, ...(op === 'drop' ? { drop: true } : { done: op === 'on' }) }) });
      return r.doc.items.find(x => x.id === i.id)?.steps || []; } }),
      on ? h('div', { class: 'td-opts td-place' }, h('label', { class: 'td-due' }, '📅 الميعاد', h('input', { type: 'date', value: i.due || '', onchange: safe(e => act({ op: 'due', id: d.id, item: i.id, due: e.target.value })) })),
        d.by === me || i.by === me ? h('button', { type: 'button', class: 'td-chip', onclick: safe(async () => { if (await uiConfirm(`تمسح «${i.text}» من القايمة عند الكل؟ مش هيرجع تاني.`, { ok: 'امسح', danger: true })) await act({ op: 'drop', id: d.id, item: i.id }); }) }, '🗑️ امسح البند') : null) : null) : null;
    return h('li', { class: 'td-item td-has' + (i.done ? ' done' : '') },
      h('button', { type: 'button', class: 'td-tick' + (i.done ? '' : ' only'), role: 'checkbox', 'aria-checked': String(!!i.done), 'aria-label': i.text, onclick: e => { e.currentTarget.disabled = true; tick(d, i); } }, h('span', { class: 'td-box' }, i.done ? '✓' : ''), i.done ? words : null),
      i.done ? null : h('button', { type: 'button', class: 'td-go', 'aria-expanded': String(on), onclick: () => { on ? opened.delete(key) : opened.add(key); draw(); } }, words, h('span', { class: 'td-arr td-more-b' }, on ? 'اقفل ▴' : 'فرعية ▾')), under);
  };
  // خانة الإضافة ثابتة لكل قايمة، فاللي بيتكتب مايضيعش لما حد تاني يعلّم في نفس الوقت
  const addForm = id => { if (forms.has(id)) return forms.get(id);
    const inp = h('input', { class: 'td-input', maxlength: TODO_MAX, placeholder: 'ضيف بند للكل…', 'aria-label': 'بند جديد في القايمة' }), due = h('input', { type: 'date', 'aria-label': 'ميعاد البند' });
    const f = h('form', { class: 'td-new', onsubmit: async e => { e.preventDefault(); const text = inp.value.trim(); if (!text || inp.disabled) return inp.focus();
      inp.disabled = true; try { await act({ op: 'add', id, text, due: due.value }); inp.value = ''; due.value = ''; } catch (x) { uiError(x.message); } inp.disabled = false; inp.focus(); } },
      h('div', { class: 'td-add' }, inp, h('button', { class: 'primary' }, 'ضيف')), h('div', { class: 'td-opts' }, h('label', { class: 'td-due' }, '📅', due)));
    forms.set(id, f); return f; };
  // مين فتح القايمة ومين لسه (اللي عملها معروف إنه شايفها)
  const seenLine = d => { const l = d.members.filter(e => e !== me && e !== d.by), n = e => d.names?.[e] || e, y = l.filter(e => d.seen?.[e]), no = l.filter(e => !d.seen?.[e]);
    return [y.length ? h('span', { class: 'st-seen' }, ` 👁️ شافها: ${y.map(n).join('، ')}`) : null, no.length ? h('span', { class: 'st-seen' }, ` ⏳ لسه ماشافهاش: ${no.map(n).join('، ')}`) : null]; };
  const told = new Set();
  const tell = () => { if (document.hidden) return; for (const d of lists) if (!d.seen?.[me] && !told.has(d.id)) { told.add(d.id); store.call('teamTask', { action: 'share', op: 'seen', id: d.id }).catch(e => console.warn('shared seen', e.message)); } };
  const listEl = d => {
    const n = d.items.length, k = d.items.filter(i => i.done).length, own = d.by === me;
    const leave = safe(async () => { if (await uiConfirm(`«${d.title}» هتختفي من عندك، وهتفضل عند الباقي.`, { title: 'تخرج من القايمة؟', ok: 'اخرج', danger: true })) await act({ op: 'leave', id: d.id }); });
    const del = safe(async () => { if (await uiConfirm(`«${d.title}» هتتمسح من عند الكل ومش هترجع تاني.`, { title: 'تمسح القايمة؟', ok: 'امسح', danger: true })) await act({ op: 'delete', id: d.id }); });
    return h('div', { class: 'st-list', 'data-id': d.id },
      h('div', { class: 'td-head' }, h('h4', {}, d.title), h('span', { class: 'td-count' }, n ? `${k} من ${n}` : '')),
      h('p', { class: 'muted small st-with' }, '👥 ', names(d, me).length ? 'مع ' + names(d, me).join('، ') : 'إنت بس دلوقتي', own ? '' : ` · عملها ${d.byName}`, seenLine(d)),
      h('div', { class: 'td-bar' }, h('i', { style: `width:${n ? Math.round(k / n * 100) : 0}%` })),
      h('ul', { class: 'st-items' }, [...d.items].sort((a, b) => !!a.done - !!b.done).map(i => itemRow(d, i))), addForm(d.id),
      h('div', { class: 'td-opts' }, own ? [chip('👥 غيّر الناس', false, () => editPeople(d)), chip('🗑️ امسح القايمة', false, del)] : chip('🚪 اخرج منها', false, leave)));
  };
  function draw() {
    waiting = false;
    const act0 = document.activeElement, keep = el.contains(act0) && [...forms.values()].some(f => f.contains(act0)) ? act0 : null;
    const fin = d => d.items.length && d.items.every(i => i.done), key = d => d.items.filter(i => !i.done && i.due).map(i => i.due).sort()[0] || '9999';
    const L = [...lists].sort((a, b) => key(a).localeCompare(key(b)) || String(b.updatedAt).localeCompare(String(a.updatedAt))), live = L.filter(d => !fin(d)), old = L.filter(fin), foldOpen = el.querySelector('.st-old')?.open;
    el.replaceChildren(...[h('div', { class: 'td-head' }, h('h3', {}, '👥 تودو مشترك'), h('button', { type: 'button', class: 'primary', onclick: create }, '＋ قايمة مشتركة')),
      L.length ? null : empty('قايمة مشتركة بينك وبين شخص أو أكتر، وكل واحد فيكم يقدر يعلّم على اللي خلص. اعمل قايمة جديدة، أو دوس 👥 جنب أي بند عندك.'),
      live.length ? h('div', { class: 'st-lists' }, live.map(listEl)) : null,
      old.length ? h('details', { class: 'td-fold st-old', open: foldOpen || null }, h('summary', {}, `✅ خلصت (${old.length})`), h('div', { class: 'st-lists' }, old.map(listEl))) : null].filter(Boolean));
    keep?.focus();
  }
  // بيكتب مهمة فرعية أو بيختار ميعاد دلوقتي: تعديل حد تاني بيستنى لحد ما يخلص
  const busy = () => { const a = document.activeElement; return el.contains(a) && a.tagName === 'INPUT' && ![...forms.values()].some(f => f.contains(a)); };
  el.addEventListener('focusout', () => setTimeout(() => { if (waiting && !busy()) draw(); }, 200));
  const stop = store.watchShared(me, l => {
    if (l === null) { el.hidden = true; return; } // القواعد لسه مانزلتش على السيرفر
    lists = l; el.hidden = false;
    busy() ? (waiting = true) : draw(); tell();
  });
  document.addEventListener('visibilitychange', tell);
  const bye = () => setTimeout(() => { if (el.isConnected) return; stop(); removeEventListener('hashchange', bye); document.removeEventListener('visibilitychange', tell); }, 1000);
  addEventListener('hashchange', bye);
  return { el, share };
}
