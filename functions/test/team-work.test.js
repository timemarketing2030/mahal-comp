// شغل كل واحد بالأرقام في لوحة المالك: العدّ من سجل القطع والحركات والتجميعات والمهام
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { counter, pieceWork, eventWork, workOf, topWork } from '../src/team-work.js';
import { teamWork, sheetRows } from '../src/team-work-fn.js';
import { repCounts } from '../src/sales-db.js';

const members = [{ email: 'd@x', name: 'المصمم' }, { email: 'm@x', name: 'المديرة' }, { email: 'p@x', name: 'المجهز' }];
const at = '2026-12-10T10:00:00Z', range = { from: '2026-12-01', to: '2026-12-31' };
const L = (by, text, t = at) => ({ by, text, at: t });

test('التصميم اللي رجع واتسلّم تاني = تصميم واحد وتعديل واحد', () => {
  const log = [L('المصمم', 'التصميم والمونتاج ← اعتماد التنفيذ'), L('المديرة', 'رجّعها لـ التصميم والمونتاج — كبّر الخط'), L('المصمم', 'بدّل الملف نهائي: a.png'), L('المصمم', 'التصميم والمونتاج ← اعتماد التنفيذ'), L('المديرة', 'اعتماد التنفيذ ← جاهز للنشر')];
  assert.deepEqual(pieceWork(JSON.stringify(log)).map(x => [x[0], x[1]]), [['المصمم', 'design'], ['المديرة', 'review'], ['المصمم', 'change'], ['المصمم', 'fix'], ['المديرة', 'review']]);
});
test('اللي اتراجع عن الإرجاع مايتحسبش، والسجل التالف مابيوقعش', () => {
  assert.deepEqual(pieceWork([L('المديرة', 'رجّعها لـ التصميم والمونتاج — x'), L('المديرة', 'اتراجع عن التعديل، ورجعت لـ اعتماد التنفيذ')]), []);
  assert.deepEqual(pieceWork('{مش json'), []);
});
test('أسماء المراحل هي نفسها اللي في الاستوديو', () => {
  const lg = readFileSync(new URL('../src/studio/logic.cjs', import.meta.url), 'utf8'), own = readFileSync(new URL('../src/team-work.js', import.meta.url), 'utf8');
  const names = [...own.slice(own.indexOf('const STAGE ='), own.indexOf('const WROTE')).matchAll(/'([^']*[\u0600-\u06ff][^']*)'/g)].map(m => m[1]);
  assert.equal(names.length, 10); for (const n of names) assert.ok(lg.includes(`label: '${n}'`), n);
});
test('أسماء خطوات المنتج هي نفسها اللي في الرحلة', () => {
  const j = readFileSync(new URL('../src/journey.js', import.meta.url), 'utf8'), own = readFileSync(new URL('../src/team-work.js', import.meta.url), 'utf8');
  const names = [...own.slice(own.indexOf('const STEP ='), own.indexOf('const logOf')).matchAll(/'([^']*[\u0600-\u06ff][^']*)'/g)].map(m => m[1]);
  assert.equal(names.length, 6); for (const n of names) assert.ok(j.includes(`name: '${n}'`), n);
});
test('الحركات: خطوة رجعت وخلصت تاني = تعديل، والمقال والبوليصات', () => {
  const back = new Set(), ev = text => eventWork({ type: 'products', brandId: 'a', text }, back)?.[0];
  assert.equal(ev('S1: خلّص «الوصف»'), 'write'); assert.equal(ev('S1: رجّع «الوصف» (قصير)'), 'review'); assert.equal(ev('S1: خلّص «الوصف»'), 'fix'); assert.equal(ev('S1: خلّص «الصور»'), 'design'); assert.equal(ev('S1: خلّص «خطوة خاصة»'), 'step');
  assert.deepEqual(eventWork({ type: 'seo', text: 'كتب مسودة مقال: س' }), ['article', 1]);
  assert.deepEqual(eventWork({ type: 'salla_issue', result: [{ ok: true }, { ok: false }, { ok: true }] }), ['ship', 2]);
  assert.equal(eventWork({ type: 'fulfillment', text: 'جهّز التجميعة 1 (3 طلب)' }), null);
});
test('مجموع الشخص من كل البراندات، والفترة بيوم الرياض، واللي برّه الفريق مايتعدّش', () => {
  const C = counter({ members, ...range }), d = t => ({ log: [L('المصمم', 'التصميم والمونتاج ← اعتماد التنفيذ', t)] });
  C.brand({ id: 'a', pieces: [d(at), d('2026-11-30T21:30:00Z'), d('2026-12-31T21:30:00Z'), { log: [L('حد تاني', 'التصوير ← اعتماد التصوير الخام')] }] });
  C.brand({ id: 'b', team: [['d@x', 'اسم الاستوديو']], pieces: [{ log: [L('اسم الاستوديو', 'التصميم والمونتاج ← اعتماد التنفيذ')] }],
    bundles: [{ orders: [1, 2, 3], pack: { ticks: { 1: at }, doneAt: at, doneBy: 'المجهز' } }, { orders: [1, 2], pack: { ticks: { 1: at }, to: ['p@x'] } }] });
  C.tasks([{ assignee: 'd@x', brandId: 'b', done: true, doneAt: new Date(at), reworks: 2 }, { assignee: 'd@x', done: true, cancelled: true, doneAt: at }]);
  C.events([{ type: 'ads', by: 'auto', at, text: 'x' }]);
  assert.deepEqual(workOf(C.people['d@x']), [['design', 3], ['task', 1], ['fix', 2]]);
  assert.deepEqual(workOf(C.people['d@x'], 'a'), [['design', 2]]);
  assert.deepEqual(workOf(C.people['d@x'], 'all', ['a']), [['design', 2]]);
  assert.deepEqual(workOf(C.people['p@x']), [['pack', 4]]);
  assert.deepEqual(Object.keys(C.people).sort(), ['d@x', 'p@x']);
});
test('اسم على شخصين مايتحسبش لحد', () => {
  const C = counter({ members: [{ email: '1@x', name: 'منى' }, { email: '2@x', name: 'منى' }], ...range });
  C.brand({ id: 'a', pieces: [{ log: [L('منى', 'التصوير ← اعتماد التصوير الخام')] }] });
  assert.deepEqual(C.people, {});
});
test('تواصل وبيعات الموظف: الطلب مرة واحدة والترجيع مايتعدّش', async () => {
  const D = { contacts: [{ id: '1', rep: 'd@x', day: '2026-12-10', st: 'sold', verified: true, order: '9' }, { id: '2', rep: 'd@x', day: '2026-12-10', st: 'nowa' }, { id: '3', rep: 'd@x', day: '2026-12-10', st: 'undo', replaces: '2' }], carts: [], leads: [{ rep: 'd@x', order: '9', wonAt: at }] };
  assert.deepEqual(await repCounts({ list: async c => D[c] }, range.from, range.to), [['d@x', { talk: 1, sale: 1 }]]);
});
test('السيرفر بيرجّع أرقام بس، وسجل واحد واقع مابيوقعش الباقي', async () => {
  const rows = [{ s: 'الأفكار', o: 1, v: ['id', 'log'] }, { s: 'الأفكار', o: 2, v: ['F1', JSON.stringify([L('المصمم', 'التصميم والمونتاج ← اعتماد التنفيذ')])] }];
  assert.equal(sheetRows(rows, 'الأفكار')[0].id, 'F1');
  const data = { 'W/members': members.map(m => ({ id: m.email, name: m.name })), 'W/brands/a/m/studio/rows': rows, 'W/tasks': [], 'W/events': [{ type: 'stock', by: 'p@x', brandId: 'a', at, text: 'سر' }, { type: 'stock', by: 'p@x', brandId: 'zzz', at }] };
  const col = p => { const q = { where: () => q, select: () => q, get: async () => { if (!data[p]) throw new Error('واقع'); return { docs: data[p].map(d => ({ id: d.id || '', data: () => d })) }; } }; return q; };
  const db = { collection: col, doc: () => ({ get: async () => ({ data: () => ({ modules: { content: { native: true } } }) }) }) };
  const r = await teamWork({ db, WS: 'W', brandIds: ['a'], ...range });
  assert.deepEqual(r.people, { 'd@x': { a: { design: 1 } }, 'p@x': { a: { change: 1 } } });
});
test('الكارت بيعرض 6 أرقام، وتعديل وتغيير دايمًا منهم', () => {
  const l = [['design', 9], ['write', 8], ['shoot', 7], ['task', 6], ['idea', 5], ['fix', 4], ['change', 3], ['review', 2]];
  assert.deepEqual(topWork(l).map(x => x[0]), ['design', 'write', 'shoot', 'task', 'fix', 'change']); assert.equal(topWork(l.slice(0, 3)).length, 3);
  const few = [['talk', 99], ['pack', 60], ['seo', 34], ['task', 27], ['design', 22], ['fix', 19], ['change', 9]];
  assert.deepEqual(topWork(few).map(x => x[0]), ['talk', 'pack', 'seo', 'design', 'fix', 'change']);
});
