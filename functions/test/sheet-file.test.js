import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readSheetFile, decodeText } from '../../src/core/sheet-file.js';
import * as M from '../../src/modules/content/plan-model.js';

const file = (buf, name) => { const b = new Uint8Array(buf); return { name, size: b.length, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) }; };
const fx = n => file(readFileSync(new URL('./fixtures/' + n, import.meta.url)), n);

test('ملف Excel: الأوراق الظاهرة، والتواريخ الحقيقية، والنوع من اسم الورقة', async () => {
  const r = M.fromSheets(await readSheetFile(fx('plan.xlsx'), M.parseTable), '2027-01');
  assert.deepEqual(r.rows.map(x => [x.date, x.type, x.design]), [['2027-01-09', 'بوست', 'فكرة <أولى>'], ['2027-01-10', 'بوست', 'فكرة تانية'], ['2027-01-12', 'ريل', 'ريل التجربة']]);
  assert.equal(r.rows[0].product, 'عطر & بخور'); assert.equal(r.rows[0].caption, 'سطر أول\nسطر تاني'); assert.match(r.rows[2].tov, /قول كذا/);
});

test('جدول Word وCSV (UTF-8 وترميز ويندوز العربي)', async () => {
  const w = M.fromSheets(await readSheetFile(fx('plan.docx'), M.parseTable), '2027-01').rows;
  assert.deepEqual([w.length, w[0].date, w[0].type, w[0].caption], [1, '2027-01-11', 'ستوري', 'سطر\nتاني']);
  const c = M.fromSheets(await readSheetFile(file(new TextEncoder().encode('التاريخ,النوع,الفكرة,الكابشن\n2027-01-13,بوست,ف,"ك، ك"\n'), 'a.csv'), M.parseTable), '2027-01').rows;
  assert.deepEqual([c.length, c[0].caption], [1, 'ك، ك']);
  assert.equal(decodeText(new Uint8Array([0xc7, 0xe1, 0xe4, 0xe6, 0xda]).buffer), 'النوع');
});

test('الملفات اللي مابتتقريش بترجع رسالة واضحة', async () => {
  await assert.rejects(readSheetFile(file(new TextEncoder().encode('%PDF-1.7'), 'a.pdf'), M.parseTable), /PDF/);
  await assert.rejects(readSheetFile(file([0xd0, 0xcf, 0x11, 0xe0], 'a.xls'), M.parseTable), /xlsx/);
  await assert.rejects(readSheetFile(file([], 'a.csv'), M.parseTable), /فاضي/);
  await assert.rejects(readSheetFile({ name: 'a.xlsx', size: 20e6 }, M.parseTable), /15 ميجا/);
});

test('الملف بيملا السطور الفاضية، والمكتوب بيفضل، والفاضي التلقائي بيتشال', () => {
  const row = x => ({ ...M.blank(), ...x });
  const rows = [row({ date: '2027-01-07', type: 'بوست', design: 'بداية موسم', auto: true }), row({ date: '2027-01-09', type: 'ريل', auto: true, rid: 'r9' }), row({ date: '2027-01-10', type: 'بوست', auto: true }), row({ date: '2027-01-12', type: 'بوست' })];
  const r = M.fillEmpty(rows, [row({ date: '2027-01-09', type: 'بوست', design: 'أ' }), row({ date: '2027-01-20', type: 'ريل', design: 'ب' })]);
  assert.deepEqual([r.filled, r.dropped], [1, 1]);
  assert.deepEqual(r.rows.map(x => [x.date, x.type, x.design]), [['2027-01-07', 'بوست', 'بداية موسم'], ['2027-01-09', 'بوست', 'أ'], ['2027-01-12', 'بوست', ''], ['2027-01-20', 'ريل', 'ب']]);
  assert.equal(r.rows[1].rid, 'r9'); assert.equal(rows[1].design, ''); // المسودة الأصلية مابتتغيرش قبل الموافقة
});

test('خطة الكاتب متلصقة في شيت المنصة بعناوين إنجليزي: كله بيتنقل، والباقي من السطر التلقائي مابيلخبطش', () => {
  const head = ['Num', 'publish Date', 'design idea', 'Ref', 'Type of the content', 'Tov', 'Caption', 'subtitle Reel', '', 'ريفيرنس', 'تصميم ولا تصوير', 'ملاحظات', 'الحالة (من المنصة)', 'رقم السطر (ماتغيّروش)'];
  const r = M.fromSheet([['خطة شهر 1'], head,
    ['post 1', '2027-01-02', 'فكرة', '#ERROR!', 'Post', 'تسبق حضورك', 'كابشن', '', '', '', 'تصميم', 'موسم: إجازة', '', 'a'],
    ['Reel 1', '2027-01-03', 'سيناريو', '#ERROR!', 'Reel', '', 'كابشن ريل', 'هالقطعة', '', '', 'تصميم', '', '', 'b'],
    ['story 1', '2027-01-04', 'صورتان', '#ERROR!', 'Story', '', 'وش ودّك؟', '', '', '', 'تصوير', '', '', 'c'],
    ['', '', '', '', '', '', '', '', '', '', '', 'يومي طول الشهر', '', 'd']], '2027-01');
  assert.deepEqual(r.unknown, []); assert.equal(r.rows.length, 3);
  const row = x => ({ ...M.blank(), auto: true, ...x });
  const out = M.mergeSheet([row({ rid: 'a', date: '2027-01-07', type: 'بوست', notes: 'موسم: إجازة', tag: 'season' }), row({ rid: 'b', date: '2027-01-03', type: 'بوست' }), row({ rid: 'c', date: '2027-01-04', type: 'ريل', shoot: 'تصوير' }), row({ rid: 'd', type: 'ستوري', design: 'يومي', notes: 'يومي طول الشهر', tag: 'daily' })], r.rows);
  const by = Object.fromEntries(out.map(x => [x.rid, x]));
  assert.deepEqual([by.a.date, by.a.design, by.a.tov, by.a.notes, by.a.tag, by.a.ref, by.a.auto], ['2027-01-02', 'فكرة', 'تسبق حضورك', '', undefined, '', undefined]);
  assert.deepEqual([by.b.type, by.b.shoot, by.b.subtitle, by.b.caption], ['ريل', 'تصوير', 'هالقطعة', 'كابشن ريل']);
  assert.deepEqual([by.c.type, by.c.tov, by.c.caption], ['ستوري', 'وش ودّك؟', '']);
  assert.deepEqual([by.d.type, by.d.design, by.d.tag], ['ستوري', 'يومي', 'daily']);
  assert.equal(M.sendError(out, '2027-01'), '');
});
