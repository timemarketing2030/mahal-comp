// كل طلبات سلة بتعدّي من هنا.
// تطبيق سلة مقفول على عناوين جوجل معيّنة، وعنوان سيرفر Cloud Functions مش منها،
// فلو فيه وسيط Apps Script متسجّل (secrets/_salla_relay: {url, key}) بنبعت الطلب من خلاله.
import { getFirestore } from 'firebase-admin/firestore';

let relay, relayAt = 0;
async function relayConfig() {
  if (Date.now() - relayAt > 5 * 60e3) {
    relay = (await getFirestore('mahal').doc('workspaces/mahal/secrets/_salla_relay').get()).data() || null;
    relayAt = Date.now();
  }
  return relay;
}

export async function sallaGet(url, token) {
  const r = await relayConfig();
  if (r?.url) {
    const res = await fetch(r.url, { method: 'POST', redirect: 'follow', signal: AbortSignal.timeout(60000),
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key: r.key, url, token }) });
    const out = await res.json().catch(() => null);
    if (!out) throw new Error('الوسيط ماردّش صح (' + res.status + ')');
    return out; // {status, body}
  }
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
  let body; try { body = await res.json(); } catch { body = null; }
  return { status: res.status, body };
}

// أي أمر تاني للوسيط (زي باك أب الإعلانات في الشيت)
export async function relayCall(payload, { timeoutMs = 60000 } = {}) {
  const r = await relayConfig();
  if (!r?.url) throw new Error('الوسيط مش متسجّل');
  const res = await fetch(r.url, { method: 'POST', redirect: 'follow', signal: AbortSignal.timeout(timeoutMs),
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, key: r.key }) });
  const out = await res.json().catch(() => null);
  if (!out) throw new Error('الوسيط ماردّش صح (' + res.status + ')');
  return out.body;
}
