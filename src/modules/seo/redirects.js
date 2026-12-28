// «↪️ التحويلات»: لينك قديم اتمسح ← صفحة شغالة. المنصة بتفحص الاتنين وبتجهّز الملف، وحد معاه دخول على المتجر بيرفعه، وبعدها الفحص بيأكد إنه اشتغل.
// البيانات: m/seo/redirects/<id>: {from, to, check:{verdict, oldStatus, newStatus, final, at}, removed}. الفحص في السيرفر: seoPosts redirects.
import { h, empty, dateShort } from '../../core/ui.js';
import { uiConfirm, uiError, uiCopy } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { siteCall } from './site-call.js';
import { canEdit } from './parts.js';
import { clash, exportable, pathOf, rankMathCsv, sallaRows, sameKey, VERDICTS, waiting } from '../../shared/redirects.js';

const LIMIT = 20; // السيرفر بيفحص 20 في المرة
const place = (u, near) => new URL(u).host.replace(/^www\./, '') === new URL(near).host.replace(/^www\./, '') ? pathOf(u) : new URL(u).host + pathOf(u); // بره الموقع: يبان اسم الموقع
const why = (c, r) => ({ other: `بيوصل لـ ${c.final ? place(c.final, r.from) : 'صفحة تانية'}`, newBad: `رجّع ${c.newStatus}. شيله وضيفه بلينك شغال.`, oldOk: 'التحويل هيلغي الصفحة دي.', temp: 'جوجل محتاج تحويل دايم (301).', blocked: 'جرّب الفحص بعد شوية.', down: 'جرّب الفحص بعد شوية.' })[c.verdict];

export function redirectsTab(ctx) {
  const { store, brand } = ctx, edit = canEdit(ctx.role), wrap = h('div', { class: 'seo-moves' });
  const kind = (brand.channels || []).map(c => c.type).find(t => ['salla', 'woocommerce'].includes(t));
  const put = (id, v) => store.setMdoc(brand.id, 'seo', 'redirects', id, v);
  const check = rows => siteCall(store, 'seoPosts', { action: 'redirects', brandId: brand.id, rows: rows.map(({ from, to }) => ({ from, to })) }).then(r => r.rows);
  const load = () => store.mdocs(brand.id, 'seo', 'redirects');

  async function draw() {
    let all; try { all = await load(); } catch (e) { wrap.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + e.message)); return; }
    const by = (a, b) => String(b.addedAt || '').localeCompare(String(a.addedAt || '')), live = all.filter(r => !r.removed).sort(by), gone = all.filter(r => r.removed).sort(by);
    const wait = live.filter(waiting), done = live.filter(r => !waiting(r));
    wrap.replaceChildren(
      h('p', { class: 'muted small' }, 'صفحة اتمسحت أو لينكها اتغيّر؟ حوّلها على أقرب صفحة شغالة عشان الزائر وجوجل مايلاقوش «الصفحة غير موجودة».'),
      ...(edit ? [adder(live)] : []), ...(wait.length ? [listCard(`مستنية (${wait.length})`, wait)] : []), ...(edit && wait.length ? [uploadCard(wait)] : []),
      ...(done.length ? [listCard(`شغالة (${done.length})`, done)] : []), ...(!live.length ? [empty('مفيش تحويلات لسه.')] : []), ...(gone.length ? [goneCard(gone, live)] : []));
  }

  function adder(live) {
    const inp = (ph, label) => h('input', { type: 'url', dir: 'ltr', placeholder: ph, 'aria-label': label });
    const from = inp('https://…', 'اللينك القديم'), to = inp('https://…', 'اللينك الجديد'), msg = h('span', { class: 'small muted', role: 'status' });
    const b = h('button', { class: 'btn primary', onclick: async () => {
      if (!from.value.trim() || !to.value.trim()) { msg.textContent = 'اكتب اللينكين.'; return; }
      b.disabled = true; msg.textContent = 'بيفتح اللينكين ويتأكد…';
      try {
        const [r] = await check([{ from: from.value, to: to.value }]), v = r.check.verdict, no = clash(r, live);
        if (no) throw new Error(no);
        if (v === 'newBad') throw new Error(`اللينك الجديد مابيفتحش (رجّع ${r.check.newStatus}). حط صفحة شغالة.`);
        if (v === 'oldOk' && !await uiConfirm('اللينك القديم لسه بيفتح. تحوّله برضو؟\nلما التحويل يترفع الصفحة دي مش هتظهر لحد، وأي حد يفتحها هيروح للجديدة.', { ok: 'ضيف التحويل' })) return;
        const id = 'r' + Date.now().toString(36);
        await put(id, { from: r.from, to: r.to, check: r.check, removed: false, addedAt: new Date().toISOString() });
        await draw(); undoToast(v === 'done' ? 'اللينك ده متحوّل خلاص، اتسجّل في الشغالة' : 'التحويل اتضاف للقايمة', async () => { await put(id, { removed: true }); await draw(); });
      } catch (e) { uiError(e.message); } finally { b.disabled = false; msg.textContent = ''; }
    } }, 'افحص وضيف');
    return h('div', { class: 'card' }, h('h4', {}, '➕ تحويل جديد'), h('label', { class: 'field' }, h('span', {}, 'اللينك القديم (اللي مابقاش يفتح)'), from),
      h('label', { class: 'field' }, h('span', {}, 'اللينك الجديد (الصفحة اللي يروح لها)'), to), h('div', { class: 'row' }, b, msg));
  }

  const line = r => {
    const c = r.check || {}, [t, color] = VERDICTS[c.verdict] || ['ماتفحصش', 'gray'], w = why(c, r);
    const a = u => h('a', { class: 'seo-url', href: u, target: '_blank', rel: 'noopener' }, pathOf(u));
    return h('div', { class: 'seo-move' }, h('div', {}, h('span', { class: 'pill ' + color }, t), w ? h('small', { class: 'muted' }, ' ' + w) : null, c.at ? h('small', { class: 'muted' }, ` · اتفحص ${dateShort(c.at)}`) : null),
      h('div', { class: 'seo-pair' }, h('small', { class: 'muted' }, 'من'), a(r.from), h('small', { class: 'muted' }, 'إلى'), a(r.to)),
      edit ? h('div', { class: 'seo-btns' }, h('button', { class: 'btn small', onclick: () => uiCopy('اللينكين للنسخ', `${r.from}\n${r.to}`) }, '📋 انسخ'),
        h('button', { class: 'btn small', onclick: async () => { try { await put(r.id, { removed: true }); await draw(); undoToast('التحويل اتشال من القايمة', async () => { await put(r.id, { removed: false }); await draw(); }); } catch (e) { uiError(e.message); } } }, '🗑️ شيله')) : null);
  };
  const listCard = (title, rows) => {
    const b = edit ? h('button', { class: 'btn', onclick: async () => {
      b.disabled = true; b.textContent = 'بيفحص…';
      try {
        const old = rows.slice().sort((x, y) => String(x.check?.at || '').localeCompare(String(y.check?.at || ''))).slice(0, LIMIT), res = await check(old); // الأقدم فحصًا الأول
        for (const [i, r] of res.entries()) await put(old[i].id, { check: r.check });
        await draw();
      } catch (e) { b.disabled = false; b.textContent = '🔎 افحص تاني'; uiError(e.message); }
    } }, rows.length > LIMIT ? `🔎 افحص ${LIMIT} تاني` : '🔎 افحص تاني') : null;
    return h('div', { class: 'card' }, h('div', { class: 'seo-chart-head' }, h('h4', {}, title), b), rows.map(line));
  };

  function uploadCard(wait) {
    const rows = wait.filter(exportable), n = rows.length, box = (...x) => h('div', { class: 'card' }, h('h4', {}, `⬆️ الرفع على المتجر (${n})`), x);
    if (!n) return box(h('p', { class: 'muted' }, 'مفيش تحويل جاهز للرفع. راجع الملاحظات اللي فوق.'));
    const steps = xs => h('ol', { class: 'seo-acts small' }, xs.map(x => h('li', {}, x)));
    const csv = () => { const a = h('a', { href: URL.createObjectURL(new Blob([rankMathCsv(rows)], { type: 'text/csv;charset=utf-8' })), download: `redirects-${brand.id}-${new Date().toISOString().slice(0, 10)}.csv` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
    const last = 'ارجع هنا ودوس «افحص تاني»: اللي اشتغل هينزل تحت «شغالة».';
    if (kind === 'woocommerce') return box(h('p', { class: 'muted small' }, 'محتاج حد معاه دخول أدمن على ووردبريس، وإضافة Rank Math.'),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: csv }, '⬇️ نزّل ملف Rank Math')),
      steps(['في ووردبريس افتح Rank Math ثم Redirections ثم Import & Export، وارفع الملف.', 'رفع الملف في نسخة PRO بس. في المجانية ضيف كل تحويل بـ Add New: القديم في Source، والجديد في Destination، والنوع 301.', last]));
    if (kind === 'salla') return box(h('p', { class: 'muted small' }, 'محتاج حد معاه دخول على لوحة سلة. ابدأ بتحويل واحد وافحصه قبل ما ترفع الباقي.'),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => uiCopy('الصفوف دي بتتلزق في نموذج سلة تحت العناوين', sallaRows(rows)) }, '📋 انسخ صفوف ملف سلة')),
      steps(['في سلة افتح «المتجر وقنوات البيع» ثم «روابط مخصصة».', 'تحويل واحد: «رابط جديد»، واختار نوع الصفحة الجديدة، وحط مسار اللينك القديم في «مسار الرابط».', 'كذا تحويل: «المزيد» ثم «استيراد الروابط المخصصة»، ونزّل النموذج من سلة، والزق الصفوف تحت عناوينه، وارفعه. راجع إن كلمة النوع مكتوبة زي اختيارات النموذج.', last]));
    return box(h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: csv }, '⬇️ نزّل القايمة')), steps(['ضيف كل تحويل على المتجر بنوع 301.', last]));
  }

  const goneCard = (gone, live) => h('details', { class: 'card' }, h('summary', {}, `المتشالة (${gone.length})`), gone.map(r => h('div', { class: 'row seo-gone' }, h('span', { class: 'seo-url' }, pathOf(r.from)),
    edit ? h('button', { class: 'btn', onclick: async () => { const no = live.some(x => sameKey(x.from) === sameKey(r.from)) && 'اللينك القديم ده موجود في القايمة بتحويل تاني.'; if (no) return uiError(no); try { await put(r.id, { removed: false }); await draw(); } catch (e) { uiError(e.message); } } }, '↩️ رجّعه') : null)));

  wrap.append(h('p', { class: 'muted' }, 'بيحمّل…')); draw();
  return wrap;
}
