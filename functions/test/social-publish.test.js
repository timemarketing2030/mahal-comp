import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv } from 'node:crypto';
import { Writable, Readable } from 'node:stream';
import sharp from 'sharp';
import * as P from '../src/social-publish.js';
import * as S from '../src/social.js';

const NOW = Date.parse('2026-12-26T09:00:00Z');
const A = (net, id = '10', x = {}) => ({ key: net + '_' + id, net, id, accountId: id, name: net === 'tiktok' ? '@shop' : net, brandId: 'b1', direct: true, canPublish: true, ...x });
const res = (body, { status = 200, headers = {} } = {}) => new Response(status === 204 ? null : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body), { status, headers });
const net = routes => { const calls = []; return { calls, fetchFn: async (url, init = {}) => { const u = new URL(url); let body = init.body; if (typeof body === 'string') try { body = JSON.parse(body); } catch { /* نص */ }
  calls.push({ url: u.href, path: u.pathname, method: init.method || 'GET', headers: init.headers || {}, body });
  const hit = Object.entries(routes).find(([k]) => u.pathname.endsWith(k)); if (!hit) return res({ error: { message: 'no route ' + u.pathname } }, { status: 404 });
  const v = typeof hit[1] === 'function' ? await hit[1](u, { ...init, body }) : hit[1]; return v instanceof Response ? v : res(v); } }; };
const V = { file: 'a'.repeat(32) + '.mp4', dl: 'D', type: 'video', mime: 'video/mp4', mp4: true, size: 40, secs: 20, w: 1080, h: 1920 }, I = { file: 'b'.repeat(32) + '.jpg', dl: 'D', type: 'image', mime: 'image/jpeg', size: 9, w: 1000, h: 1000 };
const postOf = (acc, x = {}) => ({ ...P.buildPost({ keys: [acc.key], kind: 'video', media: ['https://x.com/v.mp4'], text: 'نص', title: 'عنوان', when: '2026-12-26T20:00', ...x }, [acc], { now: NOW }), media: [V], ...(x.media ? { media: x.files } : {}) });
const run = async (acc, post, f, t = {}, env = {}) => { Object.assign(post.targets[acc.key], t); const saved = []; const out = await P.runTarget('POST1234567', post, acc.key, acc, { token: async () => ({ accessToken: 'SECRET' }), save: async p => { saved.push(p); }, read: async (m, s, e) => Buffer.alloc(e - s + 1, 7), sleep: async () => {}, fetchFn: f.fetchFn, now: () => NOW, bucket: 'bkt', ...env }); return { ...out, saved }; };

test('التجهيز: حسابات البراند بس، والميعاد بتوقيت الرياض، وشروط كل منصة', () => {
  const b = (x, accs = ['youtube', 'facebook', 'instagram', 'tiktok', 'snapchat'].map(n => A(n))) => P.buildPost({ kind: 'video', media: ['https://x/v'], text: 'ن', title: 'ع', when: '2026-12-26T20:00', ...x }, accs, { now: NOW });
  assert.equal(b({ keys: ['youtube_10'] }).when, '2026-12-26T17:00:00.000Z'); assert.equal(P.localOf('2026-12-26T17:00:00.000Z'), '2026-12-26 20:00');
  assert.throws(() => b({ keys: ['youtube_99'] }), /مش تبع البراند/); assert.throws(() => b({ keys: ['youtube_10'], title: '' }), /عنوان/);
  assert.throws(() => b({ keys: ['youtube_10'], kind: 'image' }), /فيديوهات بس/); assert.throws(() => b({ keys: ['instagram_10'], kind: 'text' }), /فيسبوك بس/);
  assert.throws(() => b({ keys: ['tiktok_10'], story: true }), /الستوري/); assert.throws(() => b({ keys: ['snapchat_10'], kind: 'image', media: ['https://x/1', 'https://x/2'] }), /صورة واحدة/);
  assert.throws(() => b({ keys: ['facebook_10'], when: '2026-12-26T08:00' }), /عدّى/); assert.throws(() => b({ keys: ['facebook_10'], when: '2027-12-26T08:00' }), /90/);
  assert.throws(() => b({ keys: ['youtube_10'], text: 'ض'.repeat(2600) }), /وصف يوتيوب/);
  assert.equal(b({ keys: ['snapchat_10', 'instagram_10'], kind: 'image', snap: 'both' }).opts.snap, 'story');
});
test('شروط الملف: المدة والحجم والمقاس حسب المنصة', () => {
  const p = (n, x = {}) => ({ story: false, targets: { a: { net: n } }, ...x });
  assert.throws(() => P.checkMedia(p('snapchat'), [{ ...V, secs: 80 }]), /سناب/); assert.throws(() => P.checkMedia(p('instagram', { story: true }), [{ ...V, secs: 70 }]), /الستوري/);
  assert.throws(() => P.checkMedia(p('instagram'), [{ ...I, w: 1000, h: 1778 }]), /4:5/); P.checkMedia(p('instagram', { story: true }), [{ ...I, w: 1000, h: 1778 }]); P.checkMedia(p('youtube'), [{ ...V, secs: 4000 }]); P.checkMedia(p('tiktok'), [{ ...V, secs: undefined }]);
});
test('اللينك: درايف بيتحول للملف، ومفيش وصول لعنوان داخلي ولا بتحويلة', async () => {
  assert.match(P.sourceUrl('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWx/view?usp=sharing'), /usercontent.*id=1AbCdEfGhIjKlMnOpQrStUvWx/);
  for (const ip of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '172.20.0.1', '192.168.1.1', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1']) assert.ok(P.privateIp(ip), ip);
  assert.ok(!P.privateIp('142.250.1.1') && !P.privateIp('2a00:1450::1'));
  const go = (url, f) => P.storeMedia('P', { kind: 'image', urls: [url] }, null, { ...f, lookup: async h => [{ address: h === 'in.x.com' ? '10.0.0.1' : '142.250.1.1' }] });
  await assert.rejects(go('https://169.254.169.254/x', net({})), /مش قادر أوصل/); await assert.rejects(go('http://x.com/a.jpg', net({})), /https/);
  const f = net({ '/a': () => res('', { status: 302, headers: { location: 'https://in.x.com/s' } }) }); await assert.rejects(go('https://x.com/a', f), /مش قادر أوصل/); assert.equal(f.calls.length, 1);
  await assert.rejects(go('https://x.com/p', net({ '/p': () => res('<html>', { headers: { 'content-type': 'text/html' } }) })), /صفحة مش ملف/);
});
const memBucket = () => { const files = {}; return { name: 'bkt', files, deleteFiles: async ({ prefix }) => { for (const k of Object.keys(files)) if (k.startsWith(prefix)) delete files[k]; }, file: n => ({ save: async b => { files[n] = b; }, download: async ({ start = 0, end } = {}) => [files[n].subarray(start, end === undefined ? undefined : end + 1)],
  createReadStream: ({ start, end }) => Readable.from([files[n].subarray(start, end + 1)]), createWriteStream: () => { const c = []; return new Writable({ write(b, _, cb) { c.push(b); cb(); }, final(cb) { files[n] = Buffer.concat(c); cb(); } }); } }) }; };
const box = (t, ...b) => { const c = Buffer.concat(b), h = Buffer.alloc(8); h.writeUInt32BE(c.length + 8); h.write(t, 4, 'latin1'); return Buffer.concat([h, c]); };
const mp4 = (secs, turned) => { const mv = Buffer.alloc(100); mv.writeUInt32BE(1000, 12); mv.writeUInt32BE(secs * 1000, 16); const tk = Buffer.alloc(84); tk.writeInt32BE(turned ? 0x10000 : 0, 44); tk.writeUInt32BE(1920 * 65536, 76); tk.writeUInt32BE(1080 * 65536, 80);
  return Buffer.concat([box('ftyp', Buffer.from('isom0000')), box('mdat', Buffer.alloc(500)), box('moov', box('mvhd', mv), box('trak', box('tkhd', tk)))]); };
const look = async () => [{ address: '142.250.1.1' }];
test('الملفات: الصورة بتبقى JPG، والفيديو بنعرف مدته واتجاهه، واللي مش فيديو بيترفض', async () => {
  const png = await sharp({ create: { width: 2000, height: 1000, channels: 4, background: '#0000' } }).png().toBuffer(), b = memBucket();
  const [i] = await P.storeMedia('P', { kind: 'image', urls: ['https://x.com/i'] }, b, { ...net({ '/i': () => res(png) }), lookup: look }); assert.deepEqual([i.w, i.h, i.mime], [1440, 720, 'image/jpeg']); assert.equal(b.files['social/P/' + i.file][0], 0xff);
  const v = async buf => (await P.storeMedia('P', { kind: 'video', urls: ['https://x.com/v'] }, b, { ...net({ '/v': () => res(buf) }), lookup: look }))[0];
  const m = await v(mp4(12, true)); assert.deepEqual([m.secs, m.w, m.h, m.mp4], [12, 1080, 1920, true]); assert.equal((await v(mp4(12))).w, 1920); await assert.rejects(v(png), /مش فيديو/);
});
test('يوتيوب: رفع بجلسة، ولو وقف في النص بيكمّل من غير فيديو تاني', async () => {
  let got = 0; const f = net({ '/upload/youtube/v3/videos': (u, i) => { if (i.method === 'POST') return res({}, { headers: { location: 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=1' } }); const m = i.headers['Content-Range'].match(/bytes (\d+)-(\d+)/); if (m) got = +m[2] + 1; return got >= 40 ? res({ id: 'VID' }) : res('', { status: 308, headers: got ? { range: `bytes=0-${got - 1}` } : {} }); }, '/commentThreads': { id: 'c' } });
  const a = A('youtube'), r = await run(a, postOf(a, { firstComment: 'أول', youtubePrivacy: 'private', aiGenerated: true }), f);
  assert.equal(r.status, 'published'); assert.match(r.url, /VID/); assert.equal(f.calls[0].body.status.privacyStatus, 'private'); assert.equal(f.calls[0].body.status.containsSyntheticMedia, true); assert.ok(f.calls.some(c => c.path.endsWith('/commentThreads')));
  got = 16; const g = await run(a, postOf(a), f, { session: 'https://www.googleapis.com/upload/youtube/v3/videos?upload_id=1', startedAt: new Date(NOW).toISOString() }); assert.equal(g.status, 'published'); assert.equal(f.calls.at(-1).headers['Content-Range'], 'bytes 16-39/40');
});
test('إنستجرام: ريل من غير الشبكة، وكاروسيل، والرد الضايع مابيكررش النشر', async () => {
  const a = A('instagram', '20'), f = net({ '/20/media': (u, i) => ({ id: i.body.media_type === 'CAROUSEL' ? 'CC' : 'C' }), '/C': { status_code: 'FINISHED' }, '/CC': { status_code: 'FINISHED' }, '/20/media_publish': { id: 'M' }, '/M': { permalink: 'https://www.instagram.com/reel/x/' } });
  const r = await run(a, postOf(a, { igFeed: false }), f); assert.equal(r.status, 'published'); assert.equal(r.url, 'https://www.instagram.com/reel/x/'); assert.deepEqual([f.calls[0].body.media_type, f.calls[0].body.share_to_feed], ['REELS', false]); assert.match(f.calls[0].body.video_url, /firebasestorage.*token=D/);
  assert.ok(f.calls.every(c => !c.url.includes('SECRET')));
  const c = await run(a, { ...postOf(a, { kind: 'image' }), media: [I, I, I] }, f); assert.equal(c.status, 'published'); assert.equal(f.calls.find(x => x.body?.media_type === 'CAROUSEL').body.children, 'C,C,C');
  let pubs = 0; const lost = net({ '/20/media': { id: 'C' }, '/20/media_publish': () => { pubs++; return res('x', { status: 502 }); }, '/C': () => ({ status_code: pubs ? 'PUBLISHED' : 'FINISHED' }) });
  const l = await run(a, postOf(a), lost); assert.equal(l.status, 'published'); assert.equal(pubs, 1);
});
test('إنستجرام: لسه بيتجهّز = نرجع له، ورفض الملف = فشل بسببه', async () => {
  const a = A('instagram', '20'), w = await run(a, postOf(a), net({ '/20/media': { id: 'C' }, '/C': { status_code: 'IN_PROGRESS' } })); assert.equal(w.status, 'processing'); assert.ok(w.nextAt);
  const e = await run(a, postOf(a), net({ '/20/media': { id: 'C' }, '/C': { status_code: 'ERROR', status: 'Error: 2207026' } })); assert.equal(e.status, 'failed'); assert.match(e.error, /2207026/);
  const p = await run(a, postOf(a), net({ '/20/media': () => res({ error: { code: 10, message: 'perm' } }, { status: 400 }) })); assert.equal(p.kind, 'perm');
});
test('فيسبوك: ريل بالرفع من لينك، والفيديو العريض فيديو صفحة، والرد الضايع بيبقى «راجعه بنفسك»', async () => {
  const a = A('facebook'), f = net({ '/10/video_reels': (u, i) => i.body.upload_phase === 'start' ? { video_id: '77', upload_url: 'https://rupload.facebook.com/video-upload/v25.0/77' } : { success: true }, '/video-upload/v25.0/77': { success: true }, '/77': u => u.searchParams.get('fields') === 'status' ? { status: { video_status: 'ready', uploading_phase: { status: 'complete' }, publishing_phase: { status: 'complete' } } } : { permalink_url: '/reel/77' }, '/10/videos': { id: '88' }, '/88': u => u.searchParams.get('fields') === 'status' ? { status: { video_status: 'ready' } } : { permalink_url: '/v/88' } });
  const r = await run(a, postOf(a), f); assert.equal(r.status, 'published'); assert.equal(r.url, 'https://www.facebook.com/reel/77'); assert.equal(f.calls.find(c => c.body?.upload_phase === 'finish').body.video_state, 'PUBLISHED');
  const w = await run(a, { ...postOf(a), media: [{ ...V, w: 1920, h: 1080 }] }, f); assert.equal(w.url, 'https://www.facebook.com/v/88');
  let n = 0; const lost = net({ '/10/feed': () => { n++; throw new Error('reset'); } }), t = await run(a, { ...postOf(a, { kind: 'text', media: [] }), media: [] }, lost); assert.equal(t.status, 'check'); assert.equal(n, 1);
  const again = await run(a, { ...postOf(a, { kind: 'text' }), media: [] }, lost, { status: 'sending', sentAt: new Date(NOW).toISOString() }); assert.equal(again.status, 'check'); assert.equal(n, 1);
  const evil = await run(a, postOf(a), net({ '/10/video_reels': { video_id: '1', upload_url: 'https://evil.com/x' } })); assert.equal(evil.status, 'failed');
});
test('تيك توك: من العنوان المتوثّق، ومتابعة الحالة، ورفض العنوان برسالة واضحة', async () => {
  const a = A('tiktok', 'op-1'), f = net({ '/business/video/publish/': { code: 0, data: { share_id: 'S' } }, '/business/publish/status/': { code: 0, data: { status: 'PUBLISH_COMPLETE', post_ids: ['555'] } } });
  const r = await run(a, postOf(a), f); assert.equal(r.url, 'https://www.tiktok.com/@shop/video/555'); assert.ok(f.calls[0].body.video_url.startsWith(P.MEDIA_BASE + 'POST1234567/'));
  const u = await run(a, postOf(a), net({ '/business/video/publish/': { code: 40002, message: 'url_ownership_unverified' } })); assert.match(u.error, /متوثّق/); assert.equal(u.status, 'failed');
  const x = await run(a, postOf(a), net({ '/business/video/publish/': { code: 0, data: { share_id: 'S' } }, '/business/publish/status/': { code: 0, data: { status: 'FAILED', reason: 'bad' } } })); assert.match(x.error, /bad/);
});
test('سناب: الملف بيتشفّر صح، ستوري وسبوتلايت، وإعادة المحاولة مابتكررش اللي نزل', async () => {
  const a = A('snapchat', 'pp'); let k, enc, spot = 0; const R = '/v1/public_profiles/pp';
  const f = net({ [R + '/media']: (u, i) => { k = i.body; return { request_status: 'SUCCESS', media_id: 'MM', add_path: '/us' + R + '/media/MM/multipart-upload', finalize_path: '/us' + R + '/media/MM/multipart-upload' }; },
    '/multipart-upload': async (u, i) => { if (i.body.get('action') === 'ADD') enc = Buffer.from(await i.body.get('file').arrayBuffer()); return { request_status: 'SUCCESS' }; }, [R + '/stories']: { request_status: 'SUCCESS' }, [R + '/spotlights']: () => spot++ ? { request_status: 'SUCCESS', spotlight_id: 'SP' } : res({ request_status: 'ERROR', display_message: 'no' }, { status: 400 }) });
  const p = postOf(a), r = await run(a, p, f); assert.equal(r.status, 'failed'); assert.equal(r.did.stories, true);
  const d = createDecipheriv('aes-256-cbc', Buffer.from(k.key, 'base64'), Buffer.from(k.iv, 'base64')); assert.deepEqual(Buffer.concat([d.update(enc), d.final()]), Buffer.alloc(40, 7));
  p.targets = P.retryTargets({ [a.key]: r }); const s = await run(a, p, f); assert.equal(s.status, 'published'); assert.equal(f.calls.filter(c => c.path.endsWith('/stories')).length, 1);
});
// قاعدة بيانات صغيرة في الذاكرة على قد اللي المحرك بيستخدمه
const memDb = accs => { const D = { socialAccounts: Object.fromEntries(accs.map(a => [a.key, a])), socialPosts: {}, tasks: {}, brands: {}, members: {} }; let n = 0;
  const merge = (a, b) => { for (const [k, v] of Object.entries(b)) if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object') merge(a[k], v); else a[k] = v; };
  const col = c => { const T = D[c], ref = id => ({ id, get: async () => ({ data: () => structuredClone(T[id]) }), set: async (x, o) => { if (o?.merge) merge(T[id] ||= {}, structuredClone(x)); else T[id] = structuredClone(x); }, update: async x => { Object.assign(T[id], structuredClone(x)); } });
    const q = fs => ({ where: (k, op, v) => q([...fs, r => op === '==' ? r[k] === v : r[k] != null && r[k] <= v]), orderBy: () => q(fs), limit: () => q(fs), get: async () => { const d = Object.entries(T).filter(([, r]) => fs.every(f => f(r))).map(([id, r]) => ({ id, ref: ref(id), data: () => structuredClone(r) })); return { docs: d, size: d.length }; } });
    return { ...q([]), doc: id => ref(id || 'POSTID00000' + ++n) }; };
  let chain = Promise.resolve();
  return { D, collection: p => col(p.split('/').at(-1)), runTransaction: fn => (chain = chain.catch(() => {}).then(() => fn({ get: r => r.get(), update: (r, x) => r.update(x) }))) }; };
test('المحرك: الجدولة والإلغاء والترجيع والنشر مرة واحدة حتى لو دورتين مع بعض، وتنبيه عند الفشل', async () => {
  const db = memDb([A('facebook'), A('instagram', '20'), A('youtube', '30', { direct: false }), A('facebook', '40', { brandId: 'b2' })]), b = memBucket(), notes = []; let posts = 0;
  const jpg = await sharp({ create: { width: 100, height: 100, channels: 3, background: '#aaa' } }).jpeg().toBuffer();
  const f = net({ '/i': () => res(jpg), '/10/photos': () => { posts++; return { id: '1', post_id: '10_1' }; }, '/10_1': { permalink_url: 'https://www.facebook.com/p' }, '/20/media': () => res({ error: { code: 100, message: 'no' } }, { status: 400 }) });
  const E = P.publisher({ db, WS: 'w', bucket: () => b, token: async () => ({ accessToken: 'T' }), notify: async (...a) => { notes.push(a); }, log: async () => {}, fetchFn: f.fetchFn, lookup: look, sleep: async () => {} });
  const soon = P.localOf(new Date(Date.now() + 3600e3).toISOString()), base = { brandId: 'b1', kind: 'image', media: ['https://x.com/i'], text: 'ن', when: soon };
  await assert.rejects(E.schedule({ ...base, keys: ['youtube_30'], kind: 'video', title: 'x' }, {}), /مش تبع/); await assert.rejects(E.schedule({ ...base, keys: ['facebook_40'] }, {}), /مش تبع/);
  const { id } = await E.schedule({ ...base, keys: ['facebook_10', 'instagram_20'] }, { email: 'me@x', name: 'أنا' }), rec = db.D.socialPosts[id]; assert.equal(Object.keys(b.files).length, 1);
  await assert.rejects(E.cancel(id, 'b2'), /مش موجود/); await E.cancel(id, 'b1'); assert.equal(rec.due, null); await E.resume(id, 'b1'); assert.equal(rec.status, 'scheduled');
  assert.equal(await E.tick(), 0); rec.due = rec.runAt = new Date(Date.now() - 1000).toISOString(); await Promise.all([E.tick(), E.tick()]);
  assert.equal(posts, 1); assert.equal(rec.status, 'partial'); assert.equal(rec.due, null); assert.deepEqual(notes[0][0], ['me@x']); assert.match(notes[0][1].body, /إنستجرام/);
  const [v] = await E.list('b1'); assert.equal(v.targets[0].url, 'https://www.facebook.com/p'); assert.ok(!JSON.stringify(v).includes(rec.media[0].file)); await assert.rejects(E.cancel(id, 'b1'), /مش هينفع/);
  await E.retry(id, 'b1'); assert.equal(rec.targets.facebook_10.status, 'published'); await E.tick(); assert.equal(posts, 1);
  rec.mediaUntil = new Date(Date.now() - 1).toISOString(); await E.tick(); assert.equal(Object.keys(b.files).length, 0); await assert.rejects(E.retry(id, 'b1'), /اتمسحت/);
  const late = (await E.schedule({ ...base, keys: ['facebook_10'] }, { email: 'me@x' })).id, l = db.D.socialPosts[late]; l.due = l.runAt = new Date(Date.now() - 7 * 36e5).toISOString(); await E.tick(); assert.equal(l.status, 'failed'); assert.equal(posts, 1);
});
test('النشر باليد: مهمة جاهزة مع الجدولة، وتنبيه في الميعاد، وقفلها بيقفل المنشور، وبيقف لما المنصة تبقى مباشرة', async () => {
  const db = memDb([A('facebook')]), b = memBucket(), notes = [], cleared = []; db.D.brands.b1 = { modules: { content: { hand: { snapchat: 'r@x', tiktok: 'gone@x' } } } }; db.D.members = { 'r@x': { name: 'سارة', brands: { b1: {} } }, 'gone@x': { brands: {} } };
  const jpg = await sharp({ create: { width: 100, height: 100, channels: 3, background: '#aaa' } }).jpeg().toBuffer(), f = net({ '/i': () => res(jpg), '/10/photos': { id: '1', post_id: '10_1' }, '/10_1': { permalink_url: 'https://www.facebook.com/p' } });
  const E = P.publisher({ db, WS: 'w', bucket: () => b, token: async () => ({ accessToken: 'T' }), notify: async (...a) => { notes.push(a); }, clear: async k => { cleared.push(k); }, log: async () => {}, fetchFn: f.fetchFn, lookup: look, sleep: async () => {} });
  assert.deepEqual((await E.accounts('b1')).map(a => a.key), ['facebook_10', 'hand_snapchat']);
  const base = { brandId: 'b1', kind: 'image', media: ['https://x.com/i'], text: 'نص المنشور', keys: ['facebook_10', 'hand_snapchat'], when: P.localOf(new Date(Date.now() + 3600e3).toISOString()) };
  const draft = await E.schedule({ ...base, draft: true }, { email: 'me@x' }); assert.deepEqual(db.D.tasks, {}); assert.ok(draft.id);
  const { id } = await E.schedule(base, { email: 'me@x' }), rec = db.D.socialPosts[id], T = () => db.D.tasks[P.handTaskId(id, 'snapchat')];
  assert.equal(T().assignee, 'r@x'); assert.equal(T().hand.place, 'ستوري'); assert.equal(T().hand.text, 'نص المنشور'); assert.ok(T().hand.files[0].url.startsWith(P.MEDIA_BASE + id)); assert.deepEqual(notes.at(-1)[0], ['r@x']);
  await E.cancel(id, 'b1'); assert.ok(T().cancelled); assert.match(notes.at(-1)[1].title, /ماتنشروش/); assert.ok(cleared.includes('task:' + P.handTaskId(id, 'snapchat'))); await E.resume(id, 'b1'); assert.ok(!T().done && !T().cancelled);
  const past = () => { rec.when = rec.due = rec.runAt = new Date(Date.now() - 1000).toISOString(); };
  past(); await E.tick(); assert.equal(rec.status, 'waiting'); assert.equal(rec.targets.facebook_10.status, 'published'); assert.match(notes.at(-1)[1].title, /دلوقتي/); await assert.rejects(E.cancel(id, 'b1'), /مش هينفع/);
  await E.handMark(T(), 'published'); assert.equal(rec.status, 'published'); await E.handMark(T(), 'open'); assert.equal(rec.status, 'waiting'); await E.handMark(T(), 'cancelled'); assert.equal(rec.status, 'published');
  const early = (await E.schedule(base, { email: 'me@x' })).id, e = db.D.socialPosts[early], et = db.D.tasks[P.handTaskId(early, 'snapchat')]; await E.handMark(et, 'published'); assert.equal(e.status, 'scheduled'); assert.ok(e.due); e.when = e.due = e.runAt = new Date(Date.now() - 1000).toISOString(); await E.tick(); assert.equal(e.status, 'published');
  db.D.socialAccounts.snapchat_pp = A('snapchat', 'pp'); assert.deepEqual((await E.accounts('b1')).map(a => a.key), ['facebook_10', 'snapchat_pp']);
  assert.equal(P.summary({ a: { status: 'failed' }, b: { status: 'waiting' } }).status, 'partial');
});
const web = () => { const o = { h: {}, code: 200, body: [] }; const r = new Writable({ write(c, _, cb) { o.body.push(c); cb(); } }); Object.assign(r, { status: c => { o.code = c; return r; }, set: (k, v) => { Object.assign(o.h, typeof k === 'string' ? { [k]: v } : k); return r; }, type: () => r, send: b => { o.body.push(Buffer.from(b)); r.end(); } }); return { r, o }; };
test('hooks/media: الاسم الصح بس، والجزء المطلوب، وملف إثبات تيك توك', async () => {
  const b = memBucket(), id = 'POSTID000001'; b.files[`social/${id}/${I.file}`] = Buffer.from('123456789');
  const go = async (parts, headers = {}) => { const { r, o } = web(); await P.serveMedia(parts, { method: 'GET', headers }, r, { bucket: b, getPost: async x => x === id ? { media: [I] } : undefined, getCfg: async () => ({ ttFile: 'tiktokX.txt', ttSignature: 'sig' }) }); return { ...o, body: Buffer.concat(o.body).toString() }; };
  assert.equal((await go([id, I.file])).body, '123456789'); const p = await go([id, I.file], { range: 'bytes=2-4' }); assert.deepEqual([p.code, p.body, p.h['Content-Range']], [206, '345', 'bytes 2-4/9']);
  assert.equal((await go([id, V.file])).code, 404); assert.equal((await go(['..', I.file])).code, 404); assert.equal((await go(['tiktokX.txt'])).body, 'sig'); assert.equal((await go(['other.txt'])).code, 404);
});
test('الربط: صلاحية النشر بتتعرف من الموافقة نفسها، والربط القديم محتاج تجديد ما عدا يوتيوب', async () => {
  assert.ok(P.canPublish({ net: 'youtube' }) && !P.canPublish({ net: 'instagram' }) && P.canPublish({ net: 'instagram', canPublish: null }) && !P.canPublish({ net: 'tiktok', canPublish: false }));
  assert.ok(!S.authUrl('tiktok', 's').includes('video.publish') && S.authUrl('tiktok', 's', { ttPublish: true }).includes('video.publish')); assert.match(S.authUrl('snapchat', 's'), /snapchat-profile-api/);
  const f = net({ '/oauth/access_token': { access_token: 'U' }, '/me/permissions': { data: [{ permission: 'pages_manage_posts', status: 'granted' }, { permission: 'instagram_content_publish', status: 'declined' }] }, '/me/accounts': { data: [{ id: '10', name: 'ص', access_token: 'P', instagram_business_account: { id: '20', username: 's' } }] } });
  assert.deepEqual((await S.connect('meta', 'c', 'x', f)).map(a => a.canPublish), [true, false]);
  const s = await S.connect('snapchat', 'c', 'x', net({ '/access_token': { access_token: 'A', refresh_token: 'R', expires_in: 1800 }, '/my_profile': { request_status: 'SUCCESS', public_profile: { id: 'pp', display_name: 'متجر' } } })); assert.deepEqual([s[0].net, s[0].id, s[0].token.refreshToken], ['snapchat', 'pp', 'R']);
});
test('توثيق عنوان الملفات عند تيك توك', async () => {
  let cfg; const f = net({ '/business/property/add/': { code: 0, data: { url_property_info: { property_status: 0, signature: 'S', file_name: 'tt1.txt' } } }, '/business/property/verify/': { code: 0, data: { url_property_info: { property_status: 1 } } } });
  await P.verifyTiktokUrl('app', 'sec', async x => { cfg = x; }, f); assert.deepEqual(cfg, { ttFile: 'tt1.txt', ttSignature: 'S' }); assert.equal(f.calls[0].body.url_property_meta.url, P.MEDIA_BASE);
  await assert.rejects(P.verifyTiktokUrl('app', 'sec', async () => {}, net({ '/business/property/add/': { code: 0, data: { url_property_info: {} } }, '/business/property/verify/': { code: 0, data: { url_property_info: { property_status: 2 } } } })), /ماوثّقش/);
});
test('الاستوديو: الحساب اللي نشره بقى مباشر مابيتكررش من OneUp', async () => {
  const { mergeAccounts } = await import('../../src/modules/content/publish.js');
  const r = mergeAccounts([{ key: 'youtube_1', network: 'يوتيوب', name: 'قناة' }, { key: 'instagram_1', network: 'إنستجرام', name: '@a' }], [{ id: '1', network: 'يوتيوب', name: '@other' }, { id: '2', network: 'إنستجرام', name: 'a' }, { id: '3', network: 'إنستجرام', name: 'b' }, { id: '4', network: 'سناب', name: 's' }]);
  assert.deepEqual(r.map(a => a.id), ['d:youtube_1', 'd:instagram_1', '3', '4']);
  assert.deepEqual(mergeAccounts([{ key: 'hand_snapchat', network: 'سناب', name: 'سارة', hand: true }], [{ id: '4', network: 'سناب', name: 's' }]).map(a => a.id), ['4'], 'OneUp قبل النشر باليد');
  assert.deepEqual(mergeAccounts([{ key: 'hand_snapchat', network: 'سناب', name: 'سارة', hand: true }], [{ id: '1', network: 'يوتيوب', name: 'q' }]).map(a => a.id), ['d:hand_snapchat', '1']);
  assert.deepEqual(mergeAccounts([{ key: 'snapchat_1', network: 'سناب', name: '@s' }], [{ id: '4', network: 'سناب', name: 's' }]).map(a => a.id), ['d:snapchat_1'], 'أول ما سناب يبقى مباشر OneUp بيختفي');
});
