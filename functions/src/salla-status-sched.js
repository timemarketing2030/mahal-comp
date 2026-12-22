// سحب منتجات سلة لنسخة المنصة كل 6 ساعات (لكل براند عليه سلة شغالة)، عشان حالة المنتجات تفضل محدّثة
// في قسم المنتجات وفي تطبيق المنتجات القديم (sallaStatus) من غير مهمة Claude يومية. قراءة بس من سلة.
// ومعاها منصات السوق (ترينديول ونون) عشان المخزون والأسعار اللي عليها تفضل قدامك في المقارنة.
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore } from 'firebase-admin/firestore';
import { pullChannel, AUTO_PULL } from './products-sync.js';
import { alertDiffs } from './stock.js';
import { alertLow } from './stock-desk.js';
import { homeChannel } from './stock-model.js';
import { loadSettings } from './products-sync.js';

const WS_PATH = 'workspaces/mahal';

export const pullSallaProducts = onSchedule({ region: 'europe-west1', schedule: 'every 6 hours', timeoutSeconds: 540, memory: '512MiB' }, async () => {
  const db = getFirestore('mahal');
  const brands = await db.collection(`${WS_PATH}/brands`).get();
  for (const b of brands.docs) for (const type of AUTO_PULL) {
    if (!(b.data().channels || []).some(c => c.type === type && c.status === 'live' && c.secretKey)) continue;
    try {
      const r = await pullChannel(db, WS_PATH, b.id, type); console.log('pullProducts', b.id, type, r.count, 'removed', r.removed);
      // تنبيه الفروق الجديدة (سعر/كمية غير الكتالوج أو منتج خلص) لمسؤول المنصة ومدير القسم
      const a = await alertDiffs(db, WS_PATH, b.id, type, r.list).catch(e => ({ error: e.message })); if (a.fresh || a.error) console.log('alerts', b.id, type, JSON.stringify(a));
      // «قرب يخلص» من المتجر الأساسي ← إشعار لمسؤول المخزون
      if (b.data().modules?.stock?.enabled === true && homeChannel(b.data(), await loadSettings(db, `${WS_PATH}/brands/${b.id}`)) === type) { const l = await alertLow(db, WS_PATH, b.id).catch(e => ({ error: e.message })); if (l.sent || l.error) console.log('low', b.id, JSON.stringify(l)); }
    }
    catch (e) { console.warn('pullProducts', b.id, type, e.message); }
  }
});
