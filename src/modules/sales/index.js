// المبيعات وخدمة العملاء جوه المنصة. الداتا في brands/<b>/m/sales/… لما modules.sales.native، وقبل النقل (move.js) من قاعدة
// التطبيق القديم بدخول الشخص نفسه. شاشات المتابعة هنا (السلات المتروكة، رضا العملاء)، وشاشات المدير في manage.js.
// شغل الموظف اليومي اتنقل كله في «📋 شغلي» (mywork.js)، والتطبيق القديم تاب احتياطي.
import { h, money, empty } from '../../core/ui.js';
import { uiError } from '../../core/dialog.js';
import { remoteDb, salesNative, salesReady } from '../../core/remote.js';
import { storeName } from '../../core/store-name.js';
import { syncSalesTeam } from './team-sync.js';
import { byPriority, cartLate, cartNew, cartTodo, slaHours, normP } from './rep-model.js';

const AGENT = new Set(['agent', 'sales_agent', 'service_agent']);

const ui = { tab: null, cartF: 'open', satF: 'due', rep: '', board: '' };
const ymd = (o = 0) => new Date(Date.now() + 3 * 36e5 + o * 864e5).toISOString().slice(0, 10);
const sum = a => a.reduce((x, k) => x + (+k.total || 0), 0);
const kpi = (label, v, cls = '') => h('div', { class: 'kpi ' + cls }, h('b', {}, v), h('span', {}, label));
const dt = s => s ? new Date(s).toLocaleString('ar-EG', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
const wa = p => p ? `https://wa.me/${String(p).replace(/\D/g, '')}` : null;

export async function render(ctx) {
  const { store, brand, role } = ctx;
  const legacy = brand.modules?.sales?.legacyUrl, native = salesNative(brand);
  // الداتا من قاعدة المنصة (native)، أو من تطبيق المبيعات القديم المربوط بالبراند (legacyUrl) لحد ما تتنقل
  if (!salesReady(brand)) return empty('بيانات المبيعات لسه مش متفعّلة للبراند ده. فعّل «بيانات المبيعات جوه المنصة» من إدارة البراند ← إعدادات مدير النظام.');
  const tabs = [
    ...(!AGENT.has(role) ? [['team', '👀 الفريق النهارده'], ['week', '📅 الأسبوع والشهر'], ['report', '📑 تقارير التواصل'], ['carts', '🛒 السلات المتروكة'], ['sat', '⭐ رضا العملاء'], ['leads', '🔁 المتابعات'], ['search', '🔎 عميل رد؟'], ['manage', '🛠️ إدارة'], ['lib', '📚 المكتبة']] : []),
    ...(nativeOn(brand, ctx.member, ctx.user?.email) ? [['mine', AGENT.has(role) ? '📋 شغلي' : '📋 شاشة الموظف']] : []),
    ...(legacy && !native && !brand.modules.sales.hideLegacy ? [['app', AGENT.has(role) ? (nativeOn(brand, ctx.member, ctx.user?.email) ? '📱 التطبيق القديم (احتياطي)' : '📱 شغلي') : '📱 شغل الموظف القديم']] : []),
    ...(legacy && ctx.member?.isAdmin && !ctx.viewAs ? [['move', '🚚 نقل البيانات']] : [])];
  if (!tabs.length) return empty('القسم ده لسه مش متاح للبراند ده.');
  if (!tabs.some(([k]) => k === ui.tab)) ui.tab = AGENT.has(role) && tabs.some(([k]) => k === 'mine') ? 'mine' : tabs[0][0];
  const bar = h('div', { class: 'tabs' }), body = h('div', { class: 'sales-body' });
  // التعديل لمدير القسم بنفسه: «شوف بعينه» والمالك المراقب والمتابع قراية بس
  const canWrite = role === 'manager' && !ctx.viewAs && !(ctx.member?.isOwner && !ctx.member?.isAdmin);
  const draw = async to => {
    if (typeof to === 'string' && tabs.some(([k]) => k === to)) ui.tab = to;
    bar.replaceChildren(...tabs.map(([k, l]) => h('button', { class: k === ui.tab ? 'on' : '', onclick: () => { ui.tab = k; draw(); } }, l)));
    document.body.classList.toggle('legacy-on', ui.tab === 'app' && tabs.length === 1);
    if (ui.tab === 'app') {
      body.replaceChildren(h('div', { class: 'legacy', style: tabs.length > 1 ? 'height:calc(100vh - 150px)' : null },
        h('iframe', { src: legacy, title: 'المبيعات', allow: 'clipboard-write; notifications', 'data-sso': 'sales' }),
        h('button', { class: 'legacy-fab', title: 'قايمة المنصة', onclick: e => { e.stopPropagation(); document.body.classList.toggle('nav-open'); } }, '☰')));
      return;
    }
    if (ui.tab === 'move') { body.replaceChildren((await import('./move.js')).moveView({ store, brand })); return; }
    body.replaceChildren(h('p', { class: 'muted' }, 'بيحمّل…'));
    try {
      const R = await remoteDb(store, 'sales', brand);
      const team = (await R.one('config', 'team')) || {};
      if (ui.tab === 'mine') { const { el, bar: pick } = await board(R, team, brand, draw, ctx, !AGENT.has(role)); if (ui.tab === 'mine') body.replaceChildren(...[pick, el].filter(Boolean)); return; }
      const MG = { team: 'dayView', week: 'weekView', report: 'reportView', manage: 'manageView', lib: 'libView' }[ui.tab];
      if (MG) { const tab = ui.tab, el = await (await import('./manage.js'))[MG]({ R, team, draw, brand, canWrite }); if (ui.tab === tab) body.replaceChildren(el); return; }
      const tab = ui.tab, el = await { carts: cartsView, sat: satView, leads: leadsTab, search: searchTab }[tab](R, team, draw, { canWrite, name: ctx.member?.name, K: await import('./cards.js') });
      if (ui.tab === tab) body.replaceChildren(el);
    } catch (e) { body.replaceChildren(h('p', { class: 'err' }, '⚠️ مقدرتش أقرا داتا المبيعات: ', e.message)); }
  };
  await draw();
  // مبيعات السيلز في الحسابات: مدير المبيعات بيحدّث الطلبات اللي اتعلّمت «اشترى» (مرة في الساعة، في الخلفية)
  if (!ctx.viewAs) import('./attrib.js').then(A => A.canSyncAttrib(brand, ctx.member) && A.syncSalesAttrib(store, brand)).catch(e => console.warn('salesAttr', e));
  // الفريق من المنصة: مدير النظام بيتأكد إن فريق التطبيق زي فريق المنصة، وأول مرة بيوافق على الفرق
  const sync = h('div'), ask = h('div'), srv = h('p', { class: 'small muted' });
  if (role === 'manager') serverLine(store, brand, srv);
  // طلبات «شراء خارجي» اللي الموظفين بعتوها ومستنية موافقة
  if (role === 'manager') (async () => { const R = await remoteDb(store, 'sales', brand), team = (await R.one('config', 'team')) || {};
    await (await import('./ext-order.js')).approvals({ R, team, brand, canWrite, redraw: () => { if (ui.tab === 'manage') draw(); } }, ask); })().catch(e => console.warn('ext orders', e));
  if (ctx.member?.isAdmin || ctx.member?.isOwner) teamSyncBox(store, brand, sync);
  return h('div', { class: 'sales-native' }, sync, srv, ask, bar, body);
}

// حالة قراية السيرفر لداتا المبيعات (salesPull): نسب البيع والتقارير بتتحسب من غير ما حد يفتح الشاشة
async function serverLine(store, brand, el) {
  const s = (await store.mdocs(brand.id, 'sales', 'status').catch(() => [])).find(d => d.id === 'server');
  if (!s) return;
  const late = !s.attrAt || Date.now() - Date.parse(s.attrAt) > 3 * 36e5;
  el.classList.toggle('err', !s.ok || late);
  el.textContent = s.ok && !late ? `🤖 السيرفر قرا المبيعات ${dt(s.attrAt)} · ${s.orders} طلب باسم الموظفين${s.sync && !s.sync.dry ? (s.sync.error ? ' · ⚠️ سحب ' + storeName() + ' وقف: ' + s.sync.error : ' · سحب ' + storeName() + ' ' + dt(s.sync.at)) : ''}` : `⚠️ السيرفر مش قادر يقرا داتا المبيعات${s.attrAt ? ' من ' + dt(s.attrAt) : ''}. ${s.error || ''}`;
}

// «شغلي» جوه المنصة: أساسي للموظفين لما البراند عنده تطبيق مبيعات، والقديم بيفضل تاب احتياطي.
// nativeMyWork=false بيرجّع القديم بس؛ betaReps (لو مكتوبة) بتقصره على موظفين معينين. المدير والمالك بيشوفوه دايمًا.
function nativeOn(brand, member, email) {
  const c = brand.modules?.sales || {};
  if (salesNative(brand)) return true; // البيانات في المنصة: مفيش قديم يرجعوله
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

// شاشة الموظف: كل واحد بيفتح شغله، والمدير بيختار أي موظف ويشوف لوحته زي ما هو شايفها (قراية بس)
async function board(R, team, brand, draw, ctx, canPick) {
  const { myWork } = await import('./mywork.js');
  const me = String(R.email || '').toLowerCase(), reps = Object.entries(team.reps || {}), RB = { ...R, brandId: brand.id };
  if (ctx.viewAs?.email || !canPick || !reps.length) return { el: await myWork(RB, team, brand, draw, ctx.viewAs?.email || null) };
  const cur = team.reps[ui.board] ? ui.board : team.reps[me] ? me : reps[0][0];
  return { el: await myWork(RB, team, brand, draw, cur === me ? null : cur),
    bar: h('div', { class: 'chips', style: 'margin-bottom:10px' }, h('span', { class: 'small muted' }, 'لوحة:'), reps.map(([e, n]) => h('button', { class: cur === e ? 'on primary' : '', onclick: () => { ui.board = e; draw(); } }, e === me ? n + ' (إنت)' : n))) };
}

// كروت المدير: أول 60 وبعدها «اعرض أكتر»
function cardList(L, card, none) {
  if (!L.length) return empty(none);
  const box = h('div', { class: 'cards' }), more = h('button', { class: 'btn', type: 'button', style: 'width:100%' }); let n = 0;
  const add = () => { box.append(...L.slice(n, n + 60).map(card)); n += 60; more.style.display = n < L.length ? '' : 'none'; more.textContent = `اعرض أكتر (فاضل ${Math.max(0, L.length - n)})`; };
  more.onclick = add; add();
  return h('div', { class: 'sw wide' }, box, more);
}
const filters = (list, cur, set) => h('div', { class: 'chips', style: 'margin-bottom:10px' }, list.map(([k, l, n]) => h('button', { class: cur === k ? 'on primary' : '', onclick: () => set(k) }, `${l} (${n})`)));

// ───── السلات المتروكة (آخر 14 يوم) ─────
async function cartsView(R, team, draw, { K }) {
  const since = new Date(Date.now() - 14 * 864e5).toISOString(), today = ymd();
  const all = (await R.list('carts', R.F.where('created', '>=', since))).sort((a, b) => String(b.created).localeCompare(a.created));
  const sla = slaHours(team), late = k => cartLate(k, team, today);
  const carts = ui.rep ? all.filter(k => k.rep === ui.rep) : all;
  const by = o => carts.filter(k => k.outcome === o), open = by('open'), won = by('won');
  const lists = { open, todo: byPriority(open.filter(k => cartTodo(k, today))), late: open.filter(late), won, lost: by('lost'), all: carts };
  const C = K.makeCards({ R, team, today });
  const reps = Object.entries(team.reps || {});
  const byRep = !ui.rep && reps.length ? h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['الموظف', 'سلات', 'اتواصل', 'متأخرة', 'اشترى', 'قيمة المسترجع'].map(x => h('th', {}, x)))),
    h('tbody', {}, reps.map(([e, n]) => { const m = carts.filter(k => k.rep === e), w = m.filter(k => k.outcome === 'won');
      return h('tr', {}, h('td', {}, n), h('td', {}, m.length), h('td', {}, m.filter(k => !cartNew(k)).length), h('td', { class: 'neg' }, m.filter(late).length), h('td', {}, w.length), h('td', {}, money(sum(w)))); })))) : null;
  return h('div', {}, repChips(team, draw),
    h('div', { class: 'kpis ads-kpis' }, kpi('قيمة السلات المفتوحة', money(sum(open))), kpi('سلة مفتوحة', open.length), kpi('سلة جديدة النهارده', carts.filter(k => k.created && new Date(Date.parse(k.created) + 3 * 36e5).toISOString().slice(0, 10) === today).length),
      kpi('اشترت', `${won.length} · ${money(sum(won))}`), kpi('نسبة الاسترجاع', (carts.length ? Math.round(100 * won.length / carts.length) : 0) + '%'),
      kpi(`متأخرة (عدّى ${sla} ساعة من غير تواصل، أو معاد متابعتها فات)`, lists.late.length, lists.late.length ? 'neg' : '')),
    byRep, filters([['open', 'المفتوحة'], ['todo', 'محتاجة تواصل'], ['late', 'متأخرة'], ['won', 'اشترت'], ['lost', 'ما اشترتش'], ['all', 'الكل']].map(([k, l]) => [k, l, lists[k].length]), ui.cartF, k => { ui.cartF = k; draw(); }),
    cardList(lists[ui.cartF], C.cart, 'مفيش سلات هنا.'));
}

// ───── رضا العملاء (آخر 60 يوم) ─────
async function satView(R, team, draw, { canWrite, K }) {
  const all = await R.list('followups', R.F.where('due', '>=', ymd(-60)));
  const fus = ui.rep ? all.filter(f => f.rep === ui.rep) : all, today = ymd();
  const done = fus.filter(f => f.status === 'done' && f.rating), avg = done.length ? done.reduce((a, f) => a + f.rating, 0) / done.length : 0;
  const comp = fus.filter(f => f.complaint && f.complaintStatus !== 'closed');
  const lists = { due: fus.filter(f => f.status === 'open' && f.due <= today).sort((a, b) => a.due.localeCompare(b.due)),
    soon: fus.filter(f => (f.status === 'open' && f.due > today) || f.status === 'wait'),
    done: fus.filter(f => f.status !== 'open' && f.status !== 'wait').sort((a, b) => String(b.doneAt || '').localeCompare(a.doneAt || '')), comp };
  const C = K.makeCards({ R, team, today, canClose: canWrite, redraw: draw });
  const reps = Object.entries(team.reps || {});
  const byRep = !ui.rep && reps.length ? h('div', { class: 'table-wrap' }, h('table', {},
    h('thead', {}, h('tr', {}, ['الموظف', 'مستحقة', 'متأخرة', 'اتعملت', 'متوسط التقييم'].map(x => h('th', {}, x)))),
    h('tbody', {}, reps.map(([e, n]) => { const m = fus.filter(f => f.rep === e), d = m.filter(f => f.status === 'done' && f.rating);
      return h('tr', {}, h('td', {}, n), h('td', {}, m.filter(f => f.status === 'open' && f.due <= today).length), h('td', { class: 'neg' }, m.filter(f => f.status === 'open' && f.due < today).length),
        h('td', {}, m.filter(f => f.status !== 'open' && f.status !== 'wait').length), h('td', {}, d.length ? (d.reduce((a, f) => a + f.rating, 0) / d.length).toFixed(1) + ' ★' : '—')); })))) : null;
  return h('div', {}, repChips(team, draw),
    h('div', { class: 'kpis ads-kpis' }, kpi('متوسط التقييم', avg ? avg.toFixed(1) + ' ★' : '—'), kpi('تقييم', done.length),
      kpi('راضيين (4–5 نجوم)', (done.length ? Math.round(100 * done.filter(f => f.rating >= 4).length / done.length) : 0) + '%'),
      kpi('شكاوى مفتوحة', comp.length, comp.length ? 'neg' : ''), kpi('مستحقة النهارده', lists.due.length)),
    byRep, filters([['due', 'مستحقة'], ['soon', 'الجاية'], ['done', 'اتعملت'], ['comp', 'الشكاوى']].map(([k, l]) => [k, l, lists[k].length]), ui.satF, k => { ui.satF = k; draw(); }),
    cardList(lists[ui.satF], C.sat, 'مفيش حاجة هنا.'));
}

// ───── متابعات الفريق ─────
async function leadsTab(R, team, draw, { canWrite, K }) {
  const all = await R.list('leads', ...(ui.rep ? [R.F.where('rep', '==', ui.rep)] : []));
  if (canWrite) K.expireLeads(R, all, ymd());
  return h('div', {}, repChips(team, draw), h('div', { class: 'sw wide' }, K.makeCards({ R, team }).leadsView(all, ui.rep ? 'متابعات ' + repName(team, ui.rep) : 'متابعات الفريق')));
}

// ───── عميل رد على الواتساب؟ + الردود المحوّلة ─────
async function searchTab(R, team, draw, { canWrite, name, K }) {
  const em = String(R.email || '').toLowerCase();
  return h('div', { class: 'sw' }, K.searchBox({ R, team, em, name: name || repName(team, em), normP, canSend: canWrite }), await K.repliesBoard(R, team));
}

async function teamSyncBox(store, brand, box) {
  try {
    const r = await syncSalesTeam(store, brand);
    if (r.ok) return;
    if (r.problems) { box.replaceChildren(h('div', { class: 'acc-warn' }, h('p', {}, '⚠️ فريق المبيعات في المنصة ناقص فالتوزيع مش هيتحدّث: ', r.problems.join(' '), ' (الإدارة ← الفريق ← «المبيعات وخدمة العملاء»).'))); return; }
    if (r.needsAdopt) {
      const go = h('button', { class: 'primary', onclick: async () => {
        go.disabled = true;
        try { await syncSalesTeam(store, brand, { force: true }); box.replaceChildren(h('p', { class: 'small' }, '✅ فريق التطبيق بقى بييجي من المنصة. أي تعديل في الإدارة ← الفريق بيوصله لوحده.')); }
        catch (e) { go.disabled = false; uiError(e.message); }
      } }, 'خلّي فريق المنصة هو الأساس');
      box.replaceChildren(h('div', { class: 'acc-warn' },
        h('p', {}, '👥 فريق تطبيق المبيعات لسه بيتعدّل من جوه التطبيق. خليه ييجي من فريق المنصة (الإدارة ← الفريق)؟', r.diff.length ? ' اللي هيتغير:' : ' مفيش اختلاف.'),
        r.diff.length ? h('ul', { class: 'small' }, r.diff.map(d => h('li', { dir: 'auto' }, `${d.email}: ${d.from || 'مش موجود'} ← ${d.to || 'هيتشال'}`))) : null, go));
    }
  } catch (e) { console.warn('sales team sync', e); }
}
