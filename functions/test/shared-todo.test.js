import test from 'node:test';
import assert from 'node:assert/strict';
import { applyShare, shareable, shareNotice, sharedLeft } from '../src/shared-todo.js';

const P = (email, brands, x = {}) => ({ email, name: email[0], brands: Object.fromEntries(brands.map(b => [b, { modules: { ads: 'viewer' } }])), ...x });
const a = P('a@x.test', ['b1']), b = P('b@x.test', ['b1', 'b2']), c = P('c@x.test', ['b2']), adm = P('m@x.test', [], { isAdmin: true }), own = P('o@x.test', ['b1'], { isOwner: true }), off = P('f@x.test', ['b1'], { disabled: true });
const all = [a, b, c, adm, own, off], ok = shareable(a, all);
const make = (x = {}) => applyShare(null, a, { op: 'create', title: 'نقل المحل', with: ['b@x.test', 'm@x.test'], items: [{ title: 'تغليف', due: '2026-12-30', steps: ['كراتين', 'لزق'] }, { title: 'نقل' }], ...x }, ok);

test('المشاركة مع زمايل البراند ومدير النظام، والمالك والموقوف وبراند تاني لأ', () => {
  assert.deepEqual(ok.map(m => m.email), ['b@x.test', 'm@x.test']);
  assert.deepEqual(shareable(adm, all).map(m => m.email), ['a@x.test', 'b@x.test', 'c@x.test']);
  assert.throws(() => make({ with: ['c@x.test'] }), /ماينفعش/);
  assert.throws(() => make({ with: [] }), /واحد على الأقل/);
});

test('أي عضو يعلّم ويضيف، وآخر مهمة فرعية تقفل البند، وآخر بند يبلّغ الباقي', () => {
  const r = make(); let d = r.doc; const [i, j] = d.items;
  assert.deepEqual(r.tell, { to: ['b@x.test', 'm@x.test'], kind: 'new' }); assert.equal(i.due, '2026-12-30');
  d = applyShare(d, b, { op: 'step', item: i.id, step: i.steps[0].id, done: true }).doc; assert.equal(d.items[0].done, null);
  d = applyShare(d, b, { op: 'step', item: i.id, step: i.steps[1].id, done: true }).doc; assert.equal(d.items[0].doneBy, 'b@x.test');
  const add = applyShare(d, b, { op: 'add', text: 'فرش' }); d = add.doc; assert.deepEqual(add.tell.to, ['a@x.test', 'm@x.test']);
  d = applyShare(d, a, { op: 'tick', item: j.id, done: true }).doc;
  const end = applyShare(d, adm, { op: 'tick', item: d.items[2].id, done: true });
  assert.equal(sharedLeft(end.doc), 0); assert.equal(end.tell.kind, 'done'); assert.match(shareNotice(end.doc, end.tell, adm).title, /نقل المحل/);
  assert.equal(applyShare(end.doc, a, { op: 'tick', item: j.id, done: false }).doc.items[1].done, null);
});

test('اللي مش في القايمة مايلمسهاش، والناس والمسح للي عملها، والخروج بيسلّمها', () => {
  const d = make().doc;
  assert.throws(() => applyShare(d, c, { op: 'tick', item: d.items[0].id, done: true }), /مش موجودة/);
  for (const op of ['people', 'delete']) assert.throws(() => applyShare(d, b, { op, with: ['a@x.test'] }), /اللي عمل القايمة/);
  assert.throws(() => applyShare(d, b, { op: 'drop', item: d.items[0].id }), /إنت ضفته/);
  const n = applyShare(d, a, { op: 'people', with: ['b@x.test'] }, ok); assert.deepEqual(n.doc.members, ['a@x.test', 'b@x.test']); assert.equal(n.tell, undefined);
  const l = applyShare(n.doc, a, { op: 'leave' }).doc; assert.deepEqual([l.by, l.members], ['b@x.test', ['b@x.test']]);
  assert.equal(applyShare(l, b, { op: 'leave' }).doc, null);
  assert.equal(applyShare(d, a, { op: 'delete' }).doc, null);
});
