// المكالمات: الصوت والصورة على LiveKit، والشاشات والصلاحيات من المنصة.
// المفتاح والسر في secrets/_livekit (السيرفر بس)، والمتصفح بياخد إذن دخول قصير لغرفة واحدة.
import { createHash, createHmac } from 'node:crypto';

export const TOKEN_TTL = 10 * 60; // ثواني: كفاية للدخول، والمكالمة نفسها بتكمل بعده

const b64 = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
const hash = s => createHash('sha256').update(s).digest('hex');

// بيانات المشروع من لوحة LiveKit. بيرجّع { url, key, secret } أو { error }
export function cleanKeys(d = {}) {
  let host;
  try { host = new URL(String(d.url || '').trim().replace(/^(?!\w+:\/\/)/, 'wss://')); } catch { return { error: 'لينك المشروع مش مظبوط. شكله: wss://اسم-المشروع.livekit.cloud' }; }
  if (!/^(wss|https):$/.test(host.protocol) || host.port || !/^[a-z0-9.-]+\.livekit\.cloud$/.test(host.hostname)) return { error: 'لينك المشروع لازم يكون من LiveKit Cloud: wss://اسم-المشروع.livekit.cloud' };
  const key = String(d.key || '').trim(), secret = String(d.secret || '').trim();
  if (!/^[A-Za-z0-9]{8,64}$/.test(key)) return { error: 'الـ API Key ناقص أو مش مظبوط (بيبدأ غالبًا بـ API).' };
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(secret)) return { error: 'الـ API Secret ناقص أو مش مظبوط.' };
  return { url: `wss://${host.hostname}`, key, secret };
}

// JWT بتوقيع HS256 زي ما LiveKit بيطلبه
export function mintToken({ key, secret }, { identity, name, video, ttl = TOKEN_TTL }, now = Date.now()) {
  const t = Math.floor(now / 1000);
  const body = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iss: key, nbf: t - 10, exp: t + ttl, ...(identity ? { sub: identity, jti: identity } : {}), ...(name ? { name } : {}), video })}`;
  return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
}

// اسم الغرفة والهوية مافيهمش إيميلات (معرّف الشات الخاص فيه إيميلات الاتنين)
export const roomOf = chatId => 'c-' + hash('room|' + chatId).slice(0, 32);
// device: رقم الجهاز، عشان نفس الشخص يدخل من جهازين من غير ما واحد يطلّع التاني
export const identityOf = (email, device = '') => `u-${hash('user|' + email).slice(0, 16)}-${String(device).replace(/[^a-z0-9]/gi, '').slice(0, 12) || '0'}`;

export const joinToken = (keys, { chatId, email, name, device }, now) => mintToken(keys, {
  identity: identityOf(email, device), name: String(name || 'عضو').slice(0, 60),
  video: { room: roomOf(chatId), roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true },
}, now);

// تجربة المفاتيح: قايمة الغرف المفتوحة (مابتفتحش غرفة ومابتستهلكش دقايق)
export async function testKeys(keys, fetcher = fetch) {
  let r;
  try {
    r = await fetcher(`${keys.url.replace(/^wss/, 'https')}/twirp/livekit.RoomService/ListRooms`, {
      method: 'POST', body: '{}', signal: AbortSignal.timeout(15e3),
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + mintToken(keys, { video: { roomList: true }, ttl: 60 }) },
    });
  } catch { return { ok: false, error: 'ماقدرناش نوصل لـ LiveKit. راجع لينك المشروع وجرّب تاني.' }; }
  if (r.ok) return { ok: true };
  if (r.status === 401 || r.status === 403) return { ok: false, error: 'LiveKit رفض المفتاح. اتأكد إن الـ Key والـ Secret من نفس المشروع.' };
  return { ok: false, error: `LiveKit رد بخطأ (${r.status}). راجع لينك المشروع.` };
}

// نتيجة تجربة الاتصال من جهاز الشخص (بيكتبها السيرفر، ومدير النظام بيشوفها في الإدارة)
const pick = (v, list) => list.includes(v) ? v : null;
const num = v => Number.isFinite(+v) && +v >= 0 && v != null ? Math.min(Math.round(+v), 100000) : null;
const str = (v, n) => String(v || '').replace(/[\u0000-\u001f<>]/g, '').slice(0, n);
export const cleanTrial = d => ({
  ok: d?.ok === true, path: pick(d?.path, ['direct', 'relay', 'relay-tls']), proto: pick(d?.proto, ['udp', 'tcp', 'tls']),
  rtt: num(d?.rtt), joinMs: num(d?.joinMs), secs: num(d?.secs), people: num(d?.people),
  mic: d?.mic === true, cam: d?.cam === true, heard: d?.heard === true,
  region: str(d?.region, 40), tz: str(d?.tz, 40), host: str(d?.host, 60), device: str(d?.device, 40), error: d?.ok === true ? '' : str(d?.error, 200),
});
