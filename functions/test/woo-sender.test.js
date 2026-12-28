import { test } from 'node:test';
import assert from 'node:assert/strict';
import { senderFor } from '../src/products-sync.js';

const real = globalThis.fetch;
const site = async (answer, run) => {
  const calls = []; globalThis.fetch = async (u, o) => { const path = String(u).split('/wc/v3')[1]; calls.push(`${o.method} ${path}`); const [status, body] = answer(o.method, path, o.body && JSON.parse(o.body)); return new Response(JSON.stringify(body), { status }); };
  const warn = console.warn; console.warn = () => {};
  try { await run(await senderFor('woocommerce', { url: 'https://x.test', consumerKey: 'a', consumerSecret: 'b' }), calls); } finally { globalThis.fetch = real; console.warn = warn; }
};

test('ووكومرس: لينك المنتج شغال = طلب واحد', () => site(() => [200, { id: 7 }], async (send, calls) => {
  assert.equal((await send.get('7')).id, 7); await send('update', '7', { slug: 'a' }); assert.deepEqual(calls, ['GET /products/7', 'PUT /products/7']);
}));
test('ووكومرس: لينك المنتج مرفوض = من القايمة، والكتابة من batch', () => site((m, p, b) => p === '/products/7' ? [403, null] : m === 'GET' ? [200, [{ id: 7, name: 'x' }]] : [200, { update: [{ ...b.update[0] }] }], async send => {
  assert.equal((await send.get('7')).name, 'x'); assert.deepEqual(await send('update', '7', { slug: 'a' }), { slug: 'a', id: 7 });
}));
test('ووكومرس: خطأ في البيانات أو السيرفر مابيتعادش', () => site(() => [500, { message: 'boom' }], async (send, calls) => {
  await assert.rejects(send('update', '7', {}), /500/); assert.equal(calls.length, 1); assert.deepEqual(await send.get('7'), {}); assert.equal(send.lastStatus, '500/500');
}));
