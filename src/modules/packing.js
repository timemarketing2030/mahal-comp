// «تجهيز المحل»: شاشة المجهز. كل تجميعة اتبعتتله كارت واحد: الملفات فوق، والطلبات تحتها يعلّم على اللي جهز، وزرار يقفلها.
// الطلب اللي اتعلّم «جهز» بيخرج من القايمة لتاب «🚚 طلبات مشحونة» (فلتر بالمنصة، وبحث بتاريخ التجهيز أو رقم الطلب أو اسم العميل). كله من السيرفر (functions/src/packing.js) من غير أسعار.
import { h, empty } from '../core/ui.js';
import { uiConfirm, uiError, uiAlert } from '../core/dialog.js';
import { curSign } from '../core/currency.js';
import { CONNECTORS } from '../connectors/index.js';
import { undoToast } from '../core/undo.js';
import { picBox, itemOpts, ourName } from './order-items.js';
import { giftCard, pickupCard, toFile, saveFiles } from './fulfillment-files.js';
import { carrierOf } from '../shared/channel-issue-model.js';
import { rulesFor, chIcon } from './channel-issue.js';
import { pickupDesk } from './pickup-desk.js';
import { factorySide, madeTag } from './factory-send.js';

const ago = t => { if (!t) return ''; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'دلوقتي' : m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${Math.round(m / 60)} ساعة` : `من ${Math.round(m / 1440)} يوم`; };
const count = n => n === 1 ? 'طلب واحد' : n === 2 ? 'طلبين' : n <= 10 ? `${n} طلبات` : `${n} طلب`;

const pieces = n => n === 1 ? 'قطعة واحدة' : n === 2 ? 'قطعتين' : n <= 10 ? `${n} قطع` : `${n} قطعة`;
const fmt = (t, o) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { timeZone: 'Asia/Riyadh', ...o }).format(new Date(t));
// تاريخ التجميعة ورقمها من المعرّف نفسه (<قناة>-<يوم>-<ساعة> بتوقيت الرياض، شوف bundleId في bundles.js)، ولو شكله غير كده يبقى وقت الإرسال
export function bundleTitle(b) {
  const m = String(b.id).match(/-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/), t = m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00+03:00` : b.at;
  if (!t || Number.isNaN(Date.parse(t))) return { day: '', time: '', no: String(b.id) };
  return { day: fmt(t, { weekday: 'long', day: 'numeric', month: 'long' }), time: fmt(t, { hour: 'numeric', minute: '2-digit' }), no: String(b.id) };
}

// بحث «طلبات مشحونة»: بيرجّع كل تجميعة باللي اتجهز منها ومطابق (الأحدث تجهيزًا الأول). day = يوم التجهيز بتوقيت الرياض، ch = منصة واحدة
const ryDay = t => new Date(Date.parse(t) + 3 * 36e5).toISOString().slice(0, 10);
const plain = v => String(v || '').normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/^#/, '').trim().replace(/\s+/g, ' ').toLowerCase();
export function shippedOf(bundles, { q = '', day = '', ch = '' } = {}) {
  const w = plain(q), last = b => b.shipped.reduce((m, o) => (o.readyAt || '') > m ? o.readyAt : m, '');
  return (bundles || []).filter(b => !ch || b.channel === ch).map(b => ({ ...b, shipped: b.orders.map((o, k) => ({ ...o, k })).filter(o => (o.ready || b.status === 'done')
    && (!w || plain(o.ref).includes(w) || plain(o.customer).includes(w)) && (!day || (o.readyAt && ryDay(o.readyAt) === day))) }))
    .filter(b => b.shipped.length).sort((x, y) => last(y).localeCompare(last(x)));
}

// الطلبات جوه التجميعة مجموعات: الشحن، ثم الاستلام من الفرع لوحده، ثم الإهداءات لوحدها (استلام وإهداء مع بعض = استلام، ومعاه 🎁)
export const packGroups = orders => [['ship', '🚚 طلبات الشحن', o => !o.pickup && !o.gift], ['pickup', '🏬 استلام من الفرع', o => o.pickup], ['gift', '🎁 إهداءات', o => o.gift && !o.pickup]]
  .map(([id, label, is]) => ({ id, label, orders: orders.filter(is) })).filter(g => g.orders.length);

export const liteShipped = bundles => (bundles || []).map(b => ({ ...b, orders: b.orders.map(o => ({ ...o, readyAt: o.readyAt || (b.status === 'done' ? b.doneAt || null : null) })) }));

export async function render({ store, brand, role }) {
  const can = role !== 'viewer', root = h('div', { class: 'pk' });
  const call = (action, x = {}) => store.call('packing', { brandId: brand.id, action, ...x });
  let fac = { on: false, to: [], jobs: [] }, picks = [], list = null, err = '', tab = 'todo', first = true, ship = null, shipErr = '', days = 90, pending = 0;
  const find = { q: '', day: '', ch: '', n: 20 }, results = h('div', { class: 'pk-live' }), byCh = h('div', { class: 'tabs sub-tabs', role: 'group', 'aria-label': 'فلتر بالمنصة' });
  const load = async () => { try { const r = await call('list'); if (pending) return; list = r.bundles || []; picks = r.pickups || []; fac = r.factory || { on: false, to: [], jobs: [] }; err = ''; } catch (e) { err = e.message; } if (tab !== 'shipped' || !ship) draw(); };
  // السيرفر لسه من غير أكشن «shipped»: القايمة بتتبني من «list» (آخر 14 يوم)، وتجميعة اتقفلت مابتتفتحش من هناك
  let lite = false;
  const loadShip = async () => {
    try { const r = await call('shipped'); ship = r.bundles || []; days = r.days || days; shipErr = ''; lite = false; }
    catch (e) { try { ship = liteShipped((await call('list')).bundles); days = 14; shipErr = ''; lite = true; } catch { shipErr = e.message; } }
    if (tab === 'shipped') paint(); };

  // صور التجميعة بتتجاب مرة واحدة؛ لو وقعت بيفضل 📦 مكانها وتتجرب تاني بعد دقيقة
  const pics = new Map();
  const picsOf = b => { const k = b.id + ':' + b.orders.length;
    if (!pics.has(k)) pics.set(k, call('images', { id: b.id }).then(r => r || {}, () => { setTimeout(() => pics.delete(k), 55000); return {}; }));
    return pics.get(k); };

  // استلام من الفرع: كارت لوحده فوق التجميعات، والصور بتتجاب مرة لكل قايمة
  const pickFolds = {}; let pickPics = null, pickKey = '';
  const pickImages = () => { const k = picks.map(o => o.ref).join(); if (!pickPics || k !== pickKey) { pickKey = k; pickPics = call('pickupImages').then(r => r.images || {}, () => { setTimeout(() => { pickPics = null; }, 55000); return {}; }); } return pickPics; };
  async function pickFile(o, btn) {
    const t = btn.textContent; btn.disabled = true; btn.textContent = '⏳ بيحمّل…';
    try { const r = await call('pickupInvoice', { ref: o.ref }); if (!r.pdf) throw new Error((r.missing || []).join('\n') || 'سلة ماطلعتش الفاتورة'); saveFiles([toFile(r.pdf, `فاتورة ${o.ref}.pdf`, 'application/pdf')]); }
    catch (e) { uiError(e.message); } finally { btn.disabled = false; btn.textContent = t; }
  }
  // «🏭 ابعت للمصنع» وحالة اللي هناك (factory-send.js)
  const F = factorySide({ store, brand, can, info: () => fac, reload: () => load() });
  const desk = () => pickupDesk(picks, { can, factory: F, folds: pickFolds, images: pickImages, reload: load, act: (act, o, collected) => call('pickup', { act, ref: o.ref, collected }), extra: o => [F.sendBtn(o, ''), h('button', { class: 'pk-btn', onclick: e => pickFile(o, e.currentTarget) }, '🧾 الفاتورة')] });

  async function files(b, action, btn) {
    const t = btn.textContent; btn.disabled = true; btn.textContent = '⏳ بيحمّل…';
    try {
      const r = await call(action, { id: b.id });
      const fs = action === 'gifts' ? await Promise.all((r.gifts || []).map(giftCard)) : r.pdf ? [toFile(r.pdf, /\.pdf$/i.test(r.name || '') ? r.name : (r.name || 'ملف') + '.pdf', 'application/pdf')] : [];
      if (fs.length) saveFiles(fs);
      if (r.missing?.length || !fs.length) uiAlert((fs.length ? 'الملف نزل، بس فيه ناقص:' : 'الملف مش جاهز:') + '\n' + (r.missing || []).map(m => '• ' + m).join('\n'), { tone: 'warn' });
    } catch (e) { uiError(e.message); } finally { btn.disabled = false; btn.textContent = t; }
  }
  // كروت الاستلام من الفرع بتتعمل هنا من بيانات الطلب (مالهاش بوليصة على السيرفر)
  async function pickups(b, btn) {
    btn.disabled = true;
    try { saveFiles(await Promise.all(b.orders.filter(o => o.pickup).map(pickupCard))); } catch (e) { uiError(e.message); } finally { btn.disabled = false; }
  }
  // علامة «جهز» بتنقل الطلب لـ«طلبات مشحونة» على طول، ومعاها «تراجع»، ومن هناك فيه «رجّعه» في أي وقت
  async function tick(b, o, on, quiet = false) {
    o.ready = on; pending++; draw();
    let ok = false, r = null;
    try { r = await call('tick', { id: b.id, ref: o.ref, on }); ok = true; } catch (e) { o.ready = !on; uiError(e.message); } finally { pending--; }
    if (ok && on && r?.done) { b.status = 'done'; b.doneAt = new Date().toISOString(); }
    ship = null; draw();
    if (ok && !quiet) undoToast(on ? (r?.done ? `✅ الطلب ${o.ref} جهز، والتجميعة خلصت` : `✅ الطلب ${o.ref} راح لـ«طلبات مشحونة»`) : `الطلب ${o.ref} رجع للتجهيز`, async () => { await tick(b, o, !on, true); await load(); });
    if (ok && !on) await load();
  }
  // «رجّعه للتجهيز»: بينقله لخانة منصته عشان يشوف الطلب رجع قدامه. السيرفر لو ماردّش في نص دقيقة بنقوله بدل ما الزرار يفضل ساكت
  async function giveBack(b, o, btn) {
    const t = btn.textContent; btn.disabled = true; btn.textContent = '⏳ بيرجع…'; pending++;
    let timer, ok = false;
    try { await Promise.race([call('tick', { id: b.id, ref: o.ref, on: false }), new Promise((_, no) => { timer = setTimeout(() => no(new Error('السيرفر ماردّش، والطلب ممكن مايكونش رجع. راجع النت وجرّب تاني.')), 30000); })]); ok = true; }
    catch (e) { btn.disabled = false; btn.textContent = t; uiError(e.message); } finally { clearTimeout(timer); pending--; }
    if (!ok) return;
    o.ready = false; ship = null; tab = b.channel; await load();
    undoToast(`الطلب ${o.ref} رجع للتجهيز في خانة ${chan(b)}`, async () => { await tick(b, o, true, true); await load(); });
  }
  async function done(b, btn) {
    const held = b.orders.filter(o => !o.ready && o.factory), left = b.orders.filter(o => !o.ready && !o.factory);
    if (!await uiConfirm(held.length ? `جهزت الباقي (${count(left.length)})؟\nالتجميعة هتفضل مفتوحة، لأن فيها اللي لسه في المصنع:\n${held.map(o => '• ' + o.ref).join('\n')}` : left.length ? `فيه ${count(left.length)} لسه من غير علامة. تقفل التجميعة؟\n${left.map(o => '• ' + o.ref).join('\n')}` : `جهزت تجميعة ${title(b).day || title(b).no}؟ (${count(b.orders.length)})\nالتجميعة هتتقفل، و${b.byName || 'اللي بعتها'} هيوصله إشعار.`, { ok: left.length && !held.length ? 'اقفلها' : 'أيوه، جهزت', tone: left.length && !held.length ? 'warn' : 'ask' })) return;
    btn.disabled = true;
    try { await call('done', { id: b.id }); await load(); } catch (e) { btn.disabled = false; uiError(e.message); }
  }

  const fileRow = b => h('div', { class: 'pk-files' },
    (b.channel === 'salla' && b.orders.some(o => !o.pickup)) || b.orders.some(o => o.tracking) ? h('button', { class: 'pk-btn', onclick: e => files(b, 'labels', e.currentTarget) }, '🏷️ البوليصات') : null,
    b.channel === 'salla' || b.orders.some(o => o.invoice) ? h('button', { class: 'pk-btn', onclick: e => files(b, 'invoices', e.currentTarget) }, '🧾 الفواتير') : null,
    b.orders.some(o => o.pickup) ? h('button', { class: 'pk-btn', onclick: e => pickups(b, e.currentTarget) }, '🏬 استلام الفرع') : null,
    b.channel === 'salla' && b.orders.some(o => o.gift) ? h('button', { class: 'pk-btn', onclick: e => files(b, 'gifts', e.currentTarget) }, '🎁 الإهداءات') : null);
  // منتجات الطلب، ومحتوى البوكس لو التجميعة وصلت من غيره بييجي مع الصور
  const itemsBox = (b, o) => { const box = h('div'), fill = () => box.replaceChildren(...o.items.map((i, n) => h('div', { class: 'pk-item' }, picBox(picsOf(b).then(m => [i.ourImg, ...(m.images?.[o.ref]?.[n] || [])].filter(Boolean)), i.name), h('span', { class: 'pk-n' }, i.name, ourName(i), o.ready ? null : F.mark(i)), h('b', { class: 'pk-q' + (+i.qty > 1 ? ' many' : '') }, h('small', {}, 'العدد'), i.qty), itemOpts(i)))); fill();
    picsOf(b).then(m => { const it = m.items?.[o.ref]; if (it && JSON.stringify(it) !== JSON.stringify(o.items)) { o.items = it; fill(); } });
    return box; };
  const order = (b, o, live, k = b.orders.indexOf(o)) => h(live && !o.factory ? 'label' : 'div', { class: 'pk-order' + (live ? '' : ' on') + (live && o.factory ? ' fac' : '') },
    live && o.factory ? h('span', { class: 'fc-ic' }, '🏭') : live ? h('input', { type: 'checkbox', checked: o.ready, disabled: !can, 'aria-label': `طلب ${o.ref} جهز`, onchange: e => tick(b, o, e.target.checked) }) : h('span', {}, '✅'),
    h('div', {}, h('div', { class: 'pk-ref' }, h('b', {}, o.ref), o.gift ? ' 🎁' : '', o.pickup ? h('span', { class: 'pk-paid' + (o.paid ? '' : ' due') }, o.paid ? '✅ مدفوع' : '💵 غير مدفوع') : null, h('span', { class: 'muted small' }, [o.customer, o.city].filter(Boolean).map(x => ' · ' + x).join(''))),
      live ? null : h('div', { class: 'small' }, o.readyAt ? `اتجهز ${fmt(o.readyAt, { weekday: 'long', day: 'numeric', month: 'long' })} · ${fmt(o.readyAt, { hour: 'numeric', minute: '2-digit' })}${o.ready ? '' : ' (اتقفل مع التجميعة من غير علامة)'}` : 'اتجهز'),
      live ? madeTag(o) : null, itemsBox(b, o),
      o.pickup ? h('div', { class: 'pk-pick' + (o.paid ? '' : ' due') }, o.paid ? '🏬 استلام من الفرع' : `🏬 استلام من الفرع · حصّل ${o.due} ${curSign()}`) : null,
      o.courier || o.tracking ? h('div', { class: 'muted small' }, '🚚 ', [o.courier, o.tracking].filter(Boolean).join(' · ')) : null,
      live && o.factory ? F.strip(o) : null, live ? F.sendBtn(o, b.id) : null,
      !live && can && !(lite && b.status === 'done') ? h('button', { class: 'btn small pk-back', onclick: e => giveBack(b, b.orders[k], e.currentTarget) }, '↩️ رجّعه للتجهيز') : null));
  const grouped = (b, orders, row) => { const gs = packGroups(orders);
    return h('div', { class: 'pk-orders' }, gs.flatMap(g => [gs.length > 1 || g.id !== 'ship' ? h('div', { class: 'pk-group ' + g.id }, h('strong', {}, g.label), h('span', { class: 'small' }, count(g.orders.length))) : null, ...g.orders.map(row)])); };
  const title = bundleTitle, qty = b => b.orders.reduce((n, o) => n + o.items.reduce((s, i) => s + (+i.qty || 0), 0), 0);
  const chan = b => CONNECTORS[b.channel]?.name || b.channel;
  const headOf = (b, side, n) => h('div', { class: 'pk-head' }, h('div', {}, h('strong', { class: 'pk-title' }, `📦 تجميعة ${chan(b)}${title(b).day ? ' · ' + title(b).day : ''}`),
    h('div', { class: 'small' }, [title(b).time && `الساعة ${title(b).time}`, count(b.orders.length), pieces(qty(b)), n].filter(Boolean).join(' · ')),
    h('div', { class: 'muted small' }, 'رقم التجميعة: ', h('bdi', { dir: 'ltr' }, b.id))), side ? h('span', { class: 'muted small' }, side) : null);
  const liveCard = b => { const left = b.orders.filter(o => !o.ready), n = b.orders.length - left.length, held = left.filter(o => o.factory).length;
    return h('div', { class: 'card pk-card' },
      headOf(b, `اتبعتت ${b.byName ? 'من ' + b.byName + ' · ' : ''}${ago(b.at)}`, [n ? `جهز منها ${n}` : '', held ? `في المصنع ${held}` : ''].filter(Boolean).join(' · ')),
      b.note ? h('div', { class: 'pk-note' }, '📝 ' + b.note) : null,
      fileRow(b), F.allBtn(b), left.length ? grouped(b, left, o => order(b, o, true)) : h('div', { class: 'muted' }, 'كل طلباتها جهزت. اقفلها عشان تخرج من القايمة.'),
      held && held === left.length ? h('div', { class: 'muted small' }, 'الباقي في المصنع. أول ما تستلمه منه علّمه «جهز».') : can ? h('button', { class: 'pk-go', onclick: e => done(b, e.currentTarget) }, held ? `✅ جهزت الباقي (${left.length - held})` : !n ? '✅ جهزت كله' : left.length ? `✅ جهزت الباقي (${left.length})` : '✅ اقفل التجميعة') : null); };

  // التجميعة المشحونة مطوية على سطر العنوان وبتتفتح بالضغط؛ بحث رقم/اسم بيفتح اللي لقاه لوحده. محتواها وصورها بيتجابوا أول ما تتفتح
  const folds = new Map();
  function shipCard(b) {
    const body = h('div', { class: 'pk-body' }), arr = h('span', { class: 'pk-arr' }), some = b.shipped.length < b.orders.length;
    const head = h('button', { type: 'button', class: 'pk-fold', onclick: () => { folds.set(b.id, body.hidden); set(body.hidden); } },
      headOf(b, b.doneBy ? 'جهزها ' + b.doneBy : '', some ? `هنا منها ${b.shipped.length}` : ''), arr);
    const set = on => { if (on && !body.firstChild) body.append(fileRow(b), grouped(b, b.shipped, o => order(b, o, false, o.k)));
      body.hidden = !on; head.setAttribute('aria-expanded', String(on)); arr.textContent = on ? 'اقفل ▴' : 'افتح ▾'; };
    set(folds.get(b.id) ?? !!find.q.trim());
    return h('div', { class: 'card pk-card' }, head, body);
  }

  // نتيجة البحث بتترسم لوحدها عشان الكتابة في الخانة ماتتقطعش
  function paint() {
    byCh.hidden = !ship; if (!ship) return results.replaceChildren(empty(shipErr ? '⚠️ ' + shipErr : 'بيحمّل الطلبات المشحونة…'));
    // عدد كل منصة على قد البحث، والمنصة اللي ليها خانة تجهيز بتظهر حتى لو لسه مفيهاش مشحون
    const any = shippedOf(ship, { ...find, ch: '' }), n = c => any.reduce((s, b) => s + (!c || b.channel === c ? b.shipped.length : 0), 0), cs = [...new Set([...chansOf(), ...ship.map(b => b.channel)])];
    byCh.hidden = cs.length < 2; byCh.replaceChildren(...['', ...cs].map(c => h('button', { type: 'button', class: find.ch === c ? 'on' : '', 'aria-pressed': String(find.ch === c), onclick: () => { find.ch = c; find.n = 20; paint(); } }, `${c ? chIcon(c) : 'الكل'} (${n(c)})`)));
    const found = shippedOf(ship, find), total = found.reduce((n, b) => n + b.shipped.length, 0);
    results.replaceChildren(...(found.length ? [h('div', { class: 'muted small pk-wide' }, `${count(total)} · آخر ${days} يوم`),
      ...found.slice(0, find.n).map(shipCard),
      found.length > find.n ? h('button', { class: 'link pk-wide', onclick: () => { find.n += 20; paint(); } }, `اعرض أكتر (${found.length - find.n} تجميعة كمان)`) : ''] : [empty(find.q || find.day ? 'مفيش طلب مشحون بالبحث ده.' : `لسه مفيش طلبات ${find.ch ? chan({ channel: find.ch }) + ' ' : ''}مشحونة.`)]));
  }
  const dayIn = h('input', { type: 'date', 'aria-label': 'تاريخ التجهيز', onchange: e => { find.day = e.target.value; find.n = 20; paint(); } });
  const qIn = h('input', { type: 'search', placeholder: 'رقم الطلب أو اسم العميل', 'aria-label': 'رقم الطلب أو اسم العميل', oninput: e => { find.q = e.target.value; find.n = 20; folds.clear(); paint(); } });
  const search = h('div', { class: 'pk-find' }, h('label', {}, h('span', { class: 'small' }, '🔍 بحث'), qIn), h('label', {}, h('span', { class: 'small' }, '📅 تاريخ التجهيز'), dayIn),
    h('button', { class: 'btn small', onclick: () => { Object.assign(find, { q: '', day: '', ch: '', n: 20 }); folds.clear(); qIn.value = ''; dayIn.value = ''; paint(); } }, 'امسح البحث'));

  const sellers = (brand.channels || []).filter(c => CONNECTORS[c.type]?.kind === 'sales').map(c => c.type), main = !sellers.length || sellers.includes('salla') ? 'salla' : sellers[0];
  const chansOf = () => [...new Set([main, ...(brand.channels || []).filter(c => sellers.includes(c.type) && c.type !== 'salla' && (c.status === 'live' || store.mode === 'demo') && carrierOf(rulesFor(brand, c.type))).map(c => c.type), ...(list || []).filter(b => b.status !== 'done').map(b => b.channel)])];
  function draw() {
    if (!list) return root.replaceChildren(err ? empty('⚠️ ' + err) : empty('بيحمّل التجميعات…'));
    // كل منصة بتشحن من عندنا ليها خانة لوحدها جنب المتجر، وبتفتح على اللي فيها شغل
    const all = list.filter(b => b.status !== 'done'), waitN = picks.filter(o => o.state !== 'done' && !o.factory).length, left = c => all.filter(b => b.channel === c).reduce((n, b) => n + b.orders.filter(o => !o.ready && !o.factory).length, 0) + (c === main ? waitN : 0);
    const chans = chansOf();
    if (tab === 'factory' ? !fac.on : tab !== 'shipped' && !chans.includes(tab)) tab = main;
    if (first) { first = false; if (!waitN && !all.some(b => b.channel === tab)) tab = chans.find(c => all.some(b => b.channel === c)) || tab; }
    const live = all.filter(b => b.channel === tab), go = t => () => { tab = t; if (t === 'shipped') ship = null; draw(); };
    const tabs = h('div', { class: 'tabs' }, chans.map(c => h('button', { class: tab === c ? 'on' : '', onclick: go(c) }, chans.length > 1 ? chIcon(c) : '📥 للتجهيز', left(c) ? h('span', { class: 'ch-badge' }, left(c)) : null)),
      fac.on ? h('button', { class: tab === 'factory' ? 'on' : '', onclick: go('factory') }, '🏭 في المصنع', fac.jobs.length ? h('span', { class: 'ch-badge' }, fac.jobs.length) : null) : null,
      h('button', { class: tab === 'shipped' ? 'on' : '', onclick: go('shipped') }, '🚚 طلبات مشحونة'));
    if (tab === 'shipped') { root.replaceChildren(tabs, byCh, search, results); if (!ship) loadShip(); return paint(); }
    if (tab === 'factory') return root.replaceChildren(tabs, F.board());
    root.replaceChildren(...[tabs, err ? h('div', { class: 'pk-note' }, '⚠️ ' + err) : null,
      tab === main ? desk() : null,
      live.length ? h('div', { class: 'pk-live' }, live.map(liveCard)) : empty(`مفيش تجميعات${chans.length > 1 ? ' ' + chan({ channel: tab }) : ''} مستنياك. أول ما تجميعة تتبعتلك هتظهر هنا ويوصلك إشعار.`)].filter(Boolean));
  }
  draw(); await load();
  const timer = setInterval(() => { if (!root.isConnected) return clearInterval(timer); if (!document.hidden && !pending && !document.querySelector('dialog[open]')) load(); }, 60000);
  return root;
}
