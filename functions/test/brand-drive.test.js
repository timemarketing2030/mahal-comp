// درايف البراند: المربوط على درايفه والباقي على الوسيط، الربط وتغيير الحساب، ونسخ القديم من غير مسح. جوجل هنا وهمي (fetch) بنفس ردوده
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIONS, DIR, DRIVE_SCOPE, GSHEET, client, driveCall, refresh, streamTo } from '../src/gdrive.js';
import { brandDrive } from '../src/brand-drive.js';
import { mover, swapIds } from '../src/drive-move.js';
import { planRequests, sheetRead, sheetState, backupTabs } from '../src/gsheet.js';
import { srcSig, driveImageUrl } from '../src/products.js';

const WS = 'workspaces/mahal';
class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
const res = (status, body, headers = {}) => new Response(status === 308 || status === 204 ? null : typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body ?? {}), { status: status === 308 ? 200 : status, headers });
const r308 = range => ({ status: 308, ok: false, headers: new Headers(range ? { range } : {}), text: async () => '' });

// Firestore وهمي: مسارات ← بيانات
function fakeDb(D) {
  const put = (o, v) => { for (const [k, x] of Object.entries(v)) { const s = k.split('.'), l = s.pop(), t = s.reduce((a, y) => (a[y] ||= {}), o); if (x?.constructor?.name === 'DeleteTransform') delete t[l]; else t[l] = x; } };
  const snap = p => ({ id: p.split('/').pop(), ref: doc(p), exists: p in D, data: () => D[p] && structuredClone(D[p]) });
  const doc = path => ({ path, id: path.split('/').pop(), collection: c => col(`${path}/${c}`), get: async () => snap(path), set: async (v, o) => { D[path] = { ...(o?.merge ? D[path] : {}), ...structuredClone(v) }; }, delete: async () => { delete D[path]; },
    update: async v => { if (!D[path]) throw new Error('NOT_FOUND ' + path); put(D[path], v); }, listCollections: async () => [...new Set(Object.keys(D).filter(k => k.startsWith(path + '/')).map(k => k.slice(path.length + 1).split('/')).filter(s => s.length > 1).map(s => s[0]))].map(c => col(`${path}/${c}`)) });
  const col = (path, f = [], n = Infinity, after = null) => ({ doc: id => doc(`${path}/${id}`), where: (k, _o, v) => col(path, [...f, [k, v]], n, after), limit: x => col(path, f, x, after), orderBy: () => col(path, f, n, after), startAfter: d => col(path, f, n, d.id),
    listDocuments: async () => [...new Set(Object.keys(D).filter(k => k.startsWith(path + '/')).map(k => k.slice(path.length + 1).split('/')[0]))].map(id => doc(`${path}/${id}`)),
    get: async () => { const docs = Object.keys(D).filter(k => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/') && f.every(([a, v]) => D[k][a] === v)).sort().filter(k => !after || k.split('/').pop() > after).slice(0, n).map(snap); return { docs, size: docs.length }; } });
  const db = { doc, collection: col, getAll: async (...l) => l.map(r => snap(r.path)), batch: () => { const q = []; return { set: (r, v, o) => q.push(() => r.set(v, o)), update: (r, v) => q.push(() => r.update(v)), delete: r => q.push(() => r.delete()), commit: async () => { for (const x of q) await x(); } }; } };
  db.runTransaction = async f => { const q = [], o = await f({ get: r => r.get(), update: (r, v) => q.push(() => r.update(v)), set: (r, v) => q.push(() => r.set(v)) }); for (const x of q) await x(); return o; };
  return db;
}
// جوجل وهمي: كل توكن = حساب، وكل حساب بيشوف ملفاته بس
function fakeGoogle() {
  const A = {}, acc = t => A[t] ||= { files: {}, n: 0, quota: { limit: '1000', usage: '100' } }, sessions = {}, log = []; let full = false;
  const mk = (a, t, m, body) => { const id = `${t}_${'x'.repeat(24)}${++a.n}`; return a.files[id] = { id, name: m.name, mimeType: m.mimeType || 'application/octet-stream', parents: m.parents || ['root'], appProperties: m.appProperties || {}, permissions: [], body: body || Buffer.alloc(0), size: String(body?.length || 0), webViewLink: 'https://drive/' + id }; };
  const match = (f, query) => query.split(' and ').every(c => { let m;
    if ((m = /^'(.+)' in parents$/.exec(c))) return f.parents.includes(m[1]); if (c === 'trashed = false') return !f.trashed;
    if ((m = /^mimeType (!?=) '(.+)'$/.exec(c))) return (f.mimeType === m[2]) === (m[1] === '='); if ((m = /^name = '(.*)'$/.exec(c))) return f.name === m[1]; if ((m = /^name contains '(.*)'$/.exec(c))) return f.name.includes(m[1]);
    throw new Error('query? ' + c); });
  const split = s => { const keep = []; const t = s.replace(/appProperties has \{ key='(.*?)' and value='(.*?)' \}/g, (_, k, v) => { keep.push([k, v]); return 'trashed = false'; }); return f => keep.every(([k, v]) => f.appProperties[k] === v) && match(f, t); };
  const fetchFn = async (href, o = {}) => {
    const u = new URL(href), t = (o.headers?.Authorization || '').slice(7), a = acc(t), p = u.pathname; log.push(`${o.method || 'GET'} ${p}`);
    if (u.host === 'oauth2.googleapis.com') { if (p === '/revoke') return res(200); const b = o.body; return res(200, { access_token: b.get('code') || b.get('refresh_token'), refresh_token: b.get('code') || undefined, expires_in: 3600, scope: DRIVE_SCOPE }); }
    if (p.startsWith('/upload/')) {
      if (o.method === 'PUT') { const s = sessions[u.searchParams.get('s')], [, from, , total] = /bytes (\*|\d+)(-\d+)?\/(\d+)/.exec(o.headers['Content-Range']); if (!s) return res(404); if (from !== '*') { assert.equal(+from, s.buf.length); s.buf = Buffer.concat([s.buf, o.body]); } if (s.buf.length < +total) return r308(s.buf.length ? `bytes=0-${s.buf.length - 1}` : null); return res(200, mk(acc(s.t), s.t, s.meta, s.buf)); }
      if (full) return res(403, { error: { message: 'x', errors: [{ reason: 'storageQuotaExceeded' }] } });
      if (u.searchParams.get('uploadType') === 'resumable') { const id = 's' + Object.keys(sessions).length; sessions[id] = { t, meta: JSON.parse(o.body), buf: Buffer.alloc(0) }; return res(200, {}, { location: `https://www.googleapis.com/upload/drive/v3/files?s=${id}` }); }
      const parts = o.body.toString('latin1').split('\r\n\r\n'); return res(200, mk(a, t, JSON.parse(Buffer.from(parts[1].split('\r\n--')[0], 'latin1').toString()), Buffer.from(parts[2].split('\r\n--')[0], 'latin1')));
    }
    if (p === '/drive/v3/about') return res(200, { user: { permissionId: t, emailAddress: t + '@g.com', displayName: t }, storageQuota: a.quota });
    if (p === '/drive/v3/files') { if (o.method === 'POST') return res(200, mk(a, t, JSON.parse(o.body))); return res(200, { files: Object.values(a.files).filter(split(u.searchParams.get('q'))) }); }
    const [, id, sub] = /files\/([^/]+)\/?(.*)$/.exec(p), f = a.files[id]; if (!f) return res(404, { error: { message: 'File not found' } });
    if (sub === 'permissions') { if (o.method === 'POST') f.permissions.push(JSON.parse(o.body)); return res(200, { permissions: f.permissions }); }
    if (sub === 'copy') return res(200, mk(a, t, { ...JSON.parse(o.body), mimeType: f.mimeType }, f.body));
    if (u.searchParams.get('alt')) { const [, s, e] = /bytes=(\d+)-(\d+)/.exec(o.headers.Range); return res(206 === 0 ? 200 : 206, new Uint8Array(f.body.subarray(+s, +e + 1))); }
    return res(200, f);
  };
  return { A, acc, mk: (t, m, b) => mk(acc(t), t, m, b), fetchFn, log, full: v => { full = v; } };
}
const boss = { isAdmin: true }, by = { email: 'boss@x.com', name: 'b' };
function setup() {
  const old = k => `central_${k}_${'0'.repeat(20)}`, D = { [`${WS}/members/boss@x.com`]: boss, [`${WS}/secrets/_oauthapp_google`]: { clientSecret: 's' } };
  for (const b of ['a1', 'a2']) D[`${WS}/brands/${b}`] = { name: 'براند ' + b, channels: [{ type: 'salla', status: 'live' }], storage: { folder: { id: old(b + 'f'), url: 'u' }, products: { id: old(b + 'p'), url: 'u' }, content: { id: old(b + 'c'), url: 'u' }, backup: { id: old(b + 'b'), url: 'u' }, sheet: { id: old(b + 's'), url: 'u' } } };
  const g = fakeGoogle(), db = fakeDb(D), sent = [], relayed = []; let central = {};
  const relay = async p => { relayed.push(p); if (p.action === 'driveTree') return { ok: true, items: central[p.id] || [] }; if (p.action === 'driveBytes') { const f = Object.values(central).flat().find(x => x.id === p.id); return f ? { ok: true, data: f.body.subarray(p.start, p.end + 1).toString('base64') } : { ok: false, error: 'الدرايف ردّ 404' }; } return { ok: true, via: 'relay', files: [] }; };
  const bd = brandDrive({ db, WS, HttpsError, log: async () => {}, notifyUsers: async (to, n) => sent.push(n), relay, fetchFn: g.fetchFn }), deps = { store: db, relay, fetchFn: g.fetchFn };
  const link = (b, who) => bd.finish({ brandId: b, by: 'boss@x.com' }, who), act = (b, a) => bd.actions[a](b, {}, by, boss);
  refresh('a1'); refresh('a2');
  return { D, g, db, bd, link, act, sent, relayed, old, call: (b, p) => driveCall(b, p, {}, deps), setCentral: c => { central = c; }, S: b => D[`${WS}/brands/${b}`].storage };
}

test('اللي مش رابط على الوسيط، والمربوط على درايفه بنفس الأوامر', async () => {
  const s = setup();
  assert.equal((await s.call('a1', { action: 'uploadStart', folderId: s.old('a1c'), name: 'x', size: 3 })).via, 'relay');
  await s.link('a1', 'acc1'); const st = s.S('a1'), F = s.g.acc('acc1').files;
  assert.deepEqual(['folder', 'products', 'content', 'backup'].map(k => F[st[k].id].name), ['براند a1', 'صور المنتجات', 'المحتوى', 'باك أب']);
  assert.equal(F[F[st.folder.id].parents[0]].name, 'Mahal Comp'); assert.equal(st.central.products.id, s.old('a1p')); assert.equal(st.sheet.id, s.old('a1s')); assert.equal(F[st.copySheet.id].mimeType, GSHEET);
  const n = s.relayed.length, up = await s.call('a1', { action: 'uploadStart', folderId: st.content.id, path: ['الاستوديو', 'M1', 'خام'], name: 'v.mp4', size: 5, mime: 'video/mp4' });
  const done = await s.call('a1', { action: 'uploadChunk', url: up.url, offset: 0, total: 5, data: Buffer.from('hello').toString('base64') });
  assert.ok(up.ok && done.done); assert.equal(F[done.file.id].parents[0], up.folder.id); assert.equal(s.relayed.length, n);
  const b = await s.call('a1', { action: 'driveBytes', id: done.file.id, start: 1, end: 3 }); assert.equal(Buffer.from(b.data, 'base64').toString(), 'ell');
  const img = await s.call('a1', { action: 'driveUpload', root: st.products.id, sku: 'A_1', name: 'عود', fileName: 'A.jpg', data: 'aGk=' }); assert.deepEqual(F[img.file.id].permissions, [{ role: 'reader', type: 'anyone' }]);
  await s.call('a1', { action: 'driveUpload', root: s.old('a1p'), sku: 'A_10', name: '', fileName: 'B.jpg', data: 'aGk=' }); // فولدر قديم اتقرا قبل الربط بلحظة
  const l = await s.call('a1', { action: 'driveImages', root: st.products.id, sku: 'A_1' }); assert.deepEqual(l.files.map(f => f.name), ['A.jpg']);
  assert.equal((await s.call('a2', { action: 'driveImages', root: s.old('a2p'), sku: 'A_1' })).via, 'relay');
  assert.ok(!JSON.stringify(s.D[`${WS}/brands/a1`]).includes('refreshToken')); assert.ok(s.D[`${WS}/secrets/_drive_acc1`].refreshToken);
  assert.equal(Object.keys(s.D).filter(k => k.includes('_drive_new')).length, 0);
});

test('ملف مش باين على درايف البراند بيتقرا من القديم، والخاص مابيتسحبش', async () => {
  const s = setup(); await s.link('a1', 'acc1'); const f = s.g.mk('acc1', { name: 'سر' }, Buffer.from('1')), id = f.id;
  assert.equal((await s.call('a1', { action: 'driveList', id, for: 'x@x.com' })).code, 'private');
  f.permissions.push({ type: 'user', emailAddress: 'X@x.com' }); assert.equal((await s.call('a1', { action: 'driveList', id, for: 'x@x.com' })).files[0].name, 'سر');
  assert.equal((await s.call('a1', { action: 'driveList', id: 'somewhere_else_0000000000000', for: '' })).via, 'relay');
  s.g.acc('acc1').files[s.S('a1').content.id].trashed = true; const r = await s.call('a1', { action: 'uploadStart', folderId: s.S('a1').content.id, name: 'x', size: 1 }); assert.equal(r.code, 'root');
  assert.equal((await s.act('a1', 'driveCheck')).fresh, 1); refresh('a1');
  s.g.full(true); assert.equal((await s.call('a1', { action: 'uploadStart', folderId: s.S('a1').content.id, name: 'x', size: 1 })).code, 'full');
});

test('ملف من لينك على حساب تاني بيتنسخ حتة حتة لفولدر البراند', async () => {
  const s = setup(); await s.link('a1', 'acc1'); const id = 'link_' + 'w'.repeat(24), body = Buffer.from('movie');
  const relay = async p => p.action === 'driveList' ? { ok: p.for === 'e@x', error: 'خاص', files: [{ id, name: 'm.mp4', type: 'video/mp4', size: 5 }] } : { ok: true, data: body.subarray(p.start, p.end + 1).toString('base64') };
  const go = who => driveCall('a1', { action: 'driveCopy', id, folderId: s.S('a1').content.id, path: ['الاستوديو'], name: 'm.mp4', for: who }, {}, { store: s.db, relay, fetchFn: s.g.fetchFn });
  const r = await go('e@x'), f = s.g.acc('acc1').files[r.id]; assert.ok(r.ok, r.error); assert.equal(f.body.toString(), 'movie'); assert.equal(f.mimeType, 'video/mp4'); assert.equal((await go('z@x')).ok, false);
  assert.equal(Object.keys(s.D).filter(k => k.includes('_driveup_')).length, 0);
});

test('نسخ القديم: شجرة كاملة، لينكات المنصة بتتحوّل، ومفيش مسح', async () => {
  const s = setup(); await s.link('a1', 'acc1'); const id = k => `old_${k}_${'z'.repeat(22)}`, file = (k, name, body, x = {}) => ({ id: id(k), name, type: 'image/jpeg', size: body.length, body: Buffer.from(body), ...x });
  s.setCentral({ [s.old('a1p')]: [{ id: id('dir'), name: 'A_1 — عود', type: DIR }, file('x', 'x.jpg', 'xxx')], [id('dir')]: [file('img', '1.jpg', 'pic', { pub: true })], [s.old('a1c')]: [{ id: id('form'), name: 'f', type: 'application/vnd.google-apps.form', size: 0 }], [s.old('a1b')]: [{ id: s.old('a1s'), name: 'شيت', type: GSHEET }] });
  const B = `${WS}/brands/a1/m`, it = { name: 'عود', images: [driveImageUrl(id('img'))], imageFiles: [{ id: id('img') }], price: 5 };
  Object.assign(s.D, { [`${B}/products/items/p1`]: it, [`${B}/studio/rows/ideas__1`]: { v: ['a', JSON.stringify([{ id: id('x') }])] }, [`${B}/studio/media/${id('img')}`]: { id: id('img'), thumb: 't' }, [`${WS}/tasks/t1`]: { brandId: 'a1', driveFiles: { f: id('x') } }, [`${WS}/tasks/t2`]: { brandId: 'a2', driveFiles: { f: id('x') } } });
  const before = srcSig(it); await s.act('a1', 'driveMove'); await assert.rejects(s.act('a1', 'driveOff'), /نسخ ملفات شغال/); await assert.rejects(s.link('a1', 'acc9'), /نسخ ملفات شغال/);
  await s.bd.tick(); const m = (await s.act('a1', 'driveStatus')); assert.deepEqual([m.move.state, m.move.n, m.move.failed, m.move.skipped, m.old], ['done', 2, 0, 1, false]);
  const F = s.g.acc('acc1').files, got = id2 => Object.values(F).find(f => f.appProperties.mahalSrc === id(id2));
  assert.equal(got('img').body.toString(), 'pic'); assert.equal(F[got('img').parents[0]].name, 'A_1 — عود'); assert.equal(F[got('dir').id].parents[0], s.S('a1').products.id); assert.equal(got('img').permissions[0].type, 'anyone'); assert.equal(got('x').permissions.length, 0);
  const p = s.D[`${B}/products/items/p1`]; assert.deepEqual(p.images, [driveImageUrl(got('img').id)]); assert.equal(p.perChannel.salla.src.price, before.price); assert.ok(p.perChannel.salla.src.images);
  assert.ok(s.D[`${B}/studio/rows/ideas__1`].v[1].includes(got('x').id)); assert.equal(s.D[`${B}/studio/media/${got('img').id}`].thumb, 't'); assert.equal(s.D[`${WS}/tasks/t1`].driveFiles.f, got('x').id); assert.equal(s.D[`${WS}/tasks/t2`].driveFiles.f, id('x'));
  assert.ok(s.relayed.every(x => ['driveTree', 'driveBytes'].includes(x.action))); assert.ok(s.sent.some(n => /اتنسخت/.test(n.title)));
});

test('ملف وقع: بيتجرّب، بيبان اسمه، والباقي بيكمّل', async () => {
  const s = setup(); await s.link('a1', 'acc1'); const bad = 'bad_' + 'q'.repeat(24);
  s.setCentral({ [s.old('a1p')]: [{ id: bad, name: 'خربان.mp4', type: 'video/mp4', size: 9, body: Buffer.alloc(0) }] }); await s.act('a1', 'driveMove'); await s.bd.tick();
  const st = await s.act('a1', 'driveStatus'); assert.equal(st.move.state, 'done'); assert.equal(st.move.failed, 1); assert.equal(st.move.fails[0].name, 'خربان.mp4'); assert.equal(st.old, true);
  s.setCentral({ [s.old('a1p')]: [{ id: bad, name: 'خربان.mp4', type: 'video/mp4', size: 9, body: Buffer.from('123456789') }] }); await s.act('a1', 'driveMove'); await s.bd.tick();
  const r = await s.act('a1', 'driveStatus'); assert.deepEqual([r.move.failed, r.move.n, r.old], [0, 1, false]);
});

test('المساحة خلصت وسط النسخ: بيقف ويبلّغ ويكمّل', async () => {
  const s = setup(); await s.link('a1', 'acc1'); s.setCentral({ [s.old('a1p')]: [{ id: 'k'.repeat(28), name: 'k', type: 'image/png', size: 2, body: Buffer.from('ok') }] });
  s.g.full(true); await s.act('a1', 'driveMove'); await s.bd.tick(); assert.equal((await s.act('a1', 'driveStatus')).move.state, 'wait'); assert.ok(s.sent.some(n => /وقف/.test(n.title)));
  s.g.full(false); await s.act('a1', 'driveMove'); await s.bd.tick(); assert.equal((await s.act('a1', 'driveStatus')).move.state, 'done');
});

test('تغيير الحساب: الجديد فورًا، والقديم بيتنسخ ويتفصل لوحده. وكذا براند على نفس الحساب مابيأثروش على بعض', async () => {
  const s = setup(); await s.link('a1', 'acc1'); await s.link('a2', 'acc1');
  assert.notEqual(s.S('a1').folder.id, s.S('a2').folder.id); const F = s.g.acc('acc1').files; assert.equal(F[s.S('a1').folder.id].parents[0], F[s.S('a2').folder.id].parents[0]);
  assert.deepEqual((await s.act('a1', 'driveStatus')).shared, { names: ['براند a2'], more: 0 });
  assert.deepEqual((await s.bd.actions.driveStatus('a1', {}, by, { brands: { a1: { manager: true, brandOwner: true } } })).shared, { names: [], more: 1 });
  const v = s.g.mk('acc1', { name: 'v', mimeType: 'video/mp4', parents: [s.S('a1').content.id] }, Buffer.from('vid')), same = s.S('a1').content.id;
  assert.equal((await s.link('a1', 'acc1')).same, true); assert.equal(s.S('a1').content.id, same); assert.equal(s.S('a1').prev.length, 0);
  assert.equal((await s.link('a1', 'acc2')).moving, true); refresh('a1'); assert.equal(s.S('a1').drive.key, 'acc2'); assert.ok(s.g.acc('acc2').files[s.S('a1').content.id]);
  assert.equal(Buffer.from((await s.call('a1', { action: 'driveBytes', id: v.id, start: 0, end: 2 })).data, 'base64').toString(), 'vid'); // لسه بيتقرا من القديم
  await s.bd.tick(); assert.equal(Object.values(s.g.acc('acc2').files).find(f => f.name === 'v').body.toString(), 'vid'); assert.ok(F[v.id]); assert.deepEqual(s.S('a1').prev, []);
  assert.ok(s.D[`${WS}/secrets/_drive_acc1`], 'a2 لسه عليه'); assert.ok(!s.g.log.some(l => /DELETE|revoke/.test(l)));
  await s.act('a2', 'driveOff'); assert.equal(s.D[`${WS}/secrets/_drive_acc1`], undefined); assert.ok(s.g.log.includes('POST /revoke')); assert.equal(s.S('a2').products.id, s.old('a2p')); assert.equal(s.S('a2').drive, undefined); assert.equal(s.S('a1').drive.key, 'acc2');
});

test('تنبيه المساحة مرة واحدة عند ٩٠٪', async () => {
  const s = setup(); await s.link('a1', 'acc1'); const age = () => { s.S('a1').drive.quota.at = '2020-01-01T00:00:00Z'; }; s.g.acc('acc1').quota.usage = '950';
  age(); await s.bd.tick(); age(); await s.bd.tick(); assert.equal(s.sent.filter(n => /قرّب يتملي/.test(n.title)).length, 1); assert.equal(s.S('a1').drive.quota.used, 950);
});

test('الرفع بيكمّل من مكان ما وقف', async () => {
  const g = fakeGoogle(), d = client(async () => 't', g.fetchFn), body = Buffer.alloc(7 * 1024 * 1024, 7), reads = []; let url = null, late = 0;
  const go = until => streamTo(d, { meta: { name: 'big' }, mime: 'a/b', size: body.length, read: async (a, b) => { reads.push(a); return body.subarray(a, b + 1); }, saved: url && { url }, save: async u => { url = u; }, until });
  const real = Date.now; Date.now = () => real() + (late++ ? 1e6 : 0); try { assert.equal(await go(real() + 5e5), null); } finally { Date.now = real; }
  assert.equal((await go(Infinity)).size, String(body.length)); assert.deepEqual(reads, [0, 6 * 1024 * 1024]);
});

test('تبديل الأرقام: أي نص أو مستند جوه بعضه، وغيره زي ما هو', () => {
  const a = 'a'.repeat(28), b = 'b'.repeat(28), m = new Map([[a, b]]), d = new Date(), o = { u: `https://drive.google.com/file/d/${a}/view`, l: [{ x: a }], d, n: 1 };
  assert.deepEqual(swapIds(o, m), { u: `https://drive.google.com/file/d/${b}/view`, l: [{ x: b }], d, n: 1 }); const same = { d, s: 'لا' }; assert.equal(swapIds(same, m), same);
});

test('شيت الخطة: الشكل، القراية بأرقام السطور، والحالة والقفل', async () => {
  const r = planRequests({ name: 'خطة', header: [], layout: { header: ['م', 'النوع', 'المنتج', 'رقم السطر'], title: 'خطة يناير', sections: [{ name: '', rows: [['1', 'ريل', 'عود']] }], cols: { type: 1, product: 2, rid: 3 }, spare: 2, style: { chips: { ريل: '#aa0000' } } }, products: [['عود', 'عود ملكي', 'https://x', 'https://i/1.jpg']], lists: { 1: ['ريل'] }, hide: [3] }, 0);
  const kinds = r.map(x => Object.keys(x)[0]); for (const k of ['addSheet', 'updateCells', 'setDataValidation', 'addConditionalFormatRule', 'mergeCells', 'updateDimensionProperties']) assert.ok(kinds.includes(k), k);
  assert.ok(JSON.stringify(r).includes('IMAGE(')); assert.ok(r.every(x => Object.keys(x).length === 1));
  const puts = [], rows = [['م', 'الفكرة', 'رقم السطر', 'الحالة'], ['1', 'س', 'r1', ''], ['2', 'ص', '', ''], ['3', '', '', '']];
  const d = { call: async (u, o = {}) => { if (o.method) { puts.push(o.json); return { replies: [{ addSheet: { properties: { sheetId: 9 } } }] }; } return /values/.test(u) ? { values: rows } : { properties: { title: 'خ' }, sheets: [{ properties: { sheetId: 0, title: 'الخطة', index: 0 } }] }; } };
  const x = await sheetRead(d, { id: 's', fillHead: 'رقم السطر' }); assert.match(x.values[2][2], /^r\w{10}$/); assert.equal(x.values[3][2], ''); assert.equal(puts[0].data[0].range, "'الخطة'!C3");
  puts.length = 0; assert.equal((await sheetState(d, { id: 's', beforeHead: 'رقم السطر', stateHead: 'الحالة', state: 'تمام', lock: true })).rows, 2); assert.deepEqual(puts[0].data[0].values, [['تمام'], ['تمام'], ['']]); assert.ok(puts[1].requests[0].addProtectedRange);
  puts.length = 0; assert.equal((await backupTabs(d, { sheetId: 's', tabs: [{ tab: 'الطلبات', header: ['أ'], rows: [[1], [null]] }] })).ok, true); assert.deepEqual(puts.find(p => p.data).data[0].values, [['أ'], [1], ['']]);
});

test('المشاركة: بتشيل اللي خرج من الفريق بس، ومابتلمسش حد صاحب الدرايف ضايفه', async () => {
  const have = [{ id: '1', type: 'user', role: 'owner', emailAddress: 'o@g' }, { id: '2', type: 'user', role: 'writer', emailAddress: 'gone@t' }, { id: '3', type: 'user', role: 'writer', emailAddress: 'friend@g' }], did = [];
  const d = { call: async (u, o = {}) => { if (o.method) did.push([o.method, u.split('/').pop()]); return { permissions: have }; }, share: async (id, p) => did.push(['ADD', p.emailAddress]) };
  await ACTIONS.syncShares(d, { known: ['gone@t', 'new@t'], folders: { a: { id: 'f', editors: ['new@t'], viewers: [] } } }); assert.deepEqual(did, [['DELETE', '2'], ['ADD', 'new@t']]);
});

test('نسخة الباك أب عند البراند تلقائي، وبتتقفل باختيار، وحساب جديد بيفتحها تاني', async () => {
  const s = setup(); await s.link('a1', 'acc1'); const st = () => s.act('a1', 'driveStatus'), root = (x, k) => Object.keys(x.D).some(p => p.includes('driveMoves/a1/') && p.endsWith(x.old(k)));
  delete s.S('a1').drive.backup; assert.equal((await st()).drive.backup, true); assert.ok((await st()).dirs.copySheet); // اتربط قبل الاختيار ده
  await s.bd.actions.driveBackup('a1', { on: false }, by, boss); assert.ok(!('backup' in (await st()).dirs)); await s.link('a1', 'acc1'); assert.equal(s.S('a1').drive.backup, false);
  await s.act('a1', 'driveMove'); assert.deepEqual([root(s, 'a1p'), root(s, 'a1b')], [true, false]); await s.bd.tick(); await s.link('a1', 'acc2'); assert.equal(s.S('a1').drive.backup, true);
  const t = setup(); await t.link('a1', 'acc1'); await t.act('a1', 'driveMove'); assert.ok(root(t, 'a1b'));
});

test('نسخة الباك أب: ٦٠ تاب في نداءات قليلة (حد جوجل ٦٠ كتابة في الدقيقة)، والتابات القديمة بتتفضّى مش بتتعمل تاني', async () => {
  const puts = [], d = { call: async (u, o = {}) => { if (o.method) { puts.push({ u, ...o }); return {}; } return { properties: { title: 'ن' }, sheets: [{ properties: { sheetId: 1, title: 'ت0' } }] }; } };
  const tabs = Array.from({ length: 60 }, (_, i) => ({ tab: 'ت' + i, header: ['أ'], rows: [[i]] }));
  assert.equal((await backupTabs(d, { sheetId: 's', tabs })).tabs.length, 60); assert.equal(puts.length, 2);
  const adds = puts[0].json.requests.filter(r => r.addSheet).map(r => r.addSheet.properties), ids = adds.map(a => a.sheetId);
  assert.equal(adds.length, 59); assert.ok(!ids.includes(1)); assert.equal(new Set(ids).size, 59);
  assert.equal(puts[0].json.requests.filter(r => r.updateCells).length, 1);
  assert.equal(puts[1].json.data.length, 60); assert.ok(puts[1].waits.length > 3);
  puts.length = 0; const big = Array.from({ length: 5 }, () => ['س'.repeat(9e5)]);
  await backupTabs(d, { sheetId: 's', tabs: [{ tab: 'كبير', header: ['أ'], rows: big }] });
  const data = puts.slice(1).flatMap(p => p.json.data); assert.ok(puts.length > 2); assert.equal(data.flatMap(x => x.values).length, 6); assert.deepEqual(data.map(x => x.range), ["'كبير'!A1", "'كبير'!A5"]);
});
