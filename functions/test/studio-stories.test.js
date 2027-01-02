import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { optionsOf, storySpec, storyMissing, isPlanStory, storyCfg, storyTime, cleanOv, clean } from '../src/studio/story-model.js';
import { storyRunner, routes, stateOf } from '../src/studio/stories.js';
import { drawStory } from '../src/studio/story-art.js';
import { storyAction } from '../src/studio/fn.js';
import { COLS } from '../src/studio/engine.js';

const TOV = (t, d = 'لقطة') => `الكلام على التصميم (Tov):\n${t}\n\nفكرة التصميم: ${d}\n\nالمرجع: https://x.co`;
test('الاختيارات من كابشن الخطة، والكابشن العادي مش اختيارات', () => {
  assert.deepEqual(optionsOf('الاختيارات: عود / بخور'), ['عود', 'بخور']);
  assert.deepEqual(optionsOf('الاختيارات:\n1. مرة\n2) مرتين\n- أكثر 🤎'), ['مرة', 'مرتين', 'أكثر']);
  assert.deepEqual(optionsOf('خيارات: الصباح، العصر أو الليل'), ['الصباح', 'العصر', 'الليل']);
  for (const s of ['', 'ريحة تبقى في المجلس', 'اطلبه الآن من المتجر، والتوصيل لكل المدن', 'الاختيارات: واحد بس', 'الاختيارات: 1 / 2 / 3 / 4 / 5']) assert.deepEqual(optionsOf(s), [], s);
  assert.equal(clean('عود 🤎  ولا\n\nبخور؟'), 'عود ولا\nبخور؟');
});
test('القالب بيتختار لوحده من كلام القطعة، وتعديل الفريق بيغلبه', () => {
  const p = { script: TOV('عود ولا بخور؟'), caption: 'الاختيارات: عود / بخور', product: 'عود مروكي' };
  const s = storySpec(p, {}, { look: 'photo', hasPic: false }); assert.deepEqual([s.tpl, s.look, s.question, s.options.length], ['poll', 'dark', 'عود ولا بخور؟', 2]); assert.equal(storyMissing(s), '');
  assert.equal(storySpec({ script: TOV('أي ريحة تذكرك بالبيت؟') }).tpl, 'ask');
  assert.equal(storySpec({ caption: 'ريحة ثابتة', product: 'عطر' }, {}, { hasPic: true }).tpl, 'product');
  assert.equal(storySpec({ caption: 'ريحة ثابتة', product: 'عطر' }).tpl, 'text');
  const e = storySpec(p, cleanOv({ question: ' غيره؟ ', options: ['أ', '', 'ب', 'ج'], look: 'light', tpl: 'x', call: '', junk: 1 })); assert.deepEqual([e.question, e.options, e.look, e.tpl, e.call], ['غيره؟', ['أ', 'ب', 'ج'], 'light', 'poll', '']);
  assert.match(storyMissing(storySpec({})), /مالوش كلام/); assert.match(storyMissing(storySpec({ script: TOV('س؟') }, { tpl: 'poll' })), /اختيارين/);
  assert.ok(isPlanStory({ content_type: 'ستوري', publish_date: '2027-01-02' })); assert.ok(!isPlanStory({ content_type: 'ستوري' })); assert.ok(!isPlanStory({ content_type: 'ستوري', publish_date: '2027-01-02', campaign: 'x' })); assert.ok(!isPlanStory({ content_type: 'بوست', publish_date: '2027-01-02' }));
  assert.deepEqual([storyCfg({}).on, storyCfg({}).hour, storyCfg({ stories: { on: true, hour: 0, nets: ['tiktok', 'snapchat'] } }).hour, storyCfg({ stories: { nets: ['tiktok', 'snapchat'] } }).nets], [false, 17, 0, ['snapchat']]);
  assert.equal(storyTime('2027-01-02', 17, 2), '2027-01-02T19:00');
});
test('الصورة 1080×1920 حتى بأطول كلام ومن غير لوجو ولا ألوان', async () => {
  const pic = await sharp({ create: { width: 300, height: 500, channels: 4, background: '#a33' } }).png().toBuffer();
  for (const [spec, art] of [[{ tpl: 'poll', look: 'dark', question: 'سؤال طويل جدا '.repeat(15), options: Array(4).fill('اختيار طويل شوية علشان نجرب المساحة كلها'), product: '', call: 'رد برقم' }, {}],
    [{ tpl: 'product', look: 'photo', question: 'كلام <b>&', options: [], product: 'عود', call: 'اطلبه' }, { primary: '#ffffff', accent: '#ffffff', pic, logo: pic }], [{ tpl: 'text', look: 'light', question: 'كلام', options: [], product: '', call: '' }, { bg: pic, name: 'المتجر' }]]) {
    const m = await sharp(await drawStory(spec, art)).metadata(); assert.deepEqual([m.width, m.height, m.format], [1080, 1920, 'jpeg']); }
});
test('الطرق: المباشر بيغلب OneUp، واليد للي مالوش غيرها، ويوتيوب وتيك توك برّه', () => {
  const D = [{ key: 'ig', net: 'instagram' }, { key: 'tt', net: 'tiktok' }, { key: 'hand_snapchat', net: 'snapchat', hand: 'r@x' }], U = [{ id: '1', type: 'Instagram' }, { id: '2', type: 'snapchat' }, { id: '3', type: 'youtube' }], N = ['instagram', 'facebook', 'snapchat'];
  assert.deepEqual([routes(N, D, U).direct.map(a => a.key), routes(N, D, U).up.map(a => a.id)], [['ig'], ['2']]);
  assert.deepEqual(routes(N, D, []).direct.map(a => a.key), ['ig', 'hand_snapchat']); assert.deepEqual(routes(['facebook'], D, U), { direct: [], up: [] });
  const T = (...l) => ({ targets: Object.fromEntries(l.map((status, i) => [i, { status }])) });
  assert.deepEqual([stateOf(null, null), stateOf(T('scheduled', 'published')), stateOf(T('published', 'failed')), stateOf(null, { status: { 1: 'Failed' } }), stateOf(T('cancelled'), { status: { 1: 'Cancelled' } }), stateOf(T('check'))], [null, 'scheduled', 'published', 'failed', 'cancelled', 'failed']);
});

// ─────────── التشغيل كله على قاعدة وهمية ───────────
function world({ direct = [{ key: 'ig', net: 'instagram' }], oneup = [], stories = { on: true, by: 'boss@x' }, at = '2027-01-02T10:00:00+03:00' } = {}) {
  let t = Date.parse(at); const D = {}, log = [], sent = [], B = 'w/brands/b', get = p => D[p] && structuredClone(D[p]);
  const snap = p => ({ id: p.split('/').pop(), exists: !!D[p], data: () => get(p) });
  const ref = p => ({ id: p.split('/').pop(), path: p, get: async () => snap(p), set: async (x, o) => { D[p] = o?.merge || o?.mergeFields ? { ...D[p], ...structuredClone(x) } : structuredClone(x); },
    update: async x => { for (const [k, v] of Object.entries(x)) { const l = k.split('.'), e = l.pop(); let c = D[p]; for (const s of l) c = c[s] ||= {}; c[e] = v; } } });
  const q = (c, fs = []) => ({ doc: (id = 'auto' + Object.keys(D).length) => ref(`${c}/${id}`), where: (f, _, v) => q(c, [...fs, d => d[f] === v]), limit: () => q(c, fs), get: async () => ({ docs: Object.keys(D).filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/') && fs.every(f => f(D[k]))).map(snap) }) });
  const db = { doc: ref, collection: c => q(c), runTransaction: fn => fn({ get: r => r.get(), set: (r, x, o) => r.set(x, o), update: (r, x) => r.update(x) }) };
  D[B] = { name: 'متجر', identity: { primary: '#551282' }, modules: { content: { stories } } };
  const piece = (id, x = {}) => { D[`${B}/m/studio/rows/ideas__${id.toLowerCase()}`] = { s: 'الأفكار', o: 2, u: 1, v: COLS.map(k => ({ id, content_type: 'ستوري', stage: 'ready', publish_date: '2027-01-02', script: TOV('عود ولا بخور؟'), caption: 'الاختيارات: عود / بخور', log: '[]', ...x })[k] ?? '') }; };
  const posts = {}, ups = {}; let fail = null, n = 0;
  const pub = { accounts: async () => direct, get: async id => posts[id] || null, schedule: async (i, who, id) => { if (!posts[id]) { posts[id] = { status: 'scheduled', input: i, targets: Object.fromEntries(i.keys.map(k => [k, { status: 'scheduled' }])) }; log.push(['direct', i.piece, i.when]); } return { id }; },
    cancel: async id => { posts[id].status = 'cancelled'; for (const x of Object.values(posts[id].targets)) x.status = 'cancelled'; log.push(['cancel', id]); }, retry: async id => { posts[id].status = 'scheduled'; for (const x of Object.values(posts[id].targets)) x.status = 'scheduled'; log.push(['retry', id]); } };
  const up = { accounts: async () => oneup, get: async id => ups[id] || null, refresh: async () => {}, schedule: async i => { log.push(['oneup', i.piece, i.when]); if (fail) throw new Error(fail); const id = 'up' + ++n; ups[id] = { input: i, status: { [n]: 'Scheduled' } }; return { id, errors: [] }; }, cancel: async id => { for (const k in ups[id].status) ups[id].status[k] = 'Cancelled'; log.push(['upcancel', id]); } };
  const S = storyRunner({ db, WS: 'w', pub, up, draw: async spec => Buffer.from(JSON.stringify(spec)), fetchImg: async () => { throw new Error('403'); }, save: async () => 'https://img/' + ++n, notifyUsers: async (to, x) => { sent.push({ to, ...x }); }, now: () => t, sleep: async () => {} });
  return { D, S, log, sent, posts, ups, piece, doc: id => D[`${B}/m/studio/stories/${id.toLowerCase()}`], row: id => Object.fromEntries(COLS.map((k, i) => [k, D[`${B}/m/studio/rows/ideas__${id.toLowerCase()}`].v[i]])), go: m => { t += m * 60e3; }, failUp: m => { fail = m; }, done: st => { for (const p of Object.values(posts)) if (p.status === 'scheduled') { p.status = st; for (const x of Object.values(p.targets)) { x.status = st; x.url = 'https://ig/1'; } } } };
}
test('الستوري بيتجدول مرة واحدة في ميعاده، ولما ينزل القطعة بتبقى «منشور»', async () => {
  const w = world(); w.piece('S1'); w.piece('S2'); w.piece('S3', { publish_date: '2027-01-03' }); w.piece('S4', { publish_date: '2027-01-09' }); w.piece('S5', { publish_date: '2027-01-01' }); w.piece('S6', { stage: 'plan_ok' }); w.piece('S7', { content_type: 'بوست' });
  assert.equal((await w.S.sync('b')).scheduled, 3); assert.deepEqual(w.log, [['direct', 'S1', '2027-01-02T17:00'], ['direct', 'S2', '2027-01-02T18:00'], ['direct', 'S3', '2027-01-03T17:00']]);
  await w.S.sync('b'); w.go(30); await w.S.sync('b'); assert.equal(w.log.length, 3);
  const i = w.posts[w.doc('S1').post].input; assert.deepEqual([i.story, i.kind, i.piece, i.media.length], [true, 'image', 'S1', 1]); assert.match(i.text, /1\. عود\n2\. بخور/);
  w.done('published'); w.go(600); await w.S.sync('b'); assert.deepEqual([w.row('S1').stage, w.row('S1').post_link, w.doc('S1').live], ['published', 'https://ig/1', false]); assert.match(w.row('S1').log, /نزل لوحده/);
  await w.S.sync('b'); assert.equal(w.log.length, 3);
});
test('التعديل بيبدّل المتجدول، والإيقاف والتراجع، واللي اتلغى من القايمة مابيرجعش لوحده', async () => {
  const w = world(); w.piece('S1'); await w.S.sync('b'); const first = w.doc('S1').post;
  await w.S.set('b', 'S1', { question: 'سؤال جديد؟' }, 'a@x'); await w.S.sync('b'); assert.notEqual(w.doc('S1').post, first); assert.match(w.posts[w.doc('S1').post].input.text, /سؤال جديد/); assert.equal(w.posts[first].status, 'cancelled');
  await w.S.set('b', 'S1', {}, 'a@x'); await w.S.sync('b'); assert.equal(w.posts[w.doc('S1').post].status, 'scheduled');
  await w.S.skip('b', 'S1', true, 'a@x'); await w.S.sync('b'); assert.deepEqual([w.doc('S1').post, w.doc('S1').live], [null, false]); const n = w.log.length; await w.S.sync('b'); assert.equal(w.log.length, n);
  await w.S.skip('b', 'S1', false, 'a@x'); await w.S.sync('b'); const p = w.posts[w.doc('S1').post]; assert.equal(p.status, 'scheduled');
  p.status = 'cancelled'; p.targets.ig.status = 'cancelled'; await w.S.sync('b'); await w.S.sync('b'); assert.deepEqual([w.doc('S1').skip, w.log.at(-1)[0]], [true, 'direct']);
  p.status = 'scheduled'; p.targets.ig.status = 'scheduled'; await w.S.sync('b'); assert.deepEqual([w.doc('S1').skip, w.doc('S1').live], [false, true]); // رجّعه من القايمة
  assert.equal(Object.values(w.posts).filter(x => x.status === 'scheduled').length, 1);
  w.go(7 * 60 - 3); await assert.rejects(w.S.set('b', 'S1', { question: 'متأخر؟' }, 'a@x'), /بينزل دلوقتي/);
});
test('قفل النشر التلقائي أو رجوع القطعة للتعديل بيلغي اللي لسه مانزلش بس', async () => {
  const w = world(); w.piece('S1'); w.piece('S2', { publish_date: '2027-01-03' }); await w.S.sync('b');
  w.piece('S2', { publish_date: '2027-01-03', stage: 'brief' }); await w.S.sync('b'); assert.deepEqual([w.doc('S1').live, w.doc('S2').live], [true, false]);
  const p = w.posts[w.doc('S1').post]; p.status = 'working'; p.targets.ig.status = 'sending'; await w.S.config('b', { on: false }, 'boss@x'); await w.S.sync('b'); assert.equal(w.doc('S1').live, true);
  p.status = 'published'; p.targets.ig.status = 'published'; await w.S.sync('b'); assert.equal(w.row('S1').stage, 'published');
});
test('OneUp: الرد الضايع بيقف ومايتكررش، والرفض الواضح بيتجرّب تاني بحد', async () => {
  const o = [{ id: '7', type: 'snapchat', name: 's' }], w = world({ direct: [], oneup: o }); w.piece('S1'); w.failUp('مش قادر أوصل لـ OneUp: timeout'); await w.S.sync('b'); await w.S.sync('b');
  assert.deepEqual([w.log.length, w.doc('S1').status, w.sent.length], [1, 'check', 1]); w.failUp(null); await w.S.retry('b', 'S1'); await w.S.sync('b'); assert.deepEqual([w.log.length, w.doc('S1').live], [2, true]);
  const k = Object.keys(w.ups)[0]; w.ups[k].status = { 1: 'Published' }; await w.S.sync('b'); assert.equal(w.row('S1').stage, 'published');
  const r = world({ direct: [], oneup: o }); r.piece('S1'); r.failUp('OneUp: bad'); for (let i = 0; i < 9; i++) await r.S.sync('b'); assert.deepEqual([r.log.length, r.sent.length], [5, 1]);
});
test('ناقص كلام أو حساب = تنبيه واحد للي شغّله، والميعاد اللي عدّى النهارده بينزل بعد شوية', async () => {
  const w = world({ at: '2027-01-02T20:00:00+03:00' }); w.piece('S1', { script: '', caption: '' }); w.piece('S2'); await w.S.sync('b'); await w.S.sync('b');
  assert.deepEqual([w.doc('S1').status, w.sent.length, w.sent[0].to], ['missing', 1, ['boss@x']]); assert.deepEqual(w.log, [['direct', 'S2', '2027-01-02T20:05']]);
  await w.S.set('b', 'S1', { question: 'كلام جديد' }, 'a@x'); await w.S.sync('b'); assert.equal(w.doc('S1').live, true);
  const x = world({ direct: [{ key: 'tt', net: 'tiktok' }] }); x.piece('S1'); await x.S.sync('b'); assert.match(x.doc('S1').error, /مفيش حساب/);
  const off = world({ stories: { on: false } }); off.piece('S1'); await off.S.sync('b'); assert.equal(off.log.length, 0);
});
test('الكارت: القايمة والصور، والمنتج اللي صورته مابتفتحش بينزل من غيرها، والصلاحيات', async () => {
  const w = world(); w.piece('S1', { product: 'عطر' }); w.D['w/brands/b/m/products/remote/x_1'] = { name: 'عطر', images: [{ url: 'https://s/1.png' }] };
  const A = (action, p = {}, role = 'manager') => storyAction(w.S, 'b', action, p, { email: 'a@x', role, save: async () => 'https://bg/1' });
  let l = await A('stories', {}, 'viewer'); assert.deepEqual([l.canEdit, l.items.length, l.items[0].status, l.items[0].hasPic, l.items[0].img], [false, 1, 'wait', true, null]);
  const art = await A('storyArt', { ids: ['S1'] }, 'designer'); assert.match(art.S1, /^https/); l = await A('stories'); assert.deepEqual([l.items[0].img, l.items[0].noPic], [art.S1, true]);
  for (const a of ['storySet', 'storyCfg', 'storySkip', 'storyBg', 'storyDraw']) await assert.rejects(A(a, { id: 'S1' }, 'designer'), /للمعتمد/);
  assert.match((await A('storyDraw', { id: 'S1', ov: { question: 'س؟' } })).img, /^data:image/); assert.ok((await A('storyDraw', { id: 'S1', ov: { tpl: 'poll', options: ['أ'] } })).missing);
  const c = await A('storyCfg', { hour: 20, nets: ['instagram'] }); assert.deepEqual([c.cfg.hour, c.cfg.nets], [20, ['instagram']]); await assert.rejects(A('storyCfg', { nets: [] }), /منصة واحدة/);
  await assert.rejects(A('storyBg', { data: 'AAAA' }), /صورة/); const g = await A('storyBg', { data: Buffer.from([255, 216, 1]).toString('base64') }); assert.deepEqual(g.cfg.bgs, ['https://bg/1']); assert.deepEqual((await A('storyBg', { remove: 'https://bg/1' })).cfg.bgs, []);
});
