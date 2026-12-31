// المساعد الذكي: الصلاحيات (مين يوجّه لمين)، تجهيز المهام، ملخص الطلبات، والحلقة بموديل وهمي.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as ai from '../src/assistant.js';
import { isLeader, leadsBrand, modulesFor } from '../../src/core/permissions.js';

const owner = { email: 'o@x.com', name: 'المالك', isOwner: true };
const bm = { email: 'bm@x.com', name: 'مدير براند', brands: { a: { manager: true, modules: {} } } };
const salesMgr = { email: 'sm@x.com', name: 'مدير مبيعات', brands: { a: { modules: { sales: 'manager' } } } };
const agent1 = { email: 'ag1@x.com', name: 'سيلز 1', brands: { a: { modules: { sales: 'agent' } } } };
const agent2 = { email: 'ag2@x.com', name: 'سيلز 2', brands: { a: { modules: { sales: 'agent' } }, b: { modules: { sales: 'agent' } } } };
const writer = { email: 'w@x.com', name: 'كاتب', brands: { a: { modules: { content: 'member' } } } };
const otherBrand = { email: 'ob@x.com', name: 'براند تاني', brands: { b: { modules: { ads: 'media_buyer' } } } };
const members = [owner, bm, salesMgr, agent1, agent2, writer, otherBrand];
const brands = [{ id: 'a', name: 'براند أ' }, { id: 'b', name: 'براند ب' }];

test('مين يستخدم المساعد: المالك ومدير البراند ومدير القسم بس', () => {
  assert.ok(ai.canUseAssistant(owner));
  assert.ok(ai.canUseAssistant(bm));
  assert.ok(ai.canUseAssistant(salesMgr));
  assert.ok(!ai.canUseAssistant(agent1));
  assert.ok(!ai.canUseAssistant(null));
  // الواجهة والسيرفر نفس القرار
  for (const m of members) assert.equal(isLeader(m), ai.canUseAssistant(m), m.email);
});

test('التوجيه: مدير القسم لفريق قسمه بس، مدير البراند لكل البراند', () => {
  assert.ok(ai.canDirect(salesMgr, agent1, 'a', 'sales'));
  assert.ok(!ai.canDirect(salesMgr, writer, 'a', 'content'));
  assert.ok(!ai.canDirect(salesMgr, agent1, 'a', null));
  assert.ok(!ai.canDirect(salesMgr, agent2, 'b', 'sales'));
  assert.ok(ai.canDirect(bm, writer, 'a', 'content'));
  assert.ok(ai.canDirect(bm, writer, 'a', null));
  assert.ok(!ai.canDirect(bm, otherBrand, 'b', 'ads'));
  assert.ok(ai.canDirect(owner, otherBrand, 'b', 'ads'));
  assert.deepEqual(ai.directable(salesMgr, members, 'a', 'sales').map(m => m.email), ['ag1@x.com', 'ag2@x.com']);
});

test('القراية: مدير البراند كل الأقسام، مدير القسم قسمه بس', () => {
  assert.ok(ai.canRead(bm, 'a', 'orders'));
  assert.ok(!ai.canRead(bm, 'a', 'accounting')); // الحسابات بدور صريح بس
  assert.ok(ai.canRead({ brands: { a: { manager: true, modules: { accounting: 'viewer' } } } }, 'a', 'accounting'));
  assert.ok(!ai.canRead(bm, 'b', 'orders'));
  assert.ok(ai.canRead(salesMgr, 'a', 'sales'));
  assert.ok(!ai.canRead(salesMgr, 'a', 'accounting'));
});

test('الفريق اللي يشوفه مدير القسم', () => {
  const t = ai.visibleTeam(salesMgr, members).map(m => m.email).sort();
  assert.deepEqual(t, ['ag1@x.com', 'ag2@x.com', 'o@x.com', 'sm@x.com']);
});

test('التنبيهات', () => {
  assert.ok(ai.canNotify(owner, { all: true }, members));
  assert.ok(!ai.canNotify(bm, { all: true }, members));
  assert.ok(ai.canNotify(bm, { brandId: 'a' }, members));
  assert.ok(!ai.canNotify(salesMgr, { brandId: 'a' }, members));
  assert.ok(ai.canNotify(salesMgr, { brandId: 'a', module: 'sales' }, members));
  assert.ok(ai.canNotify(salesMgr, { to: ['ag1@x.com'] }, members));
  assert.ok(!ai.canNotify(salesMgr, { to: ['ag1@x.com', 'w@x.com'] }, members));
  assert.ok(!ai.canNotify(salesMgr, { to: ['nobody@x.com'] }, members));
});

test('تجهيز المهام بيرفض اللي برّه الصلاحية', () => {
  const ok = ai.prepareTasks(salesMgr, members, brands, { tasks: [{ assignee: 'AG1@x.com', title: ' كلّم السلات ', brandId: 'a', module: 'sales', due: '2026-12-21' }] });
  assert.equal(ok[0].assignee, 'ag1@x.com');
  assert.equal(ok[0].title, 'كلّم السلات');
  assert.equal(ok[0].priority, 'normal');
  assert.throws(() => ai.prepareTasks(salesMgr, members, brands, { tasks: [{ assignee: 'w@x.com', title: 'x', brandId: 'a', module: 'content' }] }), /صلاحية/);
  assert.throws(() => ai.prepareTasks(owner, members, brands, { tasks: [{ assignee: 'zz@x.com', title: 'x', brandId: 'a' }] }), /مش في الفريق/);
  // ملاحظة مربوطة بشغل: لازم قسم ومعرّف، والمفتاح واحد للقسم
  const n = ai.prepareTasks(salesMgr, members, brands, { tasks: [{ assignee: 'ag1@x.com', title: 'راجع العميل ده', brandId: 'a', module: 'sales', ref: { id: 'C_12', label: 'عميل 12' } }] });
  assert.deepEqual(n[0].ref, { id: 'C_12', label: 'عميل 12', key: 'a/sales/C_12' });
  assert.throws(() => ai.prepareTasks(owner, members, brands, { tasks: [{ assignee: 'ag1@x.com', title: 'x', brandId: 'a', ref: { id: 'C_12' } }] }), /تتربط/);
  assert.throws(() => ai.prepareTasks(owner, members, brands, { tasks: [{ assignee: 'ag1@x.com', title: 'x', brandId: 'a', module: 'sales', ref: { id: 'a/b' } }] }), /تتربط/);
  const ts = [{ assignee: 'ag1@x.com', by: 'o@x.com' }, { assignee: 'zz@x.com', by: 'o@x.com' }];
  assert.equal(ai.notesFor(salesMgr, 'a', 'sales', ts).length, 2);
  assert.equal(ai.notesFor({ email: 'ag1@x.com', brands: { a: { modules: { sales: 'editor' } } } }, 'a', 'sales', ts).length, 1);
  assert.throws(() => ai.prepareTasks(owner, members, brands, { tasks: [{ assignee: 'w@x.com', title: 'x', brandId: 'a', due: 'بكرة' }] }), /YYYY/);
});

test('ملخص الطلبات بيشيل الملغي ويجمع', () => {
  const d = ai.ordersDigest([
    { status: 'completed', total: 100, channel: 'salla', createdAt: '2026-12-19T22:30:00Z', items: [{ name: 'عود', qty: 2, total: 100 }], customer: { city: 'الرياض' }, coupons: ['X10'] },
    { status: 'new', total: 50, channel: 'woo', createdAt: '2026-12-20T10:00:00Z', items: [{ name: 'بخور', qty: 1, total: 50 }] },
    { status: 'cancelled', total: 999, channel: 'salla', createdAt: '2026-12-20T10:00:00Z' },
  ]);
  assert.equal(d.orders, 2);
  assert.equal(d.sales, 150);
  assert.equal(d.byStatus.cancelled, 1);
  assert.deepEqual(d.byDay['2026-12-20'], { orders: 2, sales: 150 }); // 22:30 UTC = بعد نص الليل في الرياض
  assert.equal(d.topProducts['عود'].qty, 2);
});

test('الحلقة: أداة قراية بتتنفذ، وأداة كتابة بتتحول مقترح من غير تنفيذ', async () => {
  const script = [
    { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'team', input: {} }], usage: { input_tokens: 10, output_tokens: 5 } },
    { stop_reason: 'tool_use', content: [{ type: 'text', text: 'هنزّل المهام' }, { type: 'tool_use', id: 't2', name: 'assign_tasks', input: { tasks: [] } }], usage: { input_tokens: 10, output_tokens: 5 } },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'اضغط نفّذ' }], usage: { input_tokens: 10, output_tokens: 5 } },
  ];
  const sent = [];
  const client = { beta: { messages: { create: async p => { sent.push(structuredClone(p)); return script.shift(); } } } };
  const ran = [];
  const deps = { runTool: async n => { ran.push(n); return [{ email: 'a' }]; }, propose: async () => ({ id: 'p1', summary: 'مهمة' }) };
  const messages = [{ role: 'user', content: 'وزّع' }];
  const r = await ai.runTurn({ client, system: 's', messages, deps });
  assert.deepEqual(ran, ['team']);
  assert.equal(r.proposals.length, 1);
  assert.equal(r.text, 'هنزّل المهام\n\nاضغط نفّذ');
  assert.equal(r.usage.input, 30);
  assert.equal(sent[0].model, ai.DEFAULT_MODEL);
  assert.deepEqual(sent[0].thinking, { type: 'adaptive' });
  // الرسايل بتتضاف زي ما هي (من غير تعديل)
  assert.equal(messages.length, 6);
  assert.match(messages[4].content[0].content, /مستني تأكيد/);
});

test('خطأ الأداة بيرجع للموديل is_error', async () => {
  const script = [
    { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 't1', name: 'orders_summary', input: {} }], usage: {} },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'مالكش صلاحية' }], usage: {} },
  ];
  const client = { beta: { messages: { create: async () => script.shift() } } };
  const messages = [{ role: 'user', content: 'x' }];
  await ai.runTurn({ client, system: 's', messages, deps: { runTool: async () => { throw new Error('مالكش صلاحية'); }, propose: async () => ({}) } });
  assert.equal(messages[2].content[0].is_error, true);
});

test('اختيار المحرك: Gemini للخفيف وClaude للتقيل، ولو مفتاح ناقص يروح للتاني', () => {
  const keys = { claude: 'k', gemini: 'g' };
  assert.equal(ai.pickEngine({ text: 'مبيعات النهارده كام؟', keys }), 'gemini');
  assert.equal(ai.pickEngine({ text: 'وزّع السلات على الفريق', keys }), 'claude');
  assert.equal(ai.pickEngine({ text: 'حلل الإعلانات', keys }), 'claude');
  assert.equal(ai.pickEngine({ text: 'سؤال', heavy: true, keys }), 'claude');
  assert.equal(ai.pickEngine({ text: 'سؤال', keys, defaultEngine: 'claude' }), 'claude');
  assert.equal(ai.pickEngine({ text: 'وزّع', keys: { gemini: 'g' } }), 'gemini');
  assert.equal(ai.pickEngine({ text: 'سؤال', keys: { claude: 'k' } }), 'claude');
  assert.equal(ai.pickEngine({ text: 'سؤال', keys: {} }), null);
});

test('الجسر بين المحركين: الرسايل اللي فاتت بتتضاف نص من غير ما يتعدّل القديم', () => {
  const view = [{ role: 'user', text: 'أ' }, { role: 'assistant', text: 'ب' }, { role: 'user', text: 'ج' }, { role: 'assistant', text: 'د' }];
  const claude = [{ role: 'user', content: [{ type: 'text', text: 'أ' }] }, { role: 'assistant', content: [{ type: 'thinking', signature: 'x' }, { type: 'text', text: 'ب' }] }];
  const before = JSON.stringify(claude);
  ai.pushText(ai.bridgeClaude(claude, view, 2), 'user', 'هـ');
  assert.equal(JSON.stringify(claude.slice(0, 2)), before);
  assert.deepEqual(claude.slice(2).map(m => m.role), ['user', 'assistant', 'user']);
  const g = ai.bridgeGemini([], [...view, { role: 'user', text: 'هـ' }], 0);
  assert.deepEqual(g.map(c => c.role), ['user', 'model', 'user', 'model', 'user']);
});

test('أدوات Gemini من غير additionalProperties وكلها موجودة', () => {
  const decl = ai.GEMINI_TOOLS[0].functionDeclarations;
  assert.equal(decl.length, ai.TOOLS.length);
  assert.ok(!JSON.stringify(decl).includes('additionalProperties'));
  assert.ok(!decl.find(d => d.name === 'list_brands').parameters);
});

test('تعليمات الإدارة بتدخل في رسالة النظام', () => {
  const s = ai.systemPrompt({ me: owner, brands, today: '2026-12-20', modules: 'x', rules: 'رد في نقط' });
  assert.match(s, /تعليمات الإدارة[\s\S]*رد في نقط/);
  assert.doesNotMatch(ai.systemPrompt({ me: owner, brands, today: '2026-12-20', modules: 'x' }), /تعليمات الإدارة/);
});

test('حلقة Gemini: نتايج الأدوات بترجع functionResponse، والرد بيتحفظ زي ما هو', async () => {
  const replies = [
    { candidates: [{ content: { role: 'model', parts: [{ functionCall: { name: 'team', args: {} }, thoughtSignature: 'sig1' }] } }], usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2 } },
    { candidates: [{ content: { role: 'model', parts: [{ text: 'تمام', thought: false }, { functionCall: { name: 'send_notification', args: { title: 'x', all: true } } }] } }] },
    { candidates: [{ content: { role: 'model', parts: [{ text: 'دوس نفّذ' }] } }] },
  ];
  const bodies = [];
  const fetchImpl = async (url, o) => { bodies.push(JSON.parse(o.body)); assert.equal(o.headers['x-goog-api-key'], 'g'); return { ok: true, json: async () => replies.shift() }; };
  const contents = [{ role: 'user', parts: [{ text: 'ابعت للكل' }] }];
  const r = await ai.runTurnGemini({ apiKey: 'g', system: 's', contents, fetchImpl,
    deps: { runTool: async () => [{ email: 'a' }], propose: async () => ({ id: 'p1', summary: 'تنبيه' }) } });
  assert.equal(r.text, 'تمام\n\nدوس نفّذ');
  assert.equal(r.proposals.length, 1);
  assert.equal(contents[1].parts[0].thoughtSignature, 'sig1');
  assert.deepEqual(contents[2].parts[0].functionResponse, { name: 'team', response: { result: [{ email: 'a' }] } });
  assert.match(contents[4].parts[0].functionResponse.response.result, /مستني تأكيد/);
  assert.equal(bodies[0].systemInstruction.parts[0].text, 's');
});

test('خطأ Gemini بيطلع برقمه (عشان التحويل لـ Claude)', async () => {
  const fetchImpl = async () => ({ ok: false, status: 429, json: async () => ({ error: { message: 'quota' } }) });
  await assert.rejects(ai.runTurnGemini({ apiKey: 'g', system: 's', contents: [], fetchImpl, deps: {} }), e => e.status === 429);
});

test('مهمة عامة من غير براند: للمالك ومدير النظام بس', () => {
  const boss = { email: 'o@x', isOwner: true }, mgr = { email: 'm@x', brands: { b1: { manager: true } } }, w = { email: 'w@x', brands: { b1: { modules: { orders: 'viewer' } } } };
  const brands = [{ id: 'b1', name: 'B1' }];
  const [t] = ai.prepareTasks(boss, [boss, mgr, w], brands, { tasks: [{ assignee: 'w@x', title: 'x', module: 'orders' }] });
  assert.equal(t.brandId, null); assert.equal(t.module, null);
  assert.throws(() => ai.prepareTasks(mgr, [boss, mgr, w], brands, { tasks: [{ assignee: 'w@x', title: 'x' }] }), /اختار البراند/);
  assert.equal(ai.prepareTasks(mgr, [boss, mgr, w], brands, { tasks: [{ assignee: 'w@x', title: 'x', brandId: 'b1' }] })[0].brandId, 'b1');
});

test('المالك مايتوجّهلوش مهام، ومدير البراند بياخد مهام من المدير بس', () => {
  const owner = { email: 'o@x', isOwner: true }, admin = { email: 'a@x', isAdmin: true };
  const bm = { email: 'bm@x', brands: { b1: { manager: true } } }, mm = { email: 'mm@x', brands: { b1: { modules: { orders: 'manager' } } } };
  const brands = [{ id: 'b1', name: 'B1' }];
  assert.equal(ai.canDirect(admin, owner, 'b1', null), false);
  assert.equal(ai.canDirect(bm, owner, 'b1', null), false);
  assert.throws(() => ai.prepareTasks(admin, [owner, admin, bm, mm], brands, { tasks: [{ assignee: 'o@x', title: 'x', brandId: 'b1' }] }));
  const bm2 = { email: 'bm2@x', brands: { b1: { manager: true } } };
  assert.equal(ai.prepareTasks(admin, [owner, admin, bm, mm], brands, { tasks: [{ assignee: 'bm@x', title: 'x', brandId: 'b1' }] }).length, 1);
  assert.throws(() => ai.prepareTasks(bm2, [owner, admin, bm, bm2], brands, { tasks: [{ assignee: 'bm@x', title: 'x', brandId: 'b1' }] }), /تذكير/);
  assert.equal(ai.prepareTasks(admin, [owner, admin, bm, mm], brands, { tasks: [{ assignee: 'mm@x', title: 'x', brandId: 'b1' }] }).length, 1);
});

test('اللي مالوش دور في البراند مايتوجّهلوش فيه حتى من المدير', () => {
  const admin = { email: 'a@x', isAdmin: true }, w = { email: 'w@x', brands: { b1: { modules: { orders: 'viewer' } } } };
  assert.equal(ai.canDirect(admin, w, 'b1', 'orders'), true);
  assert.equal(ai.canDirect(admin, w, 'b2', null), false);
  assert.equal(ai.canDirect(admin, w, 'b1', 'content'), false);
  assert.equal(ai.canDirect(admin, { email: 'a2@x', isAdmin: true }, 'b1', null), false);
});

test('متابع الفريق: يشوف مهام فريق براندُه ويفكّرهم بس، والحسابات والبراند التاني برّه', async () => {
  const ai = await import('../src/assistant.js');
  const f = { email: 'f@x', brands: { a: { follower: true, modules: { products: 'viewer' } }, b: { modules: { sales: 'agent' } } } };
  assert.equal(ai.followsBrand(f, 'a'), true);
  assert.equal(ai.followsBrand(f, 'b'), false);
  assert.equal(ai.seesTeamTasks(f, 'a', 'content'), true);
  assert.equal(ai.seesTeamTasks(f, 'a', null), true);
  assert.equal(ai.seesTeamTasks(f, 'a', 'accounting'), false);
  assert.equal(ai.seesTeamTasks(f, 'b', 'sales'), false);
  assert.equal(ai.seesTeamTasks(f, null, null), false);
  // مش قائد: مايستخدمش المساعد، مايعتمدش، ومايوجّهش مهام
  assert.equal(ai.canUseAssistant(f), false);
  assert.equal(ai.seesAllNotes(f, 'a', 'content'), false);
  assert.equal(ai.canDirect(f, { email: 't@x', brands: { a: { modules: { content: 'member' } } } }, 'a', 'content'), false);
});

test('مراحل المهمة: بتتنضف، وصاحب المهمة بس بيعلّمها، ومدير البراند بياخد مهمة من مدير النظام بس', () => {
  const boss = { email: 'b@x', isAdmin: true }, mgr = { email: 'm@x', name: 'مدير', brands: { a: { manager: true, modules: { ads: 'manager' } } } }, w = { email: 'w@x', brands: { a: { modules: { ads: 'manager' } } } };
  const B = [{ id: 'a', name: 'أ' }], mk = me => ai.prepareTasks(me, [boss, mgr, w], B, { tasks: [{ assignee: 'm@x', title: 'نقل', brandId: 'a', module: 'ads', steps: ['تغليف', ' ', { text: 'تحميل' }] }] })[0];
  const t = mk(boss);
  assert.deepEqual(t.steps, [{ id: 's1', text: 'تغليف', done: null }, { id: 's2', text: 'تحميل', done: null }]);
  assert.throws(() => mk(w), /تذكير/);
  assert.equal(ai.markStep(t, 'm@x', 's1', true, 'T')[0].done, 'T');
  assert.equal(ai.markStep({ ...t, steps: ai.markStep(t, 'm@x', 's1', true, 'T') }, 'm@x', 's1', false)[0].done, null);
  assert.throws(() => ai.markStep(t, 'b@x', 's1', true), /مش موجودة/);
  assert.throws(() => ai.markStep({ ...t, done: true }, 'm@x', 's1', true), /اتقفلت/);
});
test('كذا مهمة لنفس الشخص = تنبيه واحد', () => {
  const l = ai.newTaskNotices([{ assignee: 'm@x', title: 'أ', brandId: 'a' }, { assignee: 'm@x', title: 'ب', brandId: 'a', due: '2026-12-26' }, { assignee: 'w@x', title: 'ج', brandId: 'a', steps: [{ text: 'تغليف' }] }], ['1', '2', '3'], 'إسلام');
  assert.equal(l.length, 2); assert.equal(l[0].title, '📋 2 مهام جديدة من إسلام'); assert.match(l[0].body, /• ب \(لحد 2026-12-26\)/); assert.equal(l[1].body, '1. تغليف');
});
test('المهام الفرعية: صاحب المهمة أو اللي نزّلها يضيف، وكل واحد يشيل اللي ضافه بس', () => {
  const t = { assignee: 'm@x', by: 'b@x', steps: [{ id: 's1', text: 'أ', done: null }, { id: 's3', text: 'ب', done: null }] };
  const l = ai.addStep(t, 'm@x', ' ج '); assert.deepEqual(l[2], { id: 's4', text: 'ج', done: null, by: 'm@x' });
  assert.equal(ai.addStep({ ...t, steps: undefined }, 'b@x', 'أ')[0].id, 's1');
  assert.throws(() => ai.addStep(t, 'z@x', 'أ'), /مش موجودة/); assert.throws(() => ai.addStep(t, 'm@x', ' '), /اكتب/);
  assert.throws(() => ai.addStep({ ...t, done: true }, 'm@x', 'أ'), /اتقفلت/);
  assert.equal(ai.dropStep({ ...t, steps: l }, 'm@x', 's4').length, 2);
  assert.throws(() => ai.dropStep({ ...t, steps: l }, 'm@x', 's1'), /اللي إنت ضفته/);
  assert.equal(ai.dropStep({ ...t, steps: l }, 'b@x', 's4').length, 2); // اللي نزّلها يعدّل في كل مهامها الفرعية
});

test('مهام الفريق جوه البراند: لمدير البراند ومدير قسم مفعّل فيه بس، والموظف والمتابع لأ', () => {
  const b = { id: 'b1', modules: { ads: { enabled: true }, seo: { enabled: false } } }, b2 = { id: 'b2', modules: { ads: { enabled: true } } };
  const on = (brands, x = {}) => ({ email: 'a@x.test', brands, ...x }), has = (m, br) => modulesFor(m, br).some(x => x.id === 'brandtasks');
  const mgr = on({ b1: { manager: true, focus: ['ads'], modules: {} }, b2: { modules: { ads: 'media_buyer' } } });
  assert.ok(leadsBrand(mgr, b) && has(mgr, b)); // حتى لو بيركّز على أقسام معيّنة
  assert.ok(!leadsBrand(mgr, b2) && !has(mgr, b2)); // مدير في براند وموظف في التاني
  assert.ok(has(on({ b1: { modules: { ads: 'manager' } } }), b));
  assert.ok(!has(on({ b1: { modules: { seo: 'manager' } } }), b)); // قسم مقفول في البراند
  assert.ok(!has(on({ b1: { modules: { ads: 'media_buyer' } } }), b));
  assert.ok(!has(on({ b1: { follower: true, modules: { ads: 'viewer' } } }), b));
  assert.ok(has(on({}, { isAdmin: true }), b));
});

test('اختيارات الأمين العام: كل اختيار مقفول بيقفل حاجته بس، والمتابعة ثابتة', () => {
  const sec = off => ({ email: 's@d', brands: { a: { secretary: true, ...(off ? { secretaryOff: off } : {}) } } });
  const staff = { email: 'x@d', brands: { a: { modules: { sales: 'agent' } } } }, mgr = { email: 'm@d', brands: { a: { manager: true } } };
  assert.ok(ai.canDirect(sec(), staff, 'a', null) && ai.canDirect(sec(), mgr, 'a', null) && ai.canJudgeTask(sec(), 'a', 'sales'));
  assert.ok(!ai.canDirect(sec(['assign']), staff, 'a', null) && !ai.canDirect(sec(['assign']), mgr, 'a', null));
  assert.ok(ai.canJudgeTask(sec(['assign']), 'a', 'sales') && ai.seesTeamTasks(sec(['assign', 'judge', 'managers']), 'a', 'sales'));
  assert.ok(ai.canDirect(sec(['managers']), staff, 'a', null) && !ai.canDirect(sec(['managers']), mgr, 'a', null));
  assert.ok(!ai.canJudgeTask(sec(['judge']), 'a', 'sales') && ai.canDirect(sec(['judge']), staff, 'a', null));
  assert.ok(!ai.canJudgeTask(sec(), 'a', 'accounting') && ai.canJudgeTask(mgr, 'a', 'sales') && !ai.canJudgeTask(staff, 'a', 'sales'));
});

test('الأمين العام: ينزّل ويتابع ويعتمد لكل فريق برانده ومديره، من غير الحسابات ولا براند تاني', () => {
  const g = { email: 'gs@x.com', brands: { a: { secretary: true, modules: {} }, b: { modules: { sales: 'agent' } } } };
  const tm = l => ai.prepareTasks(g, [...members, g], brands, { tasks: l });
  assert.ok(ai.canUseAssistant(g) && isLeader(g) && leadsBrand(g, { id: 'a', modules: {} }) && !leadsBrand(g, { id: 'b', modules: {} }));
  assert.equal(tm([{ assignee: 'bm@x.com', brandId: 'a', title: 'راجع الخطة' }])[0].assignee, 'bm@x.com'); // مهمة لمدير البراند نفسه
  assert.throws(() => tm([{ assignee: 'ob@x.com', brandId: 'b', title: 'x' }]));
  assert.throws(() => tm([{ assignee: 'w@x.com', title: 'عامة' }]));
  assert.ok(ai.seesAllNotes(g, 'a', 'content') && ai.seesTeamTasks(g, 'a', null));
  assert.ok(!ai.seesAllNotes(g, 'a', 'accounting') && !ai.seesTeamTasks(g, 'b', 'sales') && !ai.seesTeamTasks(g, null, null));
  assert.ok(!ai.canRead(g, 'a', 'products')); // المتابعة مابتفتحش بيانات قسم مالوش دور فيه
  const nav = m => modulesFor(m, { id: 'a', modules: {} }), has = (m, id) => nav(m).some(x => x.id === id && !x.unlisted);
  assert.ok(has(g, 'secretary') && !has(g, 'follow') && has({ isAdmin: true }, 'secretary'));
  assert.ok(!has(bm, 'secretary') && has(bm, 'follow') && !has(owner, 'secretary'));
});

test('متابع الفريق: مهام اللي فوقه (مدير البراند والأمين العام ومدير النظام) مش عنده، والقادة زي ما هم', async () => {
  const ai = await import('../src/assistant.js');
  const f = { email: 'f@x', brands: { a: { follower: true } } };
  const team = [{ email: 'w@x', brands: { a: { modules: { content: 'agent' } } } }, { email: 'm@x', brands: { a: { manager: true }, b: {} } }, { email: 's@x', brands: { a: { secretary: true } } },
    { email: 'adm@x', isAdmin: true }, { email: 'o@x', brands: { a: { modules: {} }, b: { manager: true } } }];
  const t = (assignee, brandId = 'a', module = null) => ({ assignee, brandId, module });
  assert.ok(ai.needsMembers(f) && !ai.needsMembers({ brands: { a: { manager: true } } }));
  assert.ok(ai.seesTask(f, t('w@x'), team));
  for (const e of ['m@x', 's@x', 'adm@x']) assert.ok(!ai.seesTask(f, t(e), team), e);
  assert.ok(ai.seesTask(f, t('o@x'), team)); // مدير براند تاني، بس عضو عادي في ده
  assert.ok(!ai.seesTask(f, t('w@x', 'a', 'accounting'), team) && !ai.seesTask(f, t('w@x', 'b'), team) && !ai.seesTask(f, null, team));
  for (const me of [{ isAdmin: true }, { brands: { a: { manager: true } } }, { brands: { a: { secretary: true } } }, { brands: { a: { follower: true, manager: true } } }]) assert.ok(ai.seesTask(me, t('m@x'), team));
});
