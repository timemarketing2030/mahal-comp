// شاشة المخزون (قسم stock): «نفدت الكمية» والزيادة والتقليل. أي تغيير بينزل على المتجر الأساسي الأول، وبعده الكتالوج وباقي منصات البراند.
// الكمية بتتقرا من المتجر نفسه لحظة التغيير (مش من آخر سحب)، وبعد الكتابة بنقراها تاني ونتأكد إنها اتغيرت.
// الحركات: m/stock/moves (السيرفر بس). المنتج المفتوح اللي اتعلّم «نفد»: كميات باقي المنصات قبلها في m/stock/out/<رقم> عشان ترجع زي ما كانت.
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import * as P from './products.js';
import { loadSettings, chOpts, channelOf, senderFor, pullChannel } from './products-sync.js';
import { modRole } from './roles.js';
import { homeChannel, otherChannels, findItem, onChannel, channelQty, nextQty, deskRows, cleanIdea, ideaRequest, ideaRows, lowList, lowNews, cleanPrice, samePrice, priceRows } from './stock-model.js';
import { getStorage } from 'firebase-admin/storage';
import { randomUUID } from 'node:crypto';
import { makeNotifier } from './notify.js';
import { newRequest, loadCfg } from './journey-fn.js';

const WS = 'workspaces/mahal';
const amt = v => +(v && typeof v === 'object' ? v.amount : v) || 0;

// المتجر الأساسي: يقرا الكمية الحالية، يغيّرها، ويتأكد. base: كمية المخزون العام لو شغّال (غير كده الحالية على المتجر)
export async function changeHome(type, send, { ref, vid = null, mode, n, base = null }) {
  const raw = await send.get(ref);
  if (raw?.id == null) throw new Error('المنتج مش راجع من المتجر دلوقتي. جرّب تاني.');
  if (type === 'woocommerce') return changeWoo(send, raw, { mode, n, base });
  const skus = raw.skus || [], v = vid ? skus.find(x => String(x.id) === String(vid)) : null;
  if (vid && !v) throw new Error('المقاس ده مش موجود على المتجر. حدّث القايمة.');
  const read = p => { const x = vid ? (p.skus || []).find(k => String(k.id) === String(vid)) || {} : p; return x.unlimited_quantity ? null : +(vid ? x.stock_quantity : x.quantity) || 0; };
  const cur = read(raw);
  // منتج مفتوح أو ليه مقاسات: «نفد/رجع متوفر» حالة المنتج نفسه، من غير ما نلمس الكميات
  if (mode === 'back' || (mode === 'out' && !vid && (skus.length || (raw.unlimited_quantity && base == null)))) {
    if (raw.status === 'hidden') throw new Error('المنتج مخفي من المتجر أصلًا.');
    const to = mode === 'back' ? 'sale' : 'out';
    if (raw.status !== to) await send.status(ref, to);
    const after = await send.get(ref);
    if (after.status !== to) throw new Error(mode === 'back' ? 'المتجر مارجّعش المنتج متوفر (ممكن كميته صفر). اكتب الكمية من «المخزون».' : 'المتجر ماغيّرش حالة المنتج. جرّب تاني.');
    return { from: cur, to: mode === 'back' ? read(after) : 0, state: to, raw: after };
  }
  if (!vid && skus.length) throw new Error('المنتج ليه مقاسات. غيّر كمية المقاس نفسه.');
  // كمية لا نهائية: المتجر مابيعدّش المنتج ده وبيفضل متاح
  if (mode === 'open') {
    const put = extra => v ? send.variant(ref, { id: String(vid) }, { unlimited_quantity: true, ...extra }) : send('update', ref, { unlimited_quantity: true, ...extra });
    const x = v || raw, keep = { price: amt(x.regular_price) || amt(x.price), sale_price: amt(x.sale_price) };
    await put({}).catch(e => { if (!/ 422/.test(e.message)) throw e; return put(v ? { sku: v.sku || undefined, ...keep } : { name: raw.name, ...keep }); });
    let after = await send.get(ref);
    if (after.status === 'out') { await send.status(ref, 'sale'); after = await send.get(ref); }
    if (read(after) !== null) throw new Error('المتجر ماخلّاش الكمية لا نهائية. جرّب تاني أو غيّرها من لوحة المتجر.');
    return { from: cur, to: null, raw: after };
  }
  const from = base ?? cur, to = nextQty(from, { mode, n });
  // الكمية بس. لو سلة طلبت باقي الحقول بنبعت قيمها الحالية زي ما هي
  const x = v || raw, keep = { price: amt(x.regular_price) || amt(x.price), sale_price: amt(x.sale_price) };
  const put = extra => v ? send.variant(ref, { id: String(vid) }, { stock_quantity: to, unlimited_quantity: false, ...extra }) : send('update', ref, { quantity: to, unlimited_quantity: false, ...extra });
  await put({}).catch(e => { if (!/ 422/.test(e.message)) throw e; return put(v ? { sku: v.sku || undefined, ...keep, cost_price: amt(v.cost_price) || undefined } : { name: raw.name, ...keep }); });
  let after = await send.get(ref);
  if (to > 0 && after.status === 'out') { await send.status(ref, 'sale'); after = await send.get(ref); }
  if (read(after) !== to) throw new Error(`المتجر ماثبّتش الكمية (المكتوب عليه ${read(after) ?? 'مفتوح'}). حدّث القايمة وجرّب تاني.`);
  return { from, to, raw: after };
}
async function changeWoo(send, raw, { mode, n, base }) {
  if (raw.type === 'variable') throw new Error('المنتج ده ليه مقاسات على ووكومرس، فكميته بتتغير من ووكومرس نفسه.');
  const cur = raw.manage_stock ? +raw.stock_quantity || 0 : null;
  if (mode === 'open') return { from: cur, to: null, raw: await send('update', raw.id, { manage_stock: false, stock_status: 'instock' }) };
  if (mode === 'back' || (mode === 'out' && cur == null && base == null)) {
    const after = await send('update', raw.id, { stock_status: mode === 'back' ? 'instock' : 'outofstock' });
    return { from: cur, to: mode === 'back' ? cur : 0, state: mode === 'back' ? 'sale' : 'out', raw: after };
  }
  const from = base ?? cur, to = nextQty(from, { mode, n });
  const after = await send('update', raw.id, { manage_stock: true, stock_quantity: to });
  if ((+after.stock_quantity || 0) !== to) throw new Error('ووكومرس ماثبّتش الكمية. جرّب تاني.');
  return { from, to, raw: after };
}

const io = { channelOf, senderFor }; // الاختبارات بتبدّلهم
export async function changeStock(db, ws, brandId, req, who, deps = io) {
  const { ref, vid = null, mode, n } = req, B = `${ws}/brands/${brandId}`;
  const [brandSnap, settings, itemsSnap, remSnap] = await Promise.all([db.doc(B).get(), loadSettings(db, B), db.collection(`${B}/m/products/items`).get(), db.collection(`${B}/m/products/remote`).get()]);
  const brand = brandSnap.data(), home = homeChannel(brand, settings);
  if (!home) throw new Error('مفيش متجر أساسي (سلة أو ووكومرس) متربط بالبراند ده.');
  const items = itemsSnap.docs.map(d => ({ id: d.id, ...d.data() })), remotes = remSnap.docs.map(d => d.data()), of = t => remotes.filter(r => r.channel === t);
  const remote = of(home).find(r => String(r.ref) === String(ref));
  if (!remote) throw new Error('المنتج مش في القايمة. حدّثها وجرّب تاني.');
  const variant = vid ? (remote.variants || []).find(v => String(v.id) === String(vid)) || null : null;
  if (vid && !variant) throw new Error('المقاس مش في القايمة. حدّثها وجرّب تاني.');
  const item = findItem(items, remote, home, variant), sku = variant ? variant.sku : remote.sku;
  const pooled = !!settings.stock?.shared && item && P.toNum(item.qty) != null;

  const conn = async type => { const { s } = await deps.channelOf(db, ws, brand, type); const opts = chOpts(settings, type, s); if (type === 'noon') opts._remote = new Map(of('noon').map(r => [String(r.ref), r])); return { opts, send: await deps.senderFor(type, s, opts) }; };
  const save = async (type, d) => { const { cost, ...rest } = d; await db.doc(`${B}/m/products/remote/${type}_${d.ref}`).set({ ...rest, pulledAt: new Date().toISOString() }); };

  // 1) المتجر الأساسي: لو وقع، مفيش حاجة بتتغير
  const h = await conn(home);
  const r = await changeHome(home, h.send, { ref, vid, mode, n, base: pooled ? P.toNum(item.qty) : null });
  const now = P.fromChannel[home](r.raw, h.opts);
  await save(home, now);

  // 2) الكتالوج. المنتج المفتوح اللي اتعلّم «نفد» بيفضل مفتوح في الكتالوج (الحالة هي اللي اتغيرت)
  if (item && !r.state) await db.doc(`${B}/m/products/items/${item.id}`).update({ qty: pooled && r.to != null ? FieldValue.increment(r.to - r.from) : r.to, stockAt: new Date().toISOString() });

  // 3) باقي المنصات: أي منصة تقع بترجع باسمها ومابتوقفش الباقي
  const memo = db.doc(`${B}/m/stock/out/${home}_${ref}`), old = r.state === 'sale' ? (await memo.get()).data()?.prev || {} : {};
  // المنتج اللي ليه مقاسات: «نفد» بيقفل كل مقاس على باقي المنصات، و«رجع» بيرجّع كميته
  const targets = [[item, sku], ...(r.state && !vid ? (remote.variants || []).map(v => [findItem(items, remote, home, v), v.sku]) : [])];
  const prev = {}, others = [], done = new Set();
  for (const type of mode === 'open' ? [] : otherChannels(brand, settings)) { // «لا نهائي» على المتجر الأساسي بس: باقي المنصات لازم ليها عدد
    let c = null;
    for (const [it, s] of targets) {
      const x = onChannel(it, s, of(type), type), key = x && `${type}:${x.ref}`;
      if (!x || done.has(key)) continue;
      done.add(key);
      if (r.state === 'out') prev[key] = x.qty ?? null;
      const store = ['salla', 'woocommerce'].includes(type);
      if (r.state === 'sale' && !(old[key] > 0) && !(store && old[key] === null)) continue; // مانعرفش كميته قبل كده: بتفضل زي ما هي
      try {
        c ||= await conn(type);
        const q = r.state === 'sale' ? old[key] : channelQty(it, r.to, type, c.opts);
        let d;
        if (store) d = P.fromChannel[type]((await changeHome(type, c.send, { ref: x.ref, mode: q == null ? 'back' : q > 0 ? 'set' : 'out', n: q })).raw, c.opts);
        else { const res = await c.send('update', x.ref, { quantity: q }); d = res?._unified || P.fromChannel[type](res, c.opts); }
        await save(type, store ? d : { ...x, ...d, ref: x.ref, qty: q, status: q <= 0 && d.status !== 'hidden' ? 'out' : d.status === 'out' ? 'live' : d.status });
        others.push({ type, ok: true, qty: q });
      } catch (e) { others.push({ type, ok: false, error: e.message }); }
    }
  }
  if (r.state === 'out') { if (!(await memo.get()).exists) await memo.set({ prev, at: new Date().toISOString() }); }
  else if (!vid) await memo.delete();

  const name = remote.name + (variant?.name ? ` · ${variant.name}` : '');
  const move = { at: new Date().toISOString(), by: who.email, byName: who.name, ref: String(ref), vid, name, act: mode, from: r.from, to: r.to, state: r.state || null, others };
  await db.collection(`${B}/m/stock/moves`).add(move);
  await db.collection(`${ws}/events`).add({ type: 'stock', text: `${name}: ${mode === 'out' ? 'نفدت الكمية' : mode === 'back' ? 'رجع متوفر' : `المخزون ${r.from ?? 'مفتوح'} ← ${r.to ?? 'لا نهائي'}`}`, brandId, by: who.email, byName: who.name, at: new Date(), result: others });
  return { from: r.from, to: r.to, state: r.state || null, others };
}

// اقتراح منتج: m/stock/ideas. المسؤول يقترح (اسم أو صورة، والسعر اختياري)، ومدير القسم يعتمده فيدخل طلب في رحلة المنتج بنفس كتابة الطلب العادي.
const BUCKET = 'ajdad-products.firebasestorage.app';
async function ideas(db, brandId, brand, role, who, a) {
  const B = `${WS}/brands/${brandId}`, col = db.collection(`${B}/m/stock/ideas`), now = () => new Date().toISOString();
  const notify = (to, title, body) => makeNotifier(db, WS)(to, { type: 'stock', title, body, link: `#/${brandId}/stock`, brandId }, who).catch(e => console.warn('idea notify', e.message));
  if (a.action === 'ideas') return { ideas: ideaRows((await col.orderBy('at', 'desc').limit(60).get()).docs.map(d => ({ id: d.id, ...d.data() })), role, who.email) };
  if (a.action === 'ideaNew') {
    if (!['keeper', 'manager'].includes(role)) throw new HttpsError('permission-denied', 'الاقتراح لمسؤول المخزون.');
    const x = cleanIdea(a), ref = col.doc();
    let image = null;
    if (x.image) {
      const [, ext, data] = x.image.match(/^data:image\/(\w+);base64,(.+)$/), path = `stock-ideas/${brandId}/${ref.id}.${ext === 'jpeg' ? 'jpg' : ext}`, token = randomUUID();
      await getStorage().bucket(BUCKET).file(path).save(Buffer.from(data, 'base64'), { resumable: false, contentType: `image/${ext}`, metadata: { metadata: { firebaseStorageDownloadTokens: token, by: who.email } } });
      image = `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(path)}?alt=media&token=${token}`;
    }
    await ref.set({ name: x.name, notes: x.notes, price: x.price, image, by: who.email, byName: who.name, at: now(), status: 'new' });
    // للي يعتمد: مدير النظام ومدير البراند ومدير القسم (المالك لوحته مختصرة، مابيتبعتلوش)
    const to = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }))
      .filter(m => !m.disabled && m.email !== who.email && (m.isAdmin || (!m.isOwner && modRole(m, brandId, 'stock') === 'manager'))).map(m => m.email);
    await notify(to, `💡 اقتراح منتج من ${who.name}`, `${x.name || 'صورة منتج'}${x.price != null ? ` · ${x.price}` : ''}. اعتمده عشان يدخل رحلة المنتج.`);
    return { ok: true, id: ref.id };
  }
  if (a.action === 'ideaDecide') {
    if (role !== 'manager') throw new HttpsError('permission-denied', 'الاعتماد لمدير القسم.');
    if (!/^[\w-]{1,40}$/.test(String(a.id || ''))) throw new HttpsError('invalid-argument', 'اقتراح مش معروف.');
    const ref = col.doc(a.id), ok = a.ok === true;
    if (ok && brand?.modules?.products?.enabled !== true) throw new Error('رحلة المنتج مش مفعّلة للبراند ده.');
    // حجز الاقتراح الأول عشان مايتعملش طلبين لو اتنين داسوا مع بعض
    const idea = await db.runTransaction(async tx => {
      const d = (await tx.get(ref)).data();
      if (!d) throw new HttpsError('not-found', 'الاقتراح مش موجود.');
      if (d.status !== 'new') throw new HttpsError('failed-precondition', 'الاقتراح ده اتاخد فيه قرار قبل كده.');
      tx.update(ref, ok ? { status: 'approving' } : { status: 'rejected', reason: String(a.reason || '').trim().slice(0, 300), decidedBy: who.email, decidedByName: who.name, decidedAt: now() });
      return d;
    });
    if (!ok) { await notify([idea.by], '💡 اقتراحك ماتعتمدش', `${idea.name || 'صورة منتج'}${a.reason ? ` · ${String(a.reason).trim().slice(0, 200)}` : ''}`); return { ok: true }; }
    try {
      const code = await newRequest(db, brandId, await loadCfg(brandId), who, ideaRequest(idea), { image: idea.image || null, idea: { id: a.id, by: idea.by, byName: idea.byName, price: idea.price ?? null } });
      await ref.update({ status: 'approved', reqCode: code, decidedBy: who.email, decidedByName: who.name, decidedAt: now() });
      await notify([idea.by], '✅ اقتراحك اتعتمد', `${idea.name || 'صورة منتج'} دخل رحلة المنتج (${code}).`);
      return { ok: true, code };
    } catch (e) { await ref.update({ status: 'new' }); throw e; }
  }
  throw new HttpsError('invalid-argument', 'الطلب ناقص.');
}

// السعر على المتجر الأساسي: يكتب، يقرا تاني، ويتأكد. to شامل الضريبة؛ المتجر اللي بيخزن من غير ضريبة بنقسم على taxPct
export async function changePrice(type, send, opts, ref, to) {
  const raw = await send.get(ref);
  if (raw?.id == null) throw new Error('المنتج مش راجع من المتجر دلوقتي. جرّب تاني.');
  const net = n => n == null ? null : Math.round(n / (1 + (opts.taxPct || 0) / 100) * 100) / 100;
  const after0 = type === 'woocommerce'
    ? await send('update', raw.id, { regular_price: String(net(to.price)), sale_price: to.sale != null ? String(net(to.sale)) : '' })
    : await send('update', ref, { name: raw.name, price: net(to.price), sale_price: net(to.sale) ?? 0 });
  const after = type === 'woocommerce' && after0?.id != null ? after0 : await send.get(ref), now = P.fromChannel[type](after, opts);
  if (!samePrice({ price: now.price, sale: now.salePrice }, to)) throw new Error(`المتجر ماثبّتش السعر (المكتوب عليه ${now.price}${now.salePrice != null ? ` وبعد الخصم ${now.salePrice}` : ''}). راجعه من لوحة المتجر.`);
  return now;
}

// طلبات تعديل السعر: m/stock/prices. للمنتج اللي من غير مقاسات. الاعتماد بيغيّر السعر على المتجر الأساسي والكتالوج (باقي المنصات لأ).
async function prices(db, brandId, brand, role, who, a, deps = io) {
  const B = `${WS}/brands/${brandId}`, col = db.collection(`${B}/m/stock/prices`), now = () => new Date().toISOString();
  const notify = (to, title, body) => makeNotifier(db, WS)(to, { type: 'stock', title, body, link: `#/${brandId}/stock`, brandId }, who).catch(e => console.warn('price notify', e.message));
  const show = p => p.sale != null ? `${p.price} وبعد الخصم ${p.sale}` : `${p.price}`;
  if (a.action === 'prices') return { prices: priceRows((await col.orderBy('at', 'desc').limit(60).get()).docs.map(d => ({ id: d.id, ...d.data() })), role, who.email) };
  const settings = await loadSettings(db, B), home = homeChannel(brand, settings);
  if (!home) throw new Error('مفيش متجر أساسي متربط بالبراند ده.');
  if (a.action === 'priceNew') {
    if (!['keeper', 'manager'].includes(role)) throw new HttpsError('permission-denied', 'طلب تعديل السعر لمسؤول المخزون.');
    if (!/^\d{1,20}$/.test(String(a.ref || ''))) throw new HttpsError('invalid-argument', 'الطلب ناقص.');
    const to = cleanPrice(a), r = (await db.doc(`${B}/m/products/remote/${home}_${a.ref}`).get()).data();
    if (!r || r.status === 'hidden') throw new Error('المنتج مش في القايمة. حدّثها وجرّب تاني.');
    if (r.variable || r.variants?.length) throw new Error('المنتج ده ليه مقاسات، وسعر كل مقاس بيتعدّل من لوحة المتجر.');
    const from = { price: r.price ?? null, sale: r.salePrice ?? null };
    if (samePrice(from, to)) throw new Error('ده نفس السعر الحالي.');
    if ((await col.where('ref', '==', String(a.ref)).where('status', '==', 'new').limit(1).get()).size) throw new Error('فيه طلب تعديل سعر للمنتج ده مستني الاعتماد.');
    const doc = col.doc();
    await doc.set({ ref: String(a.ref), name: r.name || '', image: r.images?.[0] || null, from, to: { price: to.price, sale: to.sale }, notes: to.notes, by: who.email, byName: who.name, at: now(), status: 'new' });
    const admins = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }))
      .filter(m => !m.disabled && m.email !== who.email && (m.isAdmin || (!m.isOwner && modRole(m, brandId, 'stock') === 'manager'))).map(m => m.email);
    await notify(admins, `🏷️ طلب تعديل سعر من ${who.name}`, `${r.name}: ${show(from)} ← ${show(to)}${to.notes ? ` · ${to.notes}` : ''}`);
    return { ok: true, id: doc.id };
  }
  if (a.action === 'priceDecide') {
    if (role !== 'manager') throw new HttpsError('permission-denied', 'الاعتماد لمدير القسم.');
    if (!/^[\w-]{1,40}$/.test(String(a.id || ''))) throw new HttpsError('invalid-argument', 'طلب مش معروف.');
    const ref = col.doc(a.id), ok = a.ok === true, reason = String(a.reason || '').trim().slice(0, 300);
    const x = await db.runTransaction(async tx => {
      const d = (await tx.get(ref)).data();
      if (!d) throw new HttpsError('not-found', 'الطلب مش موجود.');
      if (d.status !== 'new') throw new HttpsError('failed-precondition', 'الطلب ده اتاخد فيه قرار قبل كده.');
      tx.update(ref, ok ? { status: 'approving' } : { status: 'rejected', reason, decidedBy: who.email, decidedByName: who.name, decidedAt: now() });
      return d;
    });
    if (!ok) { await notify([x.by], '🏷️ طلب تعديل السعر ماتعتمدش', `${x.name}${reason ? ` · ${reason}` : ''}`); return { ok: true }; }
    try {
      const { s } = await deps.channelOf(db, WS, brand, home), opts = chOpts(settings, home, s), send = await deps.senderFor(home, s, opts);
      const d = await changePrice(home, send, opts, x.ref, x.to), { cost, ...rest } = d;
      await db.doc(`${B}/m/products/remote/${home}_${x.ref}`).set({ ...rest, pulledAt: now() });
      // الكتالوج هو الأصل: لو المنتج مربوط بيه لازم ياخد السعر الجديد، وإلا أول رفع يرجّع القديم
      const item = findItem((await db.collection(`${B}/m/products/items`).get()).docs.map(i => ({ id: i.id, ...i.data() })), d, home);
      if (item) await db.doc(`${B}/m/products/items/${item.id}`).update({ price: x.to.price, salePrice: x.to.sale ?? null });
      await ref.update({ status: 'approved', decidedBy: who.email, decidedByName: who.name, decidedAt: now() });
      await db.collection(`${WS}/events`).add({ type: 'stock', text: `${x.name}: السعر ${show(x.from)} ← ${show(x.to)} (طلب ${x.byName})`, brandId, by: who.email, byName: who.name, at: new Date() });
      await notify([x.by], '✅ السعر اتعدّل', `${x.name}: بقى ${show(x.to)}`);
      return { ok: true };
    } catch (e) { await ref.update({ status: 'new' }); throw e; }
  }
  throw new HttpsError('invalid-argument', 'الطلب ناقص.');
}
export const priceDesk = prices; // للاختبارات

// بعد كل سحب من المتجر الأساسي: اللي دخل «قرب يخلص» من آخر مرة ← إشعار واحد لمسؤول المخزون ومدير القسم ومدير النظام. البصمة في m/stock/config/low.
export async function alertLow(db, ws, brandId) {
  const B = `${ws}/brands/${brandId}`, memo = db.doc(`${B}/m/stock/config/low`);
  const [bs, settings, items, remotes, prev] = await Promise.all([db.doc(B).get(), loadSettings(db, B), db.collection(`${B}/m/products/items`).get(), db.collection(`${B}/m/products/remote`).get(), memo.get()]);
  const brand = bs.data();
  if (brand?.modules?.stock?.enabled !== true) return { sent: 0 };
  const docs = x => x.docs.map(d => ({ id: d.id, ...d.data() }));
  const list = lowList(deskRows({ brand, settings, items: docs(items), remotes: docs(remotes) }).rows), news = lowNews(prev.data()?.keys, list);
  await memo.set({ keys: list.map(x => x.key).slice(0, 2000), at: new Date().toISOString(), count: list.length });
  if (!news) return { sent: 0, total: list.length };
  const to = (await db.collection(`${ws}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }))
    .filter(m => !m.disabled && (m.isAdmin || (!m.isOwner && ['keeper', 'manager'].includes(modRole(m, brandId, 'stock'))))).map(m => m.email);
  if (to.length) await makeNotifier(db, ws)(to, { type: 'stock', title: news.title, body: news.body.slice(0, 400), link: `#/${brandId}/stock`, brandId }, { email: 'system', name: 'المخزون' });
  return { sent: to.length, fresh: news.fresh.length, total: list.length };
}

// منتجات المتجر الأساسي بأقسامها، زي ما الشاشة بتعرضها (وطلبات المصنع بتقرا منها)
export async function deskOf(db, ws, brandId, brand, settings) {
  const B = `${ws}/brands/${brandId}`; brand ||= (await db.doc(B).get()).data(); settings ||= await loadSettings(db, B);
  const home = homeChannel(brand, settings); if (!home) return { home: null, others: [], rows: [], cats: [] };
  const [items, remotes, tree] = await Promise.all([db.collection(`${B}/m/products/items`).get(), db.collection(`${B}/m/products/remote`).get(), db.doc(`${B}/m/products/config/cats_${home}`).get()]), docs = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
  return deskRows({ brand, settings, items: docs(items), remotes: docs(remotes), tree: tree.data()?.list || [] });
}
const FRESH = 2 * 60e3;
export const stockDesk = onCall({ region: 'europe-west1', timeoutSeconds: 300, memory: '512MiB' }, async req => {
  const db = getFirestore('mahal'), { brandId, action = 'list' } = req.data || {};
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  if (!/^[\w-]{1,60}$/.test(brandId || '')) throw new HttpsError('invalid-argument', 'براند مش معروف.');
  const B = `${WS}/brands/${brandId}`;
  const [m, b] = (await Promise.all([db.doc(`${WS}/members/${email}`).get(), db.doc(B).get()])).map(x => x.data());
  const role = m && !m.disabled ? modRole(m, brandId, 'stock') : null;
  if (!role || b?.modules?.stock?.enabled !== true) throw new HttpsError('permission-denied', 'مالكش صلاحية على مخزون البراند ده.');
  try {
    if (action === 'change') {
      if (!['keeper', 'manager'].includes(role)) throw new HttpsError('permission-denied', 'تغيير المخزون لمسؤول المخزون بس.');
      const { ref, vid, mode, n } = req.data;
      if (!/^\d{1,20}$/.test(String(ref || '')) || (vid && !/^\d{1,20}$/.test(String(vid))) || !['add', 'set', 'out', 'back', 'open'].includes(mode)) throw new HttpsError('invalid-argument', 'الطلب ناقص.');
      return await changeStock(db, WS, brandId, { ref: String(ref), vid: vid ? String(vid) : null, mode, n }, { email, name: m.name || email });
    }
    if (action.startsWith('price')) return await prices(db, brandId, b, role, { email, name: m.name || email }, req.data);
    if (action.startsWith('idea')) return await ideas(db, brandId, b, role, { email, name: m.name || email }, req.data);
    if (action === 'moves') {
      if (role !== 'manager') throw new HttpsError('permission-denied', 'السجل لمدير القسم.');
      return { moves: (await db.collection(`${B}/m/stock/moves`).orderBy('at', 'desc').limit(40).get()).docs.map(d => d.data()) };
    }
    if (action === 'homeCat') {
      if (role !== 'manager') throw new HttpsError('permission-denied', 'القسم الافتراضي لمدير القسم.');
      const cat = String(req.data.cat || '').slice(0, 120);
      await db.doc(`${B}/m/stock/config/view`).set({ homeCat: cat || null, by: email, at: new Date().toISOString() }, { merge: true });
      return { ok: true, homeCat: cat || null };
    }
    const settings = await loadSettings(db, B), home = homeChannel(b, settings);
    if (!home) return { home: null, others: [], rows: [], cats: [] };
    const pullAt = async () => (await db.doc(`${B}/m/products/config/pull_${home}`).get()).data()?.at || null;
    let at = await pullAt();
    if (action === 'refresh' && !(at && Date.now() - Date.parse(at) < FRESH)) { await pullChannel(db, WS, brandId, home); at = await pullAt(); await alertLow(db, WS, brandId).catch(e => console.warn('alertLow', brandId, e.message)); }
    const [desk, view] = await Promise.all([deskOf(db, WS, brandId, b, settings), db.doc(`${B}/m/stock/config/view`).get().then(x => x.data() || {})]);
    return { ...desk, homeCat: view.homeCat || null, at };
  } catch (e) { if (e instanceof HttpsError) throw e; throw new HttpsError('failed-precondition', e.message); }
});
