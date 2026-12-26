// «قايمة النهارده»: البنود بتيجي من الدور، والبند بيتعلّم لوحده لما العدد يبقى صفر مؤكد بس.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TODO_ROLES, parseRoutines, brandItems, todoKeys, dayKey, weekKey, itemState, progress, ownList, staleOwn, parseWork, stepsLeft, stepsLine, placeOf, freshSubs, dueText, weekEnd, isLater, listKey } from '../../src/core/todo-model.js';
import { MODULES } from '../../src/modules/index.js';

const on = (...m) => Object.fromEntries(m.map(x => [x, { enabled: true }]));
const b = { id: 'x', modules: on('content', 'products', 'sales', 'orders', 'ads'), channels: [{ type: 'amazon', owner: 'D@t.co', status: 'live' }] };
const ids = (m, o) => brandItems(parseRoutines(o?.raw), m, b, o).map(i => i.id);
const M = (x, email = 'a@t.co') => ({ email, brands: { x } });

test('كل مفتاح دور حقيقي في الأقسام، ومعرّفات البنود مش مكررة جوه الدور', () => {
  for (const [key, , mod, items] of TODO_ROLES) {
    const [m, r] = key.split(':');
    if (r && m !== 'studio') assert.ok(MODULES.find(x => x.id === m)?.roles.includes(r), key);
    if (mod) assert.ok(MODULES.some(x => x.id === mod), mod);
    assert.equal(new Set(items.map(i => i.id)).size, items.length);
  }
});
test('البنود حسب الدور، والقسم المقفول والمشاهد مالهمش بنود', () => {
  assert.deepEqual(ids(M({ modules: { sales: 'sales_agent' } })), ['sales_carts', 'sales_follow']);
  assert.deepEqual(ids(M({ modules: { sales: 'viewer', seo: 'seo' } })), []);
  assert.deepEqual(ids(M({ modules: { content: 'member' }, studio: ['designer'] })), ['st_mine', 'st_design']);
  assert.deepEqual(ids(M({ modules: { products: 'viewer' } }), { duty: true }), ['jr_mine']);
  assert.deepEqual(todoKeys(M({ modules: {} }, 'd@t.co'), b), ['channel']);
  assert.deepEqual(todoKeys({ email: 'z@t.co' }, b), []);
});
test('العدّاد الواحد مايتكررش، و«يركّز على» بيقصّ البنود', () => {
  assert.equal(ids(M({ manager: true, modules: { content: 'member' } })).filter(i => ['mgr_content', 'st_mine'].includes(i)).length, 1);
  assert.deepEqual(ids(M({ manager: true, modules: {} }), { focus: m => m === 'products' }), ['mgr_stuck', 'mgr_team']);
});
test('تعديل مدير النظام بيغلب الأصل، وبنود الشخص على برانده بس', () => {
  const raw = JSON.stringify({ roles: { 'sales:sales_agent': [{ id: 'n', text: ' جديد ', every: 'week' }, { id: 'e', text: '' }] }, people: { 'a@t.co': [{ id: 'p', text: 'خاص', brand: 'x' }, { id: 'q', text: 'تاني', brand: 'y' }] } });
  assert.deepEqual(ids(M({ modules: { sales: 'sales_agent' } }), { raw }), ['n', 'p']);
  assert.deepEqual(parseRoutines('مش json'), { roles: {}, people: {} });
});
test('اليوم والأسبوع بتوقيت الرياض، والأسبوع من السبت', () => {
  assert.equal(dayKey(Date.parse('2026-12-26T21:30:00Z')), '2026-12-27');
  assert.equal(weekKey(Date.parse('2026-12-25T20:00:00Z')), 'w2026-12-19'); // الجمعة
  assert.equal(weekKey(Date.parse('2026-12-25T21:30:00Z')), 'w2026-12-26'); // بقى السبت في الرياض
  assert.equal(weekKey(Date.parse('2026-12-31T10:00:00Z')), 'w2026-12-26');
});
test('التعليم التلقائي محتاج صفر مؤكد', () => {
  assert.deepEqual(itemState(undefined, undefined), { done: false, auto: false });
  assert.deepEqual(itemState(undefined, 0), { done: true, auto: true });
  assert.deepEqual(itemState('auto', 3), { done: false, auto: false });
  assert.deepEqual(itemState('auto', undefined), { done: true, auto: true });
  assert.deepEqual(itemState('2026-12-26T10:00:00Z', 3), { done: true, auto: false });
  assert.deepEqual(progress([{ id: 'a' }, { id: 'b' }], { a: 'auto', old: 'x' }), { total: 2, done: 1 });
});
test('البنود الشخصية: اللي خلص امبارح بيختفي، والقديم بيتمسح', () => {
  const t = Date.parse('2026-12-26T12:00:00Z'), own = { a: { text: 'أ', at: '1' }, b: { text: 'ب', at: '2', done: '2026-12-26T08:00:00Z' }, c: { text: 'ج', at: '3', done: '2026-12-25T08:00:00Z' }, d: { text: 'د', at: '0', done: '2026-12-01T08:00:00Z' } };
  assert.deepEqual(ownList(own, t).map(x => x.id), ['a', 'b']);
  assert.deepEqual(staleOwn(own, t), ['d']);
});
test('كلام ملزوق كذا سطر = كذا مهمة، والشرطة = مرحلة', () => {
  assert.deepEqual(parseWork('1. راجع الإعلانات\nنقل المحل\n- تغليف\n• تحميل\n\n٣) كلّم المورد'), [
    { title: 'راجع الإعلانات', steps: [] }, { title: 'نقل المحل', steps: ['تغليف', 'تحميل'] }, { title: 'كلّم المورد', steps: [] }]);
  assert.equal(parseWork('5 كراتين')[0].title, '5 كراتين');
});
test('وصل لفين في المراحل، ومكان كل بند', () => {
  const t = { steps: [{ id: 's1', text: 'تغليف', done: 'x' }, { id: 's2', text: 'تحميل', done: null }] };
  assert.equal(stepsLeft(t), 1); assert.equal(stepsLine(t), '1 من 2 فرعية · دلوقتي: تحميل'); assert.equal(stepsLine({}), '');
  assert.equal(placeOf({ id: 'sales_carts', src: 'sales.carts' }, 'x', 'sales'), '#/x/sales');
  assert.equal(placeOf({ id: 'ch_open', src: 'channel.open', mod: 'orders' }, 'x'), '#/x/orders');
  assert.equal(placeOf({ id: 'fl_late', src: 'team.late' }, 'x'), '#/all/follow');
  assert.equal(placeOf({ id: 'p1' }, 'x'), null);
});
test('الميعاد بكلام، واللي ميعاده بعدين بينزل تحت', () => {
  const t = Date.parse('2026-12-26T12:00:00Z');
  assert.equal(dueText('2026-12-26', t), '📅 النهارده'); assert.equal(dueText('2026-12-27', t), '📅 بكرة'); assert.equal(dueText('', t), '');
  assert.match(dueText('2026-12-20', t), /متأخرة/); assert.equal(weekEnd(t), '2027-01-01');
  const own = { a: { text: 'أ', at: '1', due: '2026-12-30' }, b: { text: 'ب', at: '2' }, c: { text: 'ج', at: '3', due: '2026-12-26' }, 'r~x~jr': { steps: [] } };
  assert.deepEqual(ownList(own, t).map(x => x.id), ['b', 'c', 'a']);
  assert.equal(isLater(own.a, t), true); assert.equal(isLater(own.c, t), false);
});
test('الفرعية تحت بند ثابت بتتجدد مع اليوم أو الأسبوع', () => {
  const t = Date.parse('2026-12-27T12:00:00Z'), l = [{ id: 's', text: 'أ', done: '2026-12-26T12:00:00Z' }];
  assert.equal(freshSubs(l, { every: 'day' }, t)[0].done, null); assert.ok(freshSubs(l, { every: 'week' }, t)[0].done);
  assert.equal(listKey({ id: 'mgr_stuck' }), 'list:products.stuck'); assert.equal(listKey({ id: 'jr', src: 'products.mine' }), 'list:products.mine');
});
