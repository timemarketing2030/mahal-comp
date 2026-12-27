// طلبات «استلام من الفرع»: أول ما الطلب يوصل ويبقى جاهز (مدفوع أو هيتحصّل في الفرع) بيدخل تجميعة سلة المفتوحة لوحده ويستنى فيها،
// وحالته في سلة بتبقى «تم التنفيذ». اللي بيجهّز يقدر يشيله من التجميعة، فحالته بترجع زي ما كانت ويفضل واقف لحد ما يترجّع.
// اللي محتاج قرار (تحويل بنكي مستني التأكيد، احتيال، ملاحظة وقف) مابيدخلش لحد ما يتحل.
import { courierOf, isPickup, issueOnSalla, liveTracking, payState, relay, salla } from './salla-issue.js';
import { bundledRefs, bundleId, bundleRow } from './bundles.js';
import { notesCol } from './salla-admin.js';
import { resolveSecret } from './sync.js';
import { slimItems } from './item-options.js';
import { pickupChecks } from './normalize/salla.js';

const PENDING = ['under_review', 'in_progress'], GONE = ['canceled', 'cancelled', 'refunded', 'restored'];
const MIRROR = { under_review: 'new', in_progress: 'preparing', completed: 'shipped' };
const RETRY = 10 * 60e3, RECHECK = 30 * 60e3;
const bundlesCol = (db, WS, brandId) => db.collection(`${WS}/brands/${brandId}/bundles`);
const orderDoc = (db, WS, brandId, id) => db.doc(`${WS}/brands/${brandId}/orders/salla_${id}`);
const errOf = r => { const e = r?.body?.error; return e?.message || r?.body?.message || `سلة رفضت (${r?.status})`; };

async function caller(db, WS, brandId) {
  const sec = await resolveSecret((await db.doc(`${WS}/secrets/${brandId}_salla`).get()).data());
  if (!sec?.accessToken) throw new Error('سلة مش متوصلة للبراند ده');
  const r = await relay();
  return (method, path, body) => salla(r, sec.accessToken, method, path, body);
}

// في معاملة واحدة، عشان فتح الشاشة والسحب التلقائي في نفس اللحظة مايضيفوش الطلب مرتين
export async function addPickups(db, WS, brandId, items, by) {
  if (!items?.length) return { id: null, added: [] };
  const col = bundlesCol(db, WS, brandId);
  return db.runTransaction(async tx => {
    const docs = (await tx.get(col.where('createdAt', '>=', new Date(Date.now() - 60 * 864e5)))).docs;
    const open = (await tx.get(col.where('status', '==', 'open').where('channel', '==', 'salla').limit(1))).docs[0];
    const have = new Set([...docs, ...(open ? [open] : [])].flatMap(d => (d.data().orders || []).map(o => String(o.ref))));
    const rows = items.filter(i => !have.has(String(i.ref))).map(i => ({ ...bundleRow(i), was: i.status || 'under_review' })), at = new Date();
    if (!rows.length) return { id: open?.id || null, added: [] };
    const ref = open ? open.ref : col.doc(bundleId('salla'));
    if (open) tx.update(ref, { orders: [...(open.data().orders || []), ...rows], updatedAt: at });
    else tx.create(ref, { id: ref.id, brandId, channel: 'salla', status: 'open', orders: rows, createdAt: at, updatedAt: at, by: by || null });
    return { id: ref.id, added: rows.map(r => r.ref) };
  });
}

// تعديل سطر واحد في التجميعة: fn بترجّع السطر الجديد، أو null يتشال، أو undefined يفضل زي ما هو
async function editRow(db, ref, orderRef, fn) {
  return db.runTransaction(async tx => {
    const b = (await tx.get(ref)).data(), row = b?.orders?.find(o => String(o.ref) === String(orderRef));
    if (!row) return null;
    const next = fn(row, b);
    if (next === undefined) return null;
    tx.update(ref, { orders: b.orders.flatMap(o => (o === row ? (next ? [next] : []) : [o])), updatedAt: new Date() });
    return row;
  });
}

// استلام اتقلب توصيل في سلة وهو في التجميعة المفتوحة. ليه بوليصة = سطره بيبقى توصيل بشركته ورقمها،
// ومالوش = بيخرج من التجميعة ويرجع لقايمة الإصدار (وحالته بترجع لو إحنا اللي كنا قافلينها). بترجّع true لو اتقلب فعلًا.
async function turned(db, WS, brandId, ref, o, x, call, log) {
  const s = await call('get', `orders/${o.id}/shipments`), ships = s.status < 300 && Array.isArray(s.body?.data) ? s.body.data.filter(i => i?.type && i.type !== 'return') : [];
  if (!ships.length || isPickup(x, ships)) return false; // الشحنات هي المرجع، ومن غيرها مابنحكمش
  const tracking = liveTracking(ships), slug = x.status?.slug || '';
  if (tracking) {
    const total = Number(x.total?.amount ?? x.amounts?.total?.amount) || o.total;
    const did = await editRow(db, ref, o.ref, (r, b) => { if (b.status !== 'open' || !r.pickup) return undefined;
      const { pickup, paid, due, was, doneAt, tryAt, movedAt, statusError, ...rest } = r; return { ...rest, courier: courierOf({ shipments: ships }) || '', tracking: String(tracking), total }; });
    if (did) await log(`الطلب ${o.ref} اتقلب من استلام لتوصيل، وسطره في التجميعة ${ref.id} اتحدّث`);
    return true;
  }
  if (!PENDING.includes(slug)) {
    // «تم التنفيذ» من غير بوليصة: ممكن تكون بتطلع دلوقتي، فبنستنى لفّة قبل ما نرجّع الحالة عشان مايتصدرش مرتين
    if (!o.movedAt) { await editRow(db, ref, o.ref, r => (r.pickup ? { ...r, movedAt: new Date().toISOString() } : undefined)); return true; }
    if (slug !== 'completed' || !o.doneAt || !o.was) return true;
    const p = await call('post', `orders/${o.id}/status`, { slug: o.was });
    if (!(p.status < 300)) throw new Error(errOf(p));
    await orderDoc(db, WS, brandId, o.id).set({ rawStatus: o.was, status: MIRROR[o.was] || 'new' }, { merge: true });
  }
  if (await editRow(db, ref, o.ref, (r, b) => (b.status === 'open' && r.pickup ? null : undefined))) await log(`الطلب ${o.ref} اتقلب من استلام لتوصيل، فخرج من التجميعة ${ref.id} ورجع لقايمة الإصدار`);
  return true;
}

// حالة اللي دخلوا في سلة: «تم التنفيذ» مرة واحدة، واللي اتلغى وهو مستني بيتشال، وغير المدفوع لو اتدفع بيتحدّث
export async function settlePickups(db, WS, brandId, { call, log = async () => {} } = {}) {
  const docs = (await bundlesCol(db, WS, brandId).where('createdAt', '>=', new Date(Date.now() - 14 * 864e5)).get()).docs
    .filter(d => (d.data().orders || []).some(o => o.pickup && (d.data().status === 'open' || (o.was && !o.doneAt))));
  // طلب بسطرين (استلام قديم وتوصيل جديد): القديم بيتشال، والتوصيل هو الصح
  for (const d of docs) if (d.data().status === 'open') await db.runTransaction(async tx => {
    const b = (await tx.get(d.ref)).data(), ship = new Set((b?.orders || []).filter(o => !o.pickup).map(o => String(o.ref)));
    const orders = (b?.orders || []).filter(o => !(o.pickup && ship.has(String(o.ref))));
    if (b?.status === 'open' && orders.length < b.orders.length) tx.update(d.ref, { orders, updatedAt: new Date() });
  });
  // اللي دخل التجميعة قبل ما الحالة تتغيّر تلقائي مالوش was: طول ما تجميعته مفتوحة بياخد نفس الدورة
  for (const d of docs) for (const o of d.data().orders.filter(o => o.pickup && o.id && (o.was || d.data().status === 'open'))) {
    const open = d.data().status === 'open', now = Date.now();
    const own = (await orderDoc(db, WS, brandId, o.id).get()).data(), mirror = own?.rawStatus, moved = open && own?.checks?.pickup === false && !pickupChecks(own.checks);
    const drop = async () => { if (open && await editRow(db, d.ref, o.ref, (_r, b) => (b.status === 'open' ? null : undefined))) await log(`اتشال الطلب ${o.ref} من التجميعة ${d.id} لأنه اتلغى في سلة`); };
    if (GONE.includes(mirror)) { await drop(); continue; }
    const due = !o.doneAt ? !(o.tryAt && now - Date.parse(o.tryAt) < RETRY) : open && (!o.paid && !(o.tryAt && now - Date.parse(o.tryAt) < RECHECK) || moved && !(o.tryAt && now - Date.parse(o.tryAt) < RETRY));
    if (!due) continue;
    // الحجز الأول: لو اتنين شغالين مع بعض، واحد بس اللي بيغيّر الحالة
    const mine = await editRow(db, d.ref, o.ref, r => (r.tryAt === o.tryAt && r.doneAt === o.doneAt ? { ...r, tryAt: new Date(now).toISOString() } : undefined));
    if (!mine) continue;
    try {
      call ||= await caller(db, WS, brandId);
      const g = await call('get', `orders/${o.id}`), x = g.body?.data;
      if (!(g.status < 300) || !x) throw new Error(errOf(g));
      const slug = x.status?.slug || '';
      if (GONE.includes(slug)) { await drop(); continue; }
      if (moved && await turned(db, WS, brandId, d.ref, o, x, call, log)) continue;
      const paid = !o.paid && x.payment_method && payState(x).paid;
      let done = !!o.doneAt;
      if (!done) {
        if (PENDING.includes(slug)) {
          const r = await call('post', `orders/${o.id}/status`, { slug: 'completed' });
          if (!(r.status < 300)) throw new Error(errOf(r));
          await orderDoc(db, WS, brandId, o.id).set({ rawStatus: 'completed', status: MIRROR.completed }, { merge: true });
        }
        done = true;
      }
      await editRow(db, d.ref, o.ref, r => { const { statusError, ...rest } = r; return { ...rest, ...(done && !r.doneAt ? { doneAt: new Date().toISOString(), was: PENDING.includes(slug) ? slug : r.was || null } : {}), ...(paid ? { paid: true, due: 0 } : {}) }; });
    } catch (e) {
      if (!o.doneAt) await editRow(db, d.ref, o.ref, r => ({ ...r, statusError: String(e.message || e).slice(0, 200) })).catch(() => null);
      console.warn('pickup status', brandId, o.ref, e.message);
    }
  }
}

// كل دقيقتين ومع كل فتحة لقايمة التجهيز
export async function sweepPickups(db, WS, brandId, { rules, handoffs = async () => new Map(), log, call, plan = issueOnSalla } = {}) {
  if (rules?.pickup === 'hold') return [];
  const cut = new Date(Date.now() - 30 * 864e5).toISOString();
  const wait = (await db.collection(`${WS}/brands/${brandId}/orders`).where('channel', '==', 'salla').where('rawStatus', 'in', PENDING).get()).docs.map(d => d.data())
    .filter(o => pickupChecks(o.checks) && (o.createdAt || '') >= cut && !o.shipping?.tracking);
  let added = [];
  if (wait.length) {
    const [have, notes] = await Promise.all([bundledRefs(db, WS, brandId), notesCol(db, WS, brandId).get().then(s => new Map(s.docs.map(d => [d.id, d.data()])))]);
    const go = wait.filter(o => !have.has(String(o.number)) && !notes.get(String(o.number))?.hold);
    if (go.length) {
      const flags = c => [c.fraud && 'تنبيه احتيال', c.gift && 'إهداء', 'استلام من الفرع'].filter(Boolean).join(' ');
      const out = await plan(db, WS, brandId, go.map(o => ({ ref: String(o.number), customer: o.customer?.name || '', city: o.customer?.city || '', courier: '', tracking: '', flags: flags(o.checks), total: o.total, at: o.createdAt,
        items: slimItems(o.items) })), { dryRun: true, rules, notes, handoffs: await handoffs(), bundled: have });
      const ready = out.plan.filter(p => p.pickup && p.id && p.ok !== false && !p.skip).map(p => ({ ...p, gift: /إهداء/.test(p.flags || '') }));
      const r = await addPickups(db, WS, brandId, ready, 'auto');
      added = r.added;
      if (added.length && log) await log(`دخل التجميعة ${r.id} لوحده (استلام من الفرع): ${added.join('، ')}`);
    }
  }
  await settlePickups(db, WS, brandId, { call, log });
  return added;
}

// «شيله من التجميعة»: حالته في سلة بترجع الأول، ولو سلة رفضت مابيتشالش (عشان الطلب مايضيعش من القايمتين)
export async function dropPickup(db, WS, brandId, id, orderRef, who, { call } = {}) {
  const ref = db.doc(`${WS}/brands/${brandId}/bundles/${id}`), b = (await ref.get()).data();
  const o = b?.orders?.find(x => x.pickup && String(x.ref) === String(orderRef));
  if (!o) throw new Error('الطلب ده مش استلام من الفرع في التجميعة دي');
  if (b.status !== 'open') throw new Error('التجميعة دي اتبعتت خلاص، فالطلب مايتشالش منها');
  const nref = notesCol(db, WS, brandId).doc(String(orderRef)), prev = (await nref.get()).data();
  // الوقف الأول، عشان السحب التلقائي مايرجّعوش وهو بيتشال
  await nref.set({ text: 'اتشال من التجميعة' + (prev?.text ? ' · ' + prev.text : ''), hold: true, dropped: true, prev: prev?.text || '', by: who.email, byName: who.name || who.email, at: new Date().toISOString() });
  try {
    if (o.doneAt && o.was) {
      call ||= await caller(db, WS, brandId);
      const r = await call('post', `orders/${o.id}/status`, { slug: o.was });
      if (!(r.status < 300)) throw new Error('سلة مارضيتش ترجّع حالة الطلب، فسيبناه في التجميعة: ' + errOf(r));
      await orderDoc(db, WS, brandId, o.id).set({ rawStatus: o.was, status: MIRROR[o.was] || 'new' }, { merge: true });
    }
    const gone = await editRow(db, ref, orderRef, (_r, x) => (x.status === 'open' ? null : undefined));
    if (!gone) throw new Error('التجميعة اتبعتت وانت بتشيله. حدّث الصفحة وراجع حالته في سلة.');
  } catch (e) { if (prev) await nref.set(prev); else await nref.delete(); throw e; }
  return { ok: true, prev: prev?.text || '' };
}
