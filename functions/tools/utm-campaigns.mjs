// لمطابقة أسامي UTM في طلبات المتجر بحملات جوجل: كل حملة (الاسم والرقم وأول/آخر يوم وصرف) + كل اسم UTM (الوسيط وأول/آخر طلب وعدد).
// أرقام مجمّعة بس، من غير بيانات عملاء. تشغيل: node tools/utm-campaigns.mjs ajdad 90
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldPath } from 'firebase-admin/firestore';
initializeApp({ projectId: 'ajdad-products' });
const db = getFirestore('mahal'), W = 'workspaces/mahal', brand = process.argv[2] || 'ajdad', days = +process.argv[3] || 90;
const from = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
const accs = (await db.collection(`${W}/adAccounts`).get()).docs.filter(d => d.data().brandId === brand && !d.data().off);
const C = {};
for (const a of accs) {
  const ds = await a.ref.collection('days').where(FieldPath.documentId(), '>=', from).get();
  for (const d of ds.docs) for (const c of d.data().campaigns || []) {
    const k = a.data().platform + ':' + c.campaignId;
    const x = (C[k] ||= { p: a.data().platform, id: c.campaignId, name: c.name, first: d.id, last: d.id, spend: 0, buys: 0 });
    x.first = d.id < x.first ? d.id : x.first; x.last = d.id > x.last ? d.id : x.last; x.spend += +c.spend || 0; x.buys += +c.purchases || 0; x.name = c.name || x.name;
  }
}
console.log('== CAMPAIGNS');
for (const x of Object.values(C).sort((a, b) => b.spend - a.spend)) console.log([x.p, x.id, JSON.stringify(x.name), x.first, x.last, Math.round(x.spend), x.buys].join(' | '));
const os = await db.collection(`${W}/brands/${brand}/orders`).where('createdAt', '>=', from + 'T00:00:00Z').select('createdAt', 'attribution', 'status').get();
const U = {};
for (const d of os.docs) { const o = d.data(), a = o.attribution || {}; if (!a.campaign) continue;
  const x = (U[a.campaign] ||= { src: a.source, med: a.medium, n: 0, first: o.createdAt, last: o.createdAt });
  x.n++; x.first = o.createdAt < x.first ? o.createdAt : x.first; x.last = o.createdAt > x.last ? o.createdAt : x.last; }
console.log('== UTM');
for (const [k, x] of Object.entries(U).sort((a, b) => b[1].n - a[1].n)) console.log([JSON.stringify(k), x.src, x.med, x.n, x.first.slice(0, 10), x.last.slice(0, 10)].join(' | '));
