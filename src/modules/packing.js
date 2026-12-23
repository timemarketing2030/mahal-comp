// «تجهيز المحل»: شاشة المجهز. كل تجميعة اتبعتتله كارت واحد: الملفات فوق، والطلبات تحتها يعلّم على اللي جهز، وزرار يقفلها.
// كله من السيرفر (functions/src/packing.js) من غير أسعار.
import { h, empty } from '../core/ui.js';
import { uiConfirm, uiError, uiAlert } from '../core/dialog.js';
import { CONNECTORS } from '../connectors/index.js';
import { giftCard, pickupPay, toFile, saveFiles } from './fulfillment-files.js';

const ago = t => { if (!t) return ''; const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? 'دلوقتي' : m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${Math.round(m / 60)} ساعة` : `من ${Math.round(m / 1440)} يوم`; };
const count = n => n === 1 ? 'طلب واحد' : n === 2 ? 'طلبين' : n <= 10 ? `${n} طلبات` : `${n} طلب`;

export async function render({ store, brand, role }) {
  const can = role !== 'viewer', root = h('div', { class: 'pk' });
  const call = (action, x = {}) => store.call('packing', { brandId: brand.id, action, ...x });
  let list = null, err = '', showDone = false, openDone = null, pending = 0;
  const load = async () => { try { const r = await call('list'); if (pending) return; list = r.bundles || []; err = ''; } catch (e) { err = e.message; } draw(); };

  async function files(b, action, btn) {
    const t = btn.textContent; btn.disabled = true; btn.textContent = '⏳ بيحمّل…';
    try {
      const r = await call(action, { id: b.id });
      const fs = action === 'gifts' ? await Promise.all((r.gifts || []).map(giftCard)) : r.pdf ? [toFile(r.pdf, /\.pdf$/i.test(r.name || '') ? r.name : (r.name || 'ملف') + '.pdf', 'application/pdf')] : [];
      if (fs.length) saveFiles(fs);
      if (r.missing?.length || !fs.length) uiAlert((fs.length ? 'الملف نزل، بس فيه ناقص:' : 'الملف مش جاهز:') + '\n' + (r.missing || []).map(m => '• ' + m).join('\n'), { tone: 'warn' });
    } catch (e) { uiError(e.message); } finally { btn.disabled = false; btn.textContent = t; }
  }
  async function tick(b, o, on) {
    o.ready = on; pending++; draw();
    try { await call('tick', { id: b.id, ref: o.ref, on }); } catch (e) { o.ready = !on; uiError(e.message); } finally { pending--; draw(); }
  }
  async function done(b, btn) {
    const left = b.orders.filter(o => !o.ready);
    if (!await uiConfirm(left.length ? `فيه ${count(left.length)} لسه من غير علامة. تقفل التجميعة؟\n${left.map(o => '• ' + o.ref).join('\n')}` : `جهزت ${count(b.orders.length)}؟\nالتجميعة هتتقفل، و${b.byName || 'اللي بعتها'} هيوصله إشعار.`, { ok: left.length ? 'اقفلها' : 'أيوه، جهزت', tone: left.length ? 'warn' : 'ask' })) return;
    btn.disabled = true;
    try { await call('done', { id: b.id }); await load(); } catch (e) { btn.disabled = false; uiError(e.message); }
  }

  const fileRow = b => h('div', { class: 'pk-files' },
    (b.channel === 'salla' && b.orders.some(o => !o.pickup)) || b.orders.some(o => o.tracking) ? h('button', { class: 'pk-btn', onclick: e => files(b, 'labels', e.currentTarget) }, '🏷️ البوليصات') : null,
    b.channel === 'salla' ? h('button', { class: 'pk-btn', onclick: e => files(b, 'invoices', e.currentTarget) }, '🧾 الفواتير') : null,
    b.channel === 'salla' && b.orders.some(o => o.gift) ? h('button', { class: 'pk-btn', onclick: e => files(b, 'gifts', e.currentTarget) }, '🎁 الإهداءات') : null);
  const order = (b, o, live) => h(live ? 'label' : 'div', { class: 'pk-order' + (o.ready ? ' on' : '') },
    live ? h('input', { type: 'checkbox', checked: o.ready, disabled: !can, 'aria-label': `طلب ${o.ref} جهز`, onchange: e => tick(b, o, e.target.checked) }) : h('span', {}, o.ready ? '✅' : '▫️'),
    h('div', {}, h('div', { class: 'pk-ref' }, h('b', {}, o.ref), o.gift ? ' 🎁' : '', h('span', { class: 'muted small' }, [o.customer, o.city].filter(Boolean).map(x => ' · ' + x).join(''))),
      o.items.map(i => h('div', { class: 'pk-item' }, i.name, h('b', { dir: 'ltr' }, `× ${i.qty}`))),
      o.pickup ? h('div', { class: 'pk-pick' + (o.paid ? '' : ' due') }, '🏬 استلام من الفرع · ' + pickupPay(o)) : null,
      o.courier || o.tracking ? h('div', { class: 'muted small' }, '🚚 ', [o.courier, o.tracking].filter(Boolean).join(' · ')) : null));
  const chan = b => CONNECTORS[b.channel]?.name || b.channel;
  const liveCard = b => { const n = b.orders.filter(o => o.ready).length;
    return h('div', { class: 'card pk-card' },
      h('div', { class: 'pk-head' }, h('strong', {}, `📦 ${count(b.orders.length)} · ${chan(b)}`), h('span', { class: 'muted small' }, `${b.byName ? 'من ' + b.byName + ' · ' : ''}${ago(b.at)}`)),
      b.note ? h('div', { class: 'pk-note' }, '📝 ' + b.note) : null,
      fileRow(b), h('div', { class: 'pk-orders' }, b.orders.map(o => order(b, o, true))),
      can ? h('button', { class: 'pk-go', onclick: e => done(b, e.currentTarget) }, n === b.orders.length ? '✅ جهزت كله' : `✅ جهزت (${n} من ${b.orders.length})`) : null); };

  function draw() {
    if (!list) return root.replaceChildren(err ? empty('⚠️ ' + err) : empty('بيحمّل التجميعات…'));
    const live = list.filter(b => b.status !== 'done'), old = list.filter(b => b.status === 'done');
    root.replaceChildren(...[
      err ? h('div', { class: 'pk-note' }, '⚠️ ' + err) : null,
      live.length ? h('div', { class: 'pk-live' }, live.map(liveCard)) : empty('مفيش تجميعات مستنياك. أول ما تجميعة تتبعتلك هتظهر هنا ويوصلك إشعار.'),
      old.length ? h('div', { class: 'card' }, h('button', { class: 'link', onclick: () => { showDone = !showDone; draw(); } }, h('strong', {}, `✅ اتجهزت (${old.length}) ${showDone ? '▴' : '▾'}`)),
        showDone ? old.map(b => h('div', { class: 'pk-old' },
          h('button', { class: 'link', onclick: () => { openDone = openDone === b.id ? null : b.id; draw(); } }, `${openDone === b.id ? '▾' : '▸'} ${count(b.orders.length)} · ${chan(b)} · ${ago(b.doneAt)}${b.doneBy ? ' · ' + b.doneBy : ''}`),
          openDone === b.id ? h('div', {}, fileRow(b), h('div', { class: 'pk-orders' }, b.orders.map(o => order(b, o, false)))) : null)) : null) : null].filter(Boolean));
  }
  draw(); await load();
  const timer = setInterval(() => { if (!root.isConnected) return clearInterval(timer); if (!document.hidden && !pending && !document.querySelector('dialog[open]')) load(); }, 60000);
  return root;
}
