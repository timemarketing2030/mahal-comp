import { test } from 'node:test';
import assert from 'node:assert/strict';
import { senderFor } from '../src/products-sync.js';
import { hostGuard, dropInstance } from '../src/woo-http.js';
import { wpClient } from '../src/seo-posts.js';

console.warn = () => {};
const html = () => new Response('<html>Forbidden</html>', { status: 403 }), json = (status, b) => new Response(JSON.stringify(b), { status });

test('حجب الاستضافة قبل أي رد = الإعادة آمنة، وبعد رد ناجح لأ', async () => {
  await assert.rejects(hostGuard()(html()), e => e.hostBlocked && e.retry === true);
  const g = hostGuard(); await g(json(200, {})); await assert.rejects(g(html()), e => e.hostBlocked && e.retry === false);
  assert.equal((await hostGuard()(json(403, { code: 'rest_forbidden' }))).status, 403);
});
test('ووكومرس ومقالات ووردبريس بيفرّقوا بين الحجب ورفض المفتاح', async () => {
  const real = globalThis.fetch;
  try {
    const send = await senderFor('woocommerce', { url: 'https://x.test', consumerKey: 'a', consumerSecret: 'b' });
    globalThis.fetch = async () => html(); await assert.rejects(send.get('7'), e => e.retry);
    globalThis.fetch = async () => json(403, { code: 'woocommerce_rest_cannot_edit' }); await assert.rejects(send('update', '7', {}), /قراءة وكتابة/);
    globalThis.fetch = async () => json(404, {}); assert.deepEqual(await send.get('7'), {});
  } finally { globalThis.fetch = real; }
  await assert.rejects(wpClient({ url: 'https://x.test', user: 'u', pass: 'p' }, async () => html())('GET', 'x'), e => e.retry);
  await assert.rejects(wpClient({ url: 'https://x.test', user: 'u', pass: 'p' }, async () => json(403, { code: 'c', message: 'ممنوع' }))('GET', 'x'), /403: ممنوع/);
});
test('النسخة بتقفل بعد ما الرد يخلص بس', async () => {
  let done, out = 0; dropInstance({ rawRequest: { res: { once: (n, f) => { assert.equal(n, 'finish'); done = f; } } } }, () => { out++; });
  assert.equal(out, 0); done(); await new Promise(z => setTimeout(z, 80)); assert.equal(out, 1); dropInstance({});
});
