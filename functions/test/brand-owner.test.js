// دور «مالك البراند»: أعلى من مدير البراند، وكل حاجة جوه براندُه بس
import test from 'node:test';
import assert from 'node:assert/strict';
import { modRole, canConnect, ownerCan } from '../src/roles.js';
import { canRead } from '../src/assistant.js';
import { brandTeamHandlers, locked } from '../src/brand-team.js';
import { brandSetupHandler, claim, visibleTo, pickable, hasBrandOwner, seoTaken } from '../src/brand-setup.js';
import { canChat, peopleFor } from '../src/chat.js';
import { recipients } from '../src/notify.js';

class HttpsError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const code = c => e => e.code === c;
const OWN = { manager: true, brandOwner: true, modules: {} };
function setup(over = {}) {
  const docs = new Map(Object.entries({
    'ws/brands/a': { name: 'أ', modules: { content: { enabled: true }, sales: { enabled: true }, accounting: { enabled: true }, seo: { enabled: false } }, channels: [{ type: 'salla', status: 'live', secretKey: 'a_salla', info: { account: 'x' } }] },
    'ws/brands/b': { name: 'ب', modules: { content: { enabled: true } }, channels: [{ type: 'salla', status: 'live', secretKey: 'b_salla' }] },
    'ws/members/boss@x.com': { name: 'النظام', isAdmin: true },
    'ws/members/own@x.com': { name: 'المالك أ', outside: true, brands: { a: { ...OWN } } },
    'ws/members/own2@x.com': { name: 'مالك تاني', brands: { a: { ...OWN } } },
    'ws/members/mgr@x.com': { name: 'مدير أ', brands: { a: { manager: true, modules: {} } } },
    'ws/members/sec@x.com': { name: 'الأمين', brands: { a: { secretary: true, modules: {} } } },
    'ws/members/emp@x.com': { name: 'موظف', brands: { a: { modules: { content: 'member', accounting: 'viewer' } }, b: { modules: { content: 'manager' } } } },
    ...over,
  }));
  const snap = p => ({ id: p.split('/').pop(), exists: docs.has(p), data: () => docs.get(p) });
  const doc = p => ({ path: p, get: async () => snap(p), set: async v => { docs.set(p, v); }, update: async v => { docs.set(p, { ...docs.get(p), ...v }); } });
  const db = { doc, collection: c => ({ get: async () => ({ docs: [...docs.keys()].filter(k => k.startsWith(c + '/') && !k.slice(c.length + 1).includes('/')).map(snap) }) }),
    runTransaction: async f => { const w = []; const r = await f({ get: x => x.get(), update: (x, v) => w.push([x, v]) }); for (const [x, v] of w) await x.update(v); return r; } };
  const log = async () => {};
  const t = brandTeamHandlers({ db, WS: 'ws', HttpsError, log, addPhoneMember: async ({ name, phone, brands, outside }) => { docs.set('ws/members/m-1@phone.invalid', { name, phone, brands, outside }); return { email: 'm-1@phone.invalid' }; } });
  const s = brandSetupHandler({ db, WS: 'ws', HttpsError, log, types: ['salla', 'woocommerce'], extra: { adsOff: async (b, d) => ({ off: b, p: d.platform }) } });
  const wrap = h => (email, data) => h({ data, auth: { token: { email, email_verified: true } } });
  return { team: wrap(t.handle), ch: wrap(s), docs, m: e => docs.get('ws/members/' + e), chs: b => docs.get('ws/brands/' + b).channels };
}

test('مالك البراند: الصلاحيات جوه براندُه بس، ومدير النظام يقفل اختياراته', () => {
  const o = { brands: { a: { ...OWN } } }, off = { brands: { a: { ...OWN, ownerOff: ['accounting', 'connect'] } } }, mgr = { brands: { a: { manager: true } } };
  assert.equal(modRole(o, 'a', 'accounting'), 'manager'); assert.equal(modRole(o, 'b', 'accounting'), null); assert.equal(modRole(o, 'b', 'content'), null);
  assert.equal(modRole(off, 'a', 'accounting'), null); assert.equal(modRole(off, 'a', 'content'), 'manager');
  assert.equal(modRole(mgr, 'a', 'accounting'), null);
  assert.equal(canRead(o, 'a', 'accounting'), true); assert.equal(canRead(o, 'b', 'accounting'), false); assert.equal(canRead(mgr, 'a', 'accounting'), false);
  assert.equal(canConnect(o, 'a'), true); assert.equal(canConnect(o, 'b'), false); assert.equal(canConnect(off, 'a'), false); assert.equal(canConnect(mgr, 'a'), false);
  assert.equal(canConnect({ isAdmin: true }, 'b'), true); assert.equal(canConnect({ isOwner: true }, 'b'), false); assert.equal(canConnect({ ...o, disabled: true }, 'a'), false);
  // العلامة لوحدها من غير manager مالهاش أثر
  assert.equal(ownerCan({ brands: { a: { brandOwner: true } } }, 'a', 'connect'), false);
});

test('مالك البراند: يعيّن مدير، ومايلمسش اللي فوقه ولا براند تاني', async () => {
  const { team, m } = setup();
  await team('own@x.com', { action: 'manager', brandId: 'a', email: 'emp@x.com', on: true });
  assert.equal(m('emp@x.com').brands.a.manager, true);
  assert.deepEqual(m('emp@x.com').brands.b, { modules: { content: 'manager' } });
  await team('own@x.com', { action: 'manager', brandId: 'a', email: 'emp@x.com', on: false });
  assert.deepEqual(m('emp@x.com').brands.a.modules, { content: 'member', accounting: 'viewer' }); // أدواره القديمة رجعت
  await team('own@x.com', { action: 'role', brandId: 'a', email: 'emp@x.com', module: 'accounting', role: 'accountant' });
  assert.equal(m('emp@x.com').brands.a.modules.accounting, 'accountant');
  await assert.rejects(team('mgr@x.com', { action: 'manager', brandId: 'a', email: 'emp@x.com', on: true }), code('permission-denied'));
  for (const e of ['own2@x.com', 'sec@x.com', 'own@x.com']) for (const action of ['manager', 'remove'])
    await assert.rejects(team('own@x.com', { action, brandId: 'a', email: e, on: false }), code('permission-denied'), e + action);
  await assert.rejects(team('own@x.com', { action: 'list', brandId: 'b' }), code('permission-denied'));
  await assert.rejects(team('mgr@x.com', { action: 'remove', brandId: 'a', email: 'own@x.com' }), code('permission-denied'));
  await assert.rejects(team('boss@x.com', { action: 'manager', brandId: 'a', email: 'own@x.com', on: false }), code('failed-precondition'));
  assert.equal(locked({ brands: { a: { manager: true } } }, 'a'), true);
  // فريق مالك من بره الشركة = من بره الشركة
  await team('own@x.com', { action: 'add', brandId: 'a', email: 'n@x.com', name: 'جديد' });
  assert.equal(m('n@x.com').outside, true);
  await team('own2@x.com', { action: 'add', brandId: 'a', email: 'n2@x.com', name: 'جديد' });
  assert.equal(m('n2@x.com').outside, undefined);
});

test('مالك البراند: الأدوار الجاهزة', async () => {
  const { team, m } = setup();
  await assert.rejects(team('mgr@x.com', { action: 'setSave', brandId: 'a', title: 'س', modules: { content: 'member' } }), code('permission-denied'));
  await assert.rejects(team('own@x.com', { action: 'setSave', brandId: 'a', title: 'س', modules: { seo: 'manager', suppliers: 'manager' } }), code('invalid-argument'));
  const { set } = await team('own@x.com', { action: 'setSave', brandId: 'a', title: 'محاسب مبيعات', modules: { sales: 'agent', accounting: 'accountant', seo: 'x!' }, follower: true });
  assert.deepEqual(set.modules, { sales: 'agent', accounting: 'accountant' });
  await assert.rejects(team('own@x.com', { action: 'setSave', brandId: 'a', title: 'محاسب مبيعات', modules: { sales: 'agent' } }), code('already-exists'));
  // مدير البراند بيطبّق الدور من غير ما يدّي حسابات، ودور الحسابات اللي مش شايفه بيفضل
  await team('mgr@x.com', { action: 'setApply', brandId: 'a', email: 'emp@x.com', id: set.id });
  assert.deepEqual(m('emp@x.com').brands.a, { modules: { sales: 'agent', accounting: 'viewer' }, roleSet: { id: set.id, title: 'محاسب مبيعات' }, follower: true });
  assert.equal((await team('mgr@x.com', { action: 'sets', brandId: 'a' })).sets[0].modules.accounting, undefined);
  const r = await team('own@x.com', { action: 'setSave', brandId: 'a', id: set.id, title: 'محاسب', modules: { accounting: 'accountant' } });
  assert.equal(r.people, 1); assert.deepEqual(m('emp@x.com').brands.a, { modules: { accounting: 'accountant' }, roleSet: { id: set.id, title: 'محاسب' } });
  assert.deepEqual(m('emp@x.com').brands.b, { modules: { content: 'manager' } });
  await team('own@x.com', { action: 'role', brandId: 'a', email: 'emp@x.com', module: 'content', role: 'member' });
  assert.equal(m('emp@x.com').brands.a.roleSet, undefined);
  await team('own@x.com', { action: 'setApply', brandId: 'a', email: 'emp@x.com', id: set.id });
  await team('own@x.com', { action: 'setDelete', brandId: 'a', id: set.id });
  assert.deepEqual(m('emp@x.com').brands.a, { modules: { accounting: 'accountant' } });
  await assert.rejects(team('own@x.com', { action: 'setApply', brandId: 'a', email: 'mgr@x.com', id: 'nope' }), code('not-found'));
});

test('ربط البراند: القنوات', async () => {
  const { ch, chs } = setup();
  for (const [e, b] of [['mgr@x.com', 'a'], ['emp@x.com', 'a'], ['own@x.com', 'b']]) await assert.rejects(ch(e, { action: 'addChannel', brandId: b, type: 'salla' }), code('permission-denied'), e);
  await assert.rejects(ch('own@x.com', { action: 'addChannel', brandId: 'a', type: 'evil' }), code('invalid-argument'));
  await assert.rejects(ch('own@x.com', { action: 'addChannel', brandId: '../b', type: 'salla' }), code('invalid-argument'));
  await ch('own@x.com', { action: 'addChannel', brandId: 'a', type: 'woocommerce', secretKey: 'b_salla' });
  assert.deepEqual(chs('a')[1], { type: 'woocommerce', status: 'pending' }); // مفتاح براند تاني مابيعديش
  await assert.rejects(ch('own@x.com', { action: 'remove', brandId: 'a', index: 0, type: 'salla' }), code('failed-precondition'));
  await assert.rejects(ch('own@x.com', { action: 'label', brandId: 'a', index: 1, type: 'salla', label: 'x' }), code('failed-precondition'));
  await ch('own@x.com', { action: 'toggle', brandId: 'a', index: 0, type: 'salla', on: false });
  assert.equal(chs('a')[0].status, 'off'); assert.equal(chs('a')[0].secretKey, 'a_salla');
  await ch('own@x.com', { action: 'toggle', brandId: 'a', index: 0, type: 'salla', on: true }); assert.equal(chs('a')[0].status, 'live');
  await assert.rejects(ch('own@x.com', { action: 'owner', brandId: 'a', index: 0, type: 'salla', email: 'nobody@x.com' }), code('invalid-argument'));
  await ch('own@x.com', { action: 'owner', brandId: 'a', index: 0, type: 'salla', email: 'emp@x.com' }); assert.equal(chs('a')[0].owner, 'emp@x.com');
  await ch('own@x.com', { action: 'remove', brandId: 'a', index: 1, type: 'woocommerce' }); assert.equal(chs('a').length, 1);
  assert.deepEqual(await ch('own@x.com', { action: 'adsOff', brandId: 'a', platform: 'meta' }), { off: 'a', p: 'meta' });
  await assert.rejects(ch('own@x.com', { action: 'adsOff', brandId: 'b', platform: 'meta' }), code('permission-denied'));
});

test('ربط البراند: حسابات الإعلانات والسوشيال وجوجل بتاعة براند تاني مابتتلمسش', () => {
  assert.equal(claim(undefined, 'a'), 'new'); assert.equal(claim({ brandId: 'a' }, 'a'), 'mine'); assert.equal(claim({ brandId: 'b', via: 'a' }, 'a'), 'taken');
  assert.equal(claim({ brandId: null }, 'a'), 'free'); assert.equal(claim({ brandId: null, via: 'b' }, 'a'), 'taken'); assert.equal(claim({ brandId: null, via: 'a' }, 'a'), 'free');
  assert.equal(visibleTo({ brandId: null }, 'a'), false); assert.equal(visibleTo({ via: 'a' }, 'a'), true); assert.equal(visibleTo({ via: 'a', brandId: 'b' }, 'a'), false);
  assert.equal(pickable({}, 'a'), true); assert.equal(pickable({}, 'a', true), false); assert.equal(pickable({ via: 'b' }, 'a'), false); assert.equal(pickable({ brandId: 'a' }, 'a', true), true); assert.equal(pickable({ brandId: 'a', off: true }, 'a'), false);
  assert.equal(hasBrandOwner([{ brands: { a: OWN } }], 'a'), true); assert.equal(hasBrandOwner([{ brands: { a: { manager: true } } }], 'a'), false);
  const bs = [{ id: 'a', modules: { seo: { gscSite: 'sc-domain:a.com' } } }, { id: 'b', modules: { seo: { gscSite: 'https://www.b.com/', gaProperty: '123456' } } }];
  assert.equal(seoTaken(bs, 'a', { site: 'sc-domain:a.com' }), false); assert.equal(seoTaken(bs, 'a', { site: 'sc-domain:b.com' }), true); assert.equal(seoTaken(bs, 'a', { site: 'https://shop.b.com/' }), true);
  assert.equal(seoTaken(bs, 'a', { property: 'properties/123456' }), true); assert.equal(seoTaken(bs, 'a', { site: null, property: '99' }), false);
});

test('من بره الشركة: مايشوفش غرفة «كل الفريق» ولا ناس مالهاش علاقة ببراندُه', () => {
  const out = { email: 'o@x', outside: true, brands: { a: OWN } }, emp = { email: 'e@x', brands: { b: { modules: {} } } }, mate = { email: 'm@x', brands: { a: { modules: {} } } }, adm = { email: 'z@x', isAdmin: true };
  assert.equal(canChat(out, 'all'), false); assert.equal(canChat(out, 'b~a'), true); assert.equal(canChat(out, 'b~b'), false); assert.equal(canChat(emp, 'all'), true);
  assert.deepEqual(peopleFor(out, [out, emp, mate, adm]).map(m => m.email), ['o@x', 'm@x', 'z@x']); assert.equal(peopleFor(emp, [out, emp, mate, adm]).length, 4);
  assert.deepEqual(recipients([out, emp, adm], { all: true }), ['e@x', 'z@x']);
});
