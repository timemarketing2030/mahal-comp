// «طلبات المصنع»: المجهز في المحل بيبعت الطلب كله أو منتجات منه بالعدد للمصنع، ومستلم الطلبات هناك بيبدأ ويحدد ميعاد ويعلّم اللي خلص،
// فالطلب يرجع للمجهز يتجهز عادي. ومسؤول المخزون بيطلب تصنيع أي منتج من غير طلب عميل، والمصنع بيسجّل الخامات الناقصة لمدير النظام. المصنع مابيشوفش اسم العميل ولا الأسعار.
// البيانات: brands/{id}/m/factory/jobs، والسيرفر بس اللي بيكتبها. حالة الطلب في المتجر مابتتغيرش (كل تغيير هناك بيبعت رسالة للعميل).
import { modRole } from './roles.js';
import { bundleImages } from './item-images.js';
import { bundleNamer } from './item-names.js';
import { packView } from './pack-view.js';
import { pickupsCol, pickupView } from './pickup-view.js';
import { FAC_MOD, FAC_ROLE, FAC_DAYS, FAC_LABEL, facCol, isFor, isMade, jobView, madeSet, notMadeNames, openJobs, pickItems } from './factory-model.js';

const GONE = ['canceled', 'cancelled', 'refunded', 'restored', 'deleted'];
const iso = () => new Date().toISOString();
const role = (m, b, mod) => m.brands?.[b]?.modules?.[mod];

// اللي بيوصله إشعار: دور «مستلم طلبات المصنع» الفعلي. لسه محدش اتحدد = مدير القسم في البراند (مدير البراند)
export function receiversOf(members, brandId) {
  const on = (members || []).filter(m => !m.disabled), own = on.filter(m => role(m, brandId, FAC_MOD) === FAC_ROLE);
  return (own.length ? own : on.filter(m => m.brands?.[brandId]?.manager === true || role(m, brandId, FAC_MOD) === 'manager')).map(m => ({ email: String(m.email).toLowerCase(), name: m.name || m.email }));
}
const matView = d => { const x = d.data(); return { id: d.id, name: x.name, qty: x.qty || '', note: x.note || '', urgent: !!x.urgent, status: x.status, open: !!x.open, at: x.at, byName: x.byName || '', orderedAt: x.orderedAt || null, orderedBy: x.orderedBy || '', cameAt: x.cameAt || null }; };
const cut = d => new Date(Date.now() - d * 864e5).toISOString();

// اتلغى في المتجر وهو في المصنع: بيتعلّم عشان مايتصنعش على الفاضي
async function markCancelled(db, path, jobs) {
  return Promise.all(jobs.map(async j => {
    if (j.stock) return j;
    try {
      const o = j.oid ? (await db.collection(`${path}/orders`).doc(`${j.channel}_${j.oid}`).get()).data()
        : (await db.collection(`${path}/orders`).where('number', '==', String(j.ref)).get()).docs.map(d => d.data()).find(x => x.channel === j.channel);
      return o && [o.rawStatus, o.status].some(s => GONE.includes(String(s || '').toLowerCase())) ? { ...j, cancelled: true } : j;
    } catch (e) { console.warn('factory order', j.ref, e.message); return j; }
  }));
}

const madeDoc = (db, WS, brandId) => db.doc(`${WS}/brands/${brandId}/m/${FAC_MOD}/config/made`);
export const readyKeyOf = (brandId, bid, ref) => `factoryReady:${brandId}:${bid || 'pickup'}_${ref}`;
// الطلبات اللي المصنع خلّصها ورجعت للمجهز قريب
export const backJobs = async (db, WS, brandId) => (await facCol(db, WS, brandId).where('readyAt', '>=', cut(FAC_DAYS)).get()).docs.map(d => ({ ...d.data(), id: d.id })).filter(j => j.status === 'ready' && !j.open && !j.stock);

// للمحل: مين بيستلم (عشان الزرار يظهر)، والطلبيات المفتوحة
export async function shopFactory(db, WS, brandId, members) {
  if ((await db.doc(`${WS}/brands/${brandId}`).get()).data()?.modules?.[FAC_MOD]?.enabled !== true) return { on: false, to: [], jobs: [] };
  const [mem, open, made, cfg] = await Promise.all([members(), openJobs(db, WS, brandId), backJobs(db, WS, brandId), madeDoc(db, WS, brandId).get()]);
  return { on: true, to: receiversOf(mem, brandId).map(m => m.name), jobs: await markCancelled(db, `${WS}/brands/${brandId}`, open), made, not: cfg.data()?.not || [], set: madeSet(cfg.data()) };
}

export function factoryHandlers({ db, WS, HttpsError, notify, clear, members, desk = async () => ({ rows: [], cats: [] }) }) {
  const quiet = (p, w) => Promise.resolve(p).catch(e => console.warn(w, e.message));
  return async (auth, data = {}) => {
    const { brandId, action = 'list', id } = data, email = auth?.token?.email?.toLowerCase();
    if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
    if (!brandId || /\//.test(String(brandId))) throw new HttpsError('invalid-argument', 'البراند ناقص');
    const me = (await db.doc(`${WS}/members/${email}`).get()).data(), path = `${WS}/brands/${brandId}`, col = facCol(db, WS, brandId);
    if (me?.disabled) throw new HttpsError('permission-denied', 'الحساب متوقف.');
    const fr = modRole(me, brandId, FAC_MOD), pr = modRole(me, brandId, 'packing'), name = me?.name || email, by = { email, name: me?.name || '' };
    // المحل: المجهز على الطلبات، ومسؤول المخزون على اللي بيتصنّع للمخزون. و«اللي بنصنعه» لمسؤول المخزون أو للمصنع
    const keeper = ['keeper', 'manager'].includes(modRole(me, brandId, 'stock')), packer = !!pr && pr !== 'viewer', no = m => new HttpsError('permission-denied', m);
    if (['send', 'sendAll'].includes(action) ? !packer : ['products', 'make', 'makeAll', 'backAll'].includes(action) ? !packer && !keeper : ['got', 'back'].includes(action) ? !packer && !keeper : ['stock', 'got'].includes(action) ? !keeper : ['made', 'madeSet'].includes(action) ? !keeper && (!fr || fr === 'viewer') : action === 'count' ? !fr && !keeper : !fr)
      throw no(['send', 'sendAll', 'backAll', 'back', 'products', 'make', 'makeAll'].includes(action) ? 'الحركة دي لمجهز المحل.' : ['stock', 'got', 'made', 'madeSet'].includes(action) ? 'الحركة دي لمسؤول المخزون.' : 'مالكش صلاحية على طلبات المصنع.');
    const bad = m => new HttpsError('failed-precondition', m);
    const log = text => quiet(db.collection(`${WS}/events`).add({ type: 'fulfillment', brandId, by: email, at: new Date(), text }), 'factory log');

    const mats = db.collection(`${path}/m/${FAC_MOD}/mats`);
    if (action === 'count') { const l = await openJobs(db, WS, brandId), n = s => l.filter(j => j.status === s).length; return { fresh: n('new'), making: n('making'), stockReady: l.filter(j => j.stock && j.status === 'ready').length, mats: fr ? (await mats.where('open', '==', true).get()).docs.filter(d => d.data().status === 'new').length : 0 }; }
    if (action === 'list') {
      const [open, fin, need, came] = await Promise.all([openJobs(db, WS, brandId), col.where('readyAt', '>=', cut(FAC_DAYS)).get(), mats.where('open', '==', true).get(), mats.where('cameAt', '>=', cut(FAC_DAYS)).get()]);
      if (role(me, brandId, FAC_MOD) === FAC_ROLE) await Promise.all(open.filter(j => !j.seenAt).map(j => col.doc(j.id).update({ seenAt: iso() })));
      const live = await markCancelled(db, path, open), have = new Set(open.map(j => j.id));
      return { days: FAC_DAYS, jobs: [...live, ...fin.docs.map(d => ({ ...d.data(), id: d.id })).filter(j => !have.has(j.id) && ['ready', 'got'].includes(j.status))].map(jobView).sort((a, b) => String(a.at).localeCompare(String(b.at))),
        mats: [...new Map([...need.docs, ...came.docs].map(d => [d.id, matView(d)])).values()].sort((a, b) => String(b.at).localeCompare(String(a.at))) };
    }
    // صور منتجات الطلبيات: { <الطلبية>: [[صور المنتج الأول], …] }
    if (action === 'images') {
      const out = {}, l = await openJobs(db, WS, brandId);
      await Promise.all(l.filter(j => !j.stock).map(async j => { try { out[j.id] = (await bundleImages(db, path, { channel: j.channel, orders: [{ ref: j.ref, id: j.oid, items: j.items }] }))[String(j.ref)] || []; } catch (e) { console.warn('factory image', j.ref, e.message); } }));
      return { images: out };
    }

    // send = طلب واحد، وsendAll = كل المطلوب من التجميعة مرة واحدة: طلبية لكل طلب (عشان كل طلب يرجع لوحده) وإشعار واحد
    if (action === 'send' || action === 'sendAll') {
      const all = action === 'sendAll', want = all ? (Array.isArray(data.orders) ? data.orders : []).map(o => ({ ref: String(o?.ref || ''), items: o?.items })) : [{ ref: String(data.ref || ''), items: data.items }], bid = data.id ? String(data.id) : '';
      if (!want.length || want.length > 200 || (all && !bid) || want.some(o => !o.ref || /\//.test(o.ref + bid)) || new Set(want.map(o => o.ref)).size < want.length) throw new HttpsError('invalid-argument', 'الطلب ناقص');
      if ((await db.doc(path).get()).data()?.modules?.[FAC_MOD]?.enabled !== true) throw bad('قسم «طلبات المصنع» مش مفعّل في البراند ده.');
      const to = receiversOf(await members(), brandId);
      if (!to.length) throw bad('مفيش حد بدور «مستلم طلبات المصنع» في البراند ده. حدّده من الإدارة ← الفريق.');
      const src = bid ? db.doc(`${path}/bundles/${bid}`) : pickupsCol(db, WS, brandId).doc(want[0].ref), first = (await src.get()).data(), named = first && bid ? await bundleNamer(db, path, [first]) : x => x;
      const stamp = Date.now().toString(36), batch = all ? `${bid}_${stamp}` : '', idOf = ref => `${bid || 'pickup'}_${ref}_${stamp}`, note = String(data.note || '').trim().slice(0, 500);
      let made; try {
        made = await db.runTransaction(async tx => {
          const s = (await tx.get(src)).data(), open = (await tx.get(col.where('open', '==', true))).docs.map(d => d.data()), view = bid && s?.pack ? packView(bid, named(s)).orders : null;
          const out = want.map(({ ref, items: pick }) => {
            const raw = bid ? s?.pack && (s.orders || []).find(o => String(o.ref) === ref) : s;
            if (!raw) throw new Error(`${all ? `الطلب ${ref}` : 'الطلب ده'} مابقاش عندك. حدّث الصفحة.`);
            if (bid ? s.pack.status === 'done' || s.pack.ticks?.[ref] : !s.open) throw new Error(all ? `الطلب ${ref} اتجهز خلاص. حدّث الصفحة.` : 'الطلب ده خلص خلاص. رجّعه للتجهيز الأول.');
            const items = pickItems((bid ? view.find(o => o.ref === ref) : pickupView(s)).items, pick, open.filter(j => isFor(j, bid, ref)));
            return { bid, ref, oid: raw.id ? String(raw.id) : null, channel: bid ? s.channel : 'salla', items, note, ...(batch ? { batch } : {}), status: 'new', open: true, at: iso(), by: email, byName: name, due: '', seenAt: null, readyAt: null };
          });
          out.forEach(j => tx.set(col.doc(idOf(j.ref)), j));
          return out;
        });
      } catch (e) { throw bad(e.message); }
      const sum = new Map(); for (const i of made.flatMap(j => j.items)) { const k = i.our || i.name; sum.set(k, (sum.get(k) || 0) + i.qty); }
      const n = [...sum.values()].reduce((x, y) => x + y, 0), list = [...sum].sort((x, y) => y[1] - x[1]);
      await quiet(notify(to.map(t => t.email), { type: 'order', key: `factory:${brandId}:${batch || idOf(want[0].ref)}`, title: all ? `🏭 مطلوب للمصنع من تجميعة: ${n} قطعة` : `🏭 طلب جديد للمصنع (${want[0].ref})`, body: `${list.slice(0, 4).map(([k, q]) => `${k} × ${q}`).join('، ')}${list.length > 4 ? '…' : ''}${note ? ' · ' + note : ''}`, link: `#/${brandId}/${FAC_MOD}`, brandId }, by), 'factory notify');
      await log(all ? `بعت للمصنع من التجميعة ${bid}: ${n} قطعة من ${made.length} طلب` : `بعت للمصنع من الطلب ${want[0].ref}: ${n} قطعة`);
      return { ok: true, ...(all ? { batch, orders: made.length } : { id: idOf(want[0].ref) }), pieces: n, to: to.map(t => t.name) };
    }
    // التراجع عن إرسال التجميعة: اللي المصنع بدأ فيه بيفضل، ويترجّع لوحده من كارته
    if (action === 'backAll') {
      const batch = String(data.batch || ''); if (!batch) throw new HttpsError('invalid-argument', 'الطلبية ناقصة');
      const r = await db.runTransaction(async tx => {
        const l = (await tx.get(col.where('open', '==', true))).docs.filter(d => d.data().batch === batch), fresh = l.filter(d => d.data().status === 'new');
        fresh.forEach(d => tx.update(col.doc(d.id), { status: 'back', open: false, was: 'new', backAt: iso(), backBy: name }));
        return { back: fresh.length, kept: l.length - fresh.length, bid: l[0]?.data().bid || '', stock: !!l[0]?.data().stock };
      });
      if (r.back) {
        if (r.bid) await quiet(db.doc(`${path}/bundles/${r.bid}`).update({ 'pack.reopenedAt': iso() }), 'factory bundle');
        await quiet(clear(`factory:${brandId}:${batch}`), 'clear');
        await quiet(notify(receiversOf(await members(), brandId).map(t => t.email), { type: 'order', key: `factory:${brandId}:${batch}`, title: r.stock ? '✋ المحل لغى طلب تصنيع للمخزون' : '✋ المحل رجّع طلبات التجميعة', body: `${r.back} طلب اترجعوا قبل ما يبدأوا. من ${name}.`, link: `#/${brandId}/${FAC_MOD}`, brandId }, by), 'factory back');
        await log(r.stock ? `لغى من المصنع ${r.back} طلب للمخزون` : `رجّع من المصنع ${r.back} طلب من التجميعة ${r.bid}`);
      }
      return { ok: true, back: r.back, kept: r.kept };
    }

    // ===== للمخزون من غير طلب عميل =====
    if (action === 'stock' || action === 'made' || action === 'madeSet') {
      const on = (await db.doc(path).get()).data()?.modules?.[FAC_MOD]?.enabled === true, ref = madeDoc(db, WS, brandId), was = (await ref.get()).data() || {};
      if (!on) { if (action === 'stock') return { on: false, to: [], jobs: [], cfg: null }; throw bad('قسم «طلبات المصنع» مش مفعّل في البراند ده.'); }
      const pub = c => ({ cats: c.cats || [], on: c.on || {}, off: c.off || {} });
      if (action === 'madeSet') {
        const { rows, cats } = await desk(brandId), ids = new Set(cats.map(c => c.id)), cfg = pub(was), one = data.ref == null ? '' : String(data.ref);
        if (Array.isArray(data.cats)) cfg.cats = [...new Set(data.cats.map(String))].filter(c => ids.has(c));
        else if (rows.some(r => r.ref === one)) { const v = data.made; delete cfg.on[one]; delete cfg.off[one]; if (v === true) cfg.on[one] = true; else if (v === false) cfg.off[one] = true; }
        else throw bad('المنتج مش في القايمة. حدّثها وجرّب تاني.');
        await ref.set({ ...cfg, not: notMadeNames(rows, cfg), at: iso(), by: email });
        return { ok: true, cfg };
      }
      if (action === 'made') { const { rows, cats } = await desk(brandId); return { cfg: pub(was), cats: cats.map(c => ({ ...c, n: rows.filter(r => (r.in || []).flat().includes(c.id)).length })) }; }
      // أسماء اللي مش بنصنعه بتتجدد كل يوم، عشان المنتجات الجديدة
      if (madeSet(was) && !(Date.parse(was.at) > Date.now() - 864e5)) await quiet(desk(brandId).then(({ rows }) => rows.length && ref.update({ not: notMadeNames(rows, was), at: iso() })), 'factory made');
      return { on: true, to: receiversOf(await members(), brandId).map(m => m.name), jobs: (await openJobs(db, WS, brandId)).filter(j => j.stock).map(jobView), cfg: pub(was) };
    }
    // قايمة «اطلب تصنيع منتج» للمجهز: المنتجات بصورها ومقاساتها، والمطلوب منها خلاص
    if (action === 'products') {
      const [cfg, { rows }, open, mem] = await Promise.all([madeDoc(db, WS, brandId).get(), desk(brandId), openJobs(db, WS, brandId), members()]);
      return { to: receiversOf(mem, brandId).map(m => m.name), open: open.filter(j => j.stock).map(j => ({ pid: j.pid, vid: j.vid || null, qty: j.items[0].qty })),
        rows: rows.map(r => ({ ref: r.ref, name: r.name, cat: r.cat || '', image: r.image || null, qty: r.pool ?? r.qty ?? null, made: isMade(r, cfg.data()), ...(r.variable ? { variable: true } : {}), variants: (r.variants || []).map(v => ({ id: v.id, name: v.name, qty: v.pool ?? v.qty ?? null })) })) };
    }
    // make = منتج واحد، وmakeAll = كذا منتج مرة واحدة: طلبية لكل منتج (عشان كل واحد يوصل لوحده) وإشعار واحد
    if (action === 'make' || action === 'makeAll') {
      const all = action === 'makeAll', want = (all ? (Array.isArray(data.items) ? data.items : []) : [data]).map(x => ({ ref: String(x?.ref || ''), vid: x?.vid ? String(x.vid) : null, qty: Number(x?.qty) })), keyOf = w => `${w.ref}|${w.vid || ''}`;
      if (!want.length || want.length > 200 || new Set(want.map(keyOf)).size < want.length) throw bad('اختار منتج واحد على الأقل.');
      if (want.some(w => !Number.isInteger(w.qty) || w.qty < 1 || w.qty > 99999)) throw bad('اكتب عدد صحيح.');
      if ((await db.doc(path).get()).data()?.modules?.[FAC_MOD]?.enabled !== true) throw bad('قسم «طلبات المصنع» مش مفعّل في البراند ده.');
      const to = receiversOf(await members(), brandId); if (!to.length) throw bad('مفيش حد بدور «مستلم طلبات المصنع» في البراند ده. حدّده من الإدارة ← الفريق.');
      const { rows } = await desk(brandId), stamp = Date.now().toString(36), batch = all ? `stock_${stamp}` : '', note = String(data.note || '').trim().slice(0, 500);
      const jobs = want.map(w => { const r = rows.find(x => x.ref === w.ref), v = w.vid ? r?.variants?.find(x => x.id === w.vid) : null;
        if (!r || (w.vid && !v)) throw bad('المنتج مش في القايمة. حدّثها وجرّب تاني.');
        if (all && !v && r.variants?.length) throw bad(`اختار مقاس «${r.name}».`);
        const item = { k: 0, name: r.name, qty: w.qty, of: w.qty, done: false, ...(v?.name ? { opts: [{ name: 'المقاس', values: [v.name] }] } : {}), ...(r.image ? { ourImg: r.image } : {}) };
        return { doc: col.doc(['stock', r.ref, all && w.vid, stamp].filter(Boolean).join('_')), label: `${r.name}${v?.name ? ` (${v.name})` : ''}`,
          x: { stock: true, pid: r.ref, vid: w.vid, bid: '', ref: '', oid: null, channel: '', items: [item], note, ...(batch ? { batch } : {}), status: 'new', open: true, at: iso(), by: email, byName: name, due: '', seenAt: null, readyAt: null } }; });
      try { await db.runTransaction(async tx => {
        const busy = new Set((await tx.get(col.where('open', '==', true))).docs.map(d => d.data()).filter(j => j.stock).map(j => keyOf({ ref: j.pid, vid: j.vid }))), dup = jobs.find(j => busy.has(keyOf({ ref: j.x.pid, vid: j.x.vid })));
        if (dup) throw new Error(all ? `«${dup.label}» مطلوب من المصنع خلاص. رجّع الطلب القديم الأول لو عايز تغيّر العدد.` : 'المنتج ده مطلوب من المصنع خلاص. رجّع الطلب القديم الأول لو عايز تغيّر العدد.');
        jobs.forEach(j => tx.set(j.doc, j.x));
      }); } catch (e) { throw bad(e.message); }
      const n = want.reduce((t, w) => t + w.qty, 0), list = jobs.slice(0, 4).map(j => `${j.label} × ${j.x.items[0].qty}`).join('، ') + (jobs.length > 4 ? '…' : '');
      await quiet(notify(to.map(t => t.email), { type: 'order', key: `factory:${brandId}:${batch || jobs[0].doc.id}`, title: jobs.length > 1 ? `🏭 مطلوب تصنيع للمخزون: ${n} قطعة` : '🏭 مطلوب تصنيع للمخزون', body: `${list}${note ? ' · ' + note.slice(0, 200) : ''}`, link: `#/${brandId}/${FAC_MOD}`, brandId }, by), 'factory notify');
      await log(`طلب من المصنع للمخزون: ${list}`);
      return { ok: true, ...(all ? { batch, kinds: jobs.length, pieces: n } : { id: jobs[0].doc.id }), to: to.map(t => t.name) };
    }

    // ===== الخامات الناقصة: المصنع يسجّلها، ومدير النظام يوصله إشعار، واللي سجّلها يعرف لما تتطلب =====
    if (action === 'matNew' || action === 'matSet') {
      if (fr === 'viewer') throw no('للمشاهدة بس.');
      const link = `#/${brandId}/${FAC_MOD}`, txt = x => [x.name, x.qty].filter(Boolean).join(' · ');
      if (action === 'matNew') {
        const s = (v, n) => String(v || '').trim().slice(0, n), x = { name: s(data.name, 150), qty: s(data.qty, 60), note: s(data.note, 500), urgent: data.urgent === true };
        if (!x.name) throw bad('اكتب اسم الخامة الناقصة.');
        const doc = mats.doc(`m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`);
        await doc.set({ ...x, status: 'new', open: true, at: iso(), by: email, byName: name });
        const to = (await members()).filter(m => !m.disabled && m.isAdmin && String(m.email).toLowerCase() !== email).map(m => String(m.email).toLowerCase());
        if (to.length) await quiet(notify(to, { type: 'order', key: `factoryMat:${brandId}:${doc.id}`, title: `🧴 ${x.urgent ? 'خامة ناقصة ومستعجلة' : 'خامة ناقصة'} في المصنع`, body: `${txt(x)}${x.note ? ' · ' + x.note : ''}. سجّلها ${name}.`, link, brandId }, by), 'mat notify');
        await log(`سجّل خامة ناقصة: ${txt(x)}`);
        return { ok: true, id: doc.id };
      }
      const st = String(data.status || ''), doc = mats.doc(String(id || '-').replaceAll('/', '')), cur = (await doc.get()).data();
      if (!cur || !['new', 'ordered', 'came', 'gone'].includes(st)) throw bad('الخامة دي مش موجودة. حدّث الصفحة.');
      await doc.update({ status: st, open: ['new', 'ordered'].includes(st), ...(st === 'ordered' ? { orderedAt: iso(), orderedBy: name } : {}), cameAt: st === 'came' ? iso() : null });
      if (st !== 'new') await quiet(clear(`factoryMat:${brandId}:${doc.id}`), 'clear');
      if (st !== 'gone' && st !== cur.status && cur.by !== email && st !== 'new') await quiet(notify([cur.by], { type: 'order', title: st === 'ordered' ? `🛒 الخامة اتطلبت: ${cur.name}` : `✅ الخامة وصلت: ${cur.name}`, body: `من ${name}.`, link, brandId }, by), 'mat notify');
      return { ok: true };
    }

    if (!id || /\//.test(String(id))) throw new HttpsError('invalid-argument', 'الطلبية ناقصة');
    const doc = col.doc(String(id)), on = data.on !== false;
    const edit = async fn => { try { return await db.runTransaction(async tx => { const j = (await tx.get(doc)).data(); if (!j) throw new Error('الطلبية دي مش موجودة. حدّث الصفحة.'); const up = fn(j); if (up) tx.update(doc, up); return { ...j, ...up }; }); } catch (e) { throw bad(e.message); } };
    const newKey = `factory:${brandId}:${id}`, seen = j => clear(j.batch ? `factory:${brandId}:${j.batch}` : newKey), // إشعار التجميعة واحد لكل طلباتها
      readyKey = j => j.stock ? `factoryReady:${brandId}:${id}` : readyKeyOf(brandId, j.bid, j.ref), called = j => j.stock ? `«${j.items[0].name}» للمخزون` : `الطلب ${j.ref}`;

    // ===== المحل =====
    if (action === 'got' || action === 'back') {
      const st = action, cur = (await doc.get()).data();
      if (cur && !(cur.stock ? keeper || (packer && st === 'back') : packer)) throw no(cur.stock ? 'الحركة دي لمسؤول المخزون.' : 'الحركة دي لمجهز المحل.');
      if (cur && st === 'got' && !cur.stock) throw bad('الطلب بيرجع للتجهيز لوحده أول ما المصنع يخلّصه.');
      const j = await edit(x => {
        if (on) { if (!x.open) throw new Error(x.status === 'back' ? 'الطلبية دي اترجعت خلاص.' : 'المصنع خلّص الطلبية دي خلاص. حدّث الصفحة.');
          if (st === 'got' && x.status !== 'ready') throw new Error('المصنع لسه ماعلّمش إنها خلصت.');
          return { status: st, open: false, was: x.status, [st + 'At']: iso(), [st + 'By']: name }; }
        if (x.status !== st) throw new Error('مابقاش ينفع تتراجع عنها. حدّث الصفحة.');
        return { status: x.was || 'new', open: true, was: null, [st + 'At']: null, [st + 'By']: '' };
      });
      // التجميعة القديمة تفضل ظاهرة عند المجهز لحد ما يخلّص الطلب اللي رجعله
      if (on && j.bid) await quiet(db.doc(`${path}/bundles/${j.bid}`).update({ 'pack.reopenedAt': iso() }), 'factory bundle');
      if (on) { await quiet(clear(newKey), 'clear'); await quiet(clear(readyKey(j)), 'clear'); }
      if (st === 'back') await quiet(notify(receiversOf(await members(), brandId).map(t => t.email), { type: 'order', key: newKey, title: on ? `✋ وقّف ${called(j)}: المحل رجّعه` : `🏭 ${called(j)} رجع للمصنع تاني`, body: `من ${name}.`, link: `#/${brandId}/${FAC_MOD}`, brandId }, by), 'factory back');
      await log(st === 'got' ? `${on ? 'استلم من المصنع' : 'تراجع عن استلام'} ${called(j)}` : `${on ? 'رجّع من المصنع' : 'رجّع للمصنع تاني'} ${called(j)}`);
      return { ok: true };
    }

    // ===== المصنع =====
    if (fr === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
    const due = String(data.due || '');
    if (due && !/^\d{4}-\d\d-\d\d$/.test(due)) throw new HttpsError('invalid-argument', 'الميعاد مش مظبوط.');
    const live = (x, ...ok) => { if (!x.open) throw new Error(x.status === 'back' ? 'المحل رجّع الطلبية دي، وقّف الشغل عليها.' : 'الطلبية دي خلصت خلاص. حدّث الصفحة.'); if (!ok.includes(x.status)) throw new Error('حالة الطلبية اتغيرت. حدّث الصفحة.'); };
    if (action === 'start') {
      const j = await edit(x => { live(x, on ? 'new' : 'making'); return on ? { status: 'making', startAt: iso(), startBy: name, due } : { status: 'new', startAt: null, startBy: '', due: '' }; });
      if (on) await quiet(seen(j), 'clear');
      return { ok: true };
    }
    if (action === 'due') { await edit(x => { live(x, 'new', 'making'); return { due }; }); return { ok: true }; }
    if (action === 'item') {
      const j = await edit(x => { live(x, 'new', 'making'); if (!x.items.some(i => i.k === data.k)) throw new Error('المنتج مش في الطلبية دي.');
        return { items: x.items.map(i => (i.k === data.k ? { ...i, done: on } : i)), ...(x.status === 'new' && on ? { status: 'making', startAt: iso(), startBy: name } : {}) }; });
      if (on) await quiet(seen(j), 'clear');
      return { ok: true, status: j.status };
    }
    if (action === 'ready') {
      const src = j => (j.bid ? db.doc(`${path}/bundles/${j.bid}`) : pickupsCol(db, WS, brandId).doc(String(j.ref)));
      if (!on) {
        const x = (await doc.get()).data(), o = x && !x.stock && x.status === 'ready' ? (await src(x).get()).data() : null;
        if (o && (x.bid ? o.pack?.ticks?.[String(x.ref)] || o.pack?.status === 'done' : !o.open)) throw bad('المحل جهّز الطلب ده خلاص، فماينفعش يرجع للمصنع.');
      }
      // طلب العميل بيرجع للمجهز في نفس اللحظة. اللي للمخزون بيستنى مسؤول المخزون يزوّد كميته
      const j = await edit(x => {
        if (!on) { if (x.status !== 'ready') throw new Error('حالة الطلبية اتغيرت. حدّث الصفحة.'); return { status: 'making', open: true, readyAt: null, readyBy: '', items: x.items.map(i => ({ ...i, done: (x.doneWas || []).includes(i.k) })) }; }
        live(x, 'new', 'making');
        return { status: 'ready', open: !!x.stock, readyAt: iso(), readyBy: name, doneWas: x.items.filter(i => i.done).map(i => i.k), items: x.items.map(i => ({ ...i, done: true })) };
      });
      if (!on) { await quiet(clear(readyKey(j)), 'clear'); return { ok: true }; }
      await quiet(seen(j), 'clear');
      // التجميعة القديمة تفضل ظاهرة عند المجهز لحد ما يخلّص الطلب اللي رجعله
      if (j.bid) await quiet(src(j).update({ 'pack.reopenedAt': iso() }), 'factory bundle');
      const mod = j.stock ? ['stock', 'keeper'] : ['packing', 'packer'], to = [...new Set([j.by, ...(await members()).filter(m => !m.disabled && role(m, brandId, mod[0]) === mod[1]).map(m => String(m.email).toLowerCase())])];
      const list = j.items.slice(0, 4).map(i => `${i.our || i.name} × ${i.qty}`).join('، ');
      await quiet(notify(to, { type: 'order', key: readyKey(j), title: j.stock ? '✅ المصنع خلّص طلب المخزون' : `✅ الطلب ${j.ref} رجعلك من المصنع`, body: j.stock ? `${list}. لما يوصلك زوّد كميته من «المخزون».` : `${list}. كمّل تجهيزه.`, link: `#/${brandId}/${mod[0]}`, brandId }, by), 'factory ready');
      await log(`المصنع خلّص ${called(j)}`);
      return { ok: true };
    }
    throw new HttpsError('invalid-argument', 'أمر مش معروف');
  };
}

// الطلب اللي في المصنع مايتعلّمش «جهز» ومايتسلّمش للعميل
export async function assertHere(db, WS, brandId, bid, ref) {
  if ((await openJobs(db, WS, brandId)).some(j => isFor(j, bid, ref))) throw new Error(`الطلب ${ref} لسه ${FAC_LABEL}. لما المصنع يخلّصه هيرجعلك لوحده، أو رجّعه من المصنع الأول.`);
}
