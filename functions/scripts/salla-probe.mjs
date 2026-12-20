// فحص: شكل الشحن في طلبات سلة (شركة الشحن ورقمها، فيه بوليصة ولا لأ). بيطبع بيانات شحن بس، من غير أي مفاتيح ولا بيانات عملاء.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
initializeApp({ projectId: 'ajdad-products' });
const tok = JSON.parse((await getFirestore().doc('secrets/salla').get()).data().json);
const relay = (await getFirestore('mahal').doc('workspaces/mahal/secrets/_salla_relay').get()).data();
const get = async p => { const res = await fetch(relay.url, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ key: relay.key, url: 'https://api.salla.dev/admin/v2/' + p, token: tok.access_token }) }); return (await res.json()).body; };
const refs = process.argv.slice(2);
for (const ref of refs) {
  const l = await get('orders?keyword=' + ref);
  const o = (l.data || []).find(x => String(x.reference_id) === ref) || (l.data || [])[0];
  if (!o) { console.log(ref, 'not found'); continue; }
  const d = (await get('orders/' + o.id)).data || {};
  const s = d.shipping || {};
  console.log('keys', Object.keys(d).join(','), '| listKeys', Object.keys(o).join(','));
  for (const k of Object.keys(d)) if (/ship|deliver|courier|policy/i.test(k)) console.log(k, JSON.stringify(d[k]).replace(/"(name|mobile|phone|email|address|street|address_line|first_name|last_name)":"[^"]*"/g,'"$1":"x"').slice(0,600));
  console.log(JSON.stringify({ ref, id: o.id, status: d.status?.slug || d.status?.name, statusId: d.status?.id,
    company: s.company, shipId: s.id, appId: s.app_id, label: !!s.shipment?.label?.url, tracking: !!s.shipment?.tracking_link,
    shipments: (d.shipments || []).map(x => ({ courier_id: x.courier_id, courier: x.courier_name, status: x.status, tracking: !!x.tracking_number, label: !!(x.label?.url || x.label) })) }));
}
