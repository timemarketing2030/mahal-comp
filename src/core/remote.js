// قراية داتا نظام تاني على Firebase بتاعه (زي تطبيق المبيعات) بنفس الشخص: السيرفر بيدّي مفتاح دخول (ssoToken)
// والقراية بتتم بصلاحيات الشخص ده في النظام ده، فمحدش بيشوف أكتر من اللي يشوفه في التطبيق نفسه.
const FBV = 'https://www.gstatic.com/firebasejs/12.9.0';
// إعدادات Firebase العامة (مش سرية) لكل نظام بيتفتح بالدخول الموحّد
export const REMOTE_APPS = {
  studio: { apiKey: 'AIzaSyAaeIPPorFgWsJOwf_k_79ZqwNg1h63f0o', authDomain: 'ajdad-studio.firebaseapp.com', projectId: 'ajdad-studio', appId: '1:732816416159:web:aa6a33dc401ab8bc2e31aa' },
  sales: { apiKey: 'AIzaSyDpEz0dfxRKBYGbPKUKIQUPDqaJZzg2P50', authDomain: 'ajdad-sales.firebaseapp.com', projectId: 'ajdad-sales', appId: '1:176114274142:web:bdc38922cb08f0a01ec9cf' },
};
const conns = {};
export function remoteDb(store, app) {
  if (!conns[app]) conns[app] = (async () => {
    const cfg = REMOTE_APPS[app]; if (!cfg) throw new Error('نظام مش معروف');
    const [{ initializeApp, getApps }, A, F] = await Promise.all([import(`${FBV}/firebase-app.js`), import(`${FBV}/firebase-auth.js`), import(`${FBV}/firebase-firestore.js`)]);
    const fb = getApps().find(a => a.name === app + '-ro') || initializeApp(cfg, app + '-ro');
    const auth = A.getAuth(fb);
    if (!auth.currentUser) { const { token } = await store.call('ssoToken', { app }); await A.signInWithCustomToken(auth, token); }
    const db = F.getFirestore(fb);
    const list = async (col, ...w) => (await F.getDocs(w.length ? F.query(F.collection(db, col), ...w) : F.collection(db, col))).docs.map(d => ({ id: d.id, ...d.data() }));
    const one = async (col, id) => { const s = await F.getDoc(F.doc(db, col, id)); return s.exists() ? { id: s.id, ...s.data() } : null; };
    return { F, db, list, one, email: auth.currentUser?.email, token: () => auth.currentUser.getIdToken() };
  })().catch(e => { delete conns[app]; throw e; });
  return conns[app];
}
