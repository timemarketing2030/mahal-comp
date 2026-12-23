// قراية داتا نظام تاني على Firebase بتاعه (زي تطبيق المبيعات) بنفس الشخص: السيرفر بيدّي مفتاح دخول (ssoToken)
// والقراية بتتم بصلاحيات الشخص ده في النظام ده، فمحدش بيشوف أكتر من اللي يشوفه في التطبيق نفسه.
const FBV = 'https://www.gstatic.com/firebasejs/12.9.0';
// إعدادات Firebase العامة (مش سرية) لكل نظام بيتفتح بالدخول الموحّد
export const REMOTE_APPS = {
  studio: { apiKey: 'AIzaSyAaeIPPorFgWsJOwf_k_79ZqwNg1h63f0o', authDomain: 'ajdad-studio.firebaseapp.com', projectId: 'ajdad-studio', appId: '1:732816416159:web:aa6a33dc401ab8bc2e31aa' },
  sales: { apiKey: 'AIzaSyDpEz0dfxRKBYGbPKUKIQUPDqaJZzg2P50', authDomain: 'ajdad-sales.firebaseapp.com', projectId: 'ajdad-sales', appId: '1:176114274142:web:bdc38922cb08f0a01ec9cf' },
};
const conns = {};
// استوديو المحتوى جوه المنصة (brand.modules.content.native): نفس واجهة remoteDb بس من قاعدة المنصة نفسها
// (brands/<b>/m/studio/…) من غير دخول على النظام القديم. الشرط الوحيد المدعوم هو اللي الشاشات بتستخدمه: == و >=.
export const studioNative = brand => !!brand?.modules?.content?.native;
function nativeStudio(store, brand, email) {
  const F = { where: (f, op, v) => ({ f, op, v }), Timestamp: { fromDate: d => d.toISOString() } };
  const val = v => v?.toDate ? v.toDate().toISOString() : v;
  const list = async (col, ...w) => {
    const eq = w.find(x => x.op === '=='), rest = w.filter(x => x !== eq);
    const docs = eq ? await store.mwhere(brand.id, 'studio', col, eq.f, eq.v) : await store.mdocs(brand.id, 'studio', col);
    return docs.filter(d => rest.every(x => x.op === '>=' ? val(d[x.f]) >= val(x.v) : x.op === '<=' ? val(d[x.f]) <= val(x.v) : true));
  };
  const one = async (col, id) => (col === 'rows' && id.startsWith('team__') ? await list(col, F.where('s', '==', 'الفريق')) : await list(col)).find(d => d.id === id) || null;
  return Promise.resolve({ F, list, one, email: String(email || '').toLowerCase(), native: true, brandId: brand.id, token: async () => { throw new Error('الإجراء ده لسه بيتنقل للمنصة.'); } });
}
// المبيعات جوه المنصة (brand.modules.sales.native): نفس واجهة قاعدة التطبيق القديم { F, db, list, one } بس على
// brands/<b>/m/sales/… في قاعدة المنصة وبدخول الشخص نفسه، فشاشات المبيعات مابتتغيرش.
export const salesNative = brand => !!brand?.modules?.sales?.native;
// القسم ليه بيانات يقراها؟ (من المنصة، أو من تطبيق قديم مربوط بالبراند)
export const salesReady = brand => salesNative(brand) || !!brand?.modules?.sales?.legacyUrl;
export function remoteDb(store, app, brand, email) {
  if (app === 'studio' && studioNative(brand)) return nativeStudio(store, brand, email);
  if (app === 'sales' && salesNative(brand)) return store.moduleDb ? Promise.resolve(store.moduleDb(brand.id, 'sales')) : Promise.reject(new Error('المبيعات محتاجة دخول حقيقي (مش الوضع التجريبي).'));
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
