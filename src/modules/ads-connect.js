// ربط منصات الإعلانات (للمدير): سيكرت التطبيق مرة واحدة، وبعدين «اربط بضغطة» تفتح صفحة موافقة المنصة وترجع هنا.
// بعد الربط السيرفر بيسحب صرف كل حملة كل 3 ساعات، وقسم الحسابات بياخده بدل الإدخال اليدوي.
import { h, card } from '../core/ui.js';
import { openLink } from '../core/open-link.js';
import { uiAlert, uiError } from '../core/dialog.js';
import { guideBox } from '../connectors/guides.js';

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
  const brands = (await store.brands().catch(() => [])).filter(b => !b.archived);
  // كل حساب: براند ولا «مش محتاجه» (بيتشال من السحب ومن قسم الحسابات)
  const owner = a => {
    const sel = h('select', { onchange: async () => {
      sel.disabled = true;
      try { await store.call('adAccountSet', { key: a.key, off: sel.value === '_off', brandId: sel.value === '_off' ? '' : sel.value }); await redraw(); }
      catch (e) { uiError(e.message); sel.disabled = false; }
    } },
      h('option', { value: '' }, '— اختار البراند —'),
      ...brands.map(b => h('option', { value: b.id, selected: a.brandId === b.id }, b.name)),
      h('option', { value: '_off', selected: a.off }, '⛔ مش محتاجه'));
    return sel;
  };
  const acctRow = a => h('li', { style: a.off ? 'opacity:.5' : '' }, h('span', {}, a.name, ' ',
    h('small', { class: 'muted' }, a.off ? 'مابيتسحبش' : `${a.currency || ''} · ${a.lastError ? '⚠️ ' + a.lastError : 'آخر سحب ' + when(a.lastSync)}`)), ' ', owner(a));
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
      go.disabled = true;
      try { if (await openLink(async () => (await store.call('adOAuthStart', { platform: p.id, brandId: brand?.id || '' })).url, { redraw }) !== 'here') go.disabled = false; }
      catch (e) { fail(e, go, '🔗 اربط بضغطة'); }
    } }, p.status === 'live' ? '🔗 اربط تاني' : '🔗 اربط بضغطة');
    const pull = p.status === 'live' ? h('button', { onclick: async () => {
      pull.disabled = true; pull.textContent = 'بيسحب…';
      try { const r = await store.call('adPullNow', { platform: p.id, days: 30 }); uiAlert(`اتسحب صرف آخر 30 يوم لـ ${r.accounts} حساب.` + (r.errors?.length ? '\nفيه حسابات ماكملتش:\n' + r.errors.join('\n') : ''), { tone: r.errors?.length ? 'warn' : 'ok' }); await redraw(); }
      catch (e) { fail(e, pull, '🔄 اسحب آخر 30 يوم'); }
    } }, '🔄 اسحب آخر 30 يوم') : null;
    const state = p.status === 'live' ? `متوصلة · آخر سحب ${when(p.lastSync)}` : p.status === 'error' ? 'الربط فيه مشكلة' : 'مش متوصلة';
    return h('div', { class: 'connect-box' },
      h('p', {}, h('b', {}, p.name), ' ', h('small', { class: 'muted' }, state)),
      p.lastError ? h('p', { class: 'small err' }, '⚠️ ' + p.lastError) : null,
      guideBox(p.id, p.status !== 'live'),
      h('div', { class: 'chips' }, secret, dev, save),
      h('div', { class: 'chips' }, go, pull),
      p.accounts.length ? h('ul', { class: 'list' }, [...p.accounts].sort((x, y) => (x.off - y.off) || String(x.name).localeCompare(String(y.name))).map(acctRow)) : null,
      msg);
  });
  return card('ربط منصات الإعلانات',
    notice,
    h('p', { class: 'muted small' }, 'سيكرت التطبيق بيتلزق مرة واحدة وبيتحفظ على السيرفر بس (مابيظهرش تاني). بعدها «اربط بضغطة» هتفتح صفحة موافقة المنصة بحسابك، اختار الحسابات الإعلانية ووافق وهترجع هنا. الصرف بيتسحب لوحده كل 3 ساعات، وجنب كل حساب اختار البراند بتاعه، أو «مش محتاجه» عشان يتشال من السحب. قسم الحسابات في كل براند بيعرض حساباته بس (واللي لسه ماتحددش)، ومنه تختار الحملات.'),
    ...rows);
}
