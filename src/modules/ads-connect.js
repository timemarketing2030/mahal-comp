// ربط منصات الإعلانات (للمدير): سيكرت التطبيق مرة واحدة، وبعدين «اربط بضغطة» تفتح صفحة موافقة المنصة وترجع هنا.
// بعد الربط السيرفر بيسحب صرف كل حملة كل 3 ساعات، وقسم الحسابات بياخده بدل الإدخال اليدوي.
import { h, card } from '../core/ui.js';

const when = iso => iso ? new Date(iso).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—';

// رسالة الرجوع من صفحة الموافقة (?ads=ok|err في اللينك)
export function adsReturnNotice() {
  const q = new URLSearchParams(location.search);
  if (!q.get('ads')) return null;
  const ok = q.get('ads') === 'ok';
  history.replaceState(null, '', location.pathname + location.hash);
  return h('p', { class: ok ? 'small ok' : 'small err' }, ok
    ? `✅ اتربطت. لقيت ${q.get('n') || 0} حساب إعلاني واتسحب صرف آخر 14 يوم.`
    : `⚠️ الربط ماكملش: ${q.get('m') || ''}`);
}

export async function adsConnectView({ store, brand }, redraw) {
  const notice = adsReturnNotice();
  let list;
  try { list = (await store.call('adPlatforms', {})).platforms; }
  catch (e) { return card('ربط الإعلانات', h('p', { class: 'small err' }, '⚠️ ' + e.message)); }
  const rows = list.map(p => {
    const msg = h('p', { class: 'small' });
    const fail = (e, b, label) => { msg.textContent = '⚠️ ' + e.message; msg.className = 'small err'; if (b) { b.disabled = false; b.textContent = label; } };
    if (!p.ready) return h('div', { class: 'connect-box' }, h('b', {}, p.name), ' ', h('small', { class: 'muted' }, 'بنجهّز تطبيق المطوّر بتاعها.'));
    const secret = h('input', { type: 'password', autocomplete: 'new-password', 'data-lpignore': 'true', 'data-1p-ignore': 'true', dir: 'ltr', size: 28,
      placeholder: p.hasSecret ? 'متحفوظ ✓ (لزق جديد لو اتغير)' : 'Client Secret / App Secret' });
    const dev = p.needsDevToken ? h('input', { type: 'password', autocomplete: 'new-password', 'data-lpignore': 'true', 'data-1p-ignore': 'true', dir: 'ltr', size: 24,
      placeholder: p.hasDevToken ? 'توكن المطوّر متحفوظ ✓' : 'Developer token (Google Ads)' }) : null;
    const save = h('button', { onclick: async () => {
      if (!secret.value.trim() && !dev?.value.trim()) return;
      save.disabled = true;
      try { await store.call('adOAuthSecret', { platform: p.id, clientSecret: secret.value.trim(), developerToken: dev?.value.trim() || '' }); secret.value = ''; if (dev) dev.value = ''; await redraw(); }
      catch (e) { fail(e, save, 'احفظ'); }
    } }, 'احفظ');
    const go = h('button', { class: 'primary', disabled: !p.hasSecret, onclick: async () => {
      go.disabled = true; go.textContent = 'بيفتح صفحة الموافقة…';
      try { location.href = (await store.call('adOAuthStart', { platform: p.id, brandId: brand?.id || '' })).url; }
      catch (e) { fail(e, go, '🔗 اربط بضغطة'); }
    } }, p.status === 'live' ? '🔗 اربط تاني' : '🔗 اربط بضغطة');
    const pull = p.status === 'live' ? h('button', { onclick: async () => {
      pull.disabled = true; pull.textContent = 'بيسحب…';
      try { const r = await store.call('adPullNow', { platform: p.id, days: 30 }); alert(`اتسحب صرف آخر 30 يوم لـ ${r.accounts} حساب.` + (r.errors?.length ? '\n' + r.errors.join('\n') : '')); await redraw(); }
      catch (e) { fail(e, pull, '🔄 اسحب آخر 30 يوم'); }
    } }, '🔄 اسحب آخر 30 يوم') : null;
    const state = p.status === 'live' ? `متوصلة · آخر سحب ${when(p.lastSync)}` : p.status === 'error' ? 'الربط فيه مشكلة' : 'مش متوصلة';
    return h('div', { class: 'connect-box' },
      h('p', {}, h('b', {}, p.name), ' ', h('small', { class: 'muted' }, state)),
      p.lastError ? h('p', { class: 'small err' }, '⚠️ ' + p.lastError) : null,
      h('div', { class: 'chips' }, secret, dev, save),
      h('div', { class: 'chips' }, go, pull),
      p.accounts.length ? h('ul', { class: 'list' }, p.accounts.map(a => h('li', {}, h('span', {}, a.name, ' ', h('small', { class: 'muted' }, `${a.currency || ''} · ${a.lastError ? '⚠️ ' + a.lastError : 'آخر سحب ' + when(a.lastSync)}`))))) : null,
      msg);
  });
  return card('ربط منصات الإعلانات',
    notice,
    h('p', { class: 'muted small' }, 'سيكرت التطبيق بيتلزق مرة واحدة وبيتحفظ على السيرفر بس (مابيظهرش تاني). بعدها «اربط بضغطة» هتفتح صفحة موافقة المنصة بحسابك، اختار الحسابات الإعلانية ووافق وهترجع هنا. الصرف بيتسحب لوحده كل 3 ساعات، واختيار الحملات اللي تتحسب على كل براند من قسم الحسابات.'),
    ...rows);
}
