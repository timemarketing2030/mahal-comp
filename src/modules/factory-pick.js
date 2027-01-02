// «➕ اطلب تصنيع منتج»: المجهز بيختار أي منتجات بالصورة والعدد ويبعتها للمصنع مرة واحدة، من غير طلب عميل.
// كل منتج (أو مقاس) بيبقى طلبية للمخزون لوحده، زي «اطلب تصنيع» اللي في «المخزون». السيرفر: products وmakeAll في functions/src/factory.js.
import { h, empty } from '../core/ui.js';
import { uiError, uiSheet } from '../core/dialog.js';

const MAX = 99999, STEP = 40;
const fold = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[\u064B-\u0652]/g, '').trim();
const toNum = v => +String(v).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c));
const pieces = n => n === 1 ? 'قطعة واحدة' : n === 2 ? 'قطعتين' : n < 11 ? `${n} قطع` : `${n} قطعة`;
const kinds = n => n === 1 ? 'منتج واحد' : n === 2 ? 'منتجين' : n < 11 ? `${n} منتجات` : `${n} منتج`;
const thumb = src => { const box = h('span', { class: 'oi-pic' }, '📦'); if (src) box.replaceChildren(h('img', { src, alt: '', loading: 'lazy', decoding: 'async', onerror: () => box.replaceChildren('📦') })); return box; };

// بيرجّع { batch, kinds, pieces, to } بعد الإرسال، أو null لو اتلغى
export async function pickProducts(call) {
  let d; try { d = await call('products'); } catch (e) { uiError(e.message); return null; }
  if (!d.to.length) { uiError('لسه محدش اتحدد «مستلم طلبات المصنع» في البراند ده. مدير النظام بيحدده من الإدارة ← الفريق.'); return null; }
  if (!d.rows.length) { uiError('منتجات المتجر لسه ماتسحبتش. افتح «المخزون» ودوس «حدّث» الأول.'); return null; }
  const want = new Map(), some = d.rows.some(r => r.made === false), cats = [...new Set(d.rows.map(r => r.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'ar'));
  const openOf = (r, vid) => d.open.find(j => j.pid === r.ref && (j.vid || null) === vid);
  let shown = STEP;
  const q = h('input', { class: 'mdlg-in', type: 'search', dir: 'auto', autocomplete: 'off', placeholder: '🔍 دوّر باسم المنتج', 'aria-label': 'دوّر باسم المنتج', oninput: () => { shown = STEP; draw(); } });
  const sel = h('select', { class: 'mdlg-in', 'aria-label': 'القسم', onchange: () => { shown = STEP; draw(); } }, some ? h('option', { value: '*made' }, '🏭 اللي بنصنعه') : null, h('option', { value: '' }, 'كل المنتجات'), cats.map(c => h('option', { value: 'c:' + c }, c)));
  const list = h('div', { class: 'fp-list', tabindex: '-1' }), sum = h('div', { class: 'fp-sum small', 'aria-live': 'polite' });
  const note = h('input', { class: 'mdlg-in', dir: 'auto', autocomplete: 'off', maxlength: 500, placeholder: 'ملاحظة للمصنع (اختياري)', 'aria-label': 'ملاحظة للمصنع' });
  const count = () => { const l = [...want.values()]; sum.textContent = l.length ? `اخترت ${kinds(l.length)} · ${pieces(l.reduce((n, x) => n + (Number.isInteger(x.qty) ? x.qty : 0), 0))}` : 'اكتب العدد قدام أي منتج.'; };

  const qtyBox = (r, v, card) => { const vid = v?.id || null, key = `${r.ref}|${vid || ''}`, j = openOf(r, vid);
    if (j) return h('small', { class: 'fc-mkon' }, `🏭 مطلوب ${j.qty} خلاص`);
    const set = n => { if (!n) want.delete(key); else want.set(key, { ref: r.ref, vid, qty: n, name: r.name }); card.classList.toggle('on', r.keys.some(k => want.has(k))); count(); };
    const inp = h('input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', placeholder: '0', value: want.get(key)?.qty || '', 'aria-label': `عدد ${r.name}${v ? ' ' + v.name : ''}`, oninput: e => set(e.target.value.trim() ? toNum(e.target.value) : 0) });
    const step = n => () => { const x = Math.min(MAX, Math.max(0, (Number.isInteger(want.get(key)?.qty) ? want.get(key).qty : 0) + n)); inp.value = x || ''; set(x); };
    return h('span', { class: 'fp-qty' }, h('button', { type: 'button', 'aria-label': 'قلّل', onclick: step(-1) }, '−'), inp, h('button', { type: 'button', 'aria-label': 'زوّد', onclick: step(1) }, '+')); };
  const left = n => n == null ? '' : n > 0 ? `عندك ${n}` : 'نفد';
  const row = r => { const card = h('div', { class: 'fp-row' }); r.keys = r.variants.length ? r.variants.map(v => `${r.ref}|${v.id}`) : [`${r.ref}|`];
    card.append(thumb(r.image), h('span', { class: 'fp-n' }, h('b', { dir: 'auto' }, r.name), h('small', { class: 'muted' }, [!r.variants.length && left(r.qty), r.variable && !r.variants.length && 'اكتب المقاس في الملاحظة'].filter(Boolean).join(' · '))));
    if (r.variants.length) card.append(h('div', { class: 'fp-sizes' }, r.variants.map(v => h('div', {}, h('span', { dir: 'auto' }, v.name || 'مقاس', h('small', { class: 'muted' }, left(v.qty) ? ' · ' + left(v.qty) : '')), qtyBox(r, v, card)))));
    else card.append(qtyBox(r, null, card));
    card.classList.toggle('on', r.keys.some(k => want.has(k))); return card; };
  function draw() {
    const t = fold(q.value).split(/\s+/).filter(Boolean), s = sel.value;
    // البحث بيدوّر في كل المنتجات مهما كان القسم المختار
    const l = d.rows.filter(r => t.length ? t.every(w => fold(r.name).includes(w)) : s === '*made' ? r.made !== false : !s || r.cat === s.slice(2));
    list.replaceChildren(...(l.length ? l.slice(0, shown).map(row) : [empty('مفيش منتج بالاسم ده.')]), ...(l.length > shown ? [h('button', { type: 'button', class: 'pk-btn', onclick: () => { shown += STEP; draw(); } }, `ورّيني كمان (${l.length - shown})`)] : []));
  }
  draw(); count();
  return uiSheet('تطلب تصنيع إيه؟\nاكتب العدد اللي عايزه قدام المنتج، من غير ما يكون عليه طلب.', { ok: `ابعت لـ ${d.to.join(' و')}`, field: h('div', { class: 'fp', tabindex: '-1' }, h('div', { class: 'fp-top' }, q, sel), list, sum, note), onOk: async b => {
    const items = [...want.values()], bad = items.find(x => !Number.isInteger(x.qty) || x.qty < 1 || x.qty > MAX);
    if (!items.length) return { error: 'اكتب عدد قدام منتج واحد على الأقل.' };
    if (bad) return { error: `«${bad.name}»: اكتب عدد صحيح.` };
    b.disabled = true;
    try { return { value: await call('makeAll', { items: items.map(({ ref, vid, qty }) => ({ ref, vid, qty })), note: note.value }) }; } catch (e) { b.disabled = false; return { error: e.message }; }
  } });
}
export const madeText = r => `🏭 ${kinds(r.kinds)} · ${pieces(r.pieces)} راحوا لـ ${r.to.join(' و')}`;
