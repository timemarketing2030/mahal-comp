// الإدارة ← قوايم الشغل: بنود كل دور (على كل البراندات) وبنود زيادة لشخص بعينه. بتتحفظ في workspace.routines.
import { h, card } from '../core/ui.js';
import { uiConfirm, uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { TODO_ROLES, TODO_MAX, parseRoutines, roleItems, personItems, todoKeys } from '../core/todo-model.js';

// only = براند واحد (من «إدارة البراند ← الفريق»): البنود الزيادة لناس البراند ده. من غيره = بنود كل دور
export async function routinesView({ store, only = null }) {
  const [ws, members, brands] = await Promise.all([store.workspace(), store.members(), store.brands()]);
  let R = parseRoutines(ws?.routines);
  const live = only ? [only] : brands.filter(b => !b.archived), box = h('div', { class: 'td-admin' }), openSet = new Set();
  const save = async (next, what) => { const old = R; R = next; try { await store.saveWorkspace({ routines: JSON.stringify(next) }, what); draw(); } catch (e) { R = old; draw(); uiError(e.message); throw e; } };
  const write = (kind, key, list, what) => {
    const next = { roles: { ...R.roles }, people: { ...R.people } };
    if (list === null || (kind === 'people' && !list.length)) delete next[kind][key]; else next[kind][key] = list;
    return save(next, what);
  };
  // قايمة بنود بتتعدّل: النص بيتحفظ لما تسيب الخانة
  function editor(kind, key, items, label, bOpts) {
    const change = (i, patch) => write(kind, key, items.map(x => x.id === i.id ? { ...x, ...patch } : x), `قوايم الشغل: عدّل بند في «${label}»`).catch(() => {});
    const every = (v, on) => h('select', { 'aria-label': 'كل قد إيه', onchange: on }, [['day', 'كل يوم'], ['week', 'كل أسبوع']].map(([k, l]) => h('option', { value: k, selected: v === k }, l)));
    const brandSel = (v, on) => h('select', { 'aria-label': 'البراند', onchange: on }, bOpts.map(b => h('option', { value: b.id, selected: v === b.id }, b.name)));
    const rows = items.filter(i => kind !== 'people' || i.brand === only.id).map(i => h('li', { class: 'td-edit' },
      h('input', { value: i.text, maxlength: TODO_MAX, 'aria-label': 'نص البند', onchange: e => { const t = e.target.value.trim(); if (!t) { e.target.value = i.text; return; } change(i, { text: t }); } }),
      every(i.every, e => change(i, { every: e.target.value })), bOpts?.length > 1 ? brandSel(i.brand, e => change(i, { brand: e.target.value })) : null,
      h('button', { type: 'button', class: 'td-del', title: 'شيل البند', 'aria-label': 'شيل ' + i.text, onclick: async () => {
        const before = R;
        try { await write(kind, key, items.filter(x => x.id !== i.id), `قوايم الشغل: شال «${i.text}» من «${label}»`); undoToast(`«${i.text}» اتشال`, () => save(before, `قوايم الشغل: رجّع «${i.text}»`)); } catch { }
      } }, '✕'),
      i.src ? h('small', { class: 'muted' }, 'بيتعلّم لوحده لما الشغل اللي عنده يوصل صفر') : null));
    const t = h('input', { maxlength: TODO_MAX, placeholder: 'بند جديد…', 'aria-label': 'بند جديد' }); let ev = 'day', br = bOpts?.[0]?.id;
    const add = h('form', { class: 'td-edit', onsubmit: e => { e.preventDefault(); const text = t.value.trim(); if (!text) return t.focus();
      write(kind, key, [...items, { id: 'x' + Date.now().toString(36), text, every: ev, ...(bOpts ? { brand: br } : {}) }], `قوايم الشغل: زوّد «${text}» في «${label}»`).catch(() => {}); } },
      t, every(ev, e => { ev = e.target.value; }), bOpts?.length > 1 ? brandSel(br, e => { br = e.target.value; }) : null, h('button', { class: 'btn small' }, '＋ ضيف'));
    return h('div', {}, h('ul', { class: 'td-edits' }, rows), add);
  }
  const fold = (id, head, body) => h('details', { class: 'td-fold', open: openSet.has(id), ontoggle: e => { e.target.open ? openSet.add(id) : openSet.delete(id); } }, h('summary', {}, head), body());
  const has = key => members.filter(m => live.some(b => todoKeys(m, b).includes(key))).map(m => m.name || m.email);
  // بنود زيادة لشخص في البراند ده
  function drawPeople() {
    box.replaceChildren(...members.filter(m => (!m.isOwner || m.isAdmin) && (m.isAdmin || m.brands?.[only.id])).map(m => {
      const em = String(m.email).toLowerCase(), items = personItems(R, em), n = items.filter(i => i.brand === only.id).length;
      return fold('p:' + em, [h('b', {}, m.name || em), h('small', { class: 'muted' }, n ? ` · ${n} بند` : ' · مفيش زيادة')], () => editor('people', em, items, m.name || em, live)); }));
  }
  function draw() {
    if (only) return drawPeople();
    box.replaceChildren(
      card('✅ قوايم الشغل', h('p', { class: 'muted small' }, 'البنود دي بتظهر في «قايمة النهارده» عند كل واحد حسب دوره، في كل البراندات، وأي عضو جديد بياخدها لوحده. اليومي بيتجدد كل يوم والأسبوعي كل سبت بتوقيت الرياض.')),
      card('بنود كل دور', ...TODO_ROLES.map(([key, label]) => { const items = roleItems(R, key), who = has(key);
        return fold('r:' + key, [h('b', {}, label), h('small', { class: 'muted' }, ` · ${items.length} بند${who.length ? ' · ' + who.join('، ') : ''}`)], () => h('div', {}, editor('roles', key, items, label),
          R.roles[key] ? h('button', { type: 'button', class: 'link', onclick: async () => { if (await uiConfirm(`ترجّع بنود «${label}» للأصل؟ تعديلاتك عليها هتتشال.`, { ok: 'رجّعها للأصل', danger: true })) write('roles', key, null, `قوايم الشغل: رجّع «${label}» للأصل`).catch(() => {}); } }, 'رجّعها للأصل') : null)); })),
      h('p', { class: 'small muted' }, 'بنود زيادة لشخص معيّن: إدارة البراند ← الفريق.'));
  }
  draw();
  return box;
}
