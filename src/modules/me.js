// حسابي: البصمة على الأجهزة، قفل التطبيق بالبصمة، إشعارات الموبايل، وآخر جلساتي.
import { h, card, empty } from '../core/ui.js';
import { passkeySupported, platformAvailable, registerPasskey, forgetPasskey, knownPasskeys } from '../core/passkey.js';
import { dur } from './sessions-view.js';

const when = iso => iso ? new Date(iso).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

export async function render(ctx) {
  const { store, user } = ctx;
  const wrap = h('div', { class: 'grid' });
  const draw = async () => wrap.replaceChildren(await passkeys(ctx, draw), password(ctx), await push(ctx), await mySessions(store, user));
  await draw();
  return wrap;
}

async function passkeys({ store, user }, redraw) {
  if (store.mode === 'demo') return card('🔐 البصمة', empty('البصمة مش متاحة في الوضع التجريبي.'));
  if (!passkeySupported()) return card('🔐 البصمة', empty('المتصفح ده مش بيدعم البصمة. جرّب Chrome أو Safari جديد.'));
  const mine = await store.myPasskeys(user.email).catch(() => []);
  const here = new Set(knownPasskeys().filter(x => x.email === user.email).map(x => x.id));
  const onThis = mine.some(p => here.has(p.id));
  const msg = h('span', { class: 'small' });
  const add = h('button', { class: 'primary', onclick: async () => {
    add.disabled = true; msg.textContent = ' حط صباعك أو بص للكاميرا…';
    try { await registerPasskey(store, user.email); msg.textContent = ' ✓ اتسجلت. المرة الجاية ادخل بالبصمة.'; await redraw(); }
    catch (e) { msg.textContent = ' ⚠️ ' + e.message; add.disabled = false; }
  } }, onThis ? '+ سجّل بصمة تانية' : '+ سجّل بصمة الجهاز ده');
  const lockKey = 'mahal_lock_' + user.email;
  const lock = onThis ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!localStorage.getItem(lockKey), onchange: e => {
    e.target.checked ? localStorage.setItem(lockKey, '1') : localStorage.removeItem(lockKey);
  } }), ' اقفل التطبيق على الجهاز ده واطلب البصمة كل ما يتفتح') : null;
  const platform = await platformAvailable();
  return card('🔐 الدخول بالبصمة',
    h('p', { class: 'muted small' }, 'البصمة (أو الوش أو قفل الشاشة) بتفضل على موبايلك؛ المنصة بتاخد تأكيد بس. تسجّلها مرة على كل جهاز، وبعدها تدخل من غير جوجل.'),
    !platform ? h('p', { class: 'small' }, '⚠️ الجهاز ده ماعليهوش بصمة أو قفل شاشة متفعّل، ممكن يطلب منك موبايل تاني أو مفتاح أمان.') : null,
    mine.length ? h('ul', { class: 'list' }, mine.map(p => h('li', {},
      h('span', {}, '📱 ', h('b', {}, p.device || 'جهاز'), here.has(p.id) ? h('small', { class: 'pill green' }, ' الجهاز ده') : null,
        h('br'), h('small', { class: 'muted' }, 'اتسجلت ', when(p.createdAt), ' · آخر استخدام ', when(p.lastUsed))),
      h('button', { class: 'link danger', onclick: async () => {
        if (!confirm('تمسح البصمة دي؟ الجهاز ده مش هيقدر يدخل بيها تاني.')) return;
        await store.deletePasskey(p.id); forgetPasskey(p.id); if (here.has(p.id)) localStorage.removeItem(lockKey); await redraw();
      } }, 'امسح')))) : empty('مفيش بصمة متسجلة لحسابك لسه.'),
    h('div', { style: 'margin-top:10px' }, add, msg), lock);
}

// الباسورد: نفس لينك «نسيت كلمة المرور» بيوصل على إيميلك، تعمل منه باسورد أو تغيّره
function password({ store, user }) {
  if (store.mode === 'demo') return card('🔑 الباسورد', empty('مش متاح في الوضع التجريبي.'));
  const email = user.realEmail || user.email;
  const msg = h('span', { class: 'small' });
  const btn = h('button', { onclick: async () => {
    btn.disabled = true; msg.textContent = ' بيبعت…';
    try { await store.passwordLink(email); msg.textContent = ` ✓ اتبعت لينك على ${email}. افتحه واكتب الباسورد الجديد.`; }
    catch (e) { msg.textContent = ' ⚠️ ' + e.message; btn.disabled = false; }
  } }, 'ابعتلي لينك أعمل/أغيّر الباسورد');
  return card('🔑 الدخول بالإيميل والباسورد',
    h('p', { class: 'muted small' }, 'تقدر تدخل المنصة بإيميلك وباسورد بدل جوجل. اللينك بيوصل على إيميلك وصالح لمدة ساعة.'),
    h('div', {}, btn, msg));
}

async function push({ store }) {
  const st = await store.pushState();
  const msg = h('span', { class: 'small' });
  const label = { on: '✓ الإشعارات شغالة على الجهاز ده', off: 'الإشعارات مقفولة على الجهاز ده', denied: '⚠️ المتصفح مانع الإشعارات للموقع ده. افتحها من إعدادات الموقع في المتصفح.', unsupported: 'المتصفح ده مش بيدعم الإشعارات. على الآيفون: نزّل التطبيق على الشاشة الرئيسية الأول (مشاركة ← إضافة للشاشة الرئيسية) وافتحه من هناك.', unconfigured: 'إشعارات الموبايل لسه بتتجهز من الإدارة. الجرس جوه المنصة شغال.' }[st];
  const btn = st === 'off' ? h('button', { class: 'primary', onclick: async () => {
    btn.disabled = true; msg.textContent = ' بيفعّل…';
    try { await store.enablePush(); msg.textContent = ' ✓ اتفعلت.'; btn.remove(); } catch (e) { msg.textContent = ' ⚠️ ' + e.message; btn.disabled = false; }
  } }, '🔔 فعّل الإشعارات على الجهاز ده')
    : st === 'on' ? h('button', { onclick: async () => { await store.disablePush(); msg.textContent = ' اتقفلت.'; btn.remove(); } }, 'اقفلها') : null;
  return card('📱 إشعارات الموبايل', h('p', {}, label), h('div', {}, btn, msg));
}

async function mySessions(store, user) {
  const list = (await store.sessions({ email: user.email }).catch(() => [])).slice(0, 15);
  return card('🕒 آخر دخولاتي', list.length ? h('ul', { class: 'list' }, list.map(s => h('li', {},
    h('span', {}, when(s.start), h('br'), h('small', { class: 'muted' }, [s.device, { passkey: 'بالبصمة', password: 'بالباسورد' }[s.method] || 'جوجل'].filter(Boolean).join(' · '))),
    h('small', {}, 'نشاط ', dur(s.activeSec))))) : empty('مفيش جلسات لسه.'));
}
