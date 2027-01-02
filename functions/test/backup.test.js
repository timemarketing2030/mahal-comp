// الباك أب الموحّد: تحويل أي بيانات لتابات، بأرقام وهمية بالكامل
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/backup-model.js';

test('الأسرار بتتشال في أي مستوى', () => {
  const x = B.clean({ name: 'x', apiKey: 'S', nested: { access_token: 'T', ok: 1, deep: [{ password: 'P', v: 2 }] } });
  assert.deepEqual(x, { name: 'x', nested: { ok: 1, deep: [{ v: 2 }] } });
});

test('التواريخ ← ISO، وTimestamp بتاع Firestore كمان', () => {
  assert.equal(B.cell(new Date('2026-12-01T10:00:00Z')), '2026-12-01T10:00:00.000Z');
  assert.equal(B.cell({ toDate: () => new Date('2026-12-02T00:00:00Z') }), '2026-12-02T00:00:00.000Z');
  assert.equal(B.cell({ _seconds: 1796083200, _nanoseconds: 0 }), new Date(1796083200e3).toISOString());
});

test('الخانة: المصفوفة البسيطة بفاصلة، والكائن JSON، والمعادلات بتتعطل', () => {
  assert.equal(B.cell(['أ', 'ب']), 'أ، ب');
  assert.equal(B.cell({ a: 1 }), '{"a":1}');
  assert.equal(B.cell('=IMPORTXML("x")'), `'=IMPORTXML("x")`);
  assert.equal(B.cell(5), 5);
  assert.equal(B.cell(null), '');
  assert.ok(B.cell('x'.repeat(60000)).length <= B.MAX_CELL + 1);
});

test('الجدول: الأعمدة من الحقول بالأكتر تكرارًا، والحقول الزيادة في عمود واحد', () => {
  const docs = [{ id: 'o1', data: { total: 100, status: 'done', token: 'S' } }, { id: 'o2', data: { total: 50, note: 'هدية' } }];
  const t = B.toTable(docs);
  assert.deepEqual(t.header, ['المعرّف', 'total', 'note', 'status']);
  assert.deepEqual(t.rows[1], ['o2', 50, 'هدية', '']);
  const wide = [{ id: 'w', data: Object.fromEntries(Array.from({ length: B.MAX_COLS + 3 }, (_, i) => ['f' + String(i).padStart(3, '0'), i])) }];
  const tw = B.toTable(wide);
  assert.equal(tw.header.length, 1 + B.MAX_COLS + 1);
  assert.equal(tw.header.at(-1), 'باقي الحقول');
  assert.deepEqual(JSON.parse(tw.rows[0].at(-1)), { f060: 60, f061: 61, f062: 62 });
});

test('الحد الأقصى للصفوف بيتسجّل', () => {
  const docs = Array.from({ length: B.MAX_ROWS + 5 }, (_, i) => ({ id: 'd' + i, data: { i } }));
  const t = B.toTable(docs);
  assert.equal(t.rows.length, B.MAX_ROWS);
  assert.equal(t.truncated, B.MAX_ROWS + 5);
});

test('اسم التاب من المسار (عام لأي قسم)', () => {
  assert.equal(B.tabName('orders'), 'orders');
  assert.equal(B.tabName('m'), 'إعدادات الأقسام');
  assert.equal(B.tabName('m/products/items'), 'products · items');
  assert.equal(B.tabName('m/star/people/*/months'), 'star · people · months');
});

test('الدفعات: كل دفعة تحت الحد، والتاب الكبير لوحده', () => {
  const tab = n => ({ tab: 't' + n, header: ['a'], rows: [['x'.repeat(n)]] });
  const parts = B.batches([tab(10), tab(10), tab(500), tab(10)], 300);
  assert.deepEqual(parts.map(p => p.map(t => t.tab)), [['t10', 't10'], ['t500'], ['t10']]);
});

test('الفهرس وإعدادات البراند (من غير أسرار)', () => {
  const kv = B.keyValueTab('إعدادات البراند', { name: 'براند تجريبي', secretKey: 'S', modules: { x: { enabled: true } } });
  assert.deepEqual(kv.rows, [['modules', '{"x":{"enabled":true}}'], ['name', 'براند تجريبي']]);
  const ix = B.indexTab([{ tab: 'orders', source: 'orders', rows: 3 }, { tab: 'big', rows: B.MAX_ROWS, truncated: 25000 }], 'T');
  assert.equal(ix.rows[1][3], `اتنسخ أول ${B.MAX_ROWS} من 25000`);
});

test('الباك أب مافيهوش اسم براند ولا قسم متثبّت (غير شكل البلوجرز المرتب)', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(new URL('../src/backup.js', import.meta.url), 'utf8') + readFileSync(new URL('../src/backup-model.js', import.meta.url), 'utf8');
  assert.ok(!/ajdad|broaq|أجداد/i.test(src));
});

test('كل براند باك أبه عنده: مهامه وأحداثه وقنواته في شيته، وباك أب المنصة للعام والمحادثات الخاصة', () => {
  const g = new Map([['tasks', { rel: 'tasks', docs: [{ id: 1, data: { brandId: 'a' } }, { id: 2, data: {} }, { id: 3, data: { brandId: 'old' } }] }],
    ['chats/*/messages', { rel: 'chats/*/messages', docs: ['b~a', 'bm~a~content', 'all', 'dm~x@x~y@y', 'g~abcdef1'].map(c => ({ id: c, path: `chats/${c}/messages/m`, data: { brandId: 'a' } })) }], ['members', { rel: 'members', docs: [{ id: 'x', data: { brandId: 'a' } }] }]]);
  const ids = l => l.map(x => x.docs.map(d => d.id));
  assert.deepEqual(ids(B.pick(g, { brandId: 'a' })), [[1], ['b~a', 'bm~a~content']]);
  assert.deepEqual(ids(B.pick(g, { not: new Set(['a']) })), [[2, 3], ['all', 'dm~x@x~y@y', 'g~abcdef1'], ['x']]);
  const st = { sheet: { id: 's' }, copySheet: { id: 'c' } };
  assert.equal(B.brandSheet({ storage: { ...st, drive: {} } }).id, 'c'); assert.equal(B.brandSheet({ storage: { ...st, drive: { backup: false } } }).id, 's'); assert.equal(B.brandSheet({ storage: st }).id, 's'); assert.equal(B.brandSheet({}), null);
});

test('باك أب البراند الرابط درايفه بيتكتب هناك بس، ولو درايفه ماردّش بيتكتب عندنا', async () => {
  const { write, backupCode } = await import('../src/backup.js');
  const built = hide => ({ tabs: [{ tab: 't1', rows: [[1]] }, { tab: 'حساب', rows: [[2]] }], index: [{ tab: 't1', rows: 1 }, { tab: 'حساب', rows: 1 }], sheetId: 'S', copy: 'C', hide: new Set(hide) });
  const go = async (b, driveOk) => { const c = [], d = [], names = p => p.tabs.map(t => t.tab).slice(1); let saved;
    await write('x', b, { relay: async p => { c.push(...names(p)); return { ok: true }; }, drive: async (_i, p) => { d.push(...names(p)); return driveOk ? { ok: true } : { ok: false, error: 'واقع' }; }, save: async x => { saved = x; } }); return { c, d, saved }; };
  let r = await go(built([]), true); assert.deepEqual([r.c, r.d, r.saved.ok, r.saved.where], [[], ['t1', 'حساب'], true, 'drive']);
  r = await go(built(['حساب']), true); assert.deepEqual([r.c, r.d], [['حساب'], ['t1']]);
  r = await go(built([]), false); assert.deepEqual([r.c, r.saved.ok, r.saved.where, r.saved.copy.ok], [['t1', 'حساب'], true, 'central', false]);
  r = await go({ ...built([]), sheetId: null }, false); assert.equal(r.saved.ok, false); assert.equal(r.saved.error, 'واقع');
  // نسخة الأكواد: مرة لكل إصدار
  let doc = { folder: { id: 'F' } }; const ups = [], ref = { get: async () => ({ data: () => doc }), set: async x => { doc = { ...doc, ...x }; } };
  const opt = { ref, fetchFn: async u => ({ ok: true, text: async () => "APP_VERSION = '1.2.3'", arrayBuffer: async () => new ArrayBuffer(9) }), relay: async p => { ups.push(p); return p.action === 'uploadStart' ? { ok: true, url: 'u' } : { ok: true, done: true, file: { webViewLink: 'L' } }; } };
  await backupCode(opt); await backupCode(opt); assert.equal(ups.length, 2); assert.equal(ups[0].name, 'Mahal Comp 1.2.3.zip'); assert.deepEqual([doc.code.ok, doc.code.url], [true, 'L']);
});
