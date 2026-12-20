// الإعلانات: غرفة متابعة الإعلانات جوه المنصة.
// «الداشبورد» من الربط المباشر بالمنصات + مبيعات البراند (native.js). «تسجيل الصرف» للمنصات اللي لسه مش متربطة بس.
import { h, empty, money } from '../../core/ui.js';
import { nativeDashboard } from './native.js';

const ui = { tab: 'dash' };

export async function render(ctx) {
  const { role } = ctx;
  const canEnter = role && role !== 'viewer';
  const want = sessionStorage.getItem('mahal_tab'); if (want) { sessionStorage.removeItem('mahal_tab'); if (want === 'entry' && canEnter) { ui.tab = 'entry'; ui.date = null; } }
  const body = h('div', { class: 'ads-body' });
  const bar = h('div', { class: 'tabs' });
  // «تسجيل الصرف» بيظهر بس لو فيه منصة لسه مش متربطة؛ المتربطة صرفها بييجي لوحده من الربط المباشر
  if (canEnter && ui.slotsFor !== ctx.brand.id) {
    ui.slotsFor = ctx.brand.id;
    try { ui.apiSlots = (await ctx.store.call('getAdsDay', { brandId: ctx.brand.id, date: riyadh(-1) })).apiSlots || []; } catch { ui.apiSlots = []; }
  }
  const showEntry = canEnter;
  if (ui.tab !== 'entry' || !showEntry) ui.tab = ui.tab === 'entry' && showEntry ? 'entry' : 'dash';
  const draw = async () => {
    bar.replaceChildren(...[['dash', '📊 الداشبورد'], ...(showEntry ? [['entry', '📝 تسجيل الصرف']] : [])].map(([k, l]) =>
      h('button', { class: k === ui.tab ? 'on' : '', onclick: () => { ui.tab = k; draw(); } }, l)));
    body.replaceChildren(ui.tab === 'entry' && showEntry ? await entry(ctx, PLATS, ui.apiSlots || []) : await nativeDashboard(ctx));
  };
  await draw();
  return h('div', { class: 'ads' }, bar, body);
}

// ─────────── تسجيل الصرف اليومي (بدل ملف الشهر) ───────────
const API_NAMES = { meta: 'ميتا (فيسبوك وإنستجرام)', google: 'جوجل', snap: 'سناب شات', tiktok: 'تيك توك' };
const PLATS = [['google', 'جوجل'], ['fbnew', 'فيسبوك الجديد'], ['fbre', 'فيسبوك المعاد تفعيله'], ['snap', 'سناب شات'], ['tiktok', 'تيك توك']];
const FIELDS = [['spend', 'الإنفاق'], ['impr', 'الظهور'], ['clicks', 'النقرات'], ['conv', 'التحويلات'], ['value', 'قيمة المبيعات (المنصة)'], ['conf', 'المبيعات المثبتة']];
const riyadh = (offset = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(Date.now() + offset * 864e5));
const shift = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const dayName = d => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(d));

async function entry({ store, brand }, plats = PLATS) {
  ui.date ||= riyadh(-1);
  const wrap = h('div', { class: 'card ads-entry' });
  const load = async () => {
    wrap.replaceChildren(h('p', { class: 'muted' }, 'بيحمّل اليوم…'));
    let r;
    try { r = await store.call('getAdsDay', { brandId: brand.id, date: ui.date }); }
    catch (e) { wrap.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + e.message)); return; }
    const src = r.saved ? r.saved : r.sheet?.ok ? r.sheet.day : null;
    // المنصات المتربطة: الصرف بييجي من الربط، والخانة لتعديله باليد لو الرقم هيّس (التعديل بيكسب على السحب في اليوم ده)
    const apiSpend = r.api?.spend || {};
    const apiRows = (r.api?.slots || []).filter(x => API_NAMES[x]).map(x => [x, API_NAMES[x], true]);
    const covered = new Set(r.apiSlots || []);
    const rows = [...apiRows, ...plats.filter(([p]) => !covered.has(p)).map(([p, n]) => [p, n, false])];
    const vals = {}; for (const [p, , api] of rows) vals[p] = { ...(src?.plat?.[p] || {}) };
    let notes = src?.notes || '';
    const hadData = !!r.saved || rows.some(([p]) => Object.values(vals[p]).some(v => v != null && v !== ''));
    const total = h('b');
    const spendOf = ([p, , api]) => vals[p].spend !== '' && vals[p].spend != null ? parseFloat(vals[p].spend) || 0 : api ? +apiSpend[p] || 0 : 0;
    const sumSpend = () => { total.textContent = money(rows.reduce((t, row) => t + spendOf(row), 0), brand.currency || 'SAR'); };
    const cur = brand.currency || 'SAR';
    const table = h('div', { class: 'table-wrap' }, h('table', { class: 'ads-grid' },
      h('thead', {}, h('tr', {}, h('th', {}, 'المنصة'), FIELDS.map(([, l]) => h('th', {}, l)))),
      h('tbody', {}, rows.map(([p, name, api]) => h('tr', { class: api ? 'api-row' : '' },
        h('th', {}, name, api ? h('div', { class: 'small muted' }, '🔗 من الربط: ', money(apiSpend[p] || 0, cur)) : null,
          api && src?.plat?.[p]?.override ? h('div', { class: 'small warn-text' }, '✏️ معدّل يدوي', src.plat[p].byName ? ' — ' + src.plat[p].byName : '') : null),
        FIELDS.map(([f]) => h('td', {},
          h('input', { type: 'text', inputmode: 'decimal', dir: 'ltr', value: vals[p][f] ?? '',
            placeholder: api && f === 'spend' ? String(apiSpend[p] ?? 0) : api ? '' : '—',
            title: api && f === 'spend' ? 'سيبها فاضية = رقم الربط. اكتب رقم = تعديل يدوي بيكسب على السحب' : '',
            oninput: e => { vals[p][f] = e.target.value.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,\s]/g, ''); if (f === 'spend') sumSpend(); } }))))))));
    const plat = () => Object.fromEntries(rows.map(([p, , api]) => [p, api ? { ...vals[p], override: vals[p].spend !== '' && vals[p].spend != null, apiSpend: apiSpend[p] ?? null } : vals[p]]));
    const note = h('textarea', { rows: 2, placeholder: 'ملاحظات اليوم (أي خلل أو تغيير في الحملات)', oninput: e => { notes = e.target.value; } }, notes);
    const needReason = r.locked && hadData;
    const reason = needReason ? h('input', { placeholder: 'سبب التعديل (إجباري لأن اليوم ده قديم)', size: 50 }) : null;
    const msg = h('p', { class: 'small' });
    const go = h('button', { class: 'primary', onclick: async () => {
      if (needReason && !reason.value.trim()) { msg.textContent = '⚠️ اكتب سبب التعديل.'; msg.className = 'small err'; return; }
      go.disabled = true; go.textContent = 'بيحفظ…'; msg.textContent = '';
      try {
        const res = await store.call('saveAdsDay', { brandId: brand.id, date: ui.date, plat: plat(), notes, reason: reason?.value || '' });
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
      apiRows.length ? h('p', { class: 'muted small' }, '🔗 المنصات المتربطة صرفها بييجي لوحده. لو الرقم غلط اكتب الصح في خانة «الإنفاق» وهيتحسب هو بدل السحب في اليوم ده (وبيتسجل مين عدّل). امسحه يرجع رقم الربط.') : null,
      table,
      h('p', {}, 'إجمالي صرف اليوم: ', total),
      note, reason, h('div', { class: 'chips' }, go), msg,
      hist.length ? h('details', {}, h('summary', {}, `سجل التعديلات (${r.saved.history.length})`),
        h('ul', { class: 'small' }, hist.map(x => h('li', {}, new Date(x.at).toLocaleString('ar-EG-u-nu-latn'), ' — ', x.by, x.reason ? ' — ' + x.reason : '')))) : null].filter(Boolean));
  };
  await load();
  return wrap;
}
