// «درايف البراند» في إدارة البراند: ربط حساب جوجل بتاع البراند، فولدراته، تغيير الحساب، نسخ القديم، والمساحة. الصلاحية: مالك البراند أو مدير النظام (canConnect).
// الملفات الجديدة بتروح للحساب المربوط لوحدها (gdrive.js ← driveCall)، والنسخ في drive-move.js.
import { randomBytes } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { API, DriveError, authUrl, driveOf, exchange, forget, provision, refresh, tokRef } from './gdrive.js';
import { mover } from './drive-move.js';
import { canConnect, ownerCan, modRole } from './roles.js';
import { loadSettings } from './products-sync.js';

const DIRS = ['folder', 'products', 'content', 'backup'], FULL = 0.9, QUOTA_EVERY = 6 * 3600e3;
const idIn = s => (String(s || '').match(/[-\w]{25,}/) || [])[0] || null;
export const near = q => !!q?.limit && q.used / q.limit >= FULL;

export function brandDrive({ db, WS, HttpsError, log, notifyUsers, afterLink = async () => {}, relay, drive = driveOf, fetchFn = fetch }) {
  const moves = mover({ db, WS, relay, drive, fetchFn }), no = m => { throw new HttpsError('failed-precondition', m); };
  const bref = b => db.doc(`${WS}/brands/${b}`), brandOf = async b => (await bref(b).get()).data() || no('البراند مش موجود.');
  const secret = async () => (await db.doc(`${WS}/secrets/_oauthapp_google`).get()).data()?.clientSecret || no('سيكرت تطبيق جوجل مش متحفوظ. مدير النظام يحفظه من «الإدارة ← ربط الإعلانات».');
  const all = async () => (await db.collection(`${WS}/brands`).get()).docs.map(d => ({ id: d.id, ...d.data() }));
  const uses = (b, key) => b.storage?.drive?.key === key || (b.storage?.prev || []).some(p => p.key === key);
  const busy = m => ['run', 'link'].includes(m?.state);
  const wrap = fn => async (...a) => { try { return await fn(...a); } catch (e) { if (e instanceof DriveError) no(e.message); throw e; } };
  const about = async d => { const a = await d.call(`${API}/about`, { params: { fields: 'user(displayName,emailAddress,permissionId),storageQuota(limit,usage)' } }); return { user: a.user || {}, quota: { limit: Number(a.storageQuota?.limit) || 0, used: Number(a.storageQuota?.usage) || 0, at: new Date().toISOString() } }; };
  const dropTok = async key => { // آخر براند على الحساب ده؟ الإذن بيتلغي من عند جوجل كمان
    if ((await all()).some(b => uses(b, key))) return;
    const t = (await tokRef(key, db).get()).data(); await tokRef(key, db).delete(); forget(key);
    if (t?.refreshToken) await fetchFn('https://oauth2.googleapis.com/revoke', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: t.refreshToken }), signal: AbortSignal.timeout(15000) }).catch(() => {});
  };
  const tell = async (b, title, body, key) => {
    const to = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() })).filter(m => !m.disabled && (m.isAdmin || ownerCan(m, b, 'connect'))).map(m => m.email);
    await notifyUsers(to, { type: 'brand', key: `drive:${b}:${key}`, title, body, link: `#/${b}/brandadmin/drive`, brandId: b }, { email: 'system', name: 'المنصة' });
  };

  async function startMove(b, st, from, by) {
    const old = from === 'central' ? st.central : (st.prev || []).find(p => p.key === from); if (!old) no('مفيش ملفات قديمة تتنسخ.');
    const roots = ['products', 'content', ...(st.drive.backup ? ['backup'] : [])].filter(k => old[k]?.id && st[k]?.id).map(k => ({ id: old[k].id, to: st[k].id }));
    if (old.images && !roots.some(r => r.id === old.images)) roots.push({ id: old.images, to: st.products.id });
    if (!roots.length) no('مفيش ملفات قديمة تتنسخ.');
    await moves.start(b, { from, to: st.drive.key, roots, skip: [st.sheet?.id, old.copySheet?.id].filter(Boolean), by });
  }

  // رجوع موافقة جوجل: st = { brandId, by }. بيتربط الحساب، وبتتعمل الفولدرات، ولو كان فيه حساب قبله النسخ منه بيبدأ لوحده
  async function finish(st, code) {
    const b = st.brandId, me = (await db.doc(`${WS}/members/${st.by}`).get()).data(); if (!canConnect(me, b)) throw new Error('الربط لمالك البراند أو مدير النظام بس.');
    const brand = await brandOf(b), now = brand.storage || {}, tok = await exchange(code, await secret(), fetchFn);
    const hold = `new${randomBytes(6).toString('hex')}`; // التوكن مايتحفظش مكان الحساب غير لما نعرف رقمه
    await tokRef(hold, db).set(tok);
    try {
      const d = drive(hold, { store: db, fetchFn }), { user, quota } = await about(d), key = user.permissionId; if (!key) throw new Error('جوجل ماقالتش أنهي حساب. جرّب تاني.');
      const same = now.drive?.key === key;
      if (!same && busy((await moves.ref(b).get()).data())) throw new Error('فيه نسخ ملفات شغال. استنى يخلص أو وقّفه، وبعدها غيّر الدرايف.');
      const made = await provision(d, b, brand.name);
      await tokRef(key, db).set({ ...tok, email: user.emailAddress || '', at: new Date(), by: st.by }); forget(key);
      const back = { key, email: user.emailAddress || '', name: user.displayName || '', by: st.by, at: same ? now.drive.at : new Date().toISOString(), error: null, quota, backup: same && now.drive.backup === true }; // حساب جديد = النسخة مقفولة لحد ما حد يفتحها
      const pickDirs = x => Object.fromEntries(DIRS.filter(k => x[k]).map(k => [k, x[k]])), images = now.drive ? null : idIn((await loadSettings(db, `${WS}/brands/${b}`)).imagesRoot);
      const central = now.drive ? now.central || null : now.products?.id ? { ...pickDirs(now), ...(images ? { images } : {}) } : images ? { images } : null;
      const prev = [...(now.drive && !same ? [{ key: now.drive.key, email: now.drive.email, ...pickDirs(now), copySheet: now.copySheet || null }] : []), ...(now.prev || [])].filter(p => p.key !== key);
      const storage = { ...now, ...made, drive: back, central, prev, at: now.at || back.at };
      await bref(b).update({ storage }); refresh(b);
      let moving = false; if (now.drive && !same) { await startMove(b, storage, now.drive.key, st.by); moving = true; }
      await log(`${brand.name || b}: ${same ? 'اتجدد ربط درايف البراند' : now.drive ? 'اتغيّر درايف البراند' : 'اتربط درايف البراند'} (${back.email})`, b, { email: st.by, name: me.name || st.by });
      await afterLink(b, storage).catch(e => console.warn('drive shares', e.message));
      return { email: back.email, moving, same };
    } finally { await tokRef(hold, db).delete(); forget(hold); }
  }

  const actions = {
    async driveStatus(b, _d, by, me) {
      const brand = await brandOf(b), st = brand.storage || {}, m = (await moves.ref(b).get()).data() || null, dr = st.drive || null;
      const share = dr ? (await all()).filter(x => x.id !== b && !x.archived && uses(x, dr.key)) : [], see = x => me.isAdmin || me.isOwner || modRole(me, x.id, 'content') === 'manager';
      return { linked: !!dr, drive: dr && { email: dr.email, name: dr.name, at: dr.at, error: dr.error || null, quota: dr.quota || null, backup: dr.backup === true }, dirs: Object.fromEntries([...DIRS, 'copySheet'].filter(k => st[k] && (dr?.backup || !['backup', 'copySheet'].includes(k))).map(k => [k, st[k].url])),
        old: !!st.central && !st.copied, prev: (st.prev || []).map(p => p.email), shared: { names: share.filter(see).map(x => x.name || x.id), more: share.filter(x => !see(x)).length },
        move: m && { state: m.state, from: m.from === 'central' ? 'central' : (st.prev || []).find(p => p.key === m.from)?.email || '', n: m.n, of: m.of, bytes: m.bytes, failed: m.failed, skipped: m.skipped, error: m.error || null, at: m.at, doneAt: m.doneAt || null, fails: m.failed ? await moves.fails(b) : [] } };
    },
    async driveStart(b, _d, by) {
      await secret(); const nonce = randomBytes(18).toString('hex');
      await db.doc(`${WS}/secrets/_oauth_${nonce}`).set({ platform: 'drive', brandId: b, scope: b, by: by.email, exp: Date.now() + 15 * 6e4 });
      return { url: authUrl(nonce) };
    },
    // الفولدرات اتمسحت أو المساحة اتغيرت: بيراجع ويعمل الناقص
    async driveCheck(b, _d, by) {
      const brand = await brandOf(b), st = brand.storage || {}; if (!st.drive) no('الدرايف مش مربوط.');
      const d = drive(st.drive.key, { store: db, fetchFn }), { quota } = await about(d), made = await provision(d, b, brand.name), fresh = DIRS.filter(k => made[k].id !== st[k]?.id).length;
      await bref(b).update({ ...Object.fromEntries(Object.entries(made).map(([k, v]) => [`storage.${k}`, v])), 'storage.drive.quota': quota, 'storage.drive.error': null }); refresh(b);
      if (fresh) { await log(`${brand.name || b}: فولدرات الدرايف اتعملت من جديد`, b, by); await afterLink(b, { ...st, ...made }).catch(() => {}); }
      return { ok: true, fresh };
    },
    async driveMove(b, d, by) {
      const brand = await brandOf(b), st = brand.storage || {}, m = (await moves.ref(b).get()).data(); if (!st.drive) no('اربط درايف البراند الأول.');
      if (busy(m)) return { ok: true };
      if (m && m.to === st.drive.key && (m.state !== 'done' || m.failed)) { await moves.retry(b, true); return { ok: true }; } // يكمّل من مكان ما وقف
      const from = st.prev?.[0]?.key || (st.central && !st.copied ? 'central' : no('مفيش ملفات قديمة تتنسخ.'));
      await startMove(b, st, from, by.email); await log(`${brand.name || b}: بدأ نسخ الملفات القديمة لدرايف البراند`, b, by);
      return { ok: true };
    },
    // نسخة الباك أب (الطلبات والمصاريف ومرفقات الشات) تنزل على درايف البراند كمان؟ مقفولة لحد ما حد يفتحها، لأن صاحب الحساب بيشوفها كلها
    async driveBackup(b, d, by) {
      const brand = await brandOf(b), on = d.on === true; if (!brand.storage?.drive) no('الدرايف مش مربوط.');
      await bref(b).update({ 'storage.drive.backup': on }); refresh(b);
      await log(`${brand.name || b}: ${on ? 'نسخة الباك أب بقت تنزل على درايف البراند كمان' : 'نسخة الباك أب اتقفلت على درايف البراند'}`, b, by);
      return { ok: true };
    },
    async driveStop(b, _d, by) { const m = (await moves.ref(b).get()).data(); if (busy(m)) { await moves.stop(b); await log('وقّف نسخ ملفات الدرايف', b, by); } return { ok: true }; },
    async driveOff(b, _d, by) {
      const brand = await brandOf(b), st = brand.storage || {}; if (!st.drive) return { ok: true };
      if (busy((await moves.ref(b).get()).data())) no('فيه نسخ ملفات شغال. استنى يخلص أو وقّفه الأول.');
      const keys = [st.drive.key, ...(st.prev || []).map(p => p.key)], { images, ...c } = st.central || {}, storage = { ...c, ...(st.sheet ? { sheet: st.sheet } : {}), at: st.at || null, autoShare: st.autoShare === true };
      const set = db.doc(`${WS}/brands/${b}/m/products/config/settings`), cur = idIn((await set.get()).data()?.imagesRoot);
      if (cur && cur === st.products?.id) await set.update({ imagesRoot: images || '' }); // النسخ كان حوّل فولدر الصور للحساب اللي اتفصل
      await bref(b).update({ storage: storage.folder || storage.sheet ? storage : FieldValue.delete() }); refresh(b); await moves.ref(b).set({ state: 'off' });
      for (const k of keys) await dropTok(k);
      await log(`${brand.name || b}: اتفصل درايف البراند (${st.drive.email})`, b, by);
      return { ok: true };
    },
  };

  // كل 5 دقايق: يكمّل النسخ، ويراجع المساحة والربط كل كام ساعة
  async function tick() {
    const list = (await all()).filter(b => b.storage?.drive), end = Date.now() + 420e3, seen = new Map();
    for (const b of list) {
      const dr = b.storage.drive; if (Date.now() - Date.parse(dr.quota?.at || 0) < QUOTA_EVERY) continue;
      if (!seen.has(dr.key)) seen.set(dr.key, await about(drive(dr.key, { store: db, fetchFn })).then(a => ({ quota: a.quota, error: null }), e => ({ quota: { ...(dr.quota || {}), at: new Date().toISOString() }, error: e.code === 'auth' ? e.message : dr.error || null })));
      const s = seen.get(dr.key), warn = near(s.quota);
      await db.runTransaction(async tx => { if ((await tx.get(bref(b.id))).data()?.storage?.drive?.key === dr.key) tx.update(bref(b.id), { 'storage.drive.quota': s.quota, 'storage.drive.error': s.error, 'storage.drive.warned': warn }); });
      if (s.error && !dr.error) await tell(b.id, `☁️ درايف ${b.name || b.id} محتاج يتربط تاني`, 'الملفات الجديدة واقفة لحد ما تربطه من «إدارة البراند ← درايف البراند».', 'auth');
      else if (warn && !dr.warned) await tell(b.id, `☁️ درايف ${b.name || b.id} قرّب يتملي`, `اتملى ${Math.round(s.quota.used / s.quota.limit * 100)}%. كبّر المساحة أو غيّر الدرايف قبل ما الرفع يقف.`, 'full');
    }
    for (const b of list) {
      const left = end - Date.now(); if (left < 30e3) break;
      const m = await moves.step(b.id, left).catch(e => { console.error('drive move', b.id, e.message); return null; }); if (!m) continue;
      if (m.state === 'wait') await tell(b.id, `☁️ نسخ ملفات ${b.name || b.id} وقف`, m.error, 'move');
      if (m.state !== 'done') continue;
      if (!m.failed) { const st = (await brandOf(b.id)).storage; // مفيش حاجة فضلت في القديم: الحساب القديم مابقاش لازم
        if (m.from === 'central') await bref(b.id).update({ 'storage.copied': true }); else { await bref(b.id).update({ 'storage.prev': (st.prev || []).filter(p => p.key !== m.from) }); refresh(b.id); await dropTok(m.from); } }
      await tell(b.id, `☁️ ملفات ${b.name || b.id} اتنسخت على درايفه`, m.failed ? `${m.n} ملف اتنسخ، و${m.failed} ماتنسخش. افتح الصفحة وجرّبهم تاني.` : `${m.n} ملف اتنسخ. القديم لسه في مكانه زي ما هو.`, 'move');
    }
  }
  return { actions: Object.fromEntries(Object.entries(actions).map(([k, f]) => [k, wrap(f)])), finish, tick, moves };
}
