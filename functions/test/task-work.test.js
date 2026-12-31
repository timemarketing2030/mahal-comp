import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/task-work.js';

const T = { assignee: 'a@x', brandId: 'b1', at: '2026-12-28T07:30:00.000Z', done: true, doneAt: '2026-12-28T11:10:00.000Z' }, NOW = Date.parse('2026-12-31T08:00:00Z');
const E = (at, text, type = 'products', brandId = 'b1') => ({ at, text, type, brandId }), all = () => true;

test('طلبات البحث اللي اتعملت وقت المهمة بتبان بكودها واسمها، من غير الدخول والتنقّل واللي قبل المهمة', () => {
  const l = [E('2026-12-28T03:11:00.000Z', 'Prf_003: اعتمد المنتج'), E('2026-12-28T10:57:00.000Z', 'طلب منتج جديد REQ-067: معمول ملكي'), E('2026-12-28T10:58:00.000Z', 'طلب منتج جديد REQ-068: بخور'), E('2026-12-28T10:59:00.000Z', 'فتح المنتجات', 'open'), E('2026-12-28T11:27:00.000Z', 'Prf_019: اعتمد المنتج (جاهز للرفع)'), E('2026-12-28T10:59:00.000Z', 'طلب منتج جديد REQ-001: تاني', 'products', 'b2')];
  const r = W.workRows(T, l, all, NOW);
  assert.deepEqual(r.map(x => [x.code, x.name, !!x.late]), [['REQ-068', 'بخور', false], ['REQ-067', 'معمول ملكي', false], ['Prf_019', undefined, true]]);
  assert.deepEqual(r[2].acts, ['اعتمد المنتج (جاهز للرفع)']);
});
test('كذا حركة على نفس المنتج سطر واحد، وشغل قسم المهمة قبل الأقسام التانية', () => {
  const r = W.workRows({ ...T, module: 'products' }, [E('2026-12-28T08:00:00.000Z', 'Prf_1: خلّص «الصور»'), E('2026-12-28T09:00:00.000Z', 'Prf_1: خلّص «الوصف»'), E('2026-12-28T10:00:00.000Z', 'بعت التجميعة', 'bundle_sent')], all, NOW);
  assert.equal(r.length, 2); assert.deepEqual(r[0].acts, ['خلّص «الوصف»', 'خلّص «الصور»']); assert.equal(r[1].module, 'fulfillment'); assert.ok(r[1].other);
});
test('المدة: من ساعة ما بقت عليه، ولحد الاعتماد أو 3 أيام بعد التسليم', () => {
  assert.equal(W.workWindow({ ...T, assignedAt: '2026-12-28T09:00:00.000Z' }, NOW).from, '2026-12-28T09:00:00.000Z');
  assert.equal(W.workWindow(T, NOW + 9 * 864e5).to, '2026-12-31T11:10:00.000Z'); assert.equal(W.workWindow({ ...T, approvedAt: '2026-12-28T12:00:00.000Z' }, NOW).to, '2026-12-28T12:00:00.000Z');
  assert.deepEqual(W.workRows({ ...T, at: null }, [E('2026-12-28T10:00:00.000Z', 'x')], all, NOW), []);
});
test('اللي مالوش دور في قسم مايشوفش شغله', () => {
  const l = [E('2026-12-28T10:00:00.000Z', 'سجّل مصروف 500', 'accounting'), E('2026-12-28T10:00:00.000Z', 'طلب منتج جديد REQ-1: س')];
  assert.deepEqual(W.workRows(T, l, (b, m) => m === 'products', NOW).map(r => r.module), ['products']);
});
test('بيانات الطلب والمنتج وقطعة الاستوديو', () => {
  assert.deepEqual(W.withDoc({ code: 'REQ-1', acts: [] }, { code: 'REQ-1', name: 'بخور', steps: {} }, { where: 'التسعير' }), { code: 'REQ-1', acts: [], name: 'بخور', where: 'التسعير', kind: 'req', open: true });
  const i = W.withDoc({ code: 'P1' }, { sku: 'P1', name: 'عطر', images: [{ url: 'https://i/1' }], journey: { steps: { images: { done: true, by: 'a@x', at: '2' }, desc: { done: true, by: 'z@x', at: '3' } } } }, { email: 'a@x' });
  assert.equal(i.step, 'images'); assert.equal(i.img, 'https://i/1'); assert.equal(i.kind, 'item'); assert.equal(W.withDoc({ code: 'P1' }, { sku: 'P1' }).open, false);
  const c = ['id', 'stage', 'final_idea', 'files_link'], s = W.studioRow({ acts: ['سلّم مرحلتها'] }, ['i1', 'edit', 'ريل العود', 'شوف https://drive.google.com/x'], c, { edit: { label: 'التصميم' } });
  assert.equal(s.url, 'https://drive.google.com/x'); assert.equal(s.where, 'التصميم'); assert.equal(s.name, 'ريل العود');
});
test('المرتبط بالمهمة بس: مهمة بنر مابتعرضش قطع الاستوديو اللي صاحبها سلّمها في نفس الوقت', () => {
  const piece = (id, name) => ({ key: `b1|content|ideas__${id}|false`, code: '', name, module: 'content', acts: ['سلّم مرحلتها'] }), req = (code, name) => ({ key: `b1|products|${code}|false`, code, name, module: 'products', acts: ['طلب منتج جديد'] });
  const rows = [piece('P-1', 'صورة العرض كامل: عود مروكي'), piece('P-2', 'بنر للصفحة'), req('REQ-067', 'معمول ملكي'), req('REQ-068', 'بخور العنبر'), req('REQ-070', 'مسك الطهارة')], names = t => W.relatedWork(t, rows).map(r => r.name);
  assert.deepEqual(names({ title: 'الاشراف على إنشاء بنر للصفحة الرئيسة خاص بالعروض بصيغة عامه دون تحديد عرض أو موسم' }), []);
  assert.deepEqual(names({ title: 'تنزل المعمول و البخور' }), ['معمول ملكي', 'بخور العنبر']); assert.deepEqual(names({ title: 'مونتاج P-1' }), ['صورة العرض كامل: عود مروكي']);
  assert.deepEqual(names({ title: 'صور مسك', files: [{ id: 'f' }] }), []); assert.equal(names({ title: 'خلّص اللي عليك', module: 'products' }).length, 3); assert.deepEqual(names({ title: 'خلّص اللي عليك', module: 'content' }), []);
});
