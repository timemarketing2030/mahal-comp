// نسخة تلقائية من functions/src/factory-model.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// «طلبات المصنع»: منطق مشترك بين السيرفر والواجهة (من غير أي مكتبة). الشغل نفسه في factory.js
// الطلبية (job) = منتجات من طلب واحد اتبعتت للمصنع مرة واحدة: كلها أو جزء منها، بالعدد.
// new = وصلت المصنع، making = بدأ فيها، ready = خلصت ومستنية المحل يستلمها، got = المحل استلمها، back = المحل رجّعها قبل ما تخلص
// من ساعة ما تتبعت لحد ما المحل يستلمها (open) الطلب عند المجهز حالته «في التصنيع والتعبئة» ومايتعلّمش «جهز».
export const FAC_MOD = 'factory', FAC_ROLE = 'receiver', FAC_LABEL = 'في التصنيع والتعبئة';
export const FAC_DAYS = 30, LATE_HOURS = 48;
export const facCol = (db, WS, brandId) => db.collection(`${WS}/brands/${brandId}/m/${FAC_MOD}/jobs`);
export const openJobs = async (db, WS, brandId) => (await facCol(db, WS, brandId).where('open', '==', true).get()).docs.map(d => ({ ...d.data(), id: d.id }));

// bid = رقم التجميعة، وطلب الاستلام من الفرع مالوش تجميعة
export const isFor = (j, bid, ref) => String(j.ref) === String(ref) && (j.bid || '') === (bid || '');

export const jobView = j => ({ id: j.id, bid: j.bid || '', pickup: !j.bid, channel: j.channel || '', ref: String(j.ref), status: j.status, open: !!j.open, note: j.note || '', due: j.due || '', at: j.at || null, byName: j.byName || '',
  startAt: j.startAt || null, readyAt: j.readyAt || null, readyBy: j.readyBy || '', gotAt: j.gotAt || null, gotBy: j.gotBy || '', ...(j.cancelled ? { cancelled: true } : {}),
  items: (j.items || []).map(i => ({ k: i.k, name: i.name, qty: i.qty, of: i.of || i.qty, done: !!i.done, ...(i.opts?.length ? { opts: i.opts } : {}), ...(i.our ? { our: i.our } : {}), ...(i.ourImg ? { ourImg: i.ourImg } : {}) })) });

// طلبيات المصنع المفتوحة على كل طلب: o.factory
export const attach = (orders, jobs, bid = '') => (orders || []).map(o => { const f = (jobs || []).filter(j => j.open && isFor(j, bid, o.ref)).map(jobView); return f.length ? { ...o, factory: f } : o; });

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

export const riyadhDay = (t = Date.now()) => new Date(t + 3 * 36e5).toISOString().slice(0, 10);
// متأخرة: فات ميعادها، أو مالهاش ميعاد وعدّى عليها يومين
export const isLate = (j, t = Date.now()) => ['new', 'making'].includes(j.status) && !j.cancelled && (j.due ? j.due < riyadhDay(t) : t - Date.parse(j.at) > LATE_HOURS * 36e5);

// «المطلوب تصنيعه»: نفس المنتج بنفس الاختيارات من كل الطلبات مجموع في سطر واحد، من غير اللي اتعلّم «خلص»
export function needRows(jobs) {
  const m = new Map();
  for (const j of jobs || []) if (['new', 'making'].includes(j.status) && !j.cancelled) for (const i of j.items) {
    if (i.done) continue;
    const key = [i.our || i.name, ...(i.opts || []).map(o => `${o.name}:${o.values.join()}`)].join('|'), r = m.get(key) || { ...i, qty: 0, refs: [], job: j.id, late: false };
    r.qty += i.qty; r.late ||= isLate(j); if (!r.refs.includes(j.ref)) r.refs.push(j.ref); m.set(key, r);
  }
  return [...m.values()].sort((a, b) => b.late - a.late || b.qty - a.qty);
}
