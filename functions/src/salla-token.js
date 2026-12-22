// مفتاح سلة: صالح 14 يوم، ومفتاح التجديد شهر وبيتستخدم مرة واحدة بس (لو اتستخدم مرتين سلة بتلغي الاتنين).
// عشان كده فيه صاحب واحد للمفتاح: اللي سلة بتبعتله app.store.authorize.
//   المفتاح مشترك (sharedDoc) = نظام تاني هو صاحبه: المنصة بتنبّه قبل ما يخلص، ومابتجدّدش أبدًا.
//   المفتاح عند المنصة = بتجدّده لوحدها لو Client ID وSecret متسجلين، محاولة واحدة لكل مفتاح تجديد، وإلا بتنبّه.
import { getFirestore } from 'firebase-admin/firestore';

export const TOKEN_URL = 'https://accounts.salla.sa/oauth2/token';
const DAY = 864e5;
export const RENEW_DAYS = 4;

// expires من سلة ثواني، وممكن يبقى ملّي ثانية أو تاريخ
export function expMs(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (Number.isFinite(n) && n > 0) return n < 1e12 ? n * 1000 : n;
  return Date.parse(v) || null;
}
const parseShared = d => { try { return { ...d, ...JSON.parse(d.json) }; } catch { return d || {}; } };

// حالة المفتاح من غير المفتاح نفسه
export async function tokenState(secret, app, sharedDb) {
  if (!secret) return null;
  if (secret.sharedDoc) {
    const d = parseShared((await (sharedDb || getFirestore()).doc(secret.sharedDoc).get()).data());
    return { owner: 'shared', expires: expMs(d.expires ?? d.expires_at ?? d.data?.expires), auto: false };
  }
  return { owner: 'mahal', expires: expMs(secret.expires), auto: !!(secret.refreshToken && app?.clientId && app?.clientSecret && !secret.refreshFailed), failed: secret.refreshFailed || null };
}
// none = لسه بدري · renew = نجدّد · warn = محتاج حد يجدّده
export function tokenAction(s, now = Date.now()) {
  if (!s?.expires || s.expires - now > RENEW_DAYS * DAY) return 'none';
  return s.auto ? 'renew' : 'warn';
}

// نسخة المفتاح للأنظمة القديمة اللي لسه بتقراه من المكان المشترك، من غير مفتاح التجديد عشان مايتجدّدش من مكانين
export const mirrorJson = (s, scope) => JSON.stringify({ access_token: s.accessToken, expires: Math.round((expMs(s.expires) || 0) / 1000) || null, scope: scope || null, merchant: s.merchant || null, by: 'mahal' });
export async function mirrorToken(secret, scope, sharedDb) {
  if (secret.mirrorDoc) await (sharedDb || getFirestore()).doc(secret.mirrorDoc).set({ json: mirrorJson(secret, scope), updatedAt: new Date() }, { merge: true });
}

// تجديد واحد بس لكل مفتاح تجديد: بنعلّم «اتجرّب» في معاملة قبل ما نكلّم سلة، فمفيش تشغيلتين يستخدموه مع بعض،
// ولو الرد ضاع أو اترفض مابنعيدش بنفس المفتاح.
export async function renewToken(db, ref, app, { sharedDb, now = Date.now() } = {}) {
  const s = await db.runTransaction(async tx => {
    const d = (await tx.get(ref)).data();
    if (!d?.refreshToken || d.sharedDoc || d.refreshFailed || (expMs(d.expires) || 0) - now > RENEW_DAYS * DAY) return null;
    tx.update(ref, { refreshFailed: 'التجديد بدأ وماكملش' });
    return d;
  });
  if (!s) return { skipped: true };
  let r, body = null;
  try {
    r = await fetch(TOKEN_URL, { method: 'POST', signal: AbortSignal.timeout(30000), headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: s.refreshToken, client_id: app.clientId, client_secret: app.clientSecret }).toString() });
    body = await r.json().catch(() => null);
  } catch { r = null; }
  if (!r?.ok || !body?.access_token) {
    const error = r ? `سلة رفضت التجديد (${r.status}${body?.error ? ' ' + String(body.error).slice(0, 60) : ''})` : 'سلة ماردّتش على التجديد';
    await ref.update({ refreshFailed: error });
    return { ok: false, error };
  }
  const next = { accessToken: body.access_token, refreshToken: body.refresh_token || null, expires: Math.round(now / 1000) + (Number(body.expires_in) || 14 * 86400), refreshFailed: null, renewedAt: new Date(now) };
  await ref.update(next);
  await mirrorToken({ ...s, ...next }, body.scope, sharedDb).catch(e => console.warn('token mirror', e.message));
  return { ok: true, expires: next.expires * 1000 };
}
