// طبقة البيانات: نفس الدوال في الوضع التجريبي وفي Firebase.
// الأقسام بتكلم store بس، وماتعرفش البيانات جاية منين.
import { FIREBASE, WORKSPACE_ID, FIRESTORE_DB } from './config.js';
import { SEED } from '../demo/seed.js';

const FB = 'https://www.gstatic.com/firebasejs/12.9.0';

// ─────────────── الوضع التجريبي ───────────────
function demoStore() {
  const KEY = 'mahal_demo_v2';
  const load = () => JSON.parse(localStorage.getItem(KEY) || 'null') || structuredClone(SEED);
  let db = load();
  const save = () => localStorage.setItem(KEY, JSON.stringify(db));
  let user = JSON.parse(localStorage.getItem(KEY + '_user') || 'null');
  const subs = new Set();
  const notify = () => subs.forEach(f => f(user));

  return {
    mode: 'demo',
    onAuth(cb) { subs.add(cb); cb(user); return () => subs.delete(cb); },
    async signIn(email) {
      const m = db.members.find(x => x.email === email);
      user = m ? { email: m.email, name: m.name } : null;
      localStorage.setItem(KEY + '_user', JSON.stringify(user)); notify();
    },
    async signOut() { user = null; localStorage.removeItem(KEY + '_user'); notify(); },
    demoPeople: () => db.members,
    resetDemo() { localStorage.removeItem(KEY); db = load(); },

    async workspace() { return db.workspace; },
    async brands() { return db.brands; },
    async saveBrand(b, what) { const i = db.brands.findIndex(x => x.id === b.id); i < 0 ? db.brands.push(b) : (db.brands[i] = b); save(); this.log('brand', what || 'عدّل إعدادات البراند', { brandId: b.id }); },
    async member(email) { return db.members.find(m => m.email === email) || null; },
    async members() { return db.members; },
    async saveMember(m, what) { const i = db.members.findIndex(x => x.email === m.email); i < 0 ? db.members.push(m) : (db.members[i] = m); save(); this.log('team', what || 'عدّل صلاحيات ' + (m.name || m.email), { target: m.email }); },
    async deleteMember(email) { db.members = db.members.filter(m => m.email !== email); save(); this.log('team', 'شال ' + email + ' من الفريق', { target: email }); },
    async events({ limit = 300 } = {}) { return (db.events || []).slice(-limit).reverse(); },
    async orders(brandId, { limit = 100 } = {}) {
      return db.orders.filter(o => o.brandId === brandId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
    },
    async mdocs(brandId, mod, coll) { return Object.entries(db.m?.[brandId]?.[mod]?.[coll] || {}).map(([id, v]) => ({ id, ...v })); },
    async setMdoc(brandId, mod, coll, id, data) { (((db.m ||= {})[brandId] ||= {})[mod] ||= {})[coll] ||= {}; db.m[brandId][mod][coll][id] = { ...data, at: new Date().toISOString(), by: user?.email }; save(); },
    async tasks(email) { return db.tasks.filter(t => t.assignee === email); },
    async emit(event) { (db.events ||= []).push({ ...event, at: new Date().toISOString() }); save(); },
    // في التجريبي الربط بيتمثّل بس: أي بيانات كاملة = نجاح
    async call(name, data) {
      if (name === 'getAdsDay') { const d = db.m?.[data.brandId]?.ads?.daily?.[data.date] || null; return { saved: d, sheet: null, locked: (Date.now() - Date.parse(data.date)) / 864e5 > 3 }; }
      if (name === 'syncShares') return {};
      if (name === 'fulfillment') throw new Error('تجهيز الطلبات مش متاح في الوضع التجريبي.');
      if (name === 'provisionBrand') { const d = 'https://drive.google.com/'; const st = { folder: { url: d }, products: { url: d }, content: { url: d }, backup: { url: d }, sheet: { url: d } }; const bb = db.brands.find(x => x.id === data.brandId); if (bb) { bb.storage = st; save(); } return st; }
      if (name === 'saveAdsDay') { await this.setMdoc(data.brandId, 'ads', 'daily', data.date, { date: data.date, plat: data.plat, notes: data.notes, byName: user?.name }); return { ok: true, backup: null }; }
      const b = db.brands.find(x => x.id === data.brandId); const ch = b?.channels?.[data.index];
      if (!ch) throw new Error('القناة مش موجودة.');
      if (name === 'connectChannel') {
        if (Object.values(data.fields || {}).some(v => !v)) throw new Error('كمّل كل البيانات.');
        Object.assign(ch, { status: 'live', info: { account: data.fields.url || 'تجريبي', orders: 5 }, lastCheck: new Date().toISOString(), lastError: null });
      } else if (name === 'disconnectChannel') { ch.status = 'pending'; delete ch.info; }
      else if (name === 'syncNow') { ch.lastSync = new Date().toISOString(); ch.lastSyncCount = 0; save(); return { count: 0, error: null }; }
      save(); return { ok: true, info: ch.info };
    },
    async log(type, text, extra = {}) { if (user) await this.emit({ type, text, by: user.email, byName: user.name || '', ...extra }); },
  };
}

// ─────────────── Firebase ───────────────
async function firebaseStore() {
  const [{ initializeApp }, authM, fs, fnM] = await Promise.all([
    import(`${FB}/firebase-app.js`), import(`${FB}/firebase-auth.js`), import(`${FB}/firebase-firestore.js`), import(`${FB}/firebase-functions.js`),
  ]);
  const app = initializeApp(FIREBASE);
  const auth = authM.getAuth(app);
  const db = fs.initializeFirestore(app, { ignoreUndefinedProperties: true }, FIRESTORE_DB);
  const ws = (...p) => [`workspaces/${WORKSPACE_ID}`, ...p].join('/');
  const all = async (path, ...q) => (await fs.getDocs(q.length ? fs.query(fs.collection(db, path), ...q) : fs.collection(db, path)))
    .docs.map(d => ({ id: d.id, ...d.data() }));

  return {
    mode: 'firebase',
    onAuth(cb) {
      return authM.onAuthStateChanged(auth, u => cb(u ? { email: u.email.toLowerCase(), name: u.displayName, photo: u.photoURL } : null));
    },
    async signIn() { await authM.signInWithPopup(auth, new authM.GoogleAuthProvider()); },
    async signOut() { await authM.signOut(auth); },

    async workspace() { const s = await fs.getDoc(fs.doc(db, ws())); return s.exists() ? { id: s.id, ...s.data() } : { id: WORKSPACE_ID }; },
    async brands() { return all(ws('brands')); },
    // الحفظ بيكتب المستند كله (مش merge) عشان أي حاجة اتشالت تتشال فعلًا.
    async saveBrand(b, what) { const { id, ...rest } = b; await fs.setDoc(fs.doc(db, ws('brands', id)), rest); this.log('brand', what || 'عدّل إعدادات البراند', { brandId: id }); },
    async member(email) { const s = await fs.getDoc(fs.doc(db, ws('members', email))); return s.exists() ? { email, ...s.data() } : null; },
    async members() { return (await all(ws('members'))).map(m => ({ email: m.id, ...m })); },
    async saveMember(m, what) { const { email, id, ...rest } = m; await fs.setDoc(fs.doc(db, ws('members', email)), rest); this.log('team', what || 'عدّل صلاحيات ' + (m.name || email), { target: email }); this.call('syncShares', {}).catch(() => {}); },
    async deleteMember(email) { await fs.deleteDoc(fs.doc(db, ws('members', email))); this.log('team', 'شال ' + email + ' من الفريق', { target: email }); this.call('syncShares', {}).catch(() => {}); },
    async events({ limit = 300 } = {}) {
      return (await all(ws('events'), fs.orderBy('at', 'desc'), fs.limit(limit))).map(e => ({ ...e, at: e.at?.toDate?.().toISOString() || '' }));
    },
    async orders(brandId, { limit = 100 } = {}) {
      return all(ws('brands', brandId, 'orders'), fs.orderBy('createdAt', 'desc'), fs.limit(limit));
    },
    // بيانات الأقسام: brands/<b>/m/<module>/<collection>/<id>
    async mdocs(brandId, mod, coll) { return all(ws('brands', brandId, 'm', mod, coll)); },
    async setMdoc(brandId, mod, coll, id, data) { await fs.setDoc(fs.doc(db, ws('brands', brandId, 'm', mod, coll, id)), { ...data, at: new Date().toISOString(), by: user?.email || null }, { merge: true }); },
    async tasks(email) { return all(ws('tasks'), fs.where('assignee', '==', email), fs.where('done', '==', false)); },
    async emit(event) { await fs.addDoc(fs.collection(db, ws('events')), { ...event, at: fs.serverTimestamp() }); },
    // دوال السيرفر (الربط بالمنصات وغيره)
    async call(name, data) {
      try { return (await fnM.httpsCallable(fnM.getFunctions(app, 'europe-west1'), name)(data)).data; }
      catch (e) { throw new Error(e.message?.replace(/^.*?: /, '') || 'حصل خطأ في السيرفر.'); }
    },
    // سجل النشاط: مين عمل إيه وإمتى. المدير بس اللي يقرأه (firestore.rules).
    async log(type, text, extra = {}) {
      const u = auth.currentUser; if (!u) return;
      try { await this.emit({ type, text, by: u.email.toLowerCase(), byName: u.displayName || '', ...extra }); } catch (e) { console.warn('log', e); }
    },
  };
}

// ?demo في اللينك يفتح الوضع التجريبي حتى لو Firebase متوصل (للتجربة والعرض).
const DEMO = new URLSearchParams(location.search).has('demo');
export const store = FIREBASE && !DEMO ? await firebaseStore() : demoStore();
