// السيرفر (Cloud Functions). بيتنشر لما مشروع Firebase على Blaze يبقى جاهز.
// كل موصّل بيستقبل تنبيهات منصته على /hooks/<connector>/<brandId> ويكتب الطلب الموحّد.
import { onRequest, onCall, HttpsError } from 'firebase-functions/v2/https';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { normalizeWooOrder } from './normalize/woocommerce.js';
import { normalizeSallaOrder } from './normalize/salla.js';
import { transactionsFor } from './normalize/order.js';
import { TESTERS } from './connectors/index.js';
import { syncChannel, syncAll, canSync, readShared } from './sync.js';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import dns from 'node:dns';
// سلة بتقفل التطبيق على عناوين جوجل، وعنوان IPv6 بتاع السيرفر مش بيتعرف. نخرج بـ IPv4.
dns.setDefaultResultOrder('ipv4first');

initializeApp();
const db = getFirestore('mahal'); // قاعدة Firestore المنفصلة للمنصة
db.settings({ ignoreUndefinedProperties: true }); // حقول ناقصة من المنصات ماتوقفش الكتابة
const WS = 'workspaces/mahal';

// الأسرار (مفاتيح كل براند) في workspaces/mahal/secrets/<brandId>_<connector> — القواعد مانعة أي قراءة من المتصفح
const secret = async (brandId, connector) => (await db.doc(`${WS}/secrets/${brandId}_${connector}`).get()).data() || {};

const NORMALIZERS = {
  woocommerce: { normalize: normalizeWooOrder, verify: (req, s) => sig(req.rawBody, s.webhookSecret, req.get('x-wc-webhook-signature'), 'base64') },
  salla: { normalize: normalizeSallaOrder, verify: (req, s) => sig(req.rawBody, s.webhookSecret, req.get('x-salla-signature'), 'hex'), unwrap: b => b.data },
};

function sig(body, key, given, enc) {
  if (!key || !given) return false;
  const want = createHmac('sha256', key).update(body).digest(enc);
  return want.length === given.length && timingSafeEqual(Buffer.from(want), Buffer.from(given));
}

export const hooks = onRequest({ region: 'europe-west1' }, async (req, res) => {
  // بيشتغل من لينك الدالة (/salla/ajdad) أو من الاستضافة (/hooks/salla/ajdad)
  const parts = req.path.split('/').filter(Boolean);
  if (parts[0] === 'hooks') parts.shift();
  const [connector, brandId] = parts;
  const n = NORMALIZERS[connector];
  if (!n || !brandId) return res.status(404).send('unknown');
  // سلة (Easy Mode): لما التطبيق يتثبت على المتجر، سلة بتبعت التوكن هنا لوحدها، فمحدش بيكتب مفاتيح.
  if (connector === 'salla' && req.body?.event === 'app.store.authorize') {
    try { await sallaAuthorize(brandId, req.body); res.send('ok'); }
    catch (e) { console.error(e); res.status(400).send('rejected'); }
    return;
  }
  const s = await secret(brandId, connector);
  if (!n.verify(req, s)) return res.status(401).send('bad signature');

  const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data();
  const ch = brand?.channels?.find(c => c.type === connector);
  const order = await n.normalize(n.unwrap ? n.unwrap(req.body) : req.body, { brandId, metaMap: ch?.metaMap || {} });

  const batch = db.batch();
  batch.set(db.doc(`${WS}/brands/${brandId}/orders/${order.id}`), order, { merge: true });
  for (const t of transactionsFor(order)) batch.set(db.doc(`${WS}/brands/${brandId}/transactions/${t.id}`), t, { merge: true });
  batch.set(db.collection(`${WS}/events`).doc(), { type: 'order.upserted', brandId, connector, orderId: order.id, status: order.status, at: new Date() });
  await batch.commit();
  res.send('ok');
});

// ─────────── ربط منصة لبراند ───────────
// المتصفح بيبعت المفاتيح مرة واحدة هنا. السيرفر بيجرّبها، يحفظها في secrets (محدش يقراها من المتصفح)،
// ويكتب في البراند الحالة ونتيجة التجربة بس.
async function requireAdmin(auth) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  if (!m?.isAdmin) throw new HttpsError('permission-denied', 'الربط لمدير النظام بس.');
  return email;
}

export const connectChannel = onCall({ region: 'europe-west1', timeoutSeconds: 300 }, async req => {
  const email = await requireAdmin(req.auth);
  const { brandId, index, fields } = req.data || {};
  const ref = db.doc(`${WS}/brands/${brandId}`);
  const brand = (await ref.get()).data();
  const ch = brand?.channels?.[index];
  if (!ch) throw new HttpsError('not-found', 'القناة مش موجودة.');
  const test = TESTERS[ch.type];
  if (!test) throw new HttpsError('unimplemented', 'الربط بالـ API للمنصة دي لسه بيتبني.');

  // «استخدم المفتاح المحفوظ»: نقرا مفتاح المنصة اللي نظام قديم في نفس المشروع بيحفظه ويجدده
  let input = fields || {}, sharedDoc = null, sharedKeys = null;
  if (input.shared) {
    const sh = await readShared(ch.type);
    if (!sh?.token) throw new HttpsError('failed-precondition', sh?.keys ? `المفتاح المحفوظ مش لاقيه (الحقول: ${sh.keys.join(', ')}).` : 'مفيش مفتاح محفوظ للمنصة دي.');
    input = { accessToken: sh.token }; sharedDoc = sh.path; sharedKeys = sh.keys.join(', ');
  }
  let result;
  try { result = await test(input); }
  catch (e) {
    const msg = (e.userMessage || 'حصل خطأ وقت التجربة.') + (input !== fields && sharedKeys ? ` [المفتاح المحفوظ فيه: ${sharedKeys}]` : '');
    brand.channels[index] = { ...ch, status: ch.status === 'live' ? 'live' : 'error', lastCheck: new Date().toISOString(), lastError: msg };
    await ref.update({ channels: brand.channels });
    throw new HttpsError('failed-precondition', msg);
  }
  const key = `${brandId}_${ch.type}${index ? '_' + index : ''}`;
  await db.doc(`${WS}/secrets/${key}`).set({ ...(sharedDoc ? { sharedDoc } : result.secret), connector: ch.type, brandId, by: email, at: new Date() });
  brand.channels[index] = { ...ch, status: 'live', secretKey: key, label: ch.label || result.info.account,
    info: result.info, lastCheck: new Date().toISOString(), lastError: null, connectedBy: email };
  await ref.update({ channels: brand.channels });
  await db.collection(`${WS}/events`).add({ type: 'brand', text: `${brand.name}: ربط ${ch.type} (${result.info.account})`, brandId, by: email, at: new Date() });
  // أول سحب على طول (آخر 90 يوم)
  const sync = canSync(ch.type) ? await syncChannel(db, WS, brandId, index, 60e3) : null;
  return { ok: true, info: result.info, sync };
});

export const disconnectChannel = onCall({ region: 'europe-west1' }, async req => {
  const email = await requireAdmin(req.auth);
  const { brandId, index } = req.data || {};
  const ref = db.doc(`${WS}/brands/${brandId}`);
  const brand = (await ref.get()).data();
  const ch = brand?.channels?.[index];
  if (!ch) throw new HttpsError('not-found', 'القناة مش موجودة.');
  if (ch.secretKey) await db.doc(`${WS}/secrets/${ch.secretKey}`).delete();
  const { secretKey, info, connectedBy, ...rest } = ch;
  brand.channels[index] = { ...rest, status: 'pending', lastCheck: new Date().toISOString(), lastError: null };
  await ref.update({ channels: brand.channels });
  await db.collection(`${WS}/events`).add({ type: 'brand', text: `${brand.name}: فصل ${ch.type}`, brandId, by: email, at: new Date() });
  return { ok: true };
});

// ─────────── سحب الطلبات ───────────
// كل ربع ساعة لكل القنوات المتوصلة
export const syncOrders = onSchedule({ region: 'europe-west1', schedule: 'every 15 minutes', timeoutSeconds: 540 }, async () => {
  const r = await syncAll(db, WS);
  console.log(JSON.stringify(r));
});

// «اسحب دلوقتي» من المنصة: لمدير النظام أو مدير قسم الطلبات في البراند
export const syncNow = onCall({ region: 'europe-west1', timeoutSeconds: 300 }, async req => {
  const email = req.auth?.token?.email?.toLowerCase();
  if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  const { brandId, index } = req.data || {};
  const m = (await db.doc(`${WS}/members/${email}`).get()).data();
  if (!m?.isAdmin && m?.brands?.[brandId]?.modules?.orders !== 'manager') throw new HttpsError('permission-denied', 'السحب لمدير النظام أو مدير الطلبات.');
  return syncChannel(db, WS, brandId, index);
});

async function sallaAuthorize(brandId, body) {
  const token = body.data?.access_token;
  if (!token) throw new Error('no token');
  // نتأكد إن التوكن حقيقي وبنعرف المتجر منه
  const r = await TESTERS.salla({ accessToken: token });
  const ref = db.doc(`${WS}/brands/${brandId}`);
  const brand = (await ref.get()).data();
  const index = (brand?.channels || []).findIndex(c => c.type === 'salla');
  if (index < 0) throw new Error('brand has no salla channel');
  const ch = brand.channels[index];
  // بعد أول ربط المتجر بيتقفل: توكن من متجر تاني مايتقبلش
  if (ch.info?.storeId && String(ch.info.storeId) !== String(r.info.storeId)) throw new Error('different store');
  const key = `${brandId}_salla${index ? '_' + index : ''}`;
  await db.doc(`${WS}/secrets/${key}`).set({ accessToken: token, refreshToken: body.data.refresh_token || null,
    expires: body.data.expires || null, merchant: body.merchant || null, connector: 'salla', brandId, by: 'salla', at: new Date() });
  brand.channels[index] = { ...ch, status: 'live', secretKey: key, label: ch.label || r.info.account, info: r.info,
    lastCheck: new Date().toISOString(), lastError: null, connectedBy: 'salla-app' };
  await ref.update({ channels: brand.channels });
  await db.collection(`${WS}/events`).add({ type: 'brand', text: `${brand.name}: سلة اتربطت من تثبيت التطبيق (${r.info.account})`, brandId, by: 'salla', at: new Date() });
  await syncChannel(db, WS, brandId, index);
}
