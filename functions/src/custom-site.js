// «موقع برمجة خاصة»: أي براند موقعه مش على سلة أو ووكومرس. الموقع بيبعت الطلب لحظة ما يتعمل أو حالته تتغيّر، والمنصة بتسجّله.
// العنوان: POST …/hooks/custom_site/<البراند>[?i=رقم القناة]، والتوقيع في X-Mahal-Signature = HMAC-SHA256(نص الطلب زي ما هو) بمفتاح القناة.
// أشكال النداء: { test: true } تجربة · طلب واحد كامل · { orders: [...] } لحد 50 (لنقل القديم) · { id, status, updatedAt } تغيير حالة بس.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { normalizeSiteOrder, siteId, siteStatus, siteTime, BadOrder } from './normalize/custom-site.js';
import { num, transactionsFor } from './normalize/order.js';

export const SITE = 'custom_site', MAX = 50;
export const newSiteKey = () => randomBytes(32).toString('hex');
export const siteUrl = (hooks, brandId, idx = 0) => `${hooks}/${SITE}/${brandId}${idx ? '?i=' + idx : ''}`;
// اللينك اللي صاحب البراند كتبه ← الدومين، أو null
export function siteHost(v) {
  try { const h = new URL(/^https?:\/\//i.test(v = String(v || '').trim()) ? v : 'https://' + v).hostname.toLowerCase().replace(/^www\./, ''); return /^[^.]+(\.[^.]+)+$/.test(h) ? h : null; } catch { return null; }
}
export function siteVerified(raw, key, given) {
  if (!key || !raw || !/^[0-9a-f]{64}$/i.test(given = String(given || '').trim().replace(/^sha256=/i, ''))) return false;
  return timingSafeEqual(createHmac('sha256', key).update(raw).digest(), Buffer.from(given, 'hex'));
}

// { status, body } الرد على الموقع. raw = نص الطلب قبل ما يتفك
export async function siteHook({ db, WS, brandId, idx = 0, method, raw, body, signature, now = () => new Date() }) {
  const no = (status, error) => ({ status, body: { ok: false, error } });
  if (method !== 'POST') return no(405, 'use POST');
  if (!/^[\w-]{1,40}$/.test(String(brandId || ''))) return no(404, 'unknown address');
  const key = (await db.doc(`${WS}/secrets/${brandId}_${SITE}${idx ? '_' + idx : ''}`).get()).data()?.webhookSecret;
  if (!siteVerified(raw, key, signature)) return no(401, 'bad signature');
  const bref = db.doc(`${WS}/brands/${brandId}`), brand = (await bref.get()).data(), ch = brand?.channels?.[idx];
  if (ch?.type !== SITE) return no(404, 'unknown address');
  if (!body || typeof body !== 'object' || Array.isArray(body)) return no(400, 'body must be a JSON object');
  const stamp = now().toISOString();
  // أول نداء سليم = الربط اشتغل
  const alive = () => !ch.info?.waiting ? null : db.runTransaction(async tx => {
    const chs = [...((await tx.get(bref)).data()?.channels || [])], c = chs[idx];
    if (c?.type !== SITE || !c.info?.waiting) return;
    const { waiting, ...info } = c.info; chs[idx] = { ...c, status: c.status === 'off' ? 'off' : 'live', info, lastError: null, liveAt: stamp }; tx.update(bref, { channels: chs });
  });
  if (body.test === true) { await alive(); return { status: 200, body: { ok: true, test: true } }; }
  if (ch.status === 'off') return no(503, 'channel is paused, retry later');
  const many = Array.isArray(body.orders), list = many ? body.orders : [body];
  if (!list.length || list.length > MAX) return no(400, `orders must have 1 to ${MAX} orders`);

  // كله بيتراجع قبل ما أي حاجة تتكتب
  const jobs = [];
  for (const [n, o] of list.entries()) try {
    if (o && o.id != null && o.total === undefined && o.items === undefined) jobs.push({ id: siteId(o.id, idx), status: siteStatus(o.status), rawStatus: String(o.status).slice(0, 40), refunded: o.refunded, updatedAt: o.updatedAt ? siteTime(o.updatedAt, 'updatedAt') : stamp, patch: true });
    else jobs.push(await normalizeSiteOrder(o, { brandId, idx, currency: brand.currency, now: stamp }));
  } catch (e) { if (!(e instanceof BadOrder)) throw e; return no(400, (many ? `orders[${n}]: ` : '') + e.message); }

  let saved = 0, old = 0;
  for (const job of jobs) {
    const oref = db.doc(`${WS}/brands/${brandId}/orders/${job.id}`), tref = id => db.doc(`${WS}/brands/${brandId}/transactions/${id}`);
    const r = await db.runTransaction(async tx => {
      const cur = (await tx.get(oref)).data();
      if (job.patch && !cur) return 'missing';
      if (cur?.updatedAt > job.updatedAt) return 'old'; // نداء قديم وصل متأخر
      let next = job;
      if (job.patch) { const { patch, refunded, ...p } = job; if (refunded != null && Number(refunded) >= 0) p.refunded = num(refunded); next = { ...cur, ...p }; tx.update(oref, p); }
      else tx.set(oref, job, { merge: true });
      const keep = transactionsFor(next);
      for (const t of keep) tx.set(tref(t.id), t);
      for (const k of ['sale', 'refund']) if (cur && !keep.some(t => t.type === k)) tx.delete(tref(`${job.id}_${k}`));
      return 'ok';
    });
    if (r === 'missing') return no(404, `order ${job.id.replace(/^custom_site\d*_/, '')} not found, send the full order first`);
    r === 'ok' ? saved++ : old++;
  }
  await alive();
  return { status: 200, body: { ok: true, saved, ...(old ? { skippedOlder: old } : {}) } };
}
