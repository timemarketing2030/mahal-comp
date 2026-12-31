// «شغلك من كل البراندات» في «صفحتي»: مين بيتجمّع له إيه
import test from 'node:test';
import assert from 'node:assert/strict';
import { workBrands, modulesFor } from '../../src/core/permissions.js';

// شاشات المتصفح بتتحمّل هنا للمنطق بس
globalThis.document ??= { createElement: () => ({}), addEventListener() {} };
globalThis.location ??= { search: '?demo', hash: '', pathname: '/', href: 'http://localhost/?demo' };
globalThis.addEventListener ??= () => {};
globalThis.window ??= globalThis;
globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.sessionStorage ??= globalThis.localStorage;
const { groupWork } = await import('../../src/modules/fulfillment-hub.js'), { sharedKeys } = await import('../../src/modules/home.js'), { ourOpen, waitingOf } = await import('../../src/modules/channel-issue.js');

const on = ids => Object.fromEntries(ids.map(i => [i, { enabled: true }]));
const brand = (id, mods, type = 'salla') => ({ id, name: id, channels: [{ type, status: 'live' }], modules: on(mods) });
const A = brand('a', ['fulfillment', 'orders', 'content', 'influencers']), B = brand('b', ['fulfillment', 'orders', 'content', 'influencers'], 'woocommerce'), C = brand('c', ['content']);
const who = (a, b, c) => ({ email: 'x@x', brands: { a: { modules: a }, b: { modules: b }, ...(c ? { c: { modules: c } } : {}) } });
const ids = l => l.map(b => b.id);

test('دور شغل في أكتر من براند بيتجمّع، والمشاهدة والقسم المقفول لأ', () => {
  const m = who({ fulfillment: 'fulfillment', content: 'viewer' }, { fulfillment: 'fulfillment', content: 'member' }, { fulfillment: 'fulfillment', content: 'member' });
  assert.deepEqual(ids(workBrands(m, [A, B, C], 'fulfillment')), ['a', 'b']);
  assert.deepEqual(ids(workBrands(m, [A, B, C], 'content')), ['b', 'c']);
  const k = sharedKeys(m, [A, B, C]);
  assert.ok(k.has('fulfillment') && k.has('content') && !k.has('orders'));
});
test('دور في براند واحد مايتجمّعش، والأقسام المركزية مالهاش كارت هنا', () => {
  const m = who({ fulfillment: 'fulfillment', influencers: 'manager' }, { content: 'member', influencers: 'manager' });
  const k = sharedKeys(m, [A, B]);
  assert.ok(!k.has('fulfillment') && !k.has('content') && !k.has('influencers') && !k.has('home'));
});
test('مهام مباشرة من براندين بتتجمّع حتى من غير دور شغل', () => {
  const m = who({ content: 'viewer' }, { content: 'viewer' }), t = (brandId, module) => ({ brandId, module, title: 't' });
  assert.ok(sharedKeys(m, [A, B], [t('a', 'content'), t('b', 'content')]).has('content'));
  assert.ok(sharedKeys(m, [A, B], [t('a'), t('b')]).has('home'));
  assert.ok(!sharedKeys(m, [A, B], [t('a', 'content'), t('a', 'content')]).has('content'));
});
test('طلبات المنصة المستنية: من غير سلة، ولا اللي المنصة بتشحنه، ولا اللي دخل تجميعة أو طلعت بوليصته', () => {
  const o = (number, channel = 'woocommerce', x = {}) => ({ number, channel, status: 'new', ...x });
  const open = ourOpen([o(1), o(2), o(3), o(4), o(5, 'salla'), o(6, 'amazon', { ext: { amazon: { fulfillment: 'AFN' } } }), o(7, 'woocommerce', { status: 'delivered' })]);
  assert.deepEqual(open.map(x => x.number), [1, 2, 3, 4]);
  const bs = [{ channel: 'woocommerce', status: 'open', orders: [{ ref: '1' }] }, { channel: 'woocommerce', status: 'sent', orders: [{ ref: '2', tracking: 'T' }, { ref: '3' }] }];
  assert.deepEqual(waitingOf(open, bs, 'woocommerce', true).map(x => x.number), [3, 4]);
  assert.deepEqual(waitingOf(open, bs, 'woocommerce', false).map(x => x.number), [4]);
});

test('«تجهيز الطلبات المجمّع» على مستوى المنصة بس، وللي التجهيز شغله في أكتر من براند', () => {
  const hub = m => modulesFor(m, { id: 'all', modules: {} }).some(x => x.id === 'fulfillmentHub');
  assert.ok(hub(who({ fulfillment: 'fulfillment' }, { fulfillment: 'manager' })) && hub({ isAdmin: true }));
  assert.ok(!hub(who({ fulfillment: 'fulfillment' }, { fulfillment: 'viewer' })) && !hub(who({ fulfillment: 'fulfillment' }, { content: 'member' })));
});
test('المجمّع: نفس نوع الشغل من براندين في مجموعة واحدة، والمتابعة في الآخر', () => {
  const g = groupWork([[A, [{ text: 'متابعة', count: 2, kind: 'team' }, { text: 'جاهزة', count: 13 }]], [B, [{ text: 'جاهزة', count: 1 }, { text: 'ماتقرتش', count: '!' }]]]);
  assert.deepEqual(g.map(x => [x.text, x.n, x.rows.length]), [['جاهزة', 14, 2], ['ماتقرتش', 1, 1], ['متابعة', 2, 1]]);
});
