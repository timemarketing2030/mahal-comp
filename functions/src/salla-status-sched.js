// سحب منتجات سلة لنسخة المنصة كل 6 ساعات (لكل براند عليه سلة شغالة)، عشان حالة المنتجات تفضل محدّثة
// في قسم المنتجات وفي تطبيق المنتجات القديم (sallaStatus) من غير مهمة Claude يومية. قراءة بس من سلة.
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore } from 'firebase-admin/firestore';
import { pullChannel } from './products-sync.js';

const WS_PATH = 'workspaces/mahal';

export const pullSallaProducts = onSchedule({ region: 'europe-west1', schedule: 'every 6 hours', timeoutSeconds: 540, memory: '512MiB' }, async () => {
  const db = getFirestore('mahal');
  const brands = await db.collection(`${WS_PATH}/brands`).get();
  for (const b of brands.docs) {
    if (!(b.data().channels || []).some(c => c.type === 'salla' && c.status === 'live' && c.secretKey)) continue;
    try { const r = await pullChannel(db, WS_PATH, b.id, 'salla'); console.log('pullSallaProducts', b.id, r.count, 'removed', r.removed); }
    catch (e) { console.warn('pullSallaProducts', b.id, e.message); }
  }
});
