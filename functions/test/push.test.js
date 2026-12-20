import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pushErrorText } from '../src/notify.js';

test('pushErrorText: أسباب فشل الإشعار بكلام مفهوم', () => {
  assert.match(pushErrorText('messaging/third-party-auth-error'), /VAPID/);
  assert.match(pushErrorText('messaging/registration-token-not-registered'), /قديم/);
  assert.match(pushErrorText('Firebase Cloud Messaging API has not been used in project'), /مقفولة/);
  assert.equal(pushErrorText('weird'), 'weird');
});

import { linkFor } from '../src/notify.js';
test('linkFor: الإشعار من غير لينك بيودّي لمكان مفيد', () => {
  assert.equal(linkFor({ type: 'task' }), '#/all/mytasks');
  assert.equal(linkFor({ type: 'notice' }), '#/all/notifications');
  assert.equal(linkFor({ type: 'order', link: '#/ajdad/fulfillment' }), '#/ajdad/fulfillment');
});
