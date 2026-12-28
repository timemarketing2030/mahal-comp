// لوحة «الأمين العام»: «متابعة الفريق» بصلاحيات أكبر ومعاها مديرين البراندات (طلب اسلام 2026-12-27).
// فوق: كل المهام في كل البراندات بالأرقام و«فكّر كل المتأخرين». بعدها كارت لكل براند: بيعه (للي ليه الحسابات)، مديره (داوم؟ وعليه إيه ونجاح برانده)،
// فريقه واحد واحد (حضور، مفتوح ومتأخر، أداء)، والحاجات الواقفة فيه.
// «محتاجة تدخلك»: المتأخر أكتر من 3 أيام ومحدش اتحرك فيه. رسمة «الإنجاز»: اللي نزل واللي اتقفل كل يوم آخر 14 يوم. ولكل مدير «أجندة اجتماع» تتبعت في الشات.
// وتحت: المهام بالشخص (follow.js) مع فكّره / اعتمد / رجّعها. لمدير النظام على كل البراندات، ولأي حد عليه brands[b].secretary على برانداته.
import { h, card, empty, brandLogo, money } from '../core/ui.js';
import { uiConfirm, uiAlert, uiError, uiPrompt } from '../core/dialog.js';
import { seesSecretary, isSecretary, secretaryCan, roleIn } from '../core/permissions.js';
import { taskStage } from '../core/task-stage.js';
import { taskFlow } from '../shared/task-stage.js';
import { needsHand, agendaText, HAND_AFTER, finalPieces } from './secretary-model.js';
import { remoteDb } from '../core/remote.js';
import { piecesFrom } from './content/mine.js';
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
// والإنجاز سلسلتين: اللي نزل أزرق واللي اتقفل أخضر مزرق (اتراجعوا بـ validate_palette على الخلفية دي)
const C = { ok: '#338ced', late: '#dc3c3d', shut: '#00a888' };
const FLOW_DAYS = 14;
const KINDS = [['all', 'مفتوحة', 'blue'], ['late', 'متأخرة', 'red'], ['wait', 'لسه مااستلموش', 'orange'], ['done', 'مستنية اعتماد', 'green']];

export async function render({ store, member, brands: mine, user }) {
  if (!seesSecretary(member)) return card('الأمين العام', empty('اللوحة دي للأمين العام ومدير النظام بس.'));
  const brands = member.isAdmin ? mine : mine.filter(b => isSecretary(member, b.id));
  const me = low(user.email), ro = !!user.realEmail, day = today();
  // اختيارات الأمين العام اللي مدير النظام ممكن يقفلها له في البراند (مدير النظام نفسه مفتوح له كل حاجة)
  const may = (b, what) => member.isAdmin || secretaryCan(member, b, what), mayAny = what => brands.some(b => may(b.id, what));
  const stats = h('div', { class: 'sgd-tiles' }), charts = h('div', { class: 'sgd-charts' }), clock = h('span', { class: 'sgd-clock' }), cards = h('div', { class: 'sg-brands' }, h('div', { class: 'muted small' }, 'بيحمّل…')), tabs = h('div', { class: 'tabs' });
  const teamHead = h('h3', { class: 'tk-team-h' }, '👁️ المهام بالشخص');
  let tasks = [], people = [], ses = null, pick = null, who = null, acc = null, perf = [], margin, flow = null, roas = null;
  const finals = new Map(); // براند ← المحتوى النهائي اللي هينزل (null = مش متاح له)
  const handBox = h('section', { class: 'card sg-hand', hidden: true });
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
        may(b.id, 'assign') && may(b.id, 'managers') ? h('a', { class: 'btn small', href: '#/all/tasks', onclick: () => sessionStorage.setItem('mahal_task_prefill', JSON.stringify({ who: m.email })) }, '＋ نزّله مهمة') : null,
        h('button', { type: 'button', class: 'btn small', title: 'نقط الاجتماع من الواقف في برانده، تراجعها وتتبعتله في الشات', onclick: () => agenda(b, m) }, '📋 أجندة اجتماع')));
  };
  // «أجندة اجتماع»: نقط المتابعة من الواقف في البراند. بتتبعت لمديره في الخاص، فبيراجعها ويوافق الأول
  async function agenda(b, m) {
    const e = low(m.email), name = m.name || e.split('@')[0];
    const text = agendaText({ brandName: b.name, name, day, tasks: tasks.filter(t => t.brandId === b.id && low(t.assignee) !== me), stuck: stuck.get(b.id) || [] });
    if (!text) return uiAlert(`مفيش حاجة واقفة في ${b.name}. مفيش نقط تتحط في الأجندة دلوقتي.`);
    const out = await uiPrompt(`تبعت أجندة الاجتماع لـ ${name}؟ راجعها وعدّل اللي تحبه. هتوصله رسالة في الشات الخاص، والرسالة مابتترجعش.`, text, { long: true, rows: 12, ok: 'ابعتها', check: v => v ? '' : 'الأجندة فاضية.' });
    if (out == null) return;
    try { await store.chatSend('dm~' + [me, e].sort().join('~'), out.trim().slice(0, 3900), name); uiAlert(`الأجندة اتبعتت لـ ${name} في الشات.`); }
    catch (err) { uiError(err.message || 'الأجندة ماتبعتتش.'); }
  }
  // «محتاجة تدخلك»: فكّر صاحبها، أو كلّم مدير برانده عنها (ولو هو المدير نفسه: كلّمه)
  const handRow = x => {
    const t = x.t, e = low(t.assignee), st = h('small', { class: 'muted' }), b = h('button', { type: 'button', class: 'pill' }, '⏰ فكّره');
    const mgrs = managersOf(people, t.brandId).filter(m => ![e, me].includes(low(m.email))), to = mgrs.length ? mgrs.map(m => low(m.email)) : [e];
    b.onclick = async () => { b.disabled = true; st.textContent = '';
      try { await store.call('teamTask', { action: 'remind', id: t.id }); st.textContent = '✓ اتبعتله تذكير'; } catch (err) { st.textContent = '⚠️ ' + (err.message || 'ماتبعتش'); b.disabled = false; } };
    return h('li', { class: 'tk-row fl-row late' },
      h('div', { class: 'tk-main' }, h('div', { class: 'tk-title' }, t.title),
        h('small', { class: 'muted' }, [`عند ${t.assigneeName || e.split('@')[0]}`, brands.find(z => z.id === t.brandId)?.name || 'عامة', `متأخرة ${x.late} يوم`, x.quiet == null ? 'محدش اتحرك فيها' : `آخر حركة من ${x.quiet} يوم`].join(' · '))),
      ro ? null : h('div', { class: 'tk-side' }, st, b, e === me ? null : h('button', { type: 'button', class: 'pill', onclick: ev => chatAbout({ to, names: Object.fromEntries(mgrs.length ? mgrs.map(m => [low(m.email), m.name || m.email]) : [[e, t.assigneeName || e]]),
        task: { id: t.id, title: t.title, due: t.due || null, assignee: t.assignee, assigneeName: t.assigneeName || '', by: t.by, byName: t.byName || '' }, ...(t.brandId ? { room: 'b~' + t.brandId } : {}) }, ev) }, mgrs.length ? '💬 كلّم مديره' : '💬 كلّمه')));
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
  // تفاصيل الرواس للي مالوش دور في الحسابات: نِسب وعدد طلبات بس. آخر 7 أيام قصاد اللي قبلهم، أحسن يوم، ورواس كل يوم في الشهر
  const x = v => v != null ? v + 'x' : 'مفيش صرف', dmy = d => `${+d.slice(8)}/${+d.slice(5, 7)}`;
  const roasBox = r => {
    if (r.month == null && r.today == null && !r.orders?.month) return null;
    const dl = (r.days || []).filter(d => d.roas != null), maxD = Math.max(1, ...dl.map(d => d.roas)), up = r.last7 != null && r.prev7 != null ? r.last7 - r.prev7 : null;
    return h('div', { class: 'sg-roas', title: 'الرواس: كل ريال اتصرف على الإعلانات رجّع كام ريال مبيعات' },
      h('div', { class: 'sg-money' }, h('span', {}, 'رواس الشهر ', h('b', { class: r.month != null && r.month < 1 ? 'late' : '' }, x(r.month))), h('span', {}, 'النهارده ', h('b', {}, r.today != null ? r.today + 'x' : 'مفيش صرف لسه')),
        r.last7 != null ? h('span', {}, 'آخر 7 أيام ', h('b', {}, x(r.last7)), up == null ? null : h('small', { class: up < 0 ? 'late' : 'muted' }, up > 0 ? ` ▲ أحسن من اللي قبلهم (${x(r.prev7)})` : up < 0 ? ` ▼ أقل من اللي قبلهم (${x(r.prev7)})` : ' زي اللي قبلهم')) : null,
        r.best ? h('span', {}, 'أحسن يوم ', h('b', {}, `${dmy(r.best.date)}: ${x(r.best.roas)}`)) : null,
        r.orders ? h('span', {}, 'الطلبات ', h('b', {}, r.orders.today), ' النهارده · ', h('b', {}, r.orders.month), ' الشهر') : null),
      dl.length > 1 ? h('div', { class: 'sg-spark', role: 'img', 'aria-label': `رواس كل يوم في ${monthName}، أعلى يوم ${x(maxD)}` }, r.days.map(d => h('span', { class: 'col' + (d.date === day ? ' now' : ''), tabindex: 0,
        ...tip(() => [d.roas != null ? d.roas + 'x' : 'مفيش صرف', `${dmy(d.date)}${d.date === day ? ' (النهارده)' : ''}`]) }, h('i', { class: d.roas != null && d.roas < 1 ? 'low' : '', style: `height:${d.roas ? Math.max(d.roas / maxD * 100, 4) : 0}%` })))) : null);
  };
  // «المحتوى اللي هينزل»: القطع النهائية (منشورات وكامبينات) بنصها وملفاتها، وزرار يعلّق بيه لمدير البراند في الشات
  const piece = (b, p) => h('li', { class: 'sg-piece' },
    h('div', { class: 'sg-pt' }, h('span', { class: 'chip' }, p.type), h('b', {}, p.title)),
    h('small', { class: 'muted' }, [p.camp ? '📣 كامبين' + (p.campName ? ` ${p.campName}` : '') : null, p.date ? (p.late ? `كان ميعادها ${dmy(p.date)}` : p.date === day ? 'هتنزل النهارده' : `هتنزل ${dmy(p.date)}`) : 'لسه من غير ميعاد', p.state, p.product ? '🏷️ ' + p.product : null].filter(Boolean).join(' · ')),
    p.caption || p.hashtags ? h('details', {}, h('summary', {}, 'النص اللي هينزل'), h('p', { class: 'sg-cap' }, [p.caption, p.hashtags].filter(Boolean).join('\n\n'))) : null,
    h('div', { class: 'chips' }, p.files ? h('a', { class: 'btn small', href: p.files, target: '_blank', rel: 'noopener' }, '📎 افتح الملفات') : null,
      ro ? null : h('button', { type: 'button', class: 'btn small', onclick: ev => { const ms = managersOf(people, b.id).filter(m => low(m.email) !== me);
        if (!ms.length) return uiAlert('مفيش مدير متحدد للبراند ده تبعتله التعليق.');
        chatAbout({ to: ms.map(m => low(m.email)), names: Object.fromEntries(ms.map(m => [low(m.email), m.name || m.email])), room: 'b~' + b.id, link: { brandId: b.id, module: 'content', icon: '📣', label: p.title.slice(0, 80) } }, ev); } }, '💬 علّق')));
  const finalBox = b => {
    const l = finals.get(b.id);
    if (!l) return null;
    const posts = l.filter(p => !p.camp), camps = l.filter(p => p.camp), grp = (t, g) => g.length ? [h('h4', {}, `${t} (${g.length})`), h('ul', {}, g.slice(0, 12).map(p => piece(b, p))), g.length > 12 ? h('small', { class: 'muted' }, `و${g.length - 12} كمان في الاستوديو`) : null] : [];
    return h('details', { class: 'sg-final' }, h('summary', {}, `📣 المحتوى اللي هينزل (${l.length})`, l.length ? h('small', { class: 'muted' }, ` · ${posts.length} منشور · ${camps.length} كامبين`) : null),
      l.length ? h('div', {}, ...grp('منشورات السوشيال', posts), ...grp('محتوى الكامبينات', camps)) : h('small', { class: 'muted' }, 'مفيش محتوى خلصان مستني النشر دلوقتي.'));
  };
  function draw() {
    const others = tasks.filter(t => low(t.assignee) !== me), T = taskCounts(others, day);
    const late = others.filter(t => !t.done && !t.cancelled && t.due && String(t.due).slice(0, 10) < day);
    const hand = needsHand(others, day);
    handBox.hidden = !hand.length;
    handBox.replaceChildren(h('h3', {}, `🚨 محتاجة تدخلك (${hand.length})`),
      h('p', { class: 'muted small' }, `مهام فات ميعادها بأكتر من ${HAND_AFTER} أيام، ومحدش اتحرك فيها من ${HAND_AFTER} أيام: لا تذكير ولا استلام ولا خطوة.`),
      h('ul', { class: 'tk-rows' }, hand.slice(0, 6).map(handRow)),
      ...(hand.length > 6 ? [h('button', { type: 'button', class: 'link', onclick: () => open(null, 'late') }, `و${hand.length - 6} كمان في المتأخر ←`)] : []));
    bulk.replaceChildren(...(late.length && !ro ? [h('button', { type: 'button', class: 'btn', onclick: e => remindAll(late, e.currentTarget) }, `⏰ فكّر كل المتأخرين (${late.length})`)] : []));
    // ===== اللوحة الديجيتال: أرقام المهام، الحضور، والفلوس (للي ليه الحسابات) =====
    const tile = (label, value, sub, o = {}) => h(o.go ? 'button' : 'div', { class: 'sgd-tile' + (o.tone ? ' ' + o.tone : '') + (o.money ? ' money' : ''), ...(o.go ? { type: 'button', onclick: o.go } : {}) }, h('span', { class: 'lb' }, label), h('b', { class: 'v' }, value), h('span', { class: 's' }, sub || ' '));
    const everyone = [...new Map(people.filter(p => !p.isOwner && !p.isAdmin && low(p.email) !== me && brands.some(b => p.brands?.[b.id])).map(p => [low(p.email), p])).values()];
    const inN = ses ? everyone.filter(p => seenOf(low(p.email)).k !== 'off').length : 0, nowN = ses ? everyone.filter(p => seenOf(low(p.email)).k === 'on').length : 0;
    const AT = acc ? acc.combined?.totals || acc.brands[0]?.totals : null, days = acc ? acc.combined?.days || acc.brands[0]?.days || [] : [], cur = acc?.brands[0]?.currency, tdAll = days.find(d => d.date === day);
    stats.replaceChildren(
      tile('مهام مفتوحة', T.all, 'عند الفريق كله', { go: () => open(null, 'all') }),
      tile('متأخرة', T.late, hand.length ? `${hand.length} محتاجة تدخلك` : T.late ? 'فات ميعادها' : 'كله في ميعاده', { go: () => hand.length ? handBox.scrollIntoView({ behavior: 'smooth', block: 'start' }) : open(null, 'late'), tone: T.late ? 'bad' : 'good' }),
      tile('لسه مااستلموش', T.wait, 'نزلت وماتأكدش استلامها', { go: () => open(null, 'wait') }),
      tile('مستنية اعتماد', T.done, 'شغل خلص ومستني قرار', { go: () => open(null, 'done') }),
      ...[ses && everyone.length ? tile('داوم النهارده', `${inN}/${everyone.length}`, nowN ? `${nowN} فاتحين دلوقتي` : 'محدش فاتح دلوقتي') : null,
      AT ? tile('باع النهارده', money(tdAll?.revenue || 0, cur), `${tdAll?.orders || 0} طلب`, { money: true }) : null,
      !AT && roas?.all != null ? tile(`رواس ${monthName}`, roas.all + 'x', 'كل ريال إعلانات رجّع كام مبيعات', { tone: roas.all < 1 ? 'bad' : '' }) : null,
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
    // «الإنجاز»: عمودين لكل يوم (نزلت / اتقفلت). لو اللي بينزل أكتر من اللي بيتقفل يبقى الشغل بيتراكم
    const fo = (flow || []).reduce((n, d) => n + d.opened, 0), fc = (flow || []).reduce((n, d) => n + d.closed, 0), maxF = Math.max(1, ...(flow || []).flatMap(d => [d.opened, d.closed]));
    const dm = d => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'long' }).format(new Date(d.date + 'T12:00:00Z')), ht = v => `height:${v ? Math.max(v / maxF * 100, 3) : 0}%`;
    const pace = flow && fo + fc ? h('section', { class: 'sgd-box' },
      h('h3', {}, `الإنجاز آخر ${flow.length} يوم`, h('small', {}, fc >= fo ? ` الشغل بيخلص: اتقفل ${fc} ونزل ${fo}` : ` الشغل بيتراكم: نزل ${fo} واتقفل ${fc} بس`)),
      h('div', { class: 'sgd-legend' }, h('span', {}, h('i', { style: `background:${C.ok}` }), 'نزلت'), h('span', {}, h('i', { style: `background:${C.shut}` }), 'اتقفلت')),
      h('div', { class: 'sgd-bars two', role: 'img', 'aria-label': `المهام اللي نزلت واللي اتقفلت كل يوم آخر ${flow.length} يوم: نزل ${fo} واتقفل ${fc}` }, flow.map(d => h('span', { class: 'col' + (d.date === day ? ' now' : ''), tabindex: 0,
        ...tip(() => [`${d.closed} اتقفلت`, `${d.opened} نزلت`, dm(d) + (d.date === day ? ' (النهارده)' : '')]) }, h('i', { style: `${ht(d.opened)};background:${C.ok}` }), h('i', { style: `${ht(d.closed)};background:${C.shut}` })))),
      h('div', { class: 'sgd-axis' }, ...[flow[0], flow[flow.length >> 1], flow[flow.length - 1]].map(d => h('span', {}, `${+d.date.slice(8)}/${+d.date.slice(5, 7)}`))),
      h('details', { class: 'sgd-table' }, h('summary', {}, 'الأرقام في جدول'), h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'اليوم'), h('th', {}, 'نزلت'), h('th', {}, 'اتقفلت'))),
        h('tbody', {}, flow.map(d => h('tr', {}, h('td', {}, d.date.slice(5)), h('td', {}, d.opened), h('td', {}, d.closed)))))))) : null;
    charts.replaceChildren(...[workload, pace, sales].filter(Boolean));
    cards.replaceChildren(...brands.map(b => {
      const ms = managersOf(people, b.id), c = taskCounts(others.filter(t => t.brandId === b.id), day), st = stuck.get(b.id);
      const sum = acc?.brands.find(x => x.brandId === b.id), td = sum?.days?.find(d => d.date === day), ro2 = sum ? null : roas?.brands.find(x => x.brandId === b.id);
      return h('section', { class: 'card sg-brand' },
        h('div', { class: 'sg-h' }, h('h3', {}, brandLogo(b, 26), ' ', b.name), h('a', { class: 'link', href: `#/${b.id}/brandtasks` }, 'مهام الفريق ←')),
        sum ? h('div', { class: 'sg-money' }, h('span', {}, 'باع النهارده ', h('b', {}, money(td?.revenue || 0, sum.currency)), td?.orders ? ` (${td.orders} طلب)` : ''), h('span', {}, 'الشهر ', h('b', {}, money(sum.totals.revenue, sum.currency))), h('span', {}, 'صافي الربح ', h('b', { class: sum.totals.net < 0 ? 'late' : '' }, money(sum.totals.net, sum.currency)))) : null,
        ro2 ? roasBox(ro2) : null,
        ms.length ? ms.map(m => manager(b, m)) : h('p', { class: 'muted small' }, people.length ? 'مفيش مدير متحدد للبراند ده.' : 'بيحمّل…'),
        h('div', { class: 'sg-nums' }, KINDS.map(([k, l, col]) => h('button', { type: 'button', class: 'pill ' + (c[k] ? col : 'gray'), onclick: () => open(b.id, k) }, `${l} `, h('b', {}, c[k])))),
        staff(b, others),
        finalBox(b),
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
  // الأمين العام من غير دور في الحسابات: الرواس بس (نسبة، من غير مبالغ ولا ربح)
  const roB = brands.filter(b => !accB.includes(b) && b.modules?.accounting?.enabled);
  if (roB.length && !member.isAdmin) store.call('teamTask', { action: 'roas', brandIds: roB.map(b => b.id) }).then(r => { roas = r?.brands ? r : null; draw(); }).catch(e => console.warn('secretary roas', e));
  // المحتوى النهائي من استوديو كل براند مفعّل فيه (القواعد بتسمح للأمين العام يقراه). لو مش متاح له بيستخبى
  for (const b of brands.filter(z => z.modules?.content?.enabled)) remoteDb(store, 'studio', b, user.email).then(R => R.list('rows', R.F.where('s', '==', 'الأفكار'))).then(rows => { finals.set(b.id, finalPieces(piecesFrom(rows), day)); draw(); }).catch(e => console.warn('secretary content', b.id, e?.message || e));
  import('./star/central.js').then(S => S.centralRows(store, brands)).then(l => { perf = l || []; draw(); }).catch(e => console.warn('secretary perf', e));
  // الإنجاز من السيرفر (teamTask flow). لحد ما السيرفر يتنشر، مدير النظام بيقراه مباشرة من المهام
  store.call('teamTask', { action: 'flow', days: FLOW_DAYS }).then(l => Array.isArray(l) && l[0]?.date ? l : Promise.reject(new Error('no flow')))
    .catch(() => member.isAdmin && store.recentTasks ? store.recentTasks(FLOW_DAYS).then(l => taskFlow(l.filter(t => low(t.assignee) !== me), FLOW_DAYS)) : null)
    .then(l => { flow = l; draw(); }).catch(e => console.warn('secretary flow', e));
  store.workspace().then(w => { margin = JSON.parse(w?.starRules || '{}').successMargin; draw(); }).catch(() => {});
  for (const b of brands) collectTasks({ store, brand: b, member, user, mine: [] }).then(l => l.filter(t => t.warn || t.kind === 'team')).catch(() => []).then(l => { stuck.set(b.id, l); draw(); });

  const dateLine = new Intl.DateTimeFormat('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Riyadh' }).format(new Date());
  return h('div', { class: 'sg' },
    h('div', { class: 'sgd' }, h('div', { class: 'sgd-top' }, h('div', {}, h('h2', {}, brands.length > 1 ? 'كل البراندات' : brands[0]?.name || ''), h('div', { class: 'sgd-dim' }, dateLine)), clock), stats, charts, tipEl),
    handBox,
    h('div', { class: 'sg-h' }, h('h3', {}, '👑 مدراء البراندات'), h('div', { class: 'chips' }, bulk, ro || !mayAny('assign') ? null : h('a', { class: 'btn primary', href: '#/all/tasks' }, '✅ نزّل مهمة'))),
    cards, teamHead, tabs, team.el);
}
