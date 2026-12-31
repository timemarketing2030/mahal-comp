// الإدارة ← «تطبيقات المنصات» (مدير النظام بس): تطبيق ميتا وجوجل وتيك توك وسناب ومفتاح OneUp. كل مفتاح مرة واحدة للمنصة كلها.
// مين من الحسابات بتاع أنهي براند بيتحدد من «إدارة البراند ← الإعلانات / السوشيال» (brand-shared.js)، مش من هنا.
import { h, card } from '../core/ui.js';
import { openLink } from '../core/open-link.js';
import { uiAlert, uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { guideBox } from '../connectors/guides.js';

const when = iso => iso ? new Date(iso).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—';
const APP = { meta: 'meta', instagram: 'meta', youtube: 'google', tiktok: 'tiktok', snapchat: 'snap' }; // ربط السوشيال ← تطبيقه
const secretBox = (placeholder, size = 28) => h('input', { type: 'password', autocomplete: 'new-password', 'data-lpignore': 'true', 'data-1p-ignore': 'true', dir: 'ltr', size, placeholder, 'aria-label': placeholder });

// رسالة الرجوع من صفحة الموافقة (?ads / ?soc)
function returnNotice() {
  const q = new URLSearchParams(location.search), v = q.get('ads') || q.get('soc'); if (!v) return null;
  history.replaceState(null, '', location.pathname + location.hash);
  return h('p', { class: v === 'ok' ? 'small ok' : 'small err' }, v === 'ok' ? `✅ اتربطت. الحسابات: ${q.get('n') || 0}. وزّعها من «إدارة البراند» بتاعة كل براند.` : `⚠️ الربط ماكملش: ${q.get('m') || ''}`);
}
// زرار بينفّذ ويحدّث الصفحة، ولو فشل بيقول السبب
const act = (label, cls, fn, redraw, busy = 'ثواني…') => { const b = h('button', { type: 'button', class: cls || 'btn', onclick: async () => {
  b.disabled = true; b.textContent = busy; try { if (await fn() !== false) { await redraw(); return; } } catch (e) { uiError(e.message); } b.disabled = false; b.textContent = label; } }, label); return b; };

export async function appsView({ store }, redraw) {
  const notice = returnNotice(), ask = (n, d) => store.call(n, d).then(v => ({ v }), e => ({ e }));
  const [ads, soc, one] = await Promise.all([ask('adPlatforms', {}), ask('socialConnect', { action: 'status' }), ask('oneup', { action: 'status' })]);
  if (ads.e) return card('تطبيقات المنصات', h('p', { class: 'small err' }, '⚠️ ' + ads.e.message));
  const st = soc.v || { conns: [] };
  const flag = (name, label) => { const put = on => store.call('socialConnect', { action: 'flag', flag: name, on });
    const box = h('input', { type: 'checkbox', checked: !!st[name], onchange: async () => { const on = box.checked; box.disabled = true;
      try { await put(on); undoToast(`${label}: ${on ? 'اتعلّم' : 'اتشال'}`, async () => { await put(!on); await redraw(); }); await redraw(); } catch (e) { box.checked = !on; box.disabled = false; uiError(e.message); } } });
    return h('label', { class: 'soc-direct' }, box, ' ', label); };
  const link = (label, off, start, primary) => { const b = act(label, primary ? 'primary' : '', async () => { await openLink(async () => (await start()).url, { redraw }); return false; }, redraw); b.disabled = off; return b; };

  // رقم تكوين ميتا لكل طريقة ربط (صفحة فيسبوك، أو دخول إنستجرام نفسه)
  const config = c => { const cur = c.configId ?? (c.id === 'meta' ? st.metaConfigId : null), perms = c.perms || st.metaPerms || [];
    const v = h('input', { dir: 'ltr', inputmode: 'numeric', value: cur || '', placeholder: 'Configuration ID', 'aria-label': `رقم تكوين ${c.name}` });
    return h('details', { open: !cur }, h('summary', {}, `رقم تكوين ${c.name} `, h('small', { class: 'muted' }, cur ? '✓ متحفوظ' : '(مرة واحدة)')),
      h('p', { class: 'small' }, 'من تطبيق المنصة في ', h('a', { href: 'https://developers.facebook.com/apps/', target: '_blank', rel: 'noopener' }, 'مطوّري ميتا ↗'), c.id === 'instagram' ? ': حالة استخدام إنستجرام ← الإعداد بـ Unified login ← تكوين جديد بتوكن مابينتهيش، بالصلاحيات دي. ولحد ما ميتا توافق على التطبيق، ضيف الحساب «مختبِر إنستجرام» في الأدوار ويقبل الدعوة من إنستجرام.' : ': تسجيل الدخول للأعمال ← التكوينات ← تكوين جديد بتوكن «مستخدم نظام»، بالصلاحيات دي:'),
      h('p', { class: 'small', dir: 'ltr', style: 'overflow-wrap:anywhere' }, perms.join(', ')),
      h('div', { class: 'chips' }, v, act('احفظ الرقم', '', () => store.call('socialConnect', { action: 'config', conn: c.id, configId: v.value.trim() }), redraw))); };
  const extra = c => c.needsConfig ? config(c)
    : c.id === 'tiktok' ? h('details', {}, h('summary', {}, 'إعداد النشر على تيك توك (مرة واحدة)'), h('p', { class: 'muted small' }, 'علّم هنا بعد ما تيك توك يوافق للتطبيق على صلاحية نشر المحتوى، وبعدها وثّق العنوان وجدّد ربط الحساب.'), flag('ttPublish', 'تيك توك وافق على صلاحية النشر'),
      h('div', { class: 'chips' }, act(st.ttVerified ? '✓ عنوان الملفات متوثّق (وثّقه تاني)' : 'وثّق عنوان الملفات', '', () => store.call('socialConnect', { action: 'verifyMedia' }), redraw)))
      : c.id === 'snapchat' ? h('div', {}, flag('snapReady', 'سناب وافق على التطبيق (النشر والأرقام)'), st.snapReady ? null : h('p', { class: 'muted small' }, 'لحد ما يوافق، سناب ماشي عن طريق OneUp.')) : null;

  const app = p => {
    const conns = st.conns.filter(c => APP[c.id] === p.id), accs = p.accounts.filter(a => !a.off), free = accs.filter(a => !a.brandId).length;
    const pages = conns.flatMap(c => c.accounts).filter(a => !a.off), freePages = pages.filter(a => !a.brandId).length;
    const secret = secretBox(p.hasSecret ? 'السيكرت متحفوظ ✓ (لزق جديد لو اتغير)' : 'Client Secret / App Secret'), dev = p.needsDevToken ? secretBox(p.hasDevToken ? 'توكن المطوّر متحفوظ ✓' : 'Developer token (Google Ads)', 24) : null;
    const count = (n, f, one) => `${one}: ${n}${f ? `، منهم ${f} من غير براند` : ''}`;
    return h('div', { class: 'connect-box pa-app' },
      h('p', {}, h('b', {}, `تطبيق ${p.name}`), ' ', h('span', { class: 'pill ' + (p.hasSecret ? 'green' : 'gray') }, p.hasSecret ? 'المفتاح متحفوظ' : p.ready ? 'مستني المفتاح' : 'لسه بيتجهّز')),
      p.ready ? [guideBox(p.id, !p.hasSecret), h('div', { class: 'chips' }, secret, dev, act('احفظ', '', async () => { const s = secret.value.trim(), d = dev?.value.trim() || ''; if (!s && !d) return false; await store.call('adOAuthSecret', { platform: p.id, clientSecret: s, developerToken: d }); }, redraw))] : null,
      conns.map(extra),
      h('details', { open: p.status === 'error' }, h('summary', {}, '🔗 دخول الشركة المشترك'),
        h('p', { class: 'muted small' }, 'للحسابات اللي ماسكينها بدخول واحد لأكتر من براند. البراند اللي ليه دخول لوحده بيتربط من «إدارة البراند» بتاعته.'),
        p.ready ? h('p', { class: 'small' }, p.status === 'live' ? `الإعلانات متوصلة · آخر سحب ${when(p.lastSync)}` : p.status === 'error' ? 'الإعلانات: الربط فيه مشكلة' : 'الإعلانات مش متوصلة', accs.length ? ` · ${count(accs.length, free, 'حسابات الإعلانات')}` : '', pages.length ? ` · ${count(pages.length, freePages, 'حسابات السوشيال')}` : '') : null,
        p.lastError ? h('p', { class: 'small err' }, '⚠️ ' + p.lastError) : null,
        h('div', { class: 'chips' },
          p.ready ? link(p.status === 'live' ? 'الإعلانات: اربط تاني' : 'اربط الإعلانات', !p.hasSecret, () => store.call('adOAuthStart', { platform: p.id, brandId: '' }), p.status !== 'live') : null,
          p.status === 'live' ? act('🔄 اسحب آخر 30 يوم', '', async () => { const r = await store.call('adPullNow', { platform: p.id, days: 30 }); uiAlert(`اتسحب صرف آخر 30 يوم. الحسابات: ${r.accounts}.` + (r.errors?.length ? '\nفيه حسابات ماكملتش:\n' + r.errors.join('\n') : ''), { tone: r.errors?.length ? 'warn' : 'ok' }); }, redraw, 'بيسحب…') : null,
          conns.map(c => { const wait = c.needsFlag && !st[c.needsFlag]; return link(`${c.name}: ${wait ? 'مستني الموافقة' : c.accounts.length ? 'اربط حساب تاني أو جدّد' : 'اربط'}`, !c.hasSecret || wait || (c.needsConfig && !(c.configId ?? st.metaConfigId)), () => store.call('socialConnect', { action: 'start', conn: c.id })); }))));
  };
  const up = one.v, key = secretBox(up?.hasKey ? 'المفتاح متحفوظ ✓ (لزق جديد لو اتغير)' : 'OneUp API key', 30);
  const oneup = h('div', { class: 'connect-box pa-app' }, h('p', {}, h('b', {}, 'OneUp (النشر والجدولة)'), ' ', h('span', { class: 'pill ' + (up?.hasKey ? 'green' : 'gray') }, up?.hasKey ? 'المفتاح متحفوظ' : 'مستني المفتاح')),
    one.e ? h('p', { class: 'small err' }, '⚠️ ' + one.e.message) : [
      h('p', { class: 'muted small' }, 'المفتاح من OneUp ← API Access، بيتلزق مرة واحدة. توزيع الحسابات من «إدارة البراند ← السوشيال». ', h('a', { href: 'https://www.oneupapp.io/api-access', target: '_blank', rel: 'noopener' }, 'افتح صفحة المفتاح ↗')),
      up.hasKey ? h('p', { class: 'small' }, `آخر تحديث ${when(up.lastSync)}`) : null, up.lastError ? h('p', { class: 'small err' }, '⚠️ ' + up.lastError) : null,
      h('div', { class: 'chips' }, key, act('احفظ واربط', '', async () => { if (!key.value.trim()) return false; const r = await store.call('oneup', { action: 'saveKey', apiKey: key.value.trim() }); uiAlert(`✅ اتربط. الحسابات: ${r.accounts}، والمجموعات: ${r.categories}.`); }, redraw, 'بيجرّب المفتاح…'),
        up.hasKey ? act('🔄 حدّث الحسابات', '', () => store.call('oneup', { action: 'refresh' }), redraw, 'بيحدّث…') : null)]);
  return card('📲 تطبيقات المنصات', notice,
    h('p', { class: 'muted small' }, 'تطبيق المنصة ومفتاحه مرة واحدة لكل البراندات. المفتاح بيتحفظ على السيرفر بس ومابيظهرش تاني. أنهي حساب بتاع أنهي براند بيتحدد من «إدارة البراند».'),
    soc.e ? h('p', { class: 'small err' }, '⚠️ السوشيال: ' + soc.e.message) : null, ads.v.platforms.map(app), oneup);
}
