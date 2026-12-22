// «🎯 يترفع فين؟»: المنتج اللي خلص رحلته بيتحدد يترفع على أنهي منصات (targets.<منصة> = نعم/لا في المنتج نفسه).
// المتجر الأساسي بياخده على طول («مستني الرفع»)، وأي منصة تانية بيعدّي على رحلتها القصيرة («🧩 تجهيز») الأول.
import { h, empty } from '../../core/ui.js';
import { uiConfirm } from '../../core/dialog.js';
import { CONNECTORS } from '../../connectors/index.js';
import * as P from './model.js';

const toast = msg => { const t = h('div', { class: 'ff-toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3500); };
// اللي لسه ماتحددش: خلص الرحلة ومالوش اختيار، أو اتربطت منصة جديدة بعد اختياره (ولو البراند على منصة واحدة مفيش حاجة تتختار)
export const undecided = (items, live) => live.length < 2 ? [] : (items || []).filter(i => !i.deleted && live.some(c => i.targets?.[c] == null) && ['ready', 'live'].includes(i.status));

export function targetsView(env) {
  const { state, live, brand, save, store } = env;
  const list = undecided(state.items, live).sort((a, b) => String(a.sku).localeCompare(String(b.sku), 'en', { numeric: true }));
  if (!list.length) return empty('كل اللي خلص رحلته متحدد يترفع فين 👌 تقدر تغيّر اختيار أي منتج من الكتالوج ← ✏️ التفاصيل.');
  const optsOf = c => state.settings?.channels?.[c] || {}, nm = c => `${CONNECTORS[c]?.icon || ''} ${CONNECTORS[c]?.name || c}`;
  // الموجود على المنصة فعلًا علامته ثابتة
  const on = Object.fromEntries(live.map(c => [c, new Set(P.match(list, (state.remote || []).filter(r => r.channel === c), c).rows.filter(r => r.remote).map(r => r.item.id))]));
  const isOn = (it, c) => on[c].has(it.id) || !!it.links?.[c]?.ref || !!it.listed?.[c];
  const pick = new Map(list.map(it => [it.id, Object.fromEntries(live.map(c => [c, isOn(it, c) || (it.targets?.[c] ?? P.wantsOn(it, c, brand, optsOf(c)))]))]));
  const saveAll = async (its, btn) => {
    btn.disabled = true; let n = 0;
    try { for (const it of its) { const t = { ...pick.get(it.id) }; await save({ ...it, targets: t }); it.targets = t; n++; } } catch (e) { toast('⚠️ ' + e.message); }
    if (n) { store.log('products', n === 1 ? `حدد منصات ${its[0].sku}` : `حدد منصات ${n} منتج`, { brandId: brand.id }); toast(`✅ ${n} منتج راحوا لمنصاتهم`); }
    env.redraw(false);
  };
  const body = h('tbody');
  const draw = () => body.replaceChildren(...list.map(it => h('tr', {},
    h('td', {}, h('b', { dir: 'ltr' }, it.sku), h('div', { class: 'small' }, it.name || '')),
    live.map(c => h('td', { class: 'c', style: 'text-align:center' }, isOn(it, c) ? h('span', { class: 'small muted' }, '✓ عليها')
      : h('input', { type: 'checkbox', 'aria-label': `${it.sku} ${CONNECTORS[c]?.name || c}`, checked: pick.get(it.id)[c], onchange: e => { pick.get(it.id)[c] = e.target.checked; } }))),
    h('td', {}, h('button', { class: 'btn small', onclick: e => saveAll([it], e.target) }, '✓ تمام')))));
  draw();
  return h('div', {},
    h('p', { class: 'muted small' }, 'علّم كل منتج يترفع على أنهي منصات. بعد «تمام» بيروح لـ«المنتجات» جوه كل منصة اخترتها، ومفيش حاجة بتترفع من هنا.'),
    h('div', { class: 'bar' }, h('button', { class: 'primary', onclick: async e => { if (await uiConfirm(`تحفظ اختيارات الـ ${list.length} منتج زي ما هي معلّمة؟`, { ok: 'احفظ الكل' })) saveAll(list, e.target); } }, `✓ تمام للكل (${list.length})`)),
    h('div', { class: 'table-wrap' }, h('table', { class: 'board' },
      h('thead', {}, h('tr', {}, h('th', {}, 'المنتج'), live.map(c => h('th', { class: 'c', style: 'text-align:center' }, nm(c), h('div', { class: 'small muted' }, P.isPrimary(c, optsOf(c)) ? 'على طول' : 'رحلة قصيرة'),
        h('button', { class: 'link small', onclick: () => { const all = list.every(it => isOn(it, c) || pick.get(it.id)[c]); list.forEach(it => { if (!isOn(it, c)) pick.get(it.id)[c] = !all; }); draw(); } }, 'علّم / شيل الكل'))), h('th', {}, ''))),
      body)));
}

// ─────────── حالة كل منتج على كل منصة (في «رحلة المنتج») ───────────
export const STATE = { up: ['🟢', 'مرفوع'], edit: ['✏️', 'فيه تعديل مارفعش'], diff: ['↔️', 'مرفوع وفيه فرق عن الكتالوج'], wait: ['⏳', 'مستني الرفع'], prep: ['🧩', 'محتاج تجهيز'], hidden: ['🙈', 'مخفي هناك'], '': ['➖', 'مش متحدد ليها'] };
// Map: منتج ← { منصة: { s, fields } }
export function statesOf(env, items) {
  const out = new Map(items.map(i => [i.id, {}]));
  for (const c of env.seen || []) {
    const opts = { ...(env.state.settings?.channels?.[c] || {}), brandName: env.brand.name };
    for (const r of P.match(items, (env.state.remote || []).filter(x => x.channel === c), c, opts).rows) out.get(r.item.id)[c] = P.channelState(r, c, env.brand, opts);
  }
  return out;
}
export const stateMarks = (env, st) => h('div', { class: 'small', style: 'display:flex;flex-wrap:wrap;gap:2px 8px' }, (env.seen || []).map(c => { const x = st?.[c] || { s: '' }, [icon, label] = STATE[x.s];
  return h('span', { title: `${CONNECTORS[c]?.name || c}: ${label}${x.fields ? ' (' + x.fields.map(f => ({ name: 'الاسم', description: 'الوصف', images: 'الصور', price: 'السعر' })[f] || f).join('، ') + ')' : ''}` }, `${CONNECTORS[c]?.name || c} ${icon}`); }));
