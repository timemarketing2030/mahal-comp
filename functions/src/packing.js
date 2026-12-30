// «تجهيز المحل»: التجميعة (بوليصات + فواتير + إهداءات) بتتبعت من «تجهيز الطلبات» للمجهز في المحل، وهو يعلّم اللي جهزه ويقفلها.
// الحالة جوه مستند التجميعة نفسه (bundles/{id}.pack). اللي دوره هنا بس مابيشوفش أسعار ولا مستني الإصدار، والتجميعات اللي ماتبعتتلوش مش بتتفتح.
import { modRole } from './roles.js';
import { bundleImages } from './item-images.js';
import { slimItems } from './item-options.js';
import { packView } from './pack-view.js';
import { bundleNamer } from './item-names.js';
import { CH_NAME, noLabelYet } from './channel-issue-model.js';
import { bundleId } from './bundles.js';
import { pickupChecks } from './normalize/salla.js';
import { listPickups, pickupView } from './pickup-view.js';
import { attach, attachMade, isFor, jobView, notIn, openJobs } from './factory-model.js';
import { assertHere, backJobs, readyKeyOf, shopFactory } from './factory.js';

export { packView };
export const PACK_MOD = 'packing';
export const PACK_DAYS = 14;
export const SHIPPED_DAYS = 90; // «طلبات مشحونة» بترجع لحد كام يوم
const iso = v => v?.toDate?.()?.toISOString() || (v instanceof Date ? v.toISOString() : v) || null;

// المجهزين في البراند: دور «مجهز» الفعلي بس (مش كل مدير)
export const packersOf = (members, brandId) => (members || []).filter(m => m.brands?.[brandId]?.modules?.[PACK_MOD] === 'packer').map(m => ({ email: String(m.email).toLowerCase(), name: m.name || m.email }));


// اتصدر من لوحة المتجر نفسها ومش في أي تجميعة: «تم التنفيذ» ولسه شركة الشحن ماستلمتوش، ومش استلام من الفرع
export const issuedOutside = (orders, inBundles, since) => (orders || []).filter(o => o.channel === 'salla' && o.rawStatus === 'completed' && !pickupChecks(o.checks) && (o.createdAt || '') >= since && !inBundles.has(String(o.number)));

// التجميعة اللي اتعملت من غير اختيارات العميل (قايمة الطلبات في سلة مابتبعتهاش) بتتكمّل من سلة مرة واحدة وتتحفظ.
// lines = { <رقم الطلب الداخلي>: [سطور order-lines.js] }. طلب سلة ماردّتش عليه بيفضل زي ما هو ويتجرب المرة الجاية.
export const needsLines = b => (b.channel === 'salla' ? (b.orders || []).filter(o => o.id && !o.full).map(o => String(o.id)) : []);
export const fillLines = (orders, lines) => (orders || []).map(o => (o.id && !o.full && lines?.[String(o.id)]?.length ? { ...o, items: slimItems(lines[String(o.id)]), full: true } : o));

export const rowOf = o => ({ ref: String(o.number), id: o.externalId || null, customer: o.customer?.name || '', city: o.customer?.city || '', courier: o.shipping?.provider || '', total: o.total || 0,
  items: slimItems(o.items), gift: !!o.checks?.gift });

export async function outsideOrders(db, WS, brandId, now = Date.now()) {
  const since = new Date(now - 7 * 864e5), B = `${WS}/brands/${brandId}`;
  const [q, bs] = await Promise.all([db.collection(`${B}/orders`).where('channel', '==', 'salla').where('rawStatus', '==', 'completed').get(),
    db.collection(`${B}/bundles`).where('createdAt', '>=', new Date(since.getTime() - 7 * 864e5)).get()]);
  const have = new Set(bs.docs.flatMap(d => (d.data().orders || []).map(o => String(o.ref))));
  return issuedOutside(q.docs.map(d => d.data()), have, since.toISOString()).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
}

// اللي بوليصته لسه ماطلعتش مابيتبعتش: بيستنى في التجميعة المفتوحة، والباقي بيروح.
// بعت التجميعة للمجهز: بتتقفل (أي طلب جديد يبدأ تجميعة جديدة) وبتظهر عنده، وإشعار واحد
export async function sendToPack(db, WS, brandId, id, who, { members, notify, note = '' }) {
  const to = packersOf(members, brandId);
  if (!to.length) throw new Error('مفيش حد بدور «مجهز المحل» في البراند ده. حدّده من الإدارة ← الفريق.');
  const ref = db.doc(`${WS}/brands/${brandId}/bundles/${id}`), at = new Date();
  const { n, channel, left } = await db.runTransaction(async tx => {
    const b = (await tx.get(ref)).data();
    if (!b) throw new Error('التجميعة مش موجودة');
    if (b.pack) throw new Error('التجميعة دي اتبعتت للمجهز قبل كده');
    if (!b.orders?.length) throw new Error('التجميعة فاضية');
    const left = b.orders.filter(o => noLabelYet(b.channel, o)), go = b.orders.filter(o => !left.includes(o));
    if (!go.length) throw new Error(`البوليصة لسه ماطلعتش في سلة (${left.map(o => o.ref).join('، ')})، فالتجميعة ماتبعتتش. راجع عنوان الطلب في سلة وأصدره تاني.`);
    if (left.length) {
      const col = db.collection(`${WS}/brands/${brandId}/bundles`), open = (await tx.get(col.where('status', '==', 'open').where('channel', '==', b.channel))).docs.find(d => d.id !== id);
      if (open) { const have = new Set(open.data().orders.map(o => String(o.ref))); tx.update(open.ref, { orders: [...open.data().orders, ...left.filter(o => !have.has(String(o.ref)))], updatedAt: at }); }
      else { let nid = bundleId(b.channel, at); if (nid === id) nid = bundleId(b.channel, new Date(at.getTime() + 60e3)); tx.set(col.doc(nid), { id: nid, brandId, channel: b.channel, status: 'open', orders: left, createdAt: at, updatedAt: at, by: who.email }); }
    }
    tx.update(ref, { ...(left.length ? { orders: go } : {}), ...(b.status === 'sent' ? {} : { status: 'sent', sentAt: at, sentBy: who.email }),
      pack: { status: 'new', at: at.toISOString(), by: who.email, byName: who.name || who.email, to: to.map(t => t.email), note: String(note).trim().slice(0, 500), ticks: {} } });
    return { n: go.length, channel: b.channel, left: left.map(o => String(o.ref)) };
  });
  await notify(to.map(t => t.email), { type: 'order', key: `pack:${brandId}:${id}`, title: `📦 تجميعة ${CH_NAME[channel] || ''} جديدة للتجهيز (${n} طلب)`, body: note || `من ${who.name || who.email}. البوليصات والفواتير جوه.`, link: `#/${brandId}/packing`, brandId }, { email: who.email, name: who.name || '' })
    .catch(e => console.warn('pack notify', e.message));
  return { ok: true, n, left, to: to.map(t => t.name) };
}

// علامة «جهز» على طلب أو شيلها. آخر طلب اتعلّم = التجميعة اتقفلت لوحدها، ورجوع طلب من «مشحونة» بيفتحها تاني
async function setTick(db, ref, b, r, on) {
  return db.runTransaction(async tx => {
    const p = (await tx.get(ref)).data().pack, was = p.status === 'done', now = new Date().toISOString();
    if (was && on) throw new Error('التجميعة اتقفلت خلاص.');
    const ticks = { ...(p.ticks || {}) };
    // تجميعة اتقفلت وفيها طلبات من غير علامة: دي اتجهزت مع القفل، فماترجعش للقايمة مع الطلب اللي بيترجّع
    if (was) for (const o of b.orders) ticks[String(o.ref)] ||= p.doneAt || now;
    if (on) ticks[r] = now; else delete ticks[r];
    const done = on && b.orders.every(o => ticks[String(o.ref)]);
    tx.update(ref, { 'pack.ticks': ticks, ...(done ? { 'pack.status': 'done', 'pack.doneAt': now, 'pack.doneBy': b.doneBy || '' } : {}), ...(was ? { 'pack.status': 'new', 'pack.doneAt': null, 'pack.doneBy': '', 'pack.reopenedAt': now, 'pack.wasBy': p.doneBy || '' } : {}) });
    return { done, reopened: was };
  });
}

// «رجّعه للتجهيز» من شاشة تجهيز الطلبات، لأي منصة: الطلب بيرجع لقايمة المجهز والمجهز بيتبلّغ. البوليصة والفاتورة وتأكيد الشحن زي ما هم.
// on = التراجع عن الترجيع
export async function repack(db, WS, brandId, id, r, on, who, { notify, clear }) {
  const ref = db.doc(`${WS}/brands/${brandId}/bundles/${id}`), b = (await ref.get()).data(), name = who.name || who.email;
  if (!b?.pack) throw new Error('التجميعة دي ماتبعتتش للمجهز.');
  if (!(b.orders || []).some(o => String(o.ref) === r)) throw new Error('الطلب مش في التجميعة دي');
  if (!on && b.pack.status !== 'done' && !b.pack.ticks?.[r]) return { ok: true, already: true };
  const st = await setTick(db, ref, { ...b, doneBy: b.pack.wasBy || name }, r, on), key = `repack:${brandId}:${id}:${r}`;
  await (on ? clear(key) : notify(b.pack.to || [], { type: 'order', key, title: `↩️ طلب ${CH_NAME[b.channel] || ''} رجع للتجهيز (${r})`, body: `${name} رجّعه من تجهيز الطلبات. التجميعة ${id}.`, link: `#/${brandId}/packing`, brandId }, { email: who.email, name: who.name || '' }))
    .catch(e => console.warn('repack notify', e.message));
  return { ok: true, ...st };
}

export function packingHandlers({ db, WS, HttpsError, notify, clear, files, pickup, members = async () => [] }) {
  const col = brandId => db.collection(`${WS}/brands/${brandId}/bundles`);
  // اللي اتبعت قريب، ومعاه أي تجميعة أقدم رجع منها طلب للتجهيز
  // (jobs: واللي منها طلب لسه في المصنع مهما كانت قديمة)
  const recent = async (brandId, jobs = []) => {
    const cut = new Date(Date.now() - PACK_DAYS * 864e5), [a, b] = await Promise.all([col(brandId).where('sentAt', '>=', cut).get(), col(brandId).where('pack.reopenedAt', '>=', cut.toISOString()).get()]);
    const have = new Set([...a.docs, ...b.docs].map(d => d.id)), old = await Promise.all([...new Set(jobs.map(j => j.bid).filter(x => x && !have.has(x)))].map(x => col(brandId).doc(x).get()));
    return [...new Map([...a.docs, ...b.docs, ...old.filter(d => d.data())].map(d => [d.id, d])).values()];
  };
  return async (auth, data = {}) => {
    const { brandId, action = 'list', id } = data, email = auth?.token?.email?.toLowerCase();
    if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
    if (!brandId) throw new HttpsError('invalid-argument', 'البراند ناقص');
    const me = (await db.doc(`${WS}/members/${email}`).get()).data(), role = modRole(me, brandId, PACK_MOD);
    if (!role) throw new HttpsError('permission-denied', 'مالكش صلاحية على تجهيز المحل.');
    const mine = me.brands?.[brandId]?.modules?.[PACK_MOD] === 'packer';
    // عدّاد «صفحتي»: كام تجميعة لسه مفتوحة وكام طلب لسه من غير علامة. مابيسجّلش «شافها».
    if (action === 'count') {
      const [jobs, made] = await Promise.all([openJobs(db, WS, brandId), backJobs(db, WS, brandId)]), [s, picks] = await Promise.all([recent(brandId, jobs), db.collection(`${WS}/brands/${brandId}/pickups`).where('open', '==', true).get()]);
      const live = s.map(d => ({ ...d.data(), id: d.id })).filter(b => b.pack && b.pack.status !== 'done');
      return { pickups: picks.docs.length, open: live.length, orders: live.reduce((n, b) => n + (b.orders || []).filter(o => !b.pack.ticks?.[String(o.ref)] && !jobs.some(j => isFor(j, b.id, o.ref))).length, 0), factory: jobs.length, factoryReady: live.reduce((n, b) => n + (b.orders || []).filter(o => !b.pack.ticks?.[String(o.ref)] && made.some(j => isFor(j, b.id, o.ref)) && !jobs.some(j => isFor(j, b.id, o.ref))).length, 0) + picks.docs.filter(d => made.some(j => isFor(j, '', d.id)) && !jobs.some(j => isFor(j, '', d.id))).length, fresh: live.filter(b => !b.pack.seenAt).length };
    }
    if (action === 'list') {
      const fac = await shopFactory(db, WS, brandId, members), [s, picks] = await Promise.all([recent(brandId, fac.jobs), listPickups(db, WS, brandId)]);
      const rows = s.filter(d => d.data().pack);
      // «شافها» بتتسجل للمجهز نفسه بس، مش لما مدير يبص على الشاشة
      if (mine) await Promise.all(rows.filter(d => !d.data().pack.seenAt).map(d => d.ref.update({ 'pack.seenAt': new Date().toISOString() })));
      const named = await bundleNamer(db, `${WS}/brands/${brandId}`, rows.map(d => d.data()));
      const { made = [], not = [], ...rest } = fac, all = (l, bid = '') => attachMade(attach(l, fac.jobs, bid), made, bid), pv = picks.map(pickupView), views = rows.map(d => packView(d.id, named(d.data())));
      return { factory: { ...rest, jobs: fac.jobs.map(jobView), not: notIn([...pv, ...views.flatMap(b => b.orders)], not) }, pickups: all(pv), bundles: views.map(b => ({ ...b, orders: all(b.orders, b.id) })).sort((a, b) => String(b.at).localeCompare(String(a.at))) };
    }
    // «طلبات مشحونة»: التجميعات اللي فيها طلب اتجهز على الأقل (الشاشة بتعرض اللي اتجهز منها بس، والبحث هناك)
    if (action === 'shipped') {
      const s = await col(brandId).where('sentAt', '>=', new Date(Date.now() - SHIPPED_DAYS * 864e5)).get();
      const named = await bundleNamer(db, `${WS}/brands/${brandId}`, s.docs.map(d => d.data()));
      return { days: SHIPPED_DAYS, bundles: s.docs.filter(d => { const p = d.data().pack; return p && (p.status === 'done' || Object.keys(p.ticks || {}).length); }).map(d => packView(d.id, named(d.data()))) };
    }
    // استلام من الفرع: مش جوه تجميعة، بيظهر أول ما يوصل
    if (['pickup', 'pickupInvoice', 'pickupImages'].includes(action)) {
      if (action === 'pickupImages') return { images: await bundleImages(db, `${WS}/brands/${brandId}`, { channel: 'salla', orders: await listPickups(db, WS, brandId) }) };
      if (action === 'pickup' && (role === 'viewer' || !['done', 'missed', 'back'].includes(data.act))) throw new HttpsError('permission-denied', role === 'viewer' ? 'للمشاهدة بس.' : 'الحركة دي من تجهيز الطلبات.');
      try { return action === 'pickup' ? await pickup(brandId, data, { email, name: me.name || '' }) : await files.pickupInvoice(brandId, data.ref); } catch (e) { throw new HttpsError('failed-precondition', String(e.message || e)); }
    }
    if (!id || /\//.test(String(id))) throw new HttpsError('invalid-argument', 'التجميعة ناقصة');
    const ref = col(brandId).doc(String(id)), b = (await ref.get()).data();
    if (!b?.pack) throw new HttpsError('not-found', 'التجميعة دي ماتبعتتش للتجهيز.');
    if (['labels', 'invoices', 'gifts'].includes(action)) {
      try { return await files[action](brandId, String(id)); } catch (e) { throw new HttpsError('failed-precondition', String(e.message || e)); }
    }
    // صور المنتجات: المجهز مالوش دور في المنتجات ولا الطلبات، فبتيجي من هنا (الصورة بس)
    // ومعاها محتوى كل منتج (اختيارات العميل)، لو التجميعة لسه ناقصاه
    if (action === 'images') {
      const need = files.lines ? needsLines(b) : [];
      if (need.length) try {
        const lines = await files.lines(brandId, need);
        b.orders = fillLines(b.orders, lines);
        if (Object.keys(lines).length) await db.runTransaction(async tx => { tx.update(ref, { orders: fillLines((await tx.get(ref)).data().orders, lines) }); });
      } catch (e) { console.warn('pack lines', e.message); }
      return { images: await bundleImages(db, `${WS}/brands/${brandId}`, b), items: Object.fromEntries(packView(id, (await bundleNamer(db, `${WS}/brands/${brandId}`, [b]))(b)).orders.map(o => [o.ref, o.items])) };
    }
    if (role === 'viewer') throw new HttpsError('permission-denied', 'للمشاهدة بس.');
    const by = { email, name: me.name || '' };
    // التجميعة خلصت: إشعار التجهيز بيتشال، واللي بعتها يعرف
    const closed = async left => {
      await clear(`pack:${brandId}:${id}`).catch(() => {});
      if (b.pack.by !== email) await notify([b.pack.by], { type: 'order', title: `✅ التجميعة اتجهزت (${b.orders.length} طلب)`, body: `${me.name || email} قفل ${id}.${left.length ? ` من غير علامة «جهز»: ${left.join('، ')}` : ''}`, link: `#/${brandId}/fulfillment`, brandId }, by).catch(e => console.warn('pack done', e.message));
      await db.collection(`${WS}/events`).add({ type: 'fulfillment', brandId, by: email, at: new Date(), text: `جهّز التجميعة ${id}` });
    };
    if (action === 'tick') {
      const r = String(data.ref || '');
      if (!(b.orders || []).some(o => String(o.ref) === r)) throw new HttpsError('invalid-argument', 'الطلب مش في التجميعة دي');
      let st; try { if (data.on) await assertHere(db, WS, brandId, String(id), r); st = await setTick(db, ref, { ...b, doneBy: me.name || email }, r, !!data.on); } catch (e) { throw new HttpsError('failed-precondition', e.message); }
      if (data.on && b.pack.reopenedAt) await clear(readyKeyOf(brandId, String(id), r)).catch(() => {});
      if (st.done) await closed([]);
      if (st.reopened && b.pack.by !== email) await notify([b.pack.by], { type: 'order', title: `↩️ طلب رجع للتجهيز (${r})`, body: `${me.name || email} رجّعه، والتجميعة ${id} اتفتحت تاني.`, link: `#/${brandId}/fulfillment`, brandId }, by).catch(e => console.warn('pack reopen', e.message));
      return { ok: true, ...st };
    }
    if (action === 'done') {
      // اللي لسه في المصنع بيفضل مفتوح: الباقي بيتعلّم «جهز» والتجميعة تفضل عنده لحد ما يرجع
      const jobs = await openJobs(db, WS, brandId), held = (b.orders || []).map(o => String(o.ref)).filter(r => !b.pack.ticks?.[r] && jobs.some(j => isFor(j, String(id), r)));
      const left = await db.runTransaction(async tx => {
        const p = (await tx.get(ref)).data().pack;
        if (p.status === 'done') return null;
        if (held.length) { const now = new Date().toISOString(); tx.update(ref, { 'pack.ticks': { ...Object.fromEntries(b.orders.map(o => String(o.ref)).filter(r => !held.includes(r)).map(r => [r, now])), ...(p.ticks || {}) } }); return []; }
        tx.update(ref, { 'pack.status': 'done', 'pack.doneAt': new Date().toISOString(), 'pack.doneBy': me.name || email });
        return (b.orders || []).map(o => String(o.ref)).filter(r => !p.ticks?.[r]);
      });
      if (!left) return { ok: true, already: true };
      if (held.length) return { ok: true, held };
      await closed(left);
      return { ok: true, left };
    }
    throw new HttpsError('invalid-argument', 'أمر مش معروف');
  };
}
export const packState = b => (b.pack ? { status: b.pack.status, at: iso(b.pack.at), seenAt: b.pack.seenAt || null, doneAt: b.pack.doneAt || null, doneBy: b.pack.doneBy || '', ready: Object.keys(b.pack.ticks || {}).length, ticks: Object.keys(b.pack.ticks || {}) } : null);
