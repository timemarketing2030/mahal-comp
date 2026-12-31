// النسخ الخفيفة لشغل الاستوديو (src/studio/light.js) والشاشة اللي بتعرضها (work-model.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { lightMaker, pieceRefs, refInfo, wants } from '../src/studio/light.js';
import { putLight } from '../../src/core/light-media.js';
import { linksOf, refFind, refKey } from '../src/ref-link.js';
import { lookOf, workFiles, rawFiles, needLight } from '../../src/modules/content/work-model.js';

const png = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#b8862f' } }).png().toBuffer();
const mini = await sharp(png).resize(480).jpeg().toBuffer();
const fake = files => { const db = {}, saved = {}, calls = [];
  return { db, saved, calls, io: { sharp, get: async id => db[id] || null, set: async (id, d) => { db[id] = d; }, lock: async id => { db[id] = { ...db[id], id, busy: new Date().toISOString() }; return true; },
    save: async (p, b) => { saved[p] = typeof b === 'string' ? readFileSync(b) : b; return 'https://s/' + p; },
    relay: async q => { calls.push(q.action); if (q.action === 'driveList') { const f = files[q.id]; return f?.dir ? { ok: true, files: f.dir.map(id => ({ id, name: files[id].name, type: files[id].mime, size: files[id].buf.length })) } : f ? { ok: true, files: [{ id: q.id, name: f.name, type: f.mime, size: f.buf.length }] } : { ok: false, error: 'مقفول' }; }
      const f = files[q.id]; return { ok: true, data: f.buf.subarray(q.start, q.end + 1).toString('base64'), ...(q.thumb && f.thumb ? { thumb: f.thumb.toString('base64') } : {}) }; } } }; };
const pic = (id, name = 'a.png') => ({ id, name, mime: 'image/png', size: png.length });

test('الصورة بيتعملها نسختين مرة واحدة، والمتبدّلة بنفس الرقم بتتعاد', async () => {
  const x = fake({ pic_0001: { name: 'a.png', mime: 'image/png', buf: png } }), make = lightMaker(x.io, 'b1');
  const d = (await make({ files: [pic('pic_0001')], link: '' })).pic_0001;
  assert.match(d.thumb, /studio\/b1\/media\/pic_0001\.thumb\.jpg$/); assert.equal((await sharp(x.saved['studio/b1/media/pic_0001.view.jpg']).metadata()).width, 1600);
  assert.ok(x.saved['studio/b1/media/pic_0001.full.png'].equals(png)); // التكبير = الأصل نفسه
  const n = x.calls.length; await make({ files: [pic('pic_0001')], link: '' }); assert.equal(x.calls.length, n);
  assert.equal(wants({ ...pic('pic_0001'), size: 5 }, d).pic, true); assert.equal(wants(pic('pic_0001'), d).pic, false);
});
test('فولدر متسلّم بلينك: ملفاته بتتقري وبتبان بدل صفحة الدرايف، والمقفول بيتسجّل ومابيتطلبش كل شوية', async () => {
  const x = fake({ folder_01: { dir: ['pic_0002', 'vid_0001'] }, pic_0002: { name: 'b.png', mime: 'image/png', buf: png }, vid_0001: { name: 'v.mov', mime: 'video/quicktime', buf: Buffer.alloc(10), thumb: mini } });
  const link = 'https://drive.google.com/drive/folders/folder_01', p = { id: 'M1', stage: 'final_ok', files_link: link, assets: '[]' };
  assert.equal(pieceRefs(p).link, 'folder_01'); assert.equal(pieceRefs({ ...p, folder: link }).link, ''); assert.equal(needLight(p), 'folder_01'); assert.equal(workFiles(p)[0].folder, true);
  putLight(await lightMaker(x.io, 'b1')(pieceRefs(p), { who: 'a@b.c' }));
  const l = workFiles(p); assert.deepEqual(l.map(f => [f.kind, f.type]), [['image', 'image/*'], ['video', 'embed/video']]); assert.ok(l.every(f => f.thumb)); assert.ok(l[0].full); assert.equal(needLight(p), 'vid_0001'); // الفيديو لسه نسخته بتتعمل
  assert.equal(rawFiles({ ...p, stage: 'raw_ok' }).length, 2);
  const y = fake({}); putLight(await lightMaker(y.io, 'b1')({ files: [], link: 'closed_01' })); const q = { ...p, files_link: link.replace('folder_01', 'closed_01') };
  assert.ok(y.db.closed_01.errAt); assert.equal(needLight(q), ''); assert.equal(workFiles(q)[0].folder, true);
});
test('فيديو الآيفون بيتحوّل لنسخة خفيفة بتشتغل على طول', async () => {
  let bin; try { bin = createRequire(import.meta.url).resolve('@ffmpeg-installer/linux-x64/ffmpeg'); } catch { return; } // جهاز مش لينكس
  const src = join(mkdtempSync(join(tmpdir(), 'lt-')), 'a.mov'); execFileSync(bin, ['-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:r=60:d=1', '-c:v', 'libx265', '-preset', 'ultrafast', '-x265-params', 'log-level=none', '-pix_fmt', 'yuv420p10le', src]);
  const buf = readFileSync(src), x = fake({ vid_0002: { name: 'a.mov', mime: 'video/quicktime', buf } }), f = { id: 'vid_0002', name: 'a.mov', mime: 'video/quicktime', size: buf.length }, make = lightMaker(x.io, 'b1');
  assert.equal(Object.keys(await make({ files: [f], link: '' })).length, 0); // الدرايف لسه ماعملش مصغّرة
  const d = (await make({ files: [f], link: '' }, { video: true })).vid_0002, out = x.saved['studio/b1/media/vid_0002.mp4'];
  assert.ok(d.play && d.thumb && !d.busy, JSON.stringify(d)); assert.ok(out.indexOf('moov') < out.indexOf('mdat')); assert.ok(out.includes('avc1'));
  const q = (await make({ files: [f], link: '' }, { video: 'full' })).vid_0002; assert.ok(q.full && q.play === d.play && !q.busy); assert.ok(x.saved['studio/b1/media/vid_0002.full.mp4'].includes('avc1')); assert.equal(wants(f, q).full, false);
  putLight({ vid_0002: d }); const v = rawFiles({ stage: 'shoot', assets: JSON.stringify([{ ...f, sub: 'raw' }]) })[0]; assert.equal(v.type, 'video/*'); assert.equal(v.url, d.play); assert.match(v.link, /drive\.google/);
});

test('مرجع سناب وتيك توك وبنترست: صورته بتبان والفيديو بيشتغل، والبحث اللي وقع بيفضل لينك', async () => {
  const vt = 'https://vt.tiktok.com/ZSabc123/', full = 'https://www.tiktok.com/@a/video/7300000000000000001', sc = 'https://www.snapchat.com/@u/spotlight/W7_EDlXWTBiXAEEniNoMPwAAY', pin = 'https://www.pinterest.com/pin/123456/', find = 'بنترست: https://www.pinterest.com/search/pins/?q=oud', asked = [];
  const R = (status, body, headers = {}) => new Response(body, { status, headers });
  const fetchFn = async u => { asked.push(u); if (u === vt) return R(301, null, { location: full + '?x=1' }); if (u.includes('/oembed')) return R(200, JSON.stringify({ thumbnail_url: 'https://p16.tiktokcdn-us.com/a.jpg' }));
    if (u === sc) return R(200, '<meta property="og:image" content="https://cf-st.sc-cdn.net/a.jpg?x=1&amp;y=2">'); if (u === pin) return R(200, '<meta name="og:image" content="https://evil.example/a.png">'); return R(200, mini); };
  const x = fake({}), p = { id: 'F1', stage: 'new', link: [vt, sc, pin, find].join('\n'), assets: '[]' }, refs = pieceRefs(p);
  assert.deepEqual(refs.links, [vt, sc, pin, find.match(/https.*/)[0]]); assert.equal(needLight(p).split(',').length, 4);
  putLight(await lightMaker({ ...x.io, fetch: fetchFn }, 'b1')(refs)); assert.equal(x.db[refKey(vt)].to, full); assert.ok(!asked.some(u => u.includes('evil')));
  const l = lookOf(p).files; assert.deepEqual(l.map(f => [f.kind, !!f.thumb]), [['video', true], ['video', true]]); assert.match(l[0].embed, /tiktok\.com.*7300000000000000001/); assert.match(l[1].embed, /spotlight\/W7_[\w-]+\/embed$/); assert.equal(needLight(p), '');
  await assert.rejects(refInfo(vt, async () => R(302, null, { location: 'http://169.254.169.254/' }))); assert.equal(lookOf({ ...p, link: find }), null);
});

test('مرجع بلينك بحث: أول صور بنترست وأول فيديو يوتيوب بيبانوا على الكارت، والزحمة بتتجرّب تاني قريب', async () => {
  const pin = 'بنترست: https://www.pinterest.com/search/pins/?q=oud%20gift%20box', yt = 'https://www.youtube.com/results?search_query=oud+reel', asked = [], x = fake({});
  const find = async (q, site) => { asked.push([q, site]); return site === 'youtube.com' ? { results: [{ url: 'https://www.youtube.com/watch?v=abcdefghijk' }] } : { images: ['https://i.pinimg.com/a.jpg', 'https://evil.example/b.jpg'], results: [{ url: 'https://www.pinterest.com/pin/9/' }] }; };
  const fetchFn = async u => { assert.ok(!u.includes('evil')); return u.includes('/pin/') ? new Response('<meta property="og:image" content="https://i.pinimg.com/c.jpg">') : new Response(mini); };
  const p = { id: 'F9', stage: 'shoot', link: pin, assets: '[]' }, q = { ...p, link: yt }; assert.ok(needLight(p));
  for (const y of [p, q]) putLight(await lightMaker({ ...x.io, find, fetch: fetchFn }, 'b1')(pieceRefs(y)));
  assert.deepEqual(asked, [['oud gift box', 'pinterest.com'], ['oud reel', 'youtube.com']]); assert.deepEqual(lookOf(p).files.map(f => f.kind), ['image', 'image']); assert.equal(needLight(p), ''); assert.match(lookOf(q).files[0].embed, /abcdefghijk/); assert.equal(needLight(q), '');
  const z = await lightMaker({ ...x.io, find: async () => { throw new Error('بحث الويب المجاني من غير مفتاح وصل لحده.'); } }, 'b1')({ files: [], links: [yt + '2'] }), e = Object.values(z)[0]; assert.ok(Date.now() - Date.parse(e.errAt) > 5.5 * 36e5);
});

test('مرجع مكتوب كلام من غير لينك: بيبقى بحث بنفس الكلام، واللينك الحقيقي زي ما هو', async () => {
  const L = link => linksOf({ link }), said = link => L(link).map(u => refFind(u)).map(x => [x.net, x.q]);
  assert.deepEqual(said('بنترست: بوستر عطر'), [['pin', 'بوستر عطر']]); assert.deepEqual(said('يوتيوب: تبخير العود\nPinterest - oud box'), [['yt', 'تبخير العود'], ['pin', 'oud box']]);
  assert.deepEqual(said('بنترست: بوستر عطر / يوتيوب: تبخير العود'), [['pin', 'بوستر عطر'], ['yt', 'تبخير العود']]);
  assert.deepEqual(L('بنترست: https://www.pinterest.com/pin/12/'), ['https://www.pinterest.com/pin/12/']);
  for (const x of ['', 'بنترست', 'بنترست:', 'صور من المحل', 'بنترست: pinterest.com/pin/1', 'فيديو يوتيوب حلو']) assert.deepEqual(L(x), [], x);
  const x = fake({}), asked = [], p = { id: 'F7', stage: 'new', link: 'بنترست: بوستر عطر', assets: '[]' }; assert.ok(needLight(p));
  putLight(await lightMaker({ ...x.io, find: async (q, site) => { asked.push([q, site]); return { images: ['https://i.pinimg.com/a.jpg'], results: [] }; }, fetch: async () => new Response(mini) }, 'b1')(pieceRefs(p)));
  assert.deepEqual(asked, [['بوستر عطر', 'pinterest.com']]); assert.equal(lookOf(p).files[0].kind, 'image'); assert.equal(needLight(p), '');
});
