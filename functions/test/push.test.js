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

// قاعدة بيانات وهمية صغيرة: collection/where/limit/get/doc/batch
function fakeDb() {
  const rows = new Map(); let n = 0;
  const get = (o, f) => f.split('.').reduce((x, k) => x?.[k], o);
  const query = (path, filters = [], lim = 1e9) => ({
    where: (f, op, v) => query(path, [...filters, [f, op, v]], lim),
    limit: l => query(path, filters, l),
    async get() {
      const docs = [...rows].filter(([k, v]) => k.startsWith(path + '/') && filters.every(([f, op, val]) => op === 'in' ? val.includes(get(v, f)) : get(v, f) === val))
        .slice(0, lim).map(([k, v]) => ({ id: k.split('/').pop(), data: () => v, ref: { k } }));
      return { docs, size: docs.length };
    },
    doc: () => ({ k: `${path}/d${++n}` }),
  });
  const db = { rows, collection: p => query(p), doc: k => ({ k }),
    batch: () => { const ops = []; return { set: (r, v) => ops.push(() => rows.set(r.k, v)), delete: r => ops.push(() => rows.delete(r.k)), commit: async () => ops.forEach(f => f()) }; } };
  return db;
}

import { makeNotifier, makeClearer } from '../src/notify.js';
test('key: نفس الحاجة = إشعار واحد، ولما تتحل بيتشال من الجرس', async () => {
  const db = fakeDb(), notify = makeNotifier(db, 'w'), clear = makeClearer(db, 'w');
  const list = () => [...db.rows.values()];
  await notify(['a@x.com', 'b@x.com'], { title: '❓ 1 سؤال', key: 'csq:ajdad', brandId: 'ajdad' });
  await notify(['a@x.com', 'b@x.com'], { title: '❓ 2 سؤال', key: 'csq:ajdad', brandId: 'ajdad' });
  await notify(['a@x.com'], { title: 'مهمة', key: 'task:t1' });
  assert.equal(list().filter(x => x.key === 'csq:ajdad').length, 2); // واحد لكل شخص مش اتنين
  assert.ok(list().every(x => x.key !== 'csq:ajdad' || x.title === '❓ 2 سؤال'));
  // إشعار قديم من غير مفتاح من نفس البوت يتشال برضه، وإشعارات تانية تفضل
  db.rows.set('w/notifications/old', { to: 'a@x.com', title: '❓ أصيل: 1 سؤال جديد', brandId: 'ajdad', from: { email: 'bot:csbot' } });
  db.rows.set('w/notifications/other', { to: 'a@x.com', title: '📈 تقرير', brandId: 'ajdad', from: { email: 'bot:csbot' } });
  assert.equal(await clear('csq:ajdad', { legacy: { brandId: 'ajdad', fromEmail: 'bot:csbot', prefix: '❓' } }), 3);
  assert.deepEqual(list().map(x => x.title).sort(), ['مهمة', '📈 تقرير'].sort());
  assert.equal(await clear('task:t1', { to: ['b@x.com'] }), 0);
  assert.equal(await clear('task:t1'), 1);
});

import { pushNudgeTargets, PUSH_TASK } from '../src/notify.js';
test('مهمة «فعّل الإشعارات»: للي مالوش جهاز بس، ومن غير تكرار', () => {
  const members = [{ email: 'a@x' }, { email: 'b@x' }, { email: 'c@x' }, { email: 'd@x', disabled: true }];
  const devices = { 'a@x': 2 };
  const open = [{ assignee: 'b@x', ref: { kind: PUSH_TASK }, done: false }, { assignee: 'c@x', ref: { kind: 'other' }, done: false }];
  assert.deepEqual(pushNudgeTargets(members, devices, open).map(m => m.email), ['c@x']);
});

test('جهاز مكتوم: مابيوصلوش push (إلا التجربة)، والإشعار بيتسجل في الجرس عادي', async () => {
  const db = fakeDb(), notify = makeNotifier(db, 'w');
  db.rows.set('w/pushTokens/pc', { email: 'a@x.com', muted: true });
  const r = await notify(['a@x.com'], { title: 'مهمة' });
  assert.equal(r.devices, 0); // مفيش push للكمبيوتر المكتوم
  assert.equal([...db.rows.values()].filter(x => x.title === 'مهمة').length, 1);
});
