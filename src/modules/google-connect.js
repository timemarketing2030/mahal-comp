// الإدارة ← «🔎 سيرش كونسول وأناليتكس»: ربط مركزي لكل البراندات من غير مفاتيح.
// المنصة بتقرا بإيميل السيرفر: بيتضاف «محدود» في سيرش كونسول و«قارئ» في أناليتكس.
// كل براند ليه سطر: الخاصية + رقم أناليتكس ← جرّب / جرّب واحفظ (الحفظ بعد ما الاختبار ينجح).
import { h, card } from '../core/ui.js';
import { openLink } from '../core/open-link.js';
import { uiConfirm, uiError } from '../core/dialog.js';

const wrapText = 'overflow-wrap:anywhere;word-break:break-word;min-width:0;max-width:100%';

function brandRow(store, b, info) {
  const gsc = h('input', { value: info.gscSite || '', placeholder: 'sc-domain:example.com', dir: 'ltr', style: 'width:100%' });
  const ga = h('input', { value: info.gaProperty || '', placeholder: '123456789', dir: 'ltr', inputmode: 'numeric', style: 'width:100%' });
  const out = h('div', { style: wrapText });
  const line = (label, r, okText) => !r ? null : h('p', { class: r.ok ? 'small pos' : 'small err', style: 'white-space:pre-line;' + wrapText }, r.ok ? `✅ ${label}: ${okText(r)}` : `⚠️ ${label}: ${r.error}`);
  const run = async action => {
    out.replaceChildren(h('p', { class: 'muted small' }, action === 'save' ? 'بيجرّب ويحفظ…' : 'بيجرّب…'));
    try {
      const r = await store.call('seoConnect', { action, brandId: b.id, gscSite: gsc.value, gaProperty: ga.value });
      out.replaceChildren(
        line('سيرش كونسول', r.gsc, x => `شايف ${x.site} (${x.clicks} نقرة آخر أسبوع)`),
        line('أناليتكس', r.ga, x => `شايف ${x.property} (${x.sessions} زيارة آخر أسبوع)`),
        !r.gsc && !r.ga ? h('p', { class: 'muted small' }, 'اكتب خاصية واحدة على الأقل.') : null,
        r.saved ? h('p', { class: 'small pos' }, '💾 اتحفظ. الأرقام بتظهر في قسم السيو ← «📈 الأداء».') : null);
    } catch (e) { out.replaceChildren(h('p', { class: 'small err', style: 'white-space:pre-line;' + wrapText }, '⚠️ ' + e.message)); }
  };
  const linked = [info.gscSite && 'سيرش كونسول ✓', info.gaProperty && 'أناليتكس ✓'].filter(Boolean).join(' · ') || 'مش متربط';
  return card(`${b.name}`,
    h('p', { class: 'muted small' }, linked),
    h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px' },
      h('label', { style: 'min-width:0' }, 'خاصية سيرش كونسول', gsc),
      h('label', { style: 'min-width:0' }, 'رقم خاصية أناليتكس (GA4)', ga)),
    h('div', { class: 'row', style: 'flex-wrap:wrap;margin-top:8px' },
      h('button', { class: 'btn', onclick: () => run('test') }, '🔎 جرّب'),
      info.canSave ? h('button', { class: 'btn primary', onclick: () => run('save') }, '💾 جرّب واحفظ') : null),
    out, (b.channels || []).some(c => c.type === 'woocommerce') ? postsRow(store, b) : null);
}

// مقالات الموقع (ووردبريس): موافقة مرة واحدة من أدمن الموقع، وبعدها داش السيو بيكتب المقالات من غير دخول ووردبريس
function postsRow(store, b) {
  const on = b.modules?.seo?.posts?.on;
  const go = h('button', { class: 'btn' + (on ? '' : ' primary'), onclick: async () => {
    go.disabled = true;
    try { if (await openLink(async () => (await store.call('seoPosts', { action: 'start', brandId: b.id })).url, { text: 'تفتح موافقة ووردبريس فين؟ لازم تكون داخل الموقع هناك كأدمن. المنصة هتقدر تكتب وتعدّل المقالات وكلام الأقسام، وتقدر تلغي ده من هنا أو من ملفك في ووردبريس.' }) === 'here') return; }
    catch (e) { uiError(e.message); }
    go.disabled = false;
  } }, on ? 'اربط من جديد' : '🔗 اربط المقالات والأقسام');
  const off = on ? h('button', { class: 'btn', onclick: async () => {
    if (!await uiConfirm('تفصل مقالات وأقسام الموقع؟ تعديلهم من داش السيو هيقف لحد ما تربط تاني.', { ok: 'افصل', danger: true })) return;
    try { await store.call('seoPosts', { action: 'off', brandId: b.id }); location.reload(); } catch (e) { uiError(e.message); }
  } }, 'افصل') : null;
  return h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px' }, h('span', {}, on ? '📝 مقالات وأقسام الموقع: متربطين ✓' : '📝 مقالات وأقسام الموقع: مش متربطين'), go, off);
}
function wpBanner() {
  const q = new URLSearchParams(location.search); if (!q.get('wp')) return null;
  const ok = q.get('wp') === 'ok'; history.replaceState(null, '', location.pathname + location.hash);
  return card(ok ? '✅ مقالات وأقسام الموقع اتربطوا' : '⚠️ ربط المقالات ماكملش', h('p', {}, ok ? 'بقوا في داش السيو ← «📝 المقالات» و«🗂️ الأقسام».' : q.get('m') || ''));
}

// only = براند واحد (من «إدارة البراند»)، وغير كده كل البراندات
export async function googleConnectView({ store, only = null }) {
  const brands = only ? [only] : (await store.brands().catch(() => [])).filter(b => !b.archived);
  if (!brands.length) return card('سيرش كونسول وأناليتكس', h('p', { class: 'muted' }, 'مفيش براندات.'));
  const infos = await Promise.all(brands.map(b => store.call('seoConnect', { action: 'info', brandId: b.id }).catch(e => ({ error: e.message }))));
  const email = infos.find(i => i.serverEmail)?.serverEmail || '';
  const copy = h('button', { class: 'btn small', onclick: async () => { try { await navigator.clipboard.writeText(email); copy.textContent = '✓ اتنسخ'; } catch { /* المتصفح رفض */ } } }, '📋 انسخ');
  return h('div', { style: wrapText }, wpBanner(),
    card('🔎 سيرش كونسول وأناليتكس',
      h('p', {}, 'المنصة بتقرا أرقام بحث جوجل والزيارات بالإيميل ده (قراية بس، مش بتغيّر حاجة):'),
      h('div', { class: 'row', style: 'flex-wrap:wrap;gap:8px;align-items:center' },
        h('code', { dir: 'ltr', style: 'word-break:break-all;' + wrapText }, email || '—'), copy),
      h('details', { style: 'margin-top:10px' }, h('summary', {}, 'إزاي أضيفه في سيرش كونسول'),
        h('ol', {},
          h('li', {}, 'افتح ', h('a', { href: 'https://search.google.com/search-console', target: '_blank', rel: 'noopener' }, 'سيرش كونسول'), ' بالحساب اللي مالك الموقع، واختار الخاصية.'),
          h('li', {}, 'الإعدادات ← المستخدمون والأذونات ← إضافة مستخدم.'),
          h('li', {}, 'الصق إيميل المنصة، والإذن «محدود»، واضغط إضافة.'),
          h('li', {}, 'اكتب الخاصية تحت زي ما هي هناك (لو «نطاق» اكتب الدومين بس).'))),
      h('details', {}, h('summary', {}, 'إزاي أضيفه في أناليتكس (GA4)'),
        h('ol', {},
          h('li', {}, 'افتح ', h('a', { href: 'https://analytics.google.com/', target: '_blank', rel: 'noopener' }, 'أناليتكس'), ' ← الإدارة (⚙️ تحت).'),
          h('li', {}, 'في عمود الخاصية: إدارة الوصول إلى الموقع ← ➕ ← إضافة مستخدمين.'),
          h('li', {}, 'الصق إيميل المنصة، والدور «قارئ» (Viewer)، وشيل علامة «إرسال إشعار بالبريد»، واضغط إضافة.'),
          h('li', {}, 'من «تفاصيل الخاصية» انسخ رقم الخاصية (أرقام بس) واكتبه تحت.')))),
    ...brands.map((b, i) => infos[i].error ? card(b.name, h('p', { class: 'small err' }, '⚠️ ' + infos[i].error)) : brandRow(store, b, infos[i])));
}
