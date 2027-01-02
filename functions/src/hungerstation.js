// هنقرستيشن (نظام ربط المطاعم بتاع Delivery Hero): المنصة بتتسجّل عندهم مرة واحدة، وبعدها أي براند مطعم بيكتب رقم فرعه بس.
// هما اللي بيبعتوا لنا: الطلب بعد ما المطعم يقبله على جهازه (الربط غير المباشر)، فالمنصة بتسجّل بس ومابتقبلش ولا بترفض.
// العنوان اللي بيتدّى لهم (Plugin URL): …/hooks/hungerstation ، وتحته:
//   POST /order/<remoteId>                                                طلب جديد
//   PUT  /remoteId/<remoteId>/remoteOrder/<رقمنا>/posOrderStatus           إلغاء أو تعديل
// remoteId = <البراند>_<رقم الفرع عندهم>. سر المنصة في secrets/_hungerstation { secret, username, password, privateKey, publicKey }.
// شكل البيانات من دليلهم المنشور (POS Plugin API 1.0.0).
import { createHmac, timingSafeEqual } from 'node:crypto';
import { normalizeHungerOrder, hungerId } from './normalize/hungerstation.js';
import { transactionsFor } from './normalize/order.js';

export const APP_DOC = '_hungerstation';
export const remoteIdOf = (brandId, vendor) => `${brandId}_${vendor}`;
export function parseRemoteId(v) {
  const m = String(v || '').match(/^([\w-]{1,40})_([A-Za-z0-9]{2,20})$/);
  return m ? { brandId: m[1], vendor: m[2] } : null;
}

// أرقام الفروع: رقم أو أكتر بينهم فاصلة
export function vendorList(v) {
  const s = String(v || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
  return [...new Set(s.split(/[,،\s]+/).filter(Boolean))];
}

// كل نداء منهم عليه JWT (HS512) متوقّع بالسر، وجواه service: middleware
export function hungerVerified(authorization, secret, now = Date.now()) {
  const [h, p, s, extra] = String(authorization || '').replace(/^Bearer\s+/i, '').trim().split('.');
  if (!secret || !h || !p || !s || extra !== undefined) return false;
  try {
    const dec = x => JSON.parse(Buffer.from(x, 'base64url').toString('utf8'));
    if (dec(h).alg !== 'HS512') return false;
    const want = createHmac('sha512', secret).update(`${h}.${p}`).digest(), given = Buffer.from(s, 'base64url');
    if (want.length !== given.length || !timingSafeEqual(want, given)) return false;
    const c = dec(p);
    return c.service === 'middleware' && !(c.exp && c.exp * 1000 < now);
  } catch { return false; }
}

// أنهي قناة في البراند عليها الفرع ده
export const channelFor = (brand, vendor) => (brand?.channels || []).findIndex(c => c.type === 'hungerstation' && c.status !== 'off' && (c.info?.vendors || []).includes(vendor));

// رسالة الرد بالبيانات بعد فك تشفيرها ← السر والمستخدم
export function parseCredentials(text) {
  const get = re => (String(text || '').match(re) || [])[1]?.replace(/^["']|["',]+$/g, '') || null;
  return { secret: get(/secret["']?\s*[:=]\s*(\S+)/i), username: get(/user\s*-?_?name["']?\s*[:=]\s*(\S+)/i), password: get(/password["']?\s*[:=]\s*(\S+)/i) };
}

// { status, body } الرد على نداء منهم. parts = اللي بعد /hooks/hungerstation
export async function hungerHook({ db, WS, parts, method, body, authorization, now = () => new Date() }) {
  const app = (await db.doc(`${WS}/secrets/${APP_DOC}`).get()).data() || {};
  if (!hungerVerified(authorization, app.secret)) return { status: 401, body: { message: 'unauthorized' } };
  const isOrder = method === 'POST' && parts[0] === 'order' && parts.length === 2;
  const isStatus = method === 'PUT' && parts[0] === 'remoteId' && parts[2] === 'remoteOrder' && parts[4] === 'posOrderStatus';
  // فتح وقفل الفرع مابنستخدمهوش، والمنيو مابنرفعهاش
  if (method === 'PUT' && parts[0] === 'remoteId' && parts[2] === 'availability') return { status: 200, body: {} };
  if (!isOrder && !isStatus) return { status: parts[0] === 'menuimport' ? 404 : 400, body: { message: 'not supported' } };

  const at = parseRemoteId(parts[1]), bref = at && db.doc(`${WS}/brands/${at.brandId}`);
  const brand = at && (await bref.get()).data(), idx = channelFor(brand, at?.vendor);
  if (idx < 0) return { status: isOrder ? 400 : 404, body: { message: 'unknown remoteId' } };
  const oref = id => db.doc(`${WS}/brands/${at.brandId}/orders/${id}`), tref = id => db.doc(`${WS}/brands/${at.brandId}/transactions/${id}`);
  const opts = { brandId: at.brandId, vendor: at.vendor, taxPct: brand.modules?.daysales?.taxPct };
  const stamp = now().toISOString();

  if (isOrder) {
    if (!body?.token || !body.price || !body.createdAt) return { status: 400, body: { message: 'token, price and createdAt are required' } };
    const id = hungerId(body.token), ok = { status: 200, body: { remoteResponse: { remoteOrderId: id } } };
    if (body.test === true) return ok; // طلب تجربة: نرد إنه وصل ومايدخلش المبيعات
    const order = normalizeHungerOrder(body, opts);
    await db.runTransaction(async tx => {
      const old = await tx.get(oref(id)), fresh = await tx.get(bref);
      if (old.exists) return; // بيعيدوا الإرسال لو الرد اتأخر، ومايرجّعش طلب اتلغى
      tx.set(oref(id), order);
      for (const t of transactionsFor(order)) tx.set(tref(t.id), t);
      // أول طلب حقيقي = الربط اشتغل
      const chs = [...(fresh.data()?.channels || [])], i = channelFor(fresh.data(), at.vendor), c = chs[i];
      if (c?.info?.waiting) { const { waiting, ...info } = c.info; chs[i] = { ...c, status: 'live', info, lastError: null, liveAt: stamp }; tx.update(bref, { channels: chs }); }
    });
    return ok;
  }

  const id = String(parts[3] || ''), status = body?.status;
  if (!/^hungerstation_[\w.-]{1,512}$/.test(id)) return { status: 404, body: { message: 'unknown order' } };
  const changed = status === 'PRODUCT_ORDER_MODIFICATION_SUCCESSFUL' && body.updatedOrder?.price && hungerId(body.updatedOrder.token) === id;
  if (status !== 'ORDER_CANCELLED' && !changed) return { status: 200, body: {} };
  const found = await db.runTransaction(async tx => {
    const old = (await tx.get(oref(id))).data();
    if (!old || old.ext?.hungerstation?.vendor !== at.vendor) return false;
    if (old.status === 'cancelled') return true;
    if (changed) {
      const order = normalizeHungerOrder(body.updatedOrder, { ...opts, updatedAt: stamp });
      tx.set(oref(id), order);
      for (const t of transactionsFor(order)) tx.set(tref(t.id), t);
    } else {
      tx.update(oref(id), { status: 'cancelled', rawStatus: status, updatedAt: stamp });
      tx.delete(tref(`${id}_sale`));
    }
    return true;
  });
  return found ? { status: 200, body: {} } : { status: 404, body: { message: 'unknown order' } };
}

// تسجيل المنصة عندهم (مرة واحدة، لمدير النظام): مفتاح PGP عام بيتحط في طلبهم، وهما بيبعتوا البيانات متشفّرة بيه، فبتتفك هنا.
export async function hungerAppAct({ ref, data, url, admin, log = () => {} }) {
  const cur = (await ref.get()).data() || {}, act = data?.action || 'status';
  const view = (x, more = {}) => ({ ready: !!x.secret, ...(admin ? { url, publicKey: x.publicKey || null } : {}), ...more });
  if (act === 'status') return view(cur);
  if (!admin) throw new Error('تسجيل المنصة لمدير النظام بس.');
  if (act === 'key') {
    if (cur.publicKey) return view(cur); // المفتاح مايتغيرش، وإلا الرد اللي متشفّر بالقديم مايتفكش
    const { generateKey } = await import('openpgp');
    const k = await generateKey({ type: 'rsa', rsaBits: 4096, userIDs: [{ name: 'Mahal Comp' }], format: 'armored' });
    const next = { publicKey: k.publicKey, privateKey: k.privateKey };
    await ref.set(next, { merge: true }); await log('عمل مفتاح التسجيل في هنقرستيشن');
    return view({ ...cur, ...next });
  }
  if (act === 'save') {
    const text = String(data.text || '').trim(); let plain = text;
    if (!text) throw new Error('الزق رسالة هنقرستيشن أو السر.');
    if (/BEGIN PGP MESSAGE/.test(text)) {
      if (!cur.privateKey) throw new Error('اعمل مفتاح التسجيل الأول.');
      const P = await import('openpgp');
      try { plain = String((await P.decrypt({ message: await P.readMessage({ armoredMessage: text }), decryptionKeys: await P.readPrivateKey({ armoredKey: cur.privateKey }) })).data); }
      catch { throw new Error('الرسالة مش متشفّرة بمفتاح المنصة، أو اتنسخت ناقصة. انسخها كلها من أول BEGIN لحد END.'); }
    }
    const c = parseCredentials(plain);
    if (!c.secret && /^\S{6,}$/.test(plain.trim())) c.secret = plain.trim(); // السر لوحده
    if (!c.secret) throw new Error('مالقيتش السر (Secret) في الرسالة. الزق السر لوحده.');
    const next = Object.fromEntries(Object.entries(c).filter(([, v]) => v));
    await ref.set(next, { merge: true }); await log('سجّل بيانات المنصة من هنقرستيشن');
    return view({ ...cur, ...next });
  }
  throw new Error('طلب مش معروف.');
}
