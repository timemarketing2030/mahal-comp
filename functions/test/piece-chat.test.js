// شات كارت القطعة: التعديل بيرجّعها وبينزل مهمة، والتراجع، والقفل مع الاعتماد. على دالة studio نفسها بقاعدة وهمية في الذاكرة (بيانات تجربة)
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './piece-room-db.mjs';
import { editTurn, piecePing, editTask } from '../src/piece-chat.js';
import { planHref } from '../src/task-link.js';

test('المعتمد يكتب تعديل: القطعة بترجع للمصمم ومعاها مهمة وإشعار واحد، والكلام التاني بيتزاد عليها', async () => {
  const x = setup(), r = await x.call('ok@t', 'room');
  assert.deepEqual(r.members.sort(), ['des@t', 'ok@t']); assert.equal(r.closed, ''); assert.deepEqual([r.edit.to, r.edit.add, r.edit.names], ['edit', false, ['designer']]);
  assert.equal((await x.call('des@t', 'room')).edit, null);
  await x.call('ok@t', 'pieceEdit', { note: 'كبّر اللوجو' });
  assert.equal(x.row('stage'), 'edit'); assert.equal(x.row('review_note'), 'كبّر اللوجو');
  assert.equal(x.tasks().length, 1); assert.equal(x.tasks()[0].assignee, 'des@t'); assert.match(x.tasks()[0].details, /كبّر اللوجو/);
  assert.deepEqual(x.told.filter(([, n]) => n.type === 'content').map(([to]) => to), [['des@t']]);
  assert.equal(planHref(x.tasks()[0]), '#/b/content/content:content-mine~F1');
  await x.call('ok@t', 'pieceEdit', { note: 'والخط كمان' }); await x.call('ok@t', 'pieceEdit', { note: 'والخط كمان' }); // المتكرر ورا بعض مرة واحدة
  assert.equal(x.tasks()[0].details.split('والخط كمان').length, 2);
  assert.equal(x.row('stage'), 'edit'); assert.equal(x.row('review_note'), 'كبّر اللوجو\nوالخط كمان');
  assert.equal(x.tasks().length, 1); assert.match(x.tasks()[0].details, /اللوجو[\s\S]*الخط/);
  await assert.rejects(x.call('des@t', 'pieceEdit', { note: 'س' })); await assert.rejects(x.call('ok@t', 'pieceEdit', { note: '' }));
});
test('المصمم يسلّم: المهمة بتتقفل. المعتمد يعتمد: الشات بيتقفل، ولو رجعت بيفتح', async () => {
  const x = setup(); await x.call('ok@t', 'room'); await x.call('ok@t', 'pieceEdit', { note: 'عدّل' });
  await x.call('des@t', 'advance', { fields: {} });
  assert.equal(x.row('stage'), 'final_ok'); assert.equal(x.tasks()[0].done, true); assert.equal(x.chat().closed, '');
  await x.call('ok@t', 'advance', { fields: {} });
  assert.equal(x.row('stage'), 'ready'); assert.match(x.chat().closed, /اتعتمدت/);
  assert.equal((await x.call('ok@t', 'room')).edit, null);
});
test('التراجع: اللي رجّعها بس، وقبل ما الموظف يسلّم', async () => {
  const x = setup(); await x.call('ok@t', 'room'); await x.call('ok@t', 'pieceEdit', { note: 'غلط' });
  await assert.rejects(x.call('des@t', 'editUndo'));
  await x.call('ok@t', 'editUndo'); assert.equal(x.row('stage'), 'final_ok'); assert.equal(x.row('review_note'), ''); assert.equal(x.tasks()[0].done, true);
  await assert.rejects(x.call('ok@t', 'editUndo'));
  await x.call('ok@t', 'pieceEdit', { note: 'تاني' }); assert.equal(x.tasks().length, 1); assert.equal(x.tasks()[0].done, false);
  await x.call('des@t', 'advance', { fields: {} }); await assert.rejects(x.call('ok@t', 'editUndo'));
});
test('مين بينزّل تعديل ومين بيتنبّه', () => {
  const role = s => ({ raw_ok: 'approver', final_ok: 'approver', edit: 'designer' })[s], ok = r => r === 'approver', des = r => r === 'designer';
  assert.equal(editTurn('final_ok', des, role), null); assert.equal(editTurn('raw_ok', ok, role).to, 'shoot'); assert.equal(editTurn('ready', ok, role), null); assert.equal(editTurn('edit', ok, role).add, true);
  assert.deepEqual(piecePing({ members: ['a', 'b', 'v', 'w'], viewers: ['v', 'w'], talkers: ['w'] }, 'a'), ['b', 'w']);
  assert.equal(editTask({ brandId: 'b', piece: 'F1', title: 'x', to: 'edit', note: 'n', person: { email: 'd', name: 'د' }, byName: 'م', today: '2026-12-31', now: 1 }).set.due, '2027-01-01');
});

test('البنود والنسخة الجديدة والملخص: من التعديل لحد الاعتماد', async () => {
  const A = (id, o) => ({ id, name: id + '.png', url: `https://drive.google.com/file/d/${id}/view`, mime: 'image/png', sub: 'final', at: '2026-12-30T09:00:00Z', ...o });
  const x = setup({ assets: JSON.stringify([A('oldfile1')]) }), msgs = () => [...x.db.D].filter(([k]) => /g~p-.*\/messages\//.test(k)).map(([, v]) => v);
  // من غير ما حد يفتح الشات: بيتعمل، والعلامة على ملف القطعة بس
  await x.call('ok@t', 'sendBack', { note: 'الخط أوضح', pins: [{ file: 'oldfile1', x: .5, y: .5, text: 'كبّر اللوجو' }, { file: 'غريب', x: 0, y: 0, text: 'س' }] });
  assert.equal(x.row('review_note'), '• كبّر اللوجو\n• الخط أوضح'); assert.deepEqual(x.chat().edits.map(e => [e.text, e.x]), [['كبّر اللوجو', .5], ['الخط أوضح', undefined]]);
  assert.match(x.chat().edits[0].img, /^https:\/\/drive.google.com\/thumbnail\?id=oldfile1/); assert.deepEqual(msgs().map(m => m.work.k), ['edits']); assert.deepEqual(x.chat().members.sort(), ['des@t', 'ok@t']);
  // المصمم يعلّم، والمعتمد لأ
  const id = x.chat().edits[0].id; await assert.rejects(x.call('ok@t', 'editTick', { item: id }));
  assert.ok((await x.call('des@t', 'editTick', { item: id })).edits[0].done);
  const r = await x.call('des@t', 'room'); assert.deepEqual([r.can, r.piece.stage, r.piece.files[0].id], [{ ok: false, tick: true }, 'edit', 'oldfile1']);
  await x.call('des@t', 'libAdd', { swap: true, sub: 'final', file_id: 'newfile1', name: 'n.png', mime: 'image/png' }); await x.call('des@t', 'advance', { fields: {} });
  const v = msgs().find(m => m.work?.k === 'ver').work; assert.deepEqual([v.n, v.files.map(f => f.id), v.old.map(f => f.id), v.left], [2, ['newfile1'], ['oldfile1'], 1]);
  await assert.rejects(x.call('des@t', 'editTick', { item: id }));
  await x.call('ok@t', 'advance', { fields: {}, wrap: 'كلام من المتصفح' });
  assert.equal(x.chat().wrap.rounds, 1); assert.match(x.row('log'), /📌 اتعدّلت مرة: كبّر اللوجو · الخط أوضح/); assert.doesNotMatch(x.row('log'), /من المتصفح/); assert.equal(msgs().at(-1).work.k, 'ok');
});
test('كلام المعتمد المكتوب في الشات بيتحول هو نفسه لبنود، والتراجع بيشيلها', async () => {
  const x = setup(); await x.call('ok@t', 'room'); const k = [...x.db.D.keys()].find(k => k.startsWith('w/chats/g~p-'));
  x.db.D.set(k + '/messages/abc', { from: 'ok@t', text: 'عدّل', edit: true }); await x.call('ok@t', 'pieceEdit', { note: 'عدّل', msg: 'abc' });
  const m = [...x.db.D].filter(([p]) => p.startsWith(k + '/messages/')); assert.equal(m.length, 1); assert.equal(m[0][1].work.k, 'edits');
  await x.call('ok@t', 'editUndo'); assert.deepEqual([x.chat().edits, x.chat().rounds], [[], 0]);
});
test('شغل متسلّم بلينك فولدر درايف: صوره بتبان في الشات وبيتعلّم عليها، والنسخة الجديدة من الفولدر نفسه', async () => {
  const link = 'https://drive.google.com/drive/folders/folder01?usp=sharing'; let inside = [{ id: 'dirpic01', name: 'a.png', type: 'image/png', size: 9 }, { id: 'dirpdf01', name: 'a.pdf', type: 'application/pdf', size: 9 }], asked = 0;
  const x = setup({ files_link: link, folder: 'https://drive.google.com/drive/folders/own00001', drive: async (b, r) => { asked++; assert.deepEqual([b, r.action, r.id], ['b', 'driveList', 'folder01']); return inside ? { ok: true, files: inside } : { ok: false }; } }), M = 'w/brands/b/m/studio/media/';
  x.db.D.set(M + 'dirpic01', { view: 'https://x.test/v.jpg', thumb: 'https://x.test/t.jpg' });
  const r = await x.call('ok@t', 'room'); assert.deepEqual(r.piece.files.map(f => [f.id, f.view, f.thumb]), [['dirpic01', 'https://x.test/v.jpg', 'https://x.test/t.jpg']]);
  await x.call('ok@t', 'room'); assert.equal(asked, 1); // اتقرا مرة واتحفظ
  await x.call('ok@t', 'pieceEdit', { pins: [{ file: 'dirpic01', x: .2, y: .3, text: 'غمّق الخلفية' }] });
  assert.deepEqual(x.chat().edits.map(e => [e.text, e.file, e.img]), [['غمّق الخلفية', 'dirpic01', 'https://x.test/v.jpg']]);
  inside = [{ id: 'dirpic02', name: 'b.png', type: 'image/png', size: 9 }]; await x.call('des@t', 'advance', { fields: {} });
  const ver = () => [...x.db.D].filter(([k, v]) => /g~p-.*\/messages\//.test(k) && v.work?.k === 'ver').map(([, v]) => v.work).at(-1); assert.deepEqual([ver().files.map(f => f.id), ver().old.map(f => f.id)], [['dirpic02'], ['dirpic01']]);
  // الدرايف ماردّش وقت التسليم: القديم مايبانش كأنه الجديد
  await x.call('ok@t', 'pieceEdit', { note: 'كمان' }); inside = null; await x.call('des@t', 'advance', { fields: {} }); assert.deepEqual([x.row('stage'), ver().files], ['final_ok', []]);
  // فولدر التصوير الخام، وفولدر القطعة نفسه: مش شغل نهائي
  for (const o of [{ assets: JSON.stringify([{ sub: 'raw', url: link, name: 'خام' }]) }, { folder: link }]) assert.deepEqual((await setup({ files_link: link, ...o, drive: async () => { throw new Error('مايتندهش'); } }).call('ok@t', 'room')).piece.files, []);
});
