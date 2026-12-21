// فحص قراءة: تفاصيل طلب سلة بتوكن تطبيقنا (عنوان الشحن موجود فين؟). بيطبع مفاتيح وأطوال بس، من غير بيانات عملاء.
// الاستخدام: node scripts/salla-probe4.mjs <رقم الطلب المرجعي>
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
initializeApp({ projectId: 'ajdad-products' });
const ref = process.argv[2] || '307516963';
const tok = JSON.parse((await getFirestore().doc('secrets/salla').get()).data().json);
const relay = (await getFirestore('mahal').doc('workspaces/mahal/secrets/_salla_relay').get()).data();
const get = async p => { const res = await fetch(relay.url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ key: relay.key, url: 'https://api.salla.dev/admin/v2/' + p, token: tok.access_token }) }); return res.json(); };
// شكل القيمة من غير القيمة نفسها
const shape = (v, d = 0) => v === null || v === undefined ? String(v) : Array.isArray(v) ? `[${v.length}]` + (v[0] !== undefined && d < 3 ? shape(v[0], d + 1) : '')
  : typeof v === 'object' ? (d >= 3 ? '{..}' : '{' + Object.entries(v).map(([k, x]) => k + ':' + shape(x, d + 1)).join(', ') + '}') : typeof v === 'string' ? `s${v.length}` : typeof v;
const err = r => r.status + ' ' + JSON.stringify(r.body?.error || r.body?.message || '').slice(0, 200);
console.log('scope:', tok.scope);
const l = await get(`orders?keyword=${ref}&per_page=5`);
const o = (l.body?.data || []).find(x => String(x.reference_id) === ref) || l.body?.data?.[0];
if (!o) { console.log('list', err(l)); process.exit(); }
console.log('id', o.id, 'ref', o.reference_id);
for (const p of [`orders/${o.id}`, `orders/${o.id}?format=light`, `orders/${o.id}?format=full`, `orders/${o.id}?include=shipments`]) {
  const r = await get(p); const d = r.body?.data;
  console.log('\n==', p, r.status, d ? '' : err(r));
  if (d) { console.log('keys:', Object.keys(d).join(','));
    for (const k of ['shipping', 'shipments', 'ship_to', 'customer', 'items', 'receiver', 'pickup_address']) if (k in d) console.log(' ', k, '=', shape(d[k]).slice(0, 1500)); }
}
for (const p of [`orders/items?order_id=${o.id}`, `shipments?order_id=${o.id}`, `orders/${o.id}/shipments`, `customers/${o.customer?.id}`, `customers/${o.customer?.id}/addresses`]) {
  const r = await get(p); console.log('\n==', p, r.status, r.body?.data ? shape(r.body.data).slice(0, 1200) : err(r));
}
{ const r = await get(`orders/${o.id}/shipments`); const s = r.body?.data?.[0];
  console.log('\n== ship_to', s ? shape(s.ship_to) : err(r), '\n== keys', s ? Object.keys(s).join(',') : ''); }
