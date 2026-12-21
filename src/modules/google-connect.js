// الإدارة ← «🔎 سيرش كونسول وأناليتكس»: ربط مركزي لكل البراندات من غير مفاتيح.
// المنصة بتقرا بإيميل السيرفر: بيتضاف «محدود» في سيرش كونسول و«قارئ» في أناليتكس.
// كل براند ليه سطر: الخاصية + رقم أناليتكس ← جرّب / جرّب واحفظ (الحفظ بعد ما الاختبار ينجح).
import { h, card } from '../core/ui.js';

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
    out);
}

export async function googleConnectView({ store }) {
  const brands = (await store.brands().catch(() => [])).filter(b => !b.archived);
  if (!brands.length) return card('سيرش كونسول وأناليتكس', h('p', { class: 'muted' }, 'مفيش براندات.'));
  const infos = await Promise.all(brands.map(b => store.call('seoConnect', { action: 'info', brandId: b.id }).catch(e => ({ error: e.message }))));
  const email = infos.find(i => i.serverEmail)?.serverEmail || '';
  const copy = h('button', { class: 'btn small', onclick: async () => { try { await navigator.clipboard.writeText(email); copy.textContent = '✓ اتنسخ'; } catch { /* المتصفح رفض */ } } }, '📋 انسخ');
  return h('div', { style: wrapText },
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
