// حسابي: البصمة على الأجهزة، قفل التطبيق بالبصمة، إشعارات الموبايل، وآخر جلساتي.
import { h, card, empty, langSelect } from '../core/ui.js';
import { langName, brandsLang } from '../shared/lang.js';
import { uiConfirm, uiError } from '../core/dialog.js';
import { isPhoneMember } from '../core/phone-model.js';
import { passkeySupported, platformAvailable, registerPasskey, forgetPasskey, knownPasskeys } from '../core/passkey.js';
import { dur } from './sessions-view.js';
import { iosNotInstalled, deviceMuted } from '../core/store.js';
import { soundPref, setSound, chime } from '../core/sound.js';

const when = iso => iso ? new Date(iso).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

export async function render(ctx) {
  const { store, user } = ctx;
  const wrap = h('div', { class: 'grid' });
  const draw = async () => wrap.replaceChildren(language(ctx), await passkeys(ctx, draw), password(ctx), await push(ctx), await mySessions(store, user));
  await draw();
  return wrap;
}

// لغة المنصة عندي: مصري أو سعودي أو يمني، أو زي لغة البراند. الصفحة بتترسم من جديد باللغة أول ما تتحفظ
function language({ store, user, member, brands, refresh }) {
  const own = member.isAdmin || member.isOwner ? null : brandsLang(member, brands);
  const sel = langSelect(member.dialect, { inherit: member.isAdmin || member.isOwner ? 'عربي مصري (الافتراضي)' : `زي لغة البراند (${langName(own)})`, disabled: !!user.realEmail, 'aria-label': 'لغة المنصة', onchange: async () => {
    const lang = sel.value || null; sel.disabled = true;
    try { await store.call('brandTeam', { action: 'myLang', lang }); member.dialect = lang; await refresh(); } catch (e) { sel.value = member.dialect || ''; sel.disabled = false; uiError(e.message || String(e)); }
  } });
  return card('🌐 لغة المنصة', h('p', { class: 'muted small' }, 'كلام المنصة والمساعد هيظهرلك باللهجة دي على كل أجهزتك. رسايل الشات بتفضل زي ما أصحابها كتبوها.'), sel);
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
        if (!await uiConfirm('تمسح البصمة دي؟ الجهاز ده مش هيقدر يدخل بيها تاني.', { ok: 'امسح البصمة', danger: true })) return;
        await store.deletePasskey(p.id); forgetPasskey(p.id); if (here.has(p.id)) localStorage.removeItem(lockKey); await redraw();
      } }, 'امسح')))) : empty('مفيش بصمة متسجلة لحسابك لسه.'),
    h('div', { style: 'margin-top:10px' }, add, msg), lock);
}

// الباسورد: نفس لينك «نسيت كلمة المرور» بيوصل على إيميلك، تعمل منه باسورد أو تغيّره
function password({ store, user }) {
  if (store.mode === 'demo') return card('🔑 الباسورد', empty('مش متاح في الوضع التجريبي.'));
  const email = user.realEmail || user.email;
  if (isPhoneMember(email)) return ''; // داخل برقم الموبايل ومالوش إيميل يوصله لينك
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
  const ios = iosNotInstalled();
  const label = ios ? '📲 على الآيفون الإشعارات بتشتغل بس لو المنصة متضافة للشاشة الرئيسية: زرار المشاركة ⬆️ ← «إضافة إلى الصفحة الرئيسية»، وبعدين افتحها من الأيقونة وفعّل من هنا. (محتاج iOS 16.4 أو أحدث)'
    : { on: '✓ الإشعارات شغالة على الجهاز ده', off: 'الإشعارات مقفولة على الجهاز ده', denied: '⚠️ المتصفح مانع الإشعارات للموقع ده. افتحها من إعدادات الموقع في المتصفح (القفل 🔒 جنب اللينك) أو إعدادات الموبايل ← الإشعارات.', unsupported: 'المتصفح ده مش بيدعم الإشعارات. جرّب Chrome أو Safari جديد.', unconfigured: 'إشعارات الموبايل لسه بتتجهز من الإدارة. الجرس جوه المنصة شغال.' }[st];
  const test = h('button', { onclick: async () => {
    test.disabled = true; msg.textContent = ' بيبعت…';
    try {
      const r = await store.pushTest();
      msg.textContent = !r.devices ? ' ⚠️ مفيش ولا جهاز متسجل باسمك. دوس «فعّل» الأول.'
        : r.pushed ? ` ✓ اتبعت لـ ${r.pushed} من ${r.devices} جهاز. لو مظهرش على الشاشة خلال دقيقة، شوف إعدادات الإشعارات في الموبايل.${r.errors.length ? ' · ' + r.errors.join(' · ') : ''}`
        : ' ⚠️ ماوصلش لأي جهاز: ' + (r.errors.join(' · ') || 'سبب مش معروف');
    } catch (e) { msg.textContent = ' ⚠️ ' + e.message; }
    test.disabled = false;
  } }, '🧪 ابعتلي إشعار تجربة');
  const btn = st === 'off' && !ios ? h('button', { class: 'primary', onclick: async () => {
    btn.disabled = true; msg.textContent = ' بيفعّل…';
    try { await store.enablePush(); msg.textContent = ' ✓ اتفعلت. جرّب زرار التجربة.'; btn.replaceWith(test); } catch (e) { msg.textContent = ' ⚠️ ' + e.message; btn.disabled = false; }
  } }, '🔔 فعّل الإشعارات على الجهاز ده')
    : st === 'on' ? h('button', { onclick: async () => { await store.disablePush(); msg.textContent = ' اتقفلت.'; btn.remove(); test.remove(); } }, 'اقفلها') : null;
  return card('📱 إشعارات الموبايل والكمبيوتر',
    h('p', {}, label),
    h('p', { class: 'muted small' }, 'فعّلها على كل جهاز بتستخدمه (الموبايل والكمبيوتر كل واحد لوحده). بعدها المهام والتنبيهات بتوصلك حتى والمنصة مقفولة.'),
    h('div', { class: 'chips' }, btn, st === 'on' ? test : null, msg),
    st === 'on' ? h('label', { class: 'check', style: 'margin-top:8px' }, h('input', { type: 'checkbox', checked: deviceMuted(), onchange: async e => {
      const on = e.target.checked; e.target.disabled = true;
      try { await store.setDeviceMute(on); msg.textContent = on ? ' 🔕 الجهاز ده اتكتم. الموبايل وباقي أجهزتك هيفضل يوصلها عادي.' : ' 🔔 الجهاز ده رجع يوصله.'; }
      catch (err) { e.target.checked = !on; msg.textContent = ' ⚠️ ' + err.message; }
      e.target.disabled = false;
    } }), ' 🔕 اكتم الإشعارات على الجهاز ده بس (من غير صوت ولا تنبيه على الشاشة). باقي أجهزتك يفضل يوصلها.') : null,
    h('label', { class: 'check', style: 'margin-top:8px' }, h('input', { type: 'checkbox', checked: soundPref(), onchange: e => { setSound(e.target.checked); if (e.target.checked) chime(); } }),
      ' 🔊 صوت للإشعارات والرسايل وانا فاتح المنصة'),
    h('p', { class: 'muted small' }, 'صوت الإشعار والمنصة مقفولة بيبقى صوت الموبايل نفسه. لو مش بيرن: إعدادات الموبايل ← الإشعارات ← المتصفح أو Mahal ← شغّل الصوت.'));
}

async function mySessions(store, user) {
  const list = (await store.sessions({ email: user.email }).catch(() => [])).slice(0, 15);
  return card('🕒 آخر دخولاتي', list.length ? h('ul', { class: 'list' }, list.map(s => h('li', {},
    h('span', {}, when(s.start), h('br'), h('small', { class: 'muted' }, [s.device, { passkey: 'بالبصمة', password: 'بالباسورد', phone: 'برقم الموبايل' }[s.method] || 'جوجل'].filter(Boolean).join(' · '))),
    h('small', {}, 'نشاط ', dur(s.activeSec))))) : empty('مفيش جلسات لسه.'));
}
