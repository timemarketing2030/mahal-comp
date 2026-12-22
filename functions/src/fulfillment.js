// تجهيز الطلبات: المنصة بتكلّم لوحة الطلبات (سكريبت جوجل) بمفتاح سري بتاع المنصة،
// وكل قراية بتتحفظ نسخة منها على Firebase (brands/<b>/m/fulfillment/board/current).
// المفتاح بيتعمل هنا ويتخزن في secrets/_fulfillment_<brand> {url,key}؛ السكريبت بيقراه من Firestore بنفسه.
import { randomBytes } from 'node:crypto';

const READ = ['app', 'getData', 'getFile'];
const WRITE = ['sendCommand', 'cancelCommand', 'markBundleSent'];

export async function boardConfig(db, WS, brandId, create = false) {
  const ref = db.doc(`${WS}/secrets/_fulfillment_${brandId}`);
  const cfg = (await ref.get()).data();
  if (cfg?.key || !create) return cfg || null;
  const key = randomBytes(24).toString('base64url');
  await ref.set({ ...(cfg || {}), key }, { merge: true });
  return { ...(cfg || {}), key };
}

export async function boardCall(cfg, who, action, args = [], timeoutMs = 90000) {
  const signal = AbortSignal.timeout(timeoutMs); // لوحة اتقفلت أو واقفة ماتعلّقش المنصة
  if (!cfg?.url || !cfg?.key) throw new Error('لوحة التجهيز مش مربوطة بالبراند ده.');
  if (action === 'app') { // واجهة اللوحة نفسها (HTML) عشان تتعرض جوه المنصة
    const r = await fetch(cfg.url, { method: 'POST', redirect: 'follow', signal, headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'app' }) });
    return await r.text();
  }
  const token = ['mahal', cfg.key, who.role === 'manager' ? 'm' : 'p', encodeURIComponent(who.name || '')].join(':');
  const r = await fetch(cfg.url, { method: 'POST', redirect: 'follow', signal, headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, args: [token, ...args] }) });
  const txt = await r.text();
  let out; try { out = JSON.parse(txt); } catch { throw new Error('اللوحة ردّت رد مش مفهوم (' + r.status + ')'); }
  if (!out.ok) throw new Error(out.error === 'TOKEN_EXPIRED' ? 'اللوحة لسه مش قابلة مفتاح المنصة.' : out.error);
  return out.result;
}

export function allowed(role, action) {
  if (READ.includes(action)) return true;
  return role === 'manager' && WRITE.includes(action);
}

// النسخة على Firebase: الطلبات كل واحد في مستند، والباقي في مستند واحد
export async function saveSnapshot(db, WS, brandId, d) {
  const base = `${WS}/brands/${brandId}/m/fulfillment`;
  const now = new Date();
  const batch = [];
  for (const o of d.orders || []) {
    const id = String(o['رقم الطلب'] || '').replace(/[\/\s]/g, '');
    if (id) batch.push([db.doc(`${base}/orders/${id}`), { ...o, _at: now }]);
  }
  for (const b of d.bundles || []) {
    const id = String(b['رقم التجميعة'] || '').replace(/[\/\s]/g, '');
    if (id) batch.push([db.doc(`${base}/bundles/${id}`), { ...b, _at: now }]);
  }
  batch.push([db.doc(`${base}/board/current`), { state: d.state || {}, stages: d.stages || [], cmds: d.cmds || [], guide: d.guide || [], log: d.log || [], at: now }]);
  for (let i = 0; i < batch.length; i += 400) {
    const w = db.batch();
    batch.slice(i, i + 400).forEach(([ref, data]) => w.set(ref, JSON.parse(JSON.stringify(data, (k, v) => v === undefined ? null : v)), { merge: true }));
    await w.commit();
  }
  return batch.length;
}
