// فحص صلاحيات تطبيق سلة: بيجرّب قراءة الشحنات وشركات الشحن بمفتاح لوحة الطلبات عن طريق الوسيط.
// بيطبع الحالة ورسالة الخطأ بس (من غير أي مفاتيح ولا بيانات عملاء).
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
initializeApp({ projectId: 'ajdad-products' });
const tok = JSON.parse((await getFirestore().doc('secrets/salla').get()).data().json);
const relay = (await getFirestore('mahal').doc('workspaces/mahal/secrets/_salla_relay').get()).data();
console.log('scopes have shipping:', /shipping/.test(tok.scope || ''));
for (const p of ['shipments?per_page=1', 'shipping/companies', 'orders?per_page=1']) {
  const res = await fetch(relay.url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: relay.key, url: 'https://api.salla.dev/admin/v2/' + p, token: tok.access_token }) });
  const out = await res.json().catch(() => ({}));
  const b = out.body || {};
  console.log(p, '→', out.status, b.success === false ? JSON.stringify(b.error || b).slice(0, 300) : 'OK ' + (Array.isArray(b.data) ? b.data.length + ' rows' : ''));
}
