// مساعد خدمة العملاء (شات المتجر بالذكاء الاصطناعي) جوه المنصة.
// البيانات بيجيبها «الجسر» من لوحة المساعد كل ساعة (functions/src/csbot.js)، والفريق هنا بيقرا ويقرر:
// التصعيدات (بتنزل مهام في «مهامي»)، الأسئلة اللي ماعرفش يرد عليها (المدير يكتب الرد مرة)، الكوبونات (موافقة/رفض)،
// العملاء المهتمين اللي مااشتروش (السيلز ياخدهم)، والتقرير الأسبوعي. أي كتابة بتروح للسيرفر (csbotAct) والجسر بينفذها.
import { h, empty } from '../core/ui.js';
import { openLink } from '../core/open-link.js';
import { uiConfirm, uiPrompt } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { ownerCan } from '../core/permissions.js';

const ui = { tab: 'dash', qF: 'open', lF: 'new' };
const CAT = { returns: 'الاسترجاع', delivery: 'الشحن والتوصيل', payment: 'الدفع', national_address: 'العنوان الوطني', warranty: 'الضمان', store_info: 'معلومات المتجر', custom: 'سؤال عام' };
const REASON = { human_requested: 'طلب يكلم موظف', support_required: 'محتاج دعم', ai_unavailable: 'المساعد ماكانش متاح', complaint: 'شكوى', order_problem: 'مشكلة في طلب' };
const asDate = v => v?.toDate ? v.toDate() : v ? new Date(v) : null;
const dt = v => { const d = asDate(v); return d && !isNaN(d) ? d.toLocaleString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : ''; };
const ago = v => { const d = asDate(v); if (!d || isNaN(d)) return 'لسه'; const m = Math.round((Date.now() - d) / 6e4); return m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${Math.round(m / 60)} ساعة` : `من ${Math.round(m / 1440)} يوم`; };
const kpi = (label, v, cls = '') => h('div', { class: 'kpi ' + cls }, h('b', {}, v), h('span', {}, label));
const pill = (t, c) => h('span', { class: 'pill ' + c }, t);
const safeUrl = u => /^https:\/\//i.test(String(u || '')) ? u : null;

export async function render(ctx) {
  const { store, brand, member, role } = ctx;
  const cfg = brand.modules?.csbot || {};
  const bot = cfg.botName || 'المساعد';
  const isMgr = !!(member.isAdmin || member.isOwner || member.brands?.[brand.id]?.manager || role === 'manager');
  const linker = member.isAdmin || ownerCan(member, brand.id, 'connect');
  const canWork = isMgr || role === 'agent';
  // كل واحد على قد تخصصه: خدمة العملاء التصعيدات المتعينة له، والسيلز المهتمين؛ اللوحة والأسئلة والكوبونات والتقارير للمدير
  const myMods = member.brands?.[brand.id]?.modules || {}, sales = myMods.sales, own = myMods.csbot === 'agent';
  const service = isMgr || own || ['service_agent', 'agent'].includes(sales), seller = isMgr || own || ['sales_agent', 'agent'].includes(sales);
  const dash = safeUrl(cfg.dashboardUrl);
  const toast = msg => { const t = h('div', { class: 'ff-toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 4000); };
  const act = async (data, okMsg) => {
    try { const r = await store.call('csbotAct', { brandId: brand.id, ...data }); if (okMsg !== null) toast(r?.msg || okMsg || 'تمام ✓'); await draw(); return true; }
    catch (e) { toast('⚠️ ' + (e.message || e)); }
  };

  // نتيجة العميل المهتم بضغطة، وترجيعه لـ«بيتتابعوا» لو كانت بالغلط (السيرفر: outcome 'later' = لسه بيتتابع)
  const leadBack = l => act({ action: 'leadDone', id: l.id, outcome: 'later' }, 'رجع لـ«بيتتابعوا» ✓');
  const leadEnd = async (l, outcome, label) => { if (await act({ action: 'leadDone', id: l.id, outcome }, null)) undoToast(`${l.customerName || 'العميل'}: ${label}`, async () => { if (!await leadBack(l)) throw new Error('العميل مارجعش. جرّب من تاب «خلصوا».'); }); };

  // واتساب العميل مباشرة برسالة جاهزة، ولو مالوش رقم: الرد من لوحة المساعد
  const reach = e => {
    if (!e.customerPhone) return h('div', { class: 'small muted' }, 'مفيش رقم. ', dash ? h('a', { href: dash, target: '_blank', rel: 'noopener' }, 'رد من لوحة ' + bot + ' ↗') : 'رد من لوحة ' + bot);
    const first = String(e.customerName || '').trim().split(/\s+/)[0], said = String(e.summary || '').slice(0, 200);
    const text = `هلا${first ? ' ' + first : ''} 🌿\nمعك خدمة عملاء ${brand.name}. وصلتنا رسالتك في المتجر${said ? `: «${said}»` : ''}، وأنا معك الآن. كيف أقدر أخدمك؟ 🤍`;
    return h('a', { class: 'btn small primary', href: `https://wa.me/${e.customerPhone}?text=${encodeURIComponent(text)}`, target: '_blank', rel: 'noopener',
      onclick: () => store.call('csbotAct', { brandId: brand.id, action: 'follow', id: e.id, via: 'whatsapp' }).then(draw).catch(() => {}) }, '📲 واتساب العميل');
  };

  let D = {};
  const load = async () => {
    const get = c => store.mdocs(brand.id, 'csbot', c).catch(() => []);
    const by = (c, f, v) => store.mwhere(brand.id, 'csbot', c, f, v).catch(() => []);
    if (!isMgr) {
      const [esc, fresh, mine] = await Promise.all([service ? by('escalations', 'assignee', member.email) : [], seller ? by('leads', 'status', 'new') : [], seller ? by('leads', 'claimedBy', member.email) : []]);
      D = { esc, qs: [], cps: [], leads: [...new Map([...fresh, ...mine].map(l => [l.id, l])).values()], reps: [], state: null };
      return;
    }
    const [esc, qs, cps, leads, reps, st] = await Promise.all(['escalations', 'questions', 'coupons', 'leads', 'reports', 'state'].map(get));
    D = { esc, qs, cps, leads, reps: reps.sort((a, b) => String(b.week).localeCompare(a.week)), state: st.find(x => x.id === 'bridge') || null };
  };

  const bar = h('div', { class: 'tabs' }), body = h('div', {});
  async function draw() {
    body.replaceChildren(h('p', { class: 'muted' }, 'بيحمّل…'));
    try { await load(); } catch (e) { body.replaceChildren(empty('⚠️ ' + e.message)); return; }
    const openE = D.esc.filter(e => e.status !== 'resolved'), openQ = D.qs.filter(q => q.status === 'open'),
      waitC = D.cps.filter(c => c.status === 'awaiting_confirmation'), newL = D.leads.filter(l => l.status === 'new');
    const tabs = isMgr ? [['dash', '📊 اللوحة'], ['esc', `🙋 التصعيدات (${openE.length})`], ['q', `❓ أسئلة ماعرفش يرد عليها (${openQ.length})`],
      ['cp', `🎟️ الكوبونات (${waitC.length})`], ['leads', `🛍️ المهتمين (${newL.length})`], ['rep', '📈 التقارير'], ...(linker ? [['link', '🔌 الربط']] : [])]
      : [...(service ? [['esc', `🙋 تصعيداتي (${openE.length})`]] : []), ...(seller ? [['leads', `🛍️ المهتمين (${newL.length})`]] : [])];
    if (!tabs.some(([k]) => k === ui.tab)) ui.tab = tabs[0]?.[0];
    if (!tabs.length) { bar.replaceChildren(); body.replaceChildren(empty('مفيش حاجة ليك هنا.')); return; }
    bar.replaceChildren(...tabs.map(([k, l]) => h('button', { class: k === ui.tab ? 'on' : '', onclick: () => { ui.tab = k; draw(); } }, l)));
    const view = { dash: dashTab, esc: escTab, q: qTab, cp: cpTab, leads: leadsTab, rep: repTab, link: linkTab }[ui.tab] || dashTab;
    body.replaceChildren(view({ openE, openQ, waitC, newL }));
  }

  // ───── اللوحة ─────
  function dashTab({ openE, openQ, waitC, newL }) {
    const s = D.state, r = D.reps[0];
    const late = openE.filter(e => e.dueAt && Date.parse(e.dueAt) < Date.now());
    return h('div', {},
      h('div', { class: 'kpis ads-kpis' }, kpi('تصعيدات مفتوحة', openE.length, late.length ? 'neg' : ''), kpi('متأخرة عن ميعادها', late.length, late.length ? 'neg' : ''),
        kpi('أسئلة مستنية رد', openQ.length), kpi('كوبونات مستنية قرار', waitC.length), kpi('مهتمين مااتابعوش', newL.length)),
      h('p', { class: 'muted small' }, s?.lastPush ? `آخر تحديث من ${bot}: ${ago(s.lastSync || s.lastPush)}` : `لسه ${bot} مااتربطش. ${linker ? 'افتح تاب «الربط».' : 'كلّم مدير النظام.'}`,
        dash ? [' · ', h('a', { href: dash, target: '_blank', rel: 'noopener' }, `افتح لوحة ${bot} ↗`)] : null),
      r ? reportCard(r) : h('p', { class: 'muted' }, 'التقرير الأسبوعي هيظهر هنا أول ما يتعمل.'));
  }

  // ───── التصعيدات ─────
  function escTab({ openE }) {
    const done = D.esc.filter(e => e.status === 'resolved').sort((a, b) => String(b.createdAt).localeCompare(a.createdAt)).slice(0, 30);
    const row = e => h('tr', {},
      h('td', {}, e.customerName || 'عميل', h('div', { class: 'small muted' }, dt(e.createdAt))),
      h('td', {}, REASON[e.reason] || e.reason || '—', e.priority >= 2 ? ' ' : '', e.priority >= 3 ? pill('عاجل', 'red') : null),
      h('td', { class: 'small' }, e.summary || '—', e.follow?.length ? h('details', { open: e.status !== 'resolved' }, h('summary', {}, `المتابعة (${e.follow.length})`),
        e.follow.slice(-5).reverse().map(f => h('div', { class: 'muted' }, `${dt(f.at)} · ${f.byName || ''}: ${f.via === 'whatsapp' ? '📲 فتح واتساب العميل' : f.note}`))) : null),
      h('td', {}, e.assigneeName || '—'),
      h('td', {}, e.status === 'resolved' ? pill('اتحلت', 'green') : e.resolveQueued ? pill('بيتقفل…', 'gray') : e.follow?.length ? pill('بيتتابع', 'orange') : e.dueAt && Date.parse(e.dueAt) < Date.now() ? pill('متأخرة', 'red') : pill('مفتوحة', 'orange')),
      h('td', {}, e.status !== 'resolved' ? reach(e) : null, e.status !== 'resolved' && !e.resolveQueued && (isMgr || e.assignee === member.email) ? h('button', { onclick: async () => { const note = await uiPrompt('إيه اللي حصل مع العميل؟ (بيتسجل باسمك في المتابعة)', '', { ok: '📝 سجّل' }); if (note?.trim()) act({ action: 'follow', id: e.id, note }, 'اتسجّلت ✓'); } }, '📝 متابعة') : null, e.status !== 'resolved' && !e.resolveQueued && canWork ? h('button', { onclick: async () => { const note = await uiPrompt('اتحلت إزاي؟ (سطر للفريق، اختياري)', '', { ok: '✓ اتحلت' }) ; if (note !== null) act({ action: 'resolve', id: e.id, note }, 'اتقفلت ✓'); } }, '✓ اتحلت') : null));
    const table = list => h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['العميل', 'السبب', 'الملخص', 'مع مين', 'الحالة', ''].map(x => h('th', {}, x)))), h('tbody', {}, list.map(row))));
    return h('div', {},
      h('p', { class: 'muted small' }, `كل عميل ${bot} حوّله للفريق بينزل مهمة في «مهامي» لموظف خدمة العملاء ويوصله تنبيه. كلّم العميل على واتساب من الزرار، وسجّل اللي حصل من «متابعة»، ولما يخلص «اتحلت» هنا أو «خلصت» في مهامي.`),
      openE.length ? table(openE.sort((a, b) => String(a.dueAt).localeCompare(String(b.dueAt)))) : empty('مفيش تصعيدات مفتوحة 🎉'),
      done.length ? [h('h3', {}, 'اتحلت مؤخرًا'), table(done)] : null);
  }

  // ───── الأسئلة اللي ماعرفش يرد عليها ─────
  function qTab() {
    const lists = { open: D.qs.filter(q => q.status === 'open'), answering: D.qs.filter(q => q.status === 'answering'), answered: D.qs.filter(q => q.status === 'answered'), ignored: D.qs.filter(q => q.status === 'ignored') };
    const qs = lists[ui.qF].sort((a, b) => (b.count || 0) - (a.count || 0) || String(b.lastSeenAt).localeCompare(a.lastSeenAt));
    const item = q => {
      const ans = h('textarea', { rows: 3, maxlength: 1200, placeholder: `الرد اللي ${bot} يقوله لما حد يسأل كده…` }, q.answer || '');
      const qq = h('input', { value: q.question, maxlength: 160 });
      const cat = h('select', {}, Object.entries(CAT).map(([k, l]) => h('option', { value: k, selected: k === (q.category || 'custom') }, l)));
      return h('div', { class: 'card' },
        h('div', {}, h('b', {}, q.question), ' ', pill(`${q.count || 1}×`, 'gray'), ' ', h('span', { class: 'small muted' }, dt(q.lastSeenAt))),
        q.status === 'open' && isMgr ? h('div', { class: 'form', style: 'margin-top:8px' },
          h('label', {}, 'السؤال زي ما هيتحفظ', qq), h('label', {}, 'النوع', cat), h('label', {}, 'الرد', ans),
          h('div', { class: 'row' },
            h('button', { class: 'primary', onclick: () => act({ action: 'answer', id: q.id, question: qq.value, answer: ans.value, category: cat.value }) }, `💾 احفظ في معلومات ${bot}`),
            h('button', { onclick: async () => { if (await uiConfirm('السؤال ده مش محتاج رد؟ هيتشال من المستنية ويروح «اتشالت»، ومش هيتحفظله رد.', { ok: 'شيله' })) act({ action: 'ignore', id: q.id }, 'اتشال ✓'); } }, 'مش محتاج رد'))) :
          q.answer ? h('p', { class: 'small' }, '↩️ ', q.answer, h('span', { class: 'muted' }, ` — ${q.answeredBy || ''}`)) : null,
        q.answerError ? h('p', { class: 'err small' }, '⚠️ الحفظ في لوحة المساعد فشل، جرّب تاني.') : null);
    };
    return h('div', {},
      h('p', { class: 'muted small' }, `أسئلة العملاء اللي ${bot} ماعرفش يجاوبها من معلومات المتجر. ${isMgr ? 'اكتب الرد مرة واحدة ويتحفظ في معلوماته، فما يتسألش تاني.' : 'مدير القسم هو اللي يكتب الردود.'}`),
      h('div', { class: 'chips' }, [['open', 'مستنية رد'], ['answering', 'بتتحفظ'], ['answered', 'اتجاوبت'], ['ignored', 'اتشالت']].map(([k, l]) =>
        h('button', { class: ui.qF === k ? 'on primary' : '', onclick: () => { ui.qF = k; draw(); } }, `${l} (${lists[k].length})`))),
      qs.length ? qs.slice(0, 100).map(item) : empty('مفيش أسئلة هنا.'));
  }

  // ───── الكوبونات ─────
  function cpTab({ waitC }) {
    const desc = c => { const p = c.proposal || {}; return `${p.amount || 0}${p.type === 'percentage' ? '%' : ' ريال'}${p.maxAmount ? ` (بحد أقصى ${p.maxAmount})` : ''}${p.validityDays ? ` لمدة ${p.validityDays} يوم` : ''}${p.freeShipping ? ' + شحن مجاني' : ''}`; };
    const past = D.cps.filter(c => c.status !== 'awaiting_confirmation').sort((a, b) => String(b.createdAt).localeCompare(a.createdAt)).slice(0, 30);
    const st = { approved: ['اتوافق', 'green'], rejected: ['اترفض', 'gray'], completed: ['اتعمل', 'green'], failed: ['فشل', 'red'] };
    return h('div', {},
      h('p', { class: 'muted small' }, `الكوبونات اللي جوه حدود سياسة الخصم ${bot} بيعملها لوحده. اللي بره الحدود بتستنى قرارك هنا، والموافقة بتعمل كوبون حقيقي في المتجر وتبعته للعميل.`),
      waitC.length ? waitC.map(c => h('div', { class: 'card' },
        h('b', {}, '🎟️ ', desc(c)), h('div', { class: 'small muted' }, dt(c.createdAt), c.proposal?.reason ? ' · ' + c.proposal.reason : ''),
        c.pending ? h('p', {}, pill(c.pending === 'approve' ? 'الموافقة بتتنفذ…' : 'الرفض بيتنفذ…', 'gray'), ` (${c.decidedBy || ''})`) :
          isMgr ? h('div', { class: 'row', style: 'margin-top:8px' },
            h('button', { class: 'primary', onclick: async () => { if (await uiConfirm(`توافق على كوبون ${desc(c)}؟ هيتعمل في المتجر ويتبعت للعميل.`, { ok: 'وافق على الكوبون' })) act({ action: 'coupon', id: c.id, decision: 'approve' }); } }, '✓ وافق'),
            h('button', { onclick: async () => { const reason = await uiPrompt('سبب الرفض؟', '', { ok: 'ارفض الكوبون', danger: true, check: v => v ? null : 'اكتب السبب في سطر.' }); if (reason) act({ action: 'coupon', id: c.id, decision: 'reject', reason }); } }, '✕ ارفض')) : h('p', { class: 'muted small' }, 'مستني قرار مدير القسم.'),
        c.decisionError ? h('p', { class: 'err small' }, '⚠️ القرار ماتنفذش في لوحة المساعد، اعمله من هناك.') : null)) : empty('مفيش كوبونات مستنية قرار.'),
      past.length ? [h('h3', {}, 'اللي فات'), h('div', { class: 'table-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, ['الخصم', 'الكود', 'الحالة', 'التاريخ'].map(x => h('th', {}, x)))),
        h('tbody', {}, past.map(c => h('tr', {}, h('td', {}, desc(c)), h('td', {}, c.code || '—'), h('td', {}, pill(...(st[c.status] || [c.status, 'gray']))), h('td', { class: 'small muted' }, dt(c.createdAt)))))))] : null);
  }

  // ───── العملاء المهتمين ─────
  function leadsTab() {
    const mine = l => l.claimedBy === member.email;
    const lists = { new: D.leads.filter(l => l.status === 'new'), claimed: D.leads.filter(l => l.status === 'claimed'), done: D.leads.filter(l => l.status === 'done') };
    const out = { bought: 'اشترى', bought_self: 'اشترى لوحده', no: 'مش مهتم', later: 'بيتتابع' };
    const ls = lists[ui.lF].sort((a, b) => String(b.lastAt).localeCompare(a.lastAt));
    return h('div', {},
      h('p', { class: 'muted small' }, `عملاء سألوا ${bot} عن منتج أو سعر ومااشتروش. خد العميل وتابعه${dash ? ' من صندوق المحادثات في لوحة ' + bot : ''}، وسجّل النتيجة.`),
      h('div', { class: 'chips' }, [['new', 'محدش أخدهم'], ['claimed', 'بيتتابعوا'], ['done', 'خلصوا']].map(([k, l]) =>
        h('button', { class: ui.lF === k ? 'on primary' : '', onclick: () => { ui.lF = k; draw(); } }, `${l} (${lists[k].length})`))),
      ls.length ? h('div', { class: 'table-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, ['العميل', 'سأل عن', 'إيه اللي حصل', 'آخر رسالة', 'مع مين', ''].map(x => h('th', {}, x)))),
        h('tbody', {}, ls.slice(0, 200).map(l => h('tr', {},
          h('td', {}, l.customerName || 'زائر'), h('td', { class: 'small' }, (l.products || []).join('، ') || '—'), h('td', { class: 'small' }, l.interest || '—'),
          h('td', { class: 'small muted' }, dt(l.lastAt)), h('td', {}, l.claimedByName || '—', l.outcome ? h('div', { class: 'small' }, out[l.outcome] || l.outcome) : null),
          h('td', {}, !canWork ? null : l.status === 'new' ? h('button', { class: 'primary', onclick: () => act({ action: 'claim', id: l.id }, 'بقى معاك ✓') }, 'أنا هتابعه') :
            l.status === 'claimed' && (mine(l) || isMgr) ? h('div', { class: 'row' },
              h('button', { onclick: () => leadEnd(l, 'bought', 'اشترى') }, '✓ اشترى'),
              h('button', { onclick: () => leadEnd(l, 'no', 'مش مهتم') }, 'مش مهتم')) : l.status === 'done' && ['bought', 'no'].includes(l.outcome) && (mine(l) || isMgr) ? h('button', { onclick: () => leadBack(l) }, '↩️ رجّعه') : null)))))) : empty('مفيش حد هنا.'));
  }

  // ───── التقارير ─────
  function reportCard(r) {
    const lst = (title, a) => a?.length ? h('div', {}, h('h4', {}, title), h('ol', { class: 'small' }, a.slice(0, 10).map(x => h('li', {}, x.text, h('span', { class: 'muted' }, ` (${x.count})`))))) : null;
    const t = r.totals || {};
    return h('div', { class: 'card' },
      h('h3', {}, `📈 أسبوع ${r.week}`, h('span', { class: 'muted small' }, ` ${r.from || ''} ← ${r.to || ''}`)),
      h('div', { class: 'kpis' }, kpi('محادثة', t.conversations || 0), kpi('تصعيد', t.escalations || 0), t.conversations ? kpi('خلصت من غير ما تتحوّل لموظف', Math.round(100 * Math.max(0, t.conversations - (t.escalations || 0)) / t.conversations) + '%') : null,
        t.aiResolutionPct ? kpi('اتقفلت كمحلولة', t.aiResolutionPct + '%') : null, t.coupons ? kpi('كوبون', t.coupons) : null),
      h('div', { class: 'grid' }, lst('الناس بتسأل عن إيه أكتر', r.topQuestions), lst('الاعتراضات', r.objections), lst('المنتجات المطلوبة', r.requestedProducts)),
      r.notes ? h('p', { class: 'small' }, '💡 ', r.notes) : null);
  }
  const repTab = () => D.reps.length ? h('div', {}, h('p', { class: 'muted small' }, 'يفيد المحتوى والإعلانات: الأسئلة المتكررة = بوست أو فقرة في الوصف، والاعتراضات = رد في الإعلان، والمنتجات المطلوبة = توفير أو حملة.'), D.reps.slice(0, 12).map(reportCard))
    : empty('لسه مفيش تقارير. أول تقرير بيتعمل في أول تحديث من الأسبوع.');

  // ───── الربط (مدير النظام) ─────
  function linkTab() {
    const out = h('div', {});
    const s = D.state || {};
    const status = s.connected ? (s.lastError ? pill('متربط · آخر سحبة فيها مشكلة', 'orange') : pill('متربط', 'green')) : pill('مش متربط', 'gray');
    return h('div', { class: 'card' },
      h('h3', {}, `🔌 ربط ${bot} بالمنصة`, ' ', status),
      h('p', { class: 'small' }, `السيرفر بيتربط بموصّل ${bot} مباشرة، وكل 10 دقايق بينفذ قرارات الفريق ويسحب الجديد. محتاج لينك الموصّل (MCP) في إعدادات القسم، وبعدين «اربط» مرة واحدة وتوافق في صفحة ${bot}.`),
      cfg.mcpUrl ? h('p', { class: 'small muted' }, 'الموصّل: ', h('code', {}, cfg.mcpUrl)) : h('p', { class: 'err small' }, '⚠️ اكتب لينك الموصّل في إدارة البراند ← إعدادات مدير النظام.'),
      s.lastSync ? h('p', { class: 'small muted' }, `آخر سحبة: ${ago(s.lastSync)}`) : null,
      s.lastError ? h('p', { class: 'err small' }, '⚠️ ', s.lastError) : null,
      h('div', { class: 'row' },
        h('button', { class: 'primary', disabled: !cfg.mcpUrl, onclick: async () => {
          try { await openLink(async () => (await store.call('csbotAct', { brandId: brand.id, action: 'connect' })).url); }
          catch (e) { toast('⚠️ ' + (e.message || e)); }
        } }, s.connected ? '🔁 اربط تاني' : '🔗 اربط'),
        s.connected ? h('button', { onclick: async () => {
          out.replaceChildren(h('p', { class: 'muted small' }, 'بيسحب…'));
          try { const r = await store.call('csbotAct', { brandId: brand.id, action: 'syncNow' });
            out.replaceChildren(h('p', { class: 'small' }, r.ok ? `✓ اتسحب: ${r.newEscalations || 0} تصعيد، ${r.newQuestions || 0} سؤال، ${r.newCoupons || 0} كوبون، ${r.newLeads || 0} مهتم جديد.` : '⚠️ ' + (r.error || r.skipped)));
            await draw();
          } catch (e) { out.replaceChildren(h('p', { class: 'err small' }, '⚠️ ', e.message)); }
        } }, '⟳ اسحب دلوقتي') : null),
      keyBox(), out);
  }

  // لو لوحة الموصّل ادّت مفتاح: بيتلزق هنا بس، بيروح للسيرفر ويتجرب ويتحفظ في الأسرار، ومابيظهرش تاني
  function keyBox() {
    const inp = h('input', { type: 'password', autocomplete: 'off', placeholder: 'الزق المفتاح هنا', style: 'flex:1;min-width:220px' });
    const msg = h('p', { class: 'small' });
    return h('div', { style: 'margin-top:14px;border-top:1px solid var(--line,#ddd);padding-top:10px' },
      h('h4', {}, `🔑 أو اربط بمفتاح من لوحة ${bot}`),
      h('p', { class: 'small muted' }, (D.state?.via === 'key' ? 'متربط بمفتاح. ' : '') + 'المفتاح بيتحفظ على السيرفر بس، ومحدش في الفريق يقدر يشوفه. ماتبعتهوش في شات أو رسالة.'),
      h('div', { class: 'row' }, inp,
        h('button', { class: 'primary', disabled: !cfg.mcpUrl, onclick: async e => {
          const key = inp.value.trim(); if (!key) return;
          e.target.disabled = true; msg.className = 'small muted'; msg.textContent = 'بيجرّب المفتاح…';
          try { const r = await store.call('csbotAct', { brandId: brand.id, action: 'apiKey', key });
            inp.value = ''; msg.className = 'small'; msg.textContent = `✓ المفتاح شغال (${r.tools} أداة)` + (r.first?.error ? ` بس أول سحبة: ${r.first.error}` : '، وأول سحبة خلصت.');
            await draw();
          } catch (err) { msg.className = 'err small'; msg.textContent = '⚠️ ' + (err.message || err); }
          e.target.disabled = false;
        } }, 'حفظ المفتاح')), msg);
  }

  const qs = new URLSearchParams(location.search);
  if (qs.get('csbot')) { toast(qs.get('csbot') === 'ok' ? `✓ ${bot} اتربط، وأول سحبة شغالة` : '⚠️ الربط ماكملش: ' + (qs.get('m') || '')); ui.tab = 'link'; history.replaceState(null, '', location.pathname + location.hash); }
  await draw();
  return h('div', {}, h('h2', {}, `💬 ${bot}`), bar, body);
}
