// الإدارة ← قواعد خطة المحتوى: مواعيد الخطة والدفعات والتصوير والتذكير. القاعدة العامة في workspace.planRules (لكل البراندات والجديد)،
// واللي البراند مخالف فيه في brand.modules.content بنفس المفاتيح. الحساب نفسه في content/times.js.
import { h, card } from '../core/ui.js';
import { uiConfirm, uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import * as TM from './content/times.js';

// البراندات اللي ليها قواعد غير العامة: لينك لمكان تعديلها
export const ownRules = list => h('p', { class: 'small' }, list.length ? ['ليهم مواعيد خاصة: ', list.map((b, i) => [i ? '، ' : '', h('a', { href: `#/${b.id}/brandadmin/system` }, b.name)]), '.'] : 'كل البراندات ماشية على القاعدة العامة.', ' لتعديل براند لوحده: إدارة البراند ← إعدادات مدير النظام.');
const riyadh = () => new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10);
const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
const dm = d => `${DAYS[new Date(d + 'T12:00:00Z').getUTCDay()]} ${+d.slice(8, 10)}/${+d.slice(5, 7)}`;
const nextPlan = T => { // أول شهر خطته لسه ماجاش ميعادها، عشان المثال يبان بمواعيده العادية
  const t = riyadh(), m = n => new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7);
  return TM.planDates(m(1), T).plan_ok >= t ? m(1) : m(2);
};
const days = n => n === 0 ? 'في نفس اليوم' : n === 1 ? 'يوم' : n === 2 ? 'يومين' : `${n} أيام`;
// القواعد من الأرقام الشغالة، بنفس مفاتيح التخزين
const toRules = T => ({ planWrite: T.write, planReview: T.review, planDay: T.day, planBatches: TM.batchText(T.batches), planShootLead: T.lead, planOkAfter: T.okAfter, planRemind: T.remind });
// أول غلط في الفورم، أو null
export function rulesError(T) {
  const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  if (!int(T.day, 3, 28)) return 'يوم اعتماد الخطة لازم يبقى من 3 لـ 28.';
  if (!int(T.write, 1, T.day) || !int(T.review, 2, T.day) || T.write > T.review) return 'ترتيب الخطة لازم يبقى: الكتابة، وبعدها المراجعة، وبعدها الاعتماد.';
  let pub = false, last = T.day;
  for (const [i, b] of T.batches.entries()) {
    if (pub && !b.pub) return `دفعة ${i + 1} لازم تبقى بعد اللي قبلها.`;
    if (b.pub && !pub) { pub = true; last = 0; }
    if (!int(b.d, 1, pub ? 28 : 31)) return `يوم دفعة ${i + 1} لازم يبقى من 1 لـ ${pub ? 28 : 31}.`;
    if (b.d <= last) return i || pub ? `دفعة ${i + 1} لازم تبقى بعد اللي قبلها.` : 'أول دفعة لازم تبقى بعد يوم اعتماد الخطة.';
    last = b.d;
  }
  return null;
}

function form(T0, { save, label }) {
  const T = structuredClone(T0), box = h('div', { class: 'pr-form' }), msg = h('p', { class: 'small err', role: 'alert' }), preview = h('div', { class: 'pr-preview' });
  const btn = h('button', { class: 'primary', onclick: async () => { btn.disabled = true; try { await save(toRules(T)); } catch (e) { uiError(e.message); btn.disabled = false; } } }, label);
  const num = (v, lo, hi, on, aria) => h('input', { type: 'number', inputmode: 'numeric', min: lo, max: hi, value: v, 'aria-label': aria, oninput: e => { on(e.target.value === '' ? NaN : Number(e.target.value)); check(); } });
  const sel = (v, opts, on, aria) => h('select', { 'aria-label': aria, onchange: e => { on(e.target.value); } }, opts.map(([k, l]) => h('option', { value: k, selected: String(k) === String(v) }, l)));
  const row = (text, ...f) => h('div', { class: 'pr-row' }, h('span', { class: 'pr-l' }, text), h('span', { class: 'pr-f' }, ...f));
  const range = (lo, hi, f) => Array.from({ length: hi - lo + 1 }, (_, i) => [lo + i, f(lo + i)]);
  function check() {
    const err = rulesError(T); msg.textContent = err ? '⚠️ ' + err : ''; btn.disabled = !!err || JSON.stringify(toRules(T)) === JSON.stringify(toRules(T0));
    if (err) return preview.replaceChildren();
    const m = nextPlan(T), D = TM.planDates(m, T), B = TM.batchDates(m, D.plan_ok, T).list, name = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long', timeZone: 'UTC' }).format(new Date(m + '-15T12:00:00Z'));
    preview.replaceChildren(h('b', {}, `مثال: خطة ${name}`), h('ul', {}, h('li', {}, `كتابة ${dm(D.plan_draft)}، مراجعة ${dm(D.plan_review)}، اعتماد ${dm(D.plan_ok)}`),
      ...B.map((b, i) => h('li', {}, `دفعة ${i + 1}: تصوير ${dm(b.shoot)}، تصميم ${dm(b.edit)}`))));
  }
  function draw() {
    const n = T.batches.length;
    box.replaceChildren(
      h('h4', {}, 'الخطة نفسها'), h('p', { class: 'muted small' }, 'الأيام دي في الشهر اللي قبل شهر النشر.'),
      row('الكتابة تخلص يوم', num(T.write, 1, 28, v => { T.write = v; }, 'يوم الكتابة')), row('المراجعة تخلص يوم', num(T.review, 2, 28, v => { T.review = v; }, 'يوم المراجعة')), row('الاعتماد يخلص يوم', num(T.day, 3, 28, v => { T.day = v; }, 'يوم الاعتماد')),
      h('h4', {}, 'دفعات التصميم'),
      row('الشغل يتقسم على', sel(n, range(1, TM.MAX_BATCHES, TM.batchesWord), v => {
        const want = +v; while (T.batches.length > want) T.batches.splice(T.batches.length - 2, 1); // الأخيرة بتفضل: هي آخر ميعاد
        while (T.batches.length < want) { const l = T.batches.at(-1), nd = l.pub ? l.d + 5 : l.d + 5 > 28 ? 5 : l.d + 5; T.batches.push({ d: Math.min(28, nd), pub: l.pub || l.d + 5 > 28 }); }
        draw(); }, 'عدد الدفعات')),
      ...T.batches.map((b, i) => row([`دفعة ${i + 1} تخلص يوم `, h('small', { class: 'muted' }, `(نشر ${TM.rangeText(i, n)})`)], num(b.d, 1, 31, v => { b.d = v; }, `يوم دفعة ${i + 1}`),
        sel(b.pub ? 1 : 0, [[0, 'الشهر اللي قبل النشر'], [1, 'شهر النشر']], v => { b.pub = v === '1'; check(); }, `شهر دفعة ${i + 1}`))),
      h('h4', {}, 'التصوير والاعتماد والتذكير'),
      row('التصوير يخلص قبل التصميم بـ', sel(T.lead, range(1, 10, days), v => { T.lead = +v; check(); }, 'التصوير قبل التصميم')),
      row('اعتماد التنفيذ بعد التصميم بـ', sel(T.okAfter, range(0, 5, days), v => { T.okAfter = +v; check(); }, 'الاعتماد بعد التصميم')),
      row('تذكير كل واحد قبل ميعاده بـ', sel(T.remind, range(0, 7, n => n ? days(n) : 'يوم الميعاد بس'), v => { T.remind = +v; check(); }, 'التذكير قبل الميعاد')),
      preview, msg, h('div', { class: 'chips' }, btn));
    check();
  }
  draw();
  return box;
}

// only = براند واحد (من «إدارة البراند»): قواعده الخاصة بس. من غيره = القاعدة العامة، وتحتها لينك للبراندات المخالفة
export async function planRulesView({ store, only = null }) {
  const [ws, all] = await Promise.all([store.workspace(), only ? [only] : store.brands()]);
  let general = ws?.planRules || {};
  const brands = all.filter(b => !b.archived && b.modules?.content?.enabled), box = h('div', { class: 'td-admin' }), openSet = new Set();
  const own = c => TM.RULE_KEYS.some(k => c?.[k] !== '' && c?.[k] != null);
  const saveGeneral = async (r, what) => { await store.saveWorkspace({ planRules: r }, what); general = r; draw(); };
  const put = async (b, patch, what) => { const c = b.modules.content, before = { ...c }; Object.assign(c, patch); for (const k of Object.keys(c)) if (c[k] === undefined) delete c[k];
    try { await store.saveBrand(b, `${b.name}: ${what}`); } catch (e) { b.modules.content = before; draw(); throw e; } draw(); };
  const clear = Object.fromEntries(TM.RULE_KEYS.map(k => [k, undefined]));
  const brandRow = b => {
    const c = b.modules.content, mode = c.planOff ? 'off' : own(c) || openSet.has(b.id) ? 'own' : 'same', T = TM.planTimes(TM.rulesFor(general, c));
    const prev = () => ({ ...clear, ...Object.fromEntries(TM.RULE_KEYS.filter(k => c[k] !== undefined).map(k => [k, c[k]])), planOff: c.planOff || undefined });
    const pick = h('select', { 'aria-label': `قواعد ${b.name}`, onchange: async e => {
      const v = e.target.value, back = prev();
      if (v === 'own') { openSet.add(b.id); if (!c.planOff) return draw(); return put(b, { planOff: undefined }, 'قواعد خطة خاصة').catch(x => uiError(x.message)); }
      if (v === 'off' && !await uiConfirm(`توقف مواعيد خطة المحتوى في ${b.name}؟\nمهام كتابة الخطة ومراجعتها واعتمادها هتتقفل، ومحدش هيتفكّر بيها.`, { ok: 'وقّفها' })) return draw();
      openSet.delete(b.id);
      try { await put(b, v === 'off' ? { planOff: true } : { ...clear, planOff: undefined }, v === 'off' ? 'وقّف مواعيد خطة المحتوى' : 'رجّع خطة المحتوى للقاعدة العامة'); undoToast(`${b.name}: ${v === 'off' ? 'مواعيد الخطة وقفت' : 'رجع للقاعدة العامة'}`, () => put(b, back, 'رجّع قواعد خطة المحتوى')); } catch (x) { uiError(x.message); }
    } }, [['same', 'زي القاعدة العامة'], ['own', 'قواعد خاصة'], ['off', 'مالوش خطة شهرية']].map(([k, l]) => h('option', { value: k, selected: k === mode }, l)));
    return h('div', { class: 'pr-brand' }, h('div', { class: 'pr-row' }, h('b', { class: 'pr-l' }, 'المواعيد'), h('span', { class: 'pr-f' }, pick)),
      mode === 'own' ? form(T, { label: `احفظ قواعد ${b.name}`, save: r => put(b, r, 'عدّل قواعد خطة المحتوى') }) : null);
  };
  function draw() {
    if (only) return box.replaceChildren(h('h4', {}, '⏰ خطة المحتوى'), brandRow(only));
    box.replaceChildren(
      card('⏰ القاعدة العامة لخطة المحتوى', h('p', { class: 'muted small' }, 'بتمشي على كل البراندات، وأي براند جديد بياخدها لوحده.'), form(TM.planTimes(general), { label: 'احفظ القاعدة العامة', save: r => saveGeneral(r, 'عدّل القاعدة العامة لخطة المحتوى') }),
        h('p', { class: 'muted small' }, 'التعديل بيمشي على الخطط اللي هتتعتمد بعد كده. الخطة اللي اتعتمدت مواعيدها ثابتة، ولو عايزها تتغيّر افتحها في الاستوديو ودوس «وزّع المواعيد من جديد».')),
      ownRules(brands.filter(b => b.modules.content.planOff || own(b.modules.content))));
  }
  draw();
  return box;
}
