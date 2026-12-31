import { loadLight } from './light-media.js';
// قراية داتا نظام تاني على Firebase بتاعه (زي تطبيق المبيعات) بنفس الشخص: السيرفر بيدّي مفتاح دخول (ssoToken)
// والقراية بتتم بصلاحيات الشخص ده في النظام ده، فمحدش بيشوف أكتر من اللي يشوفه في التطبيق نفسه.
const FBV = 'https://www.gstatic.com/firebasejs/12.9.0';
// إعدادات Firebase العامة (مش سرية) لكل نظام بيتفتح بالدخول الموحّد
export const REMOTE_APPS = {
  studio: { apiKey: 'AIzaSyAaeIPPorFgWsJOwf_k_79ZqwNg1h63f0o', authDomain: 'ajdad-studio.firebaseapp.com', projectId: 'ajdad-studio', appId: '1:732816416159:web:aa6a33dc401ab8bc2e31aa' },
  sales: { apiKey: 'AIzaSyDpEz0dfxRKBYGbPKUKIQUPDqaJZzg2P50', authDomain: 'ajdad-sales.firebaseapp.com', projectId: 'ajdad-sales', appId: '1:176114274142:web:bdc38922cb08f0a01ec9cf' },
};
const conns = {};
// استوديو المحتوى جوه المنصة: أي براند مالوش استوديو قديم مربوط (legacyUrl)، أو اتنقل (content.native): نفس واجهة remoteDb بس من قاعدة المنصة نفسها
// (brands/<b>/m/studio/…) من غير دخول على النظام القديم. الشرط الوحيد المدعوم هو اللي الشاشات بتستخدمه: == و >=.
const own = m => !!m && !!(m.native || !m.legacyUrl);
export const studioNative = brand => own(brand?.modules?.content);
const asked = new Set(), LIGHT = ['الأفكار', 'مكتبة الميديا'];
function nativeStudio(store, brand, email) {
  const F = { where: (f, op, v) => ({ f, op, v }), Timestamp: { fromDate: d => d.toISOString() } };
  const val = v => v?.toDate ? v.toDate().toISOString() : v;
  const list = async (col, ...w) => {
    const eq = w.find(x => x.op === '=='), rest = w.filter(x => x !== eq);
    const [got] = await Promise.all([eq ? store.mwhere(brand.id, 'studio', col, eq.f, eq.v) : store.mdocs(brand.id, 'studio', col), col === 'rows' && LIGHT.includes(eq?.v) ? loadLight(store, brand.id) : null]);
    const docs = col === 'rows' ? got.map(d => ({ ...d, b: brand.id })) : got; // b = براند القطعة، عشان نسخها الخفيفة
    return docs.filter(d => rest.every(x => x.op === '>=' ? val(d[x.f]) >= val(x.v) : x.op === '<=' ? val(d[x.f]) <= val(x.v) : true));
  };
  const find = async (col, id) => (col === 'rows' && id.startsWith('team__') ? await list(col, F.where('s', '==', 'الفريق')) : await list(col)).find(d => d.id === id) || null;
  // عضو ليه دور في القسم ولسه مالوش صف في فريق الاستوديو (براند جديد أو عضو جديد): السيرفر بيعمله من دوره، مرة واحدة في الجلسة
  const one = async (col, id) => {
    const r = await find(col, id), k = brand.id + id;
    if (r || col !== 'rows' || !id.startsWith('team__') || !store.call || asked.has(k)) return r;
    asked.add(k);
    try { await store.call('studio', { brandId: brand.id, action: 'teamSync' }); } catch { return null; }
    return find(col, id);
  };
  return Promise.resolve({ F, list, one, email: String(email || '').toLowerCase(), native: true, brandId: brand.id, token: async () => { throw new Error('الإجراء ده لسه بيتنقل للمنصة.'); } });
}
// المبيعات جوه المنصة (مالوش تطبيق قديم مربوط، أو اتنقل: sales.native): نفس واجهة قاعدة التطبيق القديم { F, db, list, one } بس على
// brands/<b>/m/sales/… في قاعدة المنصة وبدخول الشخص نفسه، فشاشات المبيعات مابتتغيرش.
export const salesNative = brand => own(brand?.modules?.sales);
// القسم ليه بيانات يقراها؟ (من المنصة، أو من تطبيق قديم مربوط بالبراند)
export const salesReady = brand => !!brand?.modules?.sales;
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
