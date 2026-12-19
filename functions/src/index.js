// السيرفر (Cloud Functions). بيتنشر لما مشروع Firebase على Blaze يبقى جاهز.
// كل موصّل بيستقبل تنبيهات منصته على /hooks/<connector>/<brandId> ويكتب الطلب الموحّد.
import { onRequest } from 'firebase-functions/v2/https';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { normalizeWooOrder } from './normalize/woocommerce.js';
import { normalizeSallaOrder } from './normalize/salla.js';
import { transactionsFor } from './normalize/order.js';

initializeApp();
const db = getFirestore('mahal'); // قاعدة Firestore المنفصلة للمنصة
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
  const [, , connector, brandId] = req.path.split('/'); // /hooks/<connector>/<brandId>
  const n = NORMALIZERS[connector];
  if (!n || !brandId) return res.status(404).send('unknown');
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
