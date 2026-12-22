// «حركة الفريق»: الفتح والقفل والمدة من سجل الجلسات، بأرقام وهمية
import test from 'node:test';
import assert from 'node:assert/strict';
import { dayMoves, visitsOf, shiftDay } from '../../src/modules/moves-model.js';

const D = '2026-12-22', T = (hm, d = D) => new Date(`${d}T${hm}:00+03:00`).toISOString();
const NOW = Date.parse(T('15:00'));
const s = (email, a, b, min, x = {}) => ({ email, start: T(a), lastSeen: T(b), activeSec: min * 60, end: null, device: 'كمبيوتر', ...x });
const team = [{ email: 'a@x', name: 'أ' }, { email: 'b@x', name: 'ب' }, { email: 'c@x', name: 'ج' }];
const day = (list, d = D, now = NOW) => dayMoves(list, team, d, now);
const get = (r, e) => r.people.find(p => p.email === e);

test('فتح وقفل: القفل بآخر ظهور، والمدة والشغل الفعلي', () => {
  const r = day([s('a@x', '09:00', '11:30', 90)]);
  assert.deepEqual(r.events.map(e => [e.type, e.at]), [['close', Date.parse(T('11:30'))], ['open', Date.parse(T('09:00'))]]);
  assert.equal(get(r, 'a@x').stay, 150 * 60); assert.equal(get(r, 'a@x').active, 90 * 60);
  assert.equal(get(r, 'b@x').state, 'none');
});

test('فاتح دلوقتي مالوش قفل، والغايب أقل من نص ساعة ساب الشاشة، وتسجيل الخروج قفل فورًا', () => {
  const r = day([s('a@x', '14:00', '14:59', 50), s('b@x', '14:00', '14:45', 40), s('c@x', '14:00', '14:59', 50, { end: T('14:59') })]);
  assert.deepEqual(['a@x', 'b@x', 'c@x'].map(e => get(r, e).state), ['on', 'away', 'off']);
  assert.deepEqual(r.events.filter(e => e.type !== 'open').map(e => e.type).sort(), ['away', 'close']);
});

test('موبايل وكمبيوتر في نفس الوقت = فتحة واحدة، والشغل مايزيدش عن المدة', () => {
  const r = day([s('a@x', '09:00', '10:00', 60), s('a@x', '09:10', '09:50', 40, { device: 'موبايل' }), s('a@x', '10:03', '10:30', 27)]);
  const p = get(r, 'a@x');
  assert.equal(p.visits.length, 1); assert.deepEqual(p.visits[0].devices, ['كمبيوتر', 'موبايل']);
  assert.equal(p.stay, 90 * 60); assert.equal(p.active, 90 * 60);
  assert.equal(visitsOf([s('a@x', '09:00', '10:00', 60), s('a@x', '10:06', '10:30', 20)], NOW).length, 2);
});

test('فتحة أقل من دقيقة ماتزحمش اللوج، بس صاحبها مايتحسبش مادخلش', () => {
  const r = day([s('a@x', '09:00', '09:00', 0)]);
  assert.equal(r.events.length, 0); assert.equal(get(r, 'a@x').state, 'peek');
});

test('اللي عدّى نص الليل بيتقسم على اليومين', () => {
  const list = [{ email: 'A@x', start: T('23:00', '2026-12-21'), lastSeen: T('01:00'), activeSec: 7200, end: null }];
  const y = day(list, shiftDay(D, -1)), t = day(list);
  assert.deepEqual(y.events.map(e => e.type), ['open']); assert.equal(get(y, 'a@x').stay, 3600);
  assert.deepEqual(t.events.map(e => e.type), ['close']); assert.equal(get(t, 'a@x').stay, 3600);
});

test('اللي مش في الفريق مايظهرش', () => assert.equal(day([s('boss@x', '09:00', '10:00', 60)]).events.length, 0));
