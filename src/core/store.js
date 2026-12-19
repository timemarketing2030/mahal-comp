// طبقة البيانات: نفس الدوال في الوضع التجريبي وفي Firebase.
// الأقسام بتكلم store بس، وماتعرفش البيانات جاية منين.
import { FIREBASE, WORKSPACE_ID, FIRESTORE_DB } from './config.js';
import { SEED } from '../demo/seed.js';

const FB = 'https://www.gstatic.com/firebasejs/12.9.0';

// ─────────────── الوضع التجريبي ───────────────
function demoStore() {
  const KEY = 'mahal_demo_v1';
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
    async saveBrand(b) { const i = db.brands.findIndex(x => x.id === b.id); i < 0 ? db.brands.push(b) : (db.brands[i] = b); save(); },
    async member(email) { return db.members.find(m => m.email === email) || null; },
    async members() { return db.members; },
    async saveMember(m) { const i = db.members.findIndex(x => x.email === m.email); i < 0 ? db.members.push(m) : (db.members[i] = m); save(); },
    async orders(brandId, { limit = 100 } = {}) {
      return db.orders.filter(o => o.brandId === brandId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, limit);
    },
    async tasks(email) { return db.tasks.filter(t => t.assignee === email); },
    async emit(event) { (db.events ||= []).push({ ...event, at: new Date().toISOString() }); save(); },
  };
}

// ─────────────── Firebase ───────────────
async function firebaseStore() {
  const [{ initializeApp }, authM, fs] = await Promise.all([
    import(`${FB}/firebase-app.js`), import(`${FB}/firebase-auth.js`), import(`${FB}/firebase-firestore.js`),
  ]);
  const app = initializeApp(FIREBASE);
  const auth = authM.getAuth(app);
  const db = fs.getFirestore(app, FIRESTORE_DB);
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
    async saveBrand(b) { const { id, ...rest } = b; await fs.setDoc(fs.doc(db, ws('brands', id)), rest, { merge: true }); },
    async member(email) { const s = await fs.getDoc(fs.doc(db, ws('members', email))); return s.exists() ? { email, ...s.data() } : null; },
    async members() { return (await all(ws('members'))).map(m => ({ email: m.id, ...m })); },
    async saveMember(m) { const { email, ...rest } = m; await fs.setDoc(fs.doc(db, ws('members', email)), rest, { merge: true }); },
    async orders(brandId, { limit = 100 } = {}) {
      return all(ws('brands', brandId, 'orders'), fs.orderBy('createdAt', 'desc'), fs.limit(limit));
    },
    async tasks(email) { return all(ws('tasks'), fs.where('assignee', '==', email), fs.where('done', '==', false)); },
    async emit(event) { await fs.addDoc(fs.collection(db, ws('events')), { ...event, at: fs.serverTimestamp() }); },
  };
}

// ?demo في اللينك يفتح الوضع التجريبي حتى لو Firebase متوصل (للتجربة والعرض).
const DEMO = new URLSearchParams(location.search).has('demo');
export const store = FIREBASE && !DEMO ? await firebaseStore() : demoStore();
