import { h, card, money, empty, dateShort } from '../core/ui.js';
import { CONNECTORS } from '../connectors/index.js';
import { moduleById } from './index.js';
import { roleIn, hasRoleIn } from '../core/permissions.js';
import { skipSet, isMirror } from '../core/mirror.js';
import { remoteDb } from '../core/remote.js';

// قنوات الإعلانات ← خانات الصرف اللي بترجع من getAdsDay (apiSlots) لما حساب البراند يتسحب
const MANUAL_SLOTS = ['google', 'fbnew', 'fbre', 'snap', 'tiktok'];
const AD_SLOTS = { meta_ads: ['fbnew', 'fbre'], google_ads: ['google'], tiktok_ads: ['tiktok'], snap_ads: ['snap'] };

export async function render({ store, brand, member, user }) {
  const [tasks, orders] = await Promise.all([
    store.tasks(user.email),
    roleIn(member, brand.id, 'orders') ? store.orders(brand.id, { limit: 200 }) : Promise.resolve([]),
  ]);
  const mine = tasks.filter(t => !t.brandId || t.brandId === brand.id); // مهمة من غير براند بتظهر في كل براند
  const ry = t => new Date(new Date(t).getTime() + 3 * 36e5).toISOString().slice(0, 10); // يوم الرياض
  const today = ry(Date.now()), yday = ry(Date.now() - 864e5);
  // طلبات «النسخة» (طلب منصة تانية متعمل في المتجر بريال) مابتتحسبش: الأصلي بييجي من منصته
  const skip = skipSet(brand);
  const real = orders.filter(o => !isMirror(o, skip));
  const todays = real.filter(o => o.createdAt && ry(o.createdAt) === today);
  const live = real.filter(o => !['cancelled', 'refunded', 'failed'].includes(o.status));

  const wrap = h('div', { class: 'grid' });
  wrap.append(card(`أهلاً ${member.name || ''} 👋`,
    h('p', { class: 'muted' }, `${brand.name}${brand.tagline ? ' · ' + brand.tagline : ''}`)));

  // «مهامي»: المستني منك في كل نظام (تجهيز الطلبات والمبيعات من بياناتهم الحقيقية، والباقي لينك مباشر)
  const box = h('div', {}, h('div', { class: 'muted small' }, 'بيجمع المستني منك من الأنظمة…'));
  wrap.append(card('مهامي', box));
  collectTasks({ store, brand, member, user, mine }).then(items => {
    box.replaceChildren(items.length ? taskList(store, items) : empty('مفيش حاجة مستنياك دلوقتي 🎉'));
  });

  // الفلوس للإدارة بس (مدير الطلبات، مدير البراند، المالك، مدير النظام). المتابع بيشوف العدد.
  const or = roleIn(member, brand.id, 'orders');
  if (or) {
    wrap.append(card('ملخص الطلبات',
      h('div', { class: 'kpis' },
        kpi('طلبات النهارده', todays.length),
        or === 'manager' ? kpi('مبيعات النهارده', money(todays.reduce((s, o) => s + (+o.total || 0), 0), brand.currency)) : null,
        or === 'manager' ? kpi('آخر 200 طلب', money(live.reduce((s, o) => s + (+o.total || 0), 0), brand.currency)) : null)));
  }

  // لوحة الصبح للمدير: مبيعات امبارح + مين من الفريق دخل النهارده
  if (member.isAdmin || member.isOwner) {
    const yo = live.filter(o => o.createdAt && ry(o.createdAt) === yday);
    const teamBox = h('div', { class: 'muted small' }, 'بيجيب الفريق…');
    wrap.append(card('☀️ لوحة الصبح', h('div', { class: 'kpis' },
      kpi('طلبات امبارح', yo.length), kpi('مبيعات امبارح', money(yo.reduce((s, o) => s + (+o.total || 0), 0), brand.currency))), teamBox));
    const since = new Date(Date.parse(today + 'T00:00:00+03:00')).toISOString();
    Promise.all([store.members(), store.sessions({ since })]).then(([mem, ses]) => {
      const team = mem.filter(m => !m.isOwner && !m.isAdmin && hasRoleIn(m, brand));
      const sec = {}; ses.forEach(x => { const e = String(x.email || '').toLowerCase(); sec[e] = (sec[e] || 0) + (+x.activeSec || 0); });
      const inn = team.filter(m => sec[m.email.toLowerCase()] != null), out = team.filter(m => sec[m.email.toLowerCase()] == null);
      teamBox.replaceChildren(
        h('div', { class: 'small', style: 'margin-top:10px' }, h('b', {}, `دخلوا المنصة النهارده (${inn.length}): `), inn.map(m => `${m.name || m.email} (${Math.round(sec[m.email.toLowerCase()] / 60)} د)`).join('، ') || '—'),
        h('div', { class: 'small', style: 'margin-top:6px' }, h('b', {}, `لسه مادخلوش (${out.length}): `), out.map(m => m.name || m.email).join('، ') || '—'),
        h('a', { class: 'small', href: `#/${brand.id}/admin` }, 'سجل النشاط والجلسات في الإدارة ←'));
    }).catch(() => teamBox.replaceChildren());
  }

  // المتوصّل فعلًا بس: منصات البيع اللي حالتها متوصلة، والإعلانات اللي حسابات البراند بتاعتها بتتسحب
  const chipsBox = h('div', { class: 'chips' });
  const chip = (ch, c) => h('span', { class: 'chip' }, c?.icon || '🔌', ' ', c?.name || ch.type, ch.label ? h('small', {}, ' ', ch.label) : null);
  const drawChips = slots => {
    const list = (brand.channels || []).filter(ch => {
      const c = CONNECTORS[ch.type];
      if (ch.status === 'off') return false;
      if (c?.kind === 'ads') return !!AD_SLOTS[ch.type] && AD_SLOTS[ch.type].some(x => slots.includes(x));
      return ch.status === 'live' || ch.status === 'on';
    });
    chipsBox.replaceChildren(...(list.length ? list.map(ch => chip(ch, CONNECTORS[ch.type])) : [h('span', { class: 'muted small' }, 'مفيش قنوات متوصلة لسه.')]));
  };
  drawChips([]);
  if (roleIn(member, brand.id, 'ads')) store.call('getAdsDay', { brandId: brand.id, date: yday }).then(r => drawChips(r.apiSlots || [])).catch(() => {});
  wrap.append(card('القنوات المتوصّلة', chipsBox));
  return wrap;
}

const kpi = (label, value) => h('div', { class: 'kpi' }, h('b', {}, value), h('span', {}, label));

// ===== مهامي من كل الأنظمة =====
// دخول تطبيق المبيعات بنفس الشخص (الدخول الموحد) عشان نقرا المستني منه بصلاحياته هو
const salesDb = store => remoteDb(store, 'sales');
const ryDay = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
// مهمة من مدير: العنوان والتفاصيل والميعاد ومين نزّلها، و«✓ خلصت» (السيرفر بيبلّغ اللي نزّلها)
// قايمة المستني منك (مهام المدير + مهام الأنظمة)، نفس الشكل في الرئيسية وفي «صفحتي»
export const taskList = (store, items) => h('ul', { class: 'list tasks' }, items.map(t => t.task ? taskRow(store, t) :
  h('li', {}, h('a', { href: t.href, class: 'task-link', onclick: () => t.tab && sessionStorage.setItem('mahal_tab', t.tab) }, h('span', {}, t.icon, ' ', t.text), t.count != null ? h('b', { class: 'ff-count' + (t.warn ? ' warn' : '') }, t.count) : h('span', { class: 'muted small' }, 'افتح ←')))));

export function taskRow(store, { task: t, icon }) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
  const li = h('li', { class: 'task-own' });
  const done = h('button', { class: 'primary', onclick: async () => {
    const note = prompt('تحب تكتب ملاحظة للي نزّل المهمة؟ (اختياري)', '');
    if (note === null) return;
    done.disabled = true;
    try { await store.call('teamTask', { action: 'done', id: t.id, note }); li.replaceChildren(h('span', { class: 'muted' }, '✓ ', t.title, ' — خلصت')); }
    catch (e) { done.disabled = false; alert(e.message); }
  } }, '✓ خلصت');
  li.append(h('div', {},
    h('b', {}, icon, ' ', t.title), t.priority === 'high' ? h('span', { class: 'pill red' }, 'مهم') : null,
    t.details ? h('div', { class: 'small', style: { whiteSpace: 'pre-line' } }, t.details) : null,
    h('small', { class: 'muted' }, t.byName ? 'من ' + t.byName : '', t.due ? ' · لحد ' + t.due : '')),
    h('div', { class: 'chips' }, t.due && t.due < today ? h('span', { class: 'pill red' }, 'متأخرة') : null, done));
  return li;
}

export async function collectTasks({ store, brand, member, user, mine }) {
  // مهام نزّلها مدير (بنفسه أو عن طريق المساعد): ليها تفاصيل وميعاد وزرار «خلصت»
  const out = mine.map(t => ({ icon: moduleById(t.module)?.icon || '📌', text: t.title, href: `#/${brand.id}/${t.module || 'home'}`, task: t }));
  const em = String(user.email || '').toLowerCase(), on = id => brand.modules?.[id]?.enabled === true;
  const jobs = [];
  const fr = roleIn(member, brand.id, 'fulfillment');
  if (on('fulfillment') && fr && fr !== 'viewer') jobs.push((async () => {
    const d = await store.call('fulfillment', { brandId: brand.id, action: 'getData', args: [] });
    const O = d.orders || [], by = s => O.filter(o => o['المرحلة'] === s).length;
    const href = `#/${brand.id}/fulfillment`;
    const tr = by('بانتظار تأكيد التحويل'), wait = by('بانتظار الإصدار');
    const bundles = (d.bundles || []).filter(b => !/اتبعت/.test(String(b['الحالة'] || '')) && (b['رابط البوليصات'] || b['رابط الفواتير'])).length;
    if (wait && fr === 'manager') out.push({ icon: '🧾', text: 'طلبات مستنية إصدار', count: wait, href }); // لمين يقدر يصدر بس
    if (tr && fr === 'manager') out.push({ icon: '🏦', text: 'تحويلات مستنية تأكيد', count: tr, href, warn: true });
    if (bundles) out.push({ icon: '📤', text: 'تجميعات جاهزة تتبعت للمندوب', count: bundles, href, warn: true });
  })().catch(() => {}));
  const sr = roleIn(member, brand.id, 'sales');
  if (on('sales') && sr && sr !== 'viewer') jobs.push((async () => {
    const { F, db } = await salesDb(store);
    const g = async q => { try { return (await F.getDocs(q)).docs.map(x => x.data()); } catch { return []; } };
    const today = ryDay(), href = `#/${brand.id}/sales`;
    const [carts, fus, leads] = await Promise.all([
      g(F.query(F.collection(db, 'carts'), F.where('rep', '==', em), F.where('outcome', '==', 'open'))),
      g(F.query(F.collection(db, 'followups'), F.where('rep', '==', em), F.where('status', '==', 'open'))),
      g(F.query(F.collection(db, 'leads'), F.where('rep', '==', em), F.where('status', '==', 'open')))]);
    const c = carts.filter(k => !k.st || k.st === 'new' || (k.next && k.next <= today)).length;
    const f = Math.min(fus.filter(x => x.due <= today).length, 10);
    const l = leads.filter(x => !x.until || x.until >= today).length;
    if (c) out.push({ icon: '🛒', text: 'سلات متروكة تكلّمها', count: c, href, warn: true });
    if (f) out.push({ icon: '⭐', text: 'عملاء تسألهم عن رضاهم', count: f, href });
    if (l) out.push({ icon: '🔁', text: 'متابعات مفتوحة', count: l, href });
    if (!c && !f && !l) out.push({ icon: '👥', text: 'عملاء النهارده في المبيعات', href });
  })().catch(() => {}));
  const ir = roleIn(member, brand.id, 'influencers');
  if (on('influencers') && ir && ir !== 'viewer') jobs.push((async () => { // البلوجرز: المتأخر والشغال والمستني دفع
    const M = await import('./influencers/model.js');
    const cs = (await store.mdocs(brand.id, 'influencers', 'collabs').catch(() => [])).filter(c => !c.deleted);
    const href = `#/${brand.id}/influencers`, day = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
    const late = cs.filter(c => M.isOverdue(c, day)).length;
    const going = cs.filter(c => !['done', 'cancelled'].includes(c.stage)).length;
    const unpaid = ir === 'manager' ? cs.filter(c => !c.paid && (M.n(c.fee) || M.n(c.commissionPct)) && ['published', 'done'].includes(c.stage)).length : 0;
    if (late) out.push({ icon: '⏰', text: 'تعاونات بلوجرز متأخرة عن ميعاد النشر', count: late, href, warn: true });
    if (unpaid) out.push({ icon: '💳', text: 'تعاونات اتنشرت ومستنية الدفع', count: unpaid, href, warn: true });
    out.push({ icon: '🤳', text: going ? 'تعاونات البلوجرز الشغالة' : 'البلوجرز: ابدأ أول تعاون', count: going || null, href });
  })().catch(() => {}));
  const pr = roleIn(member, brand.id, 'products');
  if (on('products') && pr && pr !== 'viewer') out.push({ icon: '🏷️', text: pr === 'approver' || pr === 'manager' ? 'منتجات مستنية اعتمادك' : 'منتجات مستنية شغلك', href: `#/${brand.id}/products` });
  const cr = roleIn(member, brand.id, 'content');
  if (on('content') && cr && cr !== 'viewer') out.push({ icon: '🎬', text: cr === 'approver' || cr === 'manager' ? 'أفكار ومحتوى مستني قرارك' : 'مهامك في استوديو المحتوى', href: `#/${brand.id}/content` });
  const ar = roleIn(member, brand.id, 'ads');
  if (on('ads') && ar && ar !== 'viewer') jobs.push((async () => { // تنبيه لو صرف امبارح لسه ماتسجلش
    const y = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(Date.now() - 864e5));
    let missing = true, manual = true;
    try {
      const r = await store.call('getAdsDay', { brandId: brand.id, date: y }); const d = r.saved || (r.sheet?.ok ? r.sheet.day : null);
      // المنصات اللي متربطة صرفها بييجي لوحده؛ التنبيه بس لو فيه منصة لسه بتتسجل باليد
      const api = new Set(r.apiSlots || []), left = MANUAL_SLOTS.filter(p => !api.has(p));
      manual = left.length > 0;
      missing = !left.some(p => parseFloat(d?.plat?.[p]?.spend) > 0);
    } catch { }
    if (!manual) return;
    out.push(missing ? { icon: '📊', text: 'صرف الإعلانات بتاع امبارح لسه ماتسجلش', count: '!', warn: true, tab: 'entry', href: `#/${brand.id}/ads` } : { icon: '📊', text: 'صرف امبارح متسجّل ✓ سجّل النهارده آخر اليوم', tab: 'entry', href: `#/${brand.id}/ads` });
  })());
  await Promise.all(jobs);
  return out.sort((a, b) => (b.count != null) - (a.count != null));
}
