// خصائص البراند: الشكل، إيه يظهر، إعدادات الأقسام، والاقتراحات. لأي براند، وجوه براند صاحبها بس
import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../src/brand-traits.js';
import { brandSetupHandler } from '../src/brand-setup.js';
import { canTraits, modRole } from '../src/roles.js';
import { MODULES } from '../../src/modules/index.js';
import { modulesFor } from '../../src/core/permissions.js';

class HttpsError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const OWN = { manager: true, brandOwner: true, modules: {} };
function setup() {
  const docs = { 'ws/brands/a': { name: 'أ', modules: { orders: { enabled: true, keep: 1 }, content: { enabled: true } }, channels: [], secretish: 'x' }, 'ws/brands/b': { name: 'ب', modules: {} },
    'ws/members/boss@x.com': { isAdmin: true }, 'ws/members/own@x.com': { brands: { a: { ...OWN } } }, 'ws/members/mgr@x.com': { brands: { a: { manager: true } } },
    'ws/members/lock@x.com': { brands: { a: { ...OWN, ownerOff: ['traits'] } } }, 'ws/members/noacc@x.com': { brands: { a: { ...OWN, ownerOff: ['accounting', 'connect'] } } } };
  const doc = p => ({ get: async () => ({ data: () => docs[p] }), update: (v) => { for (const [k, x] of Object.entries(v)) { const s = k.split('.'), l = s.pop(); s.reduce((o, y) => (o[y] ||= {}), docs[p])[l] = x; } } });
  const db = { doc, runTransaction: f => f({ get: r => r.get(), update: (r, v) => r.update(v) }) }, logs = [], log = async t => logs.push(t);
  const run = brandSetupHandler({ db, WS: 'ws', HttpsError, log, types: [], extra: T.traitsSetup({ db, WS: 'ws', HttpsError, log, seesAccounting: (m, b) => modRole(m, b, 'accounting') === 'manager' }) });
  return { docs, logs, call: (e, d) => run({ data: { brandId: 'a', ...d }, auth: { token: { email: e + '@x.com', email_verified: true } } }) };
}
const denied = e => e.code === 'permission-denied', bad = e => e.code === 'invalid-argument';

test('الشكل: بيكتب اللي اتغير بس، والمرفوض مابيتكتبش', async () => {
  const s = setup(), r = await s.call('own', { action: 'traitLook', set: { primary: '#AA0000', name: '  اسم  جديد ' } });
  assert.equal(r.brand.name, 'اسم جديد'); assert.equal(s.docs['ws/brands/a'].identity.primary, '#aa0000'); assert.equal('secretish' in r.brand, false);
  for (const set of [{ primary: 'red' }, { name: ' ' }, { currency: 'XXX' }, { logoUrl: 'javascript:alert(1)' }, { logoUrl: 'http://x.com/a.png' }, { logoUrl: 'data:image/svg+xml;base64,AAAA' }, { logoUrl: 'data:image/png;base64,' + 'A'.repeat(T.LOGO_MAX) }, { logoBg: 'url(x)' }, { channels: [] }, {}])
    await assert.rejects(s.call('own', { action: 'traitLook', set }), bad, JSON.stringify(set).slice(0, 60));
  await s.call('own', { action: 'traitLook', set: { logoUrl: 'data:image/png;base64,iVBORw0KGgo=' } });
  assert.match(s.docs['ws/brands/a'].identity.logoUrl, /^data:image\/png/); assert.equal(s.docs['ws/brands/a'].identity.primary, '#aa0000');
});

test('الصلاحية: مالك البراند جوه براندُه، ومدير النظام يقدر يقفلها', async () => {
  const s = setup(), d = { action: 'traitLook', set: { tagline: 'س' } };
  for (const e of ['mgr', 'lock']) await assert.rejects(s.call(e, d), denied);
  await assert.rejects(s.call('own', { ...d, brandId: 'b' }), denied); await s.call('boss', { ...d, brandId: 'b' });
  await s.call('noacc', d); // قفل الربط مابيقفلش الخصائص
  await assert.rejects(s.call('noacc', { action: 'traitSection', id: 'accounting', on: true }), denied);
  await assert.rejects(s.call('noacc', { action: 'traitField', mod: 'accounting', field: 'payFeePct', value: '3' }), denied);
  await assert.rejects(s.call('noacc', { action: 'addChannel', type: 'x' }), denied);
  assert.equal(canTraits({ isOwner: true }, 'a'), false);
});

test('الأقسام: الإخفاء مابيقفلش السحب، والإظهار بيفعّل المقفول', async () => {
  const s = setup(), B = () => ({ id: 'a', ...s.docs['ws/brands/a'], channels: [{ type: 'salla', status: 'live' }] }), ids = (m = { isAdmin: true }) => modulesFor(m, B()).map(x => x.id);
  assert.ok(ids().includes('channels') && ids().includes('orders'));
  await s.call('own', { action: 'traitSection', id: 'channels', on: false });
  assert.ok(!ids().includes('channels')); assert.ok(modulesFor({ isAdmin: true }, B(), { raw: true }).some(m => m.id === 'channels'));
  assert.deepEqual(s.docs['ws/brands/a'].modules.orders, { enabled: true, keep: 1 });
  await s.call('own', { action: 'traitSection', id: 'channels', on: true }); assert.ok(ids().includes('channels'));
  s.docs['ws/brands/a'].modules.series = { enabled: true }; assert.ok(ids().includes('series'));
  await s.call('own', { action: 'traitSection', id: 'content', on: false }); assert.ok(!ids().includes('content') && !ids().includes('series'));
  await s.call('own', { action: 'traitSection', id: 'suppliers', on: false }); assert.ok(!ids().includes('suppliers'));
  await s.call('own', { action: 'traitSection', id: 'stock', on: true }); assert.equal(s.docs['ws/brands/a'].modules.stock.enabled, true);
  for (const id of ['brandadmin', 'orders', '__proto__', 'x']) await assert.rejects(s.call('own', { action: 'traitSection', id, on: true }), bad);
});

test('إعدادات الأقسام: المسموح موجود فعلًا في القسم، ولينكات الأنظمة مقفولة', async () => {
  for (const id of T.SECTIONS) assert.ok(MODULES.some(m => m.id === id && m.scope === 'brand'), id);
  // قسم براند جديد لازم يدخل القايمة، إلا اللي مش بيتقفل أصلًا
  for (const m of MODULES.filter(m => m.scope === 'brand' && !m.always && !m.under && !m.central && !m.brandOwner && !m.brandManager && m.status !== 'planned')) assert.ok(T.SECTIONS.includes(m.id), `ضيف ${m.id} في SECTIONS`);
  for (const [m, ks] of Object.entries(T.FIELDS)) for (const k of ks) { const f = MODULES.find(x => x.id === m).config.find(x => x.id === k); assert.ok(f && !f.legacy, `${m}.${k}`);
    assert.equal(typeof Object.values(T.fieldPatch(m, k, true))[0] === 'boolean', f.type === 'bool', `${m}.${k}`); }
  const s = setup();
  for (const [mod, field] of [['csbot', 'mcpUrl'], ['accounting', 'productsCollection'], ['seo', 'gscSite'], ['content', 'native'], ['constructor', 'name']]) await assert.rejects(s.call('own', { action: 'traitField', mod, field, value: 'x' }), bad);
  await s.call('own', { action: 'traitField', mod: 'sales', field: 'goods', value: ' شنط ' }); assert.equal(s.docs['ws/brands/a'].modules.sales.goods, 'شنط');
});

test('الألوان: من اللوجو، والكتابة البيضا مقروءة على كل لون جاهز', () => {
  for (const [n, p] of T.PALETTES) assert.ok(T.readable(p), n);
  assert.ok(T.readable(T.darken('#ffee88')));
  const px = (...a) => Uint8ClampedArray.from(a.flatMap(([c, n]) => Array(n).fill(c).flat()));
  const c = T.pickColors(px([[255, 255, 255, 255], 500], [[120, 30, 40, 255], 100], [[220, 180, 80, 255], 60], [[0, 200, 0, 0], 300]));
  assert.ok(T.far(c.primary, '#781e28') < 5 && T.far(c.accent, '#dcb450') < 5, JSON.stringify(c));
  assert.equal(T.pickColors(px([[255, 255, 255, 255], 50], [[10, 10, 10, 255], 50])), null);
  assert.ok(T.readable(T.pickColors(px([[250, 220, 60, 255], 100])).primary));
});

test('الاقتراحات: بتطلع لما يبقى ليها سبب، وبتختفي لما يتعمل بيها', async () => {
  const b = { identity: { primary: '#ffee88' }, modules: { packing: { enabled: true }, sales: { enabled: true } } }, o = { logo: false, team: [{ manager: true, modules: {} }], has: c => c === 'orders' };
  assert.deepEqual(T.suggest(b, o).map(t => t.id), ['logo', 'contrast', 'tagline', 'show-channels', 'show-fulfillment', 'goods', 'hide-packing', 'hide-sales']);
  const ok = { tagline: 'س', identity: { primary: '#6b4423' }, modules: { orders: { enabled: true }, fulfillment: { enabled: true }, packing: { enabled: true, hidden: true }, sales: { enabled: true, goods: 'س' } } };
  assert.deepEqual(T.suggest(ok, { ...o, logo: true, team: [{ modules: { sales: 'agent' } }] }), []);
  assert.ok(!T.suggest(b, { ...o, team: null }).some(t => t.id.startsWith('hide-'))); // الفريق ماحمّلش = مانقترحش إخفاء
  assert.ok(T.suggest(b, o).every(t => T.TIP_ID.test(t.id)));
  const s = setup(); await s.call('own', { action: 'traitTip', id: 'logo', off: true }); assert.deepEqual(s.docs['ws/brands/a'].tipsOff, ['logo']); await s.call('own', { action: 'traitTip', id: 'logo', off: false }); assert.deepEqual(s.docs['ws/brands/a'].tipsOff, []);
});

test('«إدارة البراند» بتظهر لمدير النظام والمالك (قراية) ومالك البراند بس، ومدير البراند العادي لأ', async () => {
  const { modulesFor } = await import('../../src/core/permissions.js');
  const brand = { id: 'a', modules: {} }, sees = m => modulesFor(m, brand).some(x => x.id === 'brandadmin');
  assert.ok(sees({ isAdmin: true }) && sees({ isOwner: true }) && sees({ brands: { a: { manager: true, brandOwner: true } } }));
  assert.ok(!sees({ brands: { a: { manager: true } } }) && !sees({ brands: { b: { manager: true, brandOwner: true } } }) && !sees({ brands: { a: { modules: { sales: 'manager' } } } }));
});

test('إعدادات البراند مابتتكررش في «الإدارة»: كل واحد منها لينك لصفحة موجودة في «إدارة البراند»', async () => {
  const { readFileSync } = await import('node:fs'), read = f => readFileSync(new URL('../../src/modules/' + f, import.meta.url), 'utf8');
  const admin = read('admin.js'), pages = [...read('brandadmin.js').matchAll(/&& \['(\w+)', '|^\s+\['(\w+)', '/gm)].map(m => m[1] || m[2]);
  const links = [...admin.matchAll(/'B', '(\w+)'\]/g)].map(m => m[1]);
  assert.ok(links.length > 10 && links.every(l => pages.includes(l)), links.filter(l => !pages.includes(l)).join());
  assert.ok(!/saveBrand\(b,/.test(admin.replace(/await store\.saveBrand\(\{[^\n]*/g, '')));
});

test('«الإدارة» مافيهاش ربط أو توزيع حسابات لبراند: التطبيقات والمفاتيح بس ولمدير النظام، والتوزيع في «إدارة البراند»', async () => {
  const { readFileSync } = await import('node:fs'), read = f => readFileSync(new URL('../../src/modules/' + f, import.meta.url), 'utf8');
  const nav = read('admin.js').match(/const NAV = \[[\s\S]*?\n\];/)[0], ids = [...nav.matchAll(/\['(\w+)', '/g)].map(m => m[1]);
  assert.deepEqual(['ads', 'social', 'google', 'connstatus'].filter(x => ids.includes(x)), []);
  assert.ok(['apps', 'calls', 'ai', 'plugins'].every(x => ids.includes(x)) && /const KEYS = \['apps', 'calls', 'ai', 'plugins'\]/.test(read('admin.js')));
  assert.ok(!/adAccountSet|action: 'assign'/.test(read('platform-apps.js')) && /adAccountSet/.test(read('brand-shared.js')));
  assert.ok(!/const leads = [^\n]*follower/.test(read('admin.js')), 'متابع الفريق دور جوه البراند');
});
