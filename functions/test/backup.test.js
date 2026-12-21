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
