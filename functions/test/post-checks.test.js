import { test } from 'node:test';
import assert from 'node:assert/strict';
import { postStats, postChecks, blockers } from '../src/post-checks.js';
import { RULES_DEFAULT } from '../src/checks.js';
const L = RULES_DEFAULT.seo;

test('أرقام المقال: كلمات وعناوين وصور ولينكات المتجر', () => {
  const s = postStats('<!-- wp:p --><p>كلمتين هنا</p><h2>عنوان</h2><h2> </h2><img src="a" data-alt="x"><img src="b" alt="زجاجة"><a href="/shop/">س</a><a href="https://www.x.com/p">ص</a><a href="https://y.com">ع</a><script>var a b c</script>', 'x.com');
  assert.deepEqual([s.words, s.heads, s.images, s.noAlt, s.inner], [6, ['عنوان'], 2, 1, 2]);
});
test('مقال كامل يعدّي، والفاضي يقف على المطلوب بس', () => {
  const kw = 'دهن العود', full = { title: 'ع', media: 5, kw, host: 'x.com', seo: { title: `${kw} `.padEnd(40, 'ا'), desc: `أفضل ${kw} `.padEnd(130, 'ا') },
    content: `<p>دليل دهن العُود ${'كلمة '.repeat(300)}</p><h2>أنواع دهن العود</h2><h3>تاني</h3><a href="/shop/">x</a>` };
  assert.deepEqual(postChecks(full, L).filter(c => !c.ok), []);
  assert.equal(blockers(postChecks({}, L)).length, 4);
  assert.equal(blockers(postChecks({ title: 'ع', media: 1 }, L, false)).length, 0);
  assert.match(blockers(postChecks({ ...full, content: full.content + '<img src="a">' }, L))[0], /1 صورة/);
});
