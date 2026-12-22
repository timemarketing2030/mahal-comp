// «🤖 الذكاء الاصطناعي»: (1) زيارات ومبيعات جاية من ChatGPT وإخوته (أناليتكس) (2) جولات القياس: نفس الأسئلة كل شهر، ذكرونا ولا لأ.
// الأسئلة: m/seo/aiq/list {items:[…]} · الجولات: m/seo/ai/<id> {date, engine, asked, mentioned, linked, rivals, missed, note}
import { h, empty } from '../../core/ui.js';
import { uiAlert, uiError } from '../../core/dialog.js';
import { n0, delta, kpi, kpis, table, bars, pageLink, call, loader, canEdit } from './parts.js';

const ENGINES = ['ChatGPT', 'جيميناي', 'بربلكسيتي', 'وضع الذكاء في جوجل', 'كلود', 'كوبايلوت'];
const rate = r => r.asked ? Math.round((r.mentioned / r.asked) * 100) : 0;

export function aiTab(ctx) {
  const rounds = h('div', {}); drawRounds(ctx, rounds);
  return h('div', {}, h('h3', {}, '📊 زيارات جاية من أدوات الذكاء الاصطناعي'), loader(async fresh => {
    const r = await call(ctx.store, ctx.brand.id, 'ai', { fresh });
    if (!r.linked || r.noGa) return h('p', { class: 'muted' }, 'أناليتكس مش متربط بالبراند ده. اربطه من الإدارة ← «🔎 سيرش كونسول وأناليتكس».');
    return [
      h('p', { class: 'muted small' }, `من ${r.from} لـ ${r.to} · الرقم الحقيقي أكبر: اللي بينسخ اسم المتجر ويفتحه بنفسه بيتحسب «مباشر»، وملخصات الذكاء في جوجل بتتحسب ضمن بحث جوجل.`),
      kpis(kpi('زيارات', n0(r.total.sessions), delta(r.total.sessions, r.prev.sessions)), kpi('زوار', n0(r.total.totalUsers), delta(r.total.totalUsers, r.prev.totalUsers)),
        kpi('أحداث مهمة', n0(r.total.keyEvents), delta(r.total.keyEvents, r.prev.keyEvents)), kpi('إيراد', n0(r.total.purchaseRevenue), delta(r.total.purchaseRevenue, r.prev.purchaseRevenue))),
      r.months.some(m => m.sessions) ? bars('الزيارات شهر بشهر', r.months.map(m => ({ k: m.month, v: m.sessions })), 'زيارة') : null,
      table('الأدوات', ['الأداة', 'الزيارات', 'الفترة اللي قبلها', 'أحداث مهمة', 'إيراد'], r.engines.map(e => [e.name, n0(e.sessions), n0(e.prevSessions), n0(e.keyEvents), n0(e.purchaseRevenue)])) || empty('مفيش زيارات من أدوات الذكاء الاصطناعي في الفترة دي.'),
      table('الصفحات اللي بيبعتوا عليها', ['الصفحة', 'الزيارات', 'إيراد'], r.pages.map(p => [pageLink(p.key), n0(p.sessions), n0(p.purchaseRevenue)]))];
  }), h('h3', {}, '🧪 جولات القياس'), rounds);
}

async function drawRounds(ctx, box) {
  const { store, brand, role } = ctx;
  let list, qs;
  try {
    const [a, q] = await Promise.all([store.mdocs(brand.id, 'seo', 'ai'), store.mdocs(brand.id, 'seo', 'aiq')]);
    list = a.filter(x => !x.deleted).sort((x, y) => String(y.date).localeCompare(String(x.date))); qs = q.find(x => x.id === 'list')?.items || [];
  } catch (e) { box.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + e.message)); return; }
  const redraw = () => drawRounds(ctx, box), edit = canEdit(role), form = h('div', {});
  const last = ENGINES.map(e => { const x = list.filter(r => r.engine === e); return x.length ? [e, x[0], x[1]] : null; }).filter(Boolean);
  box.replaceChildren(...[
    h('p', { class: 'muted small' }, 'مرة كل شهر: اسأل كل أداة نفس الأسئلة في محادثة مؤقتة جديدة لكل سؤال، من غير ما تكتب اسم المتجر، وعلّم اللي ذكرونا فيه.'),
    last.length ? kpis(last.map(([e, a, b]) => kpi(e, rate(a) + '%', b ? delta(rate(a), rate(b)) : null, `ذكرونا في ${a.mentioned} من ${a.asked} · ${a.date}`))) : empty('مفيش جولات متسجلة لسه.'),
    edit ? h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: () => form.replaceChildren(roundForm(ctx, qs, redraw)) }, '➕ سجّل جولة'),
      h('button', { class: 'btn', onclick: () => form.replaceChildren(questionsForm(ctx, qs, redraw)) }, `📝 الأسئلة (${qs.length})`)) : null, form,
    table('كل الجولات', ['التاريخ', 'الأداة', 'ذكرونا', 'حطوا لينكنا', 'مين ظهر بدالنا', 'ملاحظة'], list.map(r => [r.date, r.engine, `${r.mentioned} من ${r.asked}`, r.linked == null ? '—' : n0(r.linked), r.rivals || '—',
      h('span', {}, r.note || '', r.missed?.length ? h('details', {}, h('summary', { class: 'small' }, `الأسئلة اللي مش ظاهرين فيها (${r.missed.length})`), h('ul', { class: 'small' }, r.missed.map(x => h('li', {}, x)))) : null)])),
  ].filter(Boolean));
}

function questionsForm({ store, brand }, qs, done) {
  const t = h('textarea', { rows: 10, style: 'width:100%', placeholder: 'سؤال في كل سطر، زي ما العميل بيكتبه' }); t.value = qs.join('\n');
  return h('div', { class: 'card' }, h('h4', {}, 'أسئلة القياس'), h('p', { class: 'muted small' }, 'خليها ثابتة من شهر لشهر عشان المقارنة تبقى صح. من غير اسم المتجر.'), t,
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: async () => {
      const items = [...new Set(t.value.split('\n').map(x => x.trim()).filter(Boolean))].slice(0, 100);
      try { await store.setMdoc(brand.id, 'seo', 'aiq', 'list', { items }); done(); } catch (e) { uiError(e.message); }
    } }, '💾 احفظ')));
}

function roundForm({ store, brand }, qs, done) {
  const date = h('input', { type: 'date', value: new Date(Date.now() + 3 * 36e5).toISOString().slice(0, 10) }), engine = h('select', {}, ENGINES.map(e => h('option', { value: e }, e)));
  const num = () => h('input', { type: 'number', min: 0, inputmode: 'numeric' });
  const asked = num(), men = num(), lnk = num(), rivals = h('input', { placeholder: 'أسامي المتاجر بفاصلة' }), note = h('input', {});
  const f = (l, x) => h('label', { class: 'field' }, l, x);
  const marks = qs.map(q => ({ q, m: h('input', { type: 'checkbox' }), l: h('input', { type: 'checkbox' }) }));
  return h('div', { class: 'card' }, h('h4', {}, 'جولة جديدة'), h('div', { class: 'row' }, f('التاريخ', date), f('الأداة', engine), qs.length ? null : [f('عدد الأسئلة', asked), f('ذكرونا في', men), f('حطوا لينكنا في', lnk)], f('مين ظهر بدالنا', rivals), f('ملاحظة', note)),
    qs.length ? table('', ['السؤال', 'ذكرونا؟', 'لينكنا؟'], marks.map(x => [x.q, x.m, x.l])) : h('p', { class: 'muted small' }, 'لو كتبت الأسئلة الأول من «📝 الأسئلة» هتعلّم عليها هنا بدل ما تكتب الأعداد.'),
    h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: async () => {
      const d = qs.length ? { asked: qs.length, mentioned: marks.filter(x => x.m.checked).length, linked: marks.filter(x => x.l.checked).length, missed: marks.filter(x => !x.m.checked).map(x => x.q) }
        : { asked: +asked.value || 0, mentioned: +men.value || 0, linked: +lnk.value || 0 };
      if (!date.value || !d.asked || d.mentioned > d.asked || d.linked > d.asked) { uiAlert('راجع الأرقام: لازم تاريخ وعدد أسئلة، والباقي مايزيدش عنه.', { tone: 'warn' }); return; }
      try { await store.setMdoc(brand.id, 'seo', 'ai', `r${Date.now().toString(36)}`, { date: date.value, engine: engine.value, ...d, rivals: rivals.value.trim(), note: note.value.trim() }); done(); } catch (e) { uiError(e.message); }
    } }, '💾 احفظ الجولة')));
}
