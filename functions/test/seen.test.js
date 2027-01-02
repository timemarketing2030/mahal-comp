// «شفتها في مكان، ماتطلعش في الباقي»: الجرس وشاشة الجهاز، وإشعار القطعة بعد ما حد يعتمدها. بيانات تجربة
import test from 'node:test';
import assert from 'node:assert/strict';
import { notesOfTasks, notesOfPlace, remindsOf, staleOs } from '../../src/core/seen-model.js';
import { staleNotices } from '../src/studio/piece-room.js';
const ids = l => l.map(n => n.id);

test('شاف المهمة في القايمة أو فتح كارتها', () => {
  const N = [{ id: 1, key: 'task:T~1' }, { id: 2, key: 'taskdue:T~1' }, { id: 3, key: 'taskask:T~1' }, { id: 4, key: 'task:T2' }, { id: 5, key: 'task:T~1', read: true }, { id: 6 }];
  assert.deepEqual(ids(notesOfTasks(N, ['T~1'])), [1, 2]); assert.deepEqual(ids(notesOfTasks(N, ['T~1'], true)), [1, 2, 3]);
});
test('فتح القسم أو المحادثة', () => {
  const N = [{ id: 1, link: '#/b/content' }, { id: 2, link: '#/all/mytasks' }, { id: 3, link: '#/all/chat/b~b' }, { id: 4, link: '#/all/chat/b~b/r1' }, { id: 5, link: '#/all/mytasks', key: 'taskdue:T' }, { id: 6, link: '#/b/contentx' }, { id: 7, link: '' }];
  assert.deepEqual(ids(notesOfPlace(N, '#/b/content')), [1]); assert.deepEqual(ids(notesOfPlace(N, '#/b/content/tab')), [1]);
  assert.deepEqual(ids(notesOfPlace(N, '#/all/mytasks')), []); assert.deepEqual(ids(notesOfPlace(N, '')), []);
  assert.deepEqual(ids(notesOfPlace(N, '#/b/chat/b~b')), [3]); assert.deepEqual(ids(notesOfPlace(N, '#/all/chat/b~b/r1')), [3, 4]);
  assert.deepEqual(ids(notesOfPlace(N, '#/all/chat/me~x%40t')), [5]);
});
test('تذكيراتي: آخر تذكير عن مهمة شافها، مش رسالة من شخص', () => {
  const c = { lastFrom: 'system', lastText: 'تذكير · صمّم البوستر' };
  assert.equal(remindsOf(c, [{ title: 'صمّم البوستر' }]), true); assert.equal(remindsOf(c, [{ title: 'تاني' }]), false); assert.equal(remindsOf({ ...c, lastFrom: 'a@t' }, [{ title: 'صمّم البوستر' }]), false);
});
test('شاشة الجهاز: المقروء واللي اتشال من السيرفر بيختفي، والجديد والمكالمة لأ', () => {
  const now = 1e9, o = (tag, age = 2e5, title = '') => ({ tag, at: now - age, title }), N = [{ key: 'task:A', read: true }, { key: 'task:B', read: false }];
  assert.deepEqual(staleOs([o('task:A', 0), o('task:B'), o('studio:b:F1'), o('studio:b:F2', 5e3), o('neworder-b-x'), o('chat-c1'), o('chat-c2'), o('chat-c3'), o('mention-c1', 2e5, '📞 حد بيتصل')], N, [['c1', false], ['c2', true]], now).map(x => x.tag), ['task:A', 'studio:b:F1', 'chat-c1']);
  assert.deepEqual(staleOs([o('neworder-b-x'), o('remind-1')], [], [], now).map(x => x.tag), ['neworder-b-x']);
});
test('القطعة اتحركت: إشعارها القديم بيتشال من الكل، والمجمّع لأصحاب المرحلة اللي فاتت بس', () => {
  const rows = [['a@t', 'approver'], ['d@t', 'designer']].map(([e, r]) => ({ s: 'الفريق', v: [e, e, r, 'نعم'] })), mv = (id, old, stage) => ({ piece: { id, stage }, old });
  assert.deepEqual(staleNotices('b', [mv('F1', 'final_ok', 'ready'), mv('F2', 'edit', 'edit')], rows), ['studio:b:F1']);
  assert.ok(staleNotices('b', Array.from({ length: 6 }, (_, i) => mv('F' + i, 'plan_ok', 'edit')), rows).includes('studio:bulk:b:a@t')); assert.equal(staleNotices('b', Array.from({ length: 6 }, (_, i) => mv('F' + i, 'plan_ok', 'edit')), rows).length, 7);
});
