import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backupScope, backupRoot, keepCentral, backupPath, backupName, storagePath, chunks, CHUNK } from '../src/chat-backup.js';

test('بس القنوات بتتنسخ، الخاص والجروبات وتذكيراتي لأ', () => {
  assert.deepEqual(backupScope('all'), { brandId: null, room: 'الكل' });
  assert.deepEqual(backupScope('b~x'), { brandId: 'x', room: 'فريق البراند' });
  assert.deepEqual(backupScope('bm~x~sales'), { brandId: 'x', room: 'sales' });
  assert.equal(backupScope('dm~a@b.c~d@e.f'), null);
  assert.equal(backupScope('g~abcdef12'), null);
  assert.equal(backupScope('me~a@b.c'), null);
});

test('الفولدر: باك أب البراند ثم فولدره، والكل على فولدر المنصة', () => {
  const s = backupScope('b~x');
  assert.equal(backupRoot(s, { storage: { backup: { id: 'B' }, folder: { id: 'F' } } }), 'B');
  assert.equal(backupRoot(s, { storage: { folder: { id: 'F' } } }), 'F');
  const own = { storage: { backup: { id: 'B' }, drive: { key: 'k' }, central: { backup: { id: 'C' } } } }; // رابط درايفه: المرفقات تفضل على المنصة لحد ما النسخة تتفتح
  assert.equal(backupRoot(s, own), 'C'); assert.equal(keepCentral(own), true); own.storage.drive.backup = true; assert.equal(backupRoot(s, own), 'B'); assert.equal(keepCentral(own), false);
  assert.equal(backupRoot(s, null), null);
  assert.equal(backupRoot(backupScope('all'), null, { folder: { id: 'P' } }), 'P');
  assert.equal(backupRoot(backupScope('all'), null, null), null);
});

test('المسار والاسم', () => {
  const at = Date.UTC(2026, 11, 23, 21, 5);
  assert.deepEqual(backupPath({ room: 'sales' }, at), ['الشات', 'sales', '2026-12']);
  assert.equal(backupName({ name: 'أحمد', file: { name: 'a/b.pdf' } }, at), '2026-12-24_0005_أحمد_a-b.pdf');
});

test('مسار الملف من لينك التحميل', () => {
  const u = 'https://firebasestorage.googleapis.com/v0/b/ajdad-products.firebasestorage.app/o/' + encodeURIComponent('chat/all/1-x-a.pdf') + '?alt=media&token=t';
  assert.equal(storagePath(u), 'chat/all/1-x-a.pdf');
  assert.equal(storagePath('https://evil.com/x'), null);
  assert.equal(storagePath('https://firebasestorage.googleapis.com/v0/b/ajdad-products.firebasestorage.app/o/' + encodeURIComponent('other/a')), null);
});

test('الأجزاء مضاعفات 256 كيلو', () => {
  assert.equal(CHUNK % (256 * 1024), 0);
  assert.deepEqual(chunks(10), [[0, 10]]);
  assert.deepEqual(chunks(CHUNK * 2 + 5), [[0, CHUNK], [CHUNK, CHUNK * 2], [CHUNK * 2, CHUNK * 2 + 5]]);
});
