// إدارة البراند: لوحة «مالك البراند» (brands[b].brandOwner). كل اللي بيتربط ومين شغال في مكان واحد، للبراند ده بس.
// مدير النظام بيشوفها برضو، و«الإدارة» الكاملة بتاعته زي ما هي. الحدود الحقيقية على السيرفر (requireConnector / brandSetup / brandTeam).
import { h, card, empty } from '../core/ui.js';
import { uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { ownerCan, isBrandOwner } from '../core/permissions.js';
import { CONNECTORS, CONNECTOR_KINDS, CONNECT_FIELDS } from '../connectors/index.js';
import { channelRow, channelReturnNotice, statusOf } from './channel-connect.js';
import { adsLinks, socialLinks } from './brand-links.js';
import { storeReportsLink } from './admin-store-reports.js';
import { fulfillmentLink } from './admin-fulfillment-link.js';
import { googleConnectView } from './google-connect.js';
import { invoiceView } from './brand-invoice.js';
import { taxReady } from '../shared/invoice-model.js';
import { traitsView, tipsCount } from './brand-traits.js';
import { teamView, rolesView } from './brandteam.js';

const KINDS = ['sales', 'payment', 'shipping'];
const last = {}; // آخر صفحة مفتوحة لكل براند، لحد ما المنصة تتقفل

export async function render({ store, member, brand, user, refresh }) {
  const admin = !!member?.isAdmin;
  if (!brand || !(admin || isBrandOwner(member, brand.id))) return card('إدارة البراند', empty('القسم ده لمالك البراند بس.'));
  const b = brand; // نفس نسخة البراند اللي باقي الأقسام بتقراها، فأي تغيير هنا بيبان فيها على طول
  const connect = admin || ownerCan(member, b.id, 'connect'), roles = admin || ownerCan(member, b.id, 'team'), traits = admin || ownerCan(member, b.id, 'traits'), ro = !!user?.realEmail;
  const enabled = id => b.modules?.[id]?.enabled === true;
  const ask = (name, data) => store.call(name, data).then(v => ({ v }), e => ({ e }));
  const D = {}; // بيانات كل صفحة: بتتقري مرة وبتتعاد بعد أي تغيير
  const get = { ads: () => ask('adPlatforms', { scope: b.id }), social: () => ask('socialConnect', { action: 'status', scope: b.id }),
    team: () => ask('brandTeam', { action: 'list', brandId: b.id }), roles: () => ask('brandTeam', { action: 'sets', brandId: b.id }) };
  const data = (k, fresh) => D[k] && !fresh ? D[k] : (D[k] = get[k]());
  const count = (n, one, many, none) => n ? { ok: true, text: n === 1 ? one : `${n} ${many}` } : { ok: false, text: none };
  const bad = { ok: false, text: 'ماحمّلتش' };

  const people = () => data('team').then(r => r.v || null);
  const PAGES = [
    traits && ['traits', '🎨', 'خصائص البراند', async () => { const n = await tipsCount({ brand: b, member, team: people() }); return n ? { ok: false, text: n === 1 ? 'اقتراح واحد ليك' : n === 2 ? 'اقتراحين ليك' : `${n} ${n < 11 ? 'مقترحات' : 'مقترح'} ليك` } : { ok: true, text: 'مظبوطة' }; }],
    connect && ['store', '🛍️', 'المتجر والدفع والشحن', async () => { const on = b.channels.filter(c => KINDS.includes(CONNECTORS[c.type]?.kind)), err = on.filter(c => statusOf(c) === 'error').length;
      return err ? { ok: false, warn: true, text: `${err} فيها مشكلة` } : count(on.filter(c => statusOf(c) === 'live').length, 'قناة متوصلة', 'قنوات متوصلة', 'لسه مفيش حاجة متوصلة'); }],
    connect && enabled('ads') && ['ads', '📊', 'الإعلانات', async () => { const r = await data('ads'); if (r.e) return bad; const n = r.v.platforms.filter(p => p.status === 'error').length; return n ? { ok: false, warn: true, text: `${n} فيها مشكلة` } : count(r.v.platforms.flatMap(p => p.accounts).filter(a => a.on).length, 'حساب متوصل', 'حسابات متوصلة', 'مش متوصلة'); }],
    connect && (enabled('inbox') || enabled('content')) && ['social', '📱', 'السوشيال', async () => { const r = await data('social'); return r.e ? bad : count(r.v.conns.flatMap(c => c.accounts).filter(a => a.on).length, 'حساب متوصل', 'حسابات متوصلة', 'مش متوصل'); }],
    connect && enabled('seo') && ['google', '🔎', 'جوجل والمقالات', async () => { const s = b.modules.seo || {}; return count([s.gscSite, s.gaProperty].filter(Boolean).length, 'خدمة متوصلة', 'خدمات متوصلة', 'مش متوصل'); }],
    connect && enabled('fulfillment') && ['invoice', '🧾', 'الفاتورة', async () => taxReady(b.invoice) ? { ok: true, text: 'فاتورة ضريبية' } : { ok: false, text: 'اكتب بيانات الضريبة' }],
    ['team', '👥', 'الفريق', async () => { const r = await data('team'); return r.e ? bad : count(r.v.length, 'شخص واحد', 'في الفريق', 'مفيش حد لسه'); }],
    roles && ['roles', '🎭', 'الأدوار', async () => { const r = await data('roles'); return r.e ? bad : count(r.v.sets.length, 'دور جاهز', 'أدوار جاهزة', 'اعمل أول دور'); }],
  ].filter(Boolean);
  const q = new URLSearchParams(location.search), back = q.get('ads') ? 'ads' : q.get('soc') ? 'social' : q.get('wp') ? 'google' : q.get('ch') || q.get('reports') ? 'store' : null;
  let page = [back, last[b.id]].find(k => PAGES.some(([id]) => id === k)) || PAGES[0][0];

  const nav = h('div', { class: 'ba-tiles', role: 'tablist' }), body = h('div', { class: 'ba-body' });
  const tile = ([id, icon, name, state]) => {
    const s = h('small', { class: 'muted' }, '…');
    state().then(x => { s.textContent = (x.ok ? '✓ ' : x.warn ? '⚠️ ' : '') + x.text; s.className = x.ok ? 'pos' : x.warn ? 'err' : 'muted'; }).catch(() => { s.textContent = '—'; });
    return h('button', { type: 'button', role: 'tab', 'aria-selected': String(id === page), class: 'ba-tile' + (id === page ? ' on' : ''), onclick: () => { page = last[b.id] = id; draw(); } }, h('span', { class: 'ic' }, icon), h('span', { class: 'ba-t' }, h('b', {}, name), s));
  };
  const paintNav = () => nav.replaceChildren(...PAGES.map(tile));
  const reload = async () => { const list = await store.brands(member).catch(() => []); Object.assign(b, list.find(x => x.id === b.id) || {}); };
  // بعد أي تغيير: البيانات تتقري من جديد والصفحة تتعاد
  const redraw = async (k = page) => { delete D[k]; await reload(); await draw(); };

  const setup = async (d, what) => { try { const r = await store.call('brandSetup', { brandId: b.id, ...d }); b.channels = r.channels; await draw(); return true; } catch (e) { uiError(e.message); if (what) await redraw(); return false; } };
  function storePage() {
    const cx = { b, store, admin, redraw, refresh: () => {}, team: data('team').then(r => r.v || []),
      ops: { label: (ch, index, v) => setup({ action: 'label', index, type: ch.type, label: v }, true), owner: (ch, index, v) => setup({ action: 'owner', index, type: ch.type, email: v }, true), remove: (ch, index) => setup({ action: 'remove', index, type: ch.type }),
        toggle: async (ch, index, on) => { if (await setup({ action: 'toggle', index, type: ch.type, on }, true)) undoToast(`${CONNECTORS[ch.type]?.name || ch.type}: ${on ? 'اشتغلت' : 'وقفت مؤقتًا'}`, () => setup({ action: 'toggle', index, type: ch.type, on: !on })); } } };
    const rows = b.channels.map((ch, i) => [ch, i]), can = id => CONNECT_FIELDS[id] && !CONNECTORS[id].hidden;
    const groups = KINDS.map(k => { const mine = rows.filter(([ch]) => CONNECTORS[ch.type]?.kind === k), left = Object.entries(CONNECTORS).filter(([id, c]) => c.kind === k && can(id) && !b.channels.some(ch => ch.type === id));
      return h('section', { class: 'card' }, h('h3', {}, CONNECTOR_KINDS[k]),
        mine.length ? h('ul', { class: 'list' }, mine.map(([ch, i]) => channelRow(ch, i, cx))) : h('p', { class: 'muted small' }, k === 'sales' ? 'أول خطوة: ضيف متجرك من تحت، وبعدها دوس «ربط».' : 'لسه مفيش حاجة هنا.'),
        left.length ? h('div', { class: 'chips ba-add' }, h('small', { class: 'muted' }, 'ضيف:'), left.map(([type, c]) => h('button', { type: 'button', class: 'btn small', onclick: () => setup({ action: 'addChannel', type }) }, `+ ${c.icon || ''} ${c.name}`))) : null); });
    const more = [enabled('fulfillment') ? fulfillmentLink(b, store, { admin }) : null, enabled('ads') ? storeReportsLink(b, store, { openGoogle: PAGES.some(([id]) => id === 'google') ? () => { page = last[b.id] = 'google'; draw(); } : null }) : null].filter(Boolean);
    return h('div', {}, channelReturnNotice(), groups, more.length ? h('section', { class: 'card' }, more) : null);
  }
  const VIEW = {
    traits: () => traitsView({ store, member, brand: b, team: people(), ro, onChange: paintNav, refresh }),
    store: storePage,
    ads: async () => { const r = await data('ads'); return r.e ? empty('⚠️ ' + r.e.message) : adsLinks({ store, brand: b, list: r.v.platforms, redraw }); },
    social: async () => { const r = await data('social'); return r.e ? empty('⚠️ ' + r.e.message) : socialLinks({ store, brand: b, conns: r.v.conns, redraw }); },
    google: () => googleConnectView({ store, only: b }),
    invoice: () => invoiceView({ store, brand: b, onChange: paintNav }),
    team: () => teamView({ store, member, brand: b, user, onChange: () => { delete D.team; paintNav(); } }),
    roles: () => rolesView({ store, member, brand: b, user, onChange: () => { delete D.roles; delete D.team; paintNav(); } }),
  };
  let turn = 0;
  async function draw() {
    const t = ++turn; paintNav(); if (!body.firstChild) body.replaceChildren(h('div', { class: 'loading' }, 'بيحمّل…'));
    let el; try { el = await VIEW[page](); } catch (e) { el = empty('⚠️ ' + e.message); }
    if (t === turn) body.replaceChildren(el);
  }
  // «شوف بعينه»: فرجة بس
  if (ro) body.addEventListener('click', e => { if (e.target.closest('button, input, select') && !e.target.closest('.bt-head')) { e.preventDefault(); e.stopPropagation(); } }, true);
  await reload(); draw();
  return h('div', { class: 'brandadmin' }, h('p', { class: 'muted small' }, admin ? 'دي شاشة مالك البراند. الربط من هنا بيبقى لوحده للبراند ده، و«الإدارة» الكاملة بتاعتك زي ما هي.' : `كل اللي هنا يخص ${b.name} بس: ظبّط شكله وأقسامه، وصّل حساباتك، وضيف فريقك، ووزّع الأدوار.`), nav, body);
}
