// الدعم الفني: ملاحظات الشخص وردودها، ومدير النظام بيشوف ملاحظات الكل ويرد ويغيّر الحالة. الإرسال نفسه من core/support.js.
import { h, card, empty } from '../core/ui.js';
import { uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { openSupport, composer } from '../core/support.js';
import { fmtDur } from '../core/recorder.js';

const ST = { new: ['🆕 جديدة', 'orange'], working: ['🔧 شغالين عليها', 'blue'], done: ['✅ خلصت', 'green'] };
const when = iso => iso ? new Date(iso).toLocaleString('ar-EG-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }) : '';

export async function render({ store, member, viewAs }) {
  const boss = !!member?.isAdmin && !viewAs;
  let notes = [], filter = 'open';
  const list = h('div', { class: 'sup-list' }), tabs = h('div', { class: 'chips' });
  const files = fs => fs?.length ? h('div', { class: 'sup-files' }, fs.map(f => /^audio\//.test(f.type)
    ? h('div', { class: 'sup-f aud' }, h('span', {}, '🎤 ' + (f.dur ? fmtDur(f.dur) : '')), h('audio', { controls: true, preload: 'metadata', src: f.url }))
    : h('a', { class: 'sup-f', href: f.url, target: '_blank', rel: 'noopener', title: 'افتح الصورة' }, h('img', { src: f.url, alt: f.name, loading: 'lazy' })))) : null;
  const body = x => [x.text ? h('div', { class: 'sup-t', dir: 'auto' }, x.text) : null, files(x.files)];
  const setStatus = async (n, status, undo = false) => {
    const was = n.status;
    try { await store.call('support', { action: 'status', id: n.id, status }); await load(); }
    catch (e) { if (undo) throw e; return uiError(e.message); }
    if (!undo) undoToast(`الملاحظة بقت «${ST[status][0]}»`, () => setStatus(n, was, true));
  };
  const item = n => {
    const draft = { text: '', files: [] }, box = h('div', { class: 'sup-reply' });
    const openReply = () => {
      const c = composer(store, draft, { placeholder: 'اكتب الرد…', rows: 2 });
      const send = h('button', { class: 'primary', onclick: async () => {
        send.disabled = true; send.textContent = 'بيبعت…';
        try { await store.call('support', { action: 'reply', id: n.id, ...await c.collect() }); await load(); }
        catch (e) { uiError(e.message); send.disabled = false; send.textContent = 'ابعت الرد'; }
      } }, 'ابعت الرد');
      box.replaceChildren(c.el, h('div', { class: 'chips' }, send, h('button', { class: 'btn', onclick: async () => { await c.close(); box.replaceChildren(replyB); } }, 'إلغاء')));
      c.el.querySelector('textarea').focus();
      addEventListener('hashchange', () => c.close(), { once: true });
    };
    const replyB = h('button', { class: 'btn', onclick: openReply }, '↩️ رد');
    box.append(replyB);
    const c = n.ctx || {};
    return h('article', { class: 'card sup-n' },
      h('div', { class: 'sup-h' }, h('div', {}, h('b', {}, n.byName), h('small', { class: 'muted' }, when(n.at))), h('span', { class: 'pill ' + ST[n.status][1] }, ST[n.status][0])),
      body(n),
      boss ? h('small', { class: 'muted sup-ctx' }, '📍 ', c.page ? h('a', { href: c.page }, c.title || c.page) : c.title, [c.device, c.width ? `عرض ${c.width}` : '', c.version ? `v${c.version}` : ''].filter(Boolean).map(x => ' · ' + x)) : null,
      n.replies?.length ? h('div', { class: 'sup-rs' }, n.replies.map(r => h('div', { class: r.by === n.by ? '' : 'team' }, h('small', { class: 'muted' }, h('b', {}, r.byName), ' · ', when(r.at)), body(r)))) : null,
      boss ? h('div', { class: 'chips' }, Object.entries(ST).filter(([k]) => k !== n.status).map(([k, [t]]) => h('button', { class: 'btn', onclick: () => setStatus(n, k) }, t))) : null,
      viewAs ? null : box);
  };
  const paint = () => {
    const open = notes.filter(n => n.status !== 'done'), done = notes.filter(n => n.status === 'done');
    tabs.replaceChildren(...[['open', `مفتوحة (${open.length})`], ['done', `خلصت (${done.length})`]].map(([k, t]) => h('button', { class: filter === k ? 'primary' : 'btn', onclick: () => { filter = k; paint(); } }, t)));
    const shown = filter === 'open' ? open : done;
    list.replaceChildren(...(shown.length ? shown.map(item) : [empty(filter === 'done' ? 'لسه مفيش ملاحظات خلصت.' : 'مفيش ملاحظات مفتوحة.')]));
  };
  const load = async () => {
    try { notes = (await store.call('support', { action: 'list', ...(viewAs ? { as: viewAs.email } : {}) })).notes; paint(); }
    catch (e) { list.replaceChildren(empty('الملاحظات ماحمّلتش: ' + e.message), h('button', { class: 'btn', onclick: load }, 'جرّب تاني')); }
  };
  const el = h('div', { class: 'sup' },
    viewAs ? null : card('ملاحظة على المنصة؟', h('p', { class: 'muted' }, 'حاجة مش شغالة، أو فكرة تسهّل شغلك: ابعتها كتابة أو صوت أو صورة.'), h('button', { class: 'primary', onclick: () => openSupport(store) }, '🛠️ ابعت ملاحظة')),
    tabs, list);
  const again = () => el.isConnected ? load() : removeEventListener('mahal-support', again);
  addEventListener('mahal-support', again);
  await load();
  return el;
}
