import test from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync } from 'node:zlib';
import { upstreamPath, siteHandler } from '../src/site.js';
import { readFileSync } from 'node:fs';
import { APP_ORIGINS } from '../src/origins.js';

const call = async (path, { fetcher, method = 'GET', enc = '' } = {}) => {
  const out = { headers: {} };
  const res = { set(k, v) { Object.assign(out.headers, typeof k === 'object' ? k : { [k]: v }); return res; }, status(c) { out.code = c; return res; }, send(b) { out.body = b; return res; } };
  await siteHandler(fetcher)({ method, path, get: h => (h === 'accept-encoding' ? enc : '') }, res);
  return out;
};
const file = (body, type, status = 200) => async () => new Response(body, { status, headers: { 'content-type': type } });

test('ملفات الواجهة بس هي اللي بتعدي', () => {
  assert.equal(upstreamPath('/'), '/');
  assert.equal(upstreamPath('/index.html'), '/');
  assert.equal(upstreamPath('/src/modules/ads/index.js'), '/src/modules/ads/index.js');
  assert.equal(upstreamPath('/assets/icon-192.png'), '/assets/icon-192.png');
  for (const p of ['/functions/src/index.js', '/firestore.rules', '/src/../functions/package.json', '/src/%2e%2e/x.js', '//evil.com/a.js', '/src//a.js', '/%zz', '/CLAUDE.md']) assert.equal(upstreamPath(p), null, p);
});

test('الملف بيوصل بنوعه، مضغوط لو المتصفح بيقبل', async () => {
  let url;
  const f = async u => { url = u; return new Response('let a=1', { headers: { 'content-type': 'application/javascript; charset=utf-8' } }); };
  const r = await call('/src/app.js', { fetcher: f, enc: 'gzip, br' });
  assert.equal(url, 'https://timemarketing2030.github.io/mahal-comp/src/app.js');
  assert.equal(r.code, 200);
  assert.match(r.headers['Content-Type'], /javascript/);
  assert.equal(gunzipSync(r.body).toString(), 'let a=1');
  const plain = await call('/src/app.js', { fetcher: f });
  assert.equal(plain.headers['Content-Encoding'], undefined);
  assert.equal(plain.body.toString(), 'let a=1');
  assert.equal((await call('/assets/icon-192.png', { fetcher: file('x', 'image/png'), enc: 'gzip' })).headers['Content-Encoding'], undefined);
});

test('العطل بيرجع خطأ ومايتخزنش', async () => {
  const down = await call('/', { fetcher: async () => { throw new Error('timeout'); } });
  assert.equal(down.code, 502);
  assert.equal(down.headers['Cache-Control'], 'no-store');
  assert.equal((await call('/src/none.js', { fetcher: file('', 'text/html', 404) })).code, 404);
  assert.equal((await call('/', { method: 'POST' })).code, 405);
});

test('العنوانين مسموحين', () => {
  assert.ok(APP_ORIGINS.includes('https://timemarketing2030.github.io') && APP_ORIGINS.includes('https://ajdad-products.web.app') && APP_ORIGINS.includes('https://mahal-comp.web.app'));
  const { hosting } = JSON.parse(readFileSync(new URL('../../firebase.json', import.meta.url)));
  assert.deepEqual(hosting.map(h => h.site), ['mahal-comp', 'ajdad-products']);
  assert.deepEqual({ ...hosting[0], site: '' }, { ...hosting[1], site: '' }); // نفس الإعدادات بالظبط
});
