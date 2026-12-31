// شات كارت القطعة: التعديل بيرجّعها وبينزل مهمة، والتراجع، والقفل مع الاعتماد. على دالة studio نفسها بقاعدة وهمية في الذاكرة (بيانات تجربة)
import test from 'node:test';
import assert from 'node:assert/strict';
import { studioHandler } from '../src/studio/fn.js';
import { COLS } from '../src/studio/engine.js';
import { editTurn, piecePing, editTask } from '../src/piece-chat.js';
import { planHref } from '../src/task-link.js';

function memDb(seed) {
  const D = new Map(Object.entries(seed)), at = (o, k) => k.split('.').reduce((x, y) => x?.[y], o);
  const snap = p => ({ id: p.split('/').at(-1), exists: D.has(p), data: () => structuredClone(D.get(p)), ref: doc(p) });
  const doc = p => ({ path: p, id: p.split('/').at(-1), get: async () => snap(p), set: async (v, o) => { D.set(p, o?.merge ? { ...D.get(p), ...v } : v); }, update: async v => { assert.ok(D.has(p), p); D.set(p, { ...D.get(p), ...v }); }, delete: async () => D.delete(p), collection: c => col(p + '/' + c) });
  let n = 0;
  const col = (c, f = []) => ({ add: async v => { const r = doc(`${c}/msg${n++}`); await r.set(v); return r; }, doc: id => doc(`${c}/${id || 'auto' + n++}`), where: (k, op, v) => col(c, [...f, d => (op === 'in' ? v.includes(at(d, k)) : at(d, k) === v)]),
    get: async () => ({ docs: [...D.keys()].filter(p => p.startsWith(c + '/') && !p.slice(c.length + 1).includes('/') && f.every(t => t(D.get(p)))).map(snap) }) });
  const tx = { get: r => r.get(), set: (r, v, o) => r.set(v, o), update: (r, v) => r.update(v), delete: r => r.delete() };
  return { D, doc, collection: c => col(c), runTransaction: f => f(tx), batch: () => { const l = []; return { set: (r, v, o) => l.push(() => r.set(v, o)), update: (r, v) => l.push(() => r.update(v)), commit: async () => { for (const f of l) await f(); } }; } };
}
const roles = { 'ok@t': 'approver', 'des@t': 'designer', 'sho@t': 'shooter', 'wri@t': 'writer' };
const setup = (o = {}) => {
  const seed = { 'w': {}, 'w/brands/b': { name: 'براند', modules: { content: { enabled: true, native: true } } } }, piece = { id: 'F1', stage: 'final_ok', stage_since: '2026-12-30T10:00:00Z', final_idea: 'بوست تجربة', needs_shoot: 'لا', kind: 'ثابت', deadlines: '{}', log: '[]', assets: '[]', files_link: 'https://drive.google.com/file/d/abcdefgh/view', product: 'منتج', publish_date: '2027-01-20', ...o };
  const put = (id, s, n, v) => { seed[`w/brands/b/m/studio/rows/${id}`] = { s, o: n, v, u: 1 }; };
  put('team__#head', 'الفريق', 1, ['email', 'name', 'roles', 'active', 'dept', 'title']);
  Object.entries(roles).forEach(([e, r], i) => { seed['w/members/' + e] = { name: r, brands: { b: { modules: { content: r === 'approver' ? 'approver' : 'editor' } } } }; put('team__' + e, 'الفريق', i + 2, [e, r, r, '', '', '']); });
  put('ideas__#head', 'الأفكار', 1, COLS); put('ideas__f1', 'الأفكار', 2, COLS.map(c => piece[c] ?? ''));
  const db = memDb(seed), told = [], fn = studioHandler(db, 'w', async (to, n) => { told.push([to, n]); });
  const call = (email, action, payload) => fn({ auth: { token: { email, email_verified: true } }, data: { brandId: 'b', action, payload: { id: 'F1', ...payload } } }).then(r => r.data);
  const row = k => db.D.get('w/brands/b/m/studio/rows/ideas__f1').v[COLS.indexOf(k)], tasks = () => [...db.D].filter(([k]) => k.startsWith('w/tasks/edit~')).map(([, v]) => v), chat = () => [...db.D].find(([k]) => k.startsWith('w/chats/g~p-'))?.[1];
  return { db, told, call, row, tasks, chat };
};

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
