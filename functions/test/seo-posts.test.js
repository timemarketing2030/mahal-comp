import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanPost, riskyAdded, headSeo, imageOf, rotatePassword, wpClient, listRow, restoreBody, snapshot, fullPost, decode, cleanCat, sameCat, catRow, writeMeta } from '../src/seo-posts.js';

const res = (j, status = 200) => ({ ok: status < 300, status, json: async () => j, text: async () => String(j) });

test('الجديد بينزل مسودة دايمًا، ولينك المنشور مابيتغيرش', () => {
  assert.equal(cleanPost({ title: 'مقال', status: 'publish' }, {}, true).status, 'draft');
  assert.equal(cleanPost({ slug: 'جديد' }, { status: 'publish' }).slug, undefined);
  assert.equal(cleanPost({ slug: ' Oud Guide_1! ' }, { status: 'draft' }).slug, 'oud-guide-1');
  assert.throws(() => cleanPost({ content: 'x' }, {}, true), /عنوان/); assert.throws(() => cleanPost({ status: 'private' }), /حالة/);
});
test('التعديل بيبعت اللي اتغيّر بس، والقسم الأول بيتبدّل والباقي بيفضل', () => {
  assert.deepEqual(cleanPost({ title: 'ع' }, { status: 'publish' }), { title: 'ع' });
  assert.deepEqual(cleanPost({ category: 3 }, { categories: [1, 2, 3] }).categories, [3, 2]);
});
test('كود جديد مرفوض، والموجود أصلًا بيفضل', () => {
  const old = '<script type="application/ld+json">{}</script><p>a</p>';
  assert.equal(riskyAdded(old, old + '<p>b</p>'), false);
  for (const x of ['<script>1</script>', '<iframe src="x"></iframe>', '<img src=x onerror=alert(1)>', '<a href="javascript:1">x</a>']) assert.ok(riskyAdded('<p>a</p>', x), x);
  assert.equal(riskyAdded('', '<p>online = جديد</p>'), false);
  assert.throws(() => cleanPost({ content: '<img src="data:image/png;base64,AA">' }), /ملصوقة/);
});
test('عنوان ووصف جوجل من الصفحة', () => {
  assert.deepEqual(headSeo('<head><title>عود &amp; مسك &#8211; متجر</title><meta property="og:description" content="لا"/><meta name="description" content="وصف &quot;حلو&quot;"/>'), { title: 'عود & مسك – متجر', desc: 'وصف "حلو"' });
  assert.deepEqual(headSeo(''), { title: '', desc: '' }); assert.equal(decode('&unknown;'), '&unknown;');
});
test('المفتاح اللي رجع في اللينك بيتلغي ويتبدّل بواحد جديد', async () => {
  const calls = [], f = async (u, o) => { calls.push([o.method, u.split('/').at(-1), Buffer.from(o.headers.Authorization.slice(6), 'base64').toString()]); return res(o.method === 'POST' ? { password: 'new', uuid: 'n' } : { uuid: 'old' }); };
  assert.equal((await rotatePassword({ url: 'https://x.com', user: 'a', pass: 'first' }, f)).pass, 'new');
  assert.deepEqual(calls.at(-1), ['DELETE', 'old', 'a:new']);
});
test('أخطاء الموقع بكلام مفهوم', async () => {
  const c = s => wpClient({ url: 'https://x.com', user: 'a', pass: 'b' }, async () => res({ message: 'لا' }, s));
  await assert.rejects(c(401)('GET', 'x'), /يربط المقالات/); await assert.rejects(c(500)('GET', 'x'), /500: لا/);
});
test('الصورة: النوع من الملف نفسه', () => {
  assert.throws(() => imageOf({ type: 'image/svg+xml', data: 'AA' }), /JPG/); assert.throws(() => imageOf({ type: 'image/png', data: Buffer.from('<script>').toString('base64') }), /سليمة/);
  assert.equal(imageOf({ name: 'صورة عود 1.JPG', type: 'image/jpeg', data: Buffer.from([255, 216, 1]).toString('base64') }).file, '1.jpg');
});
test('الترجيع بيرجّع كل حقول النسخة القديمة', () => {
  const p = fullPost({ id: 1, title: { raw: 'ع' }, content: { raw: 'c' }, status: 'publish', categories: [1], featured_media: 5, slug: 's', modified_gmt: 'm' });
  assert.deepEqual(restoreBody(snapshot(p)), { title: 'ع', content: 'c', status: 'publish', categories: [1], featured_media: 5 });
  assert.equal(listRow({ id: 1, title: { rendered: 'a &#8211; b' } }).title, 'a – b');
});
test('الأقسام: الكلام بس بيتغيّر، والكود مرفوض، والسيو بيتكتب على القسم', async () => {
  assert.equal(cleanCat({}), null); assert.equal(cleanCat({ content: '' }), ''); assert.throws(() => cleanCat({ content: '<script>1</script>' }), /كود/);
  assert.ok(sameCat({ content: 'a\n b' }, { content: 'a b ' }) && !sameCat({ content: 'a' }, { content: 'b' }));
  assert.equal(catRow({ id: 1, name: 'عطور &amp; بخور' }).name, 'عطور & بخور');
  let sent; await writeMeta(async (m, p, b) => { sent = b; }, 7, { title: 't', desc: 'd' }, 'term'); assert.deepEqual([sent.objectType, sent.objectID], ['term', 7]);
});
