// مساعد خدمة العملاء: تنضيف اللي الجسر بيبعته، التوزيع على الموظفين، وطابور قرارات المدير — ببيانات وهمية
import test from 'node:test';
import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import * as cs from '../src/csbot.js';

test('الأرقام والإيميلات بتتشال من نص الشات', () => {
  assert.equal(cs.maskPII('كلمني على 0551234567 او a.b@x.com'), 'كلمني على [رقم] او [إيميل]');
  assert.equal(cs.maskPII('+966 55 123 4567 شكرا'), '[رقم] شكرا');
  assert.equal(cs.maskPII('العرض 50 والحبة 190'), 'العرض 50 والحبة 190');
});

test('تاريخ لوحة المساعد (سنة، يوم في السنة، ساعة…) بيتحول ISO', () => {
  assert.equal(cs.toIso([2026, 349, 15, 50, 35, 0]), '2026-12-15T15:50:35.000Z');
  assert.equal(cs.toIso('2026-12-20T09:25:09Z'), '2026-12-20T09:25:09.000Z');
  assert.equal(cs.toIso(null), null);
});

test('تنضيف دفعة الجسر: بيرفض الناقص وبيقص الطويل', () => {
  const p = cs.cleanPush({
    escalations: [{ id: 'e1', status: 'open', reason_code: 'human_requested', priority: 9, created_at: [2026, 350, 21, 1, 8], summary: 'عايز يلغي ورقمه 0551234567' }, { id: 'bad/id' }],
    questions: [{ question: 'هل العود طبيعي؟', keys: ['k1'], count: 3, category_hint: 'weird' }, { question: '' }],
    coupons: [{ id: 'c1', status: 'awaiting_confirmation', proposal: { type: 'percentage', amount: '15', maximum_amount: '30', validity_days: 3 } }],
    leads: [{ conversationId: 'l1', products: ['دهن عود', { name: 'مبخرة' }], interest: 'سأل عن السعر' }],
    report: { week: '2026-W51', topQuestions: [{ text: 'الشحن', count: 2 }, { text: 'الأصالة', count: 5 }] },
  });
  assert.equal(p.escalations.length, 1);
  assert.equal(p.escalations[0].priority, 3);
  assert.equal(p.escalations[0].createdAt, '2026-12-16T21:01:08.000Z');
  assert.match(p.escalations[0].summary, /\[رقم\]/);
  assert.equal(p.questions.length, 1);
  assert.equal(p.questions[0].id, 'k1');
  assert.equal(p.questions[0].category, 'custom');
  assert.equal(p.coupons[0].proposal.amount, 15);
  assert.deepEqual(p.leads[0].products, ['دهن عود', 'مبخرة']);
  assert.equal(p.report.topQuestions[0].text, 'الأصالة');
  assert.equal(cs.cleanReport({ week: 'غلط' }), null);
});

const members = [
  { email: 'owner@x.com', isOwner: true },
  { email: 'a1@x.com', name: 'سارة', brands: { b1: { modules: { sales: 'agent' } } } },
  { email: 'a2@x.com', name: 'علي', brands: { b1: { modules: { csbot: 'agent' } } } },
  { email: 'm1@x.com', name: 'منى', brands: { b1: { modules: { csbot: 'manager' } } } },
  { email: 'o@x.com', brands: { b2: { modules: { sales: 'agent' } } } },
];

test('التصعيد بيروح لأقل موظف خدمة عملاء عنده مهام', () => {
  const agents = cs.agentsFor(members, 'b1');
  assert.deepEqual(agents.map(a => a.email).sort(), ['a1@x.com', 'a2@x.com']);
  assert.equal(cs.pickAgent(agents, { 'a1@x.com': 2, 'a2@x.com': 1 }).email, 'a2@x.com');
  assert.equal(cs.agentsFor(members, 'b1', { assignees: 'm1@x.com' })[0].email, 'm1@x.com');
  // براند من غير موظفين: المديرين
  assert.deepEqual(cs.agentsFor(members, 'b3').map(a => a.email), ['owner@x.com']);
  assert.deepEqual(cs.managersFor(members, 'b1').map(a => a.email).sort(), ['m1@x.com', 'owner@x.com']);
});

test('مين يقرر ومين يشتغل', () => {
  assert.equal(cs.canManage(members[3], 'b1'), true);
  assert.equal(cs.canManage(members[1], 'b1'), false);
  assert.equal(cs.canWork(members[1], 'b1'), true);
  assert.equal(cs.canWork(members[4], 'b1'), false);
});

test('مهمة التصعيد', () => {
  const e = cs.cleanEscalation({ id: 'e1', reason_code: 'complaint', priority: 2, due_at: '2026-12-20T22:30:00Z', customer_name: 'أحمد', summary: 'الطلب اتأخر' });
  const t = cs.escalationTask(e, { brandId: 'b1', bot: 'أصيل', agent: members[1] });
  assert.equal(t.assignee, 'a1@x.com');
  assert.equal(t.module, 'csbot');
  assert.equal(t.due, '2026-12-21'); // بتوقيت الرياض
  assert.equal(t.priority, 'high');
  assert.match(t.title, /أصيل.*أحمد.*شكوى/);
  assert.deepEqual(t.ref, { kind: 'escalation', id: 'e1' });
});

test('السؤال اللي اتجاوب يفضل متجاوب لما ييجي تاني', () => {
  const q = { id: 'k1', question: 'س', count: 4 };
  assert.equal(cs.mergeQuestion(null, q).status, 'open');
  const m = cs.mergeQuestion({ status: 'answered', answer: 'ج', count: 3 }, q);
  assert.equal(m.status, 'answered');
  assert.equal(m.answer, 'ج');
  assert.equal(m.count, 4);
  assert.equal(cs.mergeQuestion({ status: 'ignored', count: 1 }, q).status, 'open'); // رجع يتسأل كتير
});

test('قرارات المدير بتتحول لطابور الجسر', () => {
  const a = cs.actionFor('answer', { id: 'k1', question: 'هل العود طبيعي؟', answer: 'أيوه 100%', category: 'store_info' });
  assert.deepEqual(a, { kind: 'knowledge', payload: { questionId: 'k1', category: 'store_info', question_ar: 'هل العود طبيعي؟', answer_ar: 'أيوه 100%' } });
  assert.throws(() => cs.actionFor('answer', { question: 'س' }), /الرد/);
  assert.equal(cs.actionFor('coupon', { id: 'c1', decision: 'approve' }).payload.decision, 'approve');
  assert.throws(() => cs.actionFor('coupon', { id: 'c1', decision: 'reject' }), /سبب/);
  assert.throws(() => cs.actionFor('coupon', { id: 'c1', decision: 'maybe' }));
  assert.equal(cs.actionFor('resolve', { id: 'e1' }).kind, 'resolve');
  assert.throws(() => cs.actionFor('delete_all', {}));
});

test('نتيجة التنفيذ بتحدّث المستند الصح', () => {
  assert.deepEqual(cs.applyResult({ kind: 'knowledge', payload: { questionId: 'k1' } }, true), { coll: 'questions', id: 'k1', data: { status: 'answered' } });
  assert.equal(cs.applyResult({ kind: 'coupon', payload: { proposalId: 'c1', decision: 'reject' } }, true).data.status, 'rejected');
  assert.equal(cs.applyResult({ kind: 'coupon', payload: { proposalId: 'c1', decision: 'approve' } }, false).data.decisionError, true);
  assert.equal(cs.applyResult({ kind: 'resolve', payload: { escalationId: 'e1' } }, true).data.status, 'resolved');
});

test('مفتاح الجسر', () => {
  const k = 'a'.repeat(48);
  assert.equal(cs.sameKey(k, k, timingSafeEqual), true);
  assert.equal(cs.sameKey('a'.repeat(47) + 'b', k, timingSafeEqual), false);
  assert.equal(cs.sameKey('', '', timingSafeEqual), false);
  assert.equal(cs.sameKey(undefined, undefined, timingSafeEqual), false);
});

test('أسبوع ISO', () => {
  assert.equal(cs.weekId(new Date('2026-12-20T12:00:00Z')), '2026-W51');
  assert.equal(cs.weekId(new Date('2026-12-21T12:00:00Z')), '2026-W52');
  assert.equal(cs.weekId(new Date('2027-01-01T12:00:00Z')), '2026-W53');
});

test('أصيل: التصعيدات لخدمة العملاء والمهتمين للسيلز من دورهم في المبيعات', async () => {
  const cs = await import('../src/csbot.js');
  const m = (email, sales) => ({ email, brands: { b: { modules: { sales } } } });
  const team = [m('s@x', 'sales_agent'), m('c@x', 'service_agent'), m('a@x', 'agent'), m('v@x', 'viewer'), { email: 'o@x', isOwner: true }];
  assert.deepEqual(cs.agentsFor(team, 'b', {}, 'service').map(x => x.email), ['c@x', 'a@x']);
  assert.deepEqual(cs.agentsFor(team, 'b', {}, 'sales').map(x => x.email), ['s@x', 'a@x']);
  assert.deepEqual(cs.agentsFor([m('s@x', 'sales_agent'), { email: 'o@x', isOwner: true }], 'b', {}, 'service').map(x => x.email), ['s@x']);
  assert.ok(cs.canWork(team[1], 'b'));
  assert.ok(!cs.canWork(team[3], 'b'));
  assert.ok(!cs.canManage(team[0], 'b'));
});

test('تصعيد متأخر: بيتبلّغ مرة واحدة بعد الميعاد', () => {
  const now = new Date('2026-12-21T10:00:00Z');
  assert.equal(cs.overdueAlert({ status: 'open', dueAt: '2026-12-20T10:00:00Z' }, {}, now), true);
  assert.equal(cs.overdueAlert({ status: 'open', dueAt: '2026-12-22T10:00:00Z' }, {}, now), false);
  assert.equal(cs.overdueAlert({ status: 'open', dueAt: '2026-12-20T10:00:00Z' }, { overdueNotified: 'x' }, now), false);
  assert.equal(cs.overdueAlert({ status: 'resolved', dueAt: '2026-12-20T10:00:00Z' }, {}, now), false);
  assert.equal(cs.overdueAlert({ status: 'open', createdAt: '2026-12-19T10:00:00Z' }, {}, now), true);
});

test('واتساب العميل: الرقم الدولي والرسالة الجاهزة، واللي مالوش رقم من غير زرار', () => {
  for (const [a, b] of [['+966500000001', '966500000001'], ['0500000001', '966500000001'], ['500000001', '966500000001'], ['00966500000001', '966500000001'], ['٠٥٠٠٠٠٠٠٠١', '966500000001'], ['123', null], ['', null], [null, null]]) assert.equal(cs.waPhone(a), b);
  const e = cs.cleanEscalation({ id: 'e1', status: 'open', reason: 'support_required', customerName: 'سارة علي', customerPhone: '+966500000001', summary: 'ابي الغاء الطلب' });
  const t = cs.escalationTask(e, { brandId: 'b', bot: 'أصيل', agent: { email: 'R@x', name: 'ر' }, brandName: 'متجر', watchers: ['a@x'] });
  assert.equal(t.contact.phone, '966500000001');
  assert.match(t.contact.text, /^هلا سارة 🌿\nمعك خدمة عملاء متجر\..*ابي الغاء الطلب/s);
  assert.deepEqual(t.watchers, ['a@x']);
  const none = cs.escalationTask({ ...e, customerPhone: null }, { brandId: 'b', bot: 'أصيل', agent: { email: 'r@x' } });
  assert.equal(none.contact, null);
  assert.match(none.details, /مفيش رقم/);
  assert.match(cs.escalationContact({ customerPhone: '966500000001' }, 'متجر').text, /^هلا 🌿/);
});

test('تصعيد مفتوح عند حد غير المستلم المحدد بيتنقل، والمقفول أو من غير مستلم محدد لأ', () => {
  const to = [{ email: 'R@x' }], e = { status: 'open', assignee: 'a@x' };
  assert.equal(cs.misplaced(e, to, true), true);
  assert.equal(cs.misplaced({ ...e, assignee: 'r@x' }, to, true), false);
  assert.equal(cs.misplaced(e, to, false), false);
  assert.equal(cs.misplaced({ ...e, status: 'resolved' }, to, true), false);
  assert.equal(cs.misplaced({ ...e, resolveQueued: true }, to, true), false);
});

test('متابعة العميل: ملاحظة لازم نص، وفتح واتساب مايتكررش، واللي ماسكه أو المدير بس', () => {
  const me = { by: 'r@x', byName: 'ر' }, t0 = new Date('2026-12-22T06:00:00Z'), at = m => new Date(+t0 + m * 6e4);
  let l = cs.addFollow(undefined, { ...me, via: 'whatsapp' }, t0);
  assert.equal(cs.addFollow(l, { ...me, via: 'whatsapp' }, at(5)).length, 1);
  l = cs.addFollow(l, { ...me, note: ' رد وهيبعت العنوان ' }, at(6));
  assert.deepEqual(l.map(f => [f.via, f.note]), [['whatsapp', ''], ['note', 'رد وهيبعت العنوان']]);
  assert.throws(() => cs.addFollow(l, { ...me, note: ' ' }), /اكتب/);
  const m = (email, sales) => ({ email, brands: { b: { modules: { sales } } } });
  assert.equal(cs.canFollow(m('r@x', 'agent'), 'b', { assignee: 'R@x' }), true);
  assert.equal(cs.canFollow(m('a@x', 'agent'), 'b', { assignee: 'r@x' }), false);
  assert.equal(cs.canFollow(m('g@x', 'manager'), 'b', { assignee: 'r@x' }), true);
});
