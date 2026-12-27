import test from 'node:test';
import assert from 'node:assert/strict';
import { applySupport, checkSupportFile, supportPreview } from '../src/support.js';

const prefix = 'https://store.test/support%2F', adm = { email: 'm@x.test', name: 'م', isAdmin: true }, own = { email: 'o@x.test', name: 'المالك', isOwner: true }, other = { email: 'a@x.test' };
const img = { url: prefix + 'a.jpg', name: 'a.jpg', type: 'image/jpeg', size: 9 }, aud = { url: prefix + 'v.webm', name: 'v.webm', type: 'audio/webm', size: 9, dur: 12.4 };
const run = (d, me, data) => applySupport(d, me, data, { prefix, now: '2026-12-27T10:00:00.000Z' });
const send = (x = {}) => run(null, own, { action: 'send', text: 'الزرار مش شغال', ctx: { page: '#/all/chat', title: 'الشات', version: '1', width: 390 }, ...x });

test('ملاحظة بكلام أو صوت أو صورة، والفاضية ومرفق من برّه لأ', () => {
  const r = send({ files: [img, aud] });
  assert.equal(r.tell, 'support'); assert.equal(r.doc.status, 'new'); assert.equal(r.doc.files[1].dur, 12); assert.equal(r.doc.ctx.page, '#/all/chat');
  assert.equal(supportPreview(send({ text: '', files: [aud] }).doc), '🎤 رسالة صوتية');
  assert.throws(() => send({ text: ' ' }), /اكتب الملاحظة/);
  assert.throws(() => send({ files: [{ ...img, url: 'https://evil.test/a.jpg' }] }), /مرفق مش مظبوط/);
  assert.throws(() => send({ files: Array(7).fill(img) }), /أقصى عدد/);
  assert.equal(send({ ctx: { page: 'javascript:alert(1)' } }).doc.ctx.page, '');
  assert.ok(checkSupportFile({ type: 'image/svg+xml', size: 5 })); assert.ok(checkSupportFile({ type: 'audio/webm', size: 11 * 1024 * 1024 }));
});

test('الرد والحالة: صاحبها والدعم بس، والقفل بيبلّغ صاحبها، ورده بعد القفل بيرجّعها جديدة', () => {
  let d = send().doc;
  assert.throws(() => run(d, other, { action: 'reply', text: 'x' }), /مش موجودة/);
  assert.throws(() => run(d, own, { action: 'status', status: 'done' }), /الدعم الفني بس/);
  let r = run(d, adm, { action: 'reply', text: 'بشوفها' }); assert.equal(r.tell, 'owner'); d = r.doc;
  r = run(d, adm, { action: 'status', status: 'done' }); assert.equal(r.tell, 'owner'); d = r.doc;
  assert.equal(run(d, adm, { action: 'status', status: 'done' }).tell, null);
  r = run(d, own, { action: 'reply', text: 'لسه' }); assert.equal(r.tell, 'support'); assert.equal(r.doc.status, 'new'); assert.equal(r.doc.replies.length, 2);
});
