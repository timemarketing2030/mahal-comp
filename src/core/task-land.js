// «📍 ينزل فين؟»: الشغل المعتمد بينزل في مكانه (المكتبة، صور منتج، طلب منتج، قطعة استوديو). القواعد في functions/src/task-land.js، والتنفيذ من taskFile land.
import { h, safeHref } from './ui.js';
import { uiChoice, uiError, uiSheet } from './dialog.js';
import { undoToast } from './undo.js';
import { approveToast } from './task-undo.js';
import { PLACES, canLand, placeBlock } from '../shared/task-land.js';

const own = text => h('b', { class: 'no-dialect', dir: 'auto' }, text);
const NOTE = { library: 'الملفات تظهر في مكتبة الاستوديو، ومنها نسخة على الدرايف', site: 'قسم بنرات المتجر في المكتبة، بمقاس الكمبيوتر والموبايل', product: 'الصور تتضاف للمنتج أو تبدّل صوره', newProduct: 'يفتح طلب في إضافة المنتجات ومعاه الملفات', piece: 'الملفات تتربط بفيديو أو بوست في الخطة' };
const land = (store, id, more) => store.call('taskFile', { action: 'land', id, ...more });
const nameOf = p => [`${PLACES[p.kind].icon} ${PLACES[p.kind].name}`, p.label ? [': ', own(p.label)] : null];
const said = p => `📍 نزل في ${PLACES[p.kind].name}${p.label ? `: ${p.label}` : ''}`;

// اختيار منتج أو قطعة من قايمة بالبحث
async function pickOne(store, t, kind, cur) {
  let list; try { list = (await land(store, t.id, { list: kind })).list; } catch (e) { uiError(e.message); return null; }
  if (!list.length) { uiError(kind === 'product' ? 'لسه مفيش منتجات في البراند ده.' : 'مفيش قطع مفتوحة في الاستوديو دلوقتي.'); return null; }
  let sel = cur?.kind === kind && list.some(x => x.id === cur.id) ? cur.id : '', mode = cur?.mode || 'add';
  const q = h('input', { class: 'mdlg-in', type: 'search', placeholder: 'دوّر بالاسم أو الكود', 'aria-label': 'دوّر بالاسم أو الكود', dir: 'auto' }), ul = h('div', { class: 'ld-list', role: 'radiogroup' }), ways = h('div', { class: 'ld-ways' });
  const draw = () => {
    const w = q.value.trim().toLowerCase(), l = list.filter(x => !w || [x.sku, x.name, x.id].join(' ').toLowerCase().includes(w)).sort((a, b) => (b.id === sel) - (a.id === sel)).slice(0, 40), on = list.find(x => x.id === sel);
    ul.replaceChildren(...(l.length ? l.map(x => h('button', { type: 'button', role: 'radio', 'aria-checked': String(x.id === sel), class: 'ld-row', onclick: () => { sel = x.id; draw(); } }, h('b', { class: 'no-dialect', dir: 'auto' }, x.name || x.id), h('small', { class: 'muted' }, h('span', { dir: 'ltr' }, x.sku || (x.name ? x.id : '')), kind === 'product' ? ` · ${x.n ? `${x.n} صورة` : 'من غير صور'}` : ''))) : [h('p', { class: 'muted small' }, 'مفيش حاجة بالاسم ده.')]));
    ways.replaceChildren(...(kind === 'product' && on?.n ? [['add', 'زوّد على الصور الموجودة'], ['swap', 'بدّل الصور القديمة كلها']].map(([k, l]) => h('label', {}, h('input', { type: 'radio', name: 'ldway', checked: mode === k, onchange: () => { mode = k; } }), ' ', l)) : []));
  };
  q.addEventListener('input', draw); draw();
  return uiSheet(kind === 'product' ? 'أنهي منتج؟' : 'أنهي قطعة؟', { ok: 'اختاره', field: h('div', { class: 'ld' }, q, ul, ways), onOk: () => (sel ? { value: { kind, id: sel, ...(kind === 'product' ? { mode: list.find(x => x.id === sel).n ? mode : 'add' } : {}) } } : { error: 'اختار من القايمة.' }) });
}
// بيرجّع المكان، أو null لو قفل من غير ما يختار
async function choose(store, t, { kinds, place = null }, why) {
  const first = place?.kind, order = [...kinds].sort((a, b) => (b === first) - (a === first));
  const k = await uiChoice(why, [...order.map(x => ({ value: x, label: `${PLACES[x].icon} ${PLACES[x].name}${x === first ? ' (المقترح)' : ''}`, note: x === first && place.label ? place.label : NOTE[x] })), { value: 'none', label: '✔️ خلصت كده', note: 'الشغل ده مالوش مكان ينزل فيه' }], { title: 'الشغل ينزل فين؟', cancel: 'بعدين' });
  if (!k) return null;
  return k === 'product' || k === 'piece' ? pickOne(store, t, k, place) : { kind: k };
}
// نسخة الدرايف بعد النزول: السيرفر بينسخ لحد ما يخلص، ولو الصفحة اتقفلت بيكمّل لوحده
async function copy(store, id, l, after) {
  for (let i = 0; i < 12 && l?.drive?.state === 'todo'; i++) l = (await land(store, id, { drive: true })).landed;
  await after?.(); return l;
}
const copying = (store, t, l, after) => { if (l?.drive?.state === 'todo') copy(store, t.id, l, after).catch(e => console.warn('land drive', e.message)); };
function told(store, t, l, after) {
  if (l?.state === 'fail') uiError(`${l.error}\nالاعتماد اتسجل، والشغل لسه مانزلش في مكانه. جرّب تاني من كارت المهمة.`);
  else if (l?.state === 'done') undoToast(said(l), async () => { await land(store, t.id, { place: { kind: 'none' } }); await after?.(); });
}
// بعد «👍 اعتمد» من أي شاشة: شريط التراجع، وبعده الشغل ينزل في مكانه (ولو مش واضح يسأل مرة)
export async function approved(store, t, after, r) {
  approveToast(store, t, after);
  if (!r?.land) return;
  try {
    let x = await land(store, t.id);
    if (x.ask) { const p = await choose(store, t, x, 'الشغل اتعتمد. فاضل بس نحطه في مكانه.'); if (!p) return after?.(); x = await land(store, t.id, { place: p }); }
    await after?.(); told(store, t, x.landed, after); copying(store, t, x.landed, after);
  } catch (e) { await after?.(); uiError(`${e.message}\nالاعتماد نفسه حالته ظاهرة في كارت المهمة.`); }
}

// اللينك اللي بيفتح المكان نفسه
function go(l, t) {
  const b = t.brandId, set = (k, v) => sessionStorage.setItem(k, v);
  if (l.kind === 'site') return { href: `#/${b}/content`, run: () => { set('mahal_tab', 'content:content-media'); set('mahal_lib', JSON.stringify({ sec: 'site', open: t.id })); } };
  if (l.kind === 'library' || l.kind === 'piece') return { href: `#/${b}/content`, run: () => { if (l.kind === 'library') { set('mahal_tab', 'content:content-media'); } } };
  return { href: `#/${b}/products`, run: () => { if (l.kind === 'newProduct') { set('mahal_tab', 'journey:reqs'); set('mahal_jopen', JSON.stringify({ code: l.id, kind: 'req' })); } } };
}
// سطر المكان في كارت المهمة. sees(module): اللي فاتح الكارت ليه دور في القسم ده؟
export function landBox(store, t, { me, boss = false, ro = false, after, close, sees = () => true }) {
  if (!canLand(t) || (!t.done && !t.land)) return null;
  const l = t.landed, can = !ro && !placeBlock(t, me, boss), box = h('div', { class: 'ld-box' + (l?.state === 'done' ? ' ok' : ['fail', 'ask', 'todo'].includes(l?.state) ? ' warn' : ''), role: 'status' });
  if (!l && !can && !t.land) return null;
  const btn = (label, run, cls = 'btn') => h('button', { type: 'button', class: cls, onclick: async e => { const b = e.currentTarget; b.disabled = true; try { await run(); } catch (x) { uiError(x.message); } b.disabled = false; } }, label);
  const put = async place => { const w = document.createTextNode('⏳ الشغل بينزل في مكانه…'); if (t.approvedAt) box.replaceChildren(w); let r; try { r = await land(store, t.id, place ? { place } : {}); } catch (e) { await after?.(); throw e; } if (r.ask) { const p = await choose(store, t, r, 'اختار المكان المناسب للشغل ده.'); if (!p) return after?.(); r = await land(store, t.id, { place: p }); } await after?.(); told(store, t, r.landed, after); copying(store, t, r.landed, after); };
  const change = async () => { const pl = await land(store, t.id, { look: true }); if (!pl.kinds.length) return uiError('مفيش قسم متاح للمهمة دي ينزل فيه الشغل ده.'); const p = await choose(store, t, { ...pl, place: l?.kind ? l : pl.place }, t.approvedAt ? 'لو كان نازل في مكان تاني هيتشال منه.' : 'هينزل فيه لوحده أول ما الشغل يتعتمد نهائي.'); if (p) await put(p); };
  const show = (text, ...acts) => box.replaceChildren(h('div', {}, text), h('div', { class: 'chips' }, acts.filter(Boolean)));
  const driveLine = d => h('div', { class: 'ld-drive' }, h('div', {}, d.state === 'done' ? '☁️ ومنه نسخة على الدرايف' : d.error && d.state !== 'busy' ? ['⚠️ النسخة لسه ماوصلتش الدرايف', h('div', { class: 'small' }, d.error)] : `☁️ بيتنسخ على الدرايف… ${d.n || 0} من ${d.of}`),
    d.state === 'done' && d.url ? h('a', { class: 'btn', href: safeHref(d.url), target: '_blank', rel: 'noopener' }, '📁 افتح الدرايف') : can && d.error && d.state !== 'busy' ? btn('انسخه تاني', async () => { const x = (await land(store, t.id, { drive: true })).landed; await copy(store, t.id, x, after); if (x?.drive?.error) uiError(x.drive.error); }, 'primary') : null);
  if (l?.state === 'done') { const g = go(l, t); show(['📍 نزل في ', nameOf(l), l.n > 1 ? ` · ${l.n} ملفات` : ''], sees(PLACES[l.kind].mod) ? h('a', { class: 'btn', href: g.href, onclick: () => { g.run(); close?.(); } }, 'افتحه') : null, can ? btn('غيّر المكان', change) : null); if (l.drive) box.append(driveLine(l.drive)); }
  else if (l?.state === 'busy') show('⏳ الشغل بينزل في مكانه…');
  else if (l?.state === 'fail') show(['⚠️ مانزلش في ', nameOf(l), h('div', { class: 'small' }, l.error)], can ? btn('جرّب تاني', () => put({ kind: l.kind, id: l.id, mode: l.mode }), 'primary') : null, can ? btn('غيّر المكان', change) : null);
  else if (l?.state === 'none') show('✔️ خلصت من غير مكان تنزل فيه', can ? btn('نزّله في مكان', change) : null);
  else if (t.approvedAt) { if (!can) return null; show(l ? '📍 الشغل معتمد ولسه مانزلش في مكانه' : '📍 عايز الشغل ده ينزل في مكان؟', btn(l ? 'نزّله دلوقتي' : 'اختار المكان', l ? () => put() : change, l ? 'primary' : 'btn')); }
  else { // قبل الاعتماد: المكان المتوقع
    const line = p => show(p?.kind === 'none' ? '📍 بعد الاعتماد مش هينزل في مكان' : p?.sure !== false && p?.kind ? ['📍 بعد الاعتماد النهائي هينزل في ', nameOf(p), p.kind === 'library' || p.kind === 'site' ? '، ومنها نسخة على الدرايف' : null] : '📍 هتتسأل ينزل فين بعد الاعتماد النهائي', can ? btn('غيّره', change) : null);
    if (t.land) line(t.land);
    else { box.hidden = true; land(store, t.id, { look: true }).then(x => { if (!x.kinds.length) return; box.hidden = false; if (!x.place && !x.ask) return; if (x.sure) return line(x.place); if (x.ask) return line({ sure: false }); box.hidden = true; }).catch(e => console.warn('land look', e.message)); }
  }
  return box;
}
