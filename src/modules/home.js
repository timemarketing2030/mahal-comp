import { readPlan } from '../core/salla-plan.js';
import { askDueBtn, canAskDue, dueAskBox, movedText } from '../core/task-due.js';
import { h, card, money, empty, dateShort, brandLogo } from '../core/ui.js';
import { uiCopy, uiError, uiPrompt } from '../core/dialog.js';
import { isHandPost, handPostBox } from '../core/hand-post.js';
import { CONNECTORS } from '../connectors/index.js';
import { moduleById, navOf } from './index.js';
import { roleIn, hasRoleIn, modulesFor, productChannels, inFocus, hasFocus, isFollower, seesOrders, leadsBrand, isLeader, workBrands } from '../core/permissions.js';
import { skipSet, isMirror } from '../core/mirror.js';
import { remoteDb } from '../core/remote.js';
import { canIssue } from '../core/rules.js';
import { chatAboutTask } from '../core/chat.js';
import { doneToast, reopenBtn } from '../core/task-undo.js';
import { startBtn, linkBtn, kidsList, closeOk } from '../core/task-link.js';
import { planHref, planLabel } from '../shared/task-link.js';
import { taskSteps } from '../core/task-steps.js';
import { uploadBox, swapOk } from '../core/task-files.js';
import { execBtn } from '../core/task-crew.js';
import { canGet, gotBtn, markViewed } from '../core/task-stage.js';
import { openTask, taskCtx, taskTitle } from '../core/task-card.js';
import { placeLink } from '../core/task-place.js';
import { recentOrders } from './order-items.js';
import { STATUS } from './orders.js';

// طلب اتصدر خلاص (نفس تعبير شاشة التجهيز)
const ISSUED = /حالته في سلة|ليه بوليصة|واتصدر|دخل التجميعة|عند المحل/;

// قنوات الإعلانات ← خانات الصرف اللي بترجع من getAdsDay (apiSlots) لما حساب البراند يتسحب
const MANUAL_SLOTS = ['google', 'fbnew', 'fbre', 'snap', 'tiktok'];
const SLOT_NAMES = { google: 'جوجل', fbnew: 'ميتا', fbre: 'ميتا', snap: 'سناب', tiktok: 'تيك توك' };
const AD_SLOTS = { meta_ads: ['fbnew', 'fbre'], google_ads: ['google'], tiktok_ads: ['tiktok'], snap_ads: ['snap'] };

export async function render(ctx) {
  const { store, brand, member, user } = ctx;
  // المالك مراقب: رئيسية البراند عنده إجابات أسئلته بس (لوحة المالك)، مش مهام وتفاصيل تشغيل
  if (member?.isOwner && !member?.isAdmin) return (await import('./owner.js')).renderBrand(ctx);
  const [tasks, orders] = await Promise.all([
    store.tasks(user.email),
    roleIn(member, brand.id, 'orders') ? store.orders(brand.id, { limit: 200 }) : Promise.resolve([]),
  ]);
  const mine = tasks.filter(t => !t.brandId || t.brandId === brand.id); // مهمة من غير براند بتظهر في كل براند
  markViewed(store, user, mine);
  const ry = t => new Date(new Date(t).getTime() + 3 * 36e5).toISOString().slice(0, 10); // يوم الرياض
  const today = ry(Date.now()), yday = ry(Date.now() - 864e5);
  // طلبات «النسخة» (طلب منصة تانية متعمل في المتجر بريال) مابتتحسبش: الأصلي بييجي من منصته
  const skip = skipSet(brand);
  const real = orders.filter(o => !isMirror(o, skip));
  const todays = real.filter(o => o.createdAt && ry(o.createdAt) === today);
  const live = real.filter(o => !['cancelled', 'refunded', 'failed'].includes(o.status));

  const wrap = h('div', { class: 'grid' });
  wrap.append(card(`أهلاً ${member.name || ''} 👋`,
    h('p', { class: 'muted' }, `${brand.name}${brand.tagline ? ' · ' + brand.tagline : ''}`),
    leadsBrand(member, brand) && !user.realEmail ? h('a', { class: 'btn primary', href: `#/${brand.id}/brandtasks` }, '✅ نزّل مهمة لفريقك') : null));

  // «مهامي»: المستني منك في كل نظام (تجهيز الطلبات والمبيعات من بياناتهم الحقيقية، والباقي لينك مباشر)
  const box = h('div', {}, h('div', { class: 'muted small' }, 'بيجمع المستني منك من الأنظمة…'));
  wrap.append(card('مهامي', box));
  const board = items => taskBoard(store, brand, member, items, { tiles: false, links: true });
  collectTasks({ store, brand, member, user, mine, onPart: items => items.length && box.replaceChildren(board(items), stillLoading()) }).then(items => {
    box.replaceChildren(items.length ? board(items) : empty('مفيش حاجة مستنياك دلوقتي 🎉'));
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

  // آخر الطلبات بصور المنتجات والكمية والإجمالي (مدير البراند ومدير الطلبات ومدير النظام؛ المالك في owner.js)
  if (or === 'manager' && seesOrders(member, brand)) {
    const last = h('div', {}, h('div', { class: 'muted small' }, 'بيحمّل…'));
    wrap.append(h('section', { class: 'card ro-card' }, h('h3', {}, 'آخر الطلبات ', h('a', { class: 'small', href: `#/${brand.id}/orders` }, 'كل الطلبات ←')), last));
    recentOrders({ store, member, brand, list: orders, STATUS }).then(el => last.replaceChildren(el));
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
        h('a', { class: 'small', href: '#/all/admin/log' }, 'سجل النشاط والجلسات في الإدارة ←'));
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
const salesDb = (store, brand) => remoteDb(store, 'sales', brand);
const ryDay = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
// مهمة من مدير: العنوان والتفاصيل والميعاد ومين نزّلها، و«✓ خلصت» (السيرفر بيبلّغ اللي نزّلها)
// قايمة المستني منك (مهام المدير + مهام الأنظمة)، نفس الشكل في الرئيسية وفي «صفحتي»
export const taskList = (store, items, opts) => h('ul', { class: 'list tasks' }, items.map(t => t.task ? taskRow(store, t, opts) :
  h('li', {}, h('a', { href: t.href, class: 'task-link', onclick: () => t.tab && sessionStorage.setItem('mahal_tab', t.tab) }, h('span', {}, t.icon, ' ', t.text), t.count != null ? h('b', { class: 'ff-count' + (t.warn ? ' warn' : '') }, t.count) : h('span', { class: 'muted small' }, 'افتح ←')))));

// طلب محوّل من التجهيز: رسالة العميل ولينك سلة و«تم» اللي بيرجّع الطلب لقايمة الإصدار
const isHandoff = t => t.ref?.kind === 'handoff';
function handoffLinks(t, store) {
  const x = t.handoff || t.contact || {}, phone = String(x.phone || '').replace(/\D/g, '').replace(/^05/, '9665');
  return h('div', { class: 'chips ho-links' },
    phone ? h('a', { class: 'btn small primary', href: `https://wa.me/${phone}?text=${encodeURIComponent(x.text || '')}`, target: '_blank', rel: 'noopener',
      onclick: () => { if (t.ref?.kind === 'escalation') store.call('csbotAct', { brandId: t.brandId, action: 'follow', id: t.ref.id, via: 'whatsapp' }).catch(() => {}); } }, '📲 واتساب العميل') : null,
    x.text && !t.ref?.channel ? h('button', { class: 'btn small', onclick: async e => { const b = e.currentTarget; try { await navigator.clipboard.writeText(x.text); b.textContent = '✓ اتنسخت'; } catch { uiCopy('انسخها من هنا:', x.text); } } }, '📋 نسخ الرسالة') : null,
    /^https:\/\//.test(x.salla || '') ? h('a', { class: 'btn small', href: x.salla, target: '_blank', rel: 'noopener' }, '🛒 افتح في سلة') : null,
    /^https:\/\//.test(x.link || '') ? h('a', { class: 'btn small', href: x.link, target: '_blank', rel: 'noopener' }, `🛒 افتح في ${x.site || 'المنصة'}`) : null);
}

// طلب تحويل بنكي عمله الفريق: بدل «تم» واحدة، قرارين
const CHOICES = [
  { id: 'sure', cls: 'primary', label: '✅ متأكد من التحويل', title: 'متأكد إن الفلوس وصلت؟', text: 'الطلب هيبقى جاهز للإصدار على طول، من غير تأكيد المالك. اكتب ملاحظة لو تحب (اختياري).', ok: 'متأكد', after: 'متأكد، وراح للإصدار' },
  { id: 'owner', cls: 'btn', label: '🏦 محتاج تأكيد المالك', title: 'محتاج تأكيد المالك؟', text: 'الطلب هيرجع لمسؤول التجهيز ومعاه رسالة المالك جاهزة، ومش هيتصدر قبل التأكيد. اكتب ملاحظة لو تحب (اختياري).', ok: 'ابعته للتأكيد', after: 'راح لتأكيد المالك' },
];
// onState(done): اللي عارض السطر بيرسم نفسه (قايمة النهارده). inList: العنوان والمراحل معروضين فوق السطر، فهنا التفاصيل بس
export function taskRow(store, { task: t, icon }, { onState = null, inList = false, lead = false, onChange = null } = {}) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
  const li = h('li', { class: 'task-own' });
  const choose = isHandoff(t) && t.ref.what === 'teamTransfer';
  const finish = (btn, c) => async () => {
    if (!await closeOk(t) || !await swapOk(t)) return;
    const sent = !!t.files?.length;
    const note = isHandPost(t) ? '' : c ? await uiPrompt(c.text, '', { title: c.title, long: true, ok: c.ok }) : await uiPrompt(isHandoff(t) ? 'خلصت مع العميل؟ اكتب ملاحظة للتجهيز لو تحب (اختياري)، والطلب هيرجع لقايمة الإصدار.' : sent ? 'تبعت الشغل للاعتماد؟ اكتب ملاحظة للي هيراجعه لو تحب (اختياري).' : 'تحب تكتب ملاحظة للي نزّل المهمة؟ (اختياري)', '', { long: true, ok: isHandoff(t) ? 'رجّعه للإصدار' : sent ? '📤 ابعته' : '✓ خلصت' });
    if (note === null) return;
    const lock = v => [...btn.parentNode.querySelectorAll('button')].forEach(b => { b.disabled = v; });
    lock(true);
    try {
      await store.call('teamTask', { action: 'done', id: t.id, note, ...(c ? { decision: c.id } : {}) });
      t.done = true;
      if (onState) { doneToast(store, t, () => onState(false)); return onState(true); }
      const was = [...li.childNodes], back = () => { t.done = false; lock(false); li.replaceChildren(...was); };
      doneToast(store, t, back);
      li.replaceChildren(h('span', { class: 'muted' }, '✓ ', t.title, ' — ', c?.after || (sent ? 'اتبعتت للاعتماد' : 'خلصت')), reopenBtn(store, t, back), !sent && !isHandoff(t) && t.by && t.by !== 'system' ? h('button', { class: 'btn small', onclick: () => chatAboutTask(t) }, '💬 كلّم ', (t.byName || 'اللي نزّلها').split(' ')[0]) : null);
    }
    catch (e) { lock(false); uiError(e.message); }
  };
  const doneBtn = (cls, label, c) => { const b = h('button', { class: cls }, label); b.onclick = finish(b, c); return b; };
  // مهمة الخطة بتتقفل لوحدها لما الشغل يتسلّم في الاستوديو، فبدل «خلصت» زرار بيوديه هناك
  const done = planHref(t) ? [h('a', { class: 'btn primary', href: planHref(t) }, planLabel(t))] : choose ? CHOICES.map(c => doneBtn(c.cls, c.label, c)) : [doneBtn('primary', isHandoff(t) ? '✓ تم — رجّعه للإصدار' : isHandPost(t) ? '✓ نزلت' : '✓ خلصت')];
  // الشغل على الكارت: أول ما يبقى فيه ملف أو لينك، «خلصت» بتبقى «ابعت للاعتماد»
  const setDone = () => { if (choose || isHandoff(t) || isHandPost(t) || planHref(t)) return; done[0].textContent = t.files?.length ? '📤 ابعت للاعتماد' : '✓ خلصت'; };
  const work = uploadBox(store, t, { onBusy: v => done.forEach(b => { b.disabled = v; }), onChange: () => { setDone(); onChange?.(); } }); setDone();
  // «استلمت» بتعرّف اللي نزّلها إنها وصلت (في التودو الزرار على السطر نفسه)
  const seen = canGet(t) && !inList ? gotBtn(store, t, b => { b.remove(); drawWork(); }) : null;
  // بعد الاستلام: «شغال عليها» (في التودو الزرار على السطر نفسه)، وللقائد «وزّع منها» والمهام المربوطة
  const go = h('span', { class: 'chips' }), kids = h('div', {});
  const drawWork = () => { go.replaceChildren(...[inList || canGet(t) ? null : startBtn(store, t, moved), t.done ? null : execBtn(store, t, () => window.dispatchEvent(new HashChangeEvent('hashchange'))), lead ? linkBtn(store, t, moved) : null].filter(Boolean)); kids.replaceChildren(kidsList(store, t, { edit: true, after: moved }) || ''); };
  const moved = () => { drawWork(); onChange?.(); };
  // «📅 محتاج وقت»: طلب ميعاد جديد بسبب، والرد من اللي نزّلها
  const askBox = h('div', {}), wait = h('span', {}), drawAsk = () => { askBox.replaceChildren(dueAskBox(store, t) || ''); wait.replaceChildren(canAskDue(t, t.assignee) && !t.dueAsk ? askDueBtn(store, t, drawAsk) : ''); };
  drawAsk(); drawWork();
  li.append(h('div', {},
    inList ? (isHandPost(t) ? null : placeLink(t, taskCtx(), { cls: 'td-open' }))
      // العنوان بيفتح كارت المهمة نفسه (ومنه مكان الشغل). اللي ليه شاشة جاهزة (خطة، طلب محوّل، سكريبتات) بيفضل يودّي على قسمه
      : t.brandId && (planHref(t) || isHandoff(t) || t.ref?.kind === 'infScripts') ? h('a', { class: 'task-title', href: planHref(t) || `#/${t.brandId}/${t.module || 'home'}` }, String(t.title || '').startsWith(icon) ? '' : icon + ' ', t.title)
      : isHandPost(t) ? h('b', {}, String(t.title || '').startsWith(icon) ? '' : icon + ' ', t.title)
      : h('div', { class: 'tk-head' }, String(t.title || '').startsWith(icon) ? null : h('span', {}, icon), taskTitle(t, { after: onChange })), t.priority === 'high' && !inList ? h('span', { class: 'pill red' }, isHandoff(t) ? '🔴 أهمية قصوى' : 'مهم') : null,
    t.ref?.kind === 'infScripts' ? h('div', { class: 'chips' }, h('button', { class: 'primary', onclick: () => import('./influencers/scripts.js').then(m => m.openScripts({ store, brandId: t.brandId, id: t.ref.id })) }, '✍️ افتح جدول السكريبتات'))
      : t.ref && !isHandoff(t) && !['escalation', 'plan', 'pieceEdit', 'socialHand'].includes(t.ref.kind) ? h('div', { class: 'small' }, '📝 ملاحظة على: ', h('b', {}, t.ref.label)) : null,
    isHandoff(t) && t.handoff?.reason ? h('div', { class: 'ho-why' }, 'متحوّل ليه: ', h('b', {}, t.handoff.reason)) : null,
    isHandoff(t) || t.contact ? handoffLinks(t, store) : null,
    t.assignNote ? h('div', { class: 'ho-why' }, '↪️ ', h('b', { class: 'no-dialect' }, t.assignNote.byName || 'المدير'), ' وجّهها لك من ', h('b', { class: 'no-dialect' }, t.assignNote.from), t.assignNote.text ? [': ', h('b', { class: 'no-dialect', dir: 'auto' }, t.assignNote.text)] : null) : null,
    t.details ? h('div', { class: 'small', style: { whiteSpace: 'pre-line' } }, t.details) : null,
    isHandPost(t) ? handPostBox(t) : null,
    !inList && t.steps?.length ? taskSteps(store, t) : null,
    t.reworkNote ? h('div', { class: 'ho-why' }, '↩️ رجعت للتعديل: ', h('b', {}, t.reworkNote)) : null,
    work,
    t.follow ? h('div', { class: 'small muted' }, '👁️ ', h('b', { class: 'no-dialect' }, t.followName), ' بيتابعها معاك، والشغل بيعدّي عليه الأول.') : null,
    ' ', h('small', { class: 'muted' }, [t.byName ? 'من ' + t.byName : '', t.due ? 'لحد ' + t.due : '', movedText(t)].filter(Boolean).join(' · ')), h('button', { type: 'button', class: 'tk-more-b', onclick: () => openTask(t, { after: onChange }) }, '🕘 الكارت والسجل'), askBox, kids),
    h('div', { class: 'chips' }, t.due && t.due < today ? h('span', { class: 'pill red' }, 'متأخرة') : null, seen, go,
      t.by && t.by !== 'system' && !isHandoff(t) ? h('button', { class: 'btn', title: 'ابعت رسالة في الشات عن المهمة دي', onclick: ev => chatAboutTask(t, ev) }, '💬 ', (t.byName || 'اللي نزّلها').split(' ')[0]) : null, wait, ...done));
  return li;
}

// تصعيد متأخر: عدّى ميعاده، أو من غير ميعاد وفاتله يوم
const overdue = e => e.dueAt ? Date.parse(e.dueAt) < Date.now() : Date.now() - Date.parse(e.createdAt || e.firstSeen || Date.now()) > 864e5;
const daysSince = iso => iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 864e5)) : 0;

// المنتجات: عدد اللي مستني الشخص ده في رحلة المنتج (نفس «مطلوب مني»)، ولمدير القسم: أكتر مرحلة واقف عندها شغل
async function productTasks({ store, brand, member, em, pr, out, stat }) {
  const owner = member?.isOwner && !member?.isAdmin;
  let reqOk = true;
  const [J, items, cfgs, reqs] = await Promise.all([import('./products/journey.js'),
    store.mdocs(brand.id, 'products', 'items'), store.mdocs(brand.id, 'products', 'config').catch(() => []), store.mdocs(brand.id, 'products', 'requests').catch(() => { reqOk = false; return []; })]);
  const raw = cfgs.find(x => x.id === 'journey');
  if (!raw) return;
  const cfg = J.normalize(raw), live = items.filter(x => !x.deleted), rq = reqs.map(r => ({ ...r, code: r.code || r.id }));
  const href = `#/${brand.id}/products`;
  const mine = J.myTasks(cfg, { email: em }, rq, live);
  // المنتج اللي في الرحلة حاجة، واقتراح منتج جديد لسه مابدأش حاجة تانية: كل واحد بسطره وباسم المرحلة اللي واقف عندها
  const its = mine.filter(t => t.kind === 'item'), rqs = mine.filter(t => t.kind !== 'item');
  if (reqOk) stat?.set('products.mine', mine.length);
  const under = t => ({ text: t.doc.name || t.doc.sku || t.doc.code || t.id, sub: [t.step.name, daysSince(t.since) > 0 ? `من ${daysSince(t.since)} يوم` : ''].filter(Boolean).join(' · '), href, tab: 'journey:mine', item: t.kind === 'item' ? `${t.id}:${t.step.id}` : null });
  stat?.set('list:products.mine', mine.map(t => under(t)));
  if (its.length) { const st = [...new Set(its.map(t => t.step.name))]; out.push({ icon: '🏷️', text: st.length === 1 ? `منتجات مستنياك في «${st[0]}»` : 'منتجات مستنية شغلك', count: its.length, href, tab: 'journey:mine', warn: true, list: its.map(under) }); }
  const byStep = new Map(); for (const t of rqs) byStep.set(t.step.id, [...(byStep.get(t.step.id) || []), t]);
  for (const l of byStep.values()) out.push({ icon: '💡', text: `اقتراحات منتجات جديدة مستنية «${l[0].step.name}»`, count: l.length, href });
  // مدير القسم والمتابع (مشاهد مالوش مرحلة في الرحلة): المنتجات واقفة فين وعند مين. اللي عليه مرحلة بيشوف شغله بس.
  if (pr !== 'manager' && pr !== 'viewer') return;
  if (pr === 'viewer' && J.dutiesOf(cfg, em).length) return;
  const all = J.myTasks(cfg, { email: em }, rq, live, { all: true }).filter(t => t.kind === 'item');
  // المنتج ممكن يكون واقف عند كذا مرحلة مع بعض: سطر واحد للمنتج، وكل مرحلة ومعاها صاحبها
  const at = new Map(); for (const t of all) at.set(t.id, [...(at.get(t.id) || []), t]);
  const whoAt = t => { const n = J.peopleOf(cfg, t.step.id).map(e => cfg.names?.[e] || e.split('@')[0]).join('، '); return t.step.name + (n ? ` (${n})` : ''); };
  stat?.set('list:products.stuck', [...at.values()].map(l => ({ ...under(l[0]), sub: [l.map(whoAt).join('، '), daysSince(l[0].since) > 0 ? `من ${daysSince(l[0].since)} يوم` : ''].filter(Boolean).join(' · ') })));
  if (pr === 'viewer') {
    const going = new Set(all.map(t => t.id)).size, lateN = new Set(all.filter(t => daysSince(t.since) >= 3).map(t => t.id)).size;
    if (going) out.push({ icon: '🧭', text: 'منتجات في الطريق في رحلة المنتج', count: going, href, kind: 'team' });
    if (lateN) out.push({ icon: '⏰', text: 'منتجات متأخرة (واقفة 3 أيام أو أكتر)', count: lateN, href, warn: true, kind: 'team' });
  } else {
    // اللي خلص رحلته ومستني يتحدد يترفع على أنهي منصات (لمدير القسم، مش للمالك المراقب)
    const { undecided } = await import('./products/targets.js'), wait = owner || hasFocus(member, brand.id) ? 0 : undecided(live, productChannels(member, brand)).length;
    if (wait) out.push({ icon: '🎯', text: 'منتجات خلصت رحلتها ومستنية تحدد تترفع فين', count: wait, href, tab: 'journey:where' });
  }
  const by = {};
  for (const t of all) (by[t.step.id] ||= { step: t.step, n: 0, oldest: t.since }).n++, by[t.step.id].oldest = [by[t.step.id].oldest, t.since].filter(Boolean).sort()[0];
  const top = Object.values(by).sort((a, b) => b.n - a.n)[0];
  if (!top || top.n < 3) return;
  const names = J.peopleOf(cfg, top.step.id).map(e => cfg.names?.[e] || e.split('@')[0]).join('، ');
  const d = daysSince(top.oldest);
  out.push({ icon: top.step.icon || '🚧', text: `منتجات واقفة عند «${top.step.name}»${names ? ' (' + names + ')' : ''}${d ? ' من ' + d + ' يوم' : ''}`, count: top.n, href, warn: d >= 3, kind: 'team' });
}

// ===== لوحة الشخص في براند: أقسامه (اختصارات بعدّاد) + شغله مقسّم حسب القسم + متابعة فريقه لو مدير =====
// كل سطر لينك بيودّي على مكانه بالظبط (القسم والتاب). الترتيب: اللي عليه تنبيه الأول.
const TILES_MAX = 6;
const modOf = t => { const id = t.mod || (t.task ? t.task.module : null) || String(t.href || '').split('/')[2] || 'home'; return moduleById(id)?.under || id; }; // الطلبات بتتعدّ على «المنصات»
const jump = t => () => t.tab && sessionStorage.setItem('mahal_tab', t.tab);
const rowOf = (store, t, opts) => t.task ? taskRow(store, t, opts) : h('li', {}, h('a', { href: t.href, class: 'task-link', onclick: jump(t) },
  h('span', {}, t.icon, ' ', t.text), t.count != null && t.count !== 0 ? h('b', { class: 'ff-count' + (t.warn ? ' warn' : '') }, t.count) : h('span', { class: 'muted small' }, 'افتح ←')));
export function taskBoard(store, brand, member, items, { tiles = true, links = false, loading = false, up = null } = {}) {
  const lead = isLeader(member);
  const mods = modulesFor(member, brand).filter(m => m.scope === 'brand' && m.id !== 'home' && !m.under);
  const team = items.filter(t => t.kind === 'team');
  const work = items.filter(t => t.kind !== 'team' && (t.task || t.count != null));
  const plain = items.filter(t => t.kind !== 'team' && !t.task && t.count == null);
  const by = new Map();
  // اللي ليه صفحة «الطلبات» لوحدها: طلباته بتتعدّ عليها مش على «المنصات»
  const keyOf = t => mods.some(m => m.id === 'orders') && /\/orders$/.test(t.href || '') ? 'orders' : modOf(t);
  for (const t of work) { const k = keyOf(t); if (!by.has(k)) by.set(k, []); by.get(k).push(t); }
  const num = id => (by.get(id) || []).reduce((n, t) => n + (t.task ? 1 : Number.isFinite(+t.count) ? +t.count : 1), 0);
  const hot = id => (by.get(id) || []).some(t => t.warn || t.task);
  const el = h('div', { class: 'my-board' });
  if (tiles && mods.length) {
    // أقسام شغله الأول (مرتبة بالمستني)، وبعدها أقسام المتابعة (قراية بس)
    const role = m => (m.brandLeaders ? 'manager' : null) || roleIn(member, brand.id, m.id) || (m.follows && roleIn(member, brand.id, m.follows));
    const watch = m => role(m) === 'viewer' || !role(m);
    const sorted = [...mods].sort((a, b) => !!b.pin - !!a.pin || watch(a) - watch(b) || num(b.id) - num(a.id));
    const tile = m => h('a', { class: 'my-tile' + (watch(m) ? ' watch' : '') + (hot(m.id) ? ' hot' : ''), href: `#/${brand.id}/${m.id}`, title: watch(m) ? 'متابعة (قراية بس)' : 'قسم شغلك' },
      h('span', { class: 'ic' }, navOf(m).icon), h('span', { class: 'nm' }, navOf(m).name), num(m.id) ? h('b', { class: 'ff-count' + (hot(m.id) ? ' warn' : '') }, num(m.id)) : watch(m) ? h('small', { class: 'muted' }, 'متابعة') : null);
    // اللي عنده أقسام كتير (مدير براند مثلًا): الأقسام اللي فيها حاجة مستنياه بس تبان، والباقي مطوي تحت «باقي الأقسام»
    const busy = sorted.filter(m => num(m.id) || m.pin), rest = sorted.filter(m => !num(m.id) && !m.pin); // pin: ظاهر دايمًا (الطلبات لمدير البراند)
    if (sorted.length > TILES_MAX && !loading) {
      if (busy.length) el.append(h('div', { class: 'my-tiles' }, busy.map(tile)));
      el.append(h('details', { class: 'my-more', open: !busy.length || null }, h('summary', {}, busy.length ? `باقي الأقسام (${rest.length})` : `أقسامك (${rest.length})`), h('div', { class: 'my-tiles' }, rest.map(tile))));
    } else el.append(h('div', { class: 'my-tiles' }, sorted.map(tile)));
  }
  const group = (title, href, rows) => h('section', { class: 'my-group' },
    h('h4', {}, href ? h('a', { href }, title, h('span', { class: 'muted small' }, ' ←')) : title), h('ul', { class: 'list tasks' }, rows));
  // up: الأقسام اللي شغلها متجمّع فوق في كارت كل البراندات (sharedBoard)، فهنا عدّادها بس
  let moved = 0;
  if (up) for (const [k, l] of [...by]) { const rest = l.filter(t => !inShared(up, t)); moved += l.length - rest.length; if (rest.length) by.set(k, rest); else by.delete(k); }
  // طلبات محوّلة من التجهيز: أهمية قصوى، فوق أي شغل تاني
  const urgent = work.filter(t => t.task && isHandoff(t.task) && !(up && inShared(up, t)));
  if (urgent.length) el.append(h('div', { class: 'my-groups' }, group(`🔴 أهمية قصوى: طلبات واقفة على ردك (${urgent.length})`, null, urgent.map(t => rowOf(store, t, { lead })))));
  for (const [k, l] of [...by]) { const rest = l.filter(t => !urgent.includes(t)); if (rest.length) by.set(k, rest); else by.delete(k); }
  const order = [...by.keys()].sort((a, b) => hot(b) - hot(a) || num(b) - num(a));
  if (order.length) el.append(h('div', { class: 'my-groups' }, order.map(k => { const m = moduleById(k); return group(`${m ? navOf(m).icon : '📌'} ${m ? navOf(m).name : 'مهام'}`, m ? `#/${brand.id}/${k}` : null, by.get(k).sort((a, b) => !!b.warn - !!a.warn).map(t => rowOf(store, t, { lead }))); })));
  else if (tiles && !loading && !urgent.length) el.append(h('p', { class: 'muted small' }, moved ? 'شغلك المستني هنا متجمّع فوق مع باقي البراندات ⬆️' : 'مفيش حاجة مستنياك هنا دلوقتي 👌 — ادخل على أي قسم من فوق.'));
  if (team.length) el.append(group('👀 متابعة فريقك (واقف عند غيرك)', null, team.map(t => rowOf(store, t, { lead }))));
  if (links && plain.length) el.append(group('اختصارات', null, plain.map(t => rowOf(store, t, { lead }))));
  return el;
}

// ===== الشغل المجمّع: اللي نفس شغله في أكتر من براند بيلاقيه في مكان واحد (طلب اسلام 31-12) =====
// كارت لكل نوع شغل (تجهيز الطلبات، المحتوى، المخزون…) وتحته كل براند واللي مستني فيه. بالدور لأي حد وأي براند، من غير إعداد.
// keys: الأقسام اللي دوره فيها شغل في أكتر من براند، أو عليه مهام مباشرة عليها من أكتر من براند. الطلبات المحوّلة (أهمية قصوى) بتطلع الأول دايمًا.
const URGENT = 'urgent';
export function sharedKeys(member, brands, tasks = []) {
  const by = new Map();
  for (const t of tasks) if (t.brandId && !isHandoff(t)) { const k = modOf({ task: t }); by.set(k, (by.get(k) || new Set()).add(t.brandId)); }
  const mods = [...new Set(brands.flatMap(b => modulesFor(member, b).map(m => m.id)))].filter(id => workBrands(member, brands, id).length > 1);
  return new Set([URGENT, ...mods, ...[...by].filter(([, s]) => s.size > 1).map(([k]) => k)]);
}
const inShared = (keys, t) => t.kind !== 'team' && (t.task || t.count != null) && keys.has(t.task && isHandoff(t.task) ? URGENT : modOf(t));
const LIST_MAX = 8, opened = new WeakSet(); // opened: اللي مفتوح يفضل مفتوح لما قسم تاني يوصل والكارت يترسم من جديد
// «اعرضهم»: الحاجات نفسها بأساميها تحت العدد. more: بتتجاب من السيرفر أول ما تتفتح بس
function peek(t) {
  if (!t.list?.length && !t.more) return null;
  const ul = h('ul', { class: 'my-peek' }), fill = l => ul.replaceChildren(...(l.length ? [...l.slice(0, LIST_MAX).map(x => h('li', {}, h('a', { href: x.href || t.href, onclick: jump(x) }, x.text, x.sub ? h('small', { class: 'muted' }, ' · ', x.sub) : null))),
    l.length > LIST_MAX ? h('li', {}, h('a', { href: t.href, onclick: jump(t) }, `و${l.length - LIST_MAX} كمان ←`)) : ''] : [h('li', { class: 'muted' }, 'مفيش حاجة مستنية دلوقتي.')]));
  let got = false;
  return h('details', { class: 'my-peek-box', open: opened.has(t) || null, ontoggle: async e => {
    const on = e.currentTarget.open; on ? opened.add(t) : opened.delete(t);
    if (!on || got) return; got = true;
    if (t.list) return fill(t.list);
    ul.replaceChildren(h('li', { class: 'muted' }, '⏳ بيحمّل…'));
    try { fill(t.list = await t.more()); } catch (x) { got = false; ul.replaceChildren(h('li', {}, '⚠️ ' + x.message)); }
  } }, h('summary', {}, 'اعرضهم'), ul);
}
// got: Map براند ← مهامه اللي اتجمّعت لحد دلوقتي
export function sharedBoard(store, member, brands, got, keys) {
  const lead = isLeader(member), secs = new Map(), n = l => l.reduce((s, t) => s + (t.task ? 1 : Number.isFinite(+t.count) ? +t.count : 1), 0);
  for (const b of brands) for (const t of got.get(b.id) || []) if (inShared(keys, t) && !t.task?.done) {
    const k = t.task && isHandoff(t.task) ? URGENT : modOf(t), s = secs.get(k) || new Map(); secs.set(k, s); s.set(b, [...(s.get(b) || []), t]);
  }
  if (!secs.size) return null;
  const hubOf = k => modulesFor(member, { id: 'all', modules: {} }).find(m => m.workIn === k && workBrands(member, brands, k).length > 1); // القسم ليه شاشة مجمّعة
  const all = k => [...secs.get(k).values()].flat(), hot = k => k === URGENT ? 2 : all(k).some(t => t.warn || t.task) ? 1 : 0;
  return h('div', { class: 'my-groups my-shared' }, [...secs.keys()].sort((a, b) => hot(b) - hot(a) || n(all(b)) - n(all(a))).map(k => {
    const m = moduleById(k), named = m && k !== 'home';
    return h('section', { class: 'my-group' + (k === URGENT ? ' urgent' : '') },
      h('h4', {}, k === URGENT ? '🔴 أهمية قصوى: طلبات واقفة على ردك' : named ? `${navOf(m).icon} ${navOf(m).name}` : '📌 مهام مباشرة', ' ', h('b', { class: 'ff-count' + (hot(k) ? ' warn' : '') }, n(all(k))),
        hubOf(k) ? h('a', { class: 'my-hub small', href: `#/all/${hubOf(k).id}` }, 'افتحهم مع بعض ←') : null),
      h('div', { class: 'my-sbs' }, [...secs.get(k)].map(([b, l]) => h('div', { class: 'my-sb' },
        h('a', { class: 'my-sb-name', href: `#/${b.id}/${named ? k : 'home'}` }, brandLogo(b, 22), h('b', {}, b.name), h('span', { class: 'muted small' }, 'افتح ←')),
        h('ul', { class: 'list tasks' }, l.sort((x, y) => !!y.warn - !!x.warn).map(t => { const li = rowOf(store, t, { lead }), p = t.task ? null : peek(t); if (p) { li.classList.add('has-peek'); li.append(p); } return li; }))))));
  }));
}

// شغل تجهيز الطلبات في براند (بيتزوّد على out): لـ«صفحتي» وللشاشة المجمّعة fulfillment-hub.js. fresh: اقرا من المتجر دلوقتي
export async function fulfillmentTasks({ store, brand, member, user, out = [], stat = null, fresh = false }) {
  const fr = roleIn(member, brand.id, 'fulfillment');
  // نفس مصدر شاشة التجهيز (معاينة الإصدار من سلة + تجميعات المنصة) عشان الأرقام تبقى زيها، ونفس قاعدة «مين يقدر يصدر»
  // براند متجره مش سلة مابيتسألش عنها، وطلباته (ووكومرس، أمازون…) بتتعدّ من طلبات المنصة تحت
  const sellers = [...new Set((brand.channels || []).filter(c => CONNECTORS[c.type]?.kind === 'sales').map(c => c.type))], hasSalla = !sellers.length || sellers.includes('salla');
  const liveCh = sellers.filter(c => c !== 'salla' && brand.channels.some(x => x.type === c && (x.status === 'live' || (store.mode === 'demo' && x.status === 'on'))));
  const [p, bb, os, CI] = await Promise.allSettled([
    hasSalla ? readPlan(store, user.email, brand.id, { join: !fresh, fresh }) : { plan: [] },
    store.call('bundles', { brandId: brand.id, action: 'list' }),
    liveCh.length ? store.ordersSince(brand.id, new Date(Date.now() - 30 * 864e5).toISOString()) : [],
    liveCh.length ? import('./channel-issue.js') : null]);
  const href = `#/${brand.id}/fulfillment`, iss = canIssue(brand, member, fr), tab = 'ff:salla';
  const line = x => ({ text: [x.ref, x.customer].filter(Boolean).join(' · '), sub: [x.city, x.msg].filter(Boolean).join(' · '), href, tab });
  if (p.status === 'fulfilled') {
    const open = (p.value.plan || []).filter(x => !ISSUED.test(x.msg || ''));
    const isReady = x => x.id && !x.skip && x.ok !== false, ready = open.filter(isReady), held = open.filter(x => !isReady(x));
    if (ready.length && iss) out.push({ icon: '🧾', text: 'طلبات جاهزة للإصدار', count: ready.length, href, tab, warn: true, list: ready.map(line) });
    // المدير اللي مش هو اللي بيصدر: بيتابعها بس (مع «متابعة فريقك») مش شغله هو
    if (held.length && (iss || fr === 'manager')) out.push({ icon: '⚠️', text: iss ? 'طلبات محتاجة قرار قبل الإصدار' : 'طلبات واقفة قبل الإصدار (عند اللي بيصدر)', count: held.length, href, tab, warn: true, list: held.map(line), ...(iss ? {} : { kind: 'team' }) });
    if (stat && iss) stat.set('fulfillment.held', held.length);
    if (stat && bb.status === 'fulfilled') stat.set('fulfillment.open', (iss ? ready.length : 0) + (bb.value.bundles || []).filter(b => b.status === 'open' && b.n > 0).length);
  }
  const all = bb.status === 'fulfilled' ? bb.value.bundles || [] : [], open = all.filter(b => b.status === 'open' && b.n > 0);
  // طلبات كل منصة بتتشحن من عندنا ولسه ماتصدرتش ولا دخلت تجميعة (نفس رقم تابها في شاشة التجهيز). من غير التجميعات العدّ مايبقاش مظبوط
  let chFail = false;
  if (liveCh.length && os.status === 'fulfilled' && bb.status === 'fulfilled' && CI.status === 'fulfilled') {
    const { rulesFor, ourOpen, waitingOf, chLabel } = CI.value, { carrierOf } = await import('../shared/channel-issue-model.js'), mineOpen = ourOpen(os.value);
    for (const c of liveCh) {
      const R = rulesFor(brand, c), w = waitingOf(mineOpen, all, c, !!carrierOf(R)), own = canIssue(brand, member, fr, R), t = 'ff:' + c;
      if (w.length && (own || fr === 'manager')) out.push({ icon: CONNECTORS[c].icon, text: `طلبات ${chLabel(c)} مستنية التجهيز`, count: w.length, href, tab: t, warn: true,
        list: w.map(o => ({ text: [o.number, o.customer?.name].filter(Boolean).join(' · '), sub: o.customer?.city || '', href, tab: t })), ...(own ? {} : { kind: 'team' }) });
    }
  } else chFail = liveCh.length > 0;
  // القراية وقعت: يبان إنها ماتقرتش، بدل ما البراند يبان إنه مالوش طلبات
  if (iss && (p.status !== 'fulfilled' || bb.status !== 'fulfilled' || chFail)) out.push({ icon: '⚠️', text: 'فيه طلبات ماتقرتش دلوقتي، افتح القسم وشوفها', count: '!', href });
  if (open.length) out.push({ icon: '📤', text: 'تجميعات مفتوحة تتجهّز وتتبعت', count: open.length, href, warn: true, list: open.map(b => ({ text: b.id, sub: `${b.n} طلب`, href, tab: 'ff:' + b.channel })), ...(fr === 'manager' && !iss ? { kind: 'team' } : {}) });
  return out;
}

// stat (اختياري، Map): عدّادات «قايمة النهارده». بيتكتب فيها العدد حتى لو صفر، ولما القراية تفشل مابيتكتبش حاجة
// (عشان البند مايتعلّمش «خلص» لوحده والعدد مش معروف). و'list:<العدّاد>' = الحاجات نفسها بأساميها، بتظهر تحت البند في التودو.
// onPart(items): بيتنادى كل ما قسم يجاوب، عشان القسم البطيء (إصدار سلة مثلًا) مايوقّفش الباقي
export const stillLoading = () => h('div', { class: 'muted small' }, '⏳ لسه بيجمع من باقي الأقسام…');
export async function collectTasks({ store, brand, member, user, mine, stat = null, onPart = null }) {
  // مهام نزّلها مدير (بنفسه أو عن طريق المساعد): ليها تفاصيل وميعاد وزرار «خلصت»
  const out = mine.map(t => ({ icon: moduleById(t.module)?.icon || '📌', text: t.title, href: `#/${brand.id}/${t.module || 'home'}`, task: t }));
  const em = String(user.email || '').toLowerCase(), on = id => brand.modules?.[id]?.enabled === true && inFocus(member, brand.id, id);
  const jobs = [];
  const fr = roleIn(member, brand.id, 'fulfillment');
  if (on('fulfillment') && fr && fr !== 'viewer') jobs.push(fulfillmentTasks({ store, brand, member, user, out, stat }).catch(() => {}));
  const sr = roleIn(member, brand.id, 'sales');
  if (on('sales') && sr && sr !== 'viewer') jobs.push((async () => {
    const { F, db } = await salesDb(store, brand);
    let okAll = true;
    const g = async q => { try { return (await F.getDocs(q)).docs.map(x => x.data()); } catch { okAll = false; return []; } };
    const today = ryDay(), href = `#/${brand.id}/sales`;
    const [carts, fus, leads] = await Promise.all([
      g(F.query(F.collection(db, 'carts'), F.where('rep', '==', em), F.where('outcome', '==', 'open'))),
      g(F.query(F.collection(db, 'followups'), F.where('rep', '==', em), F.where('status', '==', 'open'))),
      g(F.query(F.collection(db, 'leads'), F.where('rep', '==', em), F.where('status', '==', 'open')))]);
    const c = carts.filter(k => !k.st || k.st === 'new' || (k.next && k.next <= today)).length;
    const f = Math.min(fus.filter(x => x.due <= today).length, 10);
    const l = leads.filter(x => !x.until || x.until >= today).length;
    if (okAll) { stat?.set('sales.carts', c); stat?.set('sales.follow', f + l); }
    if (c) out.push({ icon: '🛒', text: 'سلات متروكة تكلّمها', count: c, href, warn: true });
    if (f) out.push({ icon: '⭐', text: 'عملاء تسألهم عن رضاهم', count: f, href });
    if (l) out.push({ icon: '🔁', text: 'متابعات مفتوحة', count: l, href });
    if (!c && !f && !l) out.push({ icon: '👥', text: 'عملاء النهارده في المبيعات', href });
  })().catch(() => {}));
  const ir = roleIn(member, brand.id, 'influencers');
  if (on('influencers') && ir && ir !== 'viewer') jobs.push((async () => { // البلوجرز: المتأخر والشغال والمستني دفع
    const M = await import('./influencers/model.js');
    const cs = (await store.mdocs(brand.id, 'influencers', 'collabs').catch(() => [])).filter(c => !c.deleted);
    const href = '#/all/influencers', day = new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
    const late = cs.filter(c => M.isOverdue(c, day)).length;
    const going = cs.filter(c => !['done', 'cancelled'].includes(c.stage)).length;
    const unpaid = ir === 'manager' ? cs.filter(c => !c.paid && (M.n(c.fee) || M.n(c.commissionPct)) && ['published', 'done'].includes(c.stage)).length : 0;
    if (late) out.push({ icon: '⏰', text: 'تعاونات بلوجرز متأخرة عن ميعاد النشر', count: late, href, warn: true });
    if (unpaid) out.push({ icon: '💳', text: 'تعاونات اتنشرت ومستنية الدفع', count: unpaid, href, warn: true });
    out.push({ icon: '🤳', text: going ? 'تعاونات البلوجرز الشغالة' : 'البلوجرز: ابدأ أول تعاون', count: going || null, href });
  })().catch(() => {}));
  const seo = roleIn(member, brand.id, 'seo');
  if (on('seo') && seo && seo !== 'viewer') jobs.push((async () => { // بنود السيو المفتوحة: شغل اللي ماسك السيو، ومتابعة للمدير
    // اللي ماسك السيو ده شغله؛ مدير القسم (ومدير البراند ومدير النظام) بيتابعه ويقدر يضيف بنود من تاب «شغل السيو»
    const own = seo !== 'manager';
    const open = (await store.mdocs(brand.id, 'seo', 'work')).filter(w => !w.removed && (w.status || 'open') === 'open');
    stat?.set('seo.open', open.length);
    stat?.set('list:seo.open', open.map(w => ({ text: w.title || w.text || 'بند سيو', href: `#/${brand.id}/seo`, tab: 'seo:work' })));
    if (open.length) out.push({ icon: '🔎', text: 'شغل سيو مفتوح', count: open.length, href: `#/${brand.id}/seo`, tab: 'seo:work', list: open.map(w => ({ text: w.title || w.text || 'بند سيو', href: `#/${brand.id}/seo`, tab: 'seo:work' })), ...(own ? { warn: open.some(w => w.priority === 'high') } : { kind: 'team' }) });
  })().catch(() => {}));
  // تجهيز المحل: التجميعات اللي اتبعتت للمجهز ولسه ماتقفلتش (شغله هو، ومتابعة للمدير)
  const pk = roleIn(member, brand.id, 'packing');
  if (on('packing') && pk && pk !== 'viewer') jobs.push((async () => {
    const r = await store.call('packing', { brandId: brand.id, action: 'count' });
    if (r) stat?.set('packing.open', (r.open || 0) + (r.pickups || 0));
    const own = pk !== 'manager', href = `#/${brand.id}/packing`;
    if (r?.pickups) out.push({ icon: '🏬', text: own ? 'استلام من الفرع مستني تأكيدك' : 'استلام من الفرع مستني العميل', count: r.pickups, href, ...(own ? {} : { kind: 'team' }) });
    if (r?.factoryReady) out.push({ icon: '🏭', text: own ? 'طلبات رجعت من المصنع، كمّل تجهيزها' : 'طلبات رجعت من المصنع ولسه عند المجهز', count: r.factoryReady, href, ...(own ? { warn: true } : { kind: 'team' }) });
    if (!r?.open) return;
    out.push(own ? { icon: '📥', text: 'تجميعات مستنية تجهيزك', count: r.open, href, warn: r.fresh > 0, more: async () => ((await store.call('packing', { brandId: brand.id, action: 'list' })).bundles || []).filter(b => b.status !== 'done').flatMap(b => b.orders.filter(o => !o.ready && !o.factory)).map(o => ({ text: [o.ref, o.customer].filter(Boolean).join(' · '), sub: o.city || '', href })) } : { icon: '📥', text: 'تجميعات لسه عند مجهز المحل', count: r.open, href, kind: 'team' });
    if (own && r.orders) out.push({ icon: '📦', text: 'طلبات لسه ماتعلّمتش «جهز»', count: r.orders, href });
  })().catch(() => {}));
  // المصنع: طلبات المحل اللي مستنية تتصنّع (شغل مستلم الطلبات، ومتابعة للمدير)
  const fc = roleIn(member, brand.id, 'factory');
  if (on('factory') && fc && fc !== 'viewer') jobs.push((async () => {
    const r = await store.call('factory', { brandId: brand.id, action: 'count' }), own = member.brands?.[brand.id]?.modules?.factory === 'receiver', href = `#/${brand.id}/factory`, n = (r?.fresh || 0) + (r?.making || 0);
    stat?.set('factory.open', n);
    if (r?.mats && member.isAdmin) out.push({ icon: '🧴', text: 'خامات ناقصة في المصنع', count: r.mats, href, tab: 'factory:mats', warn: true });
    if (n) out.push({ icon: '🏭', text: own ? 'طلبات مستنية تتصنّع' : 'طلبات في المصنع', count: n, href, ...(own ? { warn: r.fresh > 0 } : { kind: 'team' }) });
  })().catch(() => {}));
  // المخزون: المنتجات اللي قربت تخلص (نفس حد شاشة المخزون) عشان مسؤول المخزون يلحقها
  const sk = roleIn(member, brand.id, 'stock');
  if (on('stock') && on('factory') && sk === 'keeper') jobs.push((async () => {
    const n = (await store.call('factory', { brandId: brand.id, action: 'count' }))?.stockReady;
    if (n) out.push({ icon: '🏭', text: 'المصنع خلّصها، زوّدها على المخزون', count: n, href: `#/${brand.id}/stock`, warn: true });
  })().catch(() => {}));
  if (on('stock') && (sk === 'keeper' || sk === 'manager')) jobs.push((async () => {
    const d = await store.call('stockDesk', { brandId: brand.id, action: 'list' });
    const LOW = 3, low = (d?.rows || []).filter(r => r.status !== 'out' && (r.variants?.length ? r.variants.some(v => v.qty != null && v.qty > 0 && v.qty <= LOW) : r.qty != null && r.qty > 0 && r.qty <= LOW));
    if (low.length) out.push({ icon: '🗃️', text: `منتجات قربت تخلص (${LOW} قطع أو أقل)`, count: low.length, href: `#/${brand.id}/stock`, list: low.map(r => ({ text: r.name || r.sku, sub: r.variants?.length ? '' : `فاضل ${r.qty}`, href: `#/${brand.id}/stock` })), ...(sk === 'manager' ? { kind: 'team' } : { warn: true }) });
  })().catch(() => {}));
  // متابع الفريق: مهام فريق البراند المفتوحة والمتأخرة (غير اللي عليه هو)، وبتفتح «متابعة الفريق»
  if (isFollower(member, brand.id)) jobs.push((async () => {
    const l = (await store.call('teamTask', { action: 'open' })).filter(t => t.brandId === brand.id && String(t.assignee || '').toLowerCase() !== em);
    const today = new Date().toISOString().slice(0, 10), late = l.filter(t => t.due && t.due < today).length;
    stat?.set('team.late', late);
    stat?.set('list:team.late', l.filter(t => t.due && t.due < today).map(t => ({ text: t.title, sub: t.assigneeName || '', href: '#/all/follow' })));
    if (l.length) out.push({ icon: '👁️', text: 'مهام مفتوحة عند الفريق', count: l.length, href: '#/all/follow', kind: 'team' });
    if (late) out.push({ icon: '⏰', text: 'مهام متأخرة عند الفريق (فكّرهم)', count: late, href: '#/all/follow', warn: true, kind: 'team' });
  })().catch(() => {}));
  const pr = roleIn(member, brand.id, 'products');
  // المتابع (viewer) ممكن يكون اسمه على مرحلة في رحلة المنتج، فشغله لازم يبان له برضه (العدّ باسمه على المرحلة مش بدوره)
  if (on('products') && pr) jobs.push(productTasks({ store, brand, member, em, pr, out, stat }).catch(() => {}));
  // التصعيدات المتأخرة بتظهر للمديرين (مدير المبيعات أو خدمة العملاء أو البراند) مش للي ماسكها بس
  if (on('csbot') && roleIn(member, brand.id, 'csbot') === 'manager') jobs.push((async () => {
    const es = await store.mdocs(brand.id, 'csbot', 'escalations');
    const late = es.filter(e => e.status !== 'resolved' && overdue(e));
    if (!late.length) return;
    const who = [...new Set(late.map(e => e.assigneeName).filter(Boolean))].join('، ');
    out.push({ icon: '⏰', text: `تصعيدات عملاء متأخرة${who ? ' (عند ' + who + ')' : ''}`, count: late.length, href: `#/${brand.id}/csbot`, warn: true, kind: 'team' });
  })().catch(() => {}));
  const ib = roleIn(member, brand.id, 'inbox');
  if (on('inbox') && ib && ib !== 'viewer') jobs.push((async () => { // صناديق السوشيال اللي لسه مااتراجعتش النهارده
    const M = await import('./inbox-model.js');
    const left = M.pending(M.netsFor(brand.modules.inbox), await store.mwhere(brand.id, 'inbox', 'days', 'date', M.today())).length;
    stat?.set('inbox.left', left);
    if (left) out.push({ icon: '📨', text: ib === 'manager' ? 'منصات سوشيال لسه مااتراجعتش النهارده' : 'رد على الرسائل والكومنتات: منصات لسه مااتراجعتش', count: left, href: `#/${brand.id}/inbox`, tab: 'inbox:today', ...(ib === 'manager' ? { kind: 'team' } : { warn: true }) });
  })().catch(() => {}));
  const cr = roleIn(member, brand.id, 'content');
  if (on('content') && cr && cr !== 'viewer') jobs.push((async () => {
    const href = `#/${brand.id}/content`, generic = { icon: '🎬', text: cr === 'approver' || cr === 'manager' ? 'أفكار ومحتوى مستني قرارك' : 'مهامك في استوديو المحتوى', href };
    // العدّاد من داتا الاستوديو نفسه (من المنصة أو من الاستوديو القديم المربوط)، ولو ماتقراش يفضل السطر العام
    const c = await import('./content/mine.js').then(M => M.myCount(store, em, brand)).catch(() => undefined);
    if (c === undefined) { out.push(generic); return; }
    if (c) { stat?.set('content.mine', c.n); stat?.set('list:content.mine', c.list.map(x => ({ ...x, href }))); }
    if (!c) return;
    // اللي يقدر يفتح كامبين (الميديا باير ومديري البراند ومدير النظام): فتح الكامبين لازم يبان له حتى لو مفيش قطعة عنده دلوقتي
    if (c.camps) out.push({ icon: '📣', text: c.camps.active ? 'كامبينات شغالة تتابعها' : 'مفيش كامبين مفتوح دلوقتي — افتح كامبين جديدة', count: c.camps.active, href, tab: 'content:content-camps' });
    for (const w of c.others) out.push({ icon: '🎬', text: `قطع محتوى واقفة عند «${w.name}»${w.who.length ? ' (' + w.who.join('، ') + ')' : ''}`, count: w.n, href, warn: w.late > 0, kind: 'team' });
    if (!c.n) return;
    if (c.late) out.push({ icon: '⏰', text: 'قطع محتوى متأخرة عن ميعادها عندك', count: c.late, href, warn: true });
    out.push({ icon: '🎬', text: c.fresh === c.n ? 'أفكار جديدة مستنية قرارك' : c.plans === c.n ? 'خطة محتوى مستنية دورك (مش شغل على كل قطعة)' : 'قطع محتوى مستنية دورك في الاستوديو', count: c.n, href, warn: !c.late, list: (c.list || []).map(x => ({ ...x, href })) });
  })().catch(() => {}));
  // مسؤول قناة بيع (أمازون، نون، ترينديول…): الطلبات المفتوحة عليها والمنتجات اللي لسه مااترفعتش
  const myCh = (brand.channels || []).filter(ch => ch.status !== 'off' && String(ch.owner || '').toLowerCase() === em && CONNECTORS[ch.type]?.kind === 'sales');
  if (myCh.length) jobs.push((async () => {
    const OPEN = ['new', 'on_hold', 'preparing'], chOk = { orders: on('orders') && !!roleIn(member, brand.id, 'orders'), items: on('products') && !!roleIn(member, brand.id, 'products') };
    const [P, orders, items] = await Promise.all([import('./products/model.js'),
      on('orders') && roleIn(member, brand.id, 'orders') ? store.orders(brand.id, { limit: 300 }).catch(() => { chOk.orders = false; return []; }) : [],
      on('products') && roleIn(member, brand.id, 'products') ? store.mdocs(brand.id, 'products', 'items').catch(() => { chOk.items = false; return []; }) : []]);
    const today = ryDay(), ry = t => new Date(new Date(t).getTime() + 3 * 36e5).toISOString().slice(0, 10);
    let openAll = 0, leftAll = 0; const openL = [], leftL = [];
    for (const ch of myCh) {
      const c = CONNECTORS[ch.type], os = orders.filter(o => o.channel === ch.type);
      const open = os.filter(o => OPEN.includes(o.status)).length, td = os.filter(o => o.createdAt && ry(o.createdAt) === today).length;
      if (open) out.push({ icon: c.icon, text: `طلبات ${c.name} مفتوحة`, count: open, href: `#/${brand.id}/orders`, tab: 'orders:' + ch.type, warn: true });
      else if (roleIn(member, brand.id, 'orders')) out.push({ icon: c.icon, text: `طلبات ${c.name} النهارده`, count: td, href: `#/${brand.id}/orders`, tab: 'orders:' + ch.type });
      const leftIt = P.pendingOn(items, ch.type, brand), left = leftIt.length;
      openAll += open; leftAll += left;
      if (open) openL.push({ text: `طلبات ${c.name} مفتوحة: ${open}`, href: `#/${brand.id}/orders`, tab: 'orders:' + ch.type });
      leftL.push(...leftIt.map(i => ({ text: i.name || i.sku || i.id, sub: c.name, href: `#/${brand.id}/channels`, tab: 'products:' + ch.type + ':ready' })));
      if (left) out.push({ icon: '🛒', text: `منتجات لسه مااترفعتش على ${c.name}`, count: left, href: `#/${brand.id}/channels`, tab: 'products:' + ch.type + ':ready' });
      const ed = P.isPrimary(ch.type) ? 0 : items.filter(i => !i.deleted && i.links?.[ch.type]?.ref && (P.editedSince(i, ch.type).length || i.perChannel?.[ch.type]?.pending)).length;
      if (ed) out.push({ icon: '✏️', text: `منتجات اتعدّلت ومستنية تتحدّث على ${c.name}`, count: ed, href: `#/${brand.id}/channels`, tab: 'products:' + ch.type + ':prep' });
    }
    if (chOk.orders) { stat?.set('channel.open', openAll); stat?.set('list:channel.open', openL); }
    if (chOk.items) { stat?.set('channel.left', leftAll); stat?.set('list:channel.left', leftL); }
  })().catch(() => {}));
  const ar = roleIn(member, brand.id, 'ads');
  if (on('ads') && ar && ar !== 'viewer') jobs.push((async () => { // تنبيه لو صرف امبارح لسه ماتسجلش
    const y = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(Date.now() - 864e5));
    let missing = true, manual = true, which = '';
    try {
      const r = await store.call('getAdsDay', { brandId: brand.id, date: y }); const d = r.saved || (r.sheet?.ok ? r.sheet.day : null);
      // المنصات اللي متربطة صرفها بييجي لوحده؛ التنبيه بس لو فيه منصة لسه بتتسجل باليد
      const api = new Set(r.apiSlots || []), left = MANUAL_SLOTS.filter(p => !api.has(p));
      // براند مالوش أي حساب إعلانات (لا قناة ولا سحب ولا صرف متسجل) مالوش تنبيه
      const hasAds = (brand.channels || []).some(ch => CONNECTORS[ch.type]?.kind === 'ads' && ch.status !== 'off') || api.size || d;
      manual = !!hasAds && left.length > 0;
      // اسم المنصات اللي لسه بتتسجل باليد (عشان يبقى واضح إن التانيين بييجوا لوحدهم)
      which = [...new Set(left.map(p => SLOT_NAMES[p]))].join(' و');
      missing = !left.some(p => parseFloat(d?.plat?.[p]?.spend) > 0);
    } catch { }
    if (!manual) return;
    out.push(missing ? { icon: '📊', text: `صرف ${which || 'الإعلانات'} بتاع امبارح لسه ماتسجلش`, count: '!', warn: true, tab: 'entry', href: `#/${brand.id}/ads` } : { icon: '📊', text: 'صرف امبارح متسجّل ✓ سجّل النهارده آخر اليوم', tab: 'entry', href: `#/${brand.id}/ads` });
  })());
  // المهمة اللي اتعلّمت «خلصت» والباقي لسه بيحمّل ماترجعش تظهر
  const sorted = () => out.filter(t => !t.task?.done).sort((a, b) => (b.count != null) - (a.count != null));
  let left = jobs.length;
  if (onPart) { if (out.length && left) onPart(sorted()); for (const j of jobs) j.catch(() => {}).then(() => { if (--left) onPart(sorted()); }); }
  await Promise.all(jobs);
  return sorted();
}
