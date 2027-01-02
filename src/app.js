// تشغيل المنصة: دخول ← العضو ← البراندات ← القايمة ← القسم المفتوح.
// اللينك: #/<brandId>/<moduleId>
import { store, iosNotInstalled, deviceName, deviceMuted } from './core/store.js';
import { setCurrency } from './core/currency.js';
import { setStore } from './core/store-name.js';
import { h, applyTheme, empty, face, brandMark, brandLogo, brandLabel } from './core/ui.js';
import { uiAlert, uiAction } from './core/dialog.js';
import { brandsFor, modulesFor, roleIn, stockOnly, deskOf, isBrandOwner, workBrands } from './core/permissions.js';
import { moduleById, MODULES, navOf } from './modules/index.js';
import { newBrandForm } from './modules/brand-new.js';
import { startDialect, startLogin, langReady } from './core/dialect.js';
import { loginLang, setLoginLang } from './core/login-lang.js';
import { memberLang } from './shared/lang.js';
import { startTables } from './core/tables.js';
import { autoView } from './core/file-view.js';
import { APP_NAME, PHONE_LOGIN } from './core/config.js';
import { normalizePhone, PHONE_HINT } from './core/phone-model.js';
import { seenPlace, startSeen } from './core/seen.js';
import { startPresence, stopPresence, watchNotifications, onNotifications, unreadCount } from './core/presence.js';
import { watchFresh } from './core/fresh.js';
import { openTask, setTaskCtx } from './core/task-card.js';
import { isTaskId } from './shared/task-edit.js';
import { startChat, stopChat, onChat, unreadChats, mentionedChats, inChat, chatHash } from './core/chat.js';
import { passkeySupported, knownPasskeys, loginWithPasskey, unlockWithPasskey } from './core/passkey.js';

const root = document.getElementById('app');
// قياس سرعة الفتح على جهاز كل واحد: لو الفتح خد أكتر من 4 ثواني بيتسجل في سجل النشاط («🐢 فتح بطيء») بالمراحل،
// عشان نعرف البطء من فين (تحميل الملفات، الدخول، قراية العضو، البراندات، ولا القسم نفسه) من غير ما نسأل حد.
const T = { mods: Math.round(performance.now()) };
const mark = k => { T[k] ??= Math.round(performance.now()); };
let ctx = null; // { user, member, brands, brand }

// أي خطأ وقت الفتح يبان للشخص برسالة وزرار «جرّب تاني» بدل ما الشاشة تفضل على «بيحمّل…» من غير ما حد يعرف ليه
window.mahalStage = 'login';
try { const l = localStorage.getItem('mahal_lang'); l ? startDialect(l) : startLogin(loginLang()); } catch {} // لسه مانعرفش الشخص: لغته المرة اللي فاتت، وإلا لغة شاشة الدخول
store.onAuth(user => boot(user).catch(e => {
  console.error(e);
  root.replaceChildren(h('div', { class: 'planned' }, h('div', { class: 'big' }, '⚠️'), h('h2', {}, 'المنصة ماعرفتش تفتح'),
    h('p', {}, e?.message || String(e)), h('button', { class: 'primary', onclick: () => location.reload() }, 'جرّب تاني'),
    h('button', { class: 'link', onclick: () => signOut().finally(() => location.reload()) }, 'خروج')));
}));
startTables(); autoView(); // الجداول العريضة = كروت على الموبايل في كل الأقسام

async function boot(user) {
  mark('auth');
  if (!user) { T.login = true; return renderLogin(); }
  // حساب باسورد اتعمل من برّه ومش متأكد: مالوش دخول (القواعد كمان رافضاه)
  if ((user.provider === 'password' && !user.verified) || !user.email) return renderNoAccess(user);
  // العضو والبراندات مع بعض (كانوا ورا بعض وده كان بيبطّأ أول فتحة)
  const brandsP = store.brands().catch(() => null); // بيفشل للموظف (مش مدير)، وساعتها بنقرا برانداته بالـ ID تحت
  window.mahalStage = 'data';
  const member = await store.member(user.email);
  mark('member');
  if (!member) return renderNoAccess(user);
  if (store.signOutHere?.(member)) return signOut(); // خرّج أجهزته التانية من «حسابي»
  // دخول واحد في السجل لكل جلسة متصفح
  // قفل بالبصمة على الجهاز ده (اختياري من «حسابي»): كل ما التطبيق يتفتح من جديد
  if (localStorage.getItem('mahal_lock_' + user.email) && !sessionStorage.getItem('mahal_unlocked') && sessionStorage.getItem('mahal_method') !== 'passkey') {
    if (!await renderLock(user)) return;
  }
  sessionStorage.setItem('mahal_unlocked', '1');
  const k = 'mahal_logged_' + user.email;
  const method = sessionStorage.getItem('mahal_method') || (user.provider === 'custom' && localStorage.getItem('mahal_relogin')) || ({ password: 'password', custom: 'passkey', phone: 'phone' }[user.provider]) || 'google';
  sessionStorage.setItem('mahal_method', method);
  if (!sessionStorage.getItem(k)) { sessionStorage.setItem(k, '1'); store.log('login', { passkey: 'دخل المنصة بالبصمة', password: 'دخل المنصة بالإيميل والباسورد', phone: 'دخل المنصة برقم الموبايل' }[method] || 'دخل المنصة', { device: navigator.userAgent.match(/Android|iPhone|iPad|Windows|Mac OS|Linux/)?.[0] || '', method }); }
  startPresence(user); watchFresh();
  watchNotifications(user.email);
  // توكن الإشعارات بيتغيّر مع الوقت: نجدده كل فتحة (من غير ما نسأل تاني لو الإذن موجود)
  store.registerPush?.().catch(e => console.warn('push', e.message));
  // «شوف بعين موظف»: مدير النظام يفتح المنصة بأقسام وصلاحيات واحد من الفريق (الجلسة دي بس)
  let me = member, as = null;
  const va = sessionStorage.getItem('mahal_viewas');
  if (va && (member.isAdmin || member.isOwner) && va !== user.email) {
    const other = await store.member(va);
    if (other) { me = other; as = { email: va, name: other.name || va }; } else sessionStorage.removeItem('mahal_viewas');
  } else if (va) sessionStorage.removeItem('mahal_viewas');
  const brands = brandsFor(me, (await brandsP) || await store.brands(me));
  mark('brands');
  ctx = { user: as ? { ...user, email: as.email, name: as.name, realEmail: user.email } : user, member: me, brands, viewAs: as };
  setTaskCtx({ store, ...ctx });
  startSeen({ viewAs: !!as });
  if (store.watchChat) startChat(ctx); // الشات: القنوات ومحادثاتي وعدد اللي ماتقريش
  route().finally(() => {
    if (T.ready || T.login) return; // أول فتحة بس، ومش لو كان على شاشة الدخول (وقت كتابة الباسورد مش بطء)
    mark('ready');
    if (T.ready > 4000) store.log('perf', `فتح المنصة في ${(T.ready / 1000).toFixed(1)} ث`, { t: T, device: deviceName(),
      net: navigator.connection?.effectiveType || '', app: matchMedia('(display-mode: standalone)').matches, sw: !!navigator.serviceWorker?.controller });
  });
  pendingLink();
  watchAccess(user.email, va && as ? as.email : null);
}

// الصلاحيات بتتقري من مستند العضو وقت الفتح، وبتتحدث لوحدها لو مدير النظام عدّلها والشخص فاتح:
// اتضاف لبراند أو قسم، اتشال منه، أو براند جديد اتعمل وهو فيه. مفيش أي قايمة ثابتة لأسماء أو براندات.
let unwatchMe = null, lastAccess = '';
const accessKey = m => m ? JSON.stringify([!!m.isAdmin, !!m.isOwner, m.brands || {}, m.dialect || '']) : 'gone';
function watchAccess(email, viewAsEmail) {
  unwatchMe?.(); lastAccess = accessKey(ctx.member);
  if (!store.watchMember) return;
  const target = viewAsEmail || email; // «شوف بعينه»: نتابع صلاحيات الشخص اللي بنشوف بعينه
  unwatchMe = store.watchMember(target, async m => {
    if (!viewAsEmail && store.signOutHere?.(m)) return signOut();
    const k = accessKey(m);
    if (k === lastAccess) return;
    lastAccess = k;
    if (!m) { if (!viewAsEmail) return renderNoAccess(ctx.user); sessionStorage.removeItem('mahal_viewas'); return location.reload(); }
    ctx.member = m;
    ctx.brands = brandsFor(m, (await store.brands().catch(() => null)) || await store.brands(m).catch(() => ctx.brands));
    // لو بيكتب في خانة دلوقتي مانقلبش الصفحة عليه: نظهر شريط صغير ونحدّث لما يدوس
    const a = document.activeElement;
    if (a && (a.isContentEditable || (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.value))) {
      if (document.getElementById('accessBar')) return;
      const bar = h('div', { id: 'accessBar', class: 'notice' }, 'صلاحياتك اتحدثت. ',
        h('button', { class: 'primary', onclick: () => { bar.remove(); route(); } }, 'حدّث الصفحة'));
      bar.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:9999;padding:10px 14px;border-radius:12px;background:#fff;box-shadow:0 4px 14px #0003';
      document.body.append(bar);
    } else route();
  });
}
window.addEventListener('hashchange', () => ctx && route());

// الضغط على إشعار الموبايل (sw.js): نروح للمكان اللي بيتكلم عنه
function openLink(link) {
  if (!link) return;
  caches.open('mahal-pending').then(c => c.delete('pending-link')).catch(() => {});
  const h = link.startsWith('#') ? link : '#' + link;
  if (location.hash === h) { if (ctx) route(); } else location.hash = h;
}
navigator.serviceWorker?.addEventListener('message', e => { if (e.data?.type === 'mahal-open') openLink(e.data.link); });
// التطبيق اتفتح من إشعار (لو الجهاز تجاهل اللينك وفتح الرئيسية): اللينك متحفظ لمدة دقيقتين
async function pendingLink() {
  try {
    const r = await (await caches.open('mahal-pending')).match('pending-link');
    const p = r && await r.json();
    if (p && Date.now() - p.at < 120e3) openLink(p.link);
    else if (r) (await caches.open('mahal-pending')).delete('pending-link');
  } catch {}
}

// ملف من ملفات القسم ماوصلش (النت قطع): المتصفح بيفضل فاكر إنه فشل لحد ما الصفحة تتحمّل من جديد،
// فالتنقل بين الأقسام مابيحلهاش. بنقول السبب بالعربي ومعاه زرار بيعيد التحميل.
const netFail = e => /dynamically imported module|importing a module script failed/i.test(e?.message || '');
function openFail(e, lead) {
  if (!netFail(e)) return empty(lead + e.message);
  return h('div', { class: 'planned' }, h('div', { class: 'big' }, '📶'), h('h2', {}, 'النت قطع والصفحة بتفتح'),
    h('p', {}, 'جزء من الصفحة ماوصلش. اتأكد إن النت شغال ودوس «جرّب تاني».'),
    h('button', { class: 'primary', onclick: () => location.reload() }, 'جرّب تاني'));
}

function parseHash() {
  const [, brandId, moduleId] = location.hash.split('/');
  return { brandId, moduleId };
}

// قايمة البراندات اتغيّرت (براند جديد أو أرشفة أو استرجاع)
async function syncBrands() { ctx.brands = brandsFor(ctx.member, await store.brands()); }
// «إدارة البراند» لبراند بعينه، حتى لو لسه متضاف حالًا
async function openBrand(id, page) { await syncBrands(); location.hash = `#/${id}/brandadmin${page ? '/' + page : ''}`; }

// لغة الشخص (اختياره أو لغة البراند بتاعه). بتتراجع مع كل صفحة، فأي تغيير فيها يبان على طول. «شوف بعينه» بيوري لغة الشخص نفسه
function applyLang() {
  const l = memberLang(ctx.member, ctx.brands);
  startDialect(l);
  if (!ctx.viewAs) try { localStorage.setItem('mahal_lang', l); } catch {} // شاشة الدخول والتحميل المرة الجاية بنفس اللغة
}
async function route() {
  applyLang();
  const wait = langReady(); if (wait) await wait;
  window.mahalStage = 'section';
  document.body.classList.remove('nav-open'); // على الموبايل القايمة تتقفل لما تختار قسم
  seenPlace(location.hash);
  const at = location.hash.split('/')[3]; // لينك إشعار بيفتح تاب بعينه: #/<براند>/<قسم>/<mahal_tab>
  // لينك إشعار بيفتح كارت مهمة: #/all/mytasks/task-<id>
  const job = (id => isTaskId(id) && id)(/^task-(.+)$/.exec(at || '')?.[1].replaceAll('%40', '@'));
  if (job) { history.replaceState(null, '', '#/all/mytasks'); setTimeout(() => { if (ctx?.member) openTask({ id: job, title: '' }); }, 300); }
  else if (at) sessionStorage.setItem('mahal_tab', decodeURIComponent(at));
  const { brandId, moduleId } = parseHash();
  // «الإدارة» بتاعة براند بعينه (لينكات وتنبيهات قديمة، ورجوع موافقات المتجر) = «إدارة البراند ← المتجر».
  // موافقات الإعلانات والسوشيال المركزية بتفضل راجعة على «الإدارة»، إلا مالك البراند (مالوش «الإدارة»)
  if (moduleId === 'admin' && brandId !== 'all') { const boss = ctx.member?.isAdmin || ctx.member?.isOwner, back = /[?&](ads|soc|wp)=/.test(location.search), central = /[?&](ads|soc)=/.test(location.search);
    if (boss ? !central && ctx.brands.some(b => b.id === brandId) : isBrandOwner(ctx.member, brandId)) { history.replaceState(null, '', `${location.pathname}${location.search}#/${brandId}/brandadmin${back ? '' : '/store'}`); return route(); } }
  // أول ما المنصة تفتح (من غير لينك): «صفحتي»
  // (اللي شغله في المحل بس وفي براند واحد بيفتح على شاشته على طول: تجهيز المحل أو المخزون. أكتر من براند = «صفحتي» فيها شغله متجمّع)
  if (!brandId) { const b = ctx.brands.length > 1 ? null : stockOnly(ctx.member, ctx.brands); history.replaceState(null, '', b ? `#/${b.id}/${deskOf(ctx.member, b)}` : '#/all/mytasks'); return route(); }
  // «صفحتي» ومستوى المنصة (لأي حد عنده براند واحد على الأقل): الأقسام العامة بره البراندات
  if (brandId === 'all' && ctx.brands.length > 0) {
    ctx.brand = null; applyTheme(null);
    const ws = modulesFor(ctx.member, { id: 'all', modules: {} }).filter(m => m.scope === 'workspace' && (!m.workIn || workBrands(ctx.member, ctx.brands, m.workIn).length > 1));
    // «صفحتي» أول حاجة (ترحيب + مهامي، والمالك نظرة على البراندات)، وبعدها باقي أقسام المنصة
    // أقسام البراند اللي بتفتح من هنا باختيار البراند (hubPick): بتظهر لو الشخص ليه القسم ده في براند واحد على الأقل
    const pickBrands = m => ctx.brands.filter(b => modulesFor(ctx.member, b).some(x => x.id === m.id));
    const picks = MODULES.filter(m => m.hubPick && pickBrands(m).length);
    const all = [...['mytasks', 'todo'].flatMap(id => ws.filter(m => m.id === id)), ...picks, ...ws.filter(m => !['mytasks', 'todo'].includes(m.id))];
    const mod = all.find(m => m.id === moduleId) || all[0];
    const main = h('div', { class: 'loading' }, 'بيحمّل…');
    renderShell(null, all, main, mod);
    try {
      if (mod.hubPick) {
        // hubOne: القسم عام بقايمة واحدة لكل البراندات (زي البلوجرز)، فبيفتح دايمًا على «البراند الأساسي» (modules.<id>.home) من غير اختيار
        const key = 'mahal_pick_' + mod.id;
        const bs = mod.hubOne ? [hubHome(mod)] : pickBrands(mod);
        const b = bs.find(x => x.id === sessionStorage.getItem(key)) || bs[0];
        const bar = bs.length > 1 ? h('div', { class: 'chips pick-brand' }, bs.map(x => h('button', { class: x.id === b.id ? 'primary' : '', onclick: () => { sessionStorage.setItem(key, x.id); route(); } }, x.name))) : null;
        main.replaceWith(h('div', {}, bar, await renderModule(mod, b)));
        return;
      }
      const m = await mod.load();
      main.replaceWith(await m.render({ store, brand: null, member: ctx.member, user: ctx.user, brands: ctx.brands, viewAs: ctx.viewAs, refresh: route, openBrand, brandModule }));
    } catch (e) { console.error(e); main.replaceWith(openFail(e, 'حصلت مشكلة: ')); }
    return;
  }
  // أقسام «hub» (المساعد، المهام) على مستوى المنصة كلها، مش جوه براند: بتفتح من «كل البراندات»
  const asked0 = moduleById(moduleId);
  if (brandId !== 'all' && ctx.brands.length > 0 && ((asked0?.hub && !asked0.inBrand) || (asked0?.hubPick && !asked0.hubOne))) {
    if (asked0.hubPick) sessionStorage.setItem('mahal_pick_' + moduleId, brandId); // لينك براند معيّن (زي تنبيه النتيجة) يفتح على نفس البراند
    history.replaceState(null, '', `#/all/${moduleId}`); return route();
  }
  const brand = ctx.brands.find(b => b.id === brandId) || ctx.brands[0];
  if (!brand) return renderShell(null, [], (ctx.member.isAdmin || ctx.member.isOwner) ? firstRun() : empty('مفيش براندات متاحة ليك لسه. كلّم مدير النظام.'));
  ctx.brand = brand;
  setCurrency(brandId === 'all' ? 'SAR' : brand.currency); setStore(brand);
  applyTheme(brand);
  const all = modulesFor(ctx.member, brand);
  // الأقسام اللي ليها parent بتبقى تاب جوه القسم الأب، فالقايمة فيها الأب بس (حتى لو الشخص ليه دور في التاب بس)
  // أقسام hub (المساعد، المهام، الحسابات المجمّعة، الإشعارات، حسابي، الإدارة) و hubPick (الموظف المثالي) مكانها «صفحتي» بس، مش قايمة البراند
  // وhubOne (البلوجرز) بيظهر في المكانين: من «صفحتي» بكل البراندات، ومن قايمة البراند بشغل البراند ده بس
  const mods = all.filter(m => !m.parent && !m.under && !(((m.hub && !m.inBrand) || (m.hubPick && !m.hubOne)) && ctx.brands.length > 0));
  for (const k of all.filter(m => m.parent)) if (!mods.some(m => m.id === k.parent)) { const p = moduleById(k.parent); if (p) mods.push(p); }
  const ord = m => MODULES.findIndex(x => x.id === m.id);
  mods.sort((a, b) => ord(a) - ord(b));
  const asked = all.find(m => m.id === moduleId) || mods.find(m => m.id === moduleId);
  const up = asked?.parent || asked?.under;
  const mod = up ? mods.find(m => m.id === up) || moduleById(up) : asked || mods[0];
  const tab = up ? asked.id : null;
  if (location.hash !== `#/${brand.id}/${tab || mod.id}` && !(mod.id === 'chat' && brand.id === brandId)) history.replaceState(null, '', `#/${brand.id}/${tab || mod.id}`);

  const main = h('div', { class: 'loading' }, 'بيحمّل…');
  renderShell(brand, mods, main, mod);
  try {
    const el = await (mod.hubOne ? renderModule(mod, hubHome(mod) || brand, tab, brand) : renderModule(mod, brand, tab));
    main.replaceWith(el);
  } catch (e) {
    console.error(e);
    main.replaceWith(openFail(e, 'حصلت مشكلة في فتح القسم: '));
  }
}

// أول تشغيل: المنصة فاضية. كل براند يتضاف لوحده، من قالب جاهز أو براند جديد فاضي.
function firstRun() {
  const add = async (brand, btn) => {
    if (btn) { btn.disabled = true; btn.textContent = 'بيضيف…'; }
    await store.saveBrand(brand, 'أضاف البراند ' + brand.name);
    ctx.brands = brandsFor(ctx.member, await store.brands());
    location.hash = `#/${brand.id}/brandadmin/traits`;
    route();
  };
  const templates = h('div', { class: 'grid' });
  import('./demo/seed.js').then(({ SEED }) => {
    for (const b of SEED.brands) {
      const btn = h('button', { class: 'primary', onclick: () => add({ ...b, channels: b.channels.map(c => ({ ...c, status: 'pending' })) }, btn) }, `${b.identity.logo} أضف ${b.name}`);
      templates.append(btn);
    }
  });
  return h('div', { class: 'planned' }, h('div', { class: 'big' }, '🏁'), h('h2', {}, 'أهلًا في ' + APP_NAME),
    h('p', {}, 'المنصة لسه فاضية. ضيف أول براند. كل براند منفصل ببياناته وإعداداته، وتضيف الباقي بعدين من الإدارة.'), newBrandForm({ used: [], create: b => add(b) }), templates);
}

const opened = new Set();

// دخول واحد للأنظمة القديمة اللي بتفتح جوه إطار: النظام بيطلب مفتاح، والسيرفر بيدّيه لنفس الشخص بإيميله.
const SSO_ORIGIN = 'https://timemarketing2030.github.io';
addEventListener('message', async e => {
  const d = e.data;
  if (e.origin !== SSO_ORIGIN || !d || d.type !== 'mahal-sso' || !e.source) return;
  const frame = [...document.querySelectorAll('iframe[data-sso]')].find(f => f.contentWindow === e.source);
  if (!frame || frame.dataset.sso !== d.app) return;
  try {
    const { token } = await store.call('ssoToken', { app: d.app });
    // «شوف بعينه»: النظام القديم بيفتح بشاشة الموظف ده (قراية بس) بدل شاشة المدير
    e.source.postMessage({ type: 'mahal-sso-token', token, email: ctx.user?.realEmail || ctx.user?.email || '', viewAs: ctx.viewAs?.email || '' }, SSO_ORIGIN);
  } catch (err) { console.warn('sso', err); }
});
// الإطار حمّل ← نشيل رسالة «بيفتح النظام…» (حدث load مابيطلعش لفوق، فبنسمعه في الـ capture)
document.addEventListener('load', e => { if (e.target?.tagName === 'IFRAME') e.target.closest('.legacy')?.classList.add('loaded'); }, true);
// «البراند الأساسي» لقسم hubOne: بياناته كلها تحته (modules.<id>.home)، وإلا أول براند الشخص شايف القسم فيه
function hubHome(mod) {
  const bs = ctx.brands.filter(b => modulesFor(ctx.member, b, { raw: true }).some(x => x.id === mod.id));
  return bs.find(x => x.modules?.[mod.id]?.home) || bs[0];
}
// شاشة قسم براند جوه شاشة مجمّعة (زي «تجهيز الطلبات المجمّع»)، من غير ما نسيب مستوى «كل البراندات»
const brandModule = (id, brand) => { setCurrency(brand.currency); setStore(brand); return renderModule(moduleById(id), brand); };
// focus: القسم مفتوح من جوه براند معيّن (hubOne)، فبيعرض شغل البراند ده بس
async function renderModule(mod, brand, tab = null, focus = null) {
  const role = roleIn(ctx.member, brand.id, mod.id);
  const key = brand.id + '/' + mod.id;
  if (!opened.has(key)) { opened.add(key); store.log('open', 'فتح ' + mod.name, { brandId: brand.id, module: mod.id }); }
  document.body.classList.toggle('legacy-on', mod.status === 'legacy' && !!brand.modules?.[mod.id]?.legacyUrl);
  if (mod.status === 'legacy') {
    // النظام القديم بتاع البراند ده بس (اللينك محفوظ في إعدادات البراند)، مفيش لينك مشترك بين البراندات.
    const url = brand.modules?.[mod.id]?.legacyUrl;
    if (!url) return h('div', { class: 'planned' }, h('div', { class: 'big' }, mod.icon), h('h2', {}, mod.name), h('p', {}, 'القسم ده لسه مش متاح للبراند ده.'), h('span', { class: 'pill' }, 'قريبًا'));
    return h('div', { class: 'legacy' },
      h('div', { class: 'legacy-bar' }, `${mod.name}: النظام الحالي شغال هنا لحد ما ينتقل للمنصة.`,
        h('a', { href: url, target: '_blank', rel: 'noopener' }, 'افتحه في صفحة لوحده ↗')),
      h('iframe', { src: url, title: mod.name, allow: 'clipboard-write; notifications', ...(mod.sso ? { 'data-sso': mod.sso } : {}) }),
      // على الموبايل النظام بياخد الشاشة كلها (من غير هيدر المنصة)، وده زرار القايمة العايم
      h('button', { class: 'legacy-fab', title: 'قايمة المنصة', onclick: e => { e.stopPropagation(); document.body.classList.toggle('nav-open'); } }, '☰'));
  }
  if (mod.status === 'planned') {
    return h('div', { class: 'planned' }, h('div', { class: 'big' }, mod.icon), h('h2', {}, mod.name), h('p', {}, mod.summary || ''), h('span', { class: 'pill' }, 'قريبًا'));
  }
  const m = await mod.load();
  return m.render({ store, brand, member: ctx.member, user: ctx.user, role, tab, focus, brands: ctx.brands, viewAs: ctx.viewAs, refresh: route, syncBrands });
}


// المالك مراقب: القايمة الأساسية فيها الأقسام اللي بتجاوب أسئلته بس (ownerMain)، والباقي متطوي تحت «باقي الأقسام»
function navLinks(mods, here, active) {
  mods = mods.filter(m => !m.unlisted); // unlisted: بيفتح بلينك بس (زي تجربة المكالمات)
  const link = m => h('a', { href: `#/${here}/${m.id}`, class: m.id === active?.id ? 'on' : '' },
    h('span', { class: 'ic' }, navOf(m).icon), h('span', {}, navOf(m).name),
    m.id === 'chat' && h('b', { class: 'nav-badge chat-badge' }),
    m.status === 'legacy' && h('small', { class: 'tag' }, 'الحالي'),
    m.status === 'planned' && h('small', { class: 'tag soon' }, 'قريبًا'));
  if (!(ctx.member?.isOwner && !ctx.member?.isAdmin)) return mods.map(link);
  const main = mods.filter(m => m.ownerMain), rest = mods.filter(m => !m.ownerMain);
  if (!rest.length) return main.map(link);
  return [...main.map(link), h('details', { class: 'nav-more', open: rest.some(m => m.id === active?.id) },
    h('summary', {}, `باقي الأقسام (${rest.length})`), rest.map(link))];
}

function renderShell(brand, mods, main, active) {
  const here = brand?.id || 'all';
  const brandSel = ctx.brands.length > 0
    ? h('select', { class: 'brand-switch', onchange: e => (location.hash = `#/${e.target.value}/${active?.scope === 'workspace' && (!active.hub || active.inBrand || e.target.value === 'all') ? active.id : 'home'}`) },
      h('option', { value: 'all', selected: here === 'all' }, '👋 صفحتي'),
      ctx.brands.map(b => h('option', { value: b.id, selected: b.id === here }, brandLabel(b))))
    : h('div', { class: 'brand-name' }, brand ? brand.name : '');
  const brandBox = h('div', { class: 'brand-box' }, brand ? brandLogo(brand, 34) : h('span', { class: 'blogo blogo-t all' }, '🗂️'), brandSel);

  const nav = h('nav', { class: 'side' },
    h('div', { class: 'logo' }, APP_NAME),
    brandBox,
    navLinks(mods, here, active),
    // جوه البراند (لو الشخص ليه أكتر من براند): الاسم والخروج والإدارة مكانهم «صفحتي» بس
    brand && ctx.brands.length > 0 ? h('div', { class: 'me' }, h('a', { href: '#/all/mytasks' }, '👋 رجوع لصفحتي')) : h('div', { class: 'me' },
      h('a', { class: 'me-name', href: '#/all/me', title: 'حسابي' }, face(ctx.member.name || ctx.user.email, ctx.member.photo), h('span', { class: 'no-dialect' }, ctx.member.name || ctx.user.email)),
      store.mode === 'demo' && h('small', { class: 'tag' }, 'وضع تجريبي'),
      h('button', { class: 'link', onclick: signOut }, 'خروج')));

  // الجرس بيفتح قايمة عايمة (آخر الإشعارات + امسح الكل + لينك الصفحة كلها)
  const bell = h('a', { class: 'bell', href: `#/${here}/notifications`, title: 'الإشعارات', onclick: e => { e.preventDefault(); e.stopPropagation(); toggleNotePanel(bell, here); } }, '🔔', h('b', { class: 'badge' }));
  // «شوف بعينه»: الإرسال مقفول عشان الملاحظة ماتطلعش باسم حد تاني
  const sup = ctx.member && !ctx.viewAs ? h('button', { class: 'sup-btn', title: 'ملاحظة للدعم الفني', 'aria-label': 'ملاحظة للدعم الفني', onclick: () => import('./core/support.js').then(m => m.openSupport(store)).catch(e => uiAlert('⚠️ ماقدرناش نفتح الملاحظة. ' + e.message)) }, '🛠️', h('span', {}, ' ملاحظة')) : null;
  const paint = () => { const c = unreadCount(); bell.lastChild.textContent = c > 99 ? '99+' : c || ''; bell.classList.toggle('has', c > 0); };
  paint(); offBell?.(); offBell = onNotifications(paint);
  const chatB = nav.querySelector('.chat-badge');
  // زرار الشات العايم تحت في كل الشاشات (ماعدا الشات نفسه). جوه براند (والشخص ليه أكتر من واحد) = شات البراند ده وعدده بس،
  // ونقطة صغيرة لو فيه جديد براه. «@» حمرا لو حد عملك منشن في أي مكان
  const only = brand && ctx.brands.length > 1 ? brand.id : null;
  const fab = ctx.member ? h('a', { class: 'chat-fab', href: chatHash('', brand?.id), title: 'الشات' }, '💬', h('b', { class: 'fab-n' }), h('b', { class: 'fab-at', title: 'حد عملك منشن' }, '@')) : null;
  const paintChat = () => { const c = unreadChats(undefined, only), mn = mentionedChats(), out = only ? unreadChats() - c : 0;
    if (chatB) { chatB.textContent = c || ''; chatB.style.display = c ? '' : 'none'; }
    if (fab) { fab.hidden = inChat(); fab.querySelector('.fab-n').textContent = c > 99 ? '99+' : c || ''; fab.classList.toggle('has', c > 0); fab.classList.toggle('out', !c && out > 0); fab.classList.toggle('ment', mn > 0);
      fab.title = mn ? `الشات · ${mn} منشن ليك` : c ? `الشات · ${c} جديد` : out ? `الشات · ${out} جديد في الشات المجمّع` : 'الشات'; } };
  paintChat(); offChatBadge?.(); offChatBadge = onChat(paintChat);
  if (fab) addEventListener('hashchange', () => { fab.hidden = inChat(); });
  const menuBtn = h('button', { class: 'menu-btn', onclick: e => { e.stopPropagation(); document.body.classList.toggle('nav-open'); } }, '☰');
  root.replaceChildren(h('div', { class: 'shell' }, nav,
    h('main', { onclick: () => document.body.classList.remove('nav-open') },
      h('header', { class: 'top' }, menuBtn, brand ? brandLogo(brand, 30) : null, h('h1', {}, active ? `${navOf(active).icon} ${navOf(active).name}` : ''), sup, bell),
      ctx.viewAs ? h('div', { class: 'viewas-bar' }, `👁️ بتشوف المنصة بعين ${ctx.viewAs.name}. أي حركة هنا بتتسجل باسمك انت.`,
        h('button', { onclick: () => { sessionStorage.removeItem('mahal_viewas'); location.hash = '#/'; location.reload(); } }, 'رجوع لحسابي')) : null,
      ctx.viewAs ? null : pushBar(),
      main), fab));
}
let offBell = null, offChatBadge = null;

// القايمة العايمة بتاعة الجرس. بتتقفل بالضغط برّه، Esc، فتح إشعار، أو تغيير الصفحة.
let notePanel = null;
// 🔕 كتم الجهاز ده بس (زي «حسابي»): الإشعارات تفضل في الجرس، بس من غير صوت ولا تنبيه على الشاشة هنا
function muteBtn() {
  const b = h('button', { class: 'link', onclick: async () => {
    const on = !deviceMuted(); b.disabled = true;
    try { await store.setDeviceMute(on); } catch {}
    b.disabled = false; paint();
  } });
  const paint = () => { const m = deviceMuted(); b.textContent = m ? '🔕 مكتوم هنا' : '🔕 اكتم هنا'; b.title = m ? 'الجهاز ده مكتوم: دوس عشان يرجع يرن. أجهزتك التانية بتوصلها عادي.' : 'اكتم الإشعارات على الجهاز ده بس. موبايلك وباقي أجهزتك يفضل يوصلها.'; };
  paint(); return b;
}
function closeNotePanel() { notePanel?.remove(); notePanel = null; }
async function toggleNotePanel(bell, here) {
  if (notePanel) return closeNotePanel();
  const { noteList, clearAll } = await import('./modules/notifications.js');
  const panel = notePanel = h('div', { class: 'note-pop', role: 'dialog', 'aria-label': 'الإشعارات', onclick: e => e.stopPropagation() },
    h('div', { class: 'note-pop-head' }, h('b', {}, '🔔 الإشعارات'),
      muteBtn(),
      h('button', { class: 'link danger', onclick: () => clearAll(store) }, '🗑 امسح الكل'),
      h('button', { class: 'link', title: 'اقفل', onclick: closeNotePanel }, '✕')),
    h('div', { class: 'note-pop-body' }, noteList(store, { limit: 30, onGo: closeNotePanel, onlyNew: true })),
    h('a', { class: 'note-pop-foot', href: `#/${here}/notifications`, onclick: closeNotePanel }, 'كل الإشعارات (القديمة كمان) ←'));
  document.body.append(panel);
  panel.style.top = Math.max(8, bell.getBoundingClientRect().bottom + 6) + 'px';
  const away = e => { if (!panel.isConnected) return done(); if (!panel.contains(e.target) && !bell.contains(e.target)) closeNotePanel(); };
  const esc = e => { if (e.key === 'Escape') closeNotePanel(); };
  const done = () => { document.removeEventListener('click', away); document.removeEventListener('keydown', esc); window.removeEventListener('hashchange', closeNotePanel); };
  document.addEventListener('click', away); document.addEventListener('keydown', esc); window.addEventListener('hashchange', closeNotePanel);
  const obs = new MutationObserver(() => { if (!panel.isConnected) { done(); obs.disconnect(); } });
  obs.observe(document.body, { childList: true });
}

// شريط «فعّل الإشعارات»: بيفضل ظاهر لحد ما الجهاز يتسجل.
// اللي مالوش ولا جهاز متسجل خالص: الشريط مالوش «بعدين»، ورسالة بتطلع كل ما يفتح المنصة، ومهمته بتتقفل لوحدها أول ما يفعّل.
// اللي عنده جهاز تاني متسجل: «بعدين» بيخفي الشريط 3 أيام زي الأول.
let myDevices = null;
function pushBar() {
  if (store.mode === 'demo' || !('Notification' in window && 'serviceWorker' in navigator) && !iosNotInstalled()) return null;
  const k = 'mahal_pushbar_' + ctx.user.email;
  const bar = h('div', { class: 'viewas-bar push-bar' });
  // بعد التفعيل: نسأل السيرفر تاني عشان يقفل مهمة «فعّل الإشعارات» لو موجودة
  const enable = async () => { await store.enablePush(); myDevices = store.call('pushNudge', { action: 'me' }).catch(() => ({ devices: 1 })); };
  myDevices ||= store.call('pushNudge', { action: 'me' }).catch(() => ({ devices: 1 })); // مرة واحدة في الفتحة، مش مع كل صفحة
  Promise.all([store.pushState(), myDevices]).then(([st, { devices }]) => {
    const must = !devices;
    if (!must && Date.now() < +(localStorage.getItem(k) || 0)) return bar.remove();
    const later = must ? null : h('button', { class: 'ghost', onclick: () => { localStorage.setItem(k, Date.now() + 3 * 864e5); bar.remove(); } }, 'بعدين');
    const ios = iosNotInstalled();
    if (ios) bar.append(h('span', {}, '📲 عشان توصلك الإشعارات على الآيفون: دوس زرار المشاركة ⬆️ تحت ← «إضافة إلى الصفحة الرئيسية»، وافتح المنصة من الأيقونة الجديدة.'), later || '');
    else if (st === 'off') {
      const msg = h('span', {}, '🔔 فعّل الإشعارات على الجهاز ده عشان المهام والتنبيهات توصلك حتى والمنصة مقفولة.');
      const on = h('button', { onclick: async () => {
        on.disabled = true;
        try { await enable(); msg.textContent = '✓ الإشعارات اتفعلت على الجهاز ده.'; on.remove(); later?.remove(); setTimeout(() => bar.remove(), 4000); }
        catch (e) { msg.textContent = '⚠️ ' + e.message; on.disabled = false; }
      } }, 'فعّل');
      bar.append(msg, h('span', { class: 'chips' }, on, later));
    } else if (st === 'denied') bar.append(h('span', {}, '🔕 المتصفح مانع الإشعارات للمنصة. افتحها من إعدادات الموقع (القفل 🔒 جنب اللينك) أو إعدادات الموبايل ← الإشعارات.'), later || '');
    else return bar.remove();
    // مرة كل فتحة للي مالوش ولا جهاز
    if (must && !sessionStorage.getItem('mahal_pushask')) {
      sessionStorage.setItem('mahal_pushask', '1');
      if (ios || st === 'denied') uiAlert(ios ? 'فعّل الإشعارات على الآيفون\nمن غيرها المنشن والمهام والتذكيرات مش هتوصلك والمنصة مقفولة.\n- افتح المنصة من Safari\n- زرار المشاركة ⬆️ ← «إضافة إلى الصفحة الرئيسية»\n- افتحها من الأيقونة الجديدة ودوس «فعّل»'
        : 'الإشعارات مقفولة للمنصة\nافتحها من إعدادات الموقع (القفل 🔒 جنب اللينك) أو إعدادات الموبايل ← الإشعارات، وبعدين افتح المنصة تاني.', { tone: 'warn' });
      else uiAction('فعّل الإشعارات على الجهاز ده؟\nمن غيرها المنشن والمهام والتذكيرات مش هتوصلك والمنصة مقفولة. الرسالة دي هتفضل تطلع لحد ما تفعّل.', enable, { ok: 'فعّل' })
        .then(ok => { if (ok) bar.remove(); });
    }
  });
  return bar;
}

async function signOut() { localStorage.removeItem('mahal_relogin'); unwatchMe?.(); unwatchMe = null; stopChat(); sessionStorage.removeItem('mahal_viewas'); await stopPresence(); sessionStorage.removeItem('mahal_unlocked'); sessionStorage.removeItem('mahal_logged_' + ctx?.user?.email); await store.signOut(); }

// شاشة القفل: البصمة أو خروج. بترجع true لما تتفتح.
function renderLock(user) {
  applyTheme(null);
  return new Promise(resolve => {
    const msg = h('p', { class: 'muted small' });
    const go = async () => {
      btn.disabled = true; msg.textContent = '';
      try { await unlockWithPasskey(store, user.email); resolve(true); }
      catch (e) { msg.textContent = '⚠️ ' + e.message; btn.disabled = false; }
    };
    const btn = h('button', { class: 'primary', onclick: go }, '🔐 افتح بالبصمة');
    root.replaceChildren(h('div', { class: 'login' }, h('h1', {}, APP_NAME), h('p', {}, user.name || user.email), btn, msg,
      h('button', { class: 'link', onclick: async () => { resolve(false); localStorage.removeItem('mahal_lock_' + user.email); await store.signOut(); } }, 'خروج والدخول بحساب تاني')));
    go();
  });
}

// قبل الدخول: عربي أو إنجليزي بس. بعد الدخول المنصة بلغة الشخص
function langPick(again) {
  return h('div', { class: 'lang-pick no-dialect', role: 'group', 'aria-label': 'Language' }, [['ar', 'العربية'], ['en', 'English']].map(([id, name]) =>
  h('button', { type: 'button', lang: id, 'aria-pressed': String(loginLang() === id), onclick: () => { setLoginLang(id); again(); } }, name)));
}
function renderLogin(byPhone = false) {
  applyTheme(null); startLogin(loginLang());
  const box = h('div', { class: 'login' }, langPick(() => renderLogin(byPhone)), h('h1', {}, APP_NAME), h('p', {}, 'منصة إدارة البراندات'));
  if (store.mode === 'demo') {
    box.append(h('p', { class: 'muted' }, 'وضع تجريبي: اختار تدخل بمين عشان تشوف المنصة بعينه.'),
      h('div', { class: 'people' }, store.demoPeople().map(p =>
        h('button', { onclick: () => store.signIn(p.email) }, p.name, h('small', {}, p.isOwner ? 'المالك' : p.isAdmin ? 'مدير النظام' : Object.keys(p.brands || {}).join('، '))))),
      h('button', { class: 'link', onclick: () => { store.resetDemo(); location.reload(); } }, 'رجّع البيانات التجريبية للأول'));
  } else {
    const msg = h('p', { class: 'muted small', role: 'status' });
    if (byPhone) {
      box.append(phoneForm(msg), msg, h('button', { class: 'link', onclick: () => renderLogin() }, 'الدخول بطريقة تانية'));
      return root.replaceChildren(box);
    }
    const tel = PHONE_LOGIN ? h('button', { type: 'button', onclick: () => renderLogin(true) }, '📱 الدخول برقم الموبايل') : null;
    const google = h('button', { type: 'button', onclick: async () => { sessionStorage.setItem('mahal_method', 'google'); try { await store.signIn(); } catch (e) { msg.textContent = '⚠️ ' + e.message; } } }, 'الدخول بحساب جوجل');
    if (passkeySupported()) {
      const pk = h('button', { class: knownPasskeys().length ? 'primary' : '', type: 'button', onclick: async () => {
        pk.disabled = true; msg.textContent = 'بيتأكد من البصمة…';
        try { await loginWithPasskey(store); }
        catch (e) { sessionStorage.removeItem('mahal_method'); msg.textContent = '⚠️ ' + e.message; pk.disabled = false; }
      } }, '🔐 الدخول بالبصمة');
      box.append(...(knownPasskeys().length ? [pk, passwordForm(msg), or(), google, tel] : [passwordForm(msg), or(), google, tel, pk]).filter(Boolean), msg,
        h('p', { class: 'muted small' }, `البصمة بتتسجل مرة واحدة من «حسابي» بعد أول دخول ${PHONE_LOGIN ? 'بأي طريقة تانية' : 'بالإيميل أو جوجل'}.`));
    } else box.append(...[passwordForm(msg), or(), google, tel, msg].filter(Boolean));
  }
  root.replaceChildren(box);
}

const or = () => h('div', { class: 'or' }, h('span', {}, 'أو'));

// الإيميل والباسورد + «نسيت كلمة المرور» (نفس اللينك لأول مرة). مفيش تسجيل جديد: الإيميل لازم يكون في الفريق.
function passwordForm(msg) {
  const last = localStorage.getItem('mahal_last_email') || '';
  const email = h('input', { type: PHONE_LOGIN ? 'text' : 'email', name: 'email', autocomplete: 'username', autocapitalize: 'none', inputmode: 'email', dir: 'ltr', placeholder: PHONE_LOGIN ? 'الإيميل أو رقم الموبايل' : 'الإيميل', value: last, required: true });
  const pass = h('input', { type: 'password', name: 'password', autocomplete: 'current-password', dir: 'ltr', placeholder: 'الباسورد', required: true });
  const show = h('button', { type: 'button', class: 'link small', onclick: () => { pass.type = pass.type === 'password' ? 'text' : 'password'; show.textContent = pass.type === 'password' ? 'إظهار' : 'إخفاء'; } }, 'إظهار');
  const go = h('button', { class: 'primary', type: 'submit' }, 'دخول');
  const forgot = h('button', { type: 'button', class: 'link small', onclick: async () => {
    const e = email.value.trim();
    if (normalizePhone(e)) { msg.textContent = 'مدير النظام هو اللي بيعمل كلمة مرور جديدة للي بيدخل برقمه. أو ادخل بكود من «📱 الدخول برقم الموبايل».'; return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) { msg.textContent = '⚠️ اكتب إيميلك الأول وبعدين دوس «نسيت كلمة المرور».'; email.focus(); return; }
    forgot.disabled = true; msg.textContent = 'بيبعت…';
    try { await store.passwordLink(e); localStorage.setItem('mahal_last_email', e.toLowerCase()); msg.textContent = `✓ لو ${e} متضاف في الفريق، هيوصله إيميل فيه لينك تعمل منه باسورد جديد. بُص في الـ Spam كمان.`; }
    catch (err) { msg.textContent = '⚠️ ' + err.message; }
    forgot.disabled = false;
  } }, 'نسيت كلمة المرور / أول مرة؟');
  return h('form', { class: 'pw-login', onsubmit: async ev => {
    ev.preventDefault(); go.disabled = true; msg.textContent = 'بيدخل…';
    sessionStorage.setItem('mahal_method', 'password');
    try { await store.signInPassword(email.value, pass.value); localStorage.setItem('mahal_last_email', email.value.trim().toLowerCase()); msg.textContent = ''; }
    catch (err) { sessionStorage.removeItem('mahal_method'); msg.textContent = '⚠️ ' + err.message; go.disabled = false; }
  } }, email, h('div', { class: 'pw-row' }, pass, show), go, forgot);
}

// رقم الموبايل: خطوتين (الرقم ثم الكود). مفيش تسجيل جديد: الرقم لازم يكون متسجل لعضو في الفريق.
function phoneForm(msg) {
  const num = h('input', { type: 'tel', name: 'tel', autocomplete: 'tel', inputmode: 'tel', dir: 'ltr', placeholder: '05xxxxxxxx', 'aria-label': 'رقم الموبايل', value: localStorage.getItem('mahal_last_phone') || '', required: true });
  const code = h('input', { type: 'text', name: 'code', autocomplete: 'one-time-code', inputmode: 'numeric', maxlength: 6, dir: 'ltr', placeholder: '••••••', 'aria-label': 'الكود', class: 'otp' });
  const go = h('button', { class: 'primary', type: 'submit' }, 'ابعتلي الكود');
  const again = h('button', { type: 'button', class: 'link small', onclick: () => send() });
  const change = h('button', { type: 'button', class: 'link small', onclick: () => { confirm = null; clearInterval(timer); step(); msg.textContent = ''; num.focus(); } }, 'غيّر الرقم');
  let confirm = null, timer = null;
  const step = () => { const sent = !!confirm; num.hidden = sent; code.hidden = again.hidden = change.hidden = !sent; go.textContent = sent ? 'دخول' : 'ابعتلي الكود'; };
  const wait = () => {
    let s = 60; clearInterval(timer);
    const tick = () => { again.disabled = s > 0; again.textContent = s > 0 ? `ابعت الكود تاني (${s})` : 'ابعت الكود تاني'; if (s-- <= 0 || !again.isConnected) clearInterval(timer); };
    tick(); timer = setInterval(tick, 1000);
  };
  const send = async () => {
    const phone = normalizePhone(num.value);
    if (!phone) { msg.textContent = '⚠️ ' + PHONE_HINT; num.focus(); return; }
    go.disabled = again.disabled = true; msg.textContent = 'بيبعت الكود…';
    try {
      confirm = await store.phoneCode(phone); localStorage.setItem('mahal_last_phone', phone);
      code.value = ''; step(); wait(); code.focus();
      msg.replaceChildren('✓ الكود اتبعت في رسالة على ', h('bdi', { dir: 'ltr' }, phone));
    } catch (e) { msg.textContent = '⚠️ ' + e.message; again.disabled = false; }
    go.disabled = false;
  };
  const enter = async () => {
    const v = code.value.replace(/[٠-٩]/g, c => c.charCodeAt(0) - 0x660).replace(/\D/g, '');
    if (v.length !== 6) { msg.textContent = '⚠️ الكود 6 أرقام.'; code.focus(); return; }
    go.disabled = true; msg.textContent = 'بيدخل…';
    sessionStorage.setItem('mahal_method', 'phone');
    try { await confirm(v); clearInterval(timer); }
    catch (e) { sessionStorage.removeItem('mahal_method'); msg.textContent = '⚠️ ' + e.message; go.disabled = false; }
  };
  step();
  return h('form', { class: 'pw-login', onsubmit: ev => { ev.preventDefault(); if (!go.disabled) (confirm ? enter : send)(); } }, num, code, go, again, change);
}

function renderNoAccess(user) {
  startLogin(loginLang());
  root.replaceChildren(h('div', { class: 'login' }, langPick(() => renderNoAccess(user)), h('h1', {}, APP_NAME),
    h('p', {}, user.email ? `الإيميل ${user.email} مش متسجل في الفريق.` : ['الرقم ', h('bdi', { dir: 'ltr' }, user.phone), ' مش متسجل في الفريق.']), h('p', { class: 'muted' }, 'ابعته لمدير النظام يضيفك.'),
    h('button', { class: 'link', onclick: () => store.signOut() }, 'خروج')));
}
