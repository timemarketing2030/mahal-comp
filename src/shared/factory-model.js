// نسخة تلقائية من functions/src/factory-model.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// «طلبات المصنع»: منطق مشترك بين السيرفر والواجهة (من غير أي مكتبة). الشغل نفسه في factory.js
// الطلبية (job) = منتجات من طلب واحد اتبعتت للمصنع مرة واحدة: كلها أو جزء منها، بالعدد.
// new = وصلت المصنع، making = بدأ فيها، ready = خلصت، back = المحل رجّعها قبل ما تخلص
// من ساعة ما تتبعت لحد ما المصنع يخلّصها (open) الطلب عند المجهز حالته «في التصنيع والتعبئة» ومايتعلّمش «جهز». «خلص» بيرجّعه للتجهيز لوحده.
// طلبية للمخزون (stock) = منتج من غير طلب عميل. «خلص» بيسيبها مفتوحة لحد ما مسؤول المخزون يزوّد الكمية (got).
export const FAC_MOD = 'factory', FAC_ROLE = 'receiver', FAC_LABEL = 'في التصنيع والتعبئة';
export const FAC_DAYS = 30, LATE_HOURS = 48;
export const facCol = (db, WS, brandId) => db.collection(`${WS}/brands/${brandId}/m/${FAC_MOD}/jobs`);
export const openJobs = async (db, WS, brandId) => (await facCol(db, WS, brandId).where('open', '==', true).get()).docs.map(d => ({ ...d.data(), id: d.id }));

// bid = رقم التجميعة، وطلب الاستلام من الفرع مالوش تجميعة
export const isFor = (j, bid, ref) => !j.stock && String(j.ref) === String(ref) && (j.bid || '') === (bid || '');

export const jobView = j => ({ id: j.id, bid: j.bid || '', pickup: !j.bid && !j.stock, ...(j.stock ? { stock: true, pid: j.pid, vid: j.vid || null } : {}), channel: j.channel || '', ref: String(j.ref || ''), status: j.status, open: !!j.open, note: j.note || '', due: j.due || '', at: j.at || null, byName: j.byName || '',
  startAt: j.startAt || null, readyAt: j.readyAt || null, readyBy: j.readyBy || '', gotAt: j.gotAt || null, gotBy: j.gotBy || '', ...(j.cancelled ? { cancelled: true } : {}),
  items: (j.items || []).map(i => ({ k: i.k, name: i.name, qty: i.qty, of: i.of || i.qty, done: !!i.done, ...(i.opts?.length ? { opts: i.opts } : {}), ...(i.our ? { our: i.our } : {}), ...(i.ourImg ? { ourImg: i.ourImg } : {}) })) });

// طلبيات المصنع المفتوحة على كل طلب: o.factory
export const attach = (orders, jobs, bid = '') => (orders || []).map(o => { const f = (jobs || []).filter(j => j.open && isFor(j, bid, o.ref)).map(jobView); return f.length ? { ...o, factory: f } : o; });

// اللي رجع من المصنع قريب ولسه بيتجهز: o.made = آخر طلبية خلصت له
export const attachMade = (orders, jobs, bid = '') => (orders || []).map(o => { const l = (jobs || []).filter(j => j.status === 'ready' && !j.open && isFor(j, bid, o.ref)).sort((a, b) => String(b.readyAt).localeCompare(String(a.readyAt))); return l.length ? { ...o, made: { at: l[0].readyAt, by: l[0].readyBy || '' } } : o; });

// ===== «اللي بنصنعه» =====
// cfg = { cats: [أقسام المتجر كلها بنصنعها], on: { رقم المنتج: true }, off: { رقم المنتج: true } }. المنتج لوحده بيغلب قسمه.
// null = لسه محدش حدد حاجة، فالزرار بيظهر على الكل
export const madeSet = cfg => !!cfg && (!!cfg.cats?.length || Object.values(cfg.on || {}).some(Boolean));
export const isMade = (r, cfg) => !madeSet(cfg) ? null : cfg.off?.[r.ref] ? false : cfg.on?.[r.ref] ? true : (r.in || []).flat().some(c => c && cfg.cats.includes(c));
const nk = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
const keysOf = i => [...new Set([i?.name, String(i?.name || '').replace(/\s+[-–]\s+[^-–]*$/, ''), String(i?.our || '').split(' · ')[0]].map(nk).filter(Boolean))];
// أسماء المنتجات اللي أكيد مش بنصنعها. منتج الطلب اللي اسمه مش معروف بيفضل الزرار عليه، عشان منتج جديد أو اسمه اتغيّر مايقفش
export function notMadeNames(rows, cfg) {
  if (!madeSet(cfg)) return [];
  const yes = new Set(), no = new Set(); for (const r of rows || []) (isMade(r, cfg) ? yes : no).add(nk(r.name));
  return [...no].filter(n => n && !yes.has(n));
}
export const notIn = (orders, not) => { const s = new Set(not || []), out = new Set(); if (s.size) for (const i of (orders || []).flatMap(o => o.items || [])) for (const k of keysOf(i)) if (s.has(k)) out.add(k); return [...out]; };
export const isOutside = (i, not) => !!not?.length && keysOf(i).some(k => not.includes(k));

// اللي لسه ينفع يتبعت من كل منتج في الطلب: عدده في الطلب ناقص اللي في المصنع دلوقتي
export const leftOf = (items, jobs) => (items || []).map((i, k) => Math.max(0, (+i.qty || 1) - (jobs || []).flatMap(j => j.items || []).filter(x => x.k === k).reduce((n, x) => n + (+x.qty || 0), 0)));

// المختار من الشاشة [{ k, qty }] بيتراجع على الطلب نفسه، والاسم والاختيارات من الطلب مش من الشاشة
export function pickItems(items, want, jobs) {
  const left = leftOf(items, jobs), seen = new Set(), out = [];
  for (const w of Array.isArray(want) ? want : []) {
    const k = Number(w?.k), qty = Number(w?.qty), i = Number.isInteger(k) ? items?.[k] : null;
    if (!i || seen.has(k)) throw new Error('المنتج ده مش في الطلب. حدّث الصفحة.');
    if (!Number.isInteger(qty) || qty < 1) throw new Error(`اكتب عدد صحيح لـ«${i.name}».`);
    if (qty > left[k]) throw new Error(left[k] ? `«${i.name}»: الباقي منه في الطلب ${left[k]} بس.` : `«${i.name}» كله في المصنع خلاص.`);
    seen.add(k); out.push({ k, name: i.name || '', qty, of: +i.qty || 1, done: false, ...(i.opts?.length ? { opts: i.opts } : {}), ...(i.our ? { our: i.our } : {}), ...(i.ourImg ? { ourImg: i.ourImg } : {}) });
  }
  if (!out.length) throw new Error('علّم على منتج واحد على الأقل.');
  return out;
}

// ===== التجميعة كلها مرة واحدة =====
// المطلوب من كل الطلبات اللي لسه ماجهزتش: نفس المنتج بنفس الاختيارات في سطر واحد، وat = عدده في كل طلب بترتيب التجميعة
const sameKey = i => [i.our || i.name, ...(i.opts || []).map(o => `${o.name}:${o.values.join()}`)].join('|');
export function batchRows(orders, not) {
  const m = new Map();
  for (const o of orders || []) if (!o.ready) leftOf(o.items, o.factory).forEach((n, k) => { const i = o.items[k];
    if (!n || isOutside(i, not)) return;
    const r = m.get(sameKey(i)) || { i, max: 0, at: [] }; r.max += n; r.at.push({ ref: o.ref, k, n }); m.set(sameKey(i), r); });
  return [...m.values()].sort((a, b) => b.max - a.max);
}
// المختار [{ row, qty }] بيتوزع على الطلبات. لو العدد أقل من المطلوب، اللي موجود في المحل بيكفّي أول الطلبات والمصنع بياخد الباقي
export function splitBatch(picks) {
  const by = new Map();
  for (const { row, qty } of picks) { let skip = row.max - qty;
    for (const a of row.at) { const here = Math.min(skip, a.n); skip -= here; if (a.n > here) by.set(a.ref, [...(by.get(a.ref) || []), { k: a.k, qty: a.n - here }]); } }
  return [...by].map(([ref, items]) => ({ ref, items }));
}

export const riyadhDay = (t = Date.now()) => new Date(t + 3 * 36e5).toISOString().slice(0, 10);
// متأخرة: فات ميعادها، أو مالهاش ميعاد وعدّى عليها يومين
export const isLate = (j, t = Date.now()) => ['new', 'making'].includes(j.status) && !j.cancelled && (j.due ? j.due < riyadhDay(t) : t - Date.parse(j.at) > LATE_HOURS * 36e5);

// «المطلوب تصنيعه»: نفس المنتج بنفس الاختيارات من كل الطلبات مجموع في سطر واحد، من غير اللي اتعلّم «خلص»
export function needRows(jobs) {
  const m = new Map();
  for (const j of jobs || []) if (['new', 'making'].includes(j.status) && !j.cancelled) for (const i of j.items) {
    if (i.done) continue;
    const key = sameKey(i), r = m.get(key) || { ...i, qty: 0, refs: [], stock: 0, job: j.id, late: false };
    r.qty += i.qty; r.late ||= isLate(j); if (j.stock) r.stock += i.qty; else if (!r.refs.includes(j.ref)) r.refs.push(j.ref); m.set(key, r);
  }
  return [...m.values()].sort((a, b) => b.late - a.late || b.qty - a.qty);
}
