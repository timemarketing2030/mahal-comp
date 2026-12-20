// فحص قراءة لشكل الطلبات وسجلها. بيطبع مفاتيح وأعداد بس، من غير بيانات عملاء.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
initializeApp({ projectId: 'ajdad-products' });
const tok = JSON.parse((await getFirestore().doc('secrets/salla').get()).data().json);
const relay = (await getFirestore('mahal').doc('workspaces/mahal/secrets/_salla_relay').get()).data();
const get = async p => { const res = await fetch(relay.url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ key: relay.key, url: 'https://api.salla.dev/admin/v2/' + p, token: tok.access_token }) }); return res.json(); };
const d = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
const t0 = Date.now();
const l = await get(`orders?from_date=${d}&per_page=65`);
console.log('list', l.status, 'n=', l.body?.data?.length, 'pag=', JSON.stringify(l.body?.pagination || {}).slice(0, 200), 'ms=', Date.now() - t0);
const o = l.body?.data?.[0];
if (o) { console.log('order keys', Object.keys(o).join(','));
  console.log('date', typeof o.date, JSON.stringify(o.date)); console.log('status keys', JSON.stringify(Object.keys(o.status || {})), 'customized', !!o.status?.customized);
  console.log('customer keys', Object.keys(o.customer || {}).join(','), 'items?', Array.isArray(o.items), o.items?.[0] ? Object.keys(o.items[0]).join(',') : '');
  console.log('total', JSON.stringify(o.total || o.amounts?.total));
  const h = await get(`orders/${o.id}/histories`); console.log('hist', h.status, Array.isArray(h.body?.data) ? 'n=' + h.body.data.length : '', h.body?.data?.[0] ? JSON.stringify(Object.keys(h.body.data[0])) + ' ' + JSON.stringify({ s: h.body.data[0].status, c: h.body.data[0].created_at }) : JSON.stringify(h.body?.error || '').slice(0, 150));
}
const s = await get(`orders?status=315475947&from_date=${new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10)}&per_page=65`);
console.log('delivered', s.status, 'n=', s.body?.data?.length, 'statuses', [...new Set((s.body?.data || []).map(x => x.status?.customized?.id || x.status?.id))].join(','));
const s2 = await get(`orders?status[]=315475947&per_page=5`);
console.log('status[]', s2.status, 'n=', s2.body?.data?.length, [...new Set((s2.body?.data || []).map(x => x.status?.customized?.id || x.status?.id))].join(','));
const c = await get('carts/abandoned?per_page=2'); const k = c.body?.data?.[0];
console.log('cart', k ? JSON.stringify({ created: k.created_at, keys: Object.keys(k), cust: Object.keys(k.customer || {}), item: Object.keys(k.items?.[0] || {}) }) : c.status);
