// حسابي: بياناتي (الاسم والصورة والموبايل)، صلاحياتي، اختيار الإشعارات، الخروج من الأجهزة التانية، البصمة على الأجهزة، قفل التطبيق بالبصمة، إشعارات الموبايل، وآخر جلساتي.
import { h, card, empty, face, langSelect } from '../core/ui.js';
import { langName, brandsLang } from '../shared/lang.js';
import { uiConfirm, uiError } from '../core/dialog.js';
import { isPhoneMember, localPhone, normalizePhone, PHONE_HINT } from '../core/phone-model.js';
import { NOTIFY_GROUPS, cleanNotify } from '../shared/account-model.js';
import { PHONE_LOGIN } from '../core/config.js';
import { brandRoles, topRole } from './roles-line.js';
import { passkeySupported, platformAvailable, registerPasskey, forgetPasskey, knownPasskeys } from '../core/passkey.js';
import { dur } from './sessions-view.js';
import { iosNotInstalled, deviceMuted, prepChatFile } from '../core/store.js';
import { soundPref, setSound, chime } from '../core/sound.js';

const when = iso => iso ? new Date(iso).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : '—';

export async function render(ctx) {
  const { store, user } = ctx;
  const wrap = h('div', { class: 'grid' });
  const draw = async () => wrap.replaceChildren(profile(ctx, draw), roles(ctx), language(ctx), await push(ctx), notifyPrefs(ctx), await passkeys(ctx, draw), password(ctx), await mySessions(store, user), otherDevices(ctx));
  await draw();
  return wrap;
}

// «شوف بعينه»: بيانات الشخص بتتعرض بس، لأن أي حفظ هيتكتب على حساب مدير النظام نفسه
const readOnly = ctx => !!ctx.user.realEmail;

function profile(ctx, redraw) {
  const { store, user, member, refresh } = ctx, off = readOnly(ctx);
  const msg = h('p', { class: 'small', role: 'status' });
  const save = async (btns, wait, fn) => {
    btns.forEach(b => { b.disabled = true; }); msg.textContent = wait;
    try { await fn(); await refresh(); } catch (e) { msg.textContent = '⚠️ ' + e.message; btns.forEach(b => { b.disabled = false; }); }
  };
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: () => {
    const f = file.files[0]; if (!f) return;
    save([pick, drop], 'بيرفع الصورة…', async () => { const p = await prepChatFile(f); member.photo = (await store.call('myAccount', { action: 'photo', data: p.data, type: p.type })).photo; });
  } });
  const pick = h('button', { class: 'btn', disabled: off, onclick: () => file.click() }, member.photo ? 'غيّر الصورة' : '📷 حط صورة');
  const drop = h('button', { class: 'link danger', hidden: !member.photo, disabled: off, onclick: async () => {
    if (await uiConfirm('تشيل صورتك؟ هيظهر مكانها أول حرف من اسمك.', { ok: 'شيل الصورة', danger: true })) save([pick, drop], 'بيشيل الصورة…', async () => { await store.call('myAccount', { action: 'photo' }); member.photo = null; });
  } }, 'شيل الصورة');
  const name = h('input', { value: member.name || '', maxlength: 60, disabled: off, autocomplete: 'name', class: 'no-dialect', oninput: () => { keep.disabled = !name.value.trim() || name.value.trim() === member.name; } });
  const keep = h('button', { class: 'primary', disabled: true, onclick: () => save([keep], 'بيحفظ…', async () => { member.name = (await store.call('myAccount', { action: 'name', name: name.value })).name; }) }, 'احفظ الاسم');
  return card('👤 بياناتي',
    h('div', { class: 'my-top' }, face(member.name || user.email, member.photo), h('div', {}, h('b', { class: 'no-dialect' }, member.name || user.email),
      isPhoneMember(user.email) ? null : h('div', { class: 'small muted' }, h('bdi', { dir: 'ltr' }, user.email)), h('div', { class: 'chips', style: 'margin-top:8px' }, pick, drop, file))),
    h('div', { class: 'my-line' }, h('label', { class: 'field' }, h('span', {}, 'الاسم اللي بيظهر للفريق'), name), keep),
    PHONE_LOGIN || store.mode === 'demo' ? phone(ctx, off) : null, msg,
    h('p', { class: 'muted small' }, 'الإيميل والأدوار بيتغيّروا من الإدارة بس.'));
}

// الرقم الجديد مابيتحفظش غير بعد الكود، والقديم بيفضل شغال لحد ساعتها
function phone({ store, member, refresh }, off) {
  const box = h('div', {}), msg = h('p', { class: 'small', role: 'status' });
  const show = (...x) => box.replaceChildren(...x, msg);
  const idle = () => { msg.textContent = ''; show(h('div', { class: 'my-line' }, h('div', { class: 'field' }, h('span', {}, 'رقم الموبايل (بتدخل بيه بكود)'),
    h('b', {}, member.phone ? h('bdi', { dir: 'ltr' }, localPhone(member.phone)) : '—')), h('button', { class: 'btn', disabled: off, onclick: ask }, member.phone ? 'غيّر الرقم' : '+ سجّل رقمك'))); };
  const ask = () => {
    const num = h('input', { type: 'tel', dir: 'ltr', inputmode: 'tel', autocomplete: 'tel', placeholder: '05xxxxxxxx' });
    const go = h('button', { class: 'primary', onclick: async () => {
      if (!normalizePhone(num.value)) { msg.textContent = '⚠️ ' + PHONE_HINT; return; }
      go.disabled = true; msg.textContent = 'بيبعت الكود…';
      try { code(await store.changePhone(num.value), num.value); } catch (e) { msg.textContent = '⚠️ ' + e.message; go.disabled = false; }
    } }, 'ابعت الكود');
    show(h('div', { class: 'my-line' }, h('label', { class: 'field' }, h('span', {}, 'الرقم الجديد'), num), go, h('button', { class: 'link', onclick: idle }, 'إلغاء')));
    num.focus();
  };
  const code = (confirm, num) => {
    const c = h('input', { dir: 'ltr', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, placeholder: '······' });
    const go = h('button', { class: 'primary', onclick: async () => {
      const v = c.value.replace(/[٠-٩]/g, x => x.charCodeAt(0) - 0x660).trim();
      if (!/^\d{6}$/.test(v)) { msg.textContent = '⚠️ الكود 6 أرقام.'; return; }
      go.disabled = true; msg.textContent = 'بيتأكد…';
      try { member.phone = await confirm(v); await refresh(); } catch (e) { msg.textContent = '⚠️ ' + e.message; go.disabled = false; }
    } }, 'أكّد الرقم');
    msg.textContent = '';
    show(h('div', { class: 'my-line' }, h('label', { class: 'field' }, h('span', {}, 'الكود اللي وصل على ', h('bdi', { dir: 'ltr' }, num)), c), go, h('button', { class: 'link', onclick: idle }, 'إلغاء')));
    c.focus();
  };
  idle();
  return box;
}

// قراية بس: أدواري في كل براند بالأقسام المفعّلة فيه
function roles({ member, brands }) {
  const top = topRole(member), mine = top ? [] : brands.map(b => [b, brandRoles(member, b, { live: true })]).filter(([, r]) => r);
  return card('🔑 صلاحياتي', top ? h('p', {}, h('span', { class: 'pill' }, top))
    : mine.length ? h('ul', { class: 'my-roles' }, mine.map(([b, r]) => h('li', {}, h('b', { class: 'no-dialect' }, b.name), h('div', { class: 'chips' }, r.length ? r.map(x => h('span', { class: 'pill' }, x)) : h('span', { class: 'muted small' }, 'مالكش دور في أقسامه لسه.')))))
      : empty('لسه مالكش دور في أي براند.'),
    top ? null : h('p', { class: 'muted small' }, 'محتاج صلاحية زيادة؟ اطلبها من مدير البراند أو مدير النظام.'));
}

// أنهي إشعارات توصل الموبايل، وساعات الهدوء. الجرس جوه المنصة مابيتأثرش
function notifyPrefs(ctx) {
  const { store, member } = ctx, off = readOnly(ctx), msg = h('p', { class: 'small', role: 'status' });
  let cur = cleanNotify(member.notify?.quiet ? { ...member.notify } : { off: member.notify?.off });
  const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
  const boxes = NOTIFY_GROUPS.map(g => h('input', { type: 'checkbox', disabled: off, checked: !cur.off.includes(g.id), onchange: () => save() }));
  const on = h('input', { type: 'checkbox', disabled: off, checked: !!cur.quiet, onchange: () => { times.hidden = !on.checked; save(); } });
  const from = h('input', { type: 'time', disabled: off, value: cur.quiet?.from || '23:00', onchange: () => save() }), to = h('input', { type: 'time', disabled: off, value: cur.quiet?.to || '08:00', onchange: () => save() });
  const times = h('div', { class: 'my-quiet', hidden: !cur.quiet }, h('label', { class: 'field' }, h('span', {}, 'من'), from), h('label', { class: 'field' }, h('span', {}, 'لحد'), to));
  let turn = 0;
  const save = async () => {
    const n = ++turn; msg.textContent = 'بيحفظ…';
    try {
      const want = cleanNotify({ off: NOTIFY_GROUPS.filter((g, i) => !boxes[i].checked).map(g => g.id), quiet: on.checked ? { from: from.value, to: to.value, tz: zone() } : null });
      const r = await store.call('myAccount', { action: 'notify', notify: want });
      if (n === turn) { member.notify = cur = r.notify; msg.textContent = '✓ اتحفظ. بيتطبق خلال 5 دقايق.'; }
    } catch (e) { if (n === turn) msg.textContent = '⚠️ ماتحفظش: ' + e.message; }
  };
  return card('🎚️ إيه اللي يوصل موبايلي',
    h('p', { class: 'muted small' }, 'الاختيار ده على كل أجهزتك. اللي تقفله مش هيرن ولا يظهر على الشاشة، بس هتلاقيه في الجرس جوه المنصة. رسايل الشات بتلاقيها في الشات.'),
    NOTIFY_GROUPS.map((g, i) => h('label', { class: 'check' }, boxes[i], ` ${g.icon} ${g.name}`)),
    h('h4', {}, '🌙 ساعات الهدوء'),
    h('label', { class: 'check' }, on, ' ماتبعتليش إشعارات في الساعات دي كل يوم'), times,
    h('p', { class: 'muted small' }, 'المكالمات كمان مش هترن فيها. تنبيهات الأمان والرسايل اللي طلبت نفكّرك بيها بتوصل دايمًا.'), msg);
}

function otherDevices(ctx) {
  const { store } = ctx, msg = h('p', { class: 'small', role: 'status' });
  const btn = h('button', { class: 'btn danger', disabled: readOnly(ctx), onclick: async () => {
    if (!await uiConfirm('تخرج من كل الأجهزة التانية؟ الجهاز ده هيفضل داخل، وأي جهاز تاني هيحتاج يدخل من الأول.', { ok: 'اخرج منها', danger: true })) return;
    btn.disabled = true; msg.textContent = 'بيخرّج…';
    try { await store.signOutOthers(); msg.textContent = '✓ خرجت من باقي أجهزتك. جهاز مفتوح عليه النت بيقفل على طول، والمقفول أول ما يتفتح.'; }
    catch (e) { msg.textContent = '⚠️ ' + e.message; }
    btn.disabled = false;
  } }, 'اخرج من كل الأجهزة التانية');
  return card('🚪 الأجهزة التانية', h('p', { class: 'muted small' }, 'لو نسيت حسابك مفتوح على جهاز، أو موبايلك ضاع. لو عليه بصمة متسجلة امسحها كمان من «الدخول بالبصمة».'), btn, msg);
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
