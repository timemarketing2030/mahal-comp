// «طلبات المصنع»: داشبورد مستلم الطلبات. فوق الأرقام، وبعدها الطلبات (جديد، شغالين فيه، خلص)،
// و«المطلوب تصنيعه» بيجمع نفس المنتج من كل الطلبات في سطر، و«الخامات الناقصة» بتوصل لمدير النظام. من غير اسم العميل ولا أسعار. السيرفر functions/src/factory.js
import { h, empty } from '../core/ui.js';
import { uiChoice, uiConfirm, uiError, uiForm } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { picBox, itemOpts, ourName } from './order-items.js';
import { chIcon } from './channel-issue.js';
import { agoText, dayName, jobName, madeSheet } from './factory-send.js';
import { FAC_LABEL, isLate, needRows, riyadhDay } from '../shared/factory-model.js';

const pieces = l => l.reduce((n, i) => n + i.qty, 0);
const kinds = n => n === 1 ? 'قطعة واحدة' : n === 2 ? 'قطعتين' : n <= 10 ? `${n} قطع` : `${n} قطعة`;
const orders = n => n === 1 ? 'طلب واحد' : n === 2 ? 'طلبين' : n <= 10 ? `${n} طلبات` : `${n} طلب`;
const addDays = n => riyadhDay(Date.now() + n * 864e5);

export async function render({ store, brand, role }) {
  const can = role !== 'viewer', root = h('div', { class: 'pk fc' });
  const call = (action, x = {}) => store.call('factory', { brandId: brand.id, action, ...x });
  let mats = [], jobs = null, err = '', tab = 'orders', pics = null, picKey = '', busy = 0;
  const want = sessionStorage.getItem('mahal_tab'); if (want?.startsWith('factory:')) { sessionStorage.removeItem('mahal_tab'); tab = want.slice(8); }
  const load = async () => { try { const r = await call('list'); if (busy) return; jobs = r.jobs || []; mats = r.mats || []; err = ''; } catch (e) { err = e.message; } draw(); };
  const act = async (fn, undo = null) => { busy++; let ok = false; try { await fn(); ok = true; } catch (e) { uiError(e.message); } finally { busy--; } await load(); if (ok && undo) undoToast(undo[0], async () => { await undo[1](); await load(); }); };
  const picsOf = () => { const k = jobs.filter(j => j.open).map(j => j.id).join(); if (!pics || k !== picKey) { picKey = k; pics = call('images').then(r => r.images || {}, () => { setTimeout(() => { pics = null; }, 55000); return {}; }); } return pics; };
  const pic = (id, j, i) => picBox(picsOf().then(m => [i.ourImg, ...(m[id]?.[j.items.indexOf(i)] || [])].filter(Boolean)), i.name);

  async function start(j) {
    const due = await uiChoice(`هتخلّص ${jobName(j)} إمتى؟\nالميعاد بيظهر للمحل.`, [['النهارده', addDays(0)], ['بكرة', addDays(1)], ['بعد يومين', addDays(2)], ['بعد 4 أيام', addDays(4)], ['لسه مش عارف', '']].map(([label, value]) => ({ label, value: { due: value }, note: value ? dayName(value) : 'تقدر تحدده بعدين' })));
    if (due) await act(() => call('start', { id: j.id, ...due }), [`▶️ بدأت في ${jobName(j)}`, () => call('start', { id: j.id, on: false })]);
  }
  async function ready(j) {
    const left = j.items.filter(i => !i.done);
    if (left.length && left.length < j.items.length && !await uiConfirm(`خلصت ${jobName(j)} كله؟\nلسه ماعلّمتش على:\n${left.map(i => `• ${i.name} × ${i.qty}`).join('\n')}`, { ok: 'أيوه، خلص كله', tone: 'warn' })) return;
    await act(() => call('ready', { id: j.id }), [j.stock ? '✅ خلص، ومسؤول المخزون اتبلّغ' : `✅ ${jobName(j)} خلص ورجع للمحل يجهّزه`, () => call('ready', { id: j.id, on: false })]);
  }

  const card = j => { const work = ['new', 'making'].includes(j.status) && !j.cancelled, live = can && work, late = isLate(j), n = j.items.filter(i => i.done).length;
    return h('div', { class: 'card pk-card fc-card' + (late ? ' late' : '') },
      h('div', { class: 'pk-head' }, h('div', {}, h('strong', { class: 'pk-title' }, jobName(j)), h('div', { class: 'small muted' }, [`من ${j.byName}`, agoText(j.at), kinds(pieces(j.items)), n && work ? `خلص ${n} من ${j.items.length}` : ''].filter(Boolean).join(' · '))),
        j.stock ? null : h('span', { class: 'small' }, chIcon(j.channel))),
      j.cancelled ? h('div', { class: 'fc-strip bad' }, h('b', {}, '⛔ الطلب ده اتلغى في المتجر. وقّف الشغل عليه.')) : null,
      late ? h('div', { class: 'fc-strip bad' }, h('b', {}, j.due ? `⏰ ميعاده فات (${dayName(j.due)})` : '⏰ عدّى عليه أكتر من يومين من غير ميعاد')) : null,
      j.note ? h('div', { class: 'pk-note' }, '📝 ' + j.note) : null,
      h('div', {}, j.items.map(i => h(live ? 'label' : 'div', { class: 'pk-item fc-item' + (i.done ? ' done' : '') },
        live ? h('input', { type: 'checkbox', checked: i.done, 'aria-label': `${i.name} خلص`, onchange: e => act(() => call('item', { id: j.id, k: i.k, on: e.target.checked })) }) : null,
        pic(j.id, j, i), h('span', { class: 'pk-n', dir: 'auto' }, i.name, ourName(i)), h('b', { class: 'pk-q' + (i.qty > 1 ? ' many' : '') }, h('small', {}, 'العدد'), i.qty), itemOpts(i)))),
      j.status === 'making' && can && !j.cancelled ? h('label', { class: 'fc-due small' }, '📅 هيخلص يوم ', h('input', { type: 'date', value: j.due, min: riyadhDay(), onchange: e => act(() => call('due', { id: j.id, due: e.target.value })) }), j.due ? h('span', { class: 'muted' }, dayName(j.due)) : null) : null,
      live ? h('div', { class: 'fc-acts' }, j.status === 'new' ? h('button', { class: 'pk-go fc-start', onclick: () => start(j) }, '▶️ ابدأ التصنيع') : null,
        h('button', { class: j.status === 'new' ? 'pk-btn' : 'pk-go', onclick: () => ready(j) }, j.stock ? '✅ خلص، بلّغ المخزون' : '✅ خلص، رجّعه للمحل')) : null,
      j.status === 'ready' ? h('div', { class: 'small' }, `خلص ${agoText(j.readyAt)}${j.readyBy ? ' · ' + j.readyBy : ''}. مستني المخزون يزوّده. `, can ? h('button', { class: 'link small', onclick: () => act(() => call('ready', { id: j.id, on: false })) }, '↩️ لسه ماخلصش') : null) : null); };
  const group = (label, l, note) => l.length ? h('section', { class: 'fc-sec' }, h('h3', {}, label, ' ', h('span', { class: 'ch-badge' }, l.length)), note ? h('div', { class: 'muted small' }, note) : null, h('div', { class: 'pk-live' }, l.map(card))) : null;

  function need() {
    const rows = needRows(jobs), byId = new Map(jobs.map(j => [j.id, j]));
    if (!rows.length) return empty('مفيش حاجة مطلوبة دلوقتي.');
    return h('div', { class: 'card' }, h('div', { class: 'muted small' }, `${kinds(pieces(rows))}${rows.some(r => r.refs.length) ? ` من ${orders(new Set(rows.flatMap(r => r.refs)).size)}` : ''}${rows.some(r => r.stock) ? `، منهم ${kinds(rows.reduce((n, r) => n + r.stock, 0))} للمخزون` : ''}. اللي علّمته «خلص» بيتشال من هنا.`),
      h('div', { class: 'fc-need' }, rows.map(r => { const j = byId.get(r.job), i = j.items.find(x => x.k === r.k);
        return h('div', { class: 'pk-item' }, pic(j.id, j, i), h('span', { class: 'pk-n', dir: 'auto' }, r.name, ourName(r), h('small', { class: 'muted fc-refs' }, `${[r.late && '⏰ فيه متأخر', r.refs.length && `${r.refs.length === 1 ? 'طلب' : orders(r.refs.length) + ':'} ${r.refs.slice(0, 5).join('، ')}${r.refs.length > 5 ? '…' : ''}`, r.stock && `للمخزون ${r.stock}`].filter(Boolean).join(' · ')}`)), h('b', { class: 'pk-q' + (r.qty > 1 ? ' many' : '') }, h('small', {}, 'المطلوب'), r.qty), itemOpts(r)); })));
  }
  const past = l => l.length ? h('div', { class: 'card' }, h('div', { class: 'muted small' }, 'آخر 30 يوم'), l.map(j => h('div', { class: 'pk-old' }, h('div', { class: 'pk-ref' }, '✅ ', h('b', {}, jobName(j)), h('span', { class: 'muted small' }, ` · ${kinds(pieces(j.items))} · خلص ${dayName(riyadhDay(Date.parse(j.readyAt)))}${j.gotBy ? ' · استلمه ' + j.gotBy : ''}`), can && j.status === 'ready' && Date.now() - Date.parse(j.readyAt) < 2 * 864e5 ? h('button', { class: 'link small', onclick: () => act(() => call('ready', { id: j.id, on: false })) }, '↩️ لسه ماخلصش') : null),
    h('div', { class: 'small' }, j.items.map(i => `${i.our || i.name} × ${i.qty}`).join('، '))))) : empty('لسه مفيش طلبات خلصت.');

  // ─── الخامات الناقصة: بتوصل لمدير النظام بإشعار ───
  async function newMat() {
    const f = (o = {}) => h('input', { type: 'text', autocomplete: 'off', ...o });
    const v = await uiForm('إيه الخامة الناقصة؟\nهتوصل للإدارة بإشعار.', { name: ['الخامة', f({ maxlength: 150, placeholder: 'زجاجات 50 مل، علب، زيت…' })], qty: ['الكمية المطلوبة', f({ maxlength: 60, placeholder: '200 زجاجة، 5 لتر…' })], urgent: ['محتاجها إمتى؟', h('select', {}, h('option', { value: '' }, 'عادي'), h('option', { value: '1' }, '⚡ مستعجل، الشغل واقف عليها'))], note: ['ملاحظة (اختياري)', f({ maxlength: 500 })] }, { ok: 'سجّلها وابعتها', check: x => x.name ? '' : 'اكتب اسم الخامة.' });
    if (!v) return; let id;
    await act(async () => { ({ id } = await call('matNew', { ...v, urgent: !!v.urgent })); }, [`🧴 «${v.name}» اتسجلت واتبعتت`, () => call('matSet', { id, status: 'gone' })]);
  }
  const setMat = (m, status, msg) => act(() => call('matSet', { id: m.id, status }), [msg, () => call('matSet', { id: m.id, status: m.status })]);
  const matCard = m => h('div', { class: 'card pk-card fc-card' + (m.urgent && m.status === 'new' ? ' late' : '') },
    h('div', { class: 'pk-head' }, h('div', {}, h('strong', { class: 'pk-title', dir: 'auto' }, m.name), m.qty ? h('div', {}, 'المطلوب: ', h('b', { dir: 'auto' }, m.qty)) : null), m.urgent && m.open ? h('span', { class: 'fc-late' }, '⚡ مستعجل') : null),
    m.note ? h('div', { class: 'pk-note' }, '📝 ' + m.note) : null,
    h('div', { class: 'small muted' }, m.status === 'came' ? `✅ وصلت ${agoText(m.cameAt)}` : [`سجّلها ${m.byName} ${agoText(m.at)}`, m.status === 'ordered' && `🛒 اتطلبت ${agoText(m.orderedAt)}${m.orderedBy ? ' · ' + m.orderedBy : ''}`].filter(Boolean).join(' · ')),
    can && m.open ? h('div', { class: 'fc-acts' }, m.status === 'new' ? h('button', { class: 'pk-go fc-start', onclick: () => setMat(m, 'ordered', `🛒 «${m.name}» اتطلبت`) }, '🛒 اتطلبت') : null, h('button', { class: m.status === 'new' ? 'pk-btn' : 'pk-go', onclick: () => setMat(m, 'came', `✅ «${m.name}» وصلت`) }, '✅ وصلت')) : m.status === 'came' && can ? h('button', { class: 'link small', onclick: () => act(() => call('matSet', { id: m.id, status: 'ordered' })) }, '↩️ لسه ماوصلتش') : null);
  function matsView() {
    const at = s => mats.filter(m => m.status === s).sort((a, b) => b.urgent - a.urgent), sec = (t, l) => l.length ? h('section', { class: 'fc-sec' }, h('h3', {}, t, ' ', h('span', { class: 'ch-badge' }, l.length)), h('div', { class: 'pk-live' }, l.map(matCard))) : null;
    return h('div', {}, can ? h('button', { class: 'pk-go', onclick: newMat }, '➕ سجّل خامة ناقصة') : null, sec('🧴 ناقصة', at('new')), sec('🛒 اتطلبت ومستنينها', at('ordered')), sec('✅ وصلت آخر 30 يوم', at('came')), mats.length ? null : empty('مفيش خامات ناقصة. لو زجاجات أو علب أو زيوت قربت تخلص سجّلها من هنا.'));
  }

  function draw() {
    if (!jobs) return root.replaceChildren(err ? empty('⚠️ ' + err) : empty('بيحمّل طلبات المصنع…'));
    const at = s => jobs.filter(j => j.open && j.status === s), work = [...at('new'), ...at('making')], old = jobs.filter(j => !j.open).sort((a, b) => String(b.readyAt).localeCompare(String(a.readyAt)));
    const kpi = (n, label, cls = '') => h('div', { class: 'kpi ' + cls }, h('b', {}, n), h('span', {}, label)), late = jobs.filter(j => isLate(j)).length, today = riyadhDay();
    const T = (id, label, n) => h('button', { class: tab === id ? 'on' : '', onclick: () => { tab = id; draw(); } }, label, n ? h('span', { class: 'ch-badge' }, n) : null);
    // الأقدم ميعادًا الأول، واللي من غير ميعاد بعده بالأقدم
    const byDue = l => [...l].sort((a, b) => isLate(b) - isLate(a) || (a.due || '9').localeCompare(b.due || '9') || String(a.at).localeCompare(String(b.at)));
    root.replaceChildren(...[err ? h('div', { class: 'pk-note' }, '⚠️ ' + err) : null,
      h('div', { class: 'kpis fc-kpis' }, kpi(at('new').length, 'جديد'), kpi(at('making').length, FAC_LABEL), kpi(late, 'متأخر', late ? 'fc-bad' : ''), kpi(jobs.filter(j => j.readyAt && riyadhDay(Date.parse(j.readyAt)) === today).length, 'خلص النهارده')),
      h('div', { class: 'tabs' }, T('orders', '📋 الطلبات', work.length), T('need', '🧮 المطلوب تصنيعه', needRows(jobs).length), T('mats', '🧴 الخامات الناقصة', mats.filter(m => m.open).length), T('past', '✅ خلص')),
      ...(tab === 'need' ? [need()] : tab === 'mats' ? [matsView()] : tab === 'past' ? [past(old)] : [group('📨 جديد', byDue(at('new'))), group(`🏭 ${FAC_LABEL}`, byDue(at('making'))), group('✅ خلص ومستني المخزون', at('ready')),
        work.length || at('ready').length ? null : empty('مفيش طلبات في المصنع دلوقتي. أول ما المحل يبعت طلب هيظهر هنا ويوصلك إشعار.'),
        can ? h('button', { class: 'link small fc-made', onclick: () => madeSheet({ store, brand, reload: load }) }, '⚙️ الأقسام اللي بنصنعها') : null])].filter(Boolean));
  }
  draw(); await load();
  const timer = setInterval(() => { if (!root.isConnected) return clearInterval(timer); if (!document.hidden && !busy && !document.querySelector('dialog[open]') && !root.contains(document.activeElement?.closest?.('input[type=date]'))) load(); }, 60000);
  return root;
}
