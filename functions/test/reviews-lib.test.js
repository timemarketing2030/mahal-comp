import { test } from 'node:test';
import assert from 'node:assert/strict';
import { libFiles, baseName, parseDataUrl, folderIdOf } from '../src/reviews-lib.js';

const img = 'data:image/jpeg;base64,/9j/4AAQ', voice = 'data:audio/ogg; codecs=opus;base64,T2dnUw==';
const it = (o = {}) => ({ id: 'c1', name: 'محمد العتيبي', city: 'عنيزة', rating: 5, star: false, rep: 'رحاب', day: '2026-12-20', order: '123', note: 'المسك ريحته\nتجنن / والتوصيل سريع جدا جدا جدا جدا جدا جدا', files: [], ...o });

test('اسم الملف زي المكتبة القديمة ومن غير حروف ممنوعة', () => {
  const b = baseName(it());
  assert.ok(b.startsWith('2026-12-20 - محمد - ★★★★★ — «المسك ريحته تجنن'));
  assert.ok(!/[\n\/:]/.test(b));
  assert.equal(baseName(it({ rating: 0, note: '', name: '' })), '2026-12-20 - عميل - بدون تقييم');
});
test('سكرين وفويس ونجمة', () => {
  const f = libFiles(it({ star: true, files: [{ kind: 'screenshot', ext: 'jpg', data: img }, { kind: 'voice', ext: 'ogg', data: voice }] }));
  assert.equal(f.length, 2);
  assert.match(f[0].fileName, / — سكرين ⭐\.jpg$/); assert.equal(f[0].mime, 'image/jpeg'); assert.equal(f[0].b64, '/9j/4AAQ');
  assert.match(f[1].fileName, / — فويس ⭐\.ogg$/); assert.equal(f[1].voice, true);
});
test('من غير ملفات = ملف نص فيه الكلام', () => {
  const f = libFiles(it());
  assert.equal(f.length, 1); assert.match(f[0].fileName, /\.txt$/);
  const t = Buffer.from(f[0].b64, 'base64').toString('utf8');
  assert.match(t, /العميل: محمد العتيبي/); assert.match(t, /التقييم: 5 من 5/); assert.match(t, /المسك ريحته/);
});
test('ملف مش صورة ولا صوت بيتشال، وdata URL غلط', () => {
  assert.equal(parseDataUrl('javascript:alert(1)'), null);
  const f = libFiles(it({ files: [{ kind: 'screenshot', data: 'data:text/html;base64,PGI+' }] }));
  assert.equal(f.length, 1); assert.match(f[0].fileName, /\.txt$/);
});
test('folderIdOf من لينك أو id', () => {
  assert.equal(folderIdOf('https://drive.google.com/drive/folders/1SkUGl8cPH-R48Cf1En1SOU8hdPY2Qwfm?usp=x'), '1SkUGl8cPH-R48Cf1En1SOU8hdPY2Qwfm');
  assert.equal(folderIdOf(''), null);
});
