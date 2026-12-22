// رسايل عملاء المنصات (أمازون الأول): أمازون مالهاش API بيقرا رسايل المشترين، بس بتبعت نسخة من كل رسالة بالإيميل.
// إيميل الوسيط بيتضاف في Seller Central (Notification Preferences ← Buyer Messages)، والوسيط بيدوّر عليها (action mailSearch،
// docs/relay/messages.gs). كل رسالة جديدة بتتحفظ في brands/<b>/m/orders/messages/<id> وبيروح تنبيه بلينك الرد على Seller Central.
// الرد نفسه من Seller Central، لأن أمازون بتقبل الرد من الإيميل المسجّل في حساب البائع بس.
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore } from 'firebase-admin/firestore';
import { relayCall } from './salla-http.js';
import { makeNotifier } from './notify.js';
import { orderPeople } from './sync.js';

export const AMAZON_MAIL_Q = 'from:(marketplace.amazon.sa OR marketplace.amazon.ae OR marketplace.amazon.eg) newer_than:2d';
const ORDER_RE = /\b\d{3}-\d{7}-\d{7}\b/;

// من الإيميل للرسالة اللي بنحفظها: من غير أي إيميل (خصوصية العميل)، والاسم بس من «From»
export function parseAmazonMail(m) {
  const tld = (String(m.from || '').match(/marketplace\.amazon\.(sa|ae|eg)/i) || [])[1]?.toLowerCase() || 'sa';
  const name = String(m.from || '').replace(/<[^>]*>/g, '').replace(/["']/g, '').replace(/\s*-\s*Amazon Marketplace\s*$/i, '').trim() || null;
  const orderId = (String(m.subject || '').match(ORDER_RE) || String(m.text || '').match(ORDER_RE) || [])[0] || null;
  const text = String(m.text || '').replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '…').replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim().slice(0, 1500);
  const link = (m.links || []).find(u => /messaging/i.test(u)) || `https://sellercentral.amazon.${tld}/messaging/inbox`;
  return { id: String(m.id), channel: 'amazon', orderId, fromName: name, subject: String(m.subject || '').slice(0, 200), text, link, at: m.date || new Date().toISOString() };
}

// البراند اللي الرسالة تخصه: من رقم الطلب، ولو مفيش رقم والبراند اللي عليه أمازون واحد بس يبقى هو
export async function brandFor(db, WS, brands, msg) {
  if (msg.orderId) for (const b of brands) if ((await db.doc(`${WS}/brands/${b.id}/orders/amazon_${msg.orderId}`).get()).exists) return b;
  return brands.length === 1 ? brands[0] : null;
}

export async function pullMarketMessages(db, WS) {
  const brands = (await db.collection(`${WS}/brands`).get()).docs.map(d => ({ id: d.id, ...d.data() }))
    .filter(b => !b.archived && (b.channels || []).some(c => c.type === 'amazon' && c.status === 'live'));
  if (!brands.length) return { skipped: 'no amazon' };
  const r = await relayCall({ action: 'mailSearch', q: AMAZON_MAIL_Q, max: 30 }, { timeoutMs: 60000 });
  if (!r?.ok) return { error: r?.error || 'الوسيط ماردّش' };
  const notify = makeNotifier(db, WS);
  let members = null, saved = 0;
  for (const raw of r.messages || []) {
    const msg = parseAmazonMail(raw);
    const b = await brandFor(db, WS, brands, msg);
    if (!b) continue;
    const ref = db.doc(`${WS}/brands/${b.id}/m/orders/messages/${msg.id}`);
    try { await ref.create({ ...msg, brandId: b.id, savedAt: new Date().toISOString() }); } catch { continue; } // اتحفظت قبل كده
    saved++;
    members ??= (await db.collection(`${WS}/members`).get()).docs.map(x => ({ email: x.id, ...x.data() }));
    const owner = (b.channels || []).find(c => c.type === 'amazon')?.owner || null;
    await notify(orderPeople(members, b.id, owner), {
      type: 'order', title: `💬 رسالة من عميل أمازون${msg.orderId ? ' · طلب ' + msg.orderId : ''} · ${b.name || ''}`.trim(),
      body: [msg.fromName, msg.text.slice(0, 400)].filter(Boolean).join('\n'), link: `#/${b.id}/fulfillment`, url: msg.link, brandId: b.id,
    }, { email: 'system', name: 'رسايل المنصات' }).catch(e => console.warn('msg notify', e.message));
  }
  return { found: (r.messages || []).length, saved };
}

export const marketMessages = onSchedule({ region: 'europe-west1', schedule: 'every 5 minutes', timeoutSeconds: 120 }, async () => {
  const r = await pullMarketMessages(getFirestore('mahal'), 'workspaces/mahal').catch(e => ({ error: e.message }));
  if (r.saved || r.error) console.log('marketMessages', JSON.stringify(r));
});
