// الإعلانات: غرفة متابعة الإعلانات جوه المنصة.
// «الداشبورد» من الربط المباشر بالمنصات + مبيعات البراند (native.js). «الداشبورد القديم» (dashboard.html) بيقرا من
// سكريبت جوجل وملفات «متابعة الإعلانات»، وبيظهر بس لو البراند لسه عنده مصدر بيانات في إعداداته.
import { h, empty, money } from '../../core/ui.js';
import { nativeDashboard } from './native.js';

const shim = api => '<script>(function(){var API=' + JSON.stringify(api) + ';var MAP={getData:"data",pullSalla:"pull"};' +
  'function mk(ok,fail){return new Proxy({},{get:function(_,k){' +
  'if(k==="withSuccessHandler")return function(h){return mk(h,fail)};' +
  'if(k==="withFailureHandler")return function(h){return mk(ok,h)};' +
  'if(k==="withUserObject")return function(){return mk(ok,fail)};' +
  'return function(){fetch(API+"?api="+(MAP[k]||k)+"&t="+Date.now(),{credentials:"omit"}).then(function(r){return r.json()})' +
  '.then(function(d){if(d&&d.error&&fail)fail(new Error(d.error));else if(ok)ok(d)})' +
  '.catch(function(e){if(fail)fail(e)})}}})}' +
  'window.google={script:{run:mk(null,null)}};})();<\/script>';

const ui = { tab: 'dash' };

export async function render(ctx) {
  const { role } = ctx;
  const canEnter = role && role !== 'viewer';
  const want = sessionStorage.getItem('mahal_tab'); if (want) { sessionStorage.removeItem('mahal_tab'); if (want === 'entry' && canEnter) { ui.tab = 'entry'; ui.date = null; } }
  const body = h('div', { class: 'ads-body' });
  const bar = h('div', { class: 'tabs' });
  const draw = async () => {
    const old = ctx.brand.modules?.ads?.dataUrl;
    bar.replaceChildren(...[['dash', '📊 الداشبورد'], ...(old ? [['old', '📄 الداشبورد القديم']] : []), ...(canEnter ? [['entry', '📝 تسجيل الصرف']] : [])].map(([k, l]) =>
      h('button', { class: k === ui.tab ? 'on' : '', onclick: () => { ui.tab = k; draw(); } }, l)));
    body.replaceChildren(ui.tab === 'entry' && canEnter ? await entry(ctx) : ui.tab === 'old' && old ? await dashboard(ctx) : await nativeDashboard(ctx));
  };
  await draw();
  return h('div', { class: 'ads' }, bar, body);
}

async function dashboard({ brand }) {
  const api = brand.modules?.ads?.dataUrl;
  if (!api) return empty('الداشبورد محتاج مصدر بيانات. من الإدارة ← البراندات ← إعدادات البراند ← «مصدر بيانات الإعلانات».');
  const html = await (await fetch(new URL('./dashboard.html', import.meta.url), { cache: 'no-cache' })).text();
  const frame = h('iframe', { class: 'module-frame', title: 'الإعلانات', sandbox: 'allow-scripts allow-popups allow-popups-to-escape-sandbox allow-same-origin' });
  frame.srcdoc = html.replace(/<head[^>]*>/i, m => m + shim(api));
  return h('div', { class: 'legacy' }, frame);
}

// ─────────── تسجيل الصرف اليومي (بدل ملف الشهر) ───────────
const PLATS = [['google', 'جوجل'], ['fbnew', 'فيسبوك الجديد'], ['fbre', 'فيسبوك المعاد تفعيله'], ['snap', 'سناب شات'], ['tiktok', 'تيك توك']];
const FIELDS = [['spend', 'الإنفاق'], ['impr', 'الظهور'], ['clicks', 'النقرات'], ['conv', 'التحويلات'], ['value', 'قيمة المبيعات (المنصة)'], ['conf', 'المبيعات المثبتة']];
const riyadh = (offset = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(Date.now() + offset * 864e5));
const shift = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const dayName = d => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d));

async function entry({ store, brand }) {
  ui.date ||= riyadh(-1);
  const wrap = h('div', { class: 'card ads-entry' });
  const load = async () => {
    wrap.replaceChildren(h('p', { class: 'muted' }, 'بيحمّل اليوم…'));
    let r;
    try { r = await store.call('getAdsDay', { brandId: brand.id, date: ui.date }); }
    catch (e) { wrap.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + e.message)); return; }
    const src = r.saved ? r.saved : r.sheet?.ok ? r.sheet.day : null;
    const vals = {}; for (const [p] of PLATS) vals[p] = { ...(src?.plat?.[p] || {}) };
    let notes = src?.notes || '';
    const hadData = !!r.saved || PLATS.some(([p]) => Object.values(vals[p]).some(v => v != null && v !== ''));
    const total = h('b');
    const sumSpend = () => { total.textContent = money(PLATS.reduce((t, [p]) => t + (parseFloat(vals[p].spend) || 0), 0), brand.currency || 'SAR'); };
    const table = h('div', { class: 'table-wrap' }, h('table', { class: 'ads-grid' },
      h('thead', {}, h('tr', {}, h('th', {}, 'المنصة'), FIELDS.map(([, l]) => h('th', {}, l)))),
      h('tbody', {}, PLATS.map(([p, name]) => h('tr', {}, h('th', {}, name), FIELDS.map(([f]) => h('td', {},
        h('input', { type: 'text', inputmode: 'decimal', dir: 'ltr', value: vals[p][f] ?? '', placeholder: '—',
          oninput: e => { vals[p][f] = e.target.value.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,\s]/g, ''); if (f === 'spend') sumSpend(); } }))))))));
    const note = h('textarea', { rows: 2, placeholder: 'ملاحظات اليوم (أي خلل أو تغيير في الحملات)', oninput: e => { notes = e.target.value; } }, notes);
    const needReason = r.locked && hadData;
    const reason = needReason ? h('input', { placeholder: 'سبب التعديل (إجباري لأن اليوم ده قديم)', size: 50 }) : null;
    const msg = h('p', { class: 'small' });
    const go = h('button', { class: 'primary', onclick: async () => {
      if (needReason && !reason.value.trim()) { msg.textContent = '⚠️ اكتب سبب التعديل.'; msg.className = 'small err'; return; }
      go.disabled = true; go.textContent = 'بيحفظ…'; msg.textContent = '';
      try {
        const res = await store.call('saveAdsDay', { brandId: brand.id, date: ui.date, plat: vals, notes, reason: reason?.value || '' });
        msg.className = 'small';
        msg.textContent = '✅ اتحفظ في المنصة' + (res.backup ? (res.backup.ok ? ` · ونسخة في ملف الشهر (صف ${res.backup.row}) ✅` : ` · ⚠️ النسخة في الشيت ماتكتبتش: ${res.backup.error}`) : '');
        if (res.backup && !res.backup.ok) msg.className = 'small err';
      } catch (e) { msg.textContent = '⚠️ ' + e.message; msg.className = 'small err'; }
      go.disabled = false; go.textContent = 'احفظ';
    } }, 'احفظ');
    sumSpend();
    const srcNote = r.saved ? `متسجّل في المنصة${r.saved.byName ? ' — ' + r.saved.byName : ''}` : r.sheet?.ok && hadData ? 'الأرقام دي من ملف الشهر على الشيت' : 'لسه محدش سجّل اليوم ده';
    const hist = (r.saved?.history || []).slice(-5).reverse();
    wrap.replaceChildren(...[
      h('div', { class: 'day-nav' },
        h('button', { onclick: () => { ui.date = shift(ui.date, -1); load(); } }, '→ اليوم اللي قبله'),
        h('input', { type: 'date', value: ui.date, max: riyadh(), onchange: e => { ui.date = e.target.value; load(); } }),
        h('button', { disabled: ui.date >= riyadh(), onclick: () => { ui.date = shift(ui.date, 1); load(); } }, 'اليوم اللي بعده ←'),
        h('b', {}, ' ', dayName(ui.date))),
      h('p', { class: 'muted small' }, srcNote, r.locked ? ' · 🔒 يوم قديم: التعديل محتاج سبب وبيتسجل' : '',
        r.sheet && !r.sheet.ok ? ' · ⚠️ ملف الشهر: ' + r.sheet.error : ''),
      table,
      h('p', {}, 'إجمالي صرف اليوم: ', total),
      note, reason, h('div', { class: 'chips' }, go), msg,
      hist.length ? h('details', {}, h('summary', {}, `سجل التعديلات (${r.saved.history.length})`),
        h('ul', { class: 'small' }, hist.map(x => h('li', {}, new Date(x.at).toLocaleString('ar-EG-u-nu-latn'), ' — ', x.by, x.reason ? ' — ' + x.reason : '')))) : null].filter(Boolean));
  };
  await load();
  return wrap;
}
