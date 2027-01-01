// ربط الإعلانات والسوشيال من «إدارة البراند»: مالك البراند بيوافق بحسابه هو، والربط لبراندُه بس (scope).
// تطبيقات المطوّر بتاعة المنصة ومفاتيحها عند مدير النظام، ومابتظهرش هنا. نفس الحدود على السيرفر (functions/src/brand-setup.js).
import { h, card, empty } from '../core/ui.js';
import { openLink } from '../core/open-link.js';
import { uiAlert, uiConfirm, uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';

const when = iso => iso ? new Date(iso).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—';
export const NET = { facebook: 'فيسبوك', instagram: 'إنستجرام', tiktok: 'تيك توك', youtube: 'يوتيوب', snapchat: 'سناب' };
const NOTE = {
  youtube: 'ادخل بالحساب اللي ماسك القناة، واختار القناة نفسها.',
  meta: 'بيجيب الصفحة وحساب إنستجرام المربوط بيها.',
  instagram: 'لو إنستجرام مش مربوط بصفحة فيسبوك: ادخل بحساب إنستجرام نفسه. لازم يكون بيزنس أو كرييتور.',
  tiktok: 'ادخل بحساب تيك توك بتاع البراند ووافق على كل الصلاحيات.',
  snapchat: 'للنشر على الستوري والسبوتلايت.',
};
// رسالة الرجوع من صفحة الموافقة (?ads / ?soc)
export function linkNotice(k) {
  const q = new URLSearchParams(location.search), v = q.get(k); if (!v) return null;
  history.replaceState(null, '', location.pathname + location.hash);
  const n = +q.get('n') || 0;
  return h('p', { class: v === 'ok' ? 'small ok' : 'small err' }, v === 'ok'
    ? n === 1 ? '✅ اتربط الحساب.' : `✅ اتربطت. لقينا ${n} حساب، علّم على اللي يخص البراند.` : `⚠️ الربط ماكملش: ${q.get('m') || ''}`);
}
export const opener = (label, ready, start, redraw) => { const b = h('button', { type: 'button', class: 'primary', disabled: !ready, onclick: async () => {
  b.disabled = true;
  try { if (await openLink(async () => (await start()).url, { redraw }) === 'here') { b.textContent = 'بيفتح صفحة الموافقة…'; return; } } catch (e) { uiError(e.message); }
  b.disabled = false; } }, label); return b; };
const notReady = () => h('p', { class: 'muted small' }, 'المنصة دي لسه بتتجهّز عند مدير النظام، وأول ما تجهز الزرار هيشتغل.');

// سطر حساب: علامة «ده بتاع البراند». اللي رابطه مدير النظام بيظهر من غير علامة
function accountRow(a, text, set, more = null) {
  const box = h('input', { type: 'checkbox', checked: a.on, disabled: !a.own, 'aria-label': `${a.name} بتاع البراند`, onchange: async () => {
    const on = box.checked; box.disabled = true;
    try { await set(on); undoToast(on ? `${a.name} بقى محسوب على البراند` : `${a.name} اتشال من البراند`, async () => { await set(!on); box.checked = !on; }); }
    catch (e) { box.checked = !on; uiError(e.message); } box.disabled = false; } });
  return h('li', { class: 'bl-acc' }, h('label', { class: 'check' }, a.own ? box : null, h('span', {}, h('b', {}, a.name), ' ', h('small', { class: a.lastError ? 'err' : 'muted' }, a.lastError ? '⚠️ ' + a.lastError : text), a.own || more?.tagName === 'SELECT' ? null : h('small', { class: 'muted' }, ' · رابطه مدير النظام'))), more);
}

// shared(key): لمدير النظام، اختيار البراند جنب حساب الدخول المشترك
export function adsLinks({ store, brand, list, redraw, shared = () => null }) {
  const call = (name, data) => store.call(name, { scope: brand.id, ...data });
  return card('📊 حسابات الإعلانات', linkNotice('ads'),
    h('p', { class: 'muted small' }, 'وافق بحسابك على المنصة، والصرف والحملات بيتسحبوا لوحدهم كل 3 ساعات لقسم الإعلانات والحسابات. المنصة بتقرا الأرقام بس، مابتعدّلش في حملاتك.'),
    list.map(p => {
      const linked = p.status === 'live' || p.status === 'error', mine = p.accounts.filter(a => a.on);
      const pull = h('button', { type: 'button', onclick: async () => { pull.disabled = true; pull.textContent = 'بيسحب…';
        try { const r = await call('adPullNow', { platform: p.id, days: 30 }); uiAlert(r.errors?.length ? 'فيه حسابات ماكملتش:\n' + r.errors.join('\n') : '✅ اتسحب صرف آخر 30 يوم.', { tone: r.errors?.length ? 'warn' : 'ok' }); await redraw(); }
        catch (e) { uiError(e.message); pull.disabled = false; pull.textContent = '🔄 اسحب آخر 30 يوم'; } } }, '🔄 اسحب آخر 30 يوم');
      return h('div', { class: 'connect-box' },
        h('p', {}, h('b', {}, p.name), ' ', h('span', { class: 'pill ' + (p.status === 'error' ? 'red' : mine.length ? 'green' : 'gray') }, p.status === 'error' ? 'الربط فيه مشكلة' : mine.length ? 'متوصلة' : linked ? 'اختار الحساب' : 'مش متوصلة'),
          linked && p.lastSync ? h('small', { class: 'muted' }, ` آخر سحب ${when(p.lastSync)}`) : null),
        p.lastError ? h('p', { class: 'small err' }, '⚠️ ' + p.lastError) : null,
        p.accounts.length ? h('ul', { class: 'list' }, p.accounts.map(a => accountRow(a, `${a.currency || ''}${a.lastSync ? ' · آخر سحب ' + when(a.lastSync) : ''}`, on => call('adAccountSet', { key: a.key, on }), a.own ? null : shared(a.key)))) : null,
        p.ready ? null : notReady(),
        h('div', { class: 'chips' }, opener(linked ? '🔗 اربط تاني' : '🔗 اربط بضغطة', p.ready, () => call('adOAuthStart', { platform: p.id }), redraw), linked ? pull : null,
          linked ? h('button', { type: 'button', class: 'link danger', onclick: async () => {
            if (!await uiConfirm(`تفصل ${p.name}؟ السحب هيقف، والأرقام اللي اتسحبت بتفضل.`, { ok: 'افصل', danger: true })) return;
            try { await store.call('brandSetup', { brandId: brand.id, action: 'adsOff', platform: p.id }); await redraw(); } catch (e) { uiError(e.message); } } }, 'افصل') : null));
    }));
}

export function socialLinks({ store, brand, conns, redraw, shared = () => null }) {
  const call = data => store.call('socialConnect', { scope: brand.id, ...data });
  const row = a => {
    const direct = h('input', { type: 'checkbox', checked: a.direct, onchange: async () => { const on = direct.checked; direct.disabled = true;
      try { await call({ action: 'direct', key: a.key, on }); undoToast(on ? `${a.name}: النشر من المنصة شغال` : `${a.name}: النشر من المنصة وقف`, async () => { await call({ action: 'direct', key: a.key, on: !on }); direct.checked = !on; }); }
      catch (e) { direct.checked = !on; uiError(e.message); } direct.disabled = false; } });
    return accountRow(a, NET[a.net] || a.net, on => call({ action: 'assign', key: a.key, on }), h('div', { class: 'chips' },
      !a.own && !a.canPublish ? null : a.canPublish ? h('label', { class: 'check small' }, direct, ' ينشر من المنصة') : h('small', { class: 'muted' }, 'النشر من المنصة محتاج تجديد الربط'), a.own ? null : shared(a.key),
      a.own ? h('button', { type: 'button', class: 'link danger', onclick: async () => {
        if (!await uiConfirm(`تفصل ${a.name}؟ الأرقام والتعليقات والنشر هيقفوا لحد ما تربطه تاني.`, { ok: 'افصل', danger: true })) return;
        try { await call({ action: 'remove', key: a.key }); await redraw(); } catch (e) { uiError(e.message); } } }, 'افصل') : null));
  };
  return card('📱 حسابات السوشيال', linkNotice('soc'),
    h('p', { class: 'muted small' }, 'من هنا بتيجي أرقام ومنشورات وتعليقات قسم «السوشيال»، والنشر من الاستوديو. الموافقة بتتفتح بحسابك على المنصة نفسها.'),
    conns.map(c => h('div', { class: 'connect-box' },
      h('p', {}, h('b', {}, c.name), ' ', h('span', { class: 'pill ' + (c.accounts.some(a => a.on) || c.oneup?.length ? 'green' : 'gray') }, c.accounts.some(a => a.on) ? 'متوصل' : c.oneup?.length ? 'متوصل عن طريق OneUp' : 'مش متوصل')),
      h('p', { class: 'muted small' }, NOTE[c.id] || ''),
      c.accounts.length ? h('ul', { class: 'list' }, c.accounts.map(row)) : null,
      c.oneup?.length ? h('p', { class: 'small' }, `${c.oneup.join('، ')}: بينشر عن طريق OneUp لحد ما الربط المباشر يتفعّل.`) : c.ready ? null : notReady(),
      c.oneup?.length ? null : h('div', { class: 'chips' }, opener(c.accounts.length ? '🔗 اربط حساب تاني أو جدّد' : '🔗 اربط بضغطة', c.ready, () => call({ action: 'start', conn: c.id }), redraw)))),
    conns.length ? null : empty('مفيش منصات متاحة.'));
}
