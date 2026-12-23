// فريق البراند بإيد مدير البراند: حدود الصلاحية (براندُه بس، من غير الحسابات، ومن غير مدير النظام ومديري البراند)
import test from 'node:test';
import assert from 'node:assert/strict';
import { brandTeamHandlers, managesBrand, assignable, locked } from '../src/brand-team.js';

class HttpsError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const code = c => e => e.code === c;
function setup() {
  const docs = new Map(Object.entries({
    'ws/brands/a': { name: 'أ', modules: { content: { enabled: true }, sales: { enabled: true }, accounting: { enabled: true }, seo: { enabled: false } } },
    'ws/brands/b': { name: 'ب', modules: { content: { enabled: true } } },
    'ws/members/boss@x.com': { name: 'النظام', isAdmin: true },
    'ws/members/mgr@x.com': { name: 'مدير أ', brands: { a: { manager: true, modules: {} } } },
    'ws/members/mgr2@x.com': { name: 'مدير تاني', brands: { a: { manager: true, modules: {} } } },
    'ws/members/emp@x.com': { name: 'موظف', brands: { a: { modules: { content: 'member', accounting: 'accountant' } }, b: { modules: { content: 'manager' } } } },
    'ws/members/other@x.com': { name: 'في ب بس', brands: { b: { modules: { content: 'member' } } } },
  }));
  const snap = p => ({ id: p.split('/').pop(), exists: docs.has(p), data: () => docs.get(p) });
  const db = { doc: p => ({ get: async () => snap(p), set: async v => { docs.set(p, v); }, update: async v => { docs.set(p, { ...docs.get(p), ...v }); } }),
    collection: c => ({ get: async () => ({ docs: [...docs.keys()].filter(k => k.startsWith(c + '/')).map(snap) }) }) };
  const logs = [];
  const h = brandTeamHandlers({ db, WS: 'ws', HttpsError, log: async (t, by, target) => { logs.push([t, by.email, target]); },
    addPhoneMember: async ({ name, phone, brands }) => { docs.set('ws/members/m-1@phone.invalid', { name, phone, brands }); return { email: 'm-1@phone.invalid', phone }; } });
  const call = (email, data) => h.handle({ data, auth: email ? { token: { email, email_verified: true } } : null });
  return { call, docs, logs, m: e => docs.get('ws/members/' + e) };
}

test('فريق البراند: مين يدخل', async () => {
  const { call } = setup();
  assert.equal(managesBrand({ brands: { a: { manager: true } } }, 'a'), true);
  assert.equal(managesBrand({ brands: { a: { manager: true } } }, 'b'), false);
  assert.equal(managesBrand({ brands: { a: { modules: { content: 'manager' } } } }, 'a'), false);
  await assert.rejects(call(null, { action: 'list', brandId: 'a' }), code('unauthenticated'));
  await assert.rejects(call('emp@x.com', { action: 'list', brandId: 'a' }), code('permission-denied'));
  await assert.rejects(call('mgr@x.com', { action: 'list', brandId: 'b' }), code('permission-denied'));
  const l = await call('mgr@x.com', { action: 'list', brandId: 'a' });
  assert.deepEqual(l.map(x => x.email).sort(), ['emp@x.com', 'mgr2@x.com', 'mgr@x.com']);
  assert.deepEqual(l.find(x => x.email === 'emp@x.com').modules, { content: 'member' }); // دور الحسابات مابيظهرش
  assert.equal(l.find(x => x.email === 'mgr2@x.com').locked, true);
});

test('فريق البراند: توزيع الأدوار جوه البراند بس ومن غير الحسابات', async () => {
  const { call, m, logs } = setup();
  await call('mgr@x.com', { action: 'role', brandId: 'a', email: 'emp@x.com', module: 'sales', role: 'agent' });
  assert.deepEqual(m('emp@x.com').brands.a.modules, { content: 'member', accounting: 'accountant', sales: 'agent' });
  assert.deepEqual(m('emp@x.com').brands.b, { modules: { content: 'manager' } }); // البراند التاني زي ما هو
  await call('mgr@x.com', { action: 'role', brandId: 'a', email: 'emp@x.com', module: 'content', role: null });
  assert.equal(m('emp@x.com').brands.a.modules.content, undefined);
  for (const mod of ['accounting', 'seo', 'nope', '../x']) await assert.rejects(call('mgr@x.com', { action: 'role', brandId: 'a', email: 'emp@x.com', module: mod, role: 'manager' }), code('invalid-argument'), mod);
  await assert.rejects(call('mgr@x.com', { action: 'role', brandId: 'a', email: 'emp@x.com', module: 'sales', role: 'Bad Role!' }), code('invalid-argument'));
  await assert.rejects(call('mgr@x.com', { action: 'role', brandId: 'a', email: 'other@x.com', module: 'sales', role: 'agent' }), code('not-found'));
  await assert.rejects(call('mgr@x.com', { action: 'role', brandId: 'a', email: 'mgr2@x.com', module: 'sales', role: 'agent' }), code('permission-denied'));
  await assert.rejects(call('mgr@x.com', { action: 'role', brandId: 'a', email: 'mgr@x.com', module: 'sales', role: 'agent' }), code('permission-denied'));
  await call('mgr@x.com', { action: 'follower', brandId: 'a', email: 'emp@x.com', on: true });
  assert.equal(m('emp@x.com').brands.a.follower, true);
  assert.equal(m('emp@x.com').brands.a.manager, undefined);
  assert.equal(logs.every(l => l[1] === 'mgr@x.com'), true);
  assert.equal(assignable({ modules: { accounting: { enabled: true } } }, 'accounting'), false);
  assert.equal(locked({ isOwner: true }, 'a'), true);
});

test('فريق البراند: إضافة عضو وشيله من البراند بس', async () => {
  const { call, m } = setup();
  assert.deepEqual(await call('mgr@x.com', { action: 'add', brandId: 'a', email: 'New@X.com', name: 'جديد' }), { email: 'new@x.com', created: true });
  assert.deepEqual(m('new@x.com'), { name: 'جديد', brands: { a: { modules: {} } } }); // من غير isAdmin ولا manager
  assert.deepEqual(await call('mgr@x.com', { action: 'add', brandId: 'a', email: 'other@x.com' }), { email: 'other@x.com', created: false });
  assert.deepEqual(m('other@x.com').brands, { b: { modules: { content: 'member' } }, a: { modules: {} } });
  await assert.rejects(call('mgr@x.com', { action: 'add', brandId: 'a', email: 'emp@x.com' }), code('already-exists'));
  await assert.rejects(call('mgr@x.com', { action: 'add', brandId: 'a', email: 'bad', name: 'x' }), code('invalid-argument'));
  await assert.rejects(call('mgr@x.com', { action: 'add', brandId: 'a', email: 'n2@x.com' }), code('invalid-argument'));
  assert.equal((await call('mgr@x.com', { action: 'add', brandId: 'a', phone: '0501234567', name: 'برقم' })).email, 'm-1@phone.invalid');
  assert.deepEqual(m('m-1@phone.invalid').brands, { a: { modules: {} } });
  await call('mgr@x.com', { action: 'remove', brandId: 'a', email: 'emp@x.com' });
  assert.deepEqual(m('emp@x.com').brands, { a: { modules: { accounting: 'accountant' } }, b: { modules: { content: 'manager' } } });
  await call('mgr@x.com', { action: 'remove', brandId: 'a', email: 'other@x.com' });
  assert.deepEqual(m('other@x.com').brands, { b: { modules: { content: 'member' } } });
  await assert.rejects(call('mgr@x.com', { action: 'remove', brandId: 'a', email: 'mgr2@x.com' }), code('permission-denied'));
  // مدير النظام يقدر على الكل
  await call('boss@x.com', { action: 'role', brandId: 'a', email: 'mgr2@x.com', module: 'sales', role: 'agent' });
});
