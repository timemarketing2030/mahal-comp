// طلبات «استلام من الفرع»: أول ما الطلب يوصل ويبقى جاهز (مدفوع أو هيتحصّل في الفرع) بيظهر في «تجهيز المحل» على طول، من غير بوليصة ولا تجميعة.
// المجهز بيأكد «العميل استلم» فحالته في سلة بتبقى «تم التنفيذ»، أو «ما استلمش» فيفضل مستني ومدير التجهيز يعرف.
// اللي محتاج قرار (تحويل بنكي مستني التأكيد، احتيال، ملاحظة وقف) مابيظهرش هناك لحد ما يتحل من قايمة الإصدار.
// البيانات: brands/{id}/pickups/{رقم الطلب}، والسيرفر بس اللي بيقراها ويكتبها. open = لسه مستني العميل.
import { courierOf, isPickup, issueOnSalla, liveTracking, payState, relay, salla } from './salla-issue.js';
import { bundledRefs } from './bundles.js';
import { notesCol } from './salla-admin.js';
import { resolveSecret } from './sync.js';
import { slimItems } from './item-options.js';
import { PICKUP_DAYS, pickupsCol as col } from './pickup-view.js';
import { pickupChecks } from './normalize/salla.js';
import { assertHere } from './factory.js';

const PENDING = ['under_review', 'in_progress'], GONE = ['canceled', 'cancelled', 'refunded', 'restored', 'deleted'];
const MIRROR = { under_review: 'new', in_progress: 'preparing', completed: 'shipped' };
const RETRY = 10 * 60e3, RECHECK = 30 * 60e3;
const orderDoc = (db, WS, brandId, id) => db.doc(`${WS}/brands/${brandId}/orders/salla_${id}`);
const errOf = r => { const e = r?.body?.error; return e?.message || r?.body?.message || `سلة رفضت (${r?.status})`; };
const iso = () => new Date().toISOString();

async function caller(db, WS, brandId) {
  const sec = await resolveSecret((await db.doc(`${WS}/secrets/${brandId}_salla`).get()).data());
  if (!sec?.accessToken) throw new Error('سلة مش متوصلة للبراند ده');
  const r = await relay();
  return (method, path, body) => salla(r, sec.accessToken, method, path, body);
}
const setStatus = async (db, WS, brandId, call, id, slug) => {
  const r = await call('post', `orders/${id}/status`, { slug });
  if (!(r.status < 300)) throw new Error(errOf(r));
  await orderDoc(db, WS, brandId, id).set({ rawStatus: slug, status: MIRROR[slug] || 'new' }, { merge: true });
};

const rowOf = (i, by) => ({ ref: String(i.ref), id: i.id || null, customer: i.customer || '', city: i.city || '', items: i.items || null, total: i.total || 0, gift: !!i.gift, admin: i.admin || null,
  paid: !!i.paid, due: i.paid ? 0 : i.due || 0, state: 'wait', open: true, at: iso(), by: by || null });

// في معاملة واحدة، عشان فتح الشاشة والسحب التلقائي في نفس اللحظة مايضيفوش الطلب مرتين ولا يبعتوا إشعارين
export async function addPickups(db, WS, brandId, items, by) {
  if (!items?.length) return [];
  return db.runTransaction(async tx => {
    const refs = items.map(i => col(db, WS, brandId).doc(String(i.ref))), have = [];
    for (const r of refs) have.push((await tx.get(r)).data());
    const add = items.map((i, k) => (have[k] ? null : rowOf(i, by)));
    add.forEach((x, k) => x && tx.set(refs[k], x));
    return add.filter(Boolean);
  });
}

// تعديل طلب واحد في معاملة: fn بترجّع التعديل، أو undefined يفضل زي ما هو. النتيجة: الطلب قبل التعديل، أو null
const edit = (db, ref, fn) => db.runTransaction(async tx => {
  const p = (await tx.get(ref)).data(), up = p && fn(p);
  if (!up) return null;
  tx.update(ref, up);
  return p;
});

// اللي كان مستني جوه تجميعة مفتوحة (النظام القديم) بينتقل للمحل على طول. حالته في سلة كانت «تم التنفيذ» من ساعتها.
async function fromBundles(db, WS, brandId) {
  const open = (await db.collection(`${WS}/brands/${brandId}/bundles`).where('status', '==', 'open').where('channel', '==', 'salla').get()).docs.filter(d => (d.data().orders || []).some(o => o.pickup));
  for (const d of open) await db.runTransaction(async tx => {
    const b = (await tx.get(d.ref)).data(), rows = b?.status === 'open' ? (b.orders || []).filter(o => o.pickup) : [];
    if (!rows.length) return;
    const ship = new Set(b.orders.filter(o => !o.pickup).map(o => String(o.ref))), move = [];
    for (const o of rows) { const r = col(db, WS, brandId).doc(String(o.ref)); if (!ship.has(String(o.ref)) && !(await tx.get(r)).data()) move.push([r, o]); }
    for (const [r, o] of move) tx.set(r, { ...rowOf(o, 'auto'), ...(o.doneAt && o.was ? { was: o.was } : {}) });
    tx.update(d.ref, { orders: b.orders.filter(o => !o.pickup), updatedAt: new Date() });
  });
}

// العميل استلم: الطلب بيتقفل في سلة. لو اتقفل قبل كده مابنكتبش تاني
async function closeOnSalla(db, WS, brandId, p, call) {
  const ref = col(db, WS, brandId).doc(String(p.ref));
  try {
    call ||= await caller(db, WS, brandId);
    const g = await call('get', `orders/${p.id}`), slug = g.body?.data?.status?.slug || '';
    if (!(g.status < 300) || !slug) throw new Error(errOf(g));
    const pending = PENDING.includes(slug);
    if (pending) await setStatus(db, WS, brandId, call, p.id, 'completed');
    await edit(db, ref, x => ({ closedAt: iso(), statusError: null, ...(pending ? { was: slug } : {}), ...(x.state === 'done' ? {} : { closedAt: null }) }));
    return { ok: true };
  } catch (e) {
    const error = String(e.message || e).slice(0, 200);
    await edit(db, ref, () => ({ statusError: error })).catch(() => null);
    console.warn('pickup close', brandId, p.ref, error);
    return { ok: false, error };
  }
}

// متابعة اللي عند المحل: اتلغى أو اتقلب توصيل بيخرج، غير المدفوع لو اتدفع بيتحدّث، واللي اتسلّم وسلة ماقفلتوش بيتجرّب تاني
export async function settlePickups(db, WS, brandId, { call, log = async () => {}, clear = async () => {} } = {}) {
  const c = col(db, WS, brandId), [open, fin] = await Promise.all([c.where('open', '==', true).get(), c.where('doneAt', '>=', new Date(Date.now() - PICKUP_DAYS * 864e5).toISOString()).get()]);
  const drop = async (d, why) => { await d.ref.delete(); await clear(d.id); await log(`الطلب ${d.id} (استلام من الفرع) خرج من تجهيز المحل: ${why}`); };
  for (const d of [...open.docs, ...fin.docs.filter(x => !x.data().open && !x.data().closedAt)]) {
    const p = d.data(), now = Date.now(), since = p.tryAt ? now - Date.parse(p.tryAt) : Infinity;
    if (!p.id) continue;
    const own = (await orderDoc(db, WS, brandId, p.id).get()).data(), moved = own?.checks?.pickup === false && !pickupChecks(own.checks);
    if (GONE.includes(own?.rawStatus)) { if (p.open) await drop(d, 'اتلغى في سلة'); else await edit(db, d.ref, () => ({ closedAt: iso(), statusError: null })); continue; }
    if (p.open ? !((!p.paid && since >= RECHECK) || (moved && since >= RETRY)) : since < RETRY) continue;
    // الحجز الأول: لو اتنين شغالين مع بعض، واحد بس اللي بيكلّم سلة
    if (!await edit(db, d.ref, x => (x.tryAt === p.tryAt && x.open === p.open ? { tryAt: new Date(now).toISOString() } : undefined))) continue;
    try {
      call ||= await caller(db, WS, brandId);
      if (!p.open) { await closeOnSalla(db, WS, brandId, p, call); continue; }
      const g = await call('get', `orders/${p.id}`), x = g.body?.data;
      if (!(g.status < 300) || !x) throw new Error(errOf(g));
      if (GONE.includes(x.status?.slug)) { await drop(d, 'اتلغى في سلة'); continue; }
      if (moved) { // الشحنات هي المرجع، ومن غيرها مابنحكمش
        const s = await call('get', `orders/${p.id}/shipments`), ships = s.status < 300 && Array.isArray(s.body?.data) ? s.body.data.filter(i => i?.type && i.type !== 'return') : [];
        if (ships.length && !isPickup(x, ships)) {
          if (p.was && x.status?.slug === 'completed' && !liveTracking(ships)) await setStatus(db, WS, brandId, call, p.id, p.was);
          await drop(d, `اتقلب توصيل${courierOf({ shipments: ships }) ? ' على ' + courierOf({ shipments: ships }) : ''}`); continue;
        }
      }
      if (!p.paid && x.payment_method) { const s = payState(x); if (s.paid || s.due !== p.due) await edit(db, d.ref, y => (y.open ? { paid: s.paid, due: s.due } : undefined)); }
    } catch (e) { console.warn('pickup settle', brandId, p.ref, e.message); }
  }
}

// كل دقيقتين ومع كل فتحة لقايمة التجهيز. بترجّع اللي ظهروا في المحل دلوقتي
export async function sweepPickups(db, WS, brandId, { rules, handoffs = async () => new Map(), log = async () => {}, clear, call, plan = issueOnSalla } = {}) {
  await fromBundles(db, WS, brandId);
  let added = [];
  if (rules?.pickup !== 'hold') {
    const cut = new Date(Date.now() - 30 * 864e5).toISOString();
    const wait = (await db.collection(`${WS}/brands/${brandId}/orders`).where('channel', '==', 'salla').where('rawStatus', 'in', PENDING).get()).docs.map(d => d.data())
      .filter(o => pickupChecks(o.checks) && (o.createdAt || '') >= cut && !o.shipping?.tracking);
    if (wait.length) {
      const [have, notes] = await Promise.all([bundledRefs(db, WS, brandId), notesCol(db, WS, brandId).get().then(s => new Map(s.docs.map(d => [d.id, d.data()])))]);
      const go = wait.filter(o => !have.has(String(o.number)) && !notes.get(String(o.number))?.hold);
      if (go.length) {
        const flags = c => [c.fraud && 'تنبيه احتيال', c.gift && 'إهداء', 'استلام من الفرع'].filter(Boolean).join(' ');
        const out = await plan(db, WS, brandId, go.map(o => ({ ref: String(o.number), customer: o.customer?.name || '', city: o.customer?.city || '', courier: '', tracking: '', flags: flags(o.checks), total: o.total, at: o.createdAt,
          items: slimItems(o.items) })), { dryRun: true, rules, notes, handoffs: await handoffs(), bundled: have });
        const ready = out.plan.filter(p => p.pickup && p.id && p.ok !== false && !p.skip).map(p => ({ ...p, gift: /إهداء/.test(p.flags || '') }));
        added = await addPickups(db, WS, brandId, ready, 'auto');
        if (added.length) await log(`ظهر في تجهيز المحل (استلام من الفرع): ${added.map(p => p.ref).join('، ')}`);
      }
    }
  }
  await settlePickups(db, WS, brandId, { call, log, clear });
  return added;
}

export const getPickup = async (db, WS, brandId, ref) => (/^\d{1,20}$/.test(String(ref || '')) ? (await col(db, WS, brandId).doc(String(ref)).get()).data() || null : null);

// ضغطات الشاشتين (تجهيز المحل وتجهيز الطلبات): done = العميل استلم، missed = ما استلمش، back = رجّعه مستني، drop = شيله لحد قرار
export async function actPickup(db, WS, brandId, act, orderRef, who, { call, collected = false } = {}) {
  const p = await getPickup(db, WS, brandId, orderRef), name = who.name || who.email;
  if (!p) throw new Error('الطلب ده مابقاش في استلامات الفرع. حدّث الصفحة.');
  const ref = col(db, WS, brandId).doc(String(p.ref));
  if (act === 'done') {
    if (!p.open) return { ok: true, already: true };
    await assertHere(db, WS, brandId, '', String(p.ref));
    if (!p.paid && !collected) throw new Error(`الطلب ده غير مدفوع. أكّد إنك حصّلت ${p.due} من العميل الأول.`);
    // سلة وقعت؟ العميل واقف، فالتسليم بيتسجّل والحالة بتتجرّب تاني لوحدها. اتلغى؟ مايتسلّمش
    try { call ||= await caller(db, WS, brandId); const slug = (await call('get', `orders/${p.id}`)).body?.data?.status?.slug; if (GONE.includes(slug)) throw Object.assign(new Error('الطلب ده اتلغى في سلة، ماتسلّمهوش.'), { gone: true }); }
    catch (e) { if (e.gone) throw e; console.warn('pickup check', p.ref, e.message); }
    const was = await edit(db, ref, x => (x.open ? { open: false, state: 'done', doneAt: iso(), doneBy: name, doneEmail: who.email, collected: x.paid ? 0 : x.due || 0, tryAt: iso(), closedAt: null } : undefined));
    if (!was) return { ok: true, already: true };
    const s = await closeOnSalla(db, WS, brandId, p, call);
    return { ok: true, closed: s.ok, error: s.error || null };
  }
  if (act === 'missed') { await edit(db, ref, x => (x.open ? { state: 'missed', missedAt: iso(), missedBy: name } : undefined)); return { ok: true }; }
  if (act === 'back' || act === 'drop') {
    if (act === 'drop' && !p.open) throw new Error('الطلب ده اتسلّم خلاص، رجّعه الأول.');
    // حالته في سلة بترجع الأول، ولو سلة رفضت مابنغيّرش حاجة عندنا
    if (p.was && p.id) { call ||= await caller(db, WS, brandId);
      const slug = (await call('get', `orders/${p.id}`)).body?.data?.status?.slug;
      if (slug === 'completed') await setStatus(db, WS, brandId, call, p.id, p.was).catch(e => { throw new Error('سلة مارضيتش ترجّع حالة الطلب، فسيبناه زي ما هو: ' + e.message); }); }
    if (act === 'back') { await ref.update({ open: true, state: 'wait', doneAt: null, doneBy: null, doneEmail: null, collected: 0, closedAt: null, statusError: null, was: null, missedAt: null, missedBy: null }); return { ok: true }; }
    const nref = notesCol(db, WS, brandId).doc(String(p.ref)), prev = (await nref.get()).data()?.text || '';
    // الوقف الأول، عشان السحب التلقائي مايرجّعوش وهو بيتشال
    await nref.set({ text: 'اتشال من تجهيز المحل' + (prev ? ' · ' + prev : ''), hold: true, dropped: true, prev, by: who.email, byName: name, at: iso() });
    await ref.delete();
    return { ok: true, prev };
  }
  throw new Error('أمر مش معروف');
}
