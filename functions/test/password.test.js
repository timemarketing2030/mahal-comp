import test from 'node:test';
import assert from 'node:assert/strict';
import { passwordHandlers } from '../src/password.js';

class HttpsError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
function fakes({ members = [], users = [] } = {}) {
  const docs = new Map(members.map(e => [`ws/members/${e}`, { name: 'اسم' }]));
  const db = { doc: p => ({ get: async () => ({ exists: docs.has(p), data: () => docs.get(p) }), set: async v => docs.set(p, v) }) };
  const list = new Map(users.map(u => [u.email, u]));
  const log = [];
  const auth = {
    getUserByEmail: async e => { if (!list.has(e)) throw Object.assign(new Error('x'), { code: 'auth/user-not-found' }); return list.get(e); },
    createUser: async u => { log.push(['create', u]); list.set(u.email, { ...u, uid: 'n' }); },
    updateUser: async (uid, v) => { log.push(['update', uid, v]); },
  };
  let t = 1_000_000;
  const h = passwordHandlers({ db, WS: 'ws', auth, HttpsError, now: () => t });
  return { h, log, list, tick: ms => { t += ms; } };
}

test('باسورد: عضو جديد بيتعمله حساب متأكد', async () => {
  const { h, log } = fakes({ members: ['a@x.com'] });
  assert.deepEqual(await h.prepare({ data: { email: ' A@x.com ' } }), { ok: true });
  assert.equal(log[0][0], 'create');
  assert.equal(log[0][1].emailVerified, true);
});

test('باسورد: إيميل مش في الفريق ماينفعش يتعمله حساب، والرد زي العضو', async () => {
  const { h, log } = fakes();
  assert.deepEqual(await h.prepare({ data: { email: 'z@x.com' } }), { ok: true });
  assert.equal(log.length, 0);
});

test('باسورد: حساب جوجل موجود مايتلمسش', async () => {
  const { h, log } = fakes({ members: ['a@x.com'], users: [{ email: 'a@x.com', uid: 'g', emailVerified: true }] });
  await h.prepare({ data: { email: 'a@x.com' } });
  assert.equal(log.length, 0);
});

test('باسورد: حساب قديم مش متأكد مايتمسحش، بيتأكد وباسورده القديم يبطل', async () => {
  const { h, log } = fakes({ members: ['a@x.com'], users: [{ email: 'a@x.com', uid: 'old', emailVerified: false }] });
  await h.prepare({ data: { email: 'a@x.com' } });
  assert.deepEqual(log.map(x => x[0]), ['update']);
  assert.equal(log[0][1], 'old');
  assert.equal(log[0][2].emailVerified, true);
  assert.ok(log[0][2].password.length >= 20);
});

test('باسورد: طلب واحد في الدقيقة، وإيميل غلط مرفوض', async () => {
  const { h, tick, log } = fakes({ members: ['a@x.com'] });
  await h.prepare({ data: { email: 'a@x.com' } });
  const n = log.length;
  // التاني جوه الدقيقة: نفس رد الإيميل اللي مش في الفريق، ومن غير أي حركة
  assert.deepEqual(await h.prepare({ data: { email: 'a@x.com' } }), await h.prepare({ data: { email: 'nobody@x.com' } }));
  assert.equal(log.length, n);
  tick(61_000);
  await h.prepare({ data: { email: 'a@x.com' } });
  await assert.rejects(h.prepare({ data: { email: 'mesh-email' } }), e => e.code === 'invalid-argument');
});
