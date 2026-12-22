// الربط المباشر بموصّل المساعد: OAuth وMCP وتحويل أدوات رفد — بسيرفر وهمي بالكامل
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as mcp from '../src/csbot-mcp.js';
import * as rafd from '../src/csbot-rafd.js';
import { cleanPush } from '../src/csbot.js';

const res = (status, body, headers = {}) => ({ ok: status < 400, status, headers: { get: k => headers[k.toLowerCase()] ?? null }, text: async () => typeof body === 'string' ? body : JSON.stringify(body) });
const B = 'https://bot.example';

function fakeServer() {
  const seen = [];
  const f = async (url, init = {}) => {
    seen.push({ url, init });
    if (url === `${B}/.well-known/oauth-protected-resource`) return res(200, { authorization_servers: [B], resource: `${B}/mcp`, scopes_supported: ['x:read', 'x:full'] });
    if (url === `${B}/.well-known/oauth-authorization-server`) return res(200, { authorization_endpoint: `${B}/authorize`, token_endpoint: `${B}/token`, registration_endpoint: `${B}/register`, scopes_supported: ['x:read', 'x:full', 'offline_access'] });
    if (url === `${B}/register`) return res(201, { client_id: 'cid1' });
    if (url === `${B}/token`) { const p = new URLSearchParams(init.body); return res(200, { access_token: 'at-' + p.get('grant_type'), refresh_token: p.get('grant_type') === 'authorization_code' ? 'rt1' : undefined, expires_in: 3600 }); }
    if (url === `${B}/mcp`) {
      const m = JSON.parse(init.body);
      if (init.headers.authorization !== 'Bearer tok') return res(401, '');
      if (m.method === 'initialize') return res(200, { jsonrpc: '2.0', id: m.id, result: { protocolVersion: '2025-06-18' } }, { 'mcp-session-id': 's1' });
      if (m.method === 'notifications/initialized') return res(202, '');
      if (m.method === 'tools/call') {
        assert.equal(init.headers['mcp-session-id'], 's1');
        const payload = { tool: m.params.name, args: m.params.arguments };
        return res(200, `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: JSON.stringify(payload) }] } })}\n\n`, { 'content-type': 'text/event-stream' });
      }
    }
    return res(404, 'nope');
  };
  return { f, seen };
}

test('اكتشاف بيانات الدخول وتسجيل البرنامج ولينك الموافقة', async () => {
  const { f } = fakeServer();
  const meta = await mcp.discover(`${B}/mcp`, f);
  assert.equal(meta.token_endpoint, `${B}/token`);
  assert.equal(await mcp.register(meta, 'https://cb/x', f), 'cid1');
  const { verifier, challenge } = mcp.pkce();
  assert.equal(challenge, createHash('sha256').update(verifier).digest('base64url'));
  const u = new URL(mcp.authorizeUrl(meta, { clientId: 'cid1', redirectUri: 'https://cb/x', state: 'st', challenge }));
  assert.equal(u.searchParams.get('scope'), 'x:full offline_access');
  assert.equal(u.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(u.searchParams.get('resource'), `${B}/mcp`);
  const t = await mcp.exchange(meta, { clientId: 'cid1', code: 'c', verifier, redirectUri: 'https://cb/x' }, f);
  assert.equal(t.refresh_token, 'rt1');
  const r = await mcp.refresh(meta, { clientId: 'cid1', refreshToken: 'rt1' }, f);
  assert.equal(r.access_token, 'at-refresh_token');
  assert.equal(r.refresh_token, 'rt1'); // بيفضل القديم لو مارجعش جديد
  await assert.rejects(mcp.discover('http://bot.example/mcp', f), /https/);
});

test('MCP: جلسة وأداة ورد SSE، و401 = الربط انتهى', async () => {
  const { f } = fakeServer();
  const c = new mcp.McpClient(`${B}/mcp`, 'tok', f);
  assert.deepEqual(await c.call('list_offers', { a: 1 }), { tool: 'list_offers', args: { a: 1 } });
  const bad = new mcp.McpClient(`${B}/mcp`, 'old', f);
  await assert.rejects(bad.call('x'), e => e.status === 401);
  assert.throws(() => mcp.toolResult({ isError: true, content: [{ type: 'text', text: 'ممنوع' }] }), /ممنوع/);
  assert.deepEqual(mcp.toolResult({ structuredContent: { a: 1 } }), { a: 1 });
});

test('أسامي المنتجات من لينكات المتجر', () => {
  assert.deepEqual(rafd.productsIn('شوف https://shop.example/%D8%B9%D8%B7%D8%B1-%D8%B1%D9%88%D8%A7%D8%A6%D8%B9/p4617382 و https://shop.example/دهن-عود/p12'), ['عطر روائع', 'دهن عود']);
  assert.deepEqual(rafd.productsIn('مفيش لينك'), []);
});

const A = (y, d, h = 10) => [y, d, h, 0, 0, 0];
function fakeRafd() {
  const calls = [];
  const call = async (name, args) => {
    calls.push([name, args]);
    if (name === 'list_escalations') return { items: args.status === 'open' ? [{ id: 'e1', conversation_id: 'c1', status: 'open', reason_code: 'human_requested', priority: 2, created_at: A(2026, 354) }]
      : args.status === 'resolved' ? [{ id: 'e0', conversation_id: 'c0', status: 'resolved', reason_code: 'complaint', resolved_at: A(2026, 354) }] : [] };
    if (name === 'get_conversation') return { conversation: { customer_name: args.conversation_id === 'c1' ? 'أحمد' : null },
      messages: [{ actor: 'shopper', body: 'عايز ألغي الطلب ورقمي 0551234567' }, { actor: 'ai', body: 'تفضل https://shop.example/دهن-عود/p12' }] };
    if (name === 'list_unanswered_questions') return { items: [{ question: 'هل العود طبيعي؟', keys: ['k1'], count: 3, category_hint: 'custom' }, { question: 'ابي اكلم خدمة العملاء', keys: ['k2'], count: 4 }] };
    if (name === 'list_offers') return { coupon_proposals: { items: [{ id: 'p1', status: 'awaiting_confirmation', proposal: { type: 'percentage', amount: '15' } }] } };
    if (name === 'list_conversations') return { items: [
      { id: 'c2', customer_name: 'سارة', status: 'open', last_message_at: A(2026, 354, 12) },
      { id: 'c3', customer_name: null, status: 'open', last_message_at: A(2026, 354, 12) },
      { id: 'c4', customer_name: 'قديم', status: 'open', last_message_at: A(2026, 300) }] };
    if (name === 'get_store_overview') return { analytics: { conversations: 40, escalations: 3, ai_resolution_rate_percent: 92 } };
    return {};
  };
  return { call, calls };
}

test('الجمع من رفد بيطلع دفعة نضيفة', async () => {
  const { call, calls } = fakeRafd();
  const got = await rafd.collect(call, { cursor: '2026-12-20T00:00:00Z', knownOpen: ['e0'], reportDue: { week: '2026-W52', from: '2026-12-14', to: '2026-12-20' }, productCounts: { 'دهن عود': 5 } }, { now: Date.parse('2026-12-21T09:00:00Z') });
  const p = cleanPush(got);
  assert.equal(p.escalations.length, 2);
  const e1 = p.escalations.find(e => e.id === 'e1');
  assert.equal(e1.customerName, 'أحمد');
  assert.match(e1.summary, /\[رقم\]/);
  assert.equal(p.escalations.find(e => e.id === 'e0').status, 'resolved');
  assert.deepEqual(p.questions.map(q => q.id), ['k1']); // «أكلم خدمة العملاء» مش سؤال
  assert.equal(p.questionsFull, true); // اللي مش في القايمة اتجاوب من لوحة رفد
  assert.equal(cleanPush({ questions: [] }).questionsFull, false); // جسر مابيقولش إنها كاملة ← مانقفلش حاجة
  assert.equal(p.coupons[0].proposal.amount, 15);
  assert.deepEqual(p.leads.map(l => l.id), ['c2']); // المجهول والقديم لأ
  assert.deepEqual(p.leads[0].products, ['دهن عود']);
  assert.equal(got.mentions['دهن عود'], 2);
  assert.equal(p.report.totals.conversations, 40);
  assert.equal(p.report.requestedProducts[0].text, 'دهن عود');
  assert.equal(calls.filter(c => c[0] === 'get_conversation' && c[1].conversation_id === 'c4').length, 0);
});

test('تنفيذ قرارات الفريق على رفد', async () => {
  const { call, calls } = fakeRafd();
  await rafd.runAction(call, { kind: 'knowledge', payload: { category: 'custom', question_ar: 'س', answer_ar: 'ج' } });
  await rafd.runAction(call, { kind: 'coupon', payload: { proposalId: 'p1', decision: 'approve' } }, 'منى');
  await rafd.runAction(call, { kind: 'coupon', payload: { proposalId: 'p2', decision: 'reject', reason: 'كتير' } });
  await rafd.runAction(call, { kind: 'resolve', payload: { escalationId: 'e1', note: 'اتحلت' } });
  assert.deepEqual(calls.map(c => c[0]), ['save_store_knowledge', 'decide_coupon_proposal', 'decide_coupon_proposal', 'update_escalation']);
  assert.equal(calls[1][1].merchant_confirmed, true);
  assert.equal(calls[2][1].merchant_confirmed, undefined);
  assert.equal(calls[2][1].reason, 'كتير');
  await assert.rejects(rafd.runAction(call, { kind: 'send_message', payload: {} }));
});

test('الربط بمفتاح: بيتبعت في الهيدر، والرفض رسالته واضحة', async () => {
  const seen = [];
  const f = async (url, init) => { seen.push(init.headers); const m = JSON.parse(init.body);
    if (init.headers['x-api-key'] !== 'k'.repeat(20)) return res(403, '');
    if (m.method === 'notifications/initialized') return res(202, '');
    return res(200, { jsonrpc: '2.0', id: m.id, result: m.method === 'tools/list' ? { tools: [{ name: 'a' }, { name: 'b' }] } : {} }); };
  const c = new mcp.McpClient(`${B}/mcp`, 'k'.repeat(20), f, { apiKey: true });
  assert.equal((await c.tools()).length, 2);
  assert.equal(seen[0].authorization, 'Bearer ' + 'k'.repeat(20));
  await assert.rejects(new mcp.McpClient(`${B}/mcp`, 'غلط', f, { apiKey: true }).tools(), /مرفوض/);
});

test('وقوع الاتصال: محاولة تانية وبعدين السبب الحقيقي', async () => {
  let n = 0;
  const down = async () => { n++; const e = new TypeError('fetch failed'); e.cause = { code: 'UND_ERR_CONNECT_TIMEOUT', message: 'Connect Timeout Error' }; throw e; };
  await assert.rejects(mcp.net(down, `${B}/mcp`), e => e.network && /bot\.example/.test(e.message) && /UND_ERR_CONNECT_TIMEOUT/.test(e.message));
  assert.equal(n, 2);
  let m = 0;
  const flaky = async () => { if (++m === 1) throw new TypeError('fetch failed'); return res(200, '{}'); };
  assert.equal((await mcp.net(flaky, `${B}/x`)).status, 200);
});

test('رفد: اسم ورقم العميل بييجوا من المحادثة المتحوّلة للفريق', async () => {
  const call = async (n, a) => n === 'list_escalations' && a.status === 'open' ? { items: [{ id: 'e1', conversation_id: 'c1', status: 'open', whatsapp_contact: null, customer_name: null }, { id: 'e2', conversation_id: 'c2', status: 'open' }] }
    : n === 'list_conversations' && a.view === 'escalated' ? { items: [{ id: 'c1', customer_name: 'سارة', customer_phone: '+966500000001' }, { id: 'c2', customer_name: null, customer_phone: null }] } : { items: [] };
  const p = cleanPush(await rafd.collect(call, { knownOpen: ['e1', 'e2'] }));
  assert.deepEqual(p.escalations.map(e => [e.id, e.customerName, e.customerPhone]), [['e1', 'سارة', '966500000001'], ['e2', null, null]]);
});
