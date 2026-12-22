import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NETS, netsFor, pending, today, dayId } from '../../src/modules/inbox-model.js';

test('منصات البراند: الافتراضي كله، والإعداد يشيل منصة أو يغيّر لينكها', () => {
  assert.equal(netsFor().length, NETS.length);
  const n = netsFor({ no_snap: true, youtubeUrl: 'https://studio.youtube.com/channel/UC1/comments', metaUrl: 'javascript:alert(1)' });
  assert.deepEqual(n.map(x => x.id), ['meta', 'tiktok', 'youtube']);
  assert.equal(n[2].links[0].url, 'https://studio.youtube.com/channel/UC1/comments');
  assert.match(n[0].links[0].url, /^https:\/\/business\.facebook\.com/); // لينك مش https بيترفض
});
test('اللي لسه مااتراجعش: المتعلّم done بس بيتشال', () => {
  const left = pending(netsFor(), [{ net: 'meta', done: true }, { net: 'tiktok', done: false, note: 'x' }]);
  assert.deepEqual(left.map(x => x.id), ['tiktok', 'youtube', 'snap']);
});
test('اليوم بتوقيت الرياض', () => {
  assert.equal(today(0, Date.parse('2026-12-22T21:30:00Z')), '2026-12-23');
  assert.equal(today(-1, Date.parse('2026-12-22T20:30:00Z')), '2026-12-21');
  assert.equal(dayId('2026-12-22', 'meta'), '2026-12-22_meta');
});
