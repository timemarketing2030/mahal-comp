// موصّل «رفد AI» (مساعد شات لمتاجر سلة) لقسم مساعد خدمة العملاء: بيترجم أدوات MCP بتاعته
// لنفس شكل الدفعة اللي csbot.js بينضفها (cleanPush)، وبينفذ قرارات الفريق. call(name, args) جاية من McpClient.
// أي مساعد تاني بموصّل MCP = ملف زي ده بنفس الدالتين.
import { toIso, maskPII, weekId } from './csbot.js';

const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const items = r => (Array.isArray(r) ? r : r?.items || []);

// أسامي المنتجات من لينكات المتجر اللي المساعد بعتها (…/<اسم-المنتج>/p123)
export function productsIn(text) {
  const out = [];
  for (const m of String(text || '').matchAll(/https?:\/\/[^\s)\]]+?\/([^/\s)\]]+)\/p\d+/g)) {
    let s = m[1]; try { s = decodeURIComponent(s); } catch { /* زي ما هو */ }
    const name = clip(s.replace(/[-_]+/g, ' '), 80);
    if (name && !out.includes(name)) out.push(name);
  }
  return out;
}

// رقم العميل واسمه: من التصعيد نفسه، وإلا من المحادثة
const contactOf = (e, c) => ({ name: e.customer_name || c?.customer_name || e.whatsapp_contact?.name || null,
  phone: e.whatsapp_contact?.phone || e.customer_phone || c?.customer_phone || null });

const shopperLines = conv => (conv?.messages || []).filter(m => m.actor === 'shopper' && m.body).map(m => clip(maskPII(m.body), 200));

// تنفيذ قرار من الطابور
export async function runAction(call, a, byName) {
  const p = a.payload || {};
  if (a.kind === 'knowledge') {
    const r = await call('save_store_knowledge', { category: p.category, question_ar: p.question_ar, answer_ar: p.answer_ar });
    return clip(r?.id || 'ok', 80);
  }
  if (a.kind === 'coupon') {
    // الموافقة دي ضغطها مدير باسمه في المنصة بعد ما شاف تفاصيل الكوبون، ودي تأكيد التاجر
    const r = await call('decide_coupon_proposal', { proposal_id: p.proposalId, decision: p.decision,
      ...(p.decision === 'approve' ? { merchant_confirmed: true } : { reason: p.reason || `رفض من ${byName || 'المدير'}` }) });
    return clip(r?.result?.code || r?.status || 'ok', 80);
  }
  if (a.kind === 'resolve') {
    await call('update_escalation', { escalation_id: p.escalationId, action: 'resolve', ...(p.note ? { note: p.note } : {}) });
    return 'ok';
  }
  throw new Error('نوع مش معروف');
}

// الجمع: state = { cursor, knownOpen: [ids], knownConvs: Set للمحادثات اللي اتشافت, reportDue: {week, from, to} | null, productCounts: {} }
export async function collect(call, state = {}, { maxConvs = 30, now = Date.now() } = {}) {
  const out = { questionsFull: true, escalations: [], questions: [], coupons: [], leads: [], report: null, cursor: new Date(now).toISOString(), mentions: {} };
  const knownOpen = new Set(state.knownOpen || []);
  const convCache = new Map();
  const conv = async id => { if (!convCache.has(id)) convCache.set(id, await call('get_conversation', { conversation_id: id }).catch(() => null)); return convCache.get(id); };

  // التصعيدات: المفتوحة كلها + اللي اتقفلت من اللي عندنا مفتوحة
  const open = [...items(await call('list_escalations', { status: 'open', limit: 100 })), ...items(await call('list_escalations', { status: 'assigned', limit: 100 }))];
  // المحادثات المتحوّلة للفريق: فيها اسم ورقم العميل (التصعيد نفسه غالبًا من غيرهم)
  const handed = new Map(open.length ? items(await call('list_conversations', { view: 'escalated', limit: 50 }).catch(() => [])).map(c => [c.id, c]) : []);
  for (const e of open) {
    const who = contactOf(e, handed.get(e.conversation_id));
    const x = { id: e.id, conversationId: e.conversation_id, status: e.status, reason: e.reason_code, priority: e.priority,
      createdAt: e.created_at, dueAt: e.due_at, customerName: who.name, customerPhone: who.phone };
    if (!knownOpen.has(e.id) && e.conversation_id) {
      const c = await conv(e.conversation_id);
      const lines = shopperLines(c).slice(-3);
      x.summary = lines.length ? lines.join(' / ') : null;
      x.customerName ||= c?.conversation?.customer_name || null;
      x.customerPhone ||= c?.conversation?.customer_phone || null;
    }
    out.escalations.push(x);
  }
  if (knownOpen.size) {
    const openIds = new Set(open.map(e => e.id));
    for (const e of items(await call('list_escalations', { status: 'resolved', limit: 100 })))
      if (knownOpen.has(e.id) && !openIds.has(e.id)) out.escalations.push({ id: e.id, conversationId: e.conversation_id, status: 'resolved', reason: e.reason_code, priority: e.priority, resolvedAt: e.resolved_at });
  }

  // الأسئلة اللي ماعرفش يرد عليها (الحاجات اللي مش أسئلة بتتشال: تحية أو «أكلم موظف»)
  const skip = /^(السلام|مرحبا|هلا|اهلا|شكرا)|(اكلم|أكلم|كلمني|موظف|خدمة العملاء)/;
  for (const q of items(await call('list_unanswered_questions', { days: 30 })))
    if (String(q.question || '').length > 4 && !skip.test(q.question)) out.questions.push({ key: q.keys?.[0], question: q.question, count: q.count, lastSeenAt: q.last_seen_at, category: q.category_hint, signals: q.signals });

  // الكوبونات
  const offers = await call('list_offers', {});
  for (const c of items(offers?.coupon_proposals)) out.coupons.push({ id: c.id, conversationId: c.conversation_id, status: c.status, createdAt: c.created_at, proposal: c.proposal, result: c.result });

  // المحادثات الجديدة من آخر مرة: المنتجات اللي اتكلم عنها (للتقرير) + العملاء المعروفين اللي سألوا ومااشتروش
  const since = Date.parse(state.cursor || '') || now - 24 * 36e5;
  const convs = items(await call('list_conversations', { limit: 50 })).filter(c => Date.parse(toIso(c.last_message_at)) > since).slice(0, maxConvs);
  for (const c of convs) {
    const full = await conv(c.id);
    if (!full) continue;
    const ai = (full.messages || []).filter(m => m.actor === 'ai').map(m => m.body).join('\n');
    const products = productsIn(ai);
    for (const p of products) out.mentions[p] = (out.mentions[p] || 0) + 1;
    const who = c.customer_name || (c.customer_phone || c.customer_email ? 'عميل مسجّل' : null);
    const asked = shopperLines(full);
    if (who && products.length && asked.length && c.status !== 'resolved')
      out.leads.push({ conversationId: c.id, customerName: who, products, interest: asked.slice(-2).join(' / '), lastAt: c.last_message_at });
  }

  // التقرير الأسبوعي (أول سحبة في الأسبوع)
  if (state.reportDue) {
    const ov = (await call('get_store_overview', { days: 7 }).catch(() => null))?.analytics || {};
    const week7 = items(await call('list_unanswered_questions', { days: 7 }).catch(() => []));
    const sevenAgo = now - 7 * 864e5;
    const coupons = out.coupons.filter(c => c.status === 'completed' && Date.parse(toIso(c.createdAt)) > sevenAgo).length;
    const prods = Object.entries(state.productCounts || {}).map(([text, count]) => ({ text, count }));
    out.report = { ...state.reportDue, totals: { conversations: ov.conversations, escalations: ov.escalations, aiResolutionPct: ov.ai_resolution_rate_percent, coupons },
      topQuestions: week7.filter(q => !skip.test(q.question || '')).map(q => ({ text: q.question, count: q.count })),
      requestedProducts: prods, objections: [],
      notes: prods.length ? `أكتر منتج اتسأل عنه: ${prods.sort((a, b) => b.count - a.count)[0].text}` : null };
  }
  return out;
}

export { weekId };
