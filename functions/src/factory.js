// «طلبات المصنع»: المجهز في المحل بيبعت الطلب كله أو منتجات منه بالعدد للمصنع، ومستلم الطلبات هناك بيبدأ ويحدد ميعاد ويعلّم اللي خلص،
// والمحل بيأكد إنه استلم فالطلب يرجع يتجهز عادي. المصنع مابيشوفش اسم العميل ولا الأسعار.
// البيانات: brands/{id}/m/factory/jobs، والسيرفر بس اللي بيكتبها. حالة الطلب في المتجر مابتتغيرش (كل تغيير هناك بيبعت رسالة للعميل).
import { modRole } from './roles.js';
import { bundleImages } from './item-images.js';
import { bundleNamer } from './item-names.js';
import { packView } from './pack-view.js';
import { pickupsCol, pickupView } from './pickup-view.js';
import { FAC_MOD, FAC_ROLE, FAC_DAYS, FAC_LABEL, facCol, isFor, jobView, openJobs, pickItems } from './factory-model.js';

const GONE = ['canceled', 'cancelled', 'refunded', 'restored', 'deleted'];
const iso = () => new Date().toISOString();
const role = (m, b, mod) => m.brands?.[b]?.modules?.[mod];

// اللي بيوصله إشعار: دور «مستلم طلبات المصنع» الفعلي. لسه محدش اتحدد = مدير القسم في البراند (مدير البراند)
export function receiversOf(members, brandId) {
  const on = (members || []).filter(m => !m.disabled), own = on.filter(m => role(m, brandId, FAC_MOD) === FAC_ROLE);
  return (own.length ? own : on.filter(m => m.brands?.[brandId]?.manager === true || role(m, brandId, FAC_MOD) === 'manager')).map(m => ({ email: String(m.email).toLowerCase(), name: m.name || m.email }));
}
const cut = d => new Date(Date.now() - d * 864e5).toISOString();

// اتلغى في المتجر وهو في المصنع: بيتعلّم عشان مايتصنعش على الفاضي
async function markCancelled(db, path, jobs) {
  return Promise.all(jobs.map(async j => {
    try {
      const o = j.oid ? (await db.collection(`${path}/orders`).doc(`${j.channel}_${j.oid}`).get()).data()
        : (await db.collection(`${path}/orders`).where('number', '==', String(j.ref)).get()).docs.map(d => d.data()).find(x => x.channel === j.channel);
      return o && [o.rawStatus, o.status].some(s => GONE.includes(String(s || '').toLowerCase())) ? { ...j, cancelled: true } : j;
    } catch (e) { console.warn('factory order', j.ref, e.message); return j; }
  }));
}

// للمحل: مين بيستلم (عشان الزرار يظهر)، والطلبيات المفتوحة
export async function shopFactory(db, WS, brandId, members) {
  if ((await db.doc(`${WS}/brands/${brandId}`).get()).data()?.modules?.[FAC_MOD]?.enabled !== true) return { on: false, to: [], jobs: [] };
  return { on: true, to: receiversOf(await members(), brandId).map(m => m.name), jobs: await markCancelled(db, `${WS}/brands/${brandId}`, await openJobs(db, WS, brandId)) };
}

export function factoryHandlers({ db, WS, HttpsError, notify, clear, members }) {
  const quiet = (p, w) => Promise.resolve(p).catch(e => console.warn(w, e.message));
  return async (auth, data = {}) => {
    const { brandId, action = 'list', id } = data, email = auth?.token?.email?.toLowerCase();
    if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
    if (!brandId || /\//.test(String(brandId))) throw new HttpsError('invalid-argument', 'البراند ناقص');
    const me = (await db.doc(`${WS}/members/${email}`).get()).data(), path = `${WS}/brands/${brandId}`, col = facCol(db, WS, brandId);
    if (me?.disabled) throw new HttpsError('permission-denied', 'الحساب متوقف.');
    const fr = modRole(me, brandId, FAC_MOD), pr = modRole(me, brandId, 'packing'), name = me?.name || email, by = { email, name: me?.name || '' };
    const shop = ['send', 'got', 'back'].includes(action);
    if (shop ? !pr || pr === 'viewer' : !fr) throw new HttpsError('permission-denied', shop ? 'الحركة دي لمجهز المحل.' : 'مالكش صلاحية على طلبات المصنع.');
    const bad = m => new HttpsError('failed-precondition', m);
    const log = text => quiet(db.collection(`${WS}/events`).add({ type: 'fulfillment', brandId, by: email, at: new Date(), text }), 'factory log');

    if (action === 'count') { const l = await openJobs(db, WS, brandId), n = s => l.filter(j => j.status === s).length; return { fresh: n('new'), making: n('making'), ready: n('ready') }; }
    if (action === 'list') {
      const [open, fin] = await Promise.all([openJobs(db, WS, brandId), col.where('readyAt', '>=', cut(FAC_DAYS)).get()]);
      if (role(me, brandId, FAC_MOD) === FAC_ROLE) await Promise.all(open.filter(j => !j.seenAt).map(j => col.doc(j.id).update({ seenAt: iso() })));
      const live = await markCancelled(db, path, open), have = new Set(open.map(j => j.id));
      return { days: FAC_DAYS, jobs: [...live, ...fin.docs.map(d => ({ ...d.data(), id: d.id })).filter(j => !have.has(j.id) && j.status === 'got')].map(jobView).sort((a, b) => String(a.at).localeCompare(String(b.at))) };
    }
    // صور منتجات الطلبيات: { <الطلبية>: [[صور المنتج الأول], …] }
    if (action === 'images') {
      const out = {}, l = await openJobs(db, WS, brandId);
      await Promise.all(l.map(async j => { try { out[j.id] = (await bundleImages(db, path, { channel: j.channel, orders: [{ ref: j.ref, id: j.oid, items: j.items }] }))[String(j.ref)] || []; } catch (e) { console.warn('factory image', j.ref, e.message); } }));
      return { images: out };
    }

    if (action === 'send') {
      const ref = String(data.ref || ''), bid = data.id ? String(data.id) : '';
      if (!ref || /\//.test(ref + bid)) throw new HttpsError('invalid-argument', 'الطلب ناقص');
      if ((await db.doc(path).get()).data()?.modules?.[FAC_MOD]?.enabled !== true) throw bad('قسم «طلبات المصنع» مش مفعّل في البراند ده.');
      const to = receiversOf(await members(), brandId);
      if (!to.length) throw bad('مفيش حد بدور «مستلم طلبات المصنع» في البراند ده. حدّده من الإدارة ← الفريق.');
      const src = bid ? db.doc(`${path}/bundles/${bid}`) : pickupsCol(db, WS, brandId).doc(ref), first = (await src.get()).data(), named = first && bid ? await bundleNamer(db, path, [first]) : x => x;
      const jid = `${bid || 'pickup'}_${ref}_${Date.now().toString(36)}`;
      let job; try {
        job = await db.runTransaction(async tx => {
          const s = (await tx.get(src)).data(), jobs = (await tx.get(col.where('open', '==', true))).docs.map(d => d.data()).filter(j => isFor(j, bid, ref));
          const raw = bid ? s?.pack && (s.orders || []).find(o => String(o.ref) === ref) : s;
          if (!raw) throw new Error('الطلب ده مابقاش عندك. حدّث الصفحة.');
          if (bid ? s.pack.status === 'done' || s.pack.ticks?.[ref] : !s.open) throw new Error('الطلب ده خلص خلاص. رجّعه للتجهيز الأول.');
          const items = pickItems((bid ? packView(bid, named(s)).orders.find(o => o.ref === ref) : pickupView(s)).items, data.items, jobs);
          const j = { bid, ref, oid: raw.id ? String(raw.id) : null, channel: bid ? s.channel : 'salla', items, note: String(data.note || '').trim().slice(0, 500), status: 'new', open: true, at: iso(), by: email, byName: name, due: '', seenAt: null, readyAt: null };
          tx.set(col.doc(jid), j);
          return j;
        });
      } catch (e) { throw bad(e.message); }
      const n = job.items.reduce((s, i) => s + i.qty, 0);
      await quiet(notify(to.map(t => t.email), { type: 'order', key: `factory:${brandId}:${jid}`, title: `🏭 طلب جديد للمصنع (${ref})`, body: `${job.items.slice(0, 4).map(i => `${i.our || i.name} × ${i.qty}`).join('، ')}${job.items.length > 4 ? '…' : ''}${job.note ? ' · ' + job.note : ''}`, link: `#/${brandId}/${FAC_MOD}`, brandId }, by), 'factory notify');
      await log(`بعت للمصنع من الطلب ${ref}: ${n} قطعة`);
      return { ok: true, id: jid, to: to.map(t => t.name) };
    }

    if (!id || /\//.test(String(id))) throw new HttpsError('invalid-argument', 'الطلبية ناقصة');
    const doc = col.doc(String(id)), on = data.on !== false;
    const edit = async fn => { try { return await db.runTransaction(async tx => { const j = (await tx.get(doc)).data(); if (!j) throw new Error('الطلبية دي مش موجودة. حدّث الصفحة.'); const up = fn(j); if (up) tx.update(doc, up); return { ...j, ...up }; }); } catch (e) { throw bad(e.message); } };
    const newKey = `factory:${brandId}:${id}`, readyKey = `factoryReady:${brandId}:${id}`;

    // ===== المحل =====
    if (action === 'got' || action === 'back') {
      const st = action;
      const j = await edit(x => {
        if (on) { if (!x.open) throw new Error(x.status === 'got' ? 'الطلبية دي اتستلمت خلاص.' : 'الطلبية دي اترجعت خلاص.');
          if (st === 'got' && x.status !== 'ready') throw new Error('المصنع لسه ماعلّمش إنها خلصت.');
          return { status: st, open: false, was: x.status, [st + 'At']: iso(), [st + 'By']: name }; }
        if (x.status !== st) throw new Error('مابقاش ينفع تتراجع عنها. حدّث الصفحة.');
        return { status: x.was || 'new', open: true, was: null, [st + 'At']: null, [st + 'By']: '' };
      });
      // التجميعة القديمة تفضل ظاهرة عند المجهز لحد ما يخلّص الطلب اللي رجعله
      if (on && j.bid) await quiet(db.doc(`${path}/bundles/${j.bid}`).update({ 'pack.reopenedAt': iso() }), 'factory bundle');
      if (on) { await quiet(clear(newKey), 'clear'); await quiet(clear(readyKey), 'clear'); }
      if (st === 'back') await quiet(notify(receiversOf(await members(), brandId).map(t => t.email), { type: 'order', key: newKey, title: on ? `✋ وقّف طلب ${j.ref}: المحل رجّعه` : `🏭 طلب ${j.ref} رجع للمصنع تاني`, body: `من ${name}.`, link: `#/${brandId}/${FAC_MOD}`, brandId }, by), 'factory back');
      await log(st === 'got' ? `${on ? 'استلم من المصنع' : 'تراجع عن استلام'} الطلب ${j.ref}` : `${on ? 'رجّع من المصنع' : 'رجّع للمصنع تاني'} الطلب ${j.ref}`);
      return { ok: true };
    }

    // ===== المصنع =====
    if (fr === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
    const due = String(data.due || '');
    if (due && !/^\d{4}-\d\d-\d\d$/.test(due)) throw new HttpsError('invalid-argument', 'الميعاد مش مظبوط.');
    const live = (x, ...ok) => { if (!x.open) throw new Error(x.status === 'back' ? 'المحل رجّع الطلبية دي، وقّف الشغل عليها.' : 'المحل استلم الطلبية دي خلاص.'); if (!ok.includes(x.status)) throw new Error('حالة الطلبية اتغيرت. حدّث الصفحة.'); };
    if (action === 'start') {
      await edit(x => { live(x, on ? 'new' : 'making'); return on ? { status: 'making', startAt: iso(), startBy: name, due } : { status: 'new', startAt: null, startBy: '', due: '' }; });
      if (on) await quiet(clear(newKey), 'clear');
      return { ok: true };
    }
    if (action === 'due') { await edit(x => { live(x, 'new', 'making'); return { due }; }); return { ok: true }; }
    if (action === 'item') {
      const j = await edit(x => { live(x, 'new', 'making'); if (!x.items.some(i => i.k === data.k)) throw new Error('المنتج مش في الطلبية دي.');
        return { items: x.items.map(i => (i.k === data.k ? { ...i, done: on } : i)), ...(x.status === 'new' && on ? { status: 'making', startAt: iso(), startBy: name } : {}) }; });
      if (on) await quiet(clear(newKey), 'clear');
      return { ok: true, status: j.status };
    }
    if (action === 'ready') {
      const j = await edit(x => { live(x, ...(on ? ['new', 'making'] : ['ready'])); return on ? { status: 'ready', readyAt: iso(), readyBy: name, doneWas: x.items.filter(i => i.done).map(i => i.k), items: x.items.map(i => ({ ...i, done: true })) }
        : { status: 'making', readyAt: null, readyBy: '', items: x.items.map(i => ({ ...i, done: (x.doneWas || []).includes(i.k) })) }; });
      if (!on) { await quiet(clear(readyKey), 'clear'); return { ok: true }; }
      await quiet(clear(newKey), 'clear');
      const to = [...new Set([j.by, ...(await members()).filter(m => !m.disabled && role(m, brandId, 'packing') === 'packer').map(m => String(m.email).toLowerCase())])];
      await quiet(notify(to, { type: 'order', key: readyKey, title: `✅ المصنع خلّص الطلب ${j.ref}`, body: `${j.items.slice(0, 4).map(i => `${i.our || i.name} × ${i.qty}`).join('، ')}. لما يوصلك دوس «استلمته من المصنع».`, link: `#/${brandId}/packing`, brandId }, by), 'factory ready');
      await log(`المصنع خلّص الطلب ${j.ref}`);
      return { ok: true };
    }
    throw new HttpsError('invalid-argument', 'أمر مش معروف');
  };
}

// الطلب اللي في المصنع مايتعلّمش «جهز» ومايتسلّمش للعميل
export async function assertHere(db, WS, brandId, bid, ref) {
  if ((await openJobs(db, WS, brandId)).some(j => isFor(j, bid, ref))) throw new Error(`الطلب ${ref} لسه ${FAC_LABEL}. لما المصنع يخلّصه دوس «استلمته من المصنع»، أو رجّعه من المصنع الأول.`);
}
