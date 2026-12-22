// وصلة التجهيز (سلة + اللوحة القديمة) لكل براند: الحالة والإعدادات اللي مدير النظام بيشوفها في «الإدارة»، وحارس المفتاح.
// الأسرار بتتكتب هنا ومابترجعش أبدًا للمتصفح: بنرجّع «متسجّل ولا لأ» بس.
import { boardConfig, boardCall, saveSnapshot } from './fulfillment.js';
import { FORWARD_URL, healthRef, stalled } from './salla-live.js';
import { tokenState, tokenAction, renewToken } from './salla-token.js';

export const legacyOn = brand => brand?.modules?.fulfillment?.legacyBoard !== false;
export const notesCol = (db, WS, brandId) => db.collection(`${WS}/brands/${brandId}/m/fulfillment/notes`);
export const forwardRef = (db, WS, brandId) => db.doc(`${WS}/secrets/_salla_forward_${brandId}`);
export const appRef = (db, WS, brandId) => db.doc(`${WS}/secrets/_salla_app_${brandId}`);
const sallaChannel = brand => (brand?.channels || []).find(c => c.type === 'salla' && c.status === 'live' && c.secretKey);
const iso = ms => (ms ? new Date(ms).toISOString() : null);
export const isOpenBundle = b => !/اتبعت/.test(String(b?.['الحالة'] || ''));

export async function linkStatus(db, WS, brandId, hooksUrl) {
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data(), ch = sallaChannel(brand);
  const [board, sec, app, fwd, health] = await Promise.all([boardConfig(db, WS, brandId), ch ? db.doc(`${WS}/secrets/${ch.secretKey}`).get().then(d => d.data()) : null,
    appRef(db, WS, brandId).get().then(d => d.data()), forwardRef(db, WS, brandId).get().then(d => d.data()), healthRef(db, WS, brandId).get().then(d => d.data())]);
  const token = ch ? await tokenState(sec, app).catch(() => null) : null;
  const open = board?.url && legacyOn(brand) ? (await db.collection(`${WS}/brands/${brandId}/m/fulfillment/bundles`).get()).docs.map(d => d.data()).filter(isOpenBundle).map(b => String(b['رقم التجميعة'] || '')) : [];
  return { hookUrl: `${hooksUrl}/salla/${brandId}`, salla: !!ch,
    token: token ? { ...token, expires: iso(token.expires) } : null,
    app: !!(app?.clientId && app?.clientSecret), webhookSecret: !!sec?.webhookSecret,
    forward: !!fwd?.url, forwardAt: health?.forwardAt || null, forwardError: health?.forwardError || null,
    okAt: health?.okAt || null, hookAt: health?.hookAt || null, hookRejectedAt: health?.hookRejectedAt || null, failSince: health?.failSince || null, error: health?.error || null,
    board: { linked: !!board?.url, on: legacyOn(brand), openBundles: open } };
}

export async function saveLink(db, WS, brandId, f = {}, by) {
  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data(), ch = sallaChannel(brand);
  const v = k => String(f[k] ?? '').trim(), at = new Date();
  if (v('webhookSecret')) {
    if (!ch) throw new Error('اربط سلة بالبراند الأول.');
    await db.doc(`${WS}/secrets/${ch.secretKey}`).set({ webhookSecret: v('webhookSecret') }, { merge: true });
    return 'سر تنبيهات سلة';
  }
  if (v('clientId') || v('clientSecret')) {
    if (!v('clientId') || !v('clientSecret')) throw new Error('اكتب Client ID و Client Secret مع بعض.');
    await appRef(db, WS, brandId).set({ clientId: v('clientId'), clientSecret: v('clientSecret'), by, at });
    return 'بيانات تطبيق سلة (التجديد التلقائي)';
  }
  if (v('forwardUrl')) {
    if (!FORWARD_URL.test(v('forwardUrl'))) throw new Error('الرابط لازم يكون رابط سكريبت جوجل بينتهي بـ /exec (وممكن بعده ?wh=…).');
    await forwardRef(db, WS, brandId).set({ url: v('forwardUrl'), by, at });
    return 'رابط نسخة التنبيه للوحة القديمة';
  }
  throw new Error('مفيش حاجة مكتوبة.');
}

// قفل اللوحة القديمة للبراند: المنصة بتبطّل تقراها خالص. ملاحظات الطلبات اللي لسه مستنية بتتنقل كـ«موقوف»
// عشان طلب كان مستني قرار هناك مايتصدرش بالغلط، وأي حد في التجهيز يقدر يفكّه.
export async function setLegacy(db, WS, brandId, on, by) {
  const bref = db.doc(`${WS}/brands/${brandId}`);
  let moved = 0;
  if (!on) {
    const cfg = await boardConfig(db, WS, brandId);
    if (cfg?.url) { // آخر نسخة من اللوحة. لو مابتردّش بنكمّل بآخر نسخة عندنا
      try { await saveSnapshot(db, WS, brandId, await boardCall(cfg, { role: 'manager', name: 'المنصة' }, 'getData', [], 30000)); } catch (e) { console.warn('last snapshot', e.message); }
      const open = (await bref.collection('orders').where('channel', '==', 'salla').where('rawStatus', 'in', ['under_review', 'in_progress']).get()).docs.map(d => String(d.data().number));
      for (const ref of open) {
        const text = String((await db.doc(`${WS}/brands/${brandId}/m/fulfillment/orders/${ref}`).get()).data()?.['ملاحظات'] || '').trim();
        const nref = notesCol(db, WS, brandId).doc(ref);
        if (!text || (await nref.get()).exists) continue;
        await nref.set({ text: text.slice(0, 500), hold: true, by, byName: 'من اللوحة القديمة', at: new Date().toISOString() }); moved++;
      }
    }
  }
  await bref.update({ 'modules.fulfillment.legacyBoard': !!on });
  return { moved };
}

// كل ربع ساعة: يجدّد المفتاح لو المنصة صاحبته، أو ينبّه مدير النظام قبل ما يخلص، وينبّه لو القراية من سلة واقفة من نص ساعة.
// التنبيه مرة كل يوم للمفتاح ومرة واحدة لكل وقفة، وبيتشال من الجرس لوحده لما الموضوع يتحل.
export async function sallaGuard(db, WS, { notify, clear, sharedDb, now = Date.now() }) {
  const out = []; let admins = null;
  const toAdmins = async p => { admins ??= (await db.collection(`${WS}/members`).get()).docs.filter(d => d.data().isAdmin).map(d => d.id); return notify(admins, p, { email: 'system', name: 'وصلة سلة' }); };
  for (const b of (await db.collection(`${WS}/brands`).get()).docs) {
    const brand = b.data(), ch = !brand.archived && sallaChannel(brand);
    if (!ch) continue;
    try {
      const href = healthRef(db, WS, b.id), h = (await href.get()).data() || {}, link = `#/${b.id}/admin`, patch = {};
      const sref = db.doc(`${WS}/secrets/${ch.secretKey}`), app = (await appRef(db, WS, b.id).get()).data();
      let st = await tokenState((await sref.get()).data(), app, sharedDb), act = tokenAction(st, now), why = st?.failed || '';
      if (act === 'renew') {
        const r = await renewToken(db, sref, app, { sharedDb, now });
        if (r.ok) { act = 'none'; st = { ...st, expires: r.expires }; } else if (!r.skipped) { act = 'warn'; why = r.error; }
      }
      const key = `salla-token:${b.id}`, day = new Date(now + 3 * 36e5).toISOString().slice(0, 10);
      if (iso(st?.expires) !== (h.expires || null)) patch.expires = iso(st?.expires);
      if (act === 'warn' && h.tokenAlert !== day) {
        const left = Math.floor((st.expires - now) / 864e5), when = new Date(st.expires).toLocaleDateString('en-GB', { timeZone: 'Asia/Riyadh' });
        await toAdmins({ type: 'order', key, title: left < 0 ? `🔑 مفتاح سلة خلص — ${brand.name}` : `🔑 مفتاح سلة هيخلص ${when} — ${brand.name}`,
          body: `لما يخلص، سحب الطلبات والإصدار من سلة بيقفوا. حدّث التطبيق من متجر سلة عشان سلة تبعت مفتاح جديد.${why ? '\n' + why : ''}`, link, brandId: b.id });
        patch.tokenAlert = day;
      } else if (act === 'none' && h.tokenAlert) { await clear(key); patch.tokenAlert = null; }
      const skey = `salla-stall:${b.id}`;
      if (stalled(h, now) && !h.stallAlert) {
        await toAdmins({ type: 'order', key: skey, title: `⛔ سحب طلبات سلة واقف — ${brand.name}`, body: `آخر قراية ناجحة ${h.okAt ? new Date(h.okAt).toLocaleString('en-GB', { timeZone: 'Asia/Riyadh', dateStyle: 'short', timeStyle: 'short' }) + ' بتوقيت الرياض' : 'مش معروفة'}.\nالسبب: ${h.error || 'مش معروف'}`, link: `#/${b.id}/fulfillment`, brandId: b.id });
        patch.stallAlert = true;
      } else if (!h.failSince && h.stallAlert) { await clear(skey); patch.stallAlert = null; }
      if (Object.keys(patch).length) await href.set(patch, { merge: true });
      out.push({ brandId: b.id, token: act, stalled: stalled(h, now) });
    } catch (e) { out.push({ brandId: b.id, error: e.message }); }
  }
  return out;
}
