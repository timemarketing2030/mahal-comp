// المبيعات وخدمة العملاء جوه المنصة: بيقرا نفس داتا تطبيق المبيعات (Firebase بتاعه) بدخول الشخص نفسه، فمفيش نقل داتا
// والتطبيق القديم شغال جنبه. المرحلة الأولى: شاشات المتابعة (الفريق النهارده، السلات المتروكة، رضا العملاء).
// شغل الموظف اليومي اتنقل كله في «📋 شغلي» (mywork.js)، والتطبيق القديم تاب احتياطي.
import { h, money, empty } from '../../core/ui.js';
import { remoteDb } from '../../core/remote.js';
import { syncSalesTeam } from './team-sync.js';

const AGENT = new Set(['agent', 'sales_agent', 'service_agent']);

const ui = { tab: null, cartF: 'open', satF: 'due', rep: '' };
const ymd = (o = 0) => new Date(Date.now() + 3 * 36e5 + o * 864e5).toISOString().slice(0, 10);
const sum = a => a.reduce((x, k) => x + (+k.total || 0), 0);
const kpi = (label, v, cls = '') => h('div', { class: 'kpi ' + cls }, h('b', {}, v), h('span', {}, label));
const dt = s => s ? new Date(s).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
const wa = p => p ? `https://wa.me/${String(p).replace(/\D/g, '')}` : null;

export async function render(ctx) {
  const { store, brand, role } = ctx;
  const legacy = brand.modules?.sales?.legacyUrl;
  // داتا المبيعات جاية من تطبيق المبيعات المربوط بالبراند (legacyUrl)؛ براند من غيره مايقراش داتا براند تاني
  if (!legacy) return empty('قسم المبيعات محتاج تطبيق مبيعات مربوط بالبراند ده (لينك التطبيق في الإدارة ← إعدادات المبيعات).');
  const tabs = [
    ...(!AGENT.has(role) ? [['team', '👀 الفريق النهارده'], ['carts', '🛒 السلات المتروكة'], ['sat', '⭐ رضا العملاء']] : []),
    ...(nativeOn(brand, ctx.member, ctx.user?.email) ? [['mine', '📋 شغلي']] : []),
    ...(legacy ? [['app', AGENT.has(role) ? (nativeOn(brand, ctx.member, ctx.user?.email) ? '📱 التطبيق القديم (احتياطي)' : '📱 شغلي') : '📱 شغل الموظف القديم']] : [])];
  if (!tabs.length) return empty('القسم ده لسه مش متاح للبراند ده.');
  if (!tabs.some(([k]) => k === ui.tab)) ui.tab = AGENT.has(role) && tabs.some(([k]) => k === 'mine') ? 'mine' : tabs[0][0];
  const bar = h('div', { class: 'tabs' }), body = h('div', { class: 'sales-body' });
  const draw = async () => {
    bar.replaceChildren(...tabs.map(([k, l]) => h('button', { class: k === ui.tab ? 'on' : '', onclick: () => { ui.tab = k; draw(); } }, l)));
    document.body.classList.toggle('legacy-on', ui.tab === 'app' && tabs.length === 1);
    if (ui.tab === 'app') {
      body.replaceChildren(h('div', { class: 'legacy', style: tabs.length > 1 ? 'height:calc(100vh - 150px)' : null },
        h('iframe', { src: legacy, title: 'المبيعات', allow: 'clipboard-write; notifications', 'data-sso': 'sales' }),
        h('button', { class: 'legacy-fab', title: 'قايمة المنصة', onclick: e => { e.stopPropagation(); document.body.classList.toggle('nav-open'); } }, '☰')));
      return;
    }
    body.replaceChildren(h('p', { class: 'muted' }, 'بيحمّل…'));
    try {
      const R = await remoteDb(store, 'sales');
      const team = (await R.one('config', 'team')) || {};
      if (ui.tab === 'mine') { const { myWork } = await import('./mywork.js'); body.replaceChildren(await myWork({ ...R, brandId: brand.id }, team, brand, draw, ctx.viewAs?.email || null)); return; }
      const view = { team: teamView, carts: cartsView, sat: satView }[ui.tab];
      body.replaceChildren(await view(R, team, draw, brand));
    } catch (e) { body.replaceChildren(h('p', { class: 'err' }, '⚠️ مقدرتش أقرا داتا المبيعات: ', e.message)); }
  };
  await draw();
  // الفريق من المنصة: مدير النظام بيتأكد إن فريق التطبيق زي فريق المنصة، وأول مرة بيوافق على الفرق
  const sync = h('div');
  if (ctx.member?.isAdmin || ctx.member?.isOwner) teamSyncBox(store, brand, sync);
  return h('div', { class: 'sales-native' }, sync, bar, body);
}

// «شغلي» جوه المنصة: أساسي للموظفين لما البراند عنده تطبيق مبيعات، والقديم بيفضل تاب احتياطي.
// nativeMyWork=false بيرجّع القديم بس؛ betaReps (لو مكتوبة) بتقصره على موظفين معينين. المدير والمالك بيشوفوه دايمًا.
function nativeOn(brand, member, email) {
  const c = brand.modules?.sales || {};
  if (!c.legacyUrl && !c.betaMyWork) return false;
  if (member?.isAdmin || member?.isOwner) return true;
  if (c.nativeMyWork === false) return false;
  if (member?.isAdmin || member?.isOwner) return true;
  const list = String(c.betaReps || '').split(/[,\s،]+/).map(x => x.trim().toLowerCase()).filter(Boolean);
  return !list.length || list.includes(String(email || member?.email || '').toLowerCase());
}

const repName = (team, e) => team.reps?.[e] || (e ? e.split('@')[0] : '—');
const repChips = (team, draw) => {
  const reps = Object.entries(team.reps || {});
  if (reps.length < 2) return null;
  return h('div', { class: 'chips' }, [['', 'الكل'], ...reps].map(([e, n]) => h('button', { class: ui.rep === e ? 'on primary' : '', onclick: () => { ui.rep = e; draw(); } }, n)));
};

// ───── الفريق النهارده: كل موظف اتواصل مع كام وباع كام ─────
async function teamView(R, team, draw) {
  const { F } = R, today = ymd();
  const [cs, sn, won, fu] = await Promise.all([
    R.list('contacts', F.where('day', '==', today)), R.list('sends', F.where('day', '==', today)).catch(() => []),
    R.list('carts', F.where('outcome', '==', 'won')).catch(() => []), R.list('followups', F.where('status', '==', 'done')).catch(() => [])]);
  const reps = Object.entries(team.reps || {});
  const isToday = s => String(s || '').slice(0, 10) === today || (s && ymd() === new Date(Date.parse(s) + 3 * 36e5).toISOString().slice(0, 10));
  const rows = reps.map(([e, n]) => {
    const c = cs.filter(x => x.rep === e), sold = c.filter(x => x.st === 'sold');
    return { n, contacts: c.length, sends: sn.filter(x => x.rep === e).length, sold: sold.length,
      cartsWon: won.filter(k => k.rep === e && isToday(k.wonAt)).length, sat: fu.filter(f => f.rep === e && isToday(f.doneAt)).length };
  });
  const T = k => rows.reduce((a, r) => a + r[k], 0);
  const dl = team.shiftEnd ? `الدوام لحد ${team.shiftEnd}` : '';
  return h('div', {},
    h('div', { class: 'kpis ads-kpis' }, kpi('تواصل النهارده', T('contacts')), kpi('اتباع من التواصل', T('sold')), kpi('سلات رجعت اشترت', T('cartsWon')), kpi('تقييمات اتعملت', T('sat'))),
    dl ? h('p', { class: 'muted small' }, '⏰ ', dl) : null,
    rows.length ? h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['الموظف', 'تواصل', 'رسايل اتبعتت', 'باع', 'سلات اشترت', 'تقييمات'].map(x => h('th', {}, x)))),
      h('tbody', {}, rows.map(r => h('tr', {}, h('td', {}, r.n), h('td', {}, r.contacts), h('td', {}, r.sends), h('td', {}, r.sold), h('td', {}, r.cartsWon), h('td', {}, r.sat)))))) : empty('مفيش موظفين في فريق المبيعات.'),
    h('p', { class: 'muted small' }, 'الأرقام من تطبيق المبيعات نفسه لحظة ما فتحت الشاشة.'));
}

// ───── السلات المتروكة (آخر 14 يوم) ─────
async function cartsView(R, team, draw) {
  const since = new Date(Date.now() - 14 * 864e5).toISOString();
  let all = (await R.list('carts', R.F.where('created', '>=', since))).sort((a, b) => String(b.created).localeCompare(a.created));
  const sla = Math.max(1, +team.cartSla || 2), late = k => (!k.st || k.st === 'new') && Date.parse(k.created) + sla * 36e5 < Date.now();
  const carts = ui.rep ? all.filter(k => k.rep === ui.rep) : all;
  const open = carts.filter(k => k.outcome === 'open'), won = carts.filter(k => k.outcome === 'won'), lost = carts.filter(k => k.outcome === 'lost');
  const lists = { open, todo: open.filter(k => !k.st || k.st === 'new' || (k.next && k.next <= ymd())), late: open.filter(late), won, lost };
  const reps = Object.entries(team.reps || {});
  const byRep = !ui.rep && reps.length ? h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['الموظف', 'سلات', 'اتواصل', 'متأخرة', 'اشترى', 'قيمة المسترجع'].map(x => h('th', {}, x)))),
    h('tbody', {}, reps.map(([e, n]) => { const m = carts.filter(k => k.rep === e), w = m.filter(k => k.outcome === 'won');
      return h('tr', {}, h('td', {}, n), h('td', {}, m.length), h('td', {}, m.filter(k => k.st && k.st !== 'new').length), h('td', { class: 'neg' }, m.filter(k => k.outcome === 'open' && late(k)).length), h('td', {}, w.length), h('td', {}, money(sum(w), 'SAR'))); })))) : null;
  return h('div', {}, repChips(team, draw),
    h('div', { class: 'kpis ads-kpis' }, kpi('قيمة السلات المفتوحة', money(sum(open), 'SAR')), kpi('سلة مفتوحة', open.length),
      kpi('اشترت', `${won.length} · ${money(sum(won), 'SAR')}`), kpi('نسبة الاسترجاع', (carts.length ? Math.round(100 * won.length / carts.length) : 0) + '%'),
      kpi(`متأخرة (عدّى ${sla} ساعة من غير تواصل)`, lists.late.length, lists.late.length ? 'neg' : '')),
    byRep,
    h('div', { class: 'chips' }, [['open', 'المفتوحة'], ['todo', 'محتاجة تواصل'], ['late', 'متأخرة'], ['won', 'اشترت'], ['lost', 'ما اشترتش']].map(([k, l]) =>
      h('button', { class: ui.cartF === k ? 'on primary' : '', onclick: () => { ui.cartF = k; draw(); } }, `${l} (${lists[k].length})`))),
    lists[ui.cartF].length ? h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['العميل', 'القيمة', 'المنتجات', 'الموظف', 'الحالة', 'اتعملت', ''].map(x => h('th', {}, x)))),
      h('tbody', {}, lists[ui.cartF].slice(0, 200).map(k => h('tr', {},
        h('td', {}, k.n || 'عميل', h('small', { class: 'muted' }, ' ', k.c || '')), h('td', {}, money(k.total, 'SAR')),
        h('td', { class: 'small' }, (k.items || []).map(x => x.n).slice(0, 3).join('، ')), h('td', {}, repName(team, k.rep)),
        h('td', {}, k.outcome === 'won' ? h('span', { class: 'pill green' }, k.wonCheck === 'self' ? 'اشترى لوحده' : 'اشترى') : k.outcome === 'lost' ? h('span', { class: 'pill gray' }, 'ما اشترى') :
          late(k) ? h('span', { class: 'pill red' }, 'متأخرة') : h('span', { class: 'pill orange' }, k.st && k.st !== 'new' ? 'اتواصل' : 'مفتوحة')),
        h('td', { class: 'small muted' }, dt(k.created)),
        h('td', {}, wa(k.p) ? h('a', { href: wa(k.p), target: '_blank', rel: 'noopener' }, 'واتساب') : '')))))) : empty('مفيش سلات هنا.'));
}

// ───── رضا العملاء (آخر 60 يوم) ─────
async function satView(R, team, draw) {
  const all = await R.list('followups', R.F.where('due', '>=', ymd(-60)));
  const fus = ui.rep ? all.filter(f => f.rep === ui.rep) : all, today = ymd();
  const done = fus.filter(f => f.status === 'done' && f.rating), avg = done.length ? done.reduce((a, f) => a + f.rating, 0) / done.length : 0;
  const comp = fus.filter(f => f.complaint && f.complaintStatus !== 'closed');
  const lists = { due: fus.filter(f => f.status === 'open' && f.due <= today).sort((a, b) => a.due.localeCompare(b.due)),
    soon: fus.filter(f => (f.status === 'open' && f.due > today) || f.status === 'wait'),
    done: fus.filter(f => f.status !== 'open' && f.status !== 'wait').sort((a, b) => String(b.doneAt || '').localeCompare(a.doneAt || '')), comp };
  const reps = Object.entries(team.reps || {});
  const byRep = !ui.rep && reps.length ? h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['الموظف', 'مستحقة', 'متأخرة', 'اتعملت', 'متوسط التقييم'].map(x => h('th', {}, x)))),
    h('tbody', {}, reps.map(([e, n]) => { const m = fus.filter(f => f.rep === e), d = m.filter(f => f.status === 'done' && f.rating);
      return h('tr', {}, h('td', {}, n), h('td', {}, m.filter(f => f.status === 'open' && f.due <= today).length), h('td', { class: 'neg' }, m.filter(f => f.status === 'open' && f.due < today).length),
        h('td', {}, m.filter(f => f.status !== 'open').length), h('td', {}, d.length ? (d.reduce((a, f) => a + f.rating, 0) / d.length).toFixed(1) + ' ★' : '—')); })))) : null;
  return h('div', {}, repChips(team, draw),
    h('div', { class: 'kpis ads-kpis' }, kpi('متوسط التقييم', avg ? avg.toFixed(1) + ' ★' : '—'), kpi('تقييم', done.length),
      kpi('راضيين (4–5 نجوم)', (done.length ? Math.round(100 * done.filter(f => f.rating >= 4).length / done.length) : 0) + '%'),
      kpi('شكاوى مفتوحة', comp.length, comp.length ? 'neg' : ''), kpi('مستحقة النهارده', lists.due.length)),
    byRep,
    h('div', { class: 'chips' }, [['due', 'مستحقة'], ['soon', 'الجاية'], ['done', 'اتعملت'], ['comp', 'الشكاوى']].map(([k, l]) =>
      h('button', { class: ui.satF === k ? 'on primary' : '', onclick: () => { ui.satF = k; draw(); } }, `${l} (${lists[k].length})`))),
    lists[ui.satF].length ? h('div', { class: 'table-wrap' }, h('table', {},
      h('thead', {}, h('tr', {}, ['العميل', 'الطلب', 'الموظف', 'المعاد', 'التقييم', 'ملاحظة', ''].map(x => h('th', {}, x)))),
      h('tbody', {}, lists[ui.satF].slice(0, 200).map(f => h('tr', {},
        h('td', {}, f.n || 'عميل', h('small', { class: 'muted' }, ' ', f.c || '')), h('td', {}, f.order || ''), h('td', {}, repName(team, f.rep)),
        h('td', { class: f.status === 'open' && f.due < today ? 'neg' : '' }, f.due || ''),
        h('td', {}, f.rating ? '★'.repeat(f.rating) : '—'),
        h('td', { class: 'small' }, f.complaint ? '⚠️ ' + (f.complaintText || f.note || 'شكوى') : (f.note || '')),
        h('td', {}, wa(f.p) ? h('a', { href: wa(f.p), target: '_blank', rel: 'noopener' }, 'واتساب') : '')))))) : empty('مفيش حاجة هنا.'));
}

async function teamSyncBox(store, brand, box) {
  try {
    const r = await syncSalesTeam(store, brand.id);
    if (r.ok) return;
    if (r.problems) { box.replaceChildren(h('div', { class: 'acc-warn' }, h('p', {}, '⚠️ فريق المبيعات في المنصة ناقص فمش هيتنقل للتطبيق: ', r.problems.join(' '), ' (الإدارة ← الفريق ← «المبيعات وخدمة العملاء»).'))); return; }
    if (r.needsAdopt) {
      const go = h('button', { class: 'primary', onclick: async () => {
        go.disabled = true;
        try { await syncSalesTeam(store, brand.id, { force: true }); box.replaceChildren(h('p', { class: 'small' }, '✅ فريق التطبيق بقى بييجي من المنصة. أي تعديل في الإدارة ← الفريق بيوصله لوحده.')); }
        catch (e) { go.disabled = false; alert(e.message); }
      } }, 'خلّي فريق المنصة هو الأساس');
      box.replaceChildren(h('div', { class: 'acc-warn' },
        h('p', {}, '👥 فريق تطبيق المبيعات لسه بيتعدّل من جوه التطبيق. خليه ييجي من فريق المنصة (الإدارة ← الفريق)؟', r.diff.length ? ' اللي هيتغير:' : ' مفيش اختلاف.'),
        r.diff.length ? h('ul', { class: 'small' }, r.diff.map(d => h('li', { dir: 'auto' }, `${d.email}: ${d.from || 'مش موجود'} ← ${d.to || 'هيتشال'}`))) : null, go));
    }
  } catch (e) { console.warn('sales team sync', e); }
}
