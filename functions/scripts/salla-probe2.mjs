// فحص قراءة: حالات الطلبات والسلات المتروكة والعملاء. بيطبع أكواد ومفاتيح بس، من غير أي بيانات عملاء.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
initializeApp({ projectId: 'ajdad-products' });
const tok = JSON.parse((await getFirestore().doc('secrets/salla').get()).data().json);
const relay = (await getFirestore('mahal').doc('workspaces/mahal/secrets/_salla_relay').get()).data();
const get = async p => { const res = await fetch(relay.url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ key: relay.key, url: 'https://api.salla.dev/admin/v2/' + p, token: tok.access_token }) }); return res.json(); };
for (const p of ['orders/statuses', 'carts/abandoned?per_page=2', 'abandoned-carts?per_page=2', 'carts?per_page=2', 'customers?per_page=1', 'coupons?per_page=1']) {
  const r = await get(p); const d = r.body?.data;
  const first = Array.isArray(d) ? d[0] : d;
  console.log(p, r.status, Array.isArray(d) ? 'n=' + d.length : '', first ? Object.keys(first).join(',') : JSON.stringify(r.body?.error || '').slice(0, 120));
  if (p === 'orders/statuses' && Array.isArray(d)) console.log(JSON.stringify(d.map(s => [s.id, s.slug, s.name, s.type, (s.children||[]).length])));
}
