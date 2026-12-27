// لوحة «الأمين العام»: «متابعة الفريق» بصلاحيات أكبر ومعاها مديرين البراندات (طلب اسلام 2026-12-27).
// فوق: كل المهام في كل البراندات بالأرقام و«فكّر كل المتأخرين». بعدها كارت لكل براند: بيعه (للي ليه الحسابات)، مديره (داوم؟ وعليه إيه ونجاح برانده)،
// فريقه واحد واحد (حضور، مفتوح ومتأخر، أداء)، والحاجات الواقفة فيه.
// وتحت: المهام بالشخص (follow.js) مع فكّره / اعتمد / رجّعها. لمدير النظام على كل البراندات، ولأي حد عليه brands[b].secretary على برانداته.
import { h, card, empty, brandLogo, money } from '../core/ui.js';
import { uiConfirm, uiAlert } from '../core/dialog.js';
import { seesSecretary, isSecretary, roleIn } from '../core/permissions.js';
import { taskStage } from '../core/task-stage.js';
import { chatAbout } from '../core/chat.js';
import { isOnline } from './sessions-view.js';
import { managersOf, brandSuccess, successText } from './star/brand-success.js';
import { collectTasks } from './home.js';
import { teamWork } from './follow.js';

const low = e => String(e || '').toLowerCase();
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
const hm = iso => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(new Date(iso));

// أرقام المهام: المفتوح، اللي لسه مااستلمش، المتأخر، واللي خلص ومستني اعتماد
export function taskCounts(tasks, day) {
  const open = tasks.filter(t => !t.done && !t.cancelled);
  return { all: open.length, wait: open.filter(t => ['new', 'viewed'].includes(taskStage(t).key)).length,
    late: open.filter(t => t.due && String(t.due).slice(0, 10) < day).length, done: tasks.filter(t => t.done && !t.approvedAt && !t.cancelled).length };
}
// ألوان الرسم على الخلفية الغامقة: أزرق للي في ميعاده، وأحمر الحالة للمتأخر (ومعاه اسمه في المفتاح، مش اللون لوحده)
const C = { ok: '#338ced', late: '#dc3c3d' };
const KINDS = [['all', 'مفتوحة', 'blue'], ['late', 'متأخرة', 'red'], ['wait', 'لسه مااستلموش', 'orange'], ['done', 'مستنية اعتماد', 'green']];

export async function render({ store, member, brands: mine, user }) {
  if (!seesSecretary(member)) return card('الأمين العام', empty('اللوحة دي للأمين العام ومدير النظام بس.'));
  const brands = member.isAdmin ? mine : mine.filter(b => isSecretary(member, b.id));
  const me = low(user.email), ro = !!user.realEmail, day = today();
  const stats = h('div', { class: 'sgd-tiles' }), charts = h('div', { class: 'sgd-charts' }), clock = h('span', { class: 'sgd-clock' }), cards = h('div', { class: 'sg-brands' }, h('div', { class: 'muted small' }, 'بيحمّل…')), tabs = h('div', { class: 'tabs' });
  const teamHead = h('h3', { class: 'tk-team-h' }, '👁️ المهام بالشخص');
  let tasks = [], people = [], ses = null, pick = null, who = null, acc = null, perf = [], margin;
  const bulk = h('div', { class: 'sg-bulk' });
  const stuck = new Map();

  const monthName = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long' }).format(new Date(day.slice(0, 7) + '-15T12:00:00Z'));
  // تلميح واحد للرسمتين: القيمة الأول وبعدها الاسم. بيظهر مع الماوس والتركيز بالكيبورد واللمس
  const tipEl = h('div', { class: 'sgd-tip', hidden: true });
  const tip = lines => {
    const show = e => { const [v, ...rest] = lines(); tipEl.replaceChildren(h('b', {}, v), ...rest.map(x => h('span', {}, x))); tipEl.hidden = false;
      const r = e.currentTarget.getBoundingClientRect(), w = tipEl.offsetWidth, x = Math.min(innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
      tipEl.style.left = x + 'px'; tipEl.style.top = Math.max(8, r.top - tipEl.offsetHeight - 8) + 'px'; };
    const hide = () => { tipEl.hidden = true; };
    return { onpointerenter: show, onfocus: show, onpointerleave: hide, onblur: hide };
  };
  let timer = null;
  const tick = () => { if (timer && !clock.isConnected) return clearInterval(timer); clock.textContent = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(new Date()); };
  tick(); timer = setInterval(tick, 20000);
  // الضغط على أي رقم بينزّلك على المهام نفسها متفلترة
  const open = (brand, kind, one = null) => { pick = brand; who = one; team.filter(brand, one?.e); team.show(kind); drawTabs(); teamHead.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const drawTabs = () => tabs.replaceChildren(...(brands.length > 1 ? [[null, 'كل البراندات'], ...brands.map(b => [b.id, b.name])] : []).map(([id, name]) =>
    h('button', { type: 'button', class: pick === id && !who ? 'on' : '', onclick: () => { pick = id; who = null; team.filter(id); drawTabs(); } }, name)),
    ...!who ? [] : [h('button', { type: 'button', class: 'on', title: 'رجّع كل الفريق', onclick: () => { who = null; team.filter(pick); drawTabs(); } }, `${who.name} بس ✕`)]);
  // الحضور النهارده من سجل الجلسات (لمدير النظام بس): دلوقتي، دخل، أو لسه
  const seenOf = e => { if (!ses) return null; const s = ses.filter(x => low(x.email) === e), first = s.map(x => x.start).sort()[0];
    return s.some(isOnline) ? { k: 'on', text: '🟢 فاتح المنصة دلوقتي' } : first ? { k: 'in', text: `دخل النهارده ${hm(first)}` } : { k: 'off', text: 'مادخلش النهارده' }; };
  const scoreOf = e => perf.find(r => low(r.email) === e)?.score ?? null;
  const tone = s => s >= 85 ? 'green' : s >= 65 ? 'orange' : 'red';

  const manager = (b, m) => {
    const e = low(m.email), c = taskCounts(tasks.filter(t => low(t.assignee) === e && t.brandId === b.id), day);
    const seen = seenOf(e)?.text || '';
    // «نجاح البراند» فيه الربح، فلمدير النظام بس (نفس قرار brand-success.js)
    const sum = acc?.brands.find(x => x.brandId === b.id), ok = member.isAdmin && sum ? brandSuccess({ brand: b, sum, rows: perf, managers: [m.email], to: day, marginTarget: margin ?? undefined }) : null;
    return h('div', { class: 'sg-mgr' },
      h('div', { class: 'sg-who' }, h('b', {}, '👑 ', m.name || m.email), h('small', { class: 'muted' }, [seen, c.all ? `عليه ${c.all} مفتوحة` : 'مفيش مهام عليه', c.late ? `${c.late} متأخرة` : ''].filter(Boolean).join(' · ')),
        ok?.score != null ? h('small', { class: 'sg-ok' }, h('span', { class: 'pill ' + tone(ok.score) }, `نجاح البراند ${ok.score}`), ' ', h('span', { class: 'muted' }, successText(ok))) : null),
      ro || e === me ? null : h('div', { class: 'chips' },
        h('button', { type: 'button', class: 'btn small', onclick: () => chatAbout({ to: [e], names: { [e]: m.name || e } }) }, '💬 كلّمه'),
        h('a', { class: 'btn small', href: '#/all/tasks', onclick: () => sessionStorage.setItem('mahal_task_prefill', JSON.stringify({ who: m.email })) }, '＋ نزّله مهمة')));
  };
  // فريق البراند (غير مديره): كل واحد بحضوره وشغله المفتوح وأدائه. الضغط على الاسم بيوريك مهامه هو بس
  const staff = (b, others) => {
    const mgrs = managersOf(people, b.id).map(m => low(m.email));
    const l = people.filter(p => p.brands?.[b.id] && !p.isOwner && !p.isAdmin && !mgrs.includes(low(p.email)) && low(p.email) !== me).map(p => {
      const e = low(p.email), c = taskCounts(others.filter(t => low(t.assignee) === e && t.brandId === b.id), day);
      return { e, name: p.name || e.split('@')[0], c, seen: seenOf(e), score: scoreOf(e) };
    }).sort((x, y) => y.c.late - x.c.late || y.c.all - x.c.all || x.name.localeCompare(y.name, 'ar'));
    if (!l.length) return null;
    const inN = l.filter(p => p.seen && p.seen.k !== 'off').length;
    return h('details', { class: 'sg-team', open: l.length <= 8 },
      h('summary', {}, `👥 الفريق (${l.length})`, ses ? h('small', { class: 'muted' }, ` · داوم النهارده ${inN} من ${l.length}`) : null),
      h('div', { class: 'sg-people' }, l.map(p => h('button', { type: 'button', class: 'sg-p' + (p.seen?.k === 'off' ? ' off' : ''), title: [p.seen?.text, 'دوس تشوف مهامه'].filter(Boolean).join(' · '), onclick: () => open(b.id, 'all', p) },
        h('span', { class: 'sg-pn' }, p.seen ? h('i', { class: 'sg-dot ' + p.seen.k }) : null, p.name),
        h('span', { class: 'sg-ps' }, p.c.late ? h('b', { class: 'late' }, `${p.c.late} متأخرة`) : null, h('span', {}, p.c.all ? `${p.c.all} مفتوحة` : 'مفيش مهام'), p.score != null ? h('span', { class: 'pill ' + tone(p.score) }, `أداء ${Math.round(p.score)}`) : null)))));
  };
  // «فكّر كل المتأخرين»: تذكير واحد لكل مهمة متأخرة (السيرفر بيرفض اللي اتفكّر بيها من أقل من ساعة). بيتبعت للناس، فبتأكيد الأول
  async function remindAll(late, btn) {
    const names = [...new Set(late.map(t => t.assigneeName || String(t.assignee).split('@')[0]))];
    if (!await uiConfirm(`تفكّر كل المتأخرين؟ هيتبعت تذكير بـ ${late.length} مهمة متأخرة لـ ${names.slice(0, 6).join('، ')}${names.length > 6 ? ' وغيرهم' : ''}. التذكير مابيترجعش.`, { ok: 'فكّرهم' })) return;
    btn.disabled = true; btn.textContent = 'بيبعت…';
    const res = await Promise.allSettled(late.slice(0, 40).map(t => store.call('teamTask', { action: 'remind', id: t.id })));
    const sent = res.filter(x => x.status === 'fulfilled').length;
    uiAlert(sent === res.length ? `اتبعت ${sent} تذكير.` : `اتبعت ${sent} تذكير من ${res.length}. الباقي اتفكّروا بيه من أقل من ساعة أو المهمة اتقفلت.`);
    team.refresh();
  }
  function draw() {
    const others = tasks.filter(t => low(t.assignee) !== me), T = taskCounts(others, day);
    const late = others.filter(t => !t.done && !t.cancelled && t.due && String(t.due).slice(0, 10) < day);
    bulk.replaceChildren(...(late.length && !ro ? [h('button', { type: 'button', class: 'btn', onclick: e => remindAll(late, e.currentTarget) }, `⏰ فكّر كل المتأخرين (${late.length})`)] : []));
    // ===== اللوحة الديجيتال: أرقام المهام، الحضور، والفلوس (للي ليه الحسابات) =====
    const tile = (label, value, sub, o = {}) => h(o.go ? 'button' : 'div', { class: 'sgd-tile' + (o.tone ? ' ' + o.tone : '') + (o.money ? ' money' : ''), ...(o.go ? { type: 'button', onclick: o.go } : {}) }, h('span', { class: 'lb' }, label), h('b', { class: 'v' }, value), h('span', { class: 's' }, sub || ' '));
    const everyone = [...new Map(people.filter(p => !p.isOwner && !p.isAdmin && low(p.email) !== me && brands.some(b => p.brands?.[b.id])).map(p => [low(p.email), p])).values()];
    const inN = ses ? everyone.filter(p => seenOf(low(p.email)).k !== 'off').length : 0, nowN = ses ? everyone.filter(p => seenOf(low(p.email)).k === 'on').length : 0;
    const AT = acc ? acc.combined?.totals || acc.brands[0]?.totals : null, days = acc ? acc.combined?.days || acc.brands[0]?.days || [] : [], cur = acc?.brands[0]?.currency, tdAll = days.find(d => d.date === day);
    stats.replaceChildren(
      tile('مهام مفتوحة', T.all, 'عند الفريق كله', { go: () => open(null, 'all') }),
      tile('متأخرة', T.late, T.late ? 'فات ميعادها' : 'كله في ميعاده', { go: () => open(null, 'late'), tone: T.late ? 'bad' : 'good' }),
      tile('لسه مااستلموش', T.wait, 'نزلت وماتأكدش استلامها', { go: () => open(null, 'wait') }),
      tile('مستنية اعتماد', T.done, 'شغل خلص ومستني قرار', { go: () => open(null, 'done') }),
      ...[ses && everyone.length ? tile('داوم النهارده', `${inN}/${everyone.length}`, nowN ? `${nowN} فاتحين دلوقتي` : 'محدش فاتح دلوقتي') : null,
      AT ? tile('باع النهارده', money(tdAll?.revenue || 0, cur), `${tdAll?.orders || 0} طلب`, { money: true }) : null,
      AT ? tile(`مبيعات ${monthName}`, money(AT.revenue, cur), `صافي الربح ${money(AT.net, cur)}`, { tone: AT.net < 0 ? 'bad' : '', money: true }) : null].filter(Boolean));
    // ===== الرسوم: شغل كل واحد (في ميعاده / متأخر)، ومبيعات الشهر يوم بيوم =====
    const load = [...others.filter(t => !t.done && !t.cancelled).reduce((m, t) => { const e = low(t.assignee), x = m.get(e) || { e, name: t.assigneeName || e.split('@')[0], ok: 0, late: 0 }; (t.due && String(t.due).slice(0, 10) < day ? x.late++ : x.ok++); return m.set(e, x); }, new Map()).values()]
      .sort((a, b) => (b.ok + b.late) - (a.ok + a.late) || b.late - a.late), top = load.slice(0, 8), maxL = Math.max(1, ...top.map(p => p.ok + p.late));
    const workload = top.length ? h('section', { class: 'sgd-box' },
      h('h3', {}, 'المهام المفتوحة عند كل واحد', load.length > top.length ? h('small', {}, ` أكتر ${top.length} من ${load.length}`) : null),
      h('div', { class: 'sgd-legend' }, h('span', {}, h('i', { style: `background:${C.ok}` }), 'في ميعادها'), h('span', {}, h('i', { style: `background:${C.late}` }), '⏰ متأخرة')),
      h('div', { class: 'sgd-rows' }, top.map(p => h('button', { type: 'button', class: 'sgd-row', 'aria-label': `${p.name}: ${p.ok + p.late} مهمة مفتوحة، منها ${p.late} متأخرة`, onclick: () => open(null, 'all', p),
        ...tip(() => [`${p.ok + p.late} مهمة مفتوحة`, p.name, p.late ? `${p.late} متأخرة · ${p.ok} في ميعادها` : 'كلها في ميعادها']) },
        h('span', { class: 'nm' }, p.name),
        h('span', { class: 'tr' }, p.ok ? h('i', { style: `width:${p.ok / maxL * 100}%;background:${C.ok}` }) : null, p.late ? h('i', { style: `width:${p.late / maxL * 100}%;background:${C.late}` }) : null),
        h('b', {}, p.ok + p.late))))) : null;
    const maxR = Math.max(1, ...days.map(d => d.revenue || 0)), dn = d => +d.date.slice(8);
    const sales = AT && days.length ? h('section', { class: 'sgd-box' },
      h('h3', {}, `مبيعات ${monthName} يوم بيوم`, h('small', {}, ` أعلى يوم ${money(maxR, cur)}`)),
      h('div', { class: 'sgd-bars', role: 'img', 'aria-label': `مبيعات كل يوم في ${monthName}، الإجمالي ${money(AT.revenue, cur)}` }, days.map(d => h('span', { class: 'col' + (d.date === day ? ' now' : ''), tabindex: 0,
        ...tip(() => [money(d.revenue || 0, cur), `${dn(d)} ${monthName}${d.date === day ? ' (النهارده)' : ''}`, `${d.orders || 0} طلب`]) }, h('i', { style: `height:${Math.max((d.revenue || 0) / maxR * 100, d.revenue ? 2 : 0)}%` })))),
      h('div', { class: 'sgd-axis' }, h('span', {}, dn(days[0])), days.length > 2 ? h('span', {}, dn(days[days.length >> 1])) : null, h('span', {}, days.length > 1 ? dn(days[days.length - 1]) : '')),
      h('details', { class: 'sgd-table' }, h('summary', {}, 'الأرقام في جدول'), h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'اليوم'), h('th', {}, 'المبيعات'), h('th', {}, 'الطلبات'))),
        h('tbody', {}, days.map(d => h('tr', {}, h('td', {}, d.date.slice(5)), h('td', {}, money(d.revenue || 0, cur)), h('td', {}, d.orders || 0)))))))) : null;
    charts.replaceChildren(...[workload, sales].filter(Boolean));
    cards.replaceChildren(...brands.map(b => {
      const ms = managersOf(people, b.id), c = taskCounts(others.filter(t => t.brandId === b.id), day), st = stuck.get(b.id);
      const sum = acc?.brands.find(x => x.brandId === b.id), td = sum?.days?.find(d => d.date === day);
      return h('section', { class: 'card sg-brand' },
        h('div', { class: 'sg-h' }, h('h3', {}, brandLogo(b, 26), ' ', b.name), h('a', { class: 'link', href: `#/${b.id}/brandtasks` }, 'مهام الفريق ←')),
        sum ? h('div', { class: 'sg-money' }, h('span', {}, 'باع النهارده ', h('b', {}, money(td?.revenue || 0, sum.currency)), td?.orders ? ` (${td.orders} طلب)` : ''), h('span', {}, 'الشهر ', h('b', {}, money(sum.totals.revenue, sum.currency))), h('span', {}, 'صافي الربح ', h('b', { class: sum.totals.net < 0 ? 'late' : '' }, money(sum.totals.net, sum.currency)))) : null,
        ms.length ? ms.map(m => manager(b, m)) : h('p', { class: 'muted small' }, people.length ? 'مفيش مدير متحدد للبراند ده.' : 'بيحمّل…'),
        h('div', { class: 'sg-nums' }, KINDS.map(([k, l, col]) => h('button', { type: 'button', class: 'pill ' + (c[k] ? col : 'gray'), onclick: () => open(b.id, k) }, `${l} `, h('b', {}, c[k])))),
        staff(b, others),
        !st ? h('small', { class: 'muted' }, 'بيشوف فيه حاجة واقفة…')
          : st.length ? h('details', { class: 'sg-stuck' }, h('summary', {}, `⚠️ محتاج متابعة (${st.length})`), h('ul', {}, st.map(t => h('li', {}, h('a', { href: t.href, onclick: () => t.tab && sessionStorage.setItem('mahal_tab', t.tab) }, t.icon, ' ', t.text, t.count != null && t.count !== '!' ? h('b', {}, ' ' + t.count) : null)))))
          : h('small', { class: 'muted' }, '✓ مفيش حاجة واقفة في أقسامه'));
    }));
    if (!brands.length) cards.replaceChildren(empty('مفيش براندات عندك لسه.'));
  }

  const team = teamWork({ store, member, brands, user, todosLast: true, onData: l => { tasks = l; draw(); },
    tag: e => brands.some(b => managersOf(people, b.id).some(m => low(m.email) === low(e))) ? h('span', { class: 'pill purple' }, '👑 مدير براند') : null });
  drawTabs();
  store.call('teamTask', { action: 'people' }).then(l => { people = Array.isArray(l) ? l : []; draw(); team.redraw(); }).catch(e => cards.replaceChildren(empty('⚠️ ' + (e.message || 'الفريق ماحمّلش'))));
  // الحضور بيقراه مدير النظام بس (firestore.rules ← sessions)، وغيره بيشوف الكارت من غيره
  if (member.isAdmin) store.sessions({ since: new Date(Date.parse(day + 'T00:00:00+03:00')).toISOString() }).then(l => { ses = l; draw(); }).catch(e => console.warn('secretary sessions', e));
  // الفلوس للي ليه دور في حسابات البراند بس، والأداء من ترتيب الموظف المثالي (لو متاح له)
  const accB = brands.filter(b => b.modules?.accounting?.enabled && roleIn(member, b.id, 'accounting'));
  if (accB.length) store.call('accountingSummary', { brandIds: accB.map(b => b.id), from: day.slice(0, 7) + '-01', to: day }).then(r => { acc = r; draw(); }).catch(e => console.warn('secretary money', e));
  import('./star/central.js').then(S => S.centralRows(store, brands)).then(l => { perf = l || []; draw(); }).catch(e => console.warn('secretary perf', e));
  store.workspace().then(w => { margin = JSON.parse(w?.starRules || '{}').successMargin; draw(); }).catch(() => {});
  for (const b of brands) collectTasks({ store, brand: b, member, user, mine: [] }).then(l => l.filter(t => t.warn || t.kind === 'team')).catch(() => []).then(l => { stuck.set(b.id, l); draw(); });

  const dateLine = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Riyadh' }).format(new Date());
  return h('div', { class: 'sg' },
    h('div', { class: 'sgd' }, h('div', { class: 'sgd-top' }, h('div', {}, h('h2', {}, brands.length > 1 ? 'كل البراندات' : brands[0]?.name || ''), h('div', { class: 'sgd-dim' }, dateLine)), clock), stats, charts, tipEl),
    h('div', { class: 'sg-h' }, h('h3', {}, '👑 مدراء البراندات'), h('div', { class: 'chips' }, bulk, ro ? null : h('a', { class: 'btn primary', href: '#/all/tasks' }, '✅ نزّل مهمة'))),
    cards, teamHead, tabs, team.el);
}
