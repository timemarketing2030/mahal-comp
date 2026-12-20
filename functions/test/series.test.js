// السلاسل: المواعيد الجاية، النواقص، طلب Claude وقراية رده.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../src/modules/series/model.js';

const show = { id: 's1', name: 'سلسلة تجربة', segments: 3, schedule: { days: [1, 4], time: '19:30', tz: 'Asia/Riyadh' }, channels: ['youtube'], tags: ['ثابت'], rules: 'قاعدة 1\nقاعدة 2' };

test('المواعيد الجاية على أيام السلسلة بس، والمتاخد عليه حلقته', () => {
  // 2026-12-20 حد. الجاي: اتنين 21 وخميس 24 واتنين 28
  const eps = [{ id: 'e1', showId: 's1', stage: 'scheduled', publishAt: '2026-12-21T19:30', title: 'أ' }, { id: 'x', showId: 's1', stage: 'cancelled', publishAt: '2026-12-24T19:30' }];
  const sl = M.slots(show, eps, { count: 3, now: { date: '2026-12-20', time: '10:00' } });
  assert.deepEqual(sl.map(s => s.date), ['2026-12-21', '2026-12-24', '2026-12-28']);
  assert.equal(sl[0].episode.id, 'e1');
  assert.equal(sl[1].episode, null); // الملغية مابتاخدش الميعاد
  assert.equal(sl[0].day, 'الاتنين');
  // ميعاد النهارده اللي عدّى مابيتحسبش
  const today = M.slots(show, [], { count: 1, now: { date: '2026-12-21', time: '20:00' } });
  assert.equal(today[0].date, '2026-12-24');
  assert.deepEqual(M.slots({ ...show, schedule: { days: [] } }, []), []);
});

test('النواقص حسب المرحلة', () => {
  assert.ok(M.issues({ stage: 'idea' }, show).includes('مفيش نص'));
  const ready = { stage: 'ready', title: 'ت', script: [{ text: 'كلام' }], videoUrl: 'https://x/v.mp4', publishAt: '2026-12-22T19:30' };
  const iss = M.issues(ready, show);
  assert.ok(iss.includes('الغلاف ناقص') && iss.includes('الوصف ناقص'));
  assert.ok(iss.some(x => x.includes('التلات')), 'يوم مش من أيام السلسلة');
  assert.ok(M.issues({ ...ready, stage: 'scheduled' }, show).includes('رقم البوست في أداة النشر مش متسجل'));
  assert.ok(M.overdue({ stage: 'script', publishAt: '2026-12-21T19:30' }, { date: '2026-12-22', time: '00:00' }));
  assert.ok(!M.overdue({ stage: 'scheduled', publishAt: '2026-12-21T19:30' }, { date: '2026-12-22', time: '00:00' }));
});

test('طلب Claude فيه القواعد والمواضيع القديمة وشكل الرد', () => {
  const b = M.brief(show, [{ showId: 's1', no: 1, title: 'الحلقة الأولى', stage: 'published' }], { count: 2, slotsFor: [{ day: 'الاتنين', date: '2026-12-28', time: '19:30' }] });
  assert.match(b, /اكتب 2 حلقة/);
  assert.match(b, /- قاعدة 2/);
  assert.match(b, /#1 الحلقة الأولى/);
  assert.match(b, /```json/);
  // الطلب نفسه لما يترجع بيتقري
  const tpl = b.slice(b.indexOf('```json'));
  assert.throws(() => M.parseReply(tpl), /مافيهوش حلقات/); // القالب فاضي
});

test('رد Claude بيتقري وبيتنضف', () => {
  const reply = 'تمام دي الحلقات:\n```json\n{"episodes":[{"title":"سالفة","script":[{"text":"قرّب","shot":"مجلس"},"وتطيّب"],"tags":"#عود, بخور","sources":["مصدر"],"videoUrl":"javascript:alert(1)","stage":"weird"}]}\n```\nبالتوفيق';
  const r = M.parseReply(reply);
  assert.equal(r.episodes.length, 1);
  const e = r.episodes[0];
  assert.deepEqual(e.script, [{ text: 'قرّب', shot: 'مجلس' }, { text: 'وتطيّب', shot: '' }]);
  assert.deepEqual(e.tags, ['عود', 'بخور']);
  assert.equal(e.videoUrl, undefined); // لينك مش http بيتشال
  assert.equal(e.stage, undefined);
  assert.throws(() => M.parseReply('مفيش حاجة'), /مفيش JSON/);
  assert.throws(() => M.parseReply('```json\n{bad\n```'), /غلط/);
  // سلسلة + حلقات (استيراد كامل)
  const full = M.parseReply(JSON.stringify({ show: { name: 'س', schedule: { days: [1, 9], time: '7:30' }, channels: ['youtube', 'myspace'] }, episodes: [] }));
  assert.equal(full.show.name, 'س');
  assert.deepEqual(full.show.schedule.days, [1]);
  assert.equal(full.show.schedule.time, '19:30');
  assert.deepEqual(full.show.channels, ['youtube']);
});

test('الحلقات الجديدة بتاخد المواعيد الفاضية', () => {
  const out = M.assignSlots([{ title: 'أ' }, { title: 'ب', publishAt: '2027-01-01T10:00' }, { title: 'ج' }], [{ at: '2026-12-24T19:30' }]);
  assert.deepEqual(out.map(e => e.publishAt), ['2026-12-24T19:30', '2027-01-01T10:00', '']);
});

test('بيانات الجدولة بتجمع التاجز من غير تكرار', () => {
  const t = M.publishBrief({ title: 'ت', tags: ['ثابت', 'عود'], publishAt: '2026-12-24T19:30', description: 'وصف' }, { ...show, publisher: 'OneUp', descFooter: 'ذيل' });
  assert.match(t, /التاجز \(2\): ثابت, عود/);
  assert.match(t, /وصف\n\nذيل/);
  assert.match(t, /على OneUp/);
});

test('المنصة عامة: مفيش اسم براند في كود السلاسل', async () => {
  const fs = await import('node:fs');
  for (const f of ['model.js', 'index.js']) {
    const src = fs.readFileSync(new URL('../../src/modules/series/' + f, import.meta.url), 'utf8');
    assert.ok(!/أجداد|ajdad|أصيل|aseel/i.test(src), f);
  }
});
