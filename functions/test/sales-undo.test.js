import test from 'node:test';
import assert from 'node:assert/strict';
import { restorePlan, before, NOTE } from '../../src/modules/sales/nowa.js';
import * as M from '../../src/modules/sales/manage-model.js';
import { applyCarts } from '../src/sales-write.js';
import { dayNumbers } from '../src/sales-db.js';

const today = '2027-01-10', A = 'a@x.co', o = { today, satExpire: 7 };
const byCol = L => Object.fromEntries(L.map(([c, id, u]) => [c + '/' + id, u]));

test('ترجيع «مفيهوش واتساب»: الحالة المحفوظة قبل الضغطة بترجع بالظبط', () => {
  const was = { st: 'later', next: '2027-01-10', lc: '2026-10-01', ln: 'قال بعدين' };
  const c = { id: 'c1', p: '9661', rep: A, day: today, st: 'nowa', prev: before({ cust: { ...was, n: 'سعد' } }) };
  const r = byCol(restorePlan(c, { cust: { id: '9661', st: 'nowa' }, plan: { id: 'P', ids: ['9660', '9661'], done: ['9660', '9661'] } }, o));
  assert.deepEqual(r, { 'customers/9661': was, 'plans/P': { ids: ['9660', '9661'], done: ['9660'] } });
});

test('ترجيع القديم اللي مالوش حالة محفوظة: من آخر تواصل، أو جديد، وبيدخل خطة النهارده', () => {
  const c = { id: 'c1', p: '9661', rep: A, day: '2027-01-08', when: '2027-01-08T10:00:00Z', st: 'nowa' }, cust = { id: '9661', st: 'nowa' };
  const talks = [c, { id: 't1', st: 'talked', day: '2026-12-01', when: '2026-12-01T10:00:00Z', note: 'سأل', next: '2027-03-01' }, { id: 't0', st: 'noanswer', day: '2026-11-01', when: '2026-11-01T10:00:00Z' }];
  let r = byCol(restorePlan(c, { cust, talks, plan: { id: 'P', ids: ['9660'], done: [] } }, o));
  assert.deepEqual(r['customers/9661'], { st: 'talked', next: '2027-03-01', lc: '2026-12-01', ln: 'سأل' }); assert.deepEqual(r['plans/P'].ids, ['9661', '9660']);
  r = byCol(restorePlan(c, { cust, talks: [c], plan: null }, o));
  assert.deepEqual(r['customers/9661'], { st: 'new', next: today, lc: null, ln: '' });
});

test('ترجيع السلة والرضا والمتابعة، واللي حالته اتغيرت بعدها مايتلمسش', () => {
  const r = byCol(restorePlan({ id: 'c', p: '1', cart: 'k1', prev: before({ cart: { st: 'talked', next: '', lc: 'x', ln: 'y' } }) }, {
    cust: { id: '1', st: 'sold' }, carts: [{ id: 'k1', st: 'nowa', outcome: 'open' }, { id: 'k2', st: 'nowa', outcome: 'open' }, { id: 'k3', st: 'nowa', outcome: 'lost' }],
    fus: [{ id: 'f1', status: 'nowa', due: '2026-12-01' }, { id: 'f2', status: 'call', due: today }, { id: 'f3', status: 'done' }],
    lead: { id: 'l', status: 'closed', lastNote: NOTE, until: '2027-01-01' } }, o));
  assert.deepEqual(r, { 'carts/k1': { st: 'talked', next: '', lc: 'x', ln: 'y' }, 'carts/k2': { st: 'new', next: '', lc: '', ln: '' },
    'followups/f1': { status: 'open', doneAt: null, due: today }, 'followups/f2': { status: 'open', doneAt: null }, 'leads/l': { status: 'open', lastNote: '', lastAt: null, until: today } });
});

const rows = [{ id: 'n1', p: '1', rep: A, st: 'nowa', day: today }, { id: 'u1', p: '1', rep: A, st: 'undo', replaces: 'n1', day: today }, { id: 'n2', p: '2', rep: A, st: 'nowa', day: today }];
test('اللي اترجّع مابيتعدّش في التقارير ولا في «اتصال فقط»', () => {
  assert.deepEqual(M.undone(rows).map(r => r.id), ['n2']); assert.deepEqual(M.reportRows(rows).map(r => r.id), ['n2']);
  assert.deepEqual(M.callOnlyList({ nowa: rows }).map(x => x.p), ['2']);
  assert.equal(dayNumbers({ team: { reps: { [A]: 'أ' } }, contacts: rows }, today).reps[0].contacts, 1);
});

test('السيرفر: سلة جديدة لعميل اترجّع بتروح للموظف مش للإدارة', async () => {
  const D = { carts: {}, customers: {}, contacts: Object.fromEntries(rows.map(r => [r.id, r])) };
  const S = { one: async (c, id) => D[c]?.[id] || null, where: async (c, ...w) => Object.entries(D[c] || {}).map(([id, d]) => ({ ...d, id })).filter(d => w.every(([f, op, v]) => op !== '==' || d[f] === v)), set: (c, id, d) => { (D[c] ||= {})[id] = d; }, update: (c, id, d) => Object.assign(D[c][id], d), commit: async () => {} };
  const k = (id, p) => ({ id, p, total: 200, created: '2027-01-10T08:00:00Z', items: [] });
  await applyCarts(S, { reps: { [A]: 'أ' } }, { carts: [k('k1', '1'), k('k2', '2')] }, Date.parse('2027-01-10T12:00:00Z'));
  assert.deepEqual([D.carts.k1.st, D.carts.k2.st], ['new', 'nowa']);
});
