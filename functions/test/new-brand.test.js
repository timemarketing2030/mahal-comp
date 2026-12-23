// براند جديد لازم يشتغل من أول يوم بالأدوار بس: من غير بيانات منقولة ولا أسماء ناس ولا أرقام متجر تاني.
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { run, apply, COLS, STAGES, stageMoves } from '../src/studio/engine.js';
import { teamPlan, specsOf, merge, SPECS } from '../src/studio/team.js';
import { statusBook } from '../src/sales-sync.js';
import { cartTpls, fillBrand, CART_TPL, DEF_TPL, SAT_TPL, REMIND_TPL } from '../../src/modules/sales/templates.js';
import { colOf } from '../../src/modules/content/plan-model.js';

const mem = (email, content, extra = {}) => ({ email, name: email.split('@')[0], brands: { nb: { modules: content ? { content } : {}, ...extra } } });
const people = [{ email: 'admin@x.test', name: 'admin', isAdmin: true }, { email: 'owner@x.test', name: 'owner', isOwner: true },
  mem('boss@x.test', 'manager'), mem('ok@x.test', 'approver'), mem('all@x.test', 'member'), mem('see@x.test', 'viewer'), mem('none@x.test', null),
  mem('pen@x.test', 'member', { studio: ['writer', 'nonsense'] }), mem('bm@x.test', null, { manager: true })];
const rolesIn = (rows, e) => rows.find(r => r.id === 'team__' + e)?.v[2];

test('استوديو براند جديد: الفريق بيتعمل من أدوار المنصة، والتخصص المحدد بيغلب', () => {
  const rows = teamPlan([], people, 'nb', COLS);
  assert.ok(rows.some(r => r.id === 'ideas__#head')); assert.ok(rows.some(r => r.id === 'team__#head'));
  assert.equal(rolesIn(rows, 'none@x.test'), undefined);
  assert.equal(rolesIn(rows, 'pen@x.test'), 'writer'); assert.equal(rolesIn(rows, 'see@x.test'), 'viewer'); assert.equal(rolesIn(rows, 'owner@x.test'), 'owner');
  for (const e of ['boss@x.test', 'bm@x.test']) assert.match(rolesIn(rows, e), /admin/);
  assert.deepEqual(teamPlan(rows, people, 'nb', COLS), []); // مفيش كتابة من غير تغيير
  assert.equal(specsOf({ ...people[2], disabled: true }, 'nb'), null);
  const mb = mem('ads@x.test', 'member'); mb.brands.nb.modules.ads = 'media_buyer'; assert.ok(specsOf(mb, 'nb').includes('ads'));
  const covered = new Set([...rows].filter(r => r.p).flatMap(r => r.v[2].split(','))); // كل مرحلة ليها حد
  for (const [k, s] of Object.entries(STAGES)) if (s.role) assert.ok(covered.has(s.role) || covered.has('admin'), k);
  for (const l of rows.filter(r => r.p).map(r => r.v[2])) for (const x of l.split(',')) assert.ok(SPECS.includes(x) || x === 'viewer');
});

test('استوديو براند جديد: فكرة من أولها للنشر، وصاحب المرحلة بيوصله إشعار', () => {
  let docs = teamPlan([], people, 'nb', COLS);
  const val = (k, i = 0) => docs.filter(d => d.s === 'الأفكار' && d.o > 1)[i].v[COLS.indexOf(k)];
  const go = (action, payload, email) => { const r = run(docs, action, payload, email); assert.equal(r.ok, true, `${action}: ${r.error}`); const mv = stageMoves(docs, r.changes, email); docs = apply(docs, r.changes); return mv; };
  const mv = go('addIdea', { kind: 'فكرة', summary: 'أول فكرة', how_to_apply: 'كده', source_platform: 'تيك توك' }, 'all@x.test');
  assert.ok(mv[0].to.includes('ok@x.test') && mv[0].to.includes('boss@x.test'));
  const id = val('id');
  assert.ok(go('decide', { id, decision: 'approve', content_type: 'بوست', needs_shoot: 'لا', final_idea: 'ن', product: 'بدون', publish_date: '2027-01-20' }, 'ok@x.test')[0].to.includes('pen@x.test'));
  assert.equal(val('stage'), 'brief');
  assert.equal(run(docs, 'list', {}, 'see@x.test').ok, true); assert.equal(run(docs, 'list', {}, 'none@x.test').ok, false);
  assert.equal(run(docs, 'campCreate', { name: 'حملة', due: '2027-01-20' }, 'boss@x.test').ok, true);
  assert.equal(run(docs, 'planUpload', { month: '2027-01', rows: [{ date: '2027-01-02', type: 'بوست', idea: 'س', caption: 'ك', product: '', shoot: 'لا' }] }, 'pen@x.test').ok, true);
});

test('الفريق المنقول من نظام قديم مابيتغيرش إلا لما الإدارة تحدد تخصص', () => {
  const old = [{ id: 'ideas__#head', s: 'الأفكار', o: 1, v: COLS }, { id: 'team__#head', s: 'الفريق', o: 1, v: ['email'] },
    { id: 'team__all@x.test', s: 'الفريق', o: 2, v: ['all@x.test', 'اسم قديم', 'designer', 'نعم', 'design', 'مصمم'], u: 3 },
    { id: 'team__gone@x.test', s: 'الفريق', o: 3, v: ['gone@x.test', 'حد', 'writer', 'نعم', '', ''], u: 1 }];
  const plan = teamPlan(old, people, 'nb', COLS);
  assert.ok(!plan.some(p => ['team__all@x.test', 'team__gone@x.test', 'team__admin@x.test', 'team__owner@x.test'].includes(p.id)));
  const set = teamPlan(old, [mem('all@x.test', 'member', { studio: ['writer', 'tags'] })], 'nb', COLS);
  assert.equal(set.length, 1); assert.deepEqual(set[0].v.slice(2), ['writer,tags', 'نعم', 'design', 'مصمم']); assert.equal(set[0].u, 4);
  // اللي اتشال دوره بيتوقف، واللي رجع بيرجع
  let rows = merge([], teamPlan([], [mem('a@x.test', 'member')], 'nb', COLS));
  rows = merge(rows, teamPlan(rows, [mem('a@x.test', null)], 'nb', COLS)); assert.equal(rows.find(r => r.id === 'team__a@x.test').v[3], 'لا');
  assert.equal(run(rows, 'list', {}, 'a@x.test').ok, false);
  rows = merge(rows, teamPlan(rows, [mem('a@x.test', 'approver')], 'nb', COLS)); assert.deepEqual(rows.find(r => r.id === 'team__a@x.test').v.slice(2, 4), ['approver,reviewer', 'نعم']);
  assert.equal(teamPlan(rows, [], 'nb', COLS)[0].v[3], 'لا');
});

test('سحب سلة: أرقام الحالات من المتجر نفسه، وحالة طلبات المنصات من قواعد البراند', () => {
  const list = [['deleted', 1], ['payment_pending', 2], ['completed', 5], ['completed', 9], ['delivering', 6], ['delivered', 7], ['shipped', 8], ['canceled', 3], ['restored', 4]].map(([slug, id]) => ({ slug, id }));
  const B = statusBook(list, { mirrorStatusId: '9', mirrorPrice: 'one' });
  assert.deepEqual(B.delivered, [7]); assert.deepEqual(B.shipping, [5, 6, 8]);
  const o = (slug, id, amount = 100, extra = {}) => ({ status: { slug, customized: { id } }, total: { amount }, items: [{ name: 'منتج' }], ...extra });
  assert.equal(B.skip(o('completed', 5)), false); assert.equal(B.skip(o('completed', 9)), true); assert.equal(B.skip(o('delivered', 7, 1.15)), true);
  for (const [s, i] of [['canceled', 3], ['restored', 4], ['payment_pending', 2], [undefined, 3]]) assert.equal(B.skip(o(s, i)), true, String(s));
  assert.equal(B.isDelivered(o(undefined, 7)), true); assert.equal(B.isCanceled(o('canceled', 3)), true);
  assert.equal(statusBook(list, { mirrorPrice: 'real' }).skip(o('delivered', 7, 1)), false);
});

test('رسايل العملاء: كلام البراند من إعداداته، ومفيش خانة فاضية بتوصل للعميل', () => {
  const nb = { name: 'خطوة', modules: { sales: {} } }, full = { name: 'خطوة', modules: { sales: { goods: 'الأحذية', installments: 'تابي' } } };
  assert.equal(cartTpls(nb).length, CART_TPL.length - 1); assert.equal(cartTpls(full).length, CART_TPL.length);
  for (const b of [nb, full]) for (const t of [...DEF_TPL, ...cartTpls(b), ...SAT_TPL, ...REMIND_TPL]) {
    const x = fillBrand(t.t, b); assert.ok(!/\{(البراند|النشاط|التقسيط)\}/.test(x), x); assert.ok(!/عطر|عطور|بخور|العود|مسك|ريحة|تمارا/.test(x), x); }
});

test('شيت الخطة القديم اللي فيه اسم المراجع لسه بيتقري', () => {
  assert.equal(colOf('مراجعة فلانة للكابشن'), 'fixed'); assert.equal(colOf('مراجعة الكابشن'), 'fixed'); assert.equal(colOf('الكابشن'), 'caption');
});

// أسماء البراندات مسموحة في الأنظمة القديمة المربوطة لحد ما تتقفل، وفي البيانات التجريبية بس
test('مفيش اسم براند أو رقم متجر في كود النواة', () => {
  // fileURLToPath: على ويندوز pathname بيرجّع «/E:/…» والمسار بيطلع غلط
  const root = fileURLToPath(new URL('../../', import.meta.url)).replaceAll('\\', '/'), skip = /\/(demo|node_modules)\/|core\/(remote|store|config|ui)\.js$|functions\/src\/(sso|sync|index|seo|origins|hooks|backup)[\w-]*\.js$/;
  const walk = d => readdirSync(d).flatMap(f => { const p = d + '/' + f; return statSync(p).isDirectory() ? walk(p) : /\.(js|cjs)$/.test(p) ? [p] : []; });
  const bad = [...walk(root + 'src'), ...walk(root + 'functions/src')].filter(p => !skip.test(p)).flatMap(p => readFileSync(p, 'utf8').split('\n')
    .map((l, i) => [l.replace(/ajdad-products/g, ''), i + 1]).filter(([l]) => /أرض الأجداد|بائع أجداد|بروق|broaq|\bajdad\b|أصيل|2135451995|338109418|315475947/i.test(l)).map(([, i]) => `${p.replace(root, '')}:${i}`));
  assert.deepEqual(bad, []);
});
