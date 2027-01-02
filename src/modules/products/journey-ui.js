// شاشات رحلة المنتج جوه قسم المنتجات: الرئيسية (زراير كل دور ومهامه) · الطلبات · المتابعة · إعدادات الرحلة.
// كل خطوة بتتبعت للسيرفر (journeyAct) وهو اللي بيتأكد إنها دور الشخص ومرحلته. المنطق في journey.js.
import { h, money, empty } from '../../core/ui.js';
import { uiConfirm } from '../../core/dialog.js';
import { undoToast } from '../../core/undo.js';
import { workNotes } from '../../core/notes.js';
import * as J from './journey.js';
import { CONNECTORS } from '../../connectors/index.js';
import { targetsView, undecided, statesOf, stateMarks, STATE } from './targets.js';
import { hasRoleIn, isLeader } from '../../core/permissions.js';
import { chatAbout } from '../../core/chat.js';
import { makeupCard } from './makeup.js';
import { splitNotes } from './makeup-model.js';

const toast = msg => { const t = h('div', { class: 'ff-toast', style: 'white-space:pre-line' }, msg); document.body.append(t); setTimeout(() => t.remove(), 4000); };
const days = iso => iso ? Math.floor((Date.now() - Date.parse(iso)) / 864e5) : null;
const ago = iso => { const d = days(iso); return d == null ? '' : d <= 0 ? 'النهارده' : d === 1 ? 'من امبارح' : `من ${d} يوم`; };
const fmt = iso => iso ? new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(iso)) : '';
const thumb = u => { const i = h('img', { class: 'prd-thumb', src: u, loading: 'lazy', alt: '' }); i.addEventListener('error', () => { i.style.visibility = 'hidden'; }, { once: true }); return i; };
const fileToB64 = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(f); });

if (!document.getElementById('jr-css')) document.head.append(h('style', { id: 'jr-css' }, `
.jr .task { display:flex; gap:10px; align-items:center; justify-content:space-between; border:1px solid var(--line); border-radius:12px; padding:10px 12px; margin:8px 0; background:#fff; }
.jr .task.ret { border-color:#d9822b; background:#fff8ef; }
.jr .task > .chips { display:flex; gap:6px; align-items:center; flex:none; } .jwho { display:inline-flex; align-items:center; gap:6px; flex-wrap:wrap; } .jr .jchat { flex:none; padding:2px 8px; min-width:0; }
.jr .task .btn { font:inherit; font-size:.9em; min-height:38px; padding:6px 14px; border:1px solid var(--line); border-radius:10px; background:#fff; color:inherit; cursor:pointer; } .jr .task .btn:hover { border-color:var(--brand); }
.jr .rq { display:block; } .jr .rq-h { display:flex; gap:10px; align-items:flex-start; justify-content:space-between; } .jr .rq-h > div:first-child { min-width:0; overflow-wrap:anywhere; } .jr .rq-h > .chips { flex:none; }
.jr .waits { display:grid; gap:6px; margin-top:8px; } .jr .wait { display:flex; align-items:center; gap:8px; justify-content:space-between; background:#fbf8f2; border-radius:10px; padding:6px 10px; font-size:.92em; } .jr .wait.late { background:#fdeeec; } .jr .wait > span { min-width:0; overflow-wrap:anywhere; } .jr .wait .btn { flex:none; }
.jr .rq-f { display:flex; flex-wrap:wrap; gap:6px; margin:10px 0; } .jr .rq-f button { font:inherit; font-size:.9em; min-height:38px; padding:5px 12px; border:1px solid var(--line); border-radius:20px; background:#fff; color:inherit; cursor:pointer; text-align:start; } .jr .rq-f button.on { background:var(--brand); border-color:var(--brand); color:#fff; }
@media (max-width:600px) { .jr .rq-f { flex-wrap:nowrap; overflow-x:auto; padding-bottom:4px; } .jr .rq-f button { flex:none; } .jr .rq-h { flex-direction:column; } .jr .rq-h > .chips { align-self:stretch; } .jr .rq-h > .chips .btn { flex:1; } }
.jr .task .t1 { font-weight:700; } .jr .task .t2 { font-size:.85em; color:var(--muted); }
.jr .chips { display:flex; flex-wrap:wrap; gap:4px; } .jr .chip { font-size:.78em; padding:2px 8px; border-radius:20px; background:#f1efe9; white-space:nowrap; }
.jr .chip.done { background:#e5f3e8; color:#1e7a34; } .jr .chip.open { background:#fff1d6; color:#8a5a00; font-weight:600; } .jr .chip.ret { background:#fde3e1; color:#b3261e; font-weight:600; }
.jr table.board td, .jr table.board th { padding:4px 6px; white-space:nowrap; font-size:.9em; } .jr table.board td.c { text-align:center; }
.jr-form .ro { background:#f7f5f0; border-radius:10px; padding:8px 10px; margin:6px 0; font-size:.92em; }
.jr-form .ro b { font-weight:600; } .jr-form .ret { background:#fff3e6; border:1px solid #f0b46c; border-radius:10px; padding:8px 10px; margin:8px 0; }
.jr-form table.rows input { width:100%; padding:5px; } .jr-form .sec { margin:6px 0; } .jr-form .sec small { display:block; }
.jr-form .chk { position:sticky; bottom:0; max-height:40vh; overflow:auto; box-shadow:0 -2px 8px rgba(0,0,0,.06); border-radius:10px; padding:8px 10px; margin:8px 0; border:1px solid #e6d28a; background:#fff8dc; }
.jr-form .chk.ok { border-color:#9fd3a8; background:#eaf6ec; } .jr-form .chk .r { font-size:.9em; margin:2px 0; white-space:pre-line; }
.jr-form .chk .r.bad { color:#b45309; font-weight:600; } .jr-form .chk .r.good { color:#1e7a34; } .jr-form .chk .r.info { color:#5a4e42; }
.jr-form .cnt { font-size:.8em; margin-inline-start:6px; padding:1px 6px; border-radius:8px; background:#f1efe9; font-weight:600; } .jr-form .cnt.bad { background:#fde3e1; color:#b3261e; } .jr-form .cnt.good { background:#e5f3e8; color:#1e7a34; }
.jr-form .kws span { display:inline-block; margin:2px; padding:1px 8px; border-radius:12px; background:#ede4d6; font-size:.85em; } .jr-form .kws span.used { background:#d9ead3; color:#1e8449; text-decoration:line-through; font-weight:600; }
.jr-form .prefix { color:#8a8178; font-size:.88em; } .jr-form details.rules { font-size:.88em; margin:6px 0; } .jr-form details.rules li { margin:2px 0; }
.jr .sec { display:flex; align-items:center; gap:8px; margin:14px 0 2px; } .jr .sec h4 { margin:0; } .jr .sec .c { background:#ede4d6; border-radius:20px; padding:0 9px; font-weight:700; font-size:.85em; }
.jr .hero { display:flex; flex-wrap:wrap; gap:18px; align-items:center; margin:8px 0; } .jr .ringw { position:relative; width:150px; height:150px; } .jr .ringw .num { position:absolute; inset:0; display:grid; place-content:center; text-align:center; } .jr .ringw .num b { font-size:2em; line-height:1; }
.jr .kpis { display:flex; gap:10px; flex-wrap:wrap; } .jr .kpis div { background:#fff; border:1px solid var(--line); border-radius:12px; padding:8px 14px; text-align:center; min-width:86px; } .jr .kpis b { display:block; font-size:1.5em; }
.jr .flow { display:flex; flex-wrap:wrap; gap:6px; align-items:stretch; margin:6px 0; } .jr .flow button { border:1px solid var(--line); background:#fff; border-radius:12px; padding:8px 12px; text-align:center; cursor:pointer; font:inherit; min-width:84px; } .jr .flow button b { display:block; font-size:1.3em; }
.jr .flow button.on { border-color:#d9a441; background:#fff8e6; } .jr .flow button.sel { outline:2px solid #8a5a00; } .jr .flow button.fin { border-color:#9fd3a8; background:#eaf6ec; }
.jr .late div { display:flex; gap:8px; justify-content:space-between; border-bottom:1px solid var(--line); padding:5px 0; font-size:.92em; } .jr .late em { color:#b3261e; font-style:normal; font-weight:700; white-space:nowrap; }
.jr .cats { display:grid; grid-template-columns:repeat(auto-fill,minmax(170px,1fr)); gap:8px; } .jr .cats button { display:flex; gap:8px; align-items:center; border:1px solid var(--line); background:#fff; border-radius:12px; padding:8px; cursor:pointer; font:inherit; text-align:start; } .jr .cats button.sel { outline:2px solid #8a5a00; }
.jr .gal { display:grid; grid-template-columns:repeat(auto-fill,minmax(120px,1fr)); gap:8px; margin:6px 0 12px; } .jr .gal .pc { border:1px solid var(--line); border-radius:12px; overflow:hidden; background:#fff; font-size:.85em; text-align:center; } .jr .gal .ph { aspect-ratio:1; background:#f4f1ea; display:grid; place-content:center; font-size:1.8em; } .jr .gal .ph img { width:100%; height:100%; object-fit:cover; } .jr .gal .pn { padding:5px; }
.jr .person { border:1px solid var(--line); border-radius:12px; padding:10px 12px; margin:8px 0; background:#fff; } .jr .person.late { border-inline-start:4px solid #c0392b; }
.jr textarea, .jr input, .jr select, .jr-form textarea, .jr-form input { font:inherit; max-width:100%; box-sizing:border-box; }
.jr .cfg-grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr)); gap:16px; align-items:start; } .jr .cfg-grid > * { min-width:0; } .jr .cfg-grid .card { min-width:0; overflow-wrap:anywhere; }
.jr .cfg-grid textarea { width:100%; line-height:1.7; padding:8px; border:1px solid var(--line); border-radius:10px; resize:vertical; }
.jr table.duty { width:100%; table-layout:fixed; border-collapse:collapse; } .jr table.duty td { padding:6px 4px; vertical-align:middle; border-bottom:1px solid var(--line); } .jr table.duty td:first-child { width:42%; }
.jr table.duty textarea { direction:ltr; text-align:left; font-size:.9em; min-height:38px; line-height:1.4; padding:6px 8px; }
.jr table.rules { width:100%; min-width:0; table-layout:fixed; } .jr table.rules td { white-space:normal; padding:5px 4px; } .jr table.rules td:last-child { width:92px; text-align:end; } .jr table.duty { min-width:0; } .jr table.duty td { white-space:normal; }
.jr .acts { display:grid; gap:10px; max-width:720px; margin:12px 0 18px; }
.jr .acts button { display:flex; align-items:center; gap:14px; width:100%; text-align:start; font:inherit; color:inherit; background:#fff; border:1px solid var(--line); border-radius:16px; padding:14px 16px; min-height:68px; cursor:pointer; }
.jr .acts button:hover, .jr .acts button.sel { border-color:var(--brand); } .jr .acts button.sel { box-shadow:0 0 0 1px var(--brand); } .jr .acts button:focus-visible { outline:3px solid var(--gold,#c9a227); outline-offset:2px; }
.jr .acts .ic { font-size:1.6em; flex:none; width:44px; height:44px; display:grid; place-content:center; border-radius:12px; background:#f6f1ea; } .jr .acts .tx { flex:1; min-width:0; } .jr .acts .tx b { display:block; font-size:1.08em; } .jr .acts .tx small { color:var(--muted); }
.jr .acts .n { flex:none; min-width:30px; text-align:center; border-radius:20px; padding:2px 9px; font-weight:700; background:#f1efe9; color:var(--muted); } .jr .acts .n.on { background:#fff1d6; color:#8a5a00; }
.jr .acts button.main { background:var(--brand); border-color:var(--brand); color:#fff; } .jr .acts button.main .tx small { color:inherit; opacity:.85; } .jr .acts button.main .ic { background:#ffffff26; }
.prd-modal .bar { display:flex; gap:8px; flex-wrap:wrap; align-items:center; margin:10px 0 0; } .jr-form .bar .btn { min-height:40px; padding:8px 16px; border:1px solid var(--line); border-radius:10px; background:#fff; } .jr-form select { min-height:38px; }
.jr-form .two { display:grid; grid-template-columns:repeat(auto-fit,minmax(130px,1fr)); gap:0 12px; } .jr-form .two > div { min-width:0; } .jr-form input[inputmode] { width:100%; }
.jr-form .pickl { display:grid; gap:6px; margin:8px 0; max-height:46vh; overflow:auto; } .jr-form .pickl button { display:flex; gap:10px; align-items:center; text-align:start; font:inherit; color:inherit; background:#fff; border:1px solid var(--line); border-radius:12px; padding:8px 10px; min-height:52px; cursor:pointer; } .jr-form .pickl button:disabled { opacity:.6; cursor:default; } .jr-form .pickl span { min-width:0; overflow-wrap:anywhere; }
.jr-form .ask { border:1px solid var(--line); border-radius:12px; padding:4px 12px; margin:8px 0; } .jr-form .ask.on { border-color:var(--brand); background:#fdfbf7; } .jr-form .ask > label.check { display:flex; align-items:center; gap:10px; min-height:44px; margin:0; cursor:pointer; font-size:1em; } .jr-form .ask input[type=checkbox] { width:20px; height:20px; flex:none; } .jr-form .ask textarea { min-height:70px; margin-bottom:8px; }
.jr-form .kwown, .prd-modal .kwown { border:1px solid var(--line); border-radius:12px; padding:10px 12px; margin:10px 0; } .kwown .kwi { display:flex; align-items:flex-start; gap:10px; padding:8px 0; border-bottom:1px solid var(--line); margin:0; font-weight:normal; font-size:1em; } .kwown .kwi > span { flex:1; min-width:0; overflow-wrap:anywhere; } .kwown label.kwi { cursor:pointer; } .kwown .kwi input { width:20px; height:20px; flex:none; margin:2px 0 0; } .kwown textarea { width:100%; box-sizing:border-box; font:inherit; margin-top:10px; padding:8px; border:1px solid var(--line); border-radius:10px; } .kwown .kwi .btn { flex:none; min-height:36px; }
.jr-lines label.kwl { display:flex; align-items:center; gap:6px; margin:6px 0 0; font-weight:normal; font-size:.9em; cursor:pointer; } .jr-lines label.kwl input { width:18px; height:18px; min-width:0; flex:none; }
.jr-lines input { width:100%; min-width:70px; padding:5px; } .jr-lines td { padding:2px 3px; vertical-align:top; }
`));

const ui = { view: null, reqOpen: true, step: null, reqStep: null };

// ─────────── التاب الرئيسي ───────────
export function journeyTab(env) {
  const { state, member, brand, can } = env;
  const cfg = J.normalize(state.journey || {});
  const who = { email: (env.user?.email || member?.email || '').toLowerCase(), name: member?.name, isMgr: can.settings };
  const duties = J.dutiesOf(cfg, who.email);
  const items = state.items, reqs = state.requests || [];
  const mine = J.myTasks(cfg, who, reqs, items);
  const allOpen = J.myTasks(cfg, who, reqs, items, { all: true });
  const inJ = items.filter(i => i.status === 'journey');
  const openReqs = reqs.filter(r => !r.closed);
  // الإدارة بتشوف كله. المشاهد: المتابعة بس. الكاتب والمعتمد: «مطلوب مني»، و«الطلبات» لو دوره يعمل طلبات أو يسعّر.
  const reqDuty = duties.some(d => d === 'request' || d === 'pricing' || d?.id === 'request' || d?.id === 'pricing');
  // نفس تقسيمة التطبيق القديم: الموظف «مطلوب مني ← قبل الاعتماد ← كل الطلبات ← اللي خلصت»،
  // والمتابعة (المشاهد والإدارة) «الإنجاز ← المتابعة ← الفريق ← اللي خلصت». المشاهد مالوش سجل ولا أسعار.
  const editable = can.full ? [] : editList(cfg, who, items);
  const finished = finishedOf(items);
  const worker = duties.length > 0;
  // أول صفحة لأي حد عليه شغل في الرحلة: زراير شغله حسب دوره وتحتها مهامه. (المفتاح فاضل «mine» عشان اللينكات القديمة)
  const homeTab = ['mine', mine.length ? `🏠 الرئيسية (${mine.length})` : '🏠 الرئيسية'];
  const follow = [['progress', '📊 الإنجاز'], ['board', `📋 المتابعة (${inJ.length})`], ['team', '👥 الفريق']];
  const views = (can.lite
    ? [homeTab, ...follow, ['done', `✨ اللي خلصت (${finished.length})`], ['reqs', `📝 الطلبات (${openReqs.length})`]]
    : can.full
    ? [homeTab, follow[0], ['reqs', `📝 الطلبات (${openReqs.length})`], follow[1], follow[2], !env.home && env.live.length > 1 && ['where', `🎯 يترفع فين؟ (${undecided(items, env.live).length})`], !env.home && ['done', `✨ اللي خلصت (${finished.length})`], ...(env.extra || []).map(x => [x[0], x[1]]), ['cfg', '⚙️ إعدادات الرحلة']]
    : worker ? [homeTab, editable.length && ['edit', `✏️ قبل الاعتماد (${editable.length})`], ['reqs', reqDuty ? `📝 الطلبات (${openReqs.length})` : `📋 كل الطلبات (${openReqs.length})`], ['done', `✨ اللي خلصت (${finished.length})`]]
    : [...follow, ['done', `✨ اللي خلصت (${finished.length})`]]).filter(Boolean);
  // جاي من لينك في الشات على مرحلة: بعد الرسم ننزل لحد المرحلة دي ونعلّمها
  // جاي من منشن شغل منتج في الشات: يفتح المنتج على مرحلته (لو تقدر تشتغل عليها)، وإلا ينزل للمرحلة
  const jitem = sessionStorage.getItem('mahal_jitem');
  if (jitem) { sessionStorage.removeItem('mahal_jitem'); const [iid, sid] = jitem.split(':'); const t = allOpen.find(x => String(x.id) === iid && (!sid || x.step.id === sid));
    if (t && J.canStep(cfg, who, t.step.id)) setTimeout(() => openTask(env, cfg, who, t), 350); }
  // جاي من كارت مهمة («اللي اتعمل»): يفتح الطلب أو المنتج نفسه، على المرحلة اللي اتعملت
  const jopen = sessionStorage.getItem('mahal_jopen');
  if (jopen) { sessionStorage.removeItem('mahal_jopen'); let o = {}; try { o = JSON.parse(jopen); } catch {}
    const isReq = o.kind === 'req', doc = isReq ? reqs.find(r => r.code === o.code) : items.find(i => i.sku === o.code && i.journey), step = !isReq && doc && (J.stepById(cfg, o.step) || J.openSteps(cfg, doc, 'product')[0] || J.stepsOn(cfg, 'product')[0]);
    if (isReq && doc) ui.reqOpen = !doc.closed;
    setTimeout(() => (isReq && doc ? requestDialog(env, cfg, who, doc) : step ? stepDialog(env, cfg, who, 'item', doc, step) : toast('⚠️ مالقيناش ' + o.code + '. ممكن يكون اتشال.')), 350); }
  const jstep = sessionStorage.getItem('mahal_jstep');
  if (jstep) { sessionStorage.removeItem('mahal_jstep'); ui.step = null; setTimeout(() => { const el = document.querySelector(`.jr .sec[data-step="${CSS.escape(jstep)}"]`) || document.querySelector('.jr .psel-list'); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 2500); } }, 300); }
  const want = sessionStorage.getItem('mahal_tab'); // جاي من «صفحتي»: journey:<تاب>
  if (want?.startsWith('journey:')) { sessionStorage.removeItem('mahal_tab'); ui.view = want.slice(8); }
  // لينك مرحلة واللي فاتحه مالوش شغل عليها (متابع أو إدارة): يفتح «الإنجاز» على منتجات المرحلة دي بدل صفحة فاضية
  if (jstep && !mine.some(t => t.step.id === jstep) && views.some(([k]) => k === 'progress')) { ui.view = 'progress'; ui.psel = 's:' + jstep; }
  // «يترفع فين؟» و«اللي خلصت» للإدارة بقوا في «المنتجات» جوه المتجر الأساسي: اللينك القديم يوديه هناك
  if (can.full && !can.lite && env.home && ['where', 'done'].includes(ui.view)) { const v = ui.view; ui.view = 'mine'; goHome(env, v); }
  if (!views.some(([k]) => k === ui.view)) ui.view = views[0][0];
  const extra = can.full && (env.extra || []).find(x => x[0] === ui.view); // تابات من index.js (الأعمدة والمخزون، والكتالوج لو مفيش متجر أساسي)
  const body = extra ? extra[2]() : ui.view === 'where' ? targetsView(env) : ui.view === 'reqs' ? reqsView(env, cfg, who) : ui.view === 'board' ? boardView(env, cfg, who, allOpen) : ui.view === 'cfg' ? settingsView(env, cfg)
    : ui.view === 'progress' ? progressView(env, cfg, who, allOpen) : ui.view === 'team' ? teamView(env, cfg, who, allOpen) : ui.view === 'done' ? doneView(env, finished)
    : ui.view === 'edit' ? editView(env, cfg, who, editable) : homeView(env, cfg, who, mine, allOpen);
  const noCfg = !state.journey && can.settings ? h('div', { class: 'card small' }, '👋 الرحلة لسه مالهاش إعدادات للبراند ده. ابدأ من «⚙️ إعدادات الرحلة»: حدّد مين على كل مرحلة وبادئات الأكواد.') : null;
  const after = can.full && !can.lite && env.home ? h('p', { class: 'muted small' }, 'المنتج اللي يخلص رحلته بيروح «المنتجات» جوه ', CONNECTORS[env.home]?.name || env.home, ': ',
    [['catalog', '📋 الكتالوج'], env.live.length > 1 && ['where', `🎯 يترفع فين؟ (${undecided(items, env.live).length})`], ['done', `✨ اللي خلصت (${finished.length})`], ['cfg', '⚙️ الإعدادات']].filter(Boolean)
      .flatMap(([k, l], i) => [i ? ' · ' : null, h('a', { href: `#/${env.brand.id}/channels`, onclick: () => sessionStorage.setItem('mahal_tab', `products:${env.home}:${k}`) }, l)])) : null;
  return h('div', { class: 'jr' },
    h('div', { class: 'tabs small-tabs' }, views.map(([k, l]) => h('button', { class: ui.view === k ? 'on' : '', onclick: () => { ui.view = k; ui.step = null; env.redraw(false); } }, l))),
    after,
    noCfg,
    !duties.length && !who.isMgr ? h('p', { class: 'muted small' }, 'اسمك مش على أي مرحلة في الرحلة؛ بتتابع الشغل بس.') : null,
    body);
}

// 💬 عن منتج/طلب في الرحلة: الشات مع صاحب المرحلة (أو أصحابها في غرفة المنتجات) واللينك بيفتح المنتج نفسه
const chatStep = (env, cfg, kind, doc, stepIds, to = null, ev = null) => {
  const ids = [].concat(stepIds || []), ppl = to || [...new Set(ids.flatMap(id => J.peopleOf(cfg, id)))];
  const s = J.stepById(cfg, ids[0]) || {};
  return chatAbout({ to: ppl, names: cfg.names || {}, room: `bm~${env.brand.id}~products`,
    link: { brandId: env.brand.id, module: 'products', tab: 'journey:mine', ...(s.id ? { step: s.id } : {}), ...(kind === 'item' ? (doc.id ? { item: doc.id } : {}) : doc.code ? { item: doc.code } : {}),
      label: `${kind === 'item' ? (doc.sku || '') : (doc.code || '')} ${doc.name || ''}`.trim().slice(0, 80) || 'منتج', icon: s.icon || '🏷️' } }, ev);
};
const chatBtn = (fn, title = 'كلّمه في الشات عن ده (بمنشن): تختار الخاص أو جروب') => h('button', { type: 'button', class: 'btn small jchat', title, onclick: ev => { ev.stopPropagation(); fn(ev); } }, '💬');
const stepChip = (cfg, doc, s) => {
  const st = J.stepState(cfg, doc, s), r = (doc.journey ? doc.journey.steps : doc.steps)?.[s.id]?.returned;
  return h('span', { class: 'chip ' + (r && st !== 'done' ? 'ret' : st), title: s.name + (st === 'done' ? ' ✓' : st === 'open' ? ' (دوره دلوقتي)' : ' (مستني)') }, (st === 'done' ? '✓ ' : r ? (r.update ? '🔄 ' : '↩️ ') : '') + s.icon + ' ' + s.name);
};

// ─────────── مطلوب مني ───────────
// زي القديم: ترحيب وعدد، والشغل مقسّم حسب المرحلة، والراجع بملاحظة فوق
// التسعير بيتعمل من سطور الطلب، وباقي المراحل كل واحدة بفورمها
const openTask = (env, cfg, who, t) => t.step.kind === 'pricing' ? requestDialog(env, cfg, who, t.doc) : stepDialog(env, cfg, who, t.kind, t.doc, t.step);
const taskCard = (env, cfg, who, t, label = 'افتح') => {
  const ret = (t.doc.journey ? t.doc.journey.steps : t.doc.steps)?.[t.step.id]?.returned;
  const d = days(t.since), stale = cfg.rules?.staleDays ?? 3;
  return h('div', { class: 'task' + (ret ? ' ret' : '') },
    h('div', {},
      h('div', { class: 't1' }, t.kind === 'item' ? h('span', { dir: 'ltr' }, t.doc.sku) : t.doc.code, ' · ', t.doc.name || ''),
      h('div', { class: 't2' }, t.kind === 'item' && t.doc.category ? t.doc.category.split('›').pop().trim() + ' · ' : '', t.done ? 'خلصتها ' + ago(t.since) : ['مستني ', ago(t.since), !t.done && stale > 0 && d >= stale ? h('b', { style: 'color:#b3261e' }, ' ⚠️ متأخر') : null]),
      !ret && t.step.src && !t.done && t.doc.journey?.ownKw?.note ? h('div', { class: 'small' }, '📝 ', h('span', { class: 'no-dialect' }, t.doc.journey.ownKw.note)) : null,
      ret ? h('div', { class: 'small', style: 'color:#b3261e' }, ret.update ? '🔄 تحديث مطلوب: ' : '↩️ رجعت لك: ', ret.note, ' — ', ret.byName || '') : null),
    h('span', { class: 'chips' },
      (() => { // اللي رجّعهالك بملاحظة، ولو انت متابع (مش عليها) أصحاب المرحلة
        const to = ret?.by && ret.by !== 'system' ? [ret.by] : !J.peopleOf(cfg, t.step.id).includes(String(who.email || '').toLowerCase()) ? J.peopleOf(cfg, t.step.id) : [];
        return to.some(e => e !== String(who.email || '').toLowerCase()) ? chatBtn(ev => chatStep(env, cfg, t.kind, t.doc, t.step.id, to, ev), ret?.by ? 'كلّم اللي رجّعهالك في الشات' : 'كلّم صاحب المرحلة في الشات (بمنشن)') : null;
      })(),
      h('button', { class: t.done ? 'btn' : 'primary', onclick: () => openTask(env, cfg, who, t) }, label)));
};
const bySteps = (cfg, list) => { const g = new Map(); for (const t of list) { if (!g.has(t.step.id)) g.set(t.step.id, []); g.get(t.step.id).push(t); } return [...g.values()]; };
// زراير الشغل حسب الدور (من «مين على كل مرحلة» في الإعدادات): الطلب والتسعير والإضافة والتحديث، وبعدها زرار لكل مرحلة عليه
function homeActions(env, cfg, who, mine, allOpen) {
  const canPrice = J.canStep(cfg, who, 'pricing'), canNew = canPrice || J.canStep(cfg, who, 'request');
  const duties = J.dutiesOf(cfg, who.email), out = [];
  const names = id => J.peopleOf(cfg, id).map(e => cfg.names?.[e] || e.split('@')[0]).join('، ');
  if (canNew) out.push({ id: 'new', icon: '🔎', name: 'إضافة طلب بحث عن منتج', sub: 'اكتب بتدوّر على إيه، والفريق يجيب الاقتراحات والكلمات', main: true, go: () => newRequest(env, cfg) });
  if (canPrice) {
    const n = pricingTasks(allOpen).length;
    out.push({ id: 'pricing', icon: '💰', name: 'تسعير منتج بعد البحث', sub: n ? 'طلبات بحثها خلص ومستنية السعر' : 'مفيش طلب مستني تسعير دلوقتي', n, step: true });
    out.push({ id: 'direct', icon: '⚡', name: 'إضافة منتج مباشر', sub: 'من غير بحث: اسم وسعر ويبدأ رحلته على طول', go: () => directDialog(env, cfg, names) });
    out.push({ id: 'update', icon: '🔄', name: 'تحديث منتج حالي', sub: 'سعر أو وصف أو صور أو سيو لمنتج موجود', go: () => updateDialog(env, cfg, names) });
  }
  for (const s of cfg.steps) if (s.kind !== 'pricing' && duties.includes(s.id)) { const n = mine.filter(t => t.step.id === s.id).length; out.push({ id: s.id, icon: s.icon, name: s.name, sub: n ? 'مستنيك تخلّصه' : 'مفيش حاجة مستنياك هنا', n, step: true }); }
  // 🔑 منتجات محتاجة كلمات مفتاحية لوحدها (الزرار بيظهر لما يبقى فيه)
  for (const s of J.kwTargets(cfg)) { const n = mine.filter(t => t.step.id === s.id).length; if (n) out.push({ id: s.id, icon: s.icon, name: s.name, sub: 'منتجات اتضافت وكلمات الطلب مش مناسبة لها', n, step: true }); }
  return out;
}
const pricingTasks = all => all.filter(t => t.step.kind === 'pricing');
function homeView(env, cfg, who, mine, allOpen) {
  const acts = homeActions(env, cfg, who, mine, allOpen);
  if (ui.step && !acts.some(a => a.step && a.id === ui.step)) ui.step = null;
  const open = a => { if (a.go) return a.go(); ui.step = ui.step === a.id ? null : a.id; env.redraw(false);
    if (ui.step) setTimeout(() => document.querySelector('.jr .home-list')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); };
  const sel = ui.step && acts.find(a => a.id === ui.step);
  const list = !sel ? mineList(env, cfg, who, mine) : (() => {
    const L = sel.id === 'pricing' ? pricingTasks(allOpen) : mine.filter(t => t.step.id === sel.id);
    return [h('div', { class: 'sec', 'data-step': sel.id }, h('h4', {}, sel.icon, ' ', sel.name), h('span', { class: 'c' }, L.length), sel.id === 'pricing' ? null : bulkBtn(env, L), h('button', { class: 'link small', onclick: () => { ui.step = null; env.redraw(false); } }, 'كل مهامي')),
      L.length ? L.map(t => taskCard(env, cfg, who, t, sel.id === 'pricing' ? 'سعّر' : 'افتح')) : empty('مفيش حاجة هنا دلوقتي 👌')];
  })();
  return h('div', {}, h('h3', { style: 'margin:6px 0 0' }, 'أهلاً ', who.name || '', ' 👋'),
    acts.length ? h('div', { class: 'acts' }, acts.map(a => h('button', { type: 'button', class: (a.main ? 'main' : '') + (ui.step === a.id ? ' sel' : ''), 'data-act': a.id, onclick: () => open(a) },
      h('span', { class: 'ic', 'aria-hidden': 'true' }, a.icon), h('span', { class: 'tx' }, h('b', {}, a.name), h('small', {}, a.sub)), a.n != null ? h('span', { class: 'n' + (a.n ? ' on' : '') }, a.n) : null))) : null,
    h('div', { class: 'home-list' }, list));
}
function mineList(env, cfg, who, mine) {
  if (!mine.length) return empty('مفيش عليك حاجة دلوقتي 👌 أول ما يجيلك شغل هيظهر هنا.');
  const retOf = t => (t.doc.journey ? t.doc.journey.steps : t.doc.steps)?.[t.step.id]?.returned;
  const upd = mine.filter(t => retOf(t)?.update), back = mine.filter(t => retOf(t) && !retOf(t).update), rest = mine.filter(t => !retOf(t));
  const top = (title, L) => L.length ? [h('div', { class: 'sec' }, h('h4', {}, title), h('span', { class: 'c' }, L.length)), L.map(t => taskCard(env, cfg, who, t))] : null;
  return [h('h4', { style: 'margin:14px 0 0' }, `📥 مهامي (${mine.length})`), top('↩️ رجع لك بملاحظة', back), top('🔄 تحديث مطلوب', upd),
    bySteps(cfg, rest).map(G => [h('div', { class: 'sec', 'data-step': G[0].step.id }, h('h4', {}, G[0].step.icon, ' ', G[0].step.name), h('span', { class: 'c' }, G.length), bulkBtn(env, G)), G.map(t => taskCard(env, cfg, who, t))])];
}
// ⚡ خلّص الكل: للمراحل اللي بتتقفل بضغطة (من غير خانات إجبارية ولا قواعد ولا مراجعة/اعتماد)
const oneTap = s => !s.kind && !s.checks && !s.fields.some(f => f.required);
function bulkBtn(env, G) {
  if (G.length < 2 || !oneTap(G[0].step)) return null;
  return h('button', { class: 'btn', onclick: async e => {
    if (!await uiConfirm(`تخلّص «${G[0].step.name}» لـ ${G.length} مرة واحدة؟\nلو فيه حاجة عايز تكتب عنها ملاحظة افتحها لوحدها الأول.`, { ok: 'خلّص الكل' })) return;
    const b = e.target; b.disabled = true; let ok = 0; const bad = [];
    for (const t of G) {
      b.textContent = `⏳ ${ok + bad.length + 1} من ${G.length}`;
      try { await call(env, { act: 'step', kind: t.kind, id: t.kind === 'item' ? t.doc.id : t.doc.code, step: t.step.id, op: 'done', values: {} }); ok++; }
      catch (err) { bad.push(`${t.doc.sku || t.doc.code}: ${err.message}`); }
    }
    toast(`✅ خلص ${ok}` + (bad.length ? `\n⚠️ ماخلصش ${bad.length}:\n` + bad.slice(0, 4).join('\n') : ''));
    await env.reload?.(); env.redraw();
  } }, `⚡ خلّص الكل (${G.length})`);
}

// ─────────── ✏️ قبل الاعتماد: شغلي اللي خلصته ولسه المنتج مااتعتمدش (أقدر أعدّله، والمراجعة بترجع تتراجع) ───────────
// مراجعة خلصت والمراجع لسه يقدر يعدّل السيو منها بنفسه (لحد الاعتماد النهائي)
const lateFix = (cfg, s) => s.after.some(id => J.stepById(cfg, id)?.checks === 'seo');
function editList(cfg, who, items) {
  const out = [];
  for (const it of items) if (it.status === 'journey' && !it.deleted && !it.journey?.pending)
    for (const s of [...J.kwStepsOf(cfg, it), ...J.stepsOn(cfg, 'product')]) if ((s.kind === 'review' ? lateFix(cfg, s) && !J.approvedDoc(cfg, it) : s.fields.length && !s.kind) && J.isDone(it, s.id) && !it.journey.steps[s.id].auto && J.peopleOf(cfg, s.id).includes(who.email)) out.push({ kind: 'item', id: it.id, doc: it, step: s, since: it.journey.steps[s.id]?.at, done: true });
  return out.sort((a, b) => String(b.since || '').localeCompare(String(a.since || '')));
}
function editView(env, cfg, who, list) {
  return h('div', {}, h('p', { class: 'muted small' }, 'شغلك اللي خلصته ولسه المنتج مااتعتمدش. لو عدّلت حاجة، المراجعة بترجع تتراجع تاني. والمراجع يقدر يعدّل السيو بنفسه من مراجعته اللي خلصت.'),
    bySteps(cfg, list).map(G => [h('div', { class: 'sec' }, h('h4', {}, G[0].step.icon, ' ', G[0].step.name), h('span', { class: 'c' }, G.length)), G.map(t => taskCard(env, cfg, who, t, '✏️ عدّل'))]));
}

// ─────────── 📊 الإنجاز (للمتابعة: المالك ومدير البراند والمشاهد) ───────────
const ring = (pc, size, w) => { const r = (size - w) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, pc)); const col = v >= .8 ? '#1e7a34' : v >= .4 ? '#d9a441' : '#c0392b';
  const el = h('span', {}); el.innerHTML = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#ece6da" stroke-width="${w}"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - v)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>`; return el.firstChild; };
const catName = c => String(c || 'من غير قسم').split('›').pop().trim();
function progressView(env, cfg, who, allOpen) {
  const kwOn = J.kwTargets(cfg).filter(s => allOpen.some(t => t.step.id === s.id)), steps = [...kwOn, ...J.stepsOn(cfg, 'product')], base = J.stepsOn(cfg, 'product'), stale = cfg.rules?.staleDays ?? 3;
  const P = env.state.items.filter(i => i.journey && !i.deleted && !i.journey.pending);
  if (!P.length) return empty('لسه مفيش منتجات في الرحلة.');
  const pct = i => i.status !== 'journey' ? 1 : base.length ? base.filter(s => J.isDone(i, s.id)).length / base.length : 0;
  const all = P.reduce((a, i) => a + pct(i), 0) / P.length, fin = P.filter(i => i.status !== 'journey'), way = P.filter(i => i.status === 'journey');
  const at = steps.map(s => allOpen.filter(t => t.kind === 'item' && t.step.id === s.id).map(t => t.doc));
  const late = way.filter(i => stale > 0 && (days(J.since(i)) || 0) >= stale).sort((a, b) => String(J.since(a)).localeCompare(String(J.since(b))));
  const by = {}; P.forEach(i => (by[i.category || ''] ||= []).push(i));
  const sel = ui.psel || '';
  // بعد الضغط ننزل للقايمة (على الموبايل بتبقى تحت الشاشة فيبان إن مفيش حاجة فتحت)
  const pick = k => { ui.psel = sel === k ? '' : k; env.redraw(false); if (ui.psel) setTimeout(() => document.querySelector('.jr .psel-list')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 60); };
  const selStep = /^s:/.test(sel) ? J.stepById(cfg, sel.slice(2)) : null, canOpen = selStep && (who.isMgr || J.canStep(cfg, who, selStep.id));
  const L = sel === 'fin' ? fin : /^s:/.test(sel) ? at[steps.findIndex(s => s.id === sel.slice(2))] || [] : /^c:/.test(sel) ? by[sel.slice(2)] || [] : null;
  const list = L ? h('div', { class: 'card psel-list' }, h('b', {}, sel === 'fin' ? '✓ اللي خلص' : /^s:/.test(sel) ? 'واقف عند: ' + (J.stepById(cfg, sel.slice(2))?.name || '') : '📁 ' + catName(sel.slice(2))), ` · ${L.length} منتج`,
    L.length ? null : h('p', { class: 'muted small', style: 'margin:6px 0 0' }, selStep ? 'مفيش منتج واقف عند المرحلة دي دلوقتي.' : 'مفيش منتجات هنا.'),
    h('div', { class: 'late' }, L.slice(0, 80).map(i => h('div', canOpen ? { role: 'button', tabindex: 0, style: 'cursor:pointer', title: 'افتح ' + selStep.name, onclick: () => stepDialog(env, cfg, who, 'item', i, selStep) } : {}, h('span', {}, h('b', { dir: 'ltr' }, i.sku), ' ', i.name), h('span', { class: 'small muted' }, i.status === 'journey' ? J.whereIs(cfg, i).label : i.status === 'ready' ? '✅ جاهز للرفع' : '🟢 على المتجر'), h('span', { class: 'small' }, Math.round(pct(i) * 100) + '%'),
      (() => { const w = i.status === 'journey' ? J.whereIs(cfg, i).steps : []; return w.some(id => J.peopleOf(cfg, id).some(e => e !== String(who.email || '').toLowerCase())) ? chatBtn(ev => chatStep(env, cfg, 'item', i, w, null, ev), 'كلّم اللي واقف عندهم في الشات (بمنشن)') : null; })())))) : null;
  return h('div', {},
    h('div', { class: 'hero' }, h('div', { class: 'ringw' }, ring(all, 150, 14), h('div', { class: 'num' }, h('b', {}, Math.round(all * 100) + '%'), h('span', { class: 'small muted' }, 'الإنجاز'))),
      h('div', { class: 'kpis' }, h('div', {}, h('b', {}, P.length), 'منتج في الشغل'), h('div', {}, h('b', { style: 'color:#1e7a34' }, fin.length), 'خلص'), h('div', {}, h('b', { style: 'color:#8a5a00' }, way.length), 'في الطريق'), h('div', {}, h('b', { style: late.length ? 'color:#c0392b' : '' }, late.length), 'متأخر'))),
    h('h4', {}, 'المنتجات اللي في الطريق واقفة فين'),
    h('div', { class: 'flow' }, steps.map((s, i) => h('button', { class: (at[i].length ? 'on' : '') + (sel === 's:' + s.id ? ' sel' : ''), onclick: () => pick('s:' + s.id) }, h('b', {}, at[i].length), s.icon + ' ' + s.name)),
      h('button', { class: 'fin' + (sel === 'fin' ? ' sel' : ''), onclick: () => pick('fin') }, h('b', {}, fin.length), '✓ خلص')),
    /^c:/.test(sel) ? null : list,
    h('h4', {}, late.length ? `⏰ متأخر: واقف ${stale} أيام أو أكتر (${late.length})` : '⏰ المتأخر'),
    late.length ? h('div', { class: 'late' }, late.slice(0, 12).map(i => h('div', {}, h('span', {}, h('b', { dir: 'ltr' }, i.sku), ' ', i.name), h('span', { class: 'small muted' }, J.whereIs(cfg, i).label), h('em', {}, days(J.since(i)) + ' يوم'))), late.length > 12 ? h('div', { class: 'small muted' }, `… و${late.length - 12} كمان في «المتابعة»`) : null) : h('p', { class: 'muted small' }, `👌 مفيش منتج واقف ${stale} أيام.`),
    h('h4', {}, 'الأقسام ', h('span', { class: 'muted small' }, '(اضغط على قسم أو مرحلة تشوف منتجاتها)')),
    h('div', { class: 'cats' }, Object.keys(by).sort((a, b) => by[b].length - by[a].length).map(c => { const G = by[c], pc = G.reduce((a, i) => a + pct(i), 0) / G.length;
      return h('button', { class: sel === 'c:' + c ? 'sel' : '', onclick: () => pick('c:' + c) }, ring(pc, 46, 6), h('span', {}, h('b', {}, catName(c)), h('div', { class: 'small muted' }, `${Math.round(pc * 100)}% · ${G.filter(i => i.status !== 'journey').length} من ${G.length} خلص`))); })),
    /^c:/.test(sel) ? list : null);
}

// ─────────── 👥 الفريق: كل واحد عليه إيه وأقدم حاجة عنده ───────────
function teamView(env, cfg, who, allOpen) {
  const stale = cfg.rules?.staleDays ?? 3, names = cfg.names || {}, by = {};
  for (const s of [J.REQUEST_DUTY, ...cfg.steps]) for (const e of J.peopleOf(cfg, s.id)) (by[e] ||= { duties: [], tasks: [] }).duties.push(s);
  for (const t of allOpen) for (const e of J.peopleOf(cfg, t.step.id)) by[e]?.tasks.push(t);
  const rows = Object.entries(by).sort((a, b) => b[1].tasks.length - a[1].tasks.length);
  if (!rows.length) return empty('لسه مفيش حد على مراحل الرحلة. حدّدهم من «إعدادات الرحلة».');
  // آخر حاجة خلّصها كل واحد (من المراحل نفسها، مش من السجل)
  const last = {};
  for (const d of [...env.state.items, ...(env.state.requests || [])]) for (const [sid, st] of Object.entries((d.journey ? d.journey.steps : d.steps) || {})) {
    const e = String(st?.by || '').toLowerCase(); if (!e || !st.done || !st.at) continue;
    if (!last[e] || st.at > last[e].at) last[e] = { at: st.at, text: `${J.stepById(cfg, sid)?.name || sid} · ${d.sku || d.code || ''}` };
  }
  // آخر دخول للمنصة (من السيرفر)
  const seenEls = {};
  call(env, { act: 'team' }).then(r => { for (const [e, el] of Object.entries(seenEls)) el.textContent = r.seen?.[e] ? 'آخر دخول: ' + ago(r.seen[e]) + ' (' + fmt(r.seen[e]) + ')' : 'مادخلش المنصة آخر 30 يوم'; }).catch(() => { for (const el of Object.values(seenEls)) el.textContent = ''; });
  return h('div', {}, rows.map(([e, x]) => {
    const old = x.tasks.reduce((m, t) => Math.max(m, days(t.since) || 0), 0), isLate = stale > 0 && old >= stale;
    return h('div', { class: 'person' + (isLate ? ' late' : '') },
      h('div', {}, h('b', {}, names[e] || e.split('@')[0]), ' · ', h('span', { class: 'small muted' }, x.duties.map(s => s.icon + ' ' + s.name).join(' · '))),
      h('div', { class: 'small muted' }, (seenEls[e] = h('span', {}, 'آخر دخول: …')), last[e] ? ` · آخر حاجة خلّصها: ${last[e].text} (${ago(last[e].at)})` : ' · لسه ماخلّصش حاجة'),
      x.tasks.length ? h('div', {}, `عليه ${x.tasks.length} حاجة`, old ? ` · أقدمهم ${old} يوم` : '', isLate ? h('b', { style: 'color:#c0392b' }, ' ⚠️') : null) : h('div', { class: 'small', style: 'color:#1e7a34' }, '👌 مفيش عليه حاجة'),
      x.tasks.length ? h('details', { class: 'small' }, h('summary', {}, 'شوف اللي عليه'), h('ul', {}, x.tasks.slice(0, 40).map(t => h('li', {}, t.step.icon, ' ', t.step.name, ' · ', h('b', { dir: 'ltr' }, t.doc.sku || t.doc.code), ' ', t.doc.name || '', ' · ', ago(t.since))))) : null);
  }));
}

// ─────────── ✨ اللي خلصت: المنتجات اللي عدّت الرحلة بصورها، حسب القسم ───────────
export const finishedOf = items => (items || []).filter(i => i.journey && !i.deleted && !i.journey.pending && i.status !== 'journey');
const goHome = (env, v) => { sessionStorage.setItem('mahal_tab', `products:${env.home}:${v}`); location.hash = `#/${env.brand.id}/channels`; };
export function doneView(env, all) {
  if (!all.length) return empty('لسه مفيش منتج خلص الرحلة.');
  // علامة لكل منصة قدام كل منتج، والعدّاد فوق بيفلتر
  const st = statesOf(env, all), has = (i, s) => Object.values(st.get(i.id) || {}).some(x => x.s === s);
  const keys = env.seen?.length ? ['wait', 'prep', 'edit', 'diff', 'up', 'hidden'].filter(k => all.some(i => has(i, k))) : [];
  if (ui.dst && !keys.includes(ui.dst)) ui.dst = '';
  const fin = ui.dst ? all.filter(i => has(i, ui.dst)) : all;
  const by = {}; fin.forEach(i => (by[i.category || ''] ||= []).push(i));
  return h('div', {}, keys.length ? h('div', { class: 'tabs small-tabs' }, h('button', { class: ui.dst ? '' : 'on', onclick: () => { ui.dst = ''; env.redraw(false); } }, `الكل (${all.length})`),
    keys.map(k => h('button', { class: ui.dst === k ? 'on' : '', onclick: () => { ui.dst = k; env.redraw(false); } }, `${STATE[k].join(' ')} (${all.filter(i => has(i, k)).length})`))) : null,
  Object.keys(by).sort((a, b) => by[b].length - by[a].length).map(c => [
    h('div', { class: 'sec' }, h('h4', {}, '📁 ', catName(c)), h('span', { class: 'c' }, by[c].length)),
    h('div', { class: 'gal' }, by[c].map(i => { const img = (i.images || [])[0], src = typeof img === 'string' ? img : img?.url;
      return h('div', { class: 'pc', title: i.sku }, h('div', { class: 'ph' }, src ? h('img', { src, loading: 'lazy', alt: '' }) : '📦'), h('div', { class: 'pn' }, i.name,
        env.seen?.length ? stateMarks(env, st.get(i.id)) : h('div', { class: 'small muted' }, i.status === 'ready' ? '✅ جاهز للرفع' : '🟢 على المتجر'))); }))]));
}

// ─────────── الطلبات ───────────
// «واقف عند مين»: سطر لكل مرحلة مفتوحة باسم صاحبها ومن إمتى، و💬 بيفتح الشات معاه بمنشن ولينك الطلب
const low = e => String(e || '').toLowerCase();
const peopleText = (cfg, who, ppl) => ppl.length ? ppl.map(e => e === low(who.email) ? 'عندك انت' : cfg.names?.[e] || e.split('@')[0]).join('، ') : null;
const isLateAt = (cfg, at) => { const stale = cfg.rules?.staleDays ?? 3; return stale > 0 && (days(at) || 0) >= stale; };
function waitLines(env, cfg, who, r) {
  const W = r.closed ? [] : J.reqWaits(cfg, r, env.state.items);
  return W.length ? h('div', { class: 'waits' }, W.map(w => {
    const late = isLateAt(cfg, w.since), nm = peopleText(cfg, who, w.people);
    return h('div', { class: 'wait' + (late ? ' late' : '') },
      h('span', {}, '⏳ ', w.step.icon, ' ', w.step.name, w.items.length ? ` (${w.items.length} منتج)` : '', ': ', h('b', {}, nm || '⚠️ مفيش حد على المرحلة دي'),
        w.since ? h('span', { class: 'muted' }, w.items.length > 1 ? ' · أقدمهم ' : ' · ', ago(w.since)) : null, late ? h('b', { style: 'color:#b3261e' }, ' ⚠️ متأخر') : null),
      w.people.some(e => e !== low(who.email)) ? h('button', { type: 'button', class: 'btn', title: 'رسالة في الشات لصاحب المرحلة بمنشن ولينك الطلب', onclick: ev => chatStep(env, cfg, 'req', r, w.step.id, null, ev) }, '💬 كلّمه') : null);
  })) : null;
}
// 📝 ملاحظة بتأكيد استلام على الطلب من مكانه (بتتحمّل لما تتفتح بس)
function noteToggle(env, cfg, r) {
  const slot = h('div', {}), btn = h('button', { type: 'button', class: 'btn', 'aria-expanded': 'false', title: 'ملاحظة على الطلب بتوصل كمهمة، وتعرف إن صاحبها استلمها', onclick: () => {
    const open = !slot.firstChild; btn.setAttribute('aria-expanded', String(open));
    if (!open) return slot.replaceChildren();
    const n = workNotes({ store: env.store, member: env.member, user: env.user, brand: env.brand, module: 'products', ref: { id: r.id || r.code, label: r.code + ' · ' + r.name }, suggest: J.reqWaits(cfg, r, env.state.items).filter((w, i, W) => !W.some(x => x.step.id === ui.reqStep) || w.step.id === ui.reqStep).flatMap(w => w.people) });
    n.open = true; slot.append(n);
  } }, '📝 ملاحظة');
  return { btn, slot };
}
function reqsView(env, cfg, who) {
  const { state } = env;
  const all = (state.requests || []).filter(r => ui.reqOpen ? !r.closed : r.closed).sort((a, b) => String(b.code).localeCompare(String(a.code), 'en', { numeric: true }));
  const canNew = J.canStep(cfg, who, 'request') || J.canStep(cfg, who, 'pricing'), canNote = isLeader(env.member) && !env.user?.realEmail;
  // فلتر «واقف عند»: كل مرحلة عليها طلبات بعددها وصاحبها، والمتأخر لوحده
  const waits = new Map(all.map(r => [r, ui.reqOpen ? J.reqWaits(cfg, r, state.items) : []]));
  const at = id => all.filter(r => waits.get(r).some(w => id === 'late' ? isLateAt(cfg, w.since) : w.step.id === id));
  const stages = [...J.kwTargets(cfg), ...cfg.steps].map(s => ({ s, n: at(s.id).length })).filter(x => x.n), lateN = at('late').length;
  if (ui.reqStep && !(ui.reqStep === 'late' ? lateN : stages.some(x => x.s.id === ui.reqStep))) ui.reqStep = null;
  const list = ui.reqStep ? at(ui.reqStep) : all, sel = stages.find(x => x.s.id === ui.reqStep)?.s, selPpl = sel ? J.peopleOf(cfg, sel.id) : [];
  const pick = (k, label) => h('button', { type: 'button', class: ui.reqStep === k ? 'on' : '', 'aria-pressed': String(ui.reqStep === k), onclick: () => { ui.reqStep = k; env.redraw(false); } }, label);
  return h('div', {},
    h('div', { class: 'bar' },
      canNew ? h('button', { class: 'primary', onclick: () => newRequest(env, cfg) }, '➕ طلب جديد') : null,
      h('div', { class: 'tabs small-tabs' }, [[true, 'مفتوح'], [false, 'مقفول']].map(([k, l]) => h('button', { class: ui.reqOpen === k ? 'on' : '', onclick: () => { ui.reqOpen = k; ui.reqStep = null; env.redraw(false); } }, l)))),
    stages.length ? h('div', { class: 'rq-f' }, pick(null, `الكل (${all.length})`), lateN ? pick('late', `⚠️ متأخر (${lateN})`) : null,
      stages.map(({ s, n }) => pick(s.id, `${s.icon} ${s.name} (${n}) · ${peopleText(cfg, who, J.peopleOf(cfg, s.id)) || 'من غير صاحب'}`))) : null,
    // رسالة واحدة عن كل اللي واقف في المرحلة بدل رسالة لكل طلب
    selPpl.some(e => e !== low(who.email)) && list.length > 1 ? h('div', { class: 'task' }, h('div', {}, `${list.length} طلبات واقفة على «${sel.name}» عند ${peopleText(cfg, who, selPpl)}`),
      h('button', { type: 'button', class: 'btn', onclick: ev => chatStep(env, cfg, 'reqs', { name: `${sel.name}: ${list.length} طلبات مستنية` }, sel.id, null, ev) }, '💬 رسالة عنهم كلهم')) : null,
    list.length ? h('div', {}, list.map(r => {
      const pr = J.reqProgress(cfg, r, state.items), note = canNote && !r.closed ? noteToggle(env, cfg, r) : null;
      return h('div', { class: 'task rq' },
        h('div', { class: 'rq-h' }, h('div', {},
          h('div', { class: 't1' }, r.code, ' · ', r.name, r.category ? h('span', { class: 'muted small' }, ' — ', r.category) : null),
          h('div', { class: 'chips', style: 'margin:4px 0' }, J.stepsOn(cfg, 'request').map(s => stepChip(cfg, r, s))),
          h('div', { class: 't2' }, `${pr.lines} بند في التسعير · ${pr.products} منتج اتبدأ · ${pr.ready} خلص الرحلة`, r.createdByName ? ` · عمله ${r.createdByName}` : '', r.createdAt ? ` ${ago(r.createdAt)}` : '')),
        h('span', { class: 'chips' }, note?.btn, h('button', { class: 'btn', onclick: () => requestDialog(env, cfg, who, r) }, 'افتح'))),
        waitLines(env, cfg, who, r), note?.slot);
    })) : empty(ui.reqOpen ? 'مفيش طلبات مفتوحة.' : 'مفيش طلبات مقفولة.'));
}

function newRequest(env, cfg) {
  const f = { name: '', category: '', notes: '' };
  const cats = h('datalist', { id: 'jr-cats' }, cfg.categories.map(c => h('option', { value: c })));
  const box = modal(h('h3', {}, '🔎 طلب بحث عن منتج'), cats,
    h('label', {}, 'بتدوّر على إيه؟'), h('input', { onchange: e => { f.name = e.target.value; } }),
    h('label', {}, 'القسم'), h('input', { list: 'jr-cats', onchange: e => { f.category = e.target.value; } }),
    h('label', {}, 'ملاحظات'), h('textarea', { rows: 3, onchange: e => { f.notes = e.target.value; } }),
    h('div', { class: 'bar' }, h('button', { class: 'primary', onclick: async e => {
      e.target.disabled = true;
      try { const r = await call(env, { act: 'reqNew', ...f }); box.close(); toast('✅ ' + r.code); env.redraw(); }
      catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; }
    } }, '💾 احفظ'), h('button', { class: 'btn', onclick: () => box.close() }, 'إلغاء')));
}

const numIn = (o, k, extra = {}) => h('input', { inputmode: 'decimal', dir: 'ltr', value: o[k] ?? '', oninput: e => { o[k] = e.target.value; }, ...extra });
const cell = (label, el) => h('div', {}, h('label', {}, label), el);
// ⚡ إضافة منتج مباشر: كود جديد ويبدأ الوصف والصور والسيو، والكلمات المفتاحية بتروح لصاحبها بالتوازي
function directDialog(env, cfg, names) {
  const f = { name: '', category: '', size: '', weight: '', price: '', salePrice: '', cost: '', notes: '', props: {} };
  const kw = J.stepsOn(cfg, 'request').find(s => s.fields.some(x => x.key === 'j:keywords'));
  const propBox = h('div', { class: 'two' });
  const drawProps = () => propBox.replaceChildren(...J.propsFor(cfg, f.category).map(p => cell(p.label + (p.required ? ' *' : ''), p.options.length
    ? h('select', { style: 'width:100%', onchange: e => { f.props[p.label] = e.target.value; } }, h('option', { value: '' }, 'اختار'), p.options.map(o => h('option', { value: o, selected: f.props[p.label] === o }, o)))
    : h('input', { value: f.props[p.label] || '', oninput: e => { f.props[p.label] = e.target.value; } }))));
  drawProps();
  const box = modal(h('div', { class: 'jr-form' }, h('h3', {}, '⚡ إضافة منتج مباشر'),
    h('datalist', { id: 'jr-cats-d' }, cfg.categories.map(c => h('option', { value: c }))),
    cell('اسم المنتج *', h('input', { oninput: e => { f.name = e.target.value; } })),
    cell('القسم *', h('input', { list: 'jr-cats-d', oninput: e => { f.category = e.target.value.trim(); drawProps(); } })),
    propBox,
    h('div', { class: 'two' }, cell('السعر *', numIn(f, 'price')), cell('بعد الخصم', numIn(f, 'salePrice')), cell('التكلفة' + (cfg.requireCost ? ' *' : ''), numIn(f, 'cost')),
      cell('الحجم', h('input', { placeholder: 'زي 50 مل', oninput: e => { f.size = e.target.value; } })), cell('وزن الشحن (كجم)', numIn(f, 'weight'))),
    cell('ملاحظات للفريق', h('textarea', { rows: 3, style: 'min-height:70px', oninput: e => { f.notes = e.target.value; } })),
    h('p', { class: 'muted small' }, 'هياخد كود جديد ويبدأ الوصف والصور والسيو على طول.', kw ? ` الكلمات المفتاحية هتروح لـ ${names(kw.id) || `صاحب «${kw.name}» (لسه محدش متحدد في الإعدادات)`}، والوصف مايخلصش غير لما تتكتب.` : ''),
    h('div', { class: 'bar' }, h('button', { class: 'primary', onclick: async e => {
      if (!f.name.trim() || !f.category) return toast('⚠️ اكتب اسم المنتج والقسم.');
      e.target.disabled = true;
      try { const r = await call(env, { act: 'direct', line: f }); box.close(); toast(`✅ ${r.sku} بدأ رحلته`); env.redraw(); }
      catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; }
    } }, '🚀 ضيف وابدأ'), h('button', { class: 'btn', onclick: () => box.close() }, 'إلغاء'))));
}
// 🔄 تحديث منتج حالي: يختار المنتج، وبعدها إيه اللي محتاج يتحدّث (كل حاجة بتروح لصاحبها بملاحظة)
function updateDialog(env, cfg, names) {
  const box = modal(h('div', { class: 'jr-form' })), root = box.querySelector('.jr-form');
  const cancel = () => h('button', { class: 'btn', onclick: () => box.close() }, 'إلغاء');
  const all = env.state.items.filter(i => !i.deleted).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'ar'));
  const img = i => { const x = (i.images || [])[0], u = typeof x === 'string' ? x : x?.url; return u ? thumb(u) : h('span', { class: 'prd-thumb', style: 'display:inline-grid;place-content:center;flex:none' }, '📦'); };
  const pick = () => {
    const res = h('div', { class: 'pickl' });
    const fill = q => { const ws = J.normAr(q).split(/\s+/).filter(Boolean), L = all.filter(i => { const t = J.normAr(`${i.sku} ${i.name} ${i.category || ''}`) + ' ' + String(i.sku || '').toLowerCase(); return ws.every(w => t.includes(w) || t.includes(w.toLowerCase())); });
      res.replaceChildren(...(L.length ? L.slice(0, 30).map(i => h('button', { type: 'button', disabled: i.status === 'journey', onclick: () => form(i) }, img(i),
        h('span', {}, h('b', {}, i.name || i.sku), h('div', { class: 'small muted' }, h('span', { dir: 'ltr' }, i.sku), i.status === 'journey' ? ' · في الرحلة دلوقتي ' + J.whereIs(cfg, i).label : i.category ? ' · ' + catName(i.category) : '')))) : [h('p', { class: 'muted small' }, 'مفيش منتج بالاسم أو الكود ده في الكتالوج.')]),
        ...(L.length > 30 ? [h('p', { class: 'muted small' }, `و${L.length - 30} كمان. اكتب جزء من الاسم أو الكود.`)] : [])); };
    root.replaceChildren(h('h3', {}, '🔄 تحديث منتج حالي'), cell('أنهي منتج؟', h('input', { type: 'text', placeholder: 'اكتب الاسم أو الكود', oninput: e => { fill(e.target.value); } })), res, h('div', { class: 'bar' }, cancel()));
    fill(''); box.touched = false;
  };
  const form = it => {
    const on = {}, f = { price: it.price ?? '', salePrice: it.salePrice ?? '', cost: it.cost ?? '' }; let money1 = false;
    const row = (label, body, set) => { const w = h('div', { class: 'ask' }), b = h('div', { hidden: true }, body); w.append(h('label', { class: 'check' }, h('input', { type: 'checkbox', onchange: e => { set(e.target.checked); b.hidden = !e.target.checked; w.classList.toggle('on', e.target.checked); } }), h('span', {}, label)), b); return w; };
    const steps = it.variantOf ? [] : J.updatable(cfg);
    root.replaceChildren(h('div', {}, h('h3', {}, '🔄 تحديث منتج حالي'), h('div', { class: 'ro' }, h('div', {}, h('b', {}, it.name), ' · ', h('span', { dir: 'ltr' }, it.sku), ' ', h('button', { class: 'link small', onclick: pick }, 'غيّر المنتج'))),
      h('b', {}, 'إيه اللي محتاج يتحدّث؟'),
      row('💰 السعر', h('div', { class: 'two' }, cell('السعر', numIn(f, 'price')), cell('بعد الخصم', numIn(f, 'salePrice')), cell('التكلفة', numIn(f, 'cost', { placeholder: 'سيبها فاضية لو زي ما هي' }))), v => { money1 = v; }),
      steps.map(s => row(h('span', {}, s.icon, ' ', s.name, names(s.id) ? h('span', { class: 'muted small' }, ' · عند ', names(s.id)) : null), h('textarea', { rows: 2, placeholder: 'إيه المطلوب بالظبط؟', oninput: e => { on[s.id] = e.target.value; } }), v => { if (v) on[s.id] ??= ''; else delete on[s.id]; })),
      it.variantOf ? h('p', { class: 'muted small' }, `ده وزن تاني جوه ${it.variantOf}: الوصف والصور والسيو بيتحدّثوا من المنتج الأساسي.`) : null,
      h('p', { class: 'muted small' }, 'المنتج بيفضل على المتجر زي ما هو. المراحل اللي هتختارها بتروح لأصحابها وبعدها الاعتماد، وبعده التعديل بيستنى الرفع في «المنصات». السعر لوحده بيستنى الرفع على طول؛ ومع مراحل تانية بيستنى الاعتماد معاهم.'),
      h('div', { class: 'bar' }, h('button', { class: 'primary', onclick: async e => {
        const cost = String(f.cost ?? '').trim(), a = { steps: on, ...(money1 ? { price: f.price, salePrice: f.salePrice, ...(cost && +cost !== +(it.cost ?? NaN) ? { cost } : {}) } : {}) };
        if (!money1 && !Object.keys(on).length) return toast('⚠️ اختار إيه اللي محتاج يتحدّث.');
        e.target.disabled = true;
        try { const r = await call(env, { act: 'update', id: it.id, ...a }); box.close(); toast(r.steps.length ? `✅ طلب التحديث راح لأصحاب المراحل (${r.steps.length})` : '✅ السعر اتحدّث ومستني الرفع في «المنصات»'); env.redraw(); }
        catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; }
      } }, '🔄 ابعت التحديث'), cancel())));
  };
  pick();
}

const call = (env, data) => env.store.call('journeyAct', { brandId: env.brand.id, ...data });

// الطلب: المراحل + سطور التسعير
async function requestDialog(env, cfg, who, r) {
  const { brand, state } = env;
  const cur = brand.currency || 'SAR';
  const canPrice = J.canStep(cfg, who, 'pricing');
  const pricing = J.stepById(cfg, 'pricing');
  const prState = pricing ? J.stepState(cfg, r, pricing) : 'open';
  const kwOk = J.kwTargets(cfg).length > 0;
  const box = modal(h('h3', {}, `📝 ${r.code} · ${r.name}`));
  const inner = box.firstChild;
  const draw = async () => {
    let costs = {};
    if (canPrice || env.can.costAccess) costs = (await call(env, { act: 'costs', id: r.code }).catch(() => ({ lines: {} }))).lines || {};
    const lines = h('tbody');
    const row = (L = {}) => {
      const v = { ...L, cost: costs[L.id] ?? null, props: { ...(L.props || {}) } };
      const started = !!L.sku;
      // خصائص القسم (زي الجنس للعطور) من إعدادات الرحلة
      const propEls = J.propsFor(cfg, v.category || r.category).map(p => started || !canPrice ? (v.props[p.label] ? h('span', { class: 'pill gray' }, p.label + ': ' + v.props[p.label]) : null)
        : p.options.length ? h('select', { title: p.label, onchange: e => { v.props[p.label] = e.target.value; dirty = true; } }, h('option', { value: '' }, p.label + (p.required ? ' *' : '')), p.options.map(o => h('option', { value: o, selected: v.props[p.label] === o }, o)))
        : h('input', { placeholder: p.label + (p.required ? ' *' : ''), value: v.props[p.label] || '', onchange: e => { v.props[p.label] = e.target.value; dirty = true; } }));
      const inp = (k, ph, w) => h('input', { value: v[k] ?? '', placeholder: ph, readonly: started || !canPrice, dir: ['price', 'salePrice', 'cost', 'weight'].includes(k) ? 'ltr' : 'auto', style: w ? `min-width:${w}px` : null, onchange: e => { v[k] = e.target.value; dirty = true; } });
      let dirty = false;
      const save = async () => {
        if (!dirty) return;
        const x = await call(env, { act: 'line', id: r.code, line: { id: L.id, name: v.name, size: v.size, price: v.price, salePrice: v.salePrice, cost: v.cost, weight: v.weight, notes: v.notes, ownKw: !!v.ownKw, skuWanted: v.skuWanted, category: v.category, props: v.props, sizeOf: v.sizeOf } });
        const isNew = !L.id; Object.assign(L, x.line); dirty = false; box.touched = false;
        r.lines = isNew ? [...(r.lines || []), L] : (r.lines || []).map(l => l.id === L.id ? L : l);
      };
      const prof = v.cost != null && (v.salePrice || v.price) ? ((+(v.salePrice || v.price)) / 1.15 - +v.cost) : null;
      return h('tr', {},
        h('td', {}, inp('name', 'اسم المنتج', 180), propEls.some(Boolean) ? h('div', { class: 'chips', style: 'margin-top:4px' }, propEls) : null, v.sizeOf ? h('div', { class: 'small muted' }, '🧩 خيار جوه ', h('b', { dir: 'ltr' }, v.sizeOf), ' (اكتب الحجم)') : null,
          kwOk && canPrice && !started && !r.closed && !v.sizeOf ? h('label', { class: 'kwl', title: 'لما تدوس «🚀 ابدأ» يروح لأصحاب الكلمات المفتاحية يكتبوا كلمات تخصه، بدل كلمات الطلب' }, h('input', { type: 'checkbox', checked: !!v.ownKw, onchange: e => { v.ownKw = e.target.checked; dirty = true; } }), '🔑 محتاج كلمات مفتاحية لوحده') : null), h('td', {}, inp('size', 'الحجم/الوزن')), h('td', {}, inp('price', 'قبل الخصم')), h('td', {}, inp('salePrice', 'بعد الخصم')),
        canPrice || env.can.costAccess ? h('td', {}, inp('cost', 'التكلفة')) : null,
        h('td', { class: 'small ' + (prof == null ? '' : prof < 0 ? 'neg' : 'pos') }, prof == null ? '' : money(prof, cur)),
        h('td', {}, h('textarea', { rows: 1, readonly: started || !canPrice, placeholder: 'ملاحظات (نوتات…)', onchange: e => { v.notes = e.target.value; dirty = true; } }, v.notes || '')),
        h('td', {}, started ? h('div', {}, h('b', { dir: 'ltr' }, '✅ ', L.sku), canPrice && !r.closed ? h('button', { class: 'link', title: 'حجم تاني لنفس المنتج: بيبقى خيار جوه المنتج ده على المتجر (مش منتج لوحده)، وبياخد وصفه وصوره، فمحتاج تسعير واعتماد بس', onclick: () => { lines.append(row({ name: L.name, category: L.category, props: L.props, notes: L.notes, sizeOf: L.sku })); } }, ' ➕ وزن تاني') : null) : canPrice ? h('div', { class: 'bar', style: 'margin:0' },
          h('button', { class: 'btn', title: 'احفظ السطر', onclick: async e => { e.target.disabled = true; try { await save(); toast('✅ اتحفظ'); await draw(); } catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; } } }, '💾'),
          L.id ? h('button', { class: 'primary', title: 'يتعمل منتج بكود جديد في الكتالوج ويبدأ رحلته', disabled: prState === 'waiting' && !who.isMgr, onclick: async e => {
            e.target.disabled = true;
            try { await save(); const x = await call(env, { act: 'start', id: r.code, lineId: L.id }); toast(`🚀 ${x.sku} بدأ رحلته`); r.lines = (r.lines || []).map(l => l.id === L.id ? { ...l, sku: x.sku } : l); await env.reload(); draw(); }
            catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; }
          } }, '🚀 ابدأ') : null,
          L.id ? h('button', { class: 'link', title: 'امسح السطر', onclick: async () => { if (!await uiConfirm('تمسح السطر ده؟', { ok: 'امسح', danger: true })) return; await call(env, { act: 'lineDel', id: r.code, lineId: L.id }); r.lines = r.lines.filter(l => l.id !== L.id); draw(); } }, '✖') : null) : ''));
    };
    lines.replaceChildren(...(r.lines || []).map(row), ...(canPrice && !r.closed ? [row({})] : []));
    const made = env.state.items.filter(i => i.journey?.req === r.code && !i.deleted);
    inner.replaceChildren(...[h('h3', {}, `📝 ${r.code} · ${r.name}`),
      h('div', { class: 'ro' }, r.category ? [h('b', {}, 'القسم: '), r.category, ' · '] : null, r.notes ? [h('b', {}, 'ملاحظات: '), h('span', { style: 'white-space:pre-line' }, r.image ? r.notes.replace(/\nالصورة: \S+$/, '') : r.notes)] : null,
        /^https:\/\//.test(r.image || '') ? h('a', { href: r.image, target: '_blank', rel: 'noopener', style: 'display:block;margin-top:8px' }, h('img', { src: r.image, alt: 'صورة الاقتراح', loading: 'lazy', style: 'max-width:160px;max-height:160px;border-radius:10px;display:block' })) : null,
        r.taskFiles?.length ? h('div', { class: 'ld-files' }, h('b', {}, '📎 الشغل المعتمد: '), r.taskFiles.filter(f => /^https:\/\//.test(f.url || '')).map(f => h('a', { href: f.url, target: '_blank', rel: 'noopener', title: f.name }, f.thumb ? h('img', { src: f.thumb, alt: f.name, loading: 'lazy' }) : h('span', { class: 'no-dialect', dir: 'auto' }, f.name || 'ملف')))) : null),
      h('div', { class: 'jr' }, h('div', { class: 'chips' }, J.stepsOn(cfg, 'request').map(s => {
        const st = J.stepState(cfg, r, s);
        const open = J.canStep(cfg, who, s.id) && s.kind !== 'pricing';
        return h('button', { class: 'link', disabled: !open && st !== 'done', onclick: () => s.kind !== 'pricing' && stepDialog(env, cfg, who, 'req', r, s) }, stepChip(cfg, r, s));
      })), waitLines(env, cfg, who, r)),
      readOnlyRequest(cfg, r),
      h('h4', {}, '💰 التسعير', prState === 'waiting' ? h('span', { class: 'muted small' }, ' (مستني الاقتراحات والكلمات المفتاحية)') : null),
      h('div', { class: 'table-wrap jr-lines' }, h('table', {}, h('thead', {}, h('tr', {}, ['المنتج', 'الحجم', 'السعر', 'بعد الخصم', (canPrice || env.can.costAccess) && 'التكلفة', 'الربح', 'ملاحظات', ''].filter(x => x !== false).map(x => h('th', {}, x)))), lines)),
      canPrice ? h('p', { class: 'muted small' }, 'اكتب البند ودوس 💾، وبعدين «🚀 ابدأ» = يتعمله كود جديد ويدخل الكتالوج «في الرحلة» ويبدأ الوصف والصور والسيو مع بعض.') : null,
      made.length ? h('div', {}, h('h4', {}, 'المنتجات اللي اتبدأت'), h('ul', {}, made.map(i => h('li', {}, h('b', { dir: 'ltr' }, i.sku), ' ', i.name, ' — ', J.whereIs(cfg, i).label)))) : null,
      canPrice && kwOk ? ownKwCard(env, cfg, who, r, made, async () => { await env.reload?.(); await draw(); }) : null,
      h('div', { class: 'bar' },
        canPrice ? h('button', { class: 'btn', onclick: async () => { if (!await uiConfirm(r.closed ? 'تفتح الطلب تاني؟' : 'تقفل الطلب؟ (مش هيظهر في المفتوح)', { ok: r.closed ? 'افتح الطلب' : 'اقفل الطلب' })) return; await call(env, { act: 'reqClose', id: r.code, open: !!r.closed }); box.close(); env.redraw(); } }, r.closed ? '🔓 افتح الطلب' : '🔒 اقفل الطلب') : null,
        h('button', { class: 'btn', onclick: async () => { if (box.touched && canPrice && !await uiConfirm('تقفل من غير حفظ؟ فيه سطر مكتوب وماتحفظش (زرار 💾 جنب السطر).', { ok: 'اقفل من غير حفظ', cancel: 'كمّل كتابة', danger: true })) return; box.close(); env.redraw(); } }, 'إغلاق'))].filter(Boolean));
  };
  await draw();
}

// 🔑 منتجات كلماتها غير كلمات الطلب: يعلّم عليها وترجع لأصحاب الكلمات بخانة الكلمات بس (الصور والمتجر مابيقفوش)
function ownKwCard(env, cfg, who, r, made, again) {
  // لسه مفيش كلمات للطلب أصلًا (زي الإضافة المباشرة): هي عند صاحبها فعلًا
  const src = J.kwTargets(cfg)[0].src; if (!J.isDone(r, src)) return null;
  const wait = made.filter(i => i.status === 'journey' && J.kwPending(cfg, i)), can = made.filter(i => !J.kwBlock(cfg, i));
  if (!wait.length && !can.length) return null;
  const ids = new Set(), names = J.uniq(J.kwTargets(cfg).flatMap(s => J.peopleOf(cfg, s.id))).map(e => cfg.names?.[e] || e.split('@')[0]).join(' و');
  let note = '';
  const label = i => [h('b', { dir: 'ltr' }, i.sku), ' ', i.name];
  const go = h('button', { type: 'button', class: 'primary', disabled: true, onclick: async () => {
    go.disabled = true; const list = [...ids];
    try {
      await call(env, { act: 'kwAsk', ids: list, note }); await again();
      undoToast(list.length === 1 ? '🔑 المنتج راح للكلمات المفتاحية' : `🔑 ${list.length} منتجات راحت للكلمات المفتاحية`, async () => { await call(env, { act: 'kwAsk', ids: list, cancel: true }); await again(); });
    } catch (e) { toast('⚠️ ' + e.message); go.disabled = false; }
  } });
  const count = () => { go.disabled = !ids.size; go.textContent = '🔑 ابعت للكلمات المفتاحية' + (ids.size ? ` (${ids.size})` : ''); };
  count();
  return h('div', { class: 'kwown' }, h('h4', { style: 'margin:0 0 4px' }, '🔑 منتج كلمات الطلب مش مناسبة له؟'),
    can.length ? h('p', { class: 'muted small', style: 'margin:0' }, 'علّم عليه ويروح ', names ? h('b', {}, names) : 'لأصحاب الكلمات', ' يكتبوا كلمات تخصه بس، مش الطلب من الأول. الوصف والسيو بيستنوا الكلمات، ولو كانوا خلصوا بيرجعوا يتظبطوا عليها. الصور ماشية عادي.') : null,
    wait.map(i => h('div', { class: 'kwi' }, h('span', {}, label(i), h('div', { class: 'small muted' }, '⏳ مستني الكلمات من ', J.kwStepsOf(cfg, i).filter(s => !J.isDone(i, s.id)).flatMap(s => J.peopleOf(cfg, s.id)).map(e => cfg.names?.[e] || e.split('@')[0]).join(' و') || 'مدير القسم')),
      h('button', { type: 'button', class: 'btn', onclick: async e => {
        if (!await uiConfirm('تلغي طلب الكلمات؟\nالمنتج هيرجع يمشي على الكلمات اللي كان عليها.', { ok: 'الغي الطلب', cancel: 'سيبه' })) return;
        e.target.disabled = true; try { await call(env, { act: 'kwAsk', ids: [i.id], cancel: true }); await again(); } catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; }
      } }, 'الغي'))),
    can.map(i => { const own = i.journey.ownKw ? J.keywordsFor(cfg, i, r) : null;
      return h('label', { class: 'kwi' }, h('input', { type: 'checkbox', onchange: e => { e.target.checked ? ids.add(i.id) : ids.delete(i.id); count(); } }), h('span', {}, label(i), own ? h('div', { class: 'small muted' }, '🔑 كلماته: ', h('span', { class: 'no-dialect' }, own.join('، '))) : null)); }),
    can.length ? [h('textarea', { rows: 2, placeholder: 'ملاحظة ليهم (اختياري): المنتج ده إيه بالظبط', oninput: e => { note = e.target.value; } }), h('div', { class: 'bar' }, go)] : null);
}

function readOnlyRequest(cfg, r, noKeywords = false) {
  const d = r.data || {};
  const parts = [];
  if (d.suggestions?.length) parts.push(h('div', {}, h('b', {}, '💡 الاقتراحات: '), h('ul', {}, d.suggestions.map(s => h('li', {}, s.name || '', s.offer ? ` · ${s.offer}` : '', s.link ? [' · ', h('a', { href: s.link, target: '_blank', rel: 'noopener' }, 'لينك ↗')] : '')))));
  if (d.noteDesc) parts.push(h('div', {}, h('b', {}, 'على الوصف: '), d.noteDesc));
  if (d.noteSeo) parts.push(h('div', {}, h('b', {}, 'على السيو: '), d.noteSeo));
  if (d.keywords?.length && !noKeywords) parts.push(h('div', {}, h('b', {}, '🔑 الكلمات المفتاحية: '), d.keywords.join('، ')));
  if (d.competitors?.length) parts.push(h('div', {}, h('b', {}, '🔎 المنافسين: '), d.competitors.map((u, i) => [i ? ' · ' : '', /^https?:/.test(u) ? h('a', { href: u, target: '_blank', rel: 'noopener' }, 'منافس ' + (i + 1)) : u])));
  return parts.length ? h('div', { class: 'ro' }, parts) : null;
}

// ─────────── فورم مرحلة ───────────
// مسودة على الجهاز: اللي اتكتب في فورم المرحلة وماتحفظش بيفضل لحد ما يتحفظ (قفل الفورم أو الصفحة مايضيعوش)
const draftKey = (env, who, kind, doc, step) => `mahal_jdraft:${env.brand.id}:${kind}:${doc.id || doc.code}:${step.id}:${who.email || ''}`;
const draftGet = k => { try { const d = JSON.parse(localStorage.getItem(k) || 'null'); return d && d.vals && Object.keys(d.vals).length ? d : null; } catch { return null; } };
const draftSet = (k, vals) => { try { Object.keys(vals).length ? localStorage.setItem(k, JSON.stringify({ vals, at: new Date().toISOString() })) : localStorage.removeItem(k); } catch {} };
const draftDel = k => { try { localStorage.removeItem(k); } catch {} };

// back = يرجع لفورم المنتج بعد ما يقفل (لما يتفتح منه تعديل الكلمات المفتاحية)
// fix = مرحلة المراجعة أو الاعتماد اللي فاتح منها: الفورم بيتفتح للتعديل المباشر على مرحلة خلصت من غير ترجيع (op: fix)
export function stepDialog(env, cfg, who, kind, doc0, step, fix = null, back = null) {
  const { state, brand } = env;
  const isItem = kind === 'item';
  // القايمة اللي اتفتح منها الفورم ممكن تكون مرسومة قبل آخر حفظ: خد أحدث نسخة من المستند عشان المحفوظ مايبانش ممسوح
  doc0 = (isItem ? state.items : state.requests)?.find(x => (x.id && x.id === doc0.id) || (!isItem && x.code && x.code === doc0.code)) || doc0;
  let doc = doc0;
  const st = J.stepState(cfg, doc, step);
  const mineStep = J.canStep(cfg, who, step.id);
  // زي «قبل الاعتماد» في القديم: صاحب المرحلة يعدّل شغله اللي خلص طول ما المنتج مااتعتمدش
  const reqOpen = isItem || !doc.closed || (st === 'done' && !step.kind && J.reqInUse(doc.code, state.items));
  const ownDone = st === 'done' && !step.kind && (isItem ? doc.status === 'journey' : reqOpen) && J.peopleOf(cfg, step.id).includes(who.email);
  const editable = fix ? true : mineStep && reqOpen && (st === 'open' || ownDone || (who.isMgr && step.kind !== 'pricing'));
  const vals = {};
  // رجّع المسودة اللي ماتحفظتش (لو فيه) فوق بيانات المستند
  const dKey = draftKey(env, who, kind, doc0, step);
  let draft = editable && step.fields.length ? draftGet(dKey) : null;
  if (draft) { try { doc = J.applyPatch(doc0, J.fieldsPatch(step, doc0, draft.vals, isItem, cfg)); Object.assign(vals, draft.vals); } catch { draft = null; draftDel(dKey); } }
  let dirty = !!draft, dTm = null, saved = false;
  const touch = () => { dirty = true; clearTimeout(dTm); dTm = setTimeout(() => draftSet(dKey, vals), 400); };
  const req = isItem ? (state.requests || []).find(r => r.code === doc.journey?.req) : null;
  const ret = (isItem ? doc.journey?.steps : doc.steps)?.[step.id]?.returned;
  // 📏 العدّاد والتشيك: بيتحسبوا وانت بتكتب بنفس قواعد السيرفر
  const rules = cfg.rules || J.rulesOf({});
  const COUNT = { seoTitle: [rules.seo.titleMin, rules.seo.titleMax], seoSlug: [0, rules.seo.urlMax], seoDesc: [rules.seo.descMin, rules.seo.descMax] };
  const counters = {};
  const counter = key => (counters[key] = h('span', { class: 'cnt' }));
  const chkBox = h('div', { class: 'chk' });
  const kwBox = h('div', { class: 'kws' });
  const prevDiv = h('div', { style: 'margin-top:8px' });
  const prevBox = h('details', { class: 'ro' }, h('summary', {}, '👁️ معاينة الوصف النهائي (زي ما هيترفع على المتجر)'), prevDiv);
  const keywords = J.keywordsFor(cfg, doc, req);
  const refresh = () => {
    if (!step.checks) return;
    let after = doc;
    try { after = J.applyPatch(doc, J.fieldsPatch(step, doc, vals, isItem, cfg)); } catch {}
    const rows = J.stepChecks(cfg, step, after, { req });
    const bad = rows.filter(r => !r[2]);
    chkBox.className = 'chk' + (bad.length ? '' : ' ok');
    chkBox.replaceChildren(h('b', {}, bad.length ? `📏 التشيك: فاضل ${bad.length}` : '📏 التشيك: ✅ كله تمام، تقدر تدوس «خلصت»'),
      ...[...bad, ...rows.filter(r => r[2])].map(r => h('div', { class: 'r ' + (!r[2] ? 'bad' : r[3] === 'info' ? 'info' : 'good') }, r[1])));
    const d = after.journey?.data || after.data || {};
    // الوصف بيتبني عندنا بنفس دالة السيرفر (النصوص متأمّنة واللينكات https بس)
    prevDiv.innerHTML = typeof after.description === 'string' ? after.description : '';
    const len = k => String((k === 'seoTitle' || k === 'seoDesc' ? String(after[k] || '').replace(/\s+/g, ' ') : after[k]) || '').trim().length;
    for (const [k, [lo, hi]] of Object.entries(COUNT)) if (counters[k]) { const n = len(k); counters[k].textContent = `${n}/${hi}`; counters[k].className = 'cnt ' + (!n ? '' : n < lo || n > hi ? 'bad' : 'good'); }
    if (counters.sentence) {
      const tpl = J.templateFor(cfg, doc.category);
      const sc = tpl ? J.sentenceChecks(rules, tpl, d.sections || {}, { name: doc.name, qty: d.size, keywords }) : null;
      const n = sc?.len || 0;
      counters.sentence.textContent = `${n}/${rules.sentence.max} حرف` + (sc?.prefix ? ` (جملتك ${sc.bodyLen} من ${sc.lo}–${sc.hi})` : '');
      counters.sentence.className = 'cnt ' + (!n ? '' : n < rules.sentence.min || n > rules.sentence.max ? 'bad' : 'good');
      if (sc) kwBox.replaceChildren(sc.kws.length ? h('small', { class: 'muted' }, '🔑 الكلمات المفتاحية (المشطوبة اتستخدمت): ') : null, ...sc.kws.map(k => h('span', { class: k.used ? 'used' : '' }, k.k, k.name ? ' (في الاسم)' : '')));
    }
    if (step.checks === 'seo' && !counters.sentence) {
      const used = t => J.normAr(t);
      const all = [after.seoTitle, after.seoDesc].map(x => used(x || '')).join(' ');
      const kws = J.keywordsOf(keywords);
      kwBox.replaceChildren(kws.length ? h('small', { class: 'muted' }, '🔑 الكلمات المفتاحية (المشطوبة موجودة في العنوان أو الوصف): ') : null, ...kws.map(k => h('span', { class: all.includes(used(k)) ? 'used' : '' }, k)));
    }
  };
  const rulesList = step.checks ? h('details', { class: 'rules' }, h('summary', {}, '📋 قواعد المرحلة دي'), h('ul', {}, J.rulesText(rules, step.checks).map(t => h('li', {}, t)))) : null;
  const fieldEl = f => {
    const cur = J.getVal(doc, f.key);
    const set = v => { vals[f.key] = v; if (editable) touch(); };
    const lab = h('label', {}, f.label, f.required ? ' *' : '');
    if (f.type === 'rows') {
      const rows = structuredClone(Array.isArray(cur) ? cur : []); if (editable) rows.push({});
      const tb = h('tbody');
      // السطر الجديد بيتضاف تحت من غير ما الجدول يتعاد رسمه (عشان المؤشر مايطيرش وانت بتكتب)
      const rowEl = r => h('tr', {}, f.cols.map(([k, l]) => h('td', {}, h('input', { value: r[k] || '', placeholder: l, readonly: !editable, dir: k === 'link' ? 'ltr' : 'auto', onchange: e => { r[k] = e.target.value; set(rows); if (r === rows[rows.length - 1] && editable && e.target.value) { rows.push({}); tb.append(rowEl(rows[rows.length - 1])); } } }))));
      tb.replaceChildren(...rows.map(rowEl));
      return h('div', {}, lab, h('table', { class: 'rows' }, h('thead', {}, h('tr', {}, f.cols.map(([, l]) => h('th', {}, l)))), tb));
    }
    if (f.type === 'sections') {
      const tpl = J.templateFor(cfg, doc.category);
      if (tpl?.length) {
        const secs = { ...(isItem ? doc.journey?.data?.sections : doc.data?.sections) || {} };
        return h('div', {}, lab, h('small', { class: 'muted' }, 'كل قسم في الوصف لوحده؛ الوصف النهائي بيتبني منهم بالترتيب.'),
          tpl.map(s => {
            const isSent = String(s.label).trim() === rules.sentence.labels.sentence;
            const prefix = isSent ? J.withWeight(doc.name, doc.journey?.data?.size) : '';
            return h('div', { class: 'sec' }, h('b', {}, s.label), isSent ? counter('sentence') : null, s.hint ? h('small', { class: 'muted' }, s.hint) : null,
              isSent && prefix ? h('div', { class: 'prefix' }, '🔒 بيتحط في أول الجملة لوحده: «', prefix, '» (مايتكتبش تاني)') : null,
              h('textarea', { rows: isSent ? 4 : 3, readonly: !editable, onchange: e => { secs[s.n] = e.target.value; set({ sections: secs }); } }, secs[s.n] || ''));
          }));
      }
      return h('div', {}, lab, h('textarea', { rows: 8, readonly: !editable, onchange: e => set({ html: e.target.value }) }, cur || ''));
    }
    if (f.type === 'images') return imagesField(env, doc, editable, set, lab);
    if (f.type === 'links') {
      const rows = structuredClone(Array.isArray(cur) ? cur : []); if (editable) rows.push({ w: '', u: '' });
      const tb = h('tbody');
      const fill = () => tb.replaceChildren(...rows.map((r, i) => h('tr', {},
        h('td', {}, h('input', { value: r.w || '', placeholder: 'الكلمة زي ما هي في الوصف', readonly: !editable, onchange: e => { r.w = e.target.value; set(rows.filter(x => x.w || x.u)); } })),
        h('td', {}, h('input', { value: r.u || '', placeholder: 'https://…', dir: 'ltr', readonly: !editable, onchange: e => { r.u = e.target.value; set(rows.filter(x => x.w || x.u)); } })),
        editable ? h('td', {}, h('button', { class: 'link small', title: 'شيل', onclick: () => { rows.splice(i, 1); set(rows.filter(x => x.w || x.u)); fill(); refresh(); } }, '✕')) : null)));
      fill();
      return h('div', {}, lab, h('small', { class: 'muted' }, ' اللينك بيتحط على أول مكان للكلمة في الوصف.'),
        h('table', { class: 'rows' }, h('thead', {}, h('tr', {}, h('th', {}, 'الكلمة'), h('th', {}, 'اللينك'), editable ? h('th', {}, '') : null)), tb),
        editable ? h('button', { class: 'btn small', onclick: () => { rows.push({ w: '', u: '' }); fill(); } }, '➕ لينك') : null);
    }
    if (COUNT[f.key]) lab.append(counter(f.key));
    if (f.type === 'area' || f.type === 'html' || f.type === 'list') return h('div', {}, lab, h('textarea', { rows: f.type === 'list' ? 4 : 4, readonly: !editable, placeholder: f.type === 'list' ? 'كل واحدة في سطر' : '', onchange: e => set(e.target.value) }, Array.isArray(cur) ? cur.join('\n') : cur || ''));
    if (COUNT[f.key]) lab.append(counter(f.key));
    return h('div', {}, lab, h('input', { value: cur ?? '', readonly: !editable, dir: f.type === 'url' || f.key === 'seoSlug' ? 'ltr' : 'auto', onchange: e => set(e.target.value) }));
  };
  const send = async (op, extra = {}, btn) => {
    // راجعة بملاحظة ومفيش خانة اتغيّرت: اسأل قبل ما ترجع للمراجع زي ما هي
    if (op === 'done' && ret?.was) {
      let after = doc; try { after = J.applyPatch(doc, J.fieldsPatch(step, doc, vals, isItem, cfg)); } catch {}
      if (!J.changedSince(step, ret, after)?.length && !await uiConfirm(`تخلّصها من غير تعديل؟\nالمرحلة جت لك بملاحظة «${ret.note}» ومفيش حاجة اتغيّرت فيها من ساعتها. المراجع هيشوف إنها رجعت زي ما هي.`, { ok: 'خلّصها زي ما هي', cancel: 'أرجع أعدّل' })) return;
    }
    if (btn) btn.disabled = true;
    try {
      const r = await call(env, { act: 'step', kind, id: isItem ? doc.id : doc.code, step: step.id, op, values: vals, ...extra });
      toast(op === 'save' ? '✅ اتحفظ' : op === 'return' ? '↩️ رجعت' : r.status === 'ready' ? '✅ اتعتمد وبقى جاهز للرفع في الكتالوج' : '✅ خلصت · ' + r.where);
      clearTimeout(dTm); draftDel(dKey); dirty = false; box.touched = false;
      if (op !== 'save') { box.close(); env.redraw(); }
      else { saved = true; try { await env.reload?.(); } catch {} }   // عشان لو قفل وفتح تاني يلاقي اللي اتحفظ
    } catch (err) {
      // «خلصت» اترفضت (قواعد ناقصة مثلاً): اللي اتكتب يتحفظ برضه عشان مايضيعش، والمرحلة تفضل مفتوحة
      let kept = false;
      if (op === 'done' && editable && step.fields.length && Object.keys(vals).length) {
        try { await call(env, { act: 'step', kind, id: isItem ? doc.id : doc.code, step: step.id, op: 'save', values: vals }); kept = true; clearTimeout(dTm); draftDel(dKey); dirty = false; saved = true; try { await env.reload?.(); } catch {} } catch {}
      }
      toast('⚠️ ' + err.message + (kept ? '\n\n💾 اللي كتبته اتحفظ. كمّل الناقص ودوس «خلصت» تاني.' : ''));
    }
    if (btn) btn.disabled = false;
  };
  const others = J.stepsOn(cfg, step.on).filter(s => s.id !== step.id && s.kind !== 'pricing' && s.kind !== 'approve' && (step.kind === 'approve' || step.after.includes(s.id)));
  const retBox = !fix && (step.kind === 'review' || step.kind === 'approve') && mineStep && st === 'open' ? (() => {
    let to = others[0]?.id, note = '';
    return h('details', { class: 'ret' }, h('summary', {}, '↩️ رجّع مرحلة لصاحبها بملاحظة'),
      h('select', { onchange: e => { to = e.target.value; } }, others.map(s => h('option', { value: s.id }, s.icon + ' ' + s.name))),
      h('textarea', { rows: 2, placeholder: 'إيه اللي محتاج يتعدل؟', style: 'width:100%', onchange: e => { note = e.target.value; } }),
      h('button', { class: 'btn', onclick: e => send('return', { to, note }, e.target) }, '↩️ رجّع'));
  })() : null;
  // المدير فاتح مرحلة خلصت: يرجّعها لصاحبها بملاحظة من هنا على طول (من غير ما يستنى دور المراجعة أو الاعتماد)
  const via = J.stepsOn(cfg, step.on).find(s => s.kind === 'approve' && s.id !== step.id) || J.stepsOn(cfg, step.on).find(s => s.id !== step.id);
  const mgrRet = !fix && who.isMgr && st === 'done' && via && step.kind !== 'approve' && (isItem ? doc.status === 'journey' : !doc.closed) ? (() => {
    let note = '';
    return h('details', { class: 'ret' }, h('summary', {}, '↩️ رجّع الشغل ده لصاحبه بملاحظة'),
      h('p', { class: 'muted small', style: 'margin:4px 0' }, `«${step.name}» هترجع مفتوحة عند صاحبها ومعاها ملاحظتك، واللي اتراجع بعدها هيتراجع تاني.`),
      h('textarea', { rows: 3, placeholder: 'إيه اللي محتاج يتعدل؟', style: 'width:100%', onchange: e => { note = e.target.value; } }),
      h('button', { class: 'btn', onclick: async e => {
        if (!note.trim()) return toast('⚠️ اكتب الملاحظة الأول');
        e.target.disabled = true;
        try { await call(env, { act: 'step', kind, id: isItem ? doc.id : doc.code, step: via.id, op: 'return', to: step.id, note }); toast('↩️ رجعت'); dirty = false; box.touched = false; box.close(); try { await env.reload?.(); } catch {} env.redraw(); }
        catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; }
      } }, '↩️ رجّع'));
  })() : null;
  // مرحلة الصور: المصمم بيشوف مكونات المنتج في كارت لوحده (بدل سطر النوتات والملاحظات)
  const design = isItem && step.fields.some(f => f.type === 'images');
  const jd = doc.journey?.data || {}, priceNote = design ? splitNotes(jd.notes).rest : jd.notes;
  const head = isItem
    ? h('div', { class: 'ro' }, h('b', { dir: 'ltr' }, doc.sku), ' · ', doc.name, doc.category ? ' · ' + doc.category : '',
        doc.price ? [' · ', money(doc.salePrice || doc.price, brand.currency || 'SAR')] : '', doc.journey?.data?.size ? ' · ' + doc.journey.data.size : '',
        Object.entries(doc.journey?.data?.props || {}).map(([k, x]) => ` · ${k}: ${x}`), doc.journey?.data?.sizeOf ? [' · 🧩 خيار جوه ', h('b', { dir: 'ltr' }, doc.journey.data.sizeOf), doc.size ? ` (${doc.size})` : ''] : null,
        priceNote ? h('div', {}, h('b', {}, 'ملاحظات التسعير: '), priceNote) : null,
        !design && doc.journey?.data?.fragNotes ? h('div', {}, h('b', {}, '🌸 النوتات: '), ['top', 'heart', 'base'].map(k => doc.journey.data.fragNotes[k]).filter(Boolean).join(' · '), doc.journey.data.notesFrom ? h('span', { class: 'muted small' }, ` (تلقائي من ${doc.journey.data.notesFrom}، راجعها)`) : null) : null,
        who.isMgr && doc.journey?.log?.length ? h('details', { class: 'small' }, h('summary', {}, `🕓 سجل المنتج (${doc.journey.log.length})`), h('ul', {}, [...doc.journey.log].reverse().slice(0, 60).map(l => h('li', {}, fmt(l.at), ' · ', l.byName || l.by || '', ': ', l.text)))) : null,
        who.isMgr && (doc.journey?.files || doc.journey?.filesError || Object.keys(J.legacyFileLinks(doc)).length) ? h('div', { class: 'small' }, '📁 ملفات الدرايف: ',
          [['desc', '✍️ الوصف'], ['seo', '🔍 السيو'], ['final', '📋 جاهز للرفع']].map(([k, l]) => [l, doc.journey.files?.[k] || J.legacyFileLinks(doc)[k], !doc.journey.files?.[k]]).filter(x => x[1]).map(([l, u, old]) => h('a', { href: u, target: '_blank', rel: 'noopener', style: 'margin-inline-end:8px' }, l + (old ? ' (القديم)' : ''))),
          doc.journey.filesError ? h('span', { class: 'muted' }, ' ⚠️ ', doc.journey.filesError) : null) : null)
    : h('div', { class: 'ro' }, h('b', {}, doc.code), ' · ', doc.name, doc.category ? ' · ' + doc.category : '', doc.notes ? h('div', {}, doc.notes) : null);
  // المراجع والمعتمد يعدّلوا مرحلة خلصت بنفسهم (الفورم الكامل بنفس القواعد) بدل ما يرجّعوها. مرحلة الصور بترجع لصاحبها
  const canFix = s => !fix && mineStep && (st === 'open' || (step.kind === 'review' && st === 'done' && s.checks === 'seo' && !J.approvedDoc(cfg, doc, isItem))) && step.after.includes(s.id) && !s.kind && !s.fields.some(f => f.type === 'images');
  // 🔑 قواعد الوصف والسيو ماشية على كلمات الطلب: لو غلط، صاحبها يعدّلها من هنا حتى لو الطلب اتقفل
  const kwStep = isItem && req && (step.checks || ['review', 'approve'].includes(step.kind)) ? J.stepsOn(cfg, 'request').find(s => s.fields.some(f => f.key === 'j:keywords')) : null;
  // المنتج ماشي على كلماته هو: كل واحد كتب إيه، وصاحبها يعدّلها من هنا
  const ownKw = isItem && doc.journey?.ownKw ? J.kwStepsOf(cfg, doc) : [];
  const kwOwn = ownKw.length && (step.src || step.checks || step.kind) ? h('div', { class: 'ro' }, h('b', {}, step.src ? '🔑 المطلوب: كلمات مفتاحية للمنتج ده بس' : '🔑 الكلمات المفتاحية للمنتج ده'),
    step.src && doc.journey.ownKw.note ? h('div', {}, '📝 ', h('span', { class: 'no-dialect' }, doc.journey.ownKw.note), ' — ', h('span', { class: 'no-dialect' }, doc.journey.ownKw.byName || '')) : null,
    ownKw.filter(s => s.id !== step.id).map(s => { const L = J.getVal(doc, s.fields[0].key) || [], nm = J.peopleOf(cfg, s.id).map(e => cfg.names?.[e] || e.split('@')[0]).join('، ');
      return h('div', {}, nm ? nm + ': ' : '', L.length ? h('span', { class: 'no-dialect' }, L.join('، ')) : '', J.isDone(doc, s.id) ? null : h('span', { class: 'muted' }, L.length ? ' (لسه ماخلصش)' : 'لسه ماكتبش'),
        !step.src && !fix && doc.status === 'journey' && J.isDone(doc, s.id) && J.canStep(cfg, who, s.id) ? h('button', { class: 'btn small', style: 'margin-inline-start:6px', onclick: () => { if (dirty) { clearTimeout(dTm); draftSet(dKey, vals); } box.close(); stepDialog(env, cfg, who, 'item', doc0, s, null, () => stepDialog(env, cfg, who, kind, doc0, step)); } }, '✏️ عدّلها') : null); })) : null;
  const kwLine = kwOwn || (kwStep && J.isDone(req, kwStep.id) && doc.status === 'journey' ? (() => {
    const twins = J.sameKeywords(req, state.requests), names = J.peopleOf(cfg, kwStep.id).map(e => cfg.names?.[e] || e.split('@')[0]).join('، ');
    return h('div', { class: twins.length ? 'ret' : 'ro' },
      h('b', {}, '🔑 الكلمات المفتاحية: '), (req.data?.keywords || []).join('، ') || 'لسه مفيش',
      twins.length ? h('div', { class: 'small' }, '⚠️ نفس الكلمات بالظبط مكتوبة لـ: ', twins.map(t => `${t.name} (${t.code})`).join(' · '), '. لو ده منتج مختلف تبقى منسوخة غلط ولازم تتعدّل الأول، لأن قواعد الوصف والسيو بتطلبها.') : null,
      J.canStep(cfg, who, kwStep.id)
        ? h('button', { class: 'btn small', style: 'margin-top:6px', onclick: () => { if (dirty) { clearTimeout(dTm); draftSet(dKey, vals); } box.close(); stepDialog(env, cfg, who, 'req', req, kwStep, null, () => stepDialog(env, cfg, who, kind, doc0, step, fix)); } }, '✏️ عدّل الكلمات المفتاحية')
        : names ? h('div', { class: 'small muted' }, 'لو الكلمات غلط، اللي بيعدّلها: ' + names) : null);
  })() : null);
  // المرحلة كانت راجعة وخلصت تاني: إيه اللي اتغيّر فيها
  const backNote = s => { const b = doc.journey?.steps?.[s.id]?.back; return b ? h('div', { class: b.changed.length ? 'small' : 'ret small' }, b.changed.length ? `🔁 اتعدّل بعد الترجيع: ${b.changed.join('، ')}` : `⚠️ رجعت زي ما هي: مفيش حاجة اتغيّرت بعد الترجيع`, b.note ? h('div', { class: 'muted' }, 'الملاحظة كانت: ' + b.note) : null) : null; };
  const prevSummary = isItem && !fix ? h('div', {},
    req ? readOnlyRequest(cfg, req, !!kwLine) : null,
    J.stepsOn(cfg, 'product').filter(s => s.id !== step.id && (step.kind === 'review' || step.kind === 'approve') && J.isDone(doc, s.id) && s.fields.length).map(s => h('details', { class: 'ro', open: step.after.includes(s.id) }, h('summary', {}, s.icon, ' ', s.name, ' ✓ ', h('span', { class: 'muted small' }, doc.journey.steps[s.id]?.byName || '', doc.journey.steps[s.id]?.fixedBy ? ` · عدّلها ${doc.journey.steps[s.id].fixedBy}` : '')),
      canFix(s) ? h('button', { class: 'btn small', style: 'margin:6px 0', onclick: () => { const go = () => { box.close(); stepDialog(env, cfg, who, kind, doc0, s, step); }; if (dirty) { clearTimeout(dTm); draftSet(dKey, vals); } go(); } }, `✏️ عدّل «${s.name}» بنفسك من غير ترجيع`) : null,
      backNote(s),
      s.fields.map(f => { const v = J.getVal(doc, f.key); return v == null || v === '' || (Array.isArray(v) && !v.length) ? null : h('div', {}, h('b', {}, f.label, ': '), f.type === 'images' ? h('span', {}, v.map(u => thumb(u))) : f.key === 'description' ? h('div', { class: 'desc-prev' }, ...htmlPreview(v)) : Array.isArray(v) ? v.map(x => typeof x === 'object' ? Object.values(x).filter(Boolean).join(' · ') : x).join('، ') : String(v)); })))) : null;
  const box = modal(h('div', { class: 'jr-form' },
    h('h3', {}, step.icon, ' ', step.name, st === 'done' ? ' ✓' : ''),
    head,
    draft ? h('div', { class: 'ret' }, '📝 رجّعنا اللي كنت كاتبه وماتحفظش (', fmt(draft.at), '). دوس «💾 احفظ» عشان يتسجّل. ',
      h('button', { class: 'link small', onclick: () => { clearTimeout(dTm); draftDel(dKey); dirty = false; box.close(); stepDialog(env, cfg, who, kind, doc0, step); } }, 'تجاهله وارجع للمحفوظ')) : null,
    ret && st !== 'done' ? h('div', { class: 'ret' }, ret.update ? '🔄 ' : '↩️ ', h('b', {}, ret.update ? 'تحديث مطلوب: ' : 'رجعت لك: '), ret.note, h('div', { class: 'small muted' }, ret.byName || '', ' · ', fmt(ret.at))) : null,
    design ? makeupCard(cfg, doc, { fields: (state.settings?.fields || []).filter(f => f?.id && f.label) }) : null,
    prevSummary,
    kwLine,
    workNotes({ store: env.store, member: env.member, user: env.user, brand, module: 'products', ref: { id: doc.id, label: (isItem ? doc.sku : doc.code) + ' · ' + doc.name }, suggest: J.peopleOf(cfg, step.id) }),
    rulesList,
    step.checks ? kwBox : null,
    step.fields.map(fieldEl),
    step.checks ? prevBox : null,
    step.checks ? chkBox : null,
    fix ? h('p', { class: 'ret' }, `✏️ بتعدّل «${step.name}» بنفسك من «${fix.name}». التعديل بيتحفظ باسمك من غير ما المرحلة ترجع لصاحبها، وبيتسجّل في سجل المنتج ويوصل لمدير النظام.`) : !mineStep ? h('p', { class: 'muted small' }, 'المرحلة دي مش دورك؛ بتشوفها بس.') : st === 'waiting' && !who.isMgr ? h('p', { class: 'muted small' }, isItem && J.kwPending(cfg, doc) ? 'مستنية الكلمات المفتاحية للمنتج ده. أول ما تتكتب هيوصلك إشعار.' : 'المرحلة دي لسه مستنية مراحل قبلها.') : st === 'done' && ownDone && !who.isMgr ? h('p', { class: 'muted small' }, isItem ? 'خلصت. تقدر تعدّل وتحفظ طول ما المنتج مااتعتمدش، والمراجعة هترجع تتراجع.' : 'خلصت. تقدر تعدّل وتحفظ طول ما الطلب مفتوح أو فيه منتج منه لسه في الرحلة.') : st === 'done' && !who.isMgr ? h('p', { class: 'muted small' }, 'خلصت. لو محتاجة تعديل المراجع يرجّعها لك.') : null,
    retBox,
    mgrRet,
    h('div', { class: 'bar' },
      fix ? h('button', { class: 'primary', onclick: async e => {
        if (!Object.keys(vals).length) return toast('مفيش تعديل لسه');
        e.target.disabled = true;
        try { await call(env, { act: 'step', kind, id: doc.id, step: fix.id, op: 'fix', target: step.id, values: vals }); clearTimeout(dTm); draftDel(dKey); dirty = false; box.touched = false; toast('✅ التعديل اتحفظ'); box.close(); try { await env.reload?.(); } catch {} env.redraw(false); stepDialog(env, cfg, who, kind, doc0, fix); }
        catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; }
      } }, '💾 احفظ التعديل') : null,
      !fix && editable && step.fields.length ? h('button', { class: 'btn', onclick: e => send('save', {}, e.target) }, '💾 احفظ') : null,
      !fix && editable && st !== 'done' ? h('button', { class: 'primary', onclick: e => send('done', {}, e.target) }, step.kind === 'approve' ? '✅ اعتمد (جاهز للرفع)' : step.kind === 'review' ? '✅ تمام، اتراجع' : '✅ خلصت') : null,
      h('button', { class: 'btn', onclick: () => { if (dirty) { clearTimeout(dTm); draftSet(dKey, vals); toast('📝 اللي كتبته محفوظ مسودة على الجهاز ده وهتلاقيه لما تفتح المرحلة تاني. دوس «احفظ» عشان يتسجّل'); } box.close(); if (saved) env.redraw(false); if (fix) stepDialog(env, cfg, who, kind, doc0, fix); else back?.(); } }, fix ? 'رجوع من غير حفظ' : back ? 'رجوع للمنتج' : 'إغلاق'))));
  // الضغط برّه الفورم مايقفلوش وفيه كتابة ماتحفظتش
  box.guard = () => dirty;
  {
    const form = box.querySelector?.('.jr-form') || box;
    let tm = null;
    // كل حرف بيتسجّل في المسودة على طول (مش لما تسيب الخانة بس)
    form.addEventListener('input', e => { if (e.target.matches('input,textarea') && !e.target.readOnly) { e.target.dispatchEvent(new Event('change')); if (step.checks) { clearTimeout(tm); tm = setTimeout(refresh, 120); } } });
    if (step.checks) refresh();
  }
  return box;
}
// معاينة الوصف من غير ما نحط HTML جاي من بيانات: نصوص بس بعناوين
function htmlPreview(html) {
  const d = new DOMParser().parseFromString(String(html || ''), 'text/html');
  return [...d.body.querySelectorAll('h1,h2,h3,h4,p,li')].slice(0, 60).map(n => /^H/.test(n.tagName) ? h('b', { style: 'display:block;margin-top:4px' }, n.textContent) : h('div', {}, n.textContent));
}

const IMG_MAX = 10, IMG_CSS = `
.jimg-drop { display:flex; flex-direction:column; align-items:center; gap:4px; padding:18px 12px; margin:8px 0; border:2px dashed var(--line,#d9d2c3); border-radius:12px; background:#faf8f3; cursor:pointer; text-align:center; }
.jimg-drop.over { border-color:var(--brand,#7a4a1c); background:#f3ead9; } .jimg-drop b { font-size:1.05em; } .jimg-drop span { font-size:.85em; opacity:.7; }
.jimg-grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(128px,1fr)); gap:10px; margin:10px 0; }
.jimg { position:relative; margin:0; border:1px solid var(--line,#d9d2c3); border-radius:12px; overflow:hidden; background:#fff; }
.jimg.main { border:2px solid var(--brand,#7a4a1c); } .jimg.drag { opacity:.4; } .jimg.over { outline:3px dashed var(--brand,#7a4a1c); }
.jimg .pic { display:block; width:100%; aspect-ratio:1/1; object-fit:cover; background:#f1eee7; cursor:zoom-in; }
.jimg .tag { position:absolute; top:6px; inset-inline-start:6px; background:rgba(0,0,0,.62); color:#fff; font-size:.75em; padding:2px 7px; border-radius:20px; }
.jimg.main .tag { background:var(--brand,#7a4a1c); }
.jimg .acts { display:flex; justify-content:space-between; gap:2px; padding:4px; background:#faf8f3; }
.jimg .acts button, .jimg .acts label { border:0; background:none; cursor:pointer; padding:5px 6px; border-radius:6px; font-size:1em; line-height:1; margin:0; font-weight:normal; }
.jimg .acts button:hover:not(:disabled), .jimg .acts label:hover { background:#ece4d3; } .jimg .acts button:disabled { opacity:.25; cursor:default; }
.jimg.busy .pic { opacity:.45; } .jimg .wait { position:absolute; inset:0 0 34px 0; display:flex; align-items:center; justify-content:center; font-size:.85em; font-weight:600; }
.jimg-bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin:6px 0; }
.jimg-bar > button, .jimg-bar > a { padding:8px 14px; border:1px solid var(--line,#d9d2c3); border-radius:10px; background:#fff; color:inherit; text-decoration:none; cursor:pointer; font:inherit; }
.jimg-lbx { position:fixed; inset:0; z-index:9999; background:rgba(0,0,0,.85); display:flex; align-items:center; justify-content:center; cursor:zoom-out; } .jimg-lbx img { max-width:94vw; max-height:92vh; border-radius:8px; }
`;
function imagesField(env, doc, editable, set, lab) {
  const { store, brand } = env;
  if (!document.getElementById('jimg-css')) document.head.append(h('style', { id: 'jimg-css' }, IMG_CSS));
  const imgs = [...(doc.images || [])];
  let pending = [], dragFrom = -1;   // pending: صور بتترفع دلوقتي (معاينة محلية)
  const box = h('div', {}), msg = h('div', { class: 'small muted', style: 'min-height:1.4em' });
  const commit = () => { set([...imgs]); draw(); };
  const move = (from, to) => { if (to < 0 || to >= imgs.length || from === to) return; imgs.splice(to, 0, imgs.splice(from, 1)[0]); commit(); };
  const zoom = u => { const l = h('div', { class: 'jimg-lbx', onclick: () => l.remove() }, h('img', { src: u, alt: '' })); document.body.append(l); };
  const okFile = f => { if (!/^image\/(jpeg|png|webp)$/.test(f.type)) return `${f.name}: لازم jpg أو png أو webp`; if (f.size > 7e6) return `${f.name}: أكبر من 7 ميجا`; return ''; };
  const sendOne = async f => (await store.call('productImageUpload', { brandId: brand.id, id: doc.id, fileName: f.name, data: await fileToB64(f) })).url;
  const upload = async list => {
    const room = IMG_MAX - imgs.length - pending.length, bad = [], files = [];
    for (const f of list) { const e = okFile(f); if (e) bad.push(e); else if (files.length < room) files.push(f); else bad.push(`${f.name}: الحد ${IMG_MAX} صور`); }
    if (!files.length) { msg.textContent = bad.length ? '⚠️ ' + bad.join(' · ') : ''; return; }
    const mine = files.map(f => ({ f, src: URL.createObjectURL(f) })); pending.push(...mine); draw();
    let done = 0;
    for (const p of mine) {
      msg.textContent = `⏳ بيرفع ${done + 1} من ${mine.length}…`;
      try { imgs.push(await sendOne(p.f)); done++; } catch (err) { bad.push(`${p.f.name}: ${err.message}`); }
      pending = pending.filter(x => x !== p); URL.revokeObjectURL(p.src); set([...imgs]); draw();
    }
    msg.textContent = (done ? `✅ ${done} صورة اترفعت على فولدر المنتج في الدرايف. دوس «احفظ» عشان الترتيب يتسجل.` : '') + (bad.length ? ' ⚠️ ' + bad.join(' · ') : '');
  };
  const replace = async (i, f) => {
    const e = okFile(f); if (e) { msg.textContent = '⚠️ ' + e; return; }
    msg.textContent = '⏳ بيبدّل الصورة…';
    try { imgs[i] = await sendOne(f); commit(); msg.textContent = '✅ الصورة اتبدّلت. دوس «احفظ».'; } catch (err) { msg.textContent = '⚠️ ' + err.message; }
  };
  const tile = (u, i) => {
    const fig = h('figure', { class: 'jimg' + (i === 0 ? ' main' : '') },
      h('img', { class: 'pic', src: u, loading: 'lazy', alt: '', onclick: () => zoom(u) }),
      h('span', { class: 'tag' }, i === 0 ? '⭐ الرئيسية' : String(i + 1)),
      editable ? h('div', { class: 'acts' },
        h('button', { type: 'button', title: 'قدّمها', disabled: i === 0, onclick: () => move(i, i - 1) }, '→'),
        h('button', { type: 'button', title: 'خلّيها الرئيسية', disabled: i === 0, onclick: () => move(i, 0) }, '⭐'),
        h('label', { title: 'بدّلها بصورة تانية' }, '🔄', h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', style: 'display:none', onchange: e => { const f = e.target.files[0]; if (f) replace(i, f); } })),
        h('button', { type: 'button', title: 'شيلها', onclick: async () => { if (await uiConfirm('تشيل الصورة دي من المنتج؟ (الملف بيفضل في فولدر الدرايف)', { ok: 'شيل الصورة', danger: true })) { imgs.splice(i, 1); commit(); } } }, '🗑️'),
        h('button', { type: 'button', title: 'أخّرها', disabled: i === imgs.length - 1, onclick: () => move(i, i + 1) }, '←')) : null);
    if (editable) {
      fig.draggable = true;
      fig.addEventListener('dragstart', e => { dragFrom = i; fig.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); });
      fig.addEventListener('dragend', () => { dragFrom = -1; fig.classList.remove('drag'); });
      fig.addEventListener('dragover', e => { if (dragFrom < 0) return; e.preventDefault(); fig.classList.add('over'); });
      fig.addEventListener('dragleave', () => fig.classList.remove('over'));
      fig.addEventListener('drop', e => { if (dragFrom < 0) return; e.preventDefault(); e.stopPropagation(); const from = dragFrom; dragFrom = -1; move(from, i); });
    }
    return fig;
  };
  const dropzone = () => {
    const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, style: 'display:none', onchange: e => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) upload(fs); } });
    const z = h('label', { class: 'jimg-drop' }, input, h('b', {}, '⬆️ اسحب الصور هنا أو دوس تختارها'), h('span', {}, `كذا صورة مرة واحدة · jpg أو png أو webp · لحد 7 ميجا للصورة · ${imgs.length} من ${IMG_MAX}`));
    z.addEventListener('dragover', e => { if (dragFrom >= 0) return; e.preventDefault(); z.classList.add('over'); });
    z.addEventListener('dragleave', () => z.classList.remove('over'));
    z.addEventListener('drop', e => { if (dragFrom >= 0) return; e.preventDefault(); e.stopPropagation(); z.classList.remove('over'); const fs = [...(e.dataTransfer?.files || [])]; if (fs.length) upload(fs); });
    return z;
  };
  const draw = () => box.replaceChildren(...[lab,
    imgs.length || pending.length ? h('div', { class: 'jimg-grid' }, imgs.map(tile), pending.map(p => h('figure', { class: 'jimg busy' }, h('img', { class: 'pic', src: p.src, alt: '' }), h('span', { class: 'wait' }, '⏳ بتترفع…'), editable ? h('div', { class: 'acts' }, h('span', { class: 'small muted' }, p.f.name.slice(0, 16))) : null)))
      : h('div', { class: 'small muted', style: 'margin:6px 0' }, editable ? '📭 لسه مفيش صور للمنتج ده.' : 'مفيش صور.'),
    editable && imgs.length > 1 ? h('div', { class: 'small muted' }, 'أول صورة هي الرئيسية على المتجر. رتّب بالسحب أو بالأسهم، و⭐ بتخلّي الصورة هي الرئيسية.') : null,
    editable && imgs.length + pending.length < IMG_MAX ? dropzone() : null,
    editable ? h('div', { class: 'jimg-bar' },
      h('button', { type: 'button', class: 'btn', onclick: async e => {
        e.target.disabled = true; msg.textContent = '⏳ بيدوّر على فولدر المنتج…';
        try { const [r] = (await store.call('productImages', { brandId: brand.id, ids: [doc.id] })).results; if (r.error) throw new Error(r.error);
          const fresh = (await store.mdocs(brand.id, 'products', 'items')).find(x => x.id === doc.id) || {};
          imgs.splice(0, imgs.length, ...(fresh.images || [])); set([...imgs]); msg.textContent = r.count ? `✅ ${r.count} صورة من الفولدر` : 'مفيش فولدر صور باسم الكود لسه.'; draw(); }
        catch (err) { msg.textContent = '⚠️ ' + err.message; e.target.disabled = false; }
      } }, '📂 هات اللي في فولدر الدرايف'),
      doc.imagesFolder ? h('a', { href: doc.imagesFolder, target: '_blank', rel: 'noopener', class: 'btn' }, '📁 افتح الفولدر') : null) : null,
    msg].filter(Boolean));
  if (editable) {   // صورة اتسحبت على أي حتة في الكارت ← تترفع (بدل ما المتصفح يفتحها)
    box.addEventListener('dragover', e => { if (dragFrom < 0 && [...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
    box.addEventListener('drop', e => { if (dragFrom >= 0) return; const fs = [...(e.dataTransfer?.files || [])]; if (!fs.length) return; e.preventDefault(); upload(fs); });
  }
  draw();
  return box;
}

// ─────────── المتابعة ───────────
function boardView(env, cfg, who, allOpen) {
  const { state } = env;
  const steps = J.stepsOn(cfg, 'product');
  const list = state.items.filter(i => i.status === 'journey' && !i.deleted).sort((a, b) => String(J.since(a) || '').localeCompare(String(J.since(b) || '')));
  const recent = state.items.filter(i => i.journey && i.status !== 'journey' && !i.deleted && i.journey.doneAt && days(i.journey.doneAt) <= 14);
  // عدد اللي مستني عند كل مرحلة
  // وأقدم واحد واقف بقاله كام يوم (⚠️ لو عدّى حد البراند rules.staleDays)
  const stale = cfg.rules?.staleDays ?? 3;
  const waiting = steps.map(s => { const ts = allOpen.filter(t => t.kind === 'item' && t.step.id === s.id); return [s, ts.length, ts.reduce((m, t) => Math.max(m, days(t.since) || 0), 0)]; });
  const cell = (it, s) => {
    const stt = J.stepState(cfg, it, s), r = it.journey?.steps?.[s.id];
    const can = J.canStep(cfg, who, s.id) || who.isMgr;
    const txt = stt === 'done' ? '✅' : r?.returned ? (r.returned.update ? '🔄' : '↩️') : stt === 'open' ? `⏳${days(J.since(it)) ? ' ' + days(J.since(it)) + 'ي' : ''}` : '·';
    return h('td', { class: 'c', title: stt === 'done' ? `${r?.byName || ''} ${fmt(r?.at)}` : r?.returned ? r.returned.note : '' },
      can && stt !== 'waiting' ? h('button', { class: 'link', onclick: () => stepDialog(env, cfg, who, 'item', it, s) }, txt) : txt);
  };
  return h('div', {},
    h('div', { class: 'chips', style: 'margin:6px 0' }, waiting.map(([s, n, d]) => h('span', { class: 'chip ' + (n ? 'open' : ''), style: n && d > stale ? 'border-color:#c0392b;color:#c0392b;font-weight:bold' : '', title: n && d > stale ? `واقف أكتر من ${stale} أيام` : '' }, `${s.icon} ${s.name}: ${n}` + (n && d ? ` · أقدمهم ${d} يوم` + (d > stale ? ' ⚠️' : '') : '')))),
    list.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'board' },
      h('thead', {}, h('tr', {}, h('th', {}, 'الكود'), h('th', {}, 'المنتج'), h('th', {}, 'الطلب'), steps.map(s => h('th', { title: s.name }, s.icon)), h('th', {}, 'عند مين'))),
      h('tbody', {}, list.map(it => h('tr', {},
        h('td', { dir: 'ltr' }, it.sku), h('td', {}, it.name), h('td', { class: 'small' }, it.journey?.req || ''),
        it.journey?.pending ? h('td', { colspan: steps.length, class: 'small muted' }, '⏳ مستني يبدأ (🚀 من التسعير)', J.canStep(cfg, who, 'pricing') ? h('button', { class: 'link', onclick: async () => { await call(env, { act: 'launch', id: it.id }); env.redraw(); } }, ' 🚀 ابدأ') : null) : steps.map(s => cell(it, s)),
        h('td', { class: 'small' }, (() => { const w = J.whereIs(cfg, it), me = String(who.email || '').toLowerCase();
          return h('span', { class: 'jwho' }, w.label, !it.journey?.pending && w.steps.some(id => J.peopleOf(cfg, id).some(e => e !== me)) ? chatBtn(ev => chatStep(env, cfg, 'item', it, w.steps, null, ev), 'منشن اللي واقف عندهم في الشات: تختار الخاص أو جروب') : null); })())))))) : empty('مفيش منتجات في الرحلة دلوقتي.'),
    recent.length ? h('details', { style: 'margin-top:10px' }, h('summary', {}, `✅ خلصوا الرحلة آخر أسبوعين (${recent.length})`),
      h('ul', {}, recent.map(i => h('li', {}, h('b', { dir: 'ltr' }, i.sku), ' ', i.name, ' · ', fmt(i.journey.doneAt), ' · ', i.status === 'ready' ? '✅ جاهز للرفع' : '🟢 على المتجر')))) : null,
    h('p', { class: 'muted small' }, '✅ خلص · ⏳ دوره دلوقتي (بالأيام) · ↩️ رجع بملاحظة · 🔄 تحديث مطلوب · مستني مرحلة قبله. المنتج بعد الاعتماد بيبقى «جاهز للرفع» في الكتالوج وبيترفع من هناك.'));
}

// ─────────── إعدادات الرحلة (مدير القسم) ───────────
// 📏 أرقام القواعد للبراند (اللي مايتكتبش بياخد القيمة الافتراضية)
const RULE_KEYS = [['seo.titleMin', 'عنوان السيو: أقل حروف'], ['seo.titleMax', 'عنوان السيو: أكتر حروف'], ['seo.descMin', 'وصف السيو: أقل حروف'], ['seo.descMax', 'وصف السيو: أكتر حروف'],
  ['seo.urlMax', 'الرابط: أكتر حروف'], ['seo.tagsMin', 'الوسوم: أقل عدد'], ['seo.tagsMax', 'الوسوم: أكتر عدد'], ['seo.altsMin', 'Alt: أقل عدد'], ['seo.altMax', 'Alt: أكتر حروف'],
  ['sentence.min', 'الجملة: أقل حروف'], ['sentence.max', 'الجملة: أكتر حروف'], ['sentence.keywords', 'الجملة: كام كلمة مفتاحية'], ['minLinks', 'الهيبرة: أقل عدد لينكات'], ['staleDays', 'تنبيه وتذكير التأخير: بعد كام يوم (0 = من غير تذكير)']];
function rulesCard(s, save) {
  const R = J.rulesOf(s);
  const get = k => k.split('.').reduce((o, x) => o?.[x], R);
  const put = (k, v) => { const ks = k.split('.'); s.rules ||= {}; let o = s.rules; for (const x of ks.slice(0, -1)) o = (o[x] ||= {}); if (v === '' || v == null) delete o[ks[ks.length - 1]]; else o[ks[ks.length - 1]] = +v; };
  return h('div', { class: 'card' }, h('h3', {}, '📏 قواعد الوصف والسيو'),
    h('p', { class: 'muted small' }, 'الأرقام دي بتظهر للفريق جوه فورم الوصف والسيو (العدّاد والتشيك)، و«خلصت» مابتشتغلش غير لما كله يبقى ✅.'),
    h('table', { class: 'rules' }, h('tbody', {}, RULE_KEYS.map(([k, l]) => h('tr', {}, h('td', {}, l), h('td', {}, h('input', { type: 'number', min: 0, value: get(k), style: 'width:80px', onchange: e => put(k, e.target.value) })))))),
    h('label', { class: 'small', style: 'display:block;margin-top:8px' }, 'ختم آخر الوصف (اسم البراند أو جملة الضمان، فاضي = من غير ختم)',
      h('input', { type: 'text', value: s.design?.seal || '', style: 'width:100%', onchange: e => { s.design = { ...(s.design || {}), seal: e.target.value.trim() }; } })),
    h('button', { class: 'primary', onclick: e => save('عدّل قواعد الوصف والسيو', e.target) }, '💾 احفظ'));
}
// ملفات الدرايف للمنتجات اللي خلصت مراحلها قبل ما الملفات تتعمل (أو ملف ناقص منها)
// خصائص بتتسأل عند التسعير حسب القسم (زي الجنس للعطور)
function propsCard(s, save) {
  const txt = (s.props || []).map(p => [p.label, (p.options || []).join('،'), (p.cats || []).join('،'), p.required ? 'لازم' : ''].join('|').replace(/\|+$/, '')).join('\n');
  const parse = v => String(v).split('\n').map(l => l.split('|').map(x => x.trim())).filter(x => x[0]).map(([label, o, c, r]) => ({ label, options: (o || '').split(/[,،]/).map(x => x.trim()).filter(Boolean), cats: (c || '').split(/[,،]/).map(x => x.trim()).filter(Boolean), required: !!r }));
  return h('div', { class: 'card' }, h('h3', {}, '🏷️ خصائص المنتج عند التسعير'),
    h('p', { class: 'muted small' }, 'سطر لكل خاصية: «الاسم|الاختيارات|الأقسام|لازم». مثال: «الجنس|رجالي،نسائي،للجنسين|العطور،مخمريات|لازم». الأقسام فاضية = كل الأقسام، و«لازم» = «🚀 ابدأ» مايشتغلش من غيرها.'),
    h('textarea', { rows: 4, dir: 'auto', style: 'width:100%', onchange: e => { s.props = parse(e.target.value); } }, txt),
    h('button', { class: 'primary', onclick: e => save('عدّل خصائص المنتج عند التسعير', e.target) }, '💾 احفظ'));
}
function filesCard(env) {
  const { store, brand, state } = env;
  const due = () => state.items.filter(i => i.journey && !i.deleted).map(i => [i, J.driveFilesDue(i).filter(f => !i.journey.files?.[f.key] && !J.legacyFileLinks(i)[f.key])]).filter(([, f]) => f.length);
  const out = h('p', { class: 'muted small' });
  const n = due().length;
  return h('div', { class: 'card' }, h('h3', {}, '📁 ملفات الدرايف'),
    h('p', { class: 'muted small' }, 'بعد ما الوصف أو السيو أو الاعتماد يخلص، المنصة بتكتب ملف في فولدر المنتج على الدرايف لوحدها. الزرار ده للمنتجات اللي خلصت قبل كده أو ملفها ماتعملش. المنتجات المنقولة من النظام القديم ملفاتها القديمة موجودة ومش بتتعمل تاني.'),
    h('p', {}, n ? `${n} منتج ناقصه ملفات.` : '✅ كل المنتجات ملفاتها موجودة.'),
    n ? h('button', { class: 'btn', onclick: async e => {
      e.target.disabled = true; const list = due(); let ok = 0; const bad = [];
      for (const [k, [it]] of list.entries()) {
        out.textContent = `بيعمل ملفات ${it.sku} (${k + 1} من ${list.length})…`;
        try { await store.call('journeyAct', { brandId: brand.id, act: 'files', id: it.id }); ok++; } catch (err) { bad.push(`${it.sku}: ${err.message}`); if (bad.length >= 3) break; }
      }
      out.textContent = `✅ اتعمل ${ok} منتج` + (bad.length ? ` · ⚠️ ${bad.join(' · ')}` : '');
      if (ok) env.reload ? env.reload() : env.redraw();
    } }, '📁 اعمل الملفات الناقصة') : null, out);
}
function settingsView(env, cfg) {
  const { store, brand, state } = env;
  const s = structuredClone(state.journey || {});
  const steps = J.normalize(s).steps;
  s.people ||= {}; s.prefixes ||= {}; s.templates ||= {};
  const save = async (what, btn) => { btn && (btn.disabled = true); try { const { id, at, by, ...rest } = s; await store.setMdoc(brand.id, 'products', 'config', 'journey', rest); store.log('products', what, { brandId: brand.id }); toast('✅ اتحفظ'); env.redraw(); } catch (e) { toast('⚠️ ' + e.message); btn && (btn.disabled = false); } };
  const membersList = h('datalist', { id: 'jr-members' });
  store.members?.().then(ms => {
    const mine = ms.filter(m => hasRoleIn(m, brand));
    membersList.replaceChildren(...mine.map(m => h('option', { value: m.email }, m.name || m.email)));
    // الأسماء بتتحفظ مع الإعدادات عشان «عند مين» تظهر بالاسم للفريق كله (الفريق مايقدرش يقرا قايمة الأعضاء)
    s.names = Object.fromEntries(mine.filter(m => m.name).map(m => [m.email.toLowerCase(), m.name]));
  }).catch(() => {});
  const duty = d => h('tr', {}, h('td', {}, d.icon, ' ', d.name), h('td', {}, h('textarea', { rows: 2, dir: 'ltr', placeholder: 'إيميل، إيميل', onchange: e => { s.people[d.id] = e.target.value.split(/[\s,،]+/).map(x => x.trim().toLowerCase()).filter(x => x.includes('@')); } }, (s.people[d.id] || []).join(', '))));
  const kv = (obj, sep = '=') => Object.entries(obj || {}).map(([k, v]) => k + sep + v).join('\n');
  const parseKv = txt => Object.fromEntries(String(txt).split('\n').map(l => l.split('=')).filter(x => x.length >= 2 && x[0].trim() && x[1].trim()).map(([k, ...v]) => [k.trim(), v.join('=').trim()]));
  const tplText = Object.entries(s.templates).map(([c, t]) => `# ${c}\n` + t.map(x => `${x.n}|${x.label}${x.hint ? '|' + x.hint : ''}`).join('\n')).join('\n\n');
  const parseTpl = txt => { const out = {}; let cur = null; for (const l of String(txt).split('\n')) { const t = l.trim(); if (!t) continue; if (t.startsWith('#')) { cur = t.slice(1).trim(); out[cur] = []; continue; } if (!cur) continue; const [n, label, hint] = t.split('|').map(x => x?.trim()); if (n && label) out[cur].push({ n, label, ...(hint ? { hint } : {}) }); } return out; };
  return h('div', { class: 'cfg-grid' }, membersList,
    h('div', { class: 'card' }, h('h3', {}, '👥 مين على كل مرحلة'),
      h('p', { class: 'muted small' }, 'اكتب إيميل الشخص (أو أكتر) قدام كل مرحلة. الفريق دوره في قسم المنتجات «مشاهد» ويكفي يبقى اسمه هنا عشان يشتغل على مرحلته. مدير القسم بيقدر على كل المراحل.'),
      h('table', { class: 'duty' }, h('tbody', {}, [J.REQUEST_DUTY, ...steps].map(duty)), h('tfoot', {}, h('tr', {}, h('td', { colspan: 2 }, h('input', { list: 'jr-members', placeholder: '🔎 دوّر على إيميل عضو وانسخه', dir: 'ltr', style: 'width:100%' }))))),
      h('button', { class: 'primary', onclick: e => save('عدّل مين على مراحل رحلة المنتج', e.target) }, '💾 احفظ')),
    h('div', {},
      h('div', { class: 'card' }, h('h3', {}, '🔢 الأقسام وبادئات الأكواد'),
        h('p', { class: 'muted small' }, 'سطر لكل قسم: «القسم=البادئة» (زي «دهن العود=Dhn_»). المنتج الجديد بياخد أكبر رقم + 1. «*=Gen_» لأي قسم مش مكتوب.'),
        h('textarea', { rows: 6, dir: 'auto', style: 'width:100%', onchange: e => { s.prefixes = parseKv(e.target.value); s.categories = Object.keys(s.prefixes).filter(k => k !== '*'); } }, kv(s.prefixes)),
        h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: s.requireCost !== false, onchange: e => { s.requireCost = e.target.checked; } }), ' التكلفة لازم قبل «🚀 ابدأ»'),
        h('button', { class: 'primary', onclick: e => save('عدّل بادئات أكواد المنتجات', e.target) }, '💾 احفظ')),
      h('div', { class: 'card' }, h('h3', {}, '✍️ قوالب الوصف لكل قسم'),
        h('p', { class: 'muted small' }, 'سطر «# القسم» وتحته أقسام الوصف: «رقم|العنوان|توضيح للكاتب (اختياري)». القسم اللي مالوش قالب بيتكتب وصفه في خانة واحدة.'),
        h('textarea', { rows: 10, dir: 'auto', style: 'width:100%', onchange: e => { s.templates = parseTpl(e.target.value); } }, tplText),
        h('button', { class: 'primary', onclick: e => save('عدّل قوالب الوصف', e.target) }, '💾 احفظ'))),
    rulesCard(s, save),
    propsCard(s, save),
    filesCard(env));
}

function modal(...children) {
  const inner = h('div', {}, ...children);
  // القفل بالضغط برّه: لازم الضغطة تبدأ وتخلص برّه (تحديد نص بالماوس مايقفلش)، ومايقفلش لو فيه كتابة ماتحفظتش
  let downOut = false;
  const m = h('div', { class: 'prd-modal', onmousedown: e => { downOut = e.target === m; }, onclick: e => { if (e.target === m && downOut && !m.guard?.() && !m.touched) close(); } }, inner);
  // أي كتابة جوه الحوار: الضغط برّه مايقفلوش (القفل بزرار صريح بس)، عشان المكتوب مايضيعش بالغلط
  m.touched = false;
  m.addEventListener('input', () => { m.touched = true; });
  m.addEventListener('change', () => { m.touched = true; });
  const close = () => m.remove();
  document.body.append(m);
  m.close = close;
  return m;
}
