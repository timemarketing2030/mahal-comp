// البصمة في المتصفح (WebAuthn). السيرفر هو اللي بيتأكد (functions/src/passkey.js).
// البصمة/الوش/قفل الشاشة بيفضلوا على الموبايل؛ اللي بيتبعت توقيع بس.
import { deviceName } from './store.js';

const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

export const passkeySupported = () => !!(window.PublicKeyCredential && navigator.credentials?.create);
export async function platformAvailable() {
  try { return passkeySupported() && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch { return false; }
}

// الأجهزة اللي اتسجل عليها بصمة: نفتكرها عشان نعرض زرار البصمة أول حاجة في شاشة الدخول
const LS = 'mahal_passkeys';
export const knownPasskeys = () => JSON.parse(localStorage.getItem(LS) || '[]');
const remember = (email, id) => localStorage.setItem(LS, JSON.stringify([...knownPasskeys().filter(x => x.id !== id), { email, id }]));
export const forgetPasskey = id => localStorage.setItem(LS, JSON.stringify(knownPasskeys().filter(x => x.id !== id)));

const friendly = e => {
  if (e?.name === 'NotAllowedError') return new Error('اتلغت أو الوقت خلص. جرّب تاني.');
  if (e?.name === 'InvalidStateError') return new Error('الجهاز ده عليه بصمة متسجلة لحسابك بالفعل.');
  if (e?.name === 'SecurityError') return new Error('البصمة شغالة من لينك المنصة الأساسي بس.');
  return e instanceof Error ? e : new Error(String(e));
};

export async function registerPasskey(store, email) {
  const o = await store.call('passkeyOptions', { mode: 'register' });
  let cred;
  try {
    cred = await navigator.credentials.create({ publicKey: {
      rp: { name: 'Mahal Comp', id: location.hostname },
      user: { id: fromB64u(o.user.id), name: o.user.name, displayName: o.user.displayName },
      challenge: fromB64u(o.challenge),
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -8 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      excludeCredentials: (o.credIds || []).map(id => ({ type: 'public-key', id: fromB64u(id) })),
      attestation: 'none', timeout: 90000,
    } });
  } catch (e) { throw friendly(e); }
  const r = cred.response;
  if (!r.getPublicKey || !r.getPublicKey()) throw new Error('المتصفح ده قديم ومش بيدعم البصمة. حدّثه وجرّب تاني.');
  await store.call('passkeyRegister', { id: o.id, device: deviceName(), credential: {
    id: cred.id, alg: r.getPublicKeyAlgorithm(), publicKey: b64u(r.getPublicKey()),
    authenticatorData: b64u(r.getAuthenticatorData()), clientDataJSON: b64u(r.clientDataJSON),
  } });
  remember(email, cred.id);
  return cred.id;
}

async function assertion(store, mode, allow) {
  const o = await store.call('passkeyOptions', { mode });
  let cred;
  try {
    cred = await navigator.credentials.get({ publicKey: {
      challenge: fromB64u(o.challenge), rpId: location.hostname, userVerification: 'required', timeout: 90000,
      ...(allow?.length ? { allowCredentials: allow.map(id => ({ type: 'public-key', id: fromB64u(id) })) } : {}),
    } });
  } catch (e) { throw friendly(e); }
  const r = cred.response;
  return { id: o.id, credential: { id: cred.id, authenticatorData: b64u(r.authenticatorData), clientDataJSON: b64u(r.clientDataJSON), signature: b64u(r.signature) } };
}

// دخول كامل بالبصمة (من غير جوجل)
export async function loginWithPasskey(store) {
  const a = await assertion(store, 'login');
  const { token, email } = await store.call('passkeyLogin', a);
  remember(email, a.credential.id);
  sessionStorage.setItem('mahal_method', 'passkey');
  await store.signInWithToken(token);
}

// فتح قفل التطبيق بالبصمة (الشخص داخل بالفعل)
export async function unlockWithPasskey(store, email) {
  const ids = knownPasskeys().filter(x => x.email === email).map(x => x.id);
  const a = await assertion(store, 'unlock', ids);
  await store.call('passkeyLogin', { ...a, unlock: true });
}
