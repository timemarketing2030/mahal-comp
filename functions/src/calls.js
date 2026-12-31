// المكالمات: الصوت والصورة على LiveKit، والشاشات والصلاحيات من المنصة.
// المفتاح والسر في secrets/_livekit (السيرفر بس)، والمتصفح بياخد إذن دخول قصير لغرفة واحدة.
import { createHash, createHmac } from 'node:crypto';
import { tidy, secretProblem } from './calls-check.js';

export const TOKEN_TTL = 10 * 60; // ثواني: كفاية للدخول، والمكالمة نفسها بتكمل بعده

const b64 = x => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url');
const hash = s => createHash('sha256').update(s).digest('hex');

// بيانات المشروع من لوحة LiveKit. بيرجّع { url, key, secret } أو { error }
export function cleanKeys(d = {}) {
  let host;
  try { host = new URL(tidy(d.url).replace(/^(?!\w+:\/\/)/, 'wss://')); } catch { return { error: 'لينك المشروع مش مظبوط. شكله: wss://اسم-المشروع.livekit.cloud' }; }
  if (!/^(wss|https):$/.test(host.protocol) || host.port || !/^[a-z0-9.-]+\.livekit\.cloud$/.test(host.hostname)) return { error: 'لينك المشروع لازم يكون من LiveKit Cloud: wss://اسم-المشروع.livekit.cloud' };
  const key = tidy(d.key), secret = tidy(d.secret);
  if (!/^[A-Za-z0-9]{8,64}$/.test(key)) return { error: 'الـ API Key ناقص أو مش مظبوط (بيبدأ غالبًا بـ API).' };
  const bad = secretProblem(secret, key);
  if (bad) return { error: bad };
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

// ── دخول باللينك بطلب إذن (زي جوجل ميت) ──
// اللي معاه لينك المكالمة ومش من أعضاء المحادثة بيطلب إذن، وأي عضو يسمحله أو يرفض. الطلبات على مستند المحادثة (callKnocks) فالأعضاء بيشوفوها لحظيًا.
export const KNOCK_WAIT = 10 * 60e3, KNOCK_OK = 12 * 3600e3, KNOCK_NO = 2 * 60e3;
export const knockKey = email => 'k' + hash('knock|' + email).slice(0, 16); // مفتاح من غير نقط
const ms = at => at?.toMillis?.() ?? (at ? new Date(at).getTime() : 0);
// 'ok' اتسمحله · 'no' اترفض من شوية · 'wait' طلبه لسه مستني · 'none'
export function knockState(chat, email, now = Date.now()) {
  const k = chat?.callKnocks?.[knockKey(email)];
  if (!k || k.email !== email) return 'none';
  const age = now - ms(k.at);
  if (k.ok) return age < KNOCK_OK ? 'ok' : 'none';
  if (k.no) return age < KNOCK_NO ? 'no' : 'none';
  return age < KNOCK_WAIT ? 'wait' : 'none';
}
// الطلبات اللي لسه مستنية رد (للي في المكالمة)
export const openKnocks = (chat, now = Date.now()) => Object.entries(chat?.callKnocks || {})
  .filter(([, k]) => k && !k.ok && !k.no && now - ms(k.at) < KNOCK_WAIT).map(([key, k]) => ({ key, email: k.email, name: k.name || 'عضو' }));

// ── تحكم المضيف: يكتم مايك حد أو يطلّعه (LiveKit RoomService بإذن roomAdmin قصير لغرفة المحادثة دي بس) ──
// d = { act: 'mute' | 'kick', targets: [{ identity, sid }] } · بيرجّع قايمة طلبات نضيفة (فاضية = الطلب مش مظبوط)
// إضافة ناس للمكالمة وهي شغالة: إيميلات نضيفة من غير تكرار ومن غيري، لحد 20
export const inviteList = (list, me = '') => [...new Set([].concat(list || []).map(e => String(e || '').trim().toLowerCase()))].filter(e => /^[^\s@~]{1,64}@[^\s@~]{1,80}$/.test(e) && e !== String(me).toLowerCase()).slice(0, 20);
export function hostActions(d = {}) {
  const act = d.act === 'mute' || d.act === 'kick' ? d.act : '';
  if (!act || !Array.isArray(d.targets)) return [];
  const out = [];
  for (const t of d.targets.slice(0, 60)) {
    const identity = String(t?.identity || ''), sid = String(t?.sid || '');
    if (!/^u-[0-9a-f]{16}-[a-z0-9]{1,12}$/i.test(identity)) return [];
    if (act === 'mute') { if (!/^TR_[A-Za-z0-9]{4,40}$/.test(sid)) return []; out.push({ path: 'MutePublishedTrack', body: { identity, track_sid: sid, muted: true } }); }
    else out.push({ path: 'RemoveParticipant', body: { identity } });
  }
  return out;
}
export async function hostRun(keys, chatId, actions, fetcher = fetch) {
  const room = roomOf(chatId), auth = 'Bearer ' + mintToken(keys, { video: { room, roomAdmin: true }, ttl: 60 });
  let done = 0;
  for (const a of actions) {
    try {
      const r = await fetcher(`${keys.url.replace(/^ws/, 'http')}/twirp/livekit.RoomService/${a.path}`, { method: 'POST', body: JSON.stringify({ room, ...a.body }), signal: AbortSignal.timeout(10e3), headers: { 'Content-Type': 'application/json', Authorization: auth } });
      if (r.ok) done++;
    } catch { /* اللي خرج قبل ما الطلب يوصل */ }
  }
  return { ok: done > 0, done };
}
