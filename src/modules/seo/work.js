// «🧹 شغل السيو»: بنود شغل جاية من مراجعة سيرش كونسول والـ AEO (الفهرسة، 404، الوسوم، المدونة).
// كل بند مستند في brands/<b>/m/seo/work/<id>: {group, title, detail, urls:[{u, label}], priority, order, status, note}
// اللي ليه دور غير «مشاهد» في القسم يعلّم البند خلص أو مش هيتعمل ويكتب ملاحظة. البنود بتتضاف من المراجعة (سكريبت أو المساعد).
import { h, empty } from '../../core/ui.js';

const ST = { open: ['مفتوح', 'gray'], done: ['خلص', 'green'], skip: ['مش هيتعمل', 'gray'] };
const PR = { high: '🔴 مهم', normal: '🟡 عادي', low: '⚪ مش مستعجل' };
const ui = { show: 'open' };

export async function workTab({ store, brand, role }) {
  const canEdit = role && role !== 'viewer';
  const wrap = h('div', { class: 'seo-work' });
  const draw = async () => {
    let items;
    try { items = await store.mdocs(brand.id, 'seo', 'work'); }
    catch (e) { wrap.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + e.message)); return; }
    if (!items.length) { wrap.replaceChildren(empty('مفيش بنود شغل سيو لسه.')); return; }
    const count = s => items.filter(i => (i.status || 'open') === s).length;
    const bar = h('div', { class: 'chips' }, [['open', `مفتوح (${count('open')})`], ['done', `خلص (${count('done')})`], ['skip', `مش هيتعمل (${count('skip')})`], ['all', 'الكل']]
      .map(([k, l]) => h('button', { class: k === ui.show ? 'on' : '', onclick: () => { ui.show = k; draw(); } }, l)));
    const list = items.filter(i => ui.show === 'all' || (i.status || 'open') === ui.show)
      .sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || String(a.title).localeCompare(String(b.title)));
    const groups = [...new Set(list.map(i => i.group || 'عام'))];
    wrap.replaceChildren(bar, ...(list.length ? groups.map(g => h('div', { class: 'card' }, h('h4', {}, g),
      list.filter(i => (i.group || 'عام') === g).map(i => item(i)))) : [empty('مفيش بنود هنا.')]));
  };
  const item = i => {
    const st = i.status || 'open';
    const note = h('textarea', { rows: 2, placeholder: 'ملاحظة (اللي اتعمل أو ليه مش هيتعمل)', value: i.note || '' });
    const save = async status => {
      try { await store.setMdoc(brand.id, 'seo', 'work', i.id, { status, note: note.value.trim().slice(0, 1000) }); await draw(); }
      catch (e) { alert(e.message); }
    };
    return h('details', { class: 'rules-group', open: st === 'open' && i.priority === 'high' },
      h('summary', {}, h('span', { class: 'pill ' + ST[st][1] }, ST[st][0]), ' ', PR[i.priority] || '', ' ', h('b', {}, i.title)),
      i.detail ? h('p', { style: 'white-space:pre-line' }, i.detail) : null,
      i.urls?.length ? h('ul', { class: 'small' }, i.urls.map(x => h('li', {}, h('a', { href: x.u, target: '_blank', rel: 'noopener' }, x.label || decodeURI(x.u))))) : null,
      i.note && st !== 'open' ? h('p', { class: 'muted small' }, '📝 ', i.note, i.by ? ` — ${i.by}` : '') : null,
      canEdit ? h('div', { class: 'row' }, note,
        st === 'open'
          ? [h('button', { class: 'btn', onclick: () => save('done') }, '✅ خلصت'), h('button', { class: 'btn ghost', onclick: () => save('skip') }, 'مش هيتعمل')]
          : h('button', { class: 'btn ghost', onclick: () => save('open') }, '↩️ رجّعه مفتوح')) : null);
  };
  await draw();
  return wrap;
}
