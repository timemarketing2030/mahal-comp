// دخول واحد: المنصة بتدّي كل نظام قديم (اللي على مشروع Firebase تاني) مفتاح دخول لنفس الشخص بإيميله،
// فمحدش يحتاج يسجّل دخول تاني جوه النظام. صلاحيات النظام نفسه (الفريق والأدوار جواه) زي ما هي.
import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

export const SSO_APPS = {
  sales: { projectId: 'ajdad-sales', sa: 'firebase-adminsdk-fbsvc@ajdad-sales.iam.gserviceaccount.com', module: 'sales' },
  studio: { projectId: 'ajdad-studio', sa: 'firebase-adminsdk-fbsvc@ajdad-studio.iam.gserviceaccount.com', module: 'content' },
  products: { projectId: 'ajdad-products', sa: 'firebase-adminsdk-fbsvc@ajdad-products.iam.gserviceaccount.com', module: 'products' },
};

function appFor(key) {
  const cfg = SSO_APPS[key];
  const name = 'sso-' + key;
  return getApps().find(a => a.name === name) || initializeApp({ projectId: cfg.projectId, serviceAccountId: cfg.sa }, name);
}

export async function mintFor(key, email, name) {
  const auth = getAuth(appFor(key));
  let user;
  try { user = await auth.getUserByEmail(email); }
  catch (e) {
    if (e.code !== 'auth/user-not-found') throw e;
    user = await auth.createUser({ email, emailVerified: true, displayName: name || undefined });
  }
  if (!user.emailVerified) await auth.updateUser(user.uid, { emailVerified: true }); // الإيميل اتأكد بدخول جوجل في المنصة
  return auth.createCustomToken(user.uid, { via: 'mahal' });
}

// تطبيق المبيعات بينادي سيرفر المنصة بمفتاح دخوله هو (ajdad-sales)، فبنتأكد منه هنا.
export async function verifyFor(key, idToken) {
  return getAuth(appFor(key)).verifyIdToken(idToken);
}
