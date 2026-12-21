// «🔌 الربط»: ربط سيرش كونسول وجوجل أناليتكس (GA4) لأي براند من غير مفاتيح.
// المنصة بتقرا بإيميل السيرفر: بيتضاف «محدود» في سيرش كونسول و«قارئ» في أناليتكس. الحفظ لمدير القسم بعد ما الاختبار ينجح.
import { h } from '../../core/ui.js';

export async function connectTab({ store, brand }) {
  const wrap = h('div', { class: 'seo-connect' });
  let info;
  try { info = await store.call('seoConnect', { action: 'info', brandId: brand.id }); }
  catch (e) { return h('p', { class: 'err' }, '⚠️ ' + e.message); }
  const email = info.serverEmail;
  const copy = h('button', { class: 'btn small', onclick: async () => { try { await navigator.clipboard.writeText(email); copy.textContent = '✓ اتنسخ'; } catch { /* المتصفح رفض */ } } }, '📋 انسخ');
  const gsc = h('input', { value: info.gscSite || '', placeholder: 'sc-domain:example.com', dir: 'ltr' });
  const ga = h('input', { value: info.gaProperty || '', placeholder: '123456789', dir: 'ltr', inputmode: 'numeric' });
  const out = h('div', {});
  const line = (label, r, okText) => !r ? null : h('p', { class: r.ok ? 'pos' : 'err', style: 'white-space:pre-line' }, r.ok ? `✅ ${label}: ${okText(r)}` : `⚠️ ${label}: ${r.error}`);
  const run = async action => {
    out.replaceChildren(h('p', { class: 'muted' }, action === 'save' ? 'بيجرّب ويحفظ…' : 'بيجرّب…'));
    try {
      const r = await store.call('seoConnect', { action, brandId: brand.id, gscSite: gsc.value, gaProperty: ga.value });
      out.replaceChildren(
        line('سيرش كونسول', r.gsc, x => `شايف ${x.site} (${x.clicks} نقرة آخر أسبوع)`),
        line('أناليتكس', r.ga, x => `شايف ${x.property} (${x.sessions} زيارة آخر أسبوع)`),
        !r.gsc && !r.ga ? h('p', { class: 'muted' }, 'اكتب خاصية واحدة على الأقل.') : null,
        r.saved ? h('p', { class: 'pos' }, '💾 اتحفظ. الأرقام هتظهر في تاب «📈 الأداء».') : null);
    } catch (e) { out.replaceChildren(h('p', { class: 'err', style: 'white-space:pre-line' }, '⚠️ ' + e.message)); }
  };
  wrap.append(
    h('div', { class: 'card' }, h('h4', {}, '1️⃣ إيميل المنصة'),
      h('p', {}, 'المنصة بتقرا الأرقام بالإيميل ده (قراية بس، مش بتغيّر حاجة):'),
      h('div', { class: 'row' }, h('code', { dir: 'ltr' }, email), copy)),
    h('div', { class: 'card' }, h('h4', {}, '2️⃣ سيرش كونسول (بحث جوجل)'),
      h('ol', {},
        h('li', {}, 'افتح ', h('a', { href: 'https://search.google.com/search-console', target: '_blank', rel: 'noopener' }, 'سيرش كونسول'), ' بالحساب اللي مالك الموقع، واختار الخاصية.'),
        h('li', {}, 'الإعدادات ← المستخدمون والأذونات ← إضافة مستخدم.'),
        h('li', {}, 'الصق إيميل المنصة، والإذن «محدود»، واضغط إضافة.'),
        h('li', {}, 'اكتب الخاصية هنا زي ما هي هناك (لو «نطاق» اكتب الدومين بس).')),
      h('label', {}, 'الخاصية ', gsc)),
    h('div', { class: 'card' }, h('h4', {}, '3️⃣ جوجل أناليتكس (GA4)'),
      h('ol', {},
        h('li', {}, 'افتح ', h('a', { href: 'https://analytics.google.com/', target: '_blank', rel: 'noopener' }, 'أناليتكس'), ' ← الإدارة (⚙️ تحت).'),
        h('li', {}, 'في عمود الخاصية: إدارة الوصول إلى الموقع ← ➕ ← إضافة مستخدمين.'),
        h('li', {}, 'الصق إيميل المنصة، والدور «قارئ» (Viewer)، وشيل علامة «إرسال إشعار بالبريد»، واضغط إضافة.'),
        h('li', {}, 'من «تفاصيل الخاصية» انسخ رقم الخاصية (أرقام بس) واكتبه هنا.')),
      h('label', {}, 'رقم الخاصية ', ga)),
    h('div', { class: 'card' }, h('h4', {}, '4️⃣ جرّب واحفظ'),
      h('div', { class: 'row' },
        h('button', { class: 'btn', onclick: () => run('test') }, '🔎 جرّب الربط'),
        info.canSave ? h('button', { class: 'btn primary', onclick: () => run('save') }, '💾 جرّب واحفظ') : h('span', { class: 'muted small' }, 'الحفظ لمدير القسم.')),
      out));
  return wrap;
}
