// أرقام مجمّعة بس (من غير بيانات عملاء): مصادر الطلبات (UTM) آخر 30 يوم لبراند، وإعداد المنتجات الوهمية.
// تشغيل من Cloud Shell: node tools/attribution-stats.mjs <brandId>
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
initializeApp({ projectId: 'ajdad-products' });
const db = getFirestore('mahal');
const B = `workspaces/mahal/brands/${process.argv[2] || 'ajdad'}`;
const brand = (await db.doc(B).get()).data();
console.log('excludeProducts =', JSON.stringify(brand?.modules?.accounting?.excludeProducts || ''));
const since = new Date(Date.now() - 30 * 864e5).toISOString();
const snap = await db.collection(`${B}/orders`).where('createdAt', '>=', since).select('channel', 'attribution').get();
const count = {};
for (const d of snap.docs) { const a = d.data().attribution || {}; const k = [d.data().channel, a.source, a.medium, a.campaign ? 'campaign:' + String(a.campaign).slice(0, 40) : '-'].join(' | '); count[k] = (count[k] || 0) + 1; }
console.log('orders', snap.size);
for (const [k, v] of Object.entries(count).sort((a, b) => b[1] - a[1]).slice(0, 40)) console.log(v, k);
