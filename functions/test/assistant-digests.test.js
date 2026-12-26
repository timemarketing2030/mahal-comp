import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productsDigest, csbotDigest, TOOLS } from '../src/assistant.js';

const now = Date.parse('2026-12-22T12:00:00Z');
const where = (cfg, d) => d.status === 'ready' ? { label: '✅ جاهز للرفع', steps: [] } : { label: '⏳ الوصف (منى)', steps: ['desc'] };
const since = d => d.at;

test('productsDigest: مراحل وواقف ونفد', () => {
  const r = productsDigest({}, [
    { id: 'a', name: 'عود 1', status: 'journey', at: '2026-12-15T00:00:00Z' },
    { id: 'b', name: 'عود 2', status: 'journey', at: '2026-12-21T00:00:00Z' },
    { id: 'c', name: 'دهن', status: 'ready', qty: 0 },
    { id: 'd', name: 'محذوف', deleted: true },
  ], [{ id: 'r1', name: 'طلب', closed: false, at: '2026-12-20T00:00:00Z' }, { id: 'r2', closed: true }], { where, since, now });
  assert.equal(r.products, 3);
  assert.deepEqual(r.byStage[0], { stage: '⏳ الوصف (منى)', count: 2 });
  assert.equal(r.stuckCount, 1);
  assert.equal(r.stuck[0].name, 'عود 1');
  assert.equal(r.stuck[0].days, 7);
  assert.equal(r.openRequests, 1);
  assert.deepEqual(r.outOfStock, ['دهن']);
});

test('csbotDigest: ترتيب ومن غير بيانات العميل', () => {
  const r = csbotDigest([
    { reasonLabel: 'شكوى', priority: 1, status: 'open', createdAt: '2026-12-22T10:00:00Z', summary: 'العميل رقمه 0551234567 وايميله a@b.com' },
    { reasonLabel: 'دفع', priority: 3, status: 'assigned', assigneeName: 'دينا', createdAt: '2026-12-22T08:00:00Z', dueAt: '2026-12-22T09:00:00Z', customerName: 'فلان' },
  ], [{ question: 'فين طلبي؟', count: 2 }, { question: 'فيه شحن مجاني؟', count: 9 }], null, now);
  assert.equal(r.openEscalations, 2);
  assert.equal(r.overdue, 1);
  assert.equal(r.unassigned, 1);
  assert.equal(r.escalations[0].with, 'دينا');
  assert.ok(!JSON.stringify(r).includes('0551234567'));
  assert.ok(!JSON.stringify(r).includes('a@b.com'));
  assert.ok(!JSON.stringify(r).includes('فلان'));
  assert.equal(r.topQuestions[0].times, 9);
});

test('الأدوات الجديدة متسجلة', () => {
  const n = TOOLS.map(t => t.name);
  assert.ok(n.includes('products_status') && n.includes('csbot_status'));
});

import { taskFollowups, morningBrief } from '../src/assistant.js';

test('taskFollowups: النهارده ومتأخرة واللي نزّلها مرة واحدة', () => {
  const today = '2026-12-22';
  const { notes, mark } = taskFollowups([
    { id: '1', assignee: 'a@x', by: 'boss@x', title: 'ت1', due: '2026-12-22' },
    { id: '2', assignee: 'a@x', assigneeName: 'أحمد', by: 'boss@x', title: 'ت2', due: '2026-12-20' },
    { id: '3', assignee: 'a@x', by: 'boss@x', title: 'ت3', due: '2026-12-19', overdueNotified: true },
    { id: '4', assignee: 'a@x', title: 'ت4', due: '2026-12-25' },
    { id: '5', assignee: 'a@x', title: 'ت5', due: '2026-12-01', done: true },
    { id: '6', assignee: 'a@x', title: 'ت6' },
  ], today);
  assert.equal(notes.filter(n => n.to[0] === 'a@x').length, 3);
  assert.match(notes.find(n => n.id === '2' && n.to[0] === 'a@x').title, /متأخرة 2 يوم/);
  assert.deepEqual(notes.filter(n => n.boss).map(n => n.id), ['2']);
  assert.deepEqual(mark, ['2']);
  assert.equal(new Set(notes.map(n => n.key)).size, notes.length);
});

test('morningBrief: كل مدير على قد صلاحيته', () => {
  const brands = [{ id: 'b1' }, { id: 'b2' }];
  const stats = { b1: { name: 'ب1', currency: 'SAR', orders: 5, sales: 1200, escalations: 2, overdueEscalations: 1, stuck: 3 }, b2: { name: 'ب2', currency: 'SAR', orders: 1, sales: 100 } };
  const tasks = [{ id: 't', brandId: 'b1', module: 'sales', assignee: 'z@x', assigneeName: 'زياد', due: '2026-12-20', by: 'q@x' }];
  const owner = morningBrief({ email: 'o@x', isOwner: true }, brands, stats, tasks, '2026-12-22');
  assert.match(owner.body, /ب1: امبارح 5 طلب/); assert.match(owner.body, /ب2/); assert.match(owner.body, /زياد/);
  const salesMgr = morningBrief({ email: 's@x', brands: { b1: { modules: { sales: 'manager' } } } }, brands, stats, tasks, '2026-12-22');
  assert.ok(!/طلب/.test(salesMgr.body)); assert.match(salesMgr.body, /2 تصعيد مفتوح \(1 متأخر\)/); assert.ok(!/ب2/.test(salesMgr.body)); assert.match(salesMgr.body, /مهام متأخرة/);
  assert.equal(morningBrief({ email: 'w@x', brands: { b1: { modules: { sales: 'agent' } } } }, brands, stats, tasks, '2026-12-22'), null);
});

import { geminiKeyShape, testGeminiKey } from '../src/assistant.js';

test('مفتاح Gemini: الشكل القديم والجديد', async () => {
  assert.ok(geminiKeyShape('AIzaSy' + 'a'.repeat(33)));
  assert.ok(geminiKeyShape('AQ.' + 'Ab3_-x'.repeat(9)));
  assert.ok(!geminiKeyShape('AQ. مسافة' + 'a'.repeat(40)));
  assert.ok(!geminiKeyShape('short'));
  const ok = await testGeminiKey('k', async (u, o) => { assert.equal(o.headers['x-goog-api-key'], 'k'); return { ok: true }; });
  assert.deepEqual(ok, { ok: true });
  const bad = await testGeminiKey('k', async () => ({ ok: false, status: 401, json: async () => ({ error: { status: 'UNAUTHENTICATED', message: 'ACCESS_TOKEN_TYPE_UNSUPPORTED' } }) }));
  assert.equal(bad.ok, false); assert.match(bad.error, /ACCESS_TOKEN_TYPE_UNSUPPORTED/);
  await assert.rejects(testGeminiKey('k', async () => ({ ok: false, status: 503, json: async () => ({}) })));
});

import { engineErrorText, isBillingError } from '../src/assistant.js';

test('أخطاء المحرك بالعربي ومن غير النص الخام', () => {
  const raw = 'Your prepayment credits are depleted. Please go to AI Studio';
  assert.ok(isBillingError({ status: 402, message: raw }));
  assert.ok(isBillingError({ status: 429, message: raw }));
  const t = engineErrorText('gemini', { status: 402, message: raw });
  assert.match(t, /رصيد Gemini خلص/); assert.ok(!t.includes('prepayment'));
  assert.match(engineErrorText('gemini', { status: 429, message: 'quota' }), /الحد المجاني/);
  assert.match(engineErrorText('claude', { status: 401 }), /مفتاح Claude/);
  const other = engineErrorText('gemini', { status: 400, message: 'Some English error' });
  assert.ok(!other.includes('English')); assert.match(other, /كود 400/);
});

import { geminiPost } from '../src/assistant.js';

test('Gemini: إعادة محاولة عند 503 ومهلة', async () => {
  let n = 0;
  const f = async () => (++n < 3 ? { ok: false, status: 503, json: async () => ({ error: { message: 'high demand' } }) } : { ok: true, status: 200, json: async () => ({ ok: 1 }) });
  assert.deepEqual(await geminiPost('u', 'k', {}, { fetchImpl: f, wait: async () => {} }), { ok: 1 }); assert.equal(n, 3);
  n = 0; const bad = async () => { n++; return { ok: false, status: 400, json: async () => ({}) }; };
  await assert.rejects(geminiPost('u', 'k', {}, { fetchImpl: bad, wait: async () => {} }), e => e.status === 400); assert.equal(n, 1);
  const slow = (u, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(o.signal.reason)));
  const keep = setTimeout(() => {}, 1000); // مؤقت AbortSignal.timeout مش ماسك الـ event loop
  await assert.rejects(geminiPost('u', 'k', {}, { fetchImpl: slow, timeoutMs: 50 }), e => e.status === 504);
  clearTimeout(keep);
});

import { runTurnGemini, aiOnce, GEMINI_BACKUPS } from '../src/assistant.js';

test('Gemini: لو الموديل الأساسي عليه ضغط بيروح لموديل أخف', async () => {
  const seen = [];
  const f = async url => { seen.push(url); return url.includes('gemini-3.8-flash')
    ? { ok: false, status: 503, json: async () => ({ error: { message: 'high demand' } }) }
    : { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'تمام' }] } }] }) }; };
  const r = await runTurnGemini({ apiKey: 'k', system: 's', contents: [{ role: 'user', parts: [{ text: 'x' }] }], deps: {}, fetchImpl: f, gopts: { wait: async () => {} } });
  assert.equal(r.text, 'تمام'); assert.equal(r.model, GEMINI_BACKUPS[0]);
  const t = await aiOnce({ cfg: { gemini: { apiKey: 'k' } }, system: 's', prompt: 'p', fetchImpl: f });
  assert.equal(t, 'تمام');
  // خطأ الرصيد مابيبدّلش الموديل
  let n = 0; const pay = async () => { n++; return { ok: false, status: 402, json: async () => ({ error: { message: 'prepayment credits are depleted' } }) }; };
  await assert.rejects(runTurnGemini({ apiKey: 'k', system: 's', contents: [], deps: {}, fetchImpl: pay }), e => e.status === 402); assert.equal(n, 1);
});

import { runTurnOpenAI, BACKUP_PROVIDERS } from '../src/assistant.js';

test('المزوّد الاحتياطي (Groq): أدوات ومقترحات ومفتاح', async () => {
  assert.ok(BACKUP_PROVIDERS.groq.keyRe.test('gsk_' + 'a'.repeat(40)));
  assert.ok(!BACKUP_PROVIDERS.groq.keyRe.test('AIza' + 'a'.repeat(40)));
  const calls = [];
  const f = async (url, o) => {
    const b = JSON.parse(o.body); calls.push({ url, b, auth: o.headers.authorization });
    if (calls.length === 1) return { ok: true, json: async () => ({ choices: [{ message: { content: '', tool_calls: [
      { id: 't1', type: 'function', function: { name: 'products_status', arguments: '{"brandId":"x"}' } },
      { id: 't2', type: 'function', function: { name: 'assign_tasks', arguments: '{"tasks":[]}' } }] } }], usage: { prompt_tokens: 10, completion_tokens: 2 } }) };
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'خلاص' } }], usage: { prompt_tokens: 5, completion_tokens: 1 } }) };
  };
  const deps = { runTool: async (n, i) => ({ n, i }), propose: async () => ({ id: 'a1', summary: 'مهمة' }) };
  const r = await runTurnOpenAI({ provider: 'groq', apiKey: 'gsk_x', system: 's', view: [{ role: 'user', text: 'قبل' }, { role: 'assistant', text: 'رد' }], userText: 'سؤال', deps, fetchImpl: f });
  assert.equal(r.text, 'خلاص'); assert.equal(r.proposals.length, 1); assert.deepEqual(r.usage, { input: 15, output: 3 });
  assert.match(calls[0].url, /api\.groq\.com\/openai\/v1\/chat\/completions$/); assert.equal(calls[0].auth, 'Bearer gsk_x');
  assert.equal(calls[0].b.model, 'openai/gpt-oss-120b'); assert.equal(calls[0].b.messages.length, 5); assert.match(calls[0].b.messages[4].content, /المصرية/);
  const tools = calls[1].b.messages.filter(m => m.role === 'tool');
  assert.equal(tools.length, 2); assert.match(tools[1].content, /مستني تأكيد/);
  const bad = async () => ({ ok: false, status: 503, json: async () => ({ error: { message: 'over capacity' } }) });
  await assert.rejects(runTurnOpenAI({ provider: 'groq', apiKey: 'k', system: 's', userText: 'x', deps, fetchImpl: bad }), e => e.status === 503);
});

test('Groq أساسي للخفيف وClaude للتقيل', async () => {
  const { pickEngine } = await import('../src/assistant.js');
  const keys = { backup: 'g', gemini: 'x', claude: 'c' };
  assert.equal(pickEngine({ text: 'الأخبار؟', keys }), 'backup');
  assert.equal(pickEngine({ text: 'الأخبار؟', heavy: true, keys }), 'claude');
  assert.equal(pickEngine({ text: 'الأخبار؟', keys: { gemini: 'x' } }), 'gemini');
  assert.equal(pickEngine({ text: 'الأخبار؟', heavy: true, keys: { backup: 'g' } }), 'backup');
});
