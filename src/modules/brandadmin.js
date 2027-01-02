// إدارة البراند: لوحة «مالك البراند» (brands[b].brandOwner). كل اللي بيتربط ومين شغال في مكان واحد، للبراند ده بس.
// مدير النظام بيظبط منها أي براند، ومعاه صفحة «إعدادات مدير النظام» (brand-system.js) مالك البراند مابيشوفهاش. والمالك (isOwner) بيشوف الاتنين قراية بس. الحدود الحقيقية على السيرفر (requireConnector / brandSetup / brandTeam).
import { h, card, empty } from '../core/ui.js';
import { uiAlert, uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { ownerCan, isBrandOwner } from '../core/permissions.js';
import { CONNECTORS, CONNECTOR_KINDS, CONNECT_FIELDS } from '../connectors/index.js';
import { channelRow, channelReturnNotice, statusOf } from './channel-connect.js';
import { adsLinks, socialLinks } from './brand-links.js';
import { sharedAds, sharedSocial } from './brand-shared.js';
import { connectStatusView, statusData } from './connect-status.js';
import { brandStatus } from './connect-status-model.js';
import { storeReportsLink } from './admin-store-reports.js';
import { fulfillmentLink } from './admin-fulfillment-link.js';
import { googleConnectView } from './google-connect.js';
import { driveView, driveLine } from './brand-drive.js';
import { invoiceView } from './brand-invoice.js';
import { taxReady } from '../shared/invoice-model.js';
import { traitsView, tipsCount } from './brand-traits.js';
import { teamView, rolesView } from './brandteam.js';
import { systemView, teamExtras, syncTeams, rulesReviewed } from './brand-system.js';

const KINDS = ['sales', 'payment', 'shipping'];
const last = {}; // آخر صفحة مفتوحة لكل براند، لحد ما المنصة تتقفل

export async function render({ store, member, brand, user, refresh, syncBrands }) {
  const admin = !!member?.isAdmin, watch = !admin && !!member?.isOwner; // watch: المالك بيتابع، والتعديل لمدير النظام
  if (!brand || !(admin || watch || isBrandOwner(member, brand.id))) return card('إدارة البراند', empty('القسم ده لمالك البراند بس.'));
  const b = brand; // نفس نسخة البراند اللي باقي الأقسام بتقراها، فأي تغيير هنا بيبان فيها على طول
  const connect = admin || ownerCan(member, b.id, 'connect'), roles = admin || watch || ownerCan(member, b.id, 'team'), traits = admin || watch || ownerCan(member, b.id, 'traits'), ro = watch || !!user?.realEmail;
  const enabled = id => b.modules?.[id]?.enabled === true;
  const ask = (name, data) => store.call(name, data).then(v => ({ v }), e => ({ e }));
  const D = {}; // بيانات كل صفحة: بتتقري مرة وبتتعاد بعد أي تغيير
  const get = { status: () => statusData(store), ads: () => ask('adPlatforms', { scope: b.id }), social: () => ask('socialConnect', { action: 'status', scope: b.id }),
    team: () => ask('brandTeam', { action: 'list', brandId: b.id }), roles: () => ask('brandTeam', { action: 'sets', brandId: b.id }) };
  const data = (k, fresh) => D[k] && !fresh ? D[k] : (D[k] = get[k]());
  const count = (n, one, many, none) => n ? { ok: true, text: n === 1 ? one : `${n} ${many}` } : { ok: false, text: none };
  const bad = { ok: false, text: 'ماحمّلتش' };

  const people = () => data('team').then(r => r.v || null);
  const PAGES = [
    traits && ['traits', '🎨', 'خصائص البراند', async () => { const n = await tipsCount({ brand: b, member, team: people() }); return n ? { ok: false, text: n === 1 ? 'اقتراح واحد ليك' : n === 2 ? 'اقتراحين ليك' : `${n} ${n < 11 ? 'مقترحات' : 'مقترح'} ليك` } : { ok: true, text: 'مظبوطة' }; }],
    (connect || watch) && ['store', '🛍️', 'المتجر والدفع والشحن', async () => { const on = b.channels.filter(c => KINDS.includes(CONNECTORS[c.type]?.kind)), err = on.filter(c => statusOf(c) === 'error').length;
      return err ? { ok: false, warn: true, text: `${err} فيها مشكلة` } : count(on.filter(c => statusOf(c) === 'live').length, 'قناة متوصلة', 'قنوات متوصلة', 'لسه مفيش حاجة متوصلة'); }],
    admin && ['status', '🔌', 'حالة الربط', async () => { const s = brandStatus(b, await data('status')); return s.warn ? { ok: false, warn: true, text: `${s.warn} فيه مشكلة` } : { ok: !s.off, text: s.off ? `${s.off} ناقص` : 'كله مربوط' }; }],
    connect && (admin || enabled('ads')) && ['ads', '📊', 'الإعلانات', async () => { const r = await data('ads'); if (r.e) return bad; const n = r.v.platforms.filter(p => p.status === 'error').length; return n ? { ok: false, warn: true, text: `${n} فيها مشكلة` } : count(r.v.platforms.flatMap(p => p.accounts).filter(a => a.on).length, 'حساب متوصل', 'حسابات متوصلة', 'مش متوصلة'); }],
    connect && (admin || enabled('inbox') || enabled('content')) && ['social', '📱', 'السوشيال', async () => { const r = await data('social'); return r.e ? bad : count(r.v.conns.flatMap(c => c.accounts).filter(a => a.on).length, 'حساب متوصل', 'حسابات متوصلة', 'مش متوصل'); }],
    connect && (admin || enabled('seo')) && ['google', '🔎', 'جوجل والمقالات', async () => { const s = b.modules.seo || {}; return count([s.gscSite, s.gaProperty].filter(Boolean).length, 'خدمة متوصلة', 'خدمات متوصلة', 'مش متوصل'); }],
    connect && ['drive', '☁️', 'درايف البراند', async () => driveLine(b)],
    connect && enabled('fulfillment') && ['invoice', '🧾', 'الفاتورة', async () => taxReady(b.invoice) ? { ok: true, text: 'فاتورة ضريبية' } : { ok: false, text: 'اكتب بيانات الضريبة' }],
    ['team', '👥', 'الفريق', async () => { const r = await data('team'); return r.e ? bad : count(r.v.length, 'شخص واحد', 'في الفريق', 'مفيش حد لسه'); }],
    roles && ['roles', '🎭', 'الأدوار', async () => { const r = await data('roles'); return r.e ? bad : count(r.v.sets.length, 'دور جاهز', 'أدوار جاهزة', 'اعمل أول دور'); }],
    (admin || watch) && ['system', '🛠️', 'إعدادات مدير النظام', async () => rulesReviewed(b) ? { ok: true, text: 'القواعد متراجعة' } : { ok: false, text: 'راجع قواعد الشغل' }],
  ].filter(Boolean);
  const q = new URLSearchParams(location.search), back = q.get('ads') ? 'ads' : q.get('soc') ? 'social' : q.get('drive') ? 'drive' : q.get('wp') ? 'google' : q.get('ch') || q.get('reports') ? 'store' : null;
  const want = sessionStorage.getItem('mahal_tab'); // لينك لصفحة بعينها: #/<براند>/brandadmin/<الصفحة>
  if (PAGES.some(([id]) => id === want)) { sessionStorage.removeItem('mahal_tab'); last[b.id] = want; }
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
  const redraw = async (k = page) => { delete D[k]; delete D.status; await reload(); await draw(); };

  const setup = async (d, what) => { try { const r = await store.call('brandSetup', { brandId: b.id, ...d }); b.channels = r.channels; await draw(); return true; } catch (e) { uiError(e.message); if (what) await redraw(); return false; } };
  function storePage() {
    const cx = { b, store, admin, redraw, refresh: () => {}, team: data('team').then(r => r.v || []),
      ops: { label: (ch, index, v) => setup({ action: 'label', index, type: ch.type, label: v }, true), owner: (ch, index, v) => setup({ action: 'owner', index, type: ch.type, email: v }, true), remove: (ch, index) => setup({ action: 'remove', index, type: ch.type }),
        toggle: async (ch, index, on) => { if (await setup({ action: 'toggle', index, type: ch.type, on }, true)) undoToast(`${CONNECTORS[ch.type]?.name || ch.type}: ${on ? 'اشتغلت' : 'وقفت مؤقتًا'}`, () => setup({ action: 'toggle', index, type: ch.type, on: !on })); } } };
    const rows = b.channels.map((ch, i) => [ch, i]), can = id => (CONNECT_FIELDS[id] || enabled(CONNECTORS[id].for)) && !CONNECTORS[id].hidden;
    const groups = KINDS.map(k => { const mine = rows.filter(([ch]) => CONNECTORS[ch.type]?.kind === k), left = Object.entries(CONNECTORS).filter(([id, c]) => c.kind === k && can(id) && !b.channels.some(ch => ch.type === id));
      return h('section', { class: 'card' }, h('h3', {}, CONNECTOR_KINDS[k]),
        mine.length ? h('ul', { class: 'list' }, mine.map(([ch, i]) => channelRow(ch, i, cx))) : h('p', { class: 'muted small' }, k === 'sales' ? 'أول خطوة: ضيف متجرك من تحت، وبعدها دوس «ربط».' : 'لسه مفيش حاجة هنا.'),
        left.length ? h('div', { class: 'chips ba-add' }, h('small', { class: 'muted' }, 'ضيف:'), left.map(([type, c]) => h('button', { type: 'button', class: 'btn small', onclick: () => setup({ action: 'addChannel', type }) }, `+ ${c.icon || ''} ${c.name}`))) : null); });
    const more = [enabled('fulfillment') ? fulfillmentLink(b, store, { admin }) : null, enabled('ads') ? storeReportsLink(b, store, { openGoogle: PAGES.some(([id]) => id === 'google') ? () => { page = last[b.id] = 'google'; draw(); } : null }) : null].filter(Boolean);
    return h('div', {}, channelReturnNotice(), groups, more.length ? h('section', { class: 'card' }, more) : null);
  }
  // كارت العضو الكامل (دخوله، «افتح لوحته»، واختيارات مدير النظام): بيتقري من جديد مع كل فتح أو تغيير، عشان مايكتبش فوق دور اتغيّر حالًا
  const cards = new Set();
  const personCard = (p, reload) => { const at = h('div'); let busy = false;
    const fill = async () => { if (busy) return; busy = true; at.replaceChildren(h('p', { class: 'muted small' }, 'بيحمّل…'));
      try { at.replaceChildren(await (await import('./admin.js')).memberBox({ store: { ...store, saveMember: async (...a) => { const y = scrollY; await store.saveMember(...a); await reload(); scrollTo(0, y); } }, user, brand: b, email: p.email, locked: p.locked, onChange: () => { delete D.team; paintNav(); return reload(); } })); }
      catch (e) { at.replaceChildren(h('p', { class: 'small err' }, '⚠️ ' + e.message)); } busy = false; };
    return h('details', { class: 'rules-group', open: cards.has(p.email), ontoggle: e => { if (e.target !== e.currentTarget) return; if (e.target.open) { cards.add(p.email); fill(); } else cards.delete(p.email); } }, h('summary', {}, '👤 بياناته ودخوله وصلاحياته الخاصة'), at); };
  // لمدير النظام: حسابات الدخول المشترك وOneUp، والاختيار جنب كل حساب. لو ماحمّلتش، ربط البراند نفسه بيفضل شغال
  const shared = async (get, list) => { if (!admin || ro) return {}; try { return await get({ store, brand: b, redraw, skip: new Set(list.flatMap(p => p.accounts).map(a => a.key)) }); } catch (e) { return { box: card('الدخول المشترك', h('p', { class: 'small err' }, '⚠️ ' + e.message)) }; } };
  const VIEW = {
    status: async () => connectStatusView({ brand: b, data: await data('status'), go: id => { page = last[b.id] = id; draw(); } }),
    traits: () => traitsView({ store, member, brand: b, team: people(), ro, onChange: paintNav, refresh }),
    store: storePage,
    ads: async () => { const r = await data('ads'); if (r.e) return empty('⚠️ ' + r.e.message); const s = await shared(sharedAds, r.v.platforms); return h('div', {}, adsLinks({ store, brand: b, list: r.v.platforms, redraw, shared: s.tool }), s.box); },
    social: async () => { const r = await data('social'); if (r.e) return empty('⚠️ ' + r.e.message); const s = await shared(sharedSocial, r.v.conns); return h('div', {}, socialLinks({ store, brand: b, conns: r.v.conns, redraw, shared: s.tool }), s.box); },
    google: () => googleConnectView({ store, brand: b }),
    drive: () => driveView({ store, brand: b, redraw }),
    invoice: () => invoiceView({ store, brand: b, onChange: paintNav }),
    team: () => { const view = teamView({ more: (admin || watch) && !user?.realEmail ? personCard : undefined, store, member, brand: b, user, ro, onChange: () => { delete D.team; paintNav(); }, onRoles: admin ? () => syncTeams(store, b) : undefined }); if (!admin && !watch) return view;
      const extras = h('div'); teamExtras({ store, brand: b, redraw }).then(x => extras.replaceChildren(x)).catch(() => {}); return h('div', {}, view, extras); },
    roles: () => rolesView({ store, member, brand: b, user, ro, onChange: () => { delete D.roles; delete D.team; paintNav(); }, onRoles: admin ? () => syncTeams(store, b) : undefined }),
    system: () => systemView({ store, brand: b, redraw, refresh, onArchive: async () => { await syncBrands(); location.hash = '#/all/admin/brands'; } }),
  };
  let turn = 0;
  async function draw() {
    const t = ++turn; paintNav(); if (!body.firstChild) body.replaceChildren(h('div', { class: 'loading' }, 'بيحمّل…'));
    let el; try { el = await VIEW[page](); } catch (e) { el = empty('⚠️ ' + e.message); }
    if (t === turn) body.replaceChildren(el);
  }
  // «شوف بعينه» أو المالك المتابع: فرجة بس
  if (ro) {
    body.classList.add('ba-ro');
    body.addEventListener('click', e => { if (!e.target.closest('button, input, select, textarea') || e.target.closest('.bt-head, [data-ro="ok"]')) return; e.preventDefault(); e.stopPropagation(); if (watch) uiAlert('الصفحة عندك قراية بس. أي تعديل بيعمله مدير النظام.'); }, true);
    body.addEventListener('change', e => e.stopPropagation(), true);
  }
  await reload(); draw();
  return h('div', { class: 'brandadmin' }, admin || watch ? h('p', { class: 'small' }, h('a', { href: '#/all/admin/brands' }, '→ كل البراندات')) : null, h('p', { class: 'muted small' }, admin ? `كل إعدادات ${b.name} هنا. مالك البراند بيشوف نفس الصفحات ما عدا «حالة الربط» و«إعدادات مدير النظام». الربط من هنا بيبقى للبراند ده لوحده.` : watch ? `👀 إعدادات ${b.name} عندك قراية بس، والتعديل من مدير النظام.` : `كل اللي هنا يخص ${b.name} بس: ظبّط شكله وأقسامه، وصّل حساباتك، وضيف فريقك، ووزّع الأدوار.`), nav, body);
}
