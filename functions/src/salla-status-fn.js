// ===== الدالة: GET /sallaStatus?brand=<id> بمفتاح دخول تطبيق المنتجات (نفس مشروع Firebase) =====
// مسموح لأي حد في فريق تطبيق المنتجات (members/<email> في القاعدة الأساسية) أو عضو في المنصة ليه البراند ده.
import { onRequest } from 'firebase-functions/v2/https';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { sallaStatusFor } from './salla-status.js';

const ORIGINS = ['https://timemarketing2030.github.io'];
const WS_PATH = 'workspaces/mahal';

export const sallaStatus = onRequest({ region: 'europe-west1', timeoutSeconds: 60 }, async (req, res) => {
  const origin = req.get('origin') || '';
  if (ORIGINS.includes(origin)) { res.set('Access-Control-Allow-Origin', origin); res.set('Vary', 'Origin'); }
  res.set('Access-Control-Allow-Headers', 'Authorization'); res.set('Access-Control-Allow-Methods', 'GET');
  if (req.method === 'OPTIONS') return res.status(204).send('');
  try {
    const tok = await getAuth().verifyIdToken(String(req.get('authorization') || '').replace(/^Bearer /, ''));
    const email = String(tok.email || '').toLowerCase();
    if (!email || !tok.email_verified) return res.status(401).json({ error: 'لازم تسجّل دخول.' });
    const brandId = String(req.query.brand || '').replace(/[^\w-]/g, '');
    const db = getFirestore('mahal');
    if (!brandId || !(await db.doc(`${WS_PATH}/brands/${brandId}`).get()).exists) return res.status(404).json({ error: 'براند مش معروف' });
    const [team, m] = await Promise.all([getFirestore().doc(`members/${email}`).get(), db.doc(`${WS_PATH}/members/${email}`).get()]);
    const md = m.data();
    const ok = team.exists || (md && (md.isAdmin || md.isOwner || md.brands?.[brandId]));
    if (!ok) return res.status(403).json({ error: 'مالكش صلاحية.' });
    res.set('Cache-Control', 'private, max-age=300');
    return res.json(await sallaStatusFor(db, WS_PATH, brandId));
  } catch (e) {
    return res.status(String(e.code || '').startsWith('auth/') ? 401 : 500).json({ error: e.message });
  }
});
