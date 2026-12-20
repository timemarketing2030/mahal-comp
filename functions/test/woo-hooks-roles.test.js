// تنبيهات ووكومرس الفورية + دور مدير البراند في الأقسام (مراجعة 2026-12-20)
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerWooHooks, isWooPing, WOO_TOPICS } from '../src/connectors/woo-hooks.js';
import { modRole, anyRole } from '../src/roles.js';
import { roleIn } from '../../src/core/permissions.js';

const fakeWoo = ({ listStatus = 200, existing = [], createStatus = 201 } = {}) => {
  const calls = [];
  const fetchFn = async (url, o = {}) => {
    calls.push([o.method || 'GET', url.replace(/^.*\/wc\/v3\//, ''), o.body ? JSON.parse(o.body) : null]);
    const m = o.method || 'GET';
    const body = m === 'GET' ? existing : m === 'POST' ? { id: 100 + calls.length } : {};
    return { status: m === 'GET' ? listStatus : m === 'POST' ? createStatus : 200, json: async () => body };
  };
  return { calls, fetchFn };
};
const KEYS = { url: 'https://shop.x', consumerKey: 'ck_1', consumerSecret: 'cs_1' };

test('ووكومرس: بيسجّل تنبيه لكل نوع بسر واحد، وبيمسح القديم على نفس اللينك بس', async () => {
  const f = fakeWoo({ existing: [{ id: 7, delivery_url: 'https://h/woocommerce/b' }, { id: 8, delivery_url: 'https://other' }] });
  const r = await registerWooHooks(KEYS, 'https://h/woocommerce/b', f);
  assert.equal(r.ok, true);
  assert.equal(r.secret.length, 48);
  assert.deepEqual(f.calls.filter(c => c[0] === 'DELETE').map(c => c[1]), ['webhooks/7?force=true']);
  const posts = f.calls.filter(c => c[0] === 'POST').map(c => c[2]);
  assert.deepEqual(posts.map(p => p.topic), WOO_TOPICS);
  assert.ok(posts.every(p => p.secret === r.secret && p.delivery_url === 'https://h/woocommerce/b'));
});

test('ووكومرس: مفتاح قراية بس = رسالة واضحة من غير ما نسجّل حاجة', async () => {
  const f = fakeWoo({ listStatus: 403 });
  const r = await registerWooHooks(KEYS, 'https://h/woocommerce/b', f);
  assert.equal(r.ok, false);
  assert.match(r.error, /Read\/Write/);
  assert.equal(f.calls.length, 1);
});

test('ووكومرس: الـ ping اللي من غير توقيع بيتعرف', () => {
  const req = (raw, sig) => ({ rawBody: Buffer.from(raw), get: h => (h === 'x-wc-webhook-signature' ? sig : undefined) });
  assert.equal(isWooPing(req('webhook_id=12')), true);
  assert.equal(isWooPing(req('webhook_id=12', 'abc')), false);
  assert.equal(isWooPing(req('{"id":5}')), false);
});

test('مدير البراند = مدير كل الأقسام ما عدا الحسابات، حتى قسم اتفعّل بعدين (السيرفر والواجهة زي بعض)', () => {
  const m = { email: 'a', brands: { b1: { manager: true, modules: { sales: 'agent' } }, b2: { modules: { ads: 'viewer' } } } };
  for (const f of [modRole, (x, b, mod) => roleIn(x, b, mod)]) {
    assert.equal(f(m, 'b1', 'products'), 'manager');
    assert.equal(f(m, 'b1', 'sales'), 'manager');
    assert.equal(f(m, 'b1', 'accounting'), null);
    assert.equal(f(m, 'b2', 'ads'), 'viewer');
    assert.equal(f(m, 'b2', 'products'), null);
    assert.equal(f({ isOwner: true }, 'b9', 'accounting'), 'manager');
  }
  assert.equal(anyRole(m, 'content'), true);
  assert.equal(anyRole({ brands: { b2: { modules: { ads: 'viewer' } } } }, 'content'), false);
});
