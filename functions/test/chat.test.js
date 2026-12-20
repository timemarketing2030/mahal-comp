import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChatId, dmId, canChat, chatRecipients, canMakeGroup, cleanSticker } from '../src/chat.js';

const owner = { email: 'o@x.com', isOwner: true };
const sales = { email: 's@x.com', brands: { a: { modules: { sales: 'agent' } } } };
const bm = { email: 'm@x.com', brands: { a: { manager: true, modules: {} } } };
const other = { email: 'z@x.com', brands: { b: { modules: { ads: 'manager' } } } };
const team = [owner, sales, bm, other];

test('parseChatId', () => {
  assert.deepEqual(parseChatId('all'), { kind: 'channel', scope: 'all' });
  assert.equal(parseChatId('bm~a~sales').module, 'sales');
  assert.equal(parseChatId('dm~b@x~a@x'), null); // لازم مترتبين
  assert.equal(parseChatId(dmId('b@x', 'a@x')).kind, 'dm');
  assert.equal(parseChatId('x~y'), null);
});

test('canChat حسب الصلاحية', () => {
  assert.ok(canChat(sales, 'all'));
  assert.ok(canChat(sales, 'b~a'));
  assert.ok(!canChat(sales, 'b~b'));
  assert.ok(canChat(sales, 'bm~a~sales'));
  assert.ok(!canChat(sales, 'bm~a~ads'));
  assert.ok(canChat(bm, 'bm~a~ads')); // مدير البراند يشوف كل أقسامه
  assert.ok(canChat(owner, 'bm~b~ads'));
  assert.ok(canChat(sales, dmId('s@x.com', 'o@x.com')));
  assert.ok(!canChat(other, dmId('s@x.com', 'o@x.com')));
  assert.ok(canChat(other, 'g~abcdef12', { members: ['z@x.com'] }));
  assert.ok(!canChat(sales, 'g~abcdef12', { members: ['z@x.com'] }));
});

test('chatRecipients: من غير الباعت والكاتمين', () => {
  assert.deepEqual(chatRecipients(team, 'bm~a~sales', null, 's@x.com'), ['o@x.com', 'm@x.com']);
  assert.deepEqual(chatRecipients(team, 'all', null, 'o@x.com', new Set(['m@x.com'])), ['s@x.com', 'z@x.com']);
});

test('canMakeGroup', () => {
  assert.ok(canMakeGroup(owner) && canMakeGroup(bm) && canMakeGroup(other));
  assert.ok(!canMakeGroup(sales));
});

test('cleanSticker', () => {
  assert.equal(cleanSticker('1f602'), '1f602');
  assert.equal(cleanSticker('1f44d_1f3fb'), '1f44d_1f3fb');
  assert.equal(cleanSticker('../x'), '');
});
