// الإدارة: اللي يخص الشركة كلها (الفريق، القواعد العامة، الربط لكل البراندات، المتابعة). اللي يخص براند واحد في «إدارة البراند» (brandadmin.js).
import { h, card, empty, brandLogo } from '../core/ui.js';
import { uiAlert, uiConfirm, uiCopy, uiError, uiPrompt } from '../core/dialog.js';
import { studioNative } from '../core/remote.js';
import { MODULES, ROLE_LABELS, ROLE_HELP, BRAND_MANAGER_HELP, BRAND_OWNER_HELP, SECRETARY_HELP } from './index.js';
import { SECRETARY_OPTS, OWNER_OPTS } from '../core/permissions.js';
import { modulesFor } from '../core/permissions.js';
import { sessionsView, isOnline, dur, byPersonDay } from './sessions-view.js';
import { adsConnectView } from './ads-connect.js';
import { socialConnectView } from './social-connect.js';
import { socialAccountsView } from './social-accounts.js';
import { googleConnectView } from './google-connect.js';
import { connectStatusView } from './connect-status.js';
import { callsConnectView } from './calls-connect.js';
import { routinesView } from './todo-admin.js';
import { planRulesView } from './plan-rules.js';
import { taskRulesView } from './task-rules.js';
import { CONNECTORS } from '../connectors/index.js';
import { statusOf } from './channel-connect.js';
import { brandModules, rulesReviewed, syncSales, syncStudio } from './brand-system.js';
import { ALT_SITE, PHONE_LOGIN } from '../core/config.js';
import { isPhoneMember, localPhone, needsAltSite, normalizePhone, PHONE_HINT } from '../core/phone-model.js';

// الحالة بتفضل لحد ما الصفحة تتقفل: القسم المفتوح والعضو المفتوح.
const ui = { sec: 'team', member: null, q: '' };

// القايمة الجانبية: الشركة (الناس والربط والمتابعة) منفصلة عن إعدادات كل براند.
// قاعدة الترتيب: اللي يخص الشركة كلها هنا مرة واحدة، واللي يخص براند واحد في «إدارة البراند» بتاعته (بتتفتح من صفحة «إدارة البراندات»)، واللي يخص شخص واحد في كارته.
const NAV = [
  ['الفريق', [['team', '👥', 'فريق الإدارة'], ['sessions', '🟢', 'الحضور والجلسات']]],
  ['البراندات', [['brands', '🏬', 'إدارة البراندات']]],
  ['مفاتيح البرنامج وربطه', [['connstatus', '🔌', 'حالة الربط'], ['ads', '📊', 'الإعلانات'], ['social', '📱', 'السوشيال'], ['google', '🔎', 'جوجل (سيرش كونسول وأناليتكس)'], ['calls', '📞', 'المكالمات'], ['ai', '🤖', 'المساعد الذكي']]],
  ['قواعد الشغل العامة', [['routines', '✅', 'قوايم الشغل'], ['taskrules', '📅', 'مواعيد المهام'], ['planrules', '⏰', 'قواعد خطة المحتوى']]],
  ['المتابعة', [['log', '📜', 'سجل النشاط'], ['backup', '🗂️', 'الباك أب']]],
];
// البحث: كل إعداد وهو فين. «B» = صفحة في «إدارة البراند» (بيظهر جنبه لينك لكل براند).
const SEARCH = [
  ['إضافة عضو جديد', 'team'], ['الجنسية / اللهجة السعودية', 'team'], ['مدير نظام كامل', 'team'], ['شيل عضو من الفريق نهائي', 'team'], ['أدوار موظف في براند', 'B', 'team'],
  ['شوف بعينه / افتح لوحته', 'team'], ['حضور كل واحد الأسبوع ده', 'team'], ['رسالة الدخول للعضو الجديد', 'team'],
  ['الأمين العام ومتابع الفريق', 'team'], ['مالك البراند 🔑 (يربط بنفسه ويدير فريقه)', 'team'], ['مدير البراند 👑', 'B', 'team'], ['جدول أدوار الأقسام (مبيعات، محتوى، تجهيز…)', 'B', 'team'], ['اقتراح فريق لبراند جديد', 'B', 'team'], ['كل دور بيشوف إيه', 'B', 'team'],
  ['قايمة النهارده / تودو ليست كل دور', 'routines'],
  ['مواعيد المهام (ميعاد تلقائي، يوم الأجازة، التذكير)', 'taskrules'],
  ['مواعيد خطة المحتوى (يوم الخطة، الدفعات، التصوير، التذكير)', 'planrules'],
  ['ربط ميتا وجوجل وتيك توك وسناب', 'ads'], ['حسابات الإعلانات لكل براند', 'ads'], ['دليل ربط الإعلانات', 'ads'],
  ['ربط OneUp / النشر والجدولة على السوشيال', 'social'], ['حسابات السوشيال لكل براند', 'social'], ['ربط فيسبوك وإنستجرام ويوتيوب وتيك توك', 'social'],
  ['حالة الربط: المربوط والناقص لكل براند', 'connstatus'],
  ['ربط سيرش كونسول / جوجل أناليتكس', 'google'], ['السيو: بحث جوجل والزيارات لكل براند', 'google'],
  ['ربط المكالمات (LiveKit)', 'calls'], ['نتايج تجربة اتصال المكالمات', 'calls'],
  ['مفتاح Gemini', 'ai'], ['مفتاح Claude', 'ai'], ['تعليمات المساعد', 'ai'], ['استهلاك المساعد', 'ai'],
  ['الحضور ومين فاتح دلوقتي', 'sessions'], ['سجل النشاط', 'log'], ['الباك أب / النسخة الاحتياطية في الشيت', 'backup'],
  ['كل البراندات / براند جديد / الأرشيف', 'brands'],
  ['الاسم والوصف والعملة', 'B', 'traits'], ['الألوان واللوجو والرمز', 'B', 'traits'],
  ['ربط سلة / ووكومرس / نون / أمازون / تيك توك شوب', 'B', 'store'], ['الدفع والشحن (ميسّر، تابي، أوتو)', 'B', 'store'], ['اسحب الطلبات دلوقتي', 'B', 'store'],
  ['دليل الربط / المنصات المدعومة', 'B', 'system'], ['قنوات الرسايل والنشر (واتساب، تليجرام)', 'B', 'system'],
  ['إيه اللي يظهر من الأقسام', 'B', 'traits'], ['قفل قسم بالكامل', 'B', 'system'], ['شيت التسعير / تكلفة المنتجات', 'B', 'system'], ['مساعد خدمة العملاء', 'B', 'system'], ['نسخة الإعلانات الاحتياطية', 'B', 'system'],
  ['قواعد الشغل (الشحن، التجهيز)', 'B', 'system'], ['حد الكوبونات لكل موظف', 'B', 'system'],
  ['فولدر الدرايف', 'B', 'system'], ['أرشفة البراند', 'B', 'system'],
];

const labelOf = s => NAV.flatMap(([, it]) => it).find(x => x[0] === s)?.[2] || '';

export async function render(ctx) {
  const q = new URLSearchParams(location.search);
  if (q.get('ads')) ui.sec = 'ads';
  if (q.get('soc')) ui.sec = 'social';
  if (q.get('wp')) ui.sec = 'google';
  // لينك بيفتح صفحة بعينها: #/all/admin/<الصفحة>
  const want = location.hash.split('/')[3];
  if (want) { if (labelOf(want)) ui.sec = want; sessionStorage.removeItem('mahal_tab'); history.replaceState(null, '', location.pathname + location.search + '#/all/admin'); }
  const nav = h('nav', { class: 'adm-nav' });
  const main = h('div', { class: 'adm-main' });
  // المالك بيشوف الإدارة قراية بس (التعديل لمدير النظام): أي زرار أو خانة بيتقفل، ما عدا التنقل و«افتح لوحته»
  const ro = !!(ctx.member?.isOwner && !ctx.member?.isAdmin);
  if (ro) {
    main.classList.add('adm-ro');
    main.addEventListener('click', e => {
      const el = e.target.closest('button, input, select, textarea, label');
      if (!el || el.closest('.tabs, .adm-subtabs, [data-ro="ok"]')) return;
      e.preventDefault(); e.stopPropagation();
      uiAlert('الإدارة عندك قراية بس. أي تعديل بيعمله مدير النظام.');
    }, true);
    if (!document.getElementById('adm-ro-css')) document.head.append(h('style', { id: 'adm-ro-css' }, '.adm-ro input, .adm-ro select, .adm-ro textarea { pointer-events:none; background:#f6f5f1; }'));
  }
  const results = h('div', { class: 'adm-results', hidden: true });
  let brandList = [], names = []; // names: البحث بيلاقي أي عضو باسمه ويفتح كارته
  ctx.store.members().then(l => { names = l; }).catch(() => {});
  // go('brand:<id>', <صفحة>) بيخرج على «إدارة البراند»
  const go = (sec, page) => { if (sec.startsWith('brand:')) return ctx.openBrand(sec.slice(6), page); ui.sec = sec; ui.q = ''; search.value = ''; results.hidden = true; draw(); };
  const search = h('input', { type: 'search', class: 'adm-search', placeholder: 'دوّر على أي إعداد أو اسم… مثلًا: سلة، كوبون، Gemini', 'aria-label': 'دوّر في الإعدادات',
    oninput: e => {
      const t = e.target.value.trim(), hits = t ? SEARCH.filter(([l, s]) => l.includes(t) && (s !== 'B' || brandList.length)).slice(0, 8) : [];
      const who = t.length > 1 ? names.filter(m => `${m.name || ''} ${m.email}`.toLowerCase().includes(t.toLowerCase())).slice(0, 5) : [];
      results.hidden = !hits.length && !who.length;
      results.replaceChildren(...who.map(m => h('button', { onclick: () => { ui.member = m.email; go('team'); } }, h('b', {}, '👤 ', m.name || m.email), h('small', { class: 'muted' }, rolesLine(m, brandList)))), ...hits.map(([l, s, page]) => s === 'B'
        ? h('div', { class: 'adm-hit' }, h('b', {}, l), h('small', { class: 'muted' }, 'إدارة البراند:'), brandList.map(b => brandLink(b, page)))
        : h('button', { onclick: () => go(s) }, h('b', {}, l), h('small', { class: 'muted' }, labelOf(s)))));
    } });
  const brandLink = (b, page) => h('a', { href: `#/${b.id}/brandadmin${page ? '/' + page : ''}`, onclick: e => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); go('brand:' + b.id, page); } }, h('span', { class: 'ic' }, brandLogo(b, 20)), b.name);

  async function draw() {
    brandList = (await ctx.store.brands()).filter(b => !b.archived);
    const btn = (sec, icon, label) => h('button', { class: ui.sec === sec ? 'on' : '', onclick: () => go(sec) }, h('span', { class: 'ic' }, icon), label);
    nav.replaceChildren(...NAV.flatMap(([title, items]) => [h('div', { class: 'adm-group' }, title),
      ...items.map(([s, i, l]) => btn(s, i, l))]));
    main.replaceChildren(h('div', { class: 'loading' }, 'بيحمّل…'));
    const views = { team, routines: routinesView, planrules: planRulesView, taskrules: taskRulesView, sessions: sessionsView, log, ads: adsConnectView, social, google: googleConnectView, connstatus: connectStatusView, calls: callsConnectView, ai: aiSettings, brands, backup: backupView };
    main.replaceChildren(await views[ui.sec](ctx, draw, go));
  }
  await draw();
  return h('div', { class: 'adm' },
    ro ? h('div', { class: 'card small', style: 'background:#fff8e6' }, '👀 الإدارة عندك قراية بس: تشوف الفريق والإعدادات والسجل ولوحة أي حد، والتعديل من مدير النظام.') : null,
    h('div', { class: 'adm-top' }, h('div', { class: 'adm-search-wrap' }, search, results)),
    h('div', { class: 'adm-body' }, nav, main));
}

// السوشيال: الربط المباشر وOneUp في صفحة واحدة بتابين
const socialUi = { tab: 'direct' };
async function social(c, d) {
  const body = h('div', {}, h('div', { class: 'loading' }, 'بيحمّل…'));
  const tabs = h('div', { class: 'tabs adm-subtabs' });
  const show = async () => {
    tabs.replaceChildren(...[['direct', 'ربط مباشر'], ['oneup', 'OneUp (النشر والجدولة)']].map(([k, l]) => h('button', { class: k === socialUi.tab ? 'on' : '', onclick: () => { socialUi.tab = k; show(); } }, l)));
    body.replaceChildren(h('div', { class: 'loading' }, 'بيحمّل…'));
    try { body.replaceChildren(await (socialUi.tab === 'oneup' ? socialConnectView : socialAccountsView)(c, d)); } catch (e) { body.replaceChildren(empty('⚠️ ' + e.message)); }
  };
  await show();
  return h('div', {}, tabs, body);
}

const STUDIO_SPECS = [['approver', 'اعتماد الأفكار والتنفيذ'], ['writer', 'كتابة'], ['reviewer', 'مراجعة'], ['shooter', 'تصوير'], ['designer', 'تصميم ومونتاج'], ['publisher', 'نشر'],
  ['ads', 'إعلانات وكامبينات'], ['tags', 'سيو وهاشتاجات'], ['manager', 'متابعة الفريق'], ['admin', 'كل الصلاحيات']];
// تخصص العضو جوه الاستوديو (بيحدد القطع اللي بتوصله). فاضي = الافتراضي حسب دوره
function studioSpecs(m, B, store) {
  const chips = h('div', { class: 'mr-chips', style: 'gap:4px 18px' }), note = h('p', { class: 'small muted' }, 'بيحمّل…');
  let set = new Set();
  const own = () => m.brands?.[B.id]?.studio || [];
  const load = async () => {
    set = new Set(own());
    if (!set.size) {
      const l = await store.mwhere(B.id, 'studio', 'rows', 's', 'الفريق').catch(() => []), r = l.find(x => x.id === 'team__' + m.email);
      set = new Set(String(r?.v?.[2] || '').split(/[,،]/).map(x => x.trim()).filter(Boolean));
    }
    paint();
  };
  const save = async (list, what) => {
    const x = m.brands[B.id]; if (list.length) x.studio = list; else delete x.studio;
    await store.saveMember(m, `${m.name || m.email}: تخصصه في استوديو ${B.name} ← ${what}`); await syncStudio(store, B); await load();
  };
  const paint = () => {
    note.replaceChildren(...(own().length ? ['التخصص ده متحدد بإيدك. ', h('button', { type: 'button', class: 'link', onclick: () => save([], 'حسب دوره') }, 'رجّعه حسب دوره')]
      : ['ده الافتراضي حسب دوره. علّم أو شيل عشان تحدد القطع اللي توصله.']));
    chips.replaceChildren(...STUDIO_SPECS.map(([id, l]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: set.has(id), onchange: e => {
      const next = new Set(set); e.target.checked ? next.add(id) : next.delete(id);
      const names = STUDIO_SPECS.filter(([s]) => next.has(s)).map(([, n]) => n);
      if (!names.length) { e.target.checked = true; return uiAlert('لازم يفضل ليه تخصص واحد على الأقل. لو مالوش شغل في الاستوديو، غيّر دوره لـ«مشاهد».', { tone: 'warn' }); }
      return save([...next], names.join('، '));
    } }), ' ', l)));
  };
  return h('details', { class: 'mr-focus', ontoggle: e => { if (e.target.open) load(); } }, h('summary', { class: 'small' }, '🎬 تخصصه في استوديو المحتوى'), note, chips);
}
// إدارة البراندات: كارت لكل براند بيفتح «إدارة البراند» بتاعته، وتحتهم براند جديد (فاضي أو من قالب) والمؤرشفة.
async function brands({ store, openBrand }) {
  const [list, members] = await Promise.all([store.brands(), store.members().catch(() => null)]);
  const live = list.filter(b => !b.archived);
  const archived = list.filter(b => b.archived);
  const { SEED } = await import('../demo/seed.js');
  const left = SEED.brands.filter(t => !list.some(b => b.id === t.id));
  const open = id => openBrand(id, 'traits');

  const addBlank = async () => {
    const name = (await uiPrompt('اسم البراند؟', '', { ok: 'التالي', check: v => v ? null : 'اكتب الاسم الأول.' }) || '').trim(); if (!name) return;
    let id = (await uiPrompt('معرّف إنجليزي قصير؟ حروف إنجليزي صغيرة وأرقام و-، وبيظهر في اللينك.', name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), { ltr: true, ok: 'أضف البراند', check: v => !/^[a-z0-9][a-z0-9-]{1,30}$/.test(v.toLowerCase()) ? 'حروف إنجليزي صغيرة أو أرقام أو -، من 2 لـ 31 حرف.' : list.some(b => b.id === v.toLowerCase()) ? 'فيه براند بالمعرّف ده بالفعل. اختار معرّف تاني.' : null }) || '').trim().toLowerCase();
    if (!id) return;
    await store.saveBrand({ id, name, tagline: '', identity: { primary: '#2b2f36', accent: '#c9a227', logo: '⭐' }, currency: 'SAR', channels: [], modules: {}, extensions: [], rules: {} }, `أضاف البراند ${name}`);
    store.call('provisionBrand', { brandId: id }).catch(() => {}); // فولدر الدرايف وشيت الباك أب، في الخلفية
    await open(id);
  };
  const addTemplate = async t => {
    await store.saveBrand({ ...t, channels: t.channels.map(c => ({ ...c, status: 'pending' })) }, `أضاف البراند ${t.name} من قالب جاهز`);
    store.call('provisionBrand', { brandId: t.id }).catch(() => {});
    await open(t.id);
  };
  // حالة البراند في سطر: القنوات (من غير الإعلانات، دي ليها «حالة الربط»)، والفريق، وقواعد الشغل
  const tile = b => {
    const chs = (b.channels || []).filter(c => CONNECTORS[c.type]?.kind !== 'ads'), bad = chs.filter(c => statusOf(c) === 'error').length, on = chs.filter(c => statusOf(c) === 'live').length;
    const people = members?.filter(m => !m.isOwner && !m.isAdmin && m.brands?.[b.id]).length;
    const line = (cls, text) => h('small', { class: cls }, text);
    return h('a', { class: 'ab-card', href: `#/${b.id}/brandadmin`, onclick: e => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); openBrand(b.id); } }, brandLogo(b, 44),
      h('span', { class: 'ab-t' }, h('b', {}, b.name),
        bad ? line('err', `⚠️ ${bad} من القنوات ${bad === 1 ? 'فيها' : 'فيهم'} مشكلة`) : on ? line('pos', `✓ القنوات المتوصلة: ${on}`) : line('muted', 'لسه مفيش قناة متوصلة'),
        people == null ? null : line('muted', people ? `الفريق: ${people}` : 'لسه مفيش فريق'),
        rulesReviewed(b) ? null : line('muted', 'قواعد الشغل محتاجة مراجعة')), h('span', { class: 'muted' }, '←'));
  };
  return h('div', { class: 'star-stack' },
    card(`إدارة البراندات (${live.length})`, live.length ? h('div', { class: 'ab-grid' }, live.map(tile)) : h('p', { class: 'muted small' }, 'لسه مفيش براندات. ضيف أول واحد من تحت.')),
    card('براند جديد',
      h('p', { class: 'muted small' }, 'بعد ما تضيفه بتفتحلك «إدارة البراند» بتاعته، تكمّل منها الشكل والمتجر والأقسام والفريق.'),
      h('div', { class: 'chips' },
        h('button', { class: 'primary', onclick: addBlank }, '+ براند جديد فاضي'),
        left.map(t => h('button', { onclick: () => addTemplate(t) }, `${t.identity.logo} ${t.name} (قالب جاهز)`)))),
    archived.length ? card('البراندات المؤرشفة', h('ul', { class: 'list' }, archived.map(b => h('li', {}, h('span', {}, brandLogo(b, 20), ' ', b.name), h('button', {
      class: 'link', onclick: async () => { delete b.archived; await store.saveBrand({ ...b, archived: false }, `رجّع البراند ${b.name} من الأرشيف`); await open(b.id); },
    }, 'استرجاع'))))) : null);
}

// ملخص أدوار العضو في سطر: «اسم البراند: 👑 مدير البراند · 📞 المبيعات: مدير»
function rolesLine(m, brandList) {
  if (m.isOwner) return 'المالك: كل البراندات وكل الأقسام';
  if (m.isAdmin) return 'مدير نظام: كل البراندات وكل الأقسام';
  const parts = brandList.map(b => {
    const x = m.brands?.[b.id]; if (!x) return null;
    const mods = Object.entries(x.modules || {}).map(([id, r]) => { const mod = brandModules.find(y => y.id === id); return mod ? `${mod.icon} ${mod.name}: ${ROLE_LABELS[r] || r}` : null; }).filter(Boolean);
    return `${b.name}: ` + [x.brandOwner ? '🔑 مالك البراند' : x.manager ? '👑 مدير البراند' : null, x.secretary ? '🏛️ الأمين العام' : null, x.follower ? '👁️ متابع الفريق' : null, ...mods].filter(Boolean).join(' · ');
  }).filter(Boolean);
  return parts.length ? parts.join(' — ') : 'لسه مالوش أي دور';
}
const ago = iso => {
  if (!iso) return '—';
  const min = (Date.now() - Date.parse(iso)) / 60e3;
  return min < 60 ? `من ${Math.max(1, Math.round(min))} دقيقة` : min < 1440 ? `من ${Math.round(min / 60)} ساعة` : new Date(iso).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });
};
async function recentSessions(store, days) {
  const since = new Date(); since.setHours(0, 0, 0, 0); since.setDate(since.getDate() - (days - 1));
  return store.sessions ? store.sessions({ since: since.toISOString() }).catch(() => []) : [];
}

// فريق الإدارة: سطر لكل واحد، ودوسة على السطر بتفتح كارته (بياناته، أدواره في كل براند، «افتح لوحته»).
// أدوار عضو في براند واحد (جوه كارت العضو في «الفريق»): مدير البراند + دور لكل قسم مفعّل. نفس منطق «فريق البراند».
// extras: من غير اللي بيتعدّل من جدول فريق البراند (المدير، المتابع، وأدوار الأقسام)
function memberRoles(m, B, store, opt = {}) {
  const enabled = brandModules.filter(mod => B.modules?.[mod.id]?.enabled);
  const touch = () => { m.brands ||= {}; m.brands[B.id] ||= { modules: {} }; m.brands[B.id].modules ||= {}; return m.brands[B.id]; };
  const tidy = () => { const x = m.brands?.[B.id]; if (x && !x.manager && !x.follower && !x.secretary && !Object.keys(x.modules || {}).length) delete m.brands[B.id]; };
  const cur = id => m.brands?.[B.id]?.modules?.[id] || '';
  const summary = () => {
    const x = m.brands?.[B.id];
    if (!hasRole(m, B)) return 'مالوش دور';
    if (x?.brandOwner) return '🔑 مالك البراند';
    if (x?.manager) return '👑 مدير البراند';
    return [x?.secretary ? '🏛️ الأمين العام' : null, ...enabled.filter(mod => x?.modules?.[mod.id]).map(mod => `${mod.icon} ${ROLE_LABELS[x.modules[mod.id]] || x.modules[mod.id]}`)].filter(Boolean).join(' · ');
  };
  const sum = h('small', { class: 'muted' }, summary());
  const help = h('p', { class: 'small muted mr-help' }, 'وقّف على أي دور تشوف بيشوف إيه.');
  // كل قسم سطر: اسمه + أزرار الأدوار (واحد بس شغال). أوضح من قوايم منسدلة متكسّرة.
  const row = mod => {
    const chips = h('div', { class: 'mr-chips', role: 'radiogroup', 'aria-label': `${mod.name} في ${B.name}` });
    const paint = () => chips.replaceChildren(...[['', 'مالوش'], ...mod.roles.map(r => [r, ROLE_LABELS[r] || r])].map(([r, l]) =>
      h('button', { type: 'button', role: 'radio', 'aria-checked': String(cur(mod.id) === r), class: cur(mod.id) === r ? 'on' : '', title: r ? ROLE_HELP[mod.id]?.[r] || '' : 'مالوش دور في القسم ده',
        onmouseenter: () => { help.textContent = r ? `${mod.name} ← ${l}: ${ROLE_HELP[mod.id]?.[r] || ''}` : `${mod.name}: مش هيشوف القسم ده خالص`; },
        onclick: async () => {
          if (cur(mod.id) === r) return;
          const x = touch(); if (r) x.modules[mod.id] = r; else delete x.modules[mod.id]; tidy(); paint(); sum.textContent = summary();
          await store.saveMember(m, `${m.name || m.email}: ${mod.name} في ${B.name} ← ${r ? l : 'مالوش دور'}`);
          if (mod.id === 'sales') syncSales(store, B);
          if (['content', 'ads'].includes(mod.id)) { await syncStudio(store, B); paintSpecs(); }
        } }, l)));
    paint();
    return [h('div', { class: 'mr-mod' }, mod.icon, ' ', mod.name), chips];
  };
  const mgr = h('label', { class: 'check mr-mgr', title: BRAND_MANAGER_HELP }, h('input', { type: 'checkbox', checked: !!m.brands?.[B.id]?.manager, onchange: async e => {
    const x = touch();
    if (e.target.checked) { x.manager = true; enabled.filter(mod => mod.id !== 'accounting').forEach(mod => { x.modules[mod.id] = 'manager'; }); }
    else { delete x.manager; delete x.brandOwner; delete x.ownerOff; }
    tidy();
    await store.saveMember(m, `${e.target.checked ? 'خلّى' : 'شال'} ${m.name || m.email} ${e.target.checked ? 'مدير براند' : 'من إدارة براند'} ${B.name}`);
    if (enabled.some(mod => mod.id === 'sales')) syncSales(store, B);
    syncStudio(store, B);
    const fresh = memberRoles(m, B, store, opt); fresh.open = true; box.replaceWith(fresh);
  } }), ' 👑 مدير البراند ', h('small', { class: 'muted' }, '(مدير في كل الأقسام ما عدا الحسابات)'));
  // «مالك البراند»: مدير البراند وفوقه «إدارة البراند» (الربط والفريق والأدوار). بيتحفظ معاه manager دايمًا، فكل اللي للمدير ماشي له
  const own = h('label', { class: 'check mr-mgr', title: BRAND_OWNER_HELP }, h('input', { type: 'checkbox', checked: !!m.brands?.[B.id]?.brandOwner, onchange: async e => {
    const on = e.target.checked;
    if (on && !await uiConfirm(`تخلّي ${m.name || m.email} مالك ${B.name}؟\nهيربط المتجر والحسابات بنفسه، يضيف موظفين وأدوار، ويشوف الحسابات. كله في ${B.name} بس، وتقدر تقفل أي اختيار من تحت.`, { ok: 'خلّيه المالك' })) { e.target.checked = false; return; }
    const x = touch();
    // شغله كله في البراند ده = من بره الشركة، فمايشوفش غرفة «كل الفريق» في الشات (بتتغيّر من العلامة اللي تحت)
    if (on) { x.brandOwner = true; x.manager = true; if (Object.keys(m.brands).length === 1) m.outside = true; }
    else { delete x.brandOwner; delete x.ownerOff; delete x.manager; if (!Object.values(m.brands).some(y => y?.brandOwner)) delete m.outside; }
    tidy();
    await store.saveMember(m, `${on ? 'خلّى' : 'شال'} ${m.name || m.email} ${on ? 'مالك براند' : 'من ملكية براند'} ${B.name}`);
    if (enabled.some(mod => mod.id === 'sales')) syncSales(store, B);
    syncStudio(store, B);
    const fresh = memberRoles(m, B, store, opt); fresh.open = true; box.replaceWith(fresh);
  } }), ' 🔑 مالك البراند ', h('small', { class: 'muted' }, '(مدير البراند + يربط بنفسه، ويضيف فريق وأدوار، ويشوف الحسابات)'));
  const ownOpts = h('div', { class: 'mr-secopts', hidden: !m.brands?.[B.id]?.brandOwner }, h('small', { class: 'muted' }, `اختيارات مالك ${B.name}:`),
    OWNER_OPTS.map(([k, label]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !(m.brands?.[B.id]?.ownerOff || []).includes(k), onchange: async e => {
      const y = touch(), off = new Set(y.ownerOff || []); e.target.checked ? off.delete(k) : off.add(k);
      if (off.size) y.ownerOff = [...off]; else delete y.ownerOff;
      await store.saveMember(m, `${e.target.checked ? 'فتح' : 'قفل'} «${label}» لمالك ${B.name} ${m.name || m.email}`);
    } }), ' ', label)),
    h('label', { class: 'check', title: 'اللي من بره الشركة بيشوف في الشات فريق براندُه ومدير النظام بس، وأي حد هو يضيفه بيبقى زيه.' }, h('input', { type: 'checkbox', checked: m.outside === true, onchange: async e => {
      if (e.target.checked) m.outside = true; else delete m.outside;
      await store.saveMember(m, `${m.name || m.email}: ${e.target.checked ? 'من بره الشركة (من غير غرفة «كل الفريق»)' : 'من جوه الشركة'}`);
    } }), ' من بره الشركة (مايشوفش غرفة «كل الفريق» في الشات)'));
  // «متابع الفريق»: يشوف مهام فريق البراند ويفكّرهم بس (من غير تنزيل مهام ولا اعتماد ولا تعديل). الأقسام اللي يتابعها = دور «مشاهد» فيها
  const fol = h('label', { class: 'check mr-mgr', title: 'يشوف مهام فريق البراند (من غير مديره والأمين العام) ويفكّرهم من «متابعة الفريق» ومن منشن الشات. مابينزّلش مهام ولا بيعتمد ولا بيعدّل.' }, h('input', { type: 'checkbox', checked: !!m.brands?.[B.id]?.follower, onchange: async e => {
    const x = touch();
    if (e.target.checked) x.follower = true; else delete x.follower;
    tidy();
    await store.saveMember(m, `${e.target.checked ? 'خلّى' : 'شال'} ${m.name || m.email} ${e.target.checked ? 'متابع فريق' : 'من متابعة فريق'} ${B.name}`);
  } }), ' 👁️ متابع الفريق ', h('small', { class: 'muted' }, '(يشوف مهام الفريق ويفكّرهم بس)'));
  // «الأمين العام»: فوق مديري البراند في متابعة الشغل (permissions.js ← isSecretary). بتتعلّم في كل براند عايزه يتابعه
  const sec = h('label', { class: 'check mr-mgr', title: SECRETARY_HELP }, h('input', { type: 'checkbox', checked: !!m.brands?.[B.id]?.secretary, onchange: async e => {
    const x = touch();
    if (e.target.checked) x.secretary = true; else { delete x.secretary; delete x.secretaryOff; }
    tidy(); sum.textContent = summary(); drawOpts();
    await store.saveMember(m, `${e.target.checked ? 'خلّى' : 'شال'} ${m.name || m.email} ${e.target.checked ? 'الأمين العام في' : 'من الأمانة العامة في'} ${B.name}`);
  } }), ' 🏛️ الأمين العام ', h('small', { class: 'muted' }, '(يتابع الفريق ومدير البراند، وينزّل مهام ويعتمد)'));
  // اختيارات الأمين العام في البراند ده: المتابعة والتذكير ثابتين، والباقي يتقفل ويتفتح من هنا (secretaryOff = المقفول)
  const secOpts = h('div', { class: 'mr-secopts' });
  const drawOpts = () => { const x = m.brands?.[B.id]; secOpts.hidden = !x?.secretary;
    secOpts.replaceChildren(h('small', { class: 'muted' }, 'اختيارات الأمين العام هنا (المتابعة والتذكير ثابتين):'), ...SECRETARY_OPTS.map(([k, label]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !(x?.secretaryOff || []).includes(k), onchange: async e => {
      const y = touch(), off = new Set(y.secretaryOff || []); e.target.checked ? off.delete(k) : off.add(k);
      if (off.size) y.secretaryOff = [...off]; else delete y.secretaryOff;
      await store.saveMember(m, `${e.target.checked ? 'فتح' : 'قفل'} «${label}» للأمين العام ${m.name || m.email} في ${B.name}`);
    } }), ' ', label))); };
  drawOpts();
  // «يركّز على»: أقسام معيّنة بس تبان له (القايمة وصفحتي) من غير ما صلاحيته تتغير. فاضي = كل أقسامه
  const fset = new Set(m.brands?.[B.id]?.focus || []);
  const focusable = enabled.filter(mod => !mod.parent && !mod.under && !mod.central);
  const focus = hasRole(m, B) ? h('details', { class: 'mr-focus' },
    h('summary', { class: 'small' }, '🎯 يركّز على أقسام معيّنة بس ', h('small', { class: 'muted' }, fset.size ? `(${focusable.filter(x => fset.has(x.id)).map(x => x.name).join('، ')})` : '(دلوقتي: كل أقسامه ظاهرة)')),
    h('p', { class: 'muted small' }, 'علّم الأقسام اللي تبان له بس في القايمة وصفحتي. صلاحيته زي ما هي، والباقي بيستخبى من عنده. شيل كل العلامات = يشوف كل أقسامه.'),
    h('div', { class: 'mr-chips' }, focusable.map(mod => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: fset.has(mod.id), onchange: async e => {
      e.target.checked ? fset.add(mod.id) : fset.delete(mod.id);
      const x = touch(); if (fset.size) x.focus = [...fset]; else delete x.focus;
      await store.saveMember(m, `${m.name || m.email}: الأقسام الظاهرة له في ${B.name} ← ${fset.size ? focusable.filter(y => fset.has(y.id)).map(y => y.name).join('، ') : 'كل أقسامه'}`);
    } }), ' ', mod.icon, ' ', mod.name)))) : null;
  const specs = h('div'), paintSpecs = () => {
    const x = m.brands?.[B.id], r = x?.manager ? 'manager' : x?.modules?.content;
    specs.replaceChildren(...(r && r !== 'viewer' && studioNative(B) && B.modules?.content?.enabled ? [studioSpecs(m, B, store)] : []));
  };
  paintSpecs();
  const box = opt.extras ? h('div', { class: 'mr-brand' }, own, ownOpts, sec, secOpts, focus, specs) : h('details', { class: 'mr-brand', open: hasRole(m, B) },
    h('summary', {}, h('b', {}, B.name), ' ', sum),
    own, ownOpts, mgr, sec, secOpts, fol, focus,
    enabled.length ? h('div', { class: 'mr-grid' }, enabled.map(row)) : h('p', { class: 'muted small' }, 'مفيش أقسام مفعّلة في البراند ده.'),
    help, specs);
  return box;
}
const hasRole = (m, B) => !!(m.brands?.[B.id]?.manager || Object.values(m.brands?.[B.id]?.modules || {}).some(Boolean));

// أقسام عامة (على مستوى كل البراندات) تتخفي عن شخص معيّن، حتى المالك. مدير النظام مايقدرش يخفيها عن نفسه.
function hideModsBox(m, store, self, redraw) {
  if (self) return null;
  const hub = MODULES.filter(x => x.scope === 'workspace' && x.status === 'live' && !['mytasks', 'me', 'notifications', 'admin'].includes(x.id) && modulesFor({ ...m, hideMods: [] }, { id: 'all', modules: {} }).some(y => y.id === x.id));
  if (!hub.length) return null;
  const set = new Set(m.hideMods || []);
  return h('details', { class: 'mr-focus' },
    h('summary', { class: 'small' }, '🙈 أقسام عامة مخفية عنه ', h('small', { class: 'muted' }, set.size ? `(${hub.filter(x => set.has(x.id)).map(x => x.name).join('، ')})` : '(مفيش)')),
    h('div', { class: 'mr-chips' }, hub.map(x => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: set.has(x.id), onchange: async e => {
      e.target.checked ? set.add(x.id) : set.delete(x.id);
      if (set.size) m.hideMods = [...set]; else delete m.hideMods;
      await store.saveMember(m, `${m.name || m.email}: ${e.target.checked ? 'اتخفى عنه' : 'رجع يظهر له'} قسم «${x.name}»`); redraw();
    } }), ' ', x.icon, ' ', x.name))));
}

// بيانات الناس وكارت كل واحد. الكارت بيتفتح من «الإدارة» (كل أدواره) ومن «إدارة البراند ← الفريق» (only = البراند ده).
// pick(الإيميل أو null): افتح كارت تاني أو اقفله وحدّث الشاشة
async function people({ store, user }, pick, { only = null, locked = false } = {}) {
  const [members, allBrands, sessions] = await Promise.all([store.members(), store.brands(), recentSessions(store, 30)]);
  const brandList = allBrands.filter(b => !b.archived);
  const last = e => sessions.filter(s => s.email === e).map(s => s.lastSeen).sort().pop();
  const online = e => sessions.some(s => s.email === e && isOnline(s));
  const weekAgo = Date.now() - 7 * 864e5;
  const week = byPersonDay(sessions.filter(x => Date.parse(x.lastSeen || x.start || 0) >= weekAgo));
  const daysOf = e => week.filter(r => r.email === e);

  const drawer = m => {
    const self = m.email === user.email, redraw = () => pick(m.email);
    const nat = h('select', { onchange: async e => {
      if (e.target.value === 'sa') m.dialect = 'sa'; else delete m.dialect;
      await store.saveMember(m, `غيّر جنسية ${m.name || m.email} لـ ${m.dialect === 'sa' ? 'سعودي' : 'غير سعودي'}`);
    } }, h('option', { value: '' }, 'غير سعودي'), h('option', { value: 'sa', selected: m.dialect === 'sa' }, '🇸🇦 سعودي'));
    const box = (...kids) => only ? h('div', { class: 'bt-card' }, ...kids) : card(null, ...kids);
    return box(only ? null :
      h('div', { class: 'member-head' }, h('b', {}, m.name || m.email), isPhoneMember(m.email) ? null : h('small', { class: 'muted' }, ' ', m.email),
        h('button', { class: 'link', style: 'margin-inline-start:auto', onclick: () => pick(null) }, 'قفل')),
      h('div', { class: 'row' },
        field('الاسم', h('input', { value: m.name || '', onchange: async e => {
          const v = e.target.value.trim(); if (!v || v === m.name) return; const was = m.name || m.email; m.name = v;
          await store.saveMember(m, `غيّر اسم ${was} لـ ${v}`); redraw();
        } })),
        field('إيميل جوجل', h('input', { value: isPhoneMember(m.email) ? '' : m.email, placeholder: 'من غير إيميل', dir: 'ltr', disabled: self || m.isOwner, title: self || m.isOwner ? 'إيميلك انت أو المالك مايتغيرش من هنا' : '', onchange: async e => {
          const v = e.target.value.trim().toLowerCase();
          if (v === m.email || (!v && isPhoneMember(m.email))) return;
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { uiAlert('الإيميل مش صح.', { tone: 'warn' }); e.target.value = m.email; return; }
          if (members.some(x => x.email === v)) { uiAlert('الإيميل ده لعضو تاني موجود.', { tone: 'warn' }); e.target.value = m.email; return; }
          if (!await uiConfirm(`تغيّر إيميل ${m.name || m.email} لـ ${v}؟ هيدخل بالإيميل الجديد بنفس أدواره، والقديم مش هيدخل تاني. مهامه وسجله القديم بيفضلوا على الإيميل القديم.`, { ok: 'غيّر الإيميل' })) { e.target.value = m.email; return; }
          const old = m.email, { id, ...rest } = m;
          await store.saveMember({ ...rest, email: v }, isPhoneMember(old) ? `سجّل إيميل ${m.name || v}: ${v}` : `غيّر إيميل ${m.name || old} من ${old} لـ ${v}`);
          await store.deleteMember(old);
          brandList.filter(b => b.modules?.sales?.enabled).forEach(b => syncSales(store, b));
          pick(v);
        } })),
        phoneOn(store) ? field('رقم الموبايل (بيدخل بيه بكود)', h('input', { type: 'tel', value: m.phone || '', dir: 'ltr', placeholder: '05xxxxxxxx', onchange: async e => {
          const v = e.target.value.trim(), back = () => { e.target.value = m.phone || ''; };
          if (v && !normalizePhone(v)) { uiAlert(PHONE_HINT, { tone: 'warn' }); return back(); }
          if (v && normalizePhone(v) === m.phone) return back();
          if (!v && isPhoneMember(m.email)) { uiAlert('ده طريقة دخوله الوحيدة. اكتب رقم تاني، أو سجّل له إيميل الأول.', { tone: 'warn' }); return back(); }
          if (m.phone && !await uiConfirm(v ? `تغيّر رقم ${m.name || m.email}؟ القديم مش هيدخل تاني، وهيخرج من الأجهزة المفتوحة.` : `تشيل رقم ${m.name || m.email}؟ مش هيقدر يدخل بيه تاني.`, { ok: v ? 'غيّر الرقم' : 'شيل الرقم' })) return back();
          try { m.phone = (await store.call('memberPhone', { action: 'set', email: m.email, phone: v || null })).phone; redraw(); } catch (err) { uiError(err); back(); }
        } })) : null,
        phoneOn(store) && isPhoneMember(m.email) && m.phone ? h('div', { class: 'field' }, h('span', {}, 'كلمة المرور (بيدخل برقمه وكلمة المرور)'), h('button', { type: 'button', onclick: async () => {
          const pass = (await uiPrompt(`كلمة مرور ${m.name || ''}؟ دي مقترحة وتقدر تغيّرها. لو كان داخل على جهاز هيدخل من جديد.`, newPass(), { ltr: true, ok: 'احفظها', check: v => v.length < 8 ? 'لازم 8 حروف أو أكتر.' : null }))?.trim();
          if (!pass) return;
          try { await store.call('memberPhone', { action: 'password', email: m.email, password: pass }); } catch (err) { return uiError(err); }
          uiCopy('اتحفظت. انسخها وابعتهاله، مش هتظهر تاني.', [siteFor(m), `رقم الموبايل: ${localPhone(m.phone)}`, `كلمة المرور: ${pass}`].join('\n'));
        } }, '🔑 اعمل كلمة مرور')) : null,
        field('الجنسية (المنصة والمساعد بيكلّموه باللهجة السعودية لو سعودي)', nat),
        m.isOwner ? null : h('label', { class: 'check', title: self ? 'ماتقدرش تشيل الصلاحية من نفسك' : '' }, h('input', {
          type: 'checkbox', checked: !!m.isAdmin, disabled: self, onchange: async e => {
            if (e.target.checked && !await uiConfirm(`تدّي ${m.name || m.email} صلاحية مدير النظام الكاملة؟ هيشوف كل البراندات والفريق وسجل النشاط ويعدّل فيهم.`, { ok: 'ادّيله الصلاحية', danger: true })) { e.target.checked = false; return; }
            m.isAdmin = e.target.checked; await store.saveMember(m, `${m.isAdmin ? 'إدّى' : 'شال'} صلاحية مدير النظام ${m.isAdmin ? 'لـ' : 'من'} ${m.name || m.email}`); brandList.filter(b => b.modules?.sales?.enabled).forEach(b => syncSales(store, b)); redraw();
          } }), ' مدير نظام كامل')),
      self ? null : (() => {
        const d = daysOf(m.email), act = d.reduce((t, r) => t + r.activeSec, 0);
        return h('div', { class: 'adm-board' },
          h('p', { class: 'small' }, mood(d, online(m.email)), ' · ', h('span', { class: 'muted' }, d.length ? `اشتغل ${d.length} يوم من آخر 7 · ${dur(act)} شغل فعلي` : 'مفيش دخول في آخر 7 أيام')),
          h('div', { class: 'chips' },
            h('button', { class: 'primary', 'data-ro': 'ok', onclick: () => openAs(store, m) }, '👁️ افتح لوحته'),
            d.length ? null : h('button', { 'data-ro': 'ok', onclick: async e => {
              const t = inviteText(m, brandList);
              try { await navigator.clipboard.writeText(t); e.target.textContent = '✓ اتنسخت — ابعتها له'; }
              catch { uiCopy('انسخ الرسالة دي وابعتها له:', t); }
            } }, '📋 انسخ رسالة الدخول')));
      })(),
      m.isOwner || m.isAdmin ? h('p', { class: 'small' }, rolesLine(m, brandList)) : only ? memberRoles(m, only, store, { extras: !locked }) : brandList.map(B => memberRoles(m, B, store)),
      hideModsBox(m, store, self, redraw),
      only || m.isOwner || self ? null : h('button', { class: 'link danger', onclick: async () => {
        if (!await uiConfirm(`تشيل ${m.name || m.email} من الفريق؟ مش هيقدر يدخل المنصة تاني.`, { ok: 'شيله من الفريق', danger: true })) return;
        await store.deleteMember(m.email); pick(null);
      } }, 'شيل من الفريق نهائي'));
  };
  return { members, brandList, last, online, daysOf, drawer };
}
// الكارت الكامل لعضو جوه «إدارة البراند ← الفريق» (لمدير النظام، والمالك قراية). locked: أدواره مابتتغيّرش من جدول الفريق فبتظهر هنا كلها
export async function memberBox({ store, user, brand, email, locked, onChange }) {
  const p = await people({ store, user }, onChange, { only: brand, locked }), m = p.members.find(x => x.email === email);
  return m ? p.drawer(m) : empty('العضو ده مابقاش موجود.');
}

// اللي ليهم دور إدارة: المالك، مديرين النظام، مالك أو مدير براند، الأمين العام، ومتابع الفريق. الباقي في فريق براندُه
const leads = m => m.isOwner || m.isAdmin || Object.values(m.brands || {}).some(x => x?.brandOwner || x?.manager || x?.secretary || x?.follower);
const leadLine = (m, brandList) => m.isOwner || m.isAdmin ? 'كل البراندات وكل الأقسام' : brandList.map(b => { const x = m.brands?.[b.id];
  const r = [x?.brandOwner ? '🔑 مالك البراند' : x?.manager ? '👑 مدير البراند' : null, x?.secretary ? '🏛️ الأمين العام' : null, x?.follower ? '👁️ متابع الفريق' : null].filter(Boolean); return r.length ? `${b.name}: ${r.join(' · ')}` : null; }).filter(Boolean).join(' — ');

async function team({ store, user }, redraw, go) {
  const pick = email => { ui.member = email; return redraw(); };
  const { members, brandList, last, online, daysOf, drawer } = await people({ store, user }, pick);
  const open = members.find(m => m.email === ui.member);
  const staffOf = b => members.filter(m => !m.isOwner && !m.isAdmin && m.brands?.[b.id]).length;
  const chiefs = members.filter(leads), loose = members.filter(m => !leads(m) && !brandList.some(b => m.brands?.[b.id]));

  const rows = chiefs.map(m => h('tr', { class: 'adm-row' + (m.email === ui.member ? ' on' : ''), onclick: () => pick(ui.member === m.email ? null : m.email) },
    h('td', {}, h('b', {}, m.name || m.email), ' ', m.isOwner ? h('span', { class: 'pill green' }, 'المالك') : m.isAdmin ? h('span', { class: 'pill blue' }, 'مدير نظام') : null),
    h('td', { class: 'small adm-roles' }, leadLine(m, brandList)),
    h('td', { class: 'small' }, m.dialect === 'sa' ? '🇸🇦 سعودي' : 'غير سعودي'),
    h('td', { class: 'small' }, online(m.email) ? '🟢 دلوقتي' : ago(last(m.email))),
    h('td', { class: 'small' }, m.email === user.email ? '—' : (n => n ? `${n >= 5 ? '🔥' : '🙂'} ${n} من 7 أيام` : '😴 مادخلش')(daysOf(m.email).length))));
  return h('div', { class: 'star-stack' },
    card(`فريق الإدارة (${chiefs.length})`,
      h('p', { class: 'muted small' }, 'المالك ومديرين النظام، ومالك ومدير كل براند، والأمين العام ومتابع الفريق. دوس على أي حد تفتح كارته: بياناته، أدواره، و«👁️ افتح لوحته».'),
      h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['الاسم', 'دوره', 'الجنسية', 'آخر ظهور', 'الأسبوع ده'].map(x => h('th', {}, x)))), h('tbody', {}, rows))),
      h('button', { class: 'primary', style: 'margin-top:12px', onclick: async () => {
        const tel = v => phoneOn(store) ? normalizePhone(v) : null;
        const email = await uiPrompt(phoneOn(store) ? 'إيميل جوجل بتاعه، أو رقم موبايله لو مالوش إيميل؟' : 'إيميل جوجل بتاعه؟', '', { ltr: true, ok: 'التالي', placeholder: phoneOn(store) ? 'name@gmail.com / 05xxxxxxxx' : 'name@gmail.com',
          check: v => tel(v) ? (members.some(x => x.phone === tel(v)) ? 'الرقم ده لعضو موجود بالفعل.' : null) : !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? (phoneOn(store) ? 'الإيميل أو الرقم مش صح.' : 'الإيميل مش صح.') : members.some(x => x.email === v.toLowerCase()) ? 'العضو ده موجود بالفعل.' : null }); if (!email) return;
        const name = await uiPrompt('اسمه؟', '', { ok: 'ضيفه للفريق', check: v => tel(email) && !v ? 'اكتب اسمه.' : null }); if (name === null) return;
        if (tel(email)) {
          try { ui.member = (await store.call('memberPhone', { action: 'add', name, phone: tel(email) })).email; redraw(); } catch (err) { uiError(err); }
          return;
        }
        const e = email.trim().toLowerCase();
        await store.saveMember({ email: e, name, brands: {} }, `ضاف ${name || e} للفريق`); ui.member = e; redraw();
      } }, '+ عضو جديد')),
    open ? drawer(open) : null,
    card('فريق كل براند', h('p', { class: 'muted small' }, 'باقي الناس في فريق البراند بتاعهم. واللي شغال في أكتر من براند هتلاقيه في كل واحد منهم بنفس الكارت.'),
      h('div', { class: 'ab-grid' }, brandList.map(b => h('a', { class: 'ab-card', href: `#/${b.id}/brandadmin/team`, onclick: e => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); go('brand:' + b.id, 'team'); } },
        brandLogo(b, 36), h('span', { class: 'ab-t' }, h('b', {}, b.name), h('small', { class: 'muted' }, staffOf(b) ? `في الفريق: ${staffOf(b)}` : 'لسه مفيش حد')), h('span', { class: 'muted' }, '←')))),
      loose.length ? h('div', {}, h('h4', {}, `لسه مالهمش براند (${loose.length})`), h('div', { class: 'chips' }, loose.map(m => h('button', { type: 'button', 'data-ro': 'ok', onclick: () => pick(m.email) }, m.name || m.email)))) : null));
}

// «افتح لوحته» (شوف بعينه): بتفتح المنصة بعين العضو. مكانها كارت العضو (هنا وفي «إدارة البراند ← الفريق»).
function openAs(store, m) {
  sessionStorage.setItem('mahal_viewas', m.email); store.log('view_as', 'فتح المنصة بعين ' + (m.name || m.email), { target: m.email }); history.replaceState(null, '', location.pathname + location.search + '#/all/mytasks'); location.reload(); // من غير hashchange: كان بيعلّق على «بيحمّل…»
}
const mood = (d, on) => on ? '🟢 فاتح دلوقتي' : !d.length ? '😴 مادخلش الأسبوع ده' : d.length >= 5 ? '🔥 حاضر طول الأسبوع' : '🙂 بيدخل';

// رسالة دخول جاهزة للي لسه مادخلش: اللينك، يدخل بإيميله، يفعّل الإشعارات، وأقسامه فين
function inviteText(m, brandList) {
  const first = String(m.name || '').split(' ')[0];
  const mods = brandList.flatMap(b => modulesFor(m, b).filter(x => x.scope === 'brand' && !x.always && x.id !== 'home').map(x => x.name + (brandList.length > 1 ? ` (${b.name})` : '')));
  return [
    `السلام عليكم${first ? ' ' + first : ''} 🌿`,
    'الشغل بقى من المنصة الجديدة، لينك واحد لكل حاجة:',
    siteFor(m),
    isPhoneMember(m.email) ? `1) دوس «📱 الدخول برقم الموبايل» واكتب رقمك ${m.phone || ''}، وهيوصلك كود في رسالة. ولو معاك كلمة مرور، اكتب رقمك مكان الإيميل` : `1) ادخل بزرار جوجل بإيميلك ${m.email}`,
    '2) أول ما تدخل دوس «🔔 فعّل الإشعارات» عشان المهام توصلك على الموبايل.',
    '3) افتح «صفحتي»: هتلاقي فيها كل اللي مستنيك' + (mods.length ? '، وأقسامك: ' + [...new Set(mods)].join('، ') : '') + '.',
    'لو حاجة مش ظاهرة لك ابعتلي 🙏',
  ].join('\n');
}

// سجل النشاط: كل دخول وكل حركة، للمالك ومدير النظام بس.
const LOG_TYPES = { login: '🔑 دخول', open: '📂 فتح قسم', brand: '🏷️ البراندات', team: '👥 الفريق', security: '🔐 البصمة', notice: '📣 إشعارات', perf: '🐢 فتح بطيء' };
// الباك أب الموحّد: كل يوم 2 الفجر (الرياض) كل بيانات المنصة بتتنسخ في شيتات الباك أب:
// شيت لكل براند (تاب لكل مجموعة بيانات في كل قسم) + شيت «المنصة» للبيانات العامة. السيرفر: functions/src/backup.js
async function backupView({ store }, draw) {
  const [brands, stat] = await Promise.all([store.brands(), store.backupStatus().catch(() => [])]);
  const by = new Map(stat.map(x => [x.id, x]));
  const when = t => t ? new Date(t).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : 'لسه';
  const line = (id, name, sheet, noSheet) => {
    const s = by.get(id) || {};
    const msg = h('span', { class: 'small' });
    const run = h('button', { onclick: async () => {
      run.disabled = true; msg.textContent = ' بينسخ… (البراند الكبير بياخد دقايق، والسيرفر بيكمل لوحده لو قفلت الصفحة)';
      try { const r = (await store.call('backupNow', { id }))[id]; msg.textContent = r?.ok ? ` ✓ ${r.tabs} تاب، ${r.rows} صف` : ' ⚠️ ' + (r?.error || 'ماكملش'); }
      catch (e) { msg.textContent = ' ⚠️ ' + e.message + ' — حدّث الصفحة بعد شوية وشوف آخر نسخة.'; }
      run.disabled = false;
    } }, 'باك أب دلوقتي');
    return h('li', {},
      h('div', {}, h('b', {}, name), ' ', s.at ? h('span', { class: s.ok ? 'muted small' : 'small err' }, s.ok ? `✓ آخر نسخة ${when(s.at)} · ${s.tabs || 0} تاب · ${s.rows || 0} صف` : `⚠️ ${when(s.at)}: ${s.error || 'ماكملش'}${s.failed?.length ? ' (التابات: ' + s.failed.join('، ') + ')' : ''}`) : h('span', { class: 'muted small' }, 'لسه مااتعملش باك أب')),
      h('div', { class: 'chips' }, sheet?.url ? h('a', { href: sheet.url, target: '_blank', rel: 'noopener', class: 'btn' }, '🗂️ افتح الشيت') : noSheet, run, msg),
      s.index?.length ? h('details', {}, h('summary', { class: 'small' }, 'التابات'), h('ul', { class: 'small' }, s.index.map(e => h('li', {}, `${e.tab}: ${e.rows} صف`, e.truncated ? ` (أول 20000 من ${e.truncated})` : '', e.note ? ` (${e.note})` : '')))) : null);
  };
  const p = by.get('_platform') || {};
  const prov = h('button', { onclick: async () => {
    prov.disabled = true;
    try { await store.call('backupNow', { action: 'provision' }); await draw(); } catch (e) { uiError(e.message); prov.disabled = false; }
  } }, '📁 اعمل شيت باك أب المنصة');
  return card('🗂️ الباك أب',
    h('p', { class: 'muted small' }, 'البيانات كلها على المنصة (Firebase). كل يوم الساعة 2 الفجر بتوقيت الرياض بتتنسخ كلها في شيتات على الدرايف عشان نرجعلها لو حصل حاجة: شيت لكل براند فيه تاب لكل قسم (الطلبات، المنتجات، الحسابات، البلوجرز…)، وشيت «المنصة» للفريق والمهام والشات. أي قسم جديد بيتنسخ لوحده. الأسرار والمفاتيح ونسخ الطلبات الخام (فيها أرقام العملاء) مابتتنسخش.'),
    h('ul', { class: 'list' },
      brands.filter(b => !b.archived).map(b => line(b.id, b.name, b.storage?.sheet, h('span', { class: 'muted small' }, 'لسه مفيش شيت (إدارة البراند ← إعدادات مدير النظام ← الملفات والباك أب)'))),
      line('_platform', 'المنصة (الفريق، المهام، الشات، آخر الأحداث)', p.sheet, prov)));
}

async function log({ store }) {
  const [events, brandList, members] = await Promise.all([store.events({ limit: 500 }), store.brands(), store.members()]);
  const nameOf = e => members.find(m => m.email === e)?.name || e;
  const brandName = id => brandList.find(b => b.id === id)?.name || id || '';
  const f = { by: '', type: '', brand: '' };
  const tbody = h('tbody');
  const draw = () => tbody.replaceChildren(...events
    .filter(e => (!f.by || e.by === f.by) && (!f.type || e.type === f.type) && (!f.brand || e.brandId === f.brand))
    .map(e => h('tr', {},
      h('td', { class: 'small' }, e.at ? new Date(e.at).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' }) : '…'),
      h('td', {}, members.find(m => m.email === e.by)?.name || e.byName || e.by),
      h('td', { class: 'small' }, LOG_TYPES[e.type] || e.type),
      h('td', {}, e.text || '', e.device ? h('small', { class: 'muted' }, ' · ', e.device) : null),
      h('td', { class: 'small muted' }, brandName(e.brandId)))));
  const sel = (key, label, opts) => h('select', { onchange: ev => { f[key] = ev.target.value; draw(); } },
    h('option', { value: '' }, label), opts.map(([v, l]) => h('option', { value: v }, l)));
  draw();
  return card('سجل النشاط',
    h('div', { class: 'chips' },
      sel('by', 'كل الناس', [...new Set(events.map(e => e.by))].map(e => [e, nameOf(e)])),
      sel('type', 'كل الحركات', Object.entries(LOG_TYPES)),
      sel('brand', 'كل البراندات', brandList.map(b => [b.id, b.name]))),
    h('p', { class: 'muted small' }, `آخر ${events.length} حركة. بيشوفه المالك ومدير النظام بس.`),
    h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['الوقت', 'مين', 'النوع', 'عمل إيه', 'البراند'].map(x => h('th', {}, x)))), tbody)));
}

// التجريبي بيعرض الخانة دايمًا؛ في المنصة بتظهر لما الدخول بالموبايل يتفعّل
// كلمة مرور سهلة تتكتب (من غير حروف بتتلخبط زي l و1 وO و0)
const newPass = () => [...crypto.getRandomValues(new Uint32Array(10))].map(n => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
const siteFor = m => needsAltSite(m.phone) && ALT_SITE ? ALT_SITE : location.origin + location.pathname;
const phoneOn = store => PHONE_LOGIN || store.mode === 'demo';
const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);

// المساعد الذكي: المفاتيح (بتتحفظ على السيرفر ومابترجعش)، المحرك الافتراضي، تعليمات الإدارة، واستهلاك الشهر.
// Gemini للخفيف (الخطة المجانية)، وClaude للتقيل (التحليل والتوزيع).
async function aiSettings({ store }) {
  const info = h('div', { class: 'muted small' }, 'بيحمّل…');
  const gKey = h('input', { type: 'password', placeholder: 'مفتاح Gemini (AIza… أو AQ.…)', autocomplete: 'new-password', name: 'mahal-gemini-key' });
  const gModel = h('input', { placeholder: 'gemini-3.8-flash' });
  const cKey = h('input', { type: 'password', placeholder: 'مفتاح Claude (sk-ant-…)', autocomplete: 'new-password', name: 'mahal-claude-key' });
  const cModel = h('input', { placeholder: 'claude-opus-5-5' });
  const bProv = h('select', {}, h('option', { value: '' }, '— من غير مزوّد احتياطي —'), h('option', { value: 'groq' }, 'Groq (مجاني)'), h('option', { value: 'openrouter' }, 'OpenRouter'), h('option', { value: 'openai' }, 'OpenAI (بالاستهلاك)'));
  const bKey = h('input', { type: 'password', placeholder: 'مفتاح المزوّد (Groq بيبدأ بـ gsk_)', autocomplete: 'new-password', name: 'mahal-backup-key' });
  const bModel = h('input', { placeholder: 'openai/gpt-oss-120b' });
  const sKey = h('input', { type: 'password', placeholder: 'مفتاح بحث الويب (tvly-…)', autocomplete: 'new-password', name: 'mahal-search-key' });
  let providers = {}, hadBackup = false;
  bProv.addEventListener('change', () => { bModel.placeholder = providers[bProv.value]?.model || ''; });
  const engine = h('select', {}, h('option', { value: 'gemini' }, '🛟 Groq ثم ⚡ Gemini للخفيف و🧠 Claude للتقيل (الموصى بيه)'), h('option', { value: 'claude' }, '🧠 Claude لكل حاجة'));
  const rules = h('textarea', { rows: 8, maxlength: 6000, placeholder: 'مثال:\n- رد باختصار وفي نقط.\n- أولوية الفريق النهارده: الطلبات المتأخرة في الشحن.\n- أي مهمة للتجهيز لازم ميعادها نفس اليوم.\n- ماتوزعش شغل على حد في إجازة (فلان من 1 لـ 5).' });
  const msg = h('span', { class: 'small' });
  const pill = (ok, l) => h('span', { class: 'pill ' + (ok ? 'green' : 'gray') }, ok ? l + ' متفعّل' : l + ': مستني المفتاح');
  const show = r => {
    gModel.placeholder = r.gemini.model; cModel.placeholder = r.claude.model; engine.value = r.defaultEngine;
    providers = r.providers || {}; hadBackup = !!r.backup?.provider; bProv.value = r.backup?.provider || ''; bModel.placeholder = r.backup?.model || providers[bProv.value]?.model || '';
    if (document.activeElement !== rules) rules.value = r.rules || '';
    // تقريب Claude بسعر Opus 5.5 (4$ دخل / 20$ خرج لكل مليون توكن). Gemini على الخطة المجانية = 0
    const usd = (r.usage.input * 4 + r.usage.output * 20) / 1e6;
    const bl = providers[r.backup?.provider]?.label;
    info.replaceChildren(h('div', { class: 'chips' }, pill(r.gemini.hasKey, '⚡ Gemini'), ...(bl ? [pill(r.backup.hasKey, '🛟 ' + bl)] : []), pill(r.claude.hasKey, '🧠 Claude'), ...(r.search?.hasKey ? [pill(true, '🔎 بحث الويب')] : [])),
      h('div', { style: 'margin-top:6px' }, `الشهر ده: Gemini ${r.usage.gTurns} رسالة (مجاني)${r.usage.bTurns ? ` · الاحتياطي ${r.usage.bTurns}` : ''} · Claude ${r.usage.turns} رسالة ≈ ${usd.toFixed(2)}$`));
  };
  store.call('assistantKey', { status: true }).then(show).catch(e => info.replaceChildren('⚠️ ' + e.message));
  // كروم ساعات بيملا خانات المفاتيح بباسورد محفوظ: لو الشكل مش شكل مفتاح، بنفضّيها وبنقول
  const looks = { gemini: v => /^(AIza|AQ\.)/.test(v), claude: v => v.startsWith('sk-ant-'), backup: v => /^(gsk_|sk-)/.test(v), search: v => v.startsWith('tvly-') };
  const save = (btn, data) => async () => {
    const odd = [[gKey, 'gemini', 'Gemini'], [cKey, 'claude', 'Claude'], [bKey, 'backup', 'المزوّد الاحتياطي'], [sKey, 'search', 'بحث الويب']].filter(([el, k]) => el.value.trim() && !looks[k](el.value.trim()));
    if (odd.length) { odd.forEach(([el]) => (el.value = '')); msg.textContent = ' ⚠️ فضّيت خانة ' + odd.map(x => x[2]).join(' و') + ' لأن اللي فيها مش شكل مفتاح (غالبًا المتصفح ملاها لوحده). اضغط احفظ تاني.'; return; }
    btn.disabled = true; msg.textContent = ' بيحفظ…';
    try { show(await store.call('assistantKey', data())); [gKey, gModel, cKey, cModel, bKey, bModel, sKey].forEach(x => (x.value = '')); msg.textContent = ' ✓ اتحفظ'; }
    catch (e) { msg.textContent = ' ⚠️ ' + e.message; }
    btn.disabled = false;
  };
  const b1 = h('button', { class: 'primary' }, 'احفظ المفاتيح والمحرك');
  b1.addEventListener('click', save(b1, () => ({ geminiKey: gKey.value.trim(), geminiModel: gModel.value.trim(), claudeKey: cKey.value.trim(), claudeModel: cModel.value.trim(), defaultEngine: engine.value,
    backupProvider: bProv.value || (hadBackup ? 'none' : ''), backupKey: bKey.value.trim(), backupModel: bModel.value.trim(), searchKey: sKey.value.trim() })));
  const b2 = h('button', { class: 'primary' }, 'احفظ التعليمات');
  b2.addEventListener('click', save(b2, () => ({ rules: rules.value })));
  return h('div', { class: 'grid' },
    card('🤖 المساعد الذكي',
      h('p', { class: 'muted small' }, 'بيظهر للمالك ومدير النظام ومدير البراند (👑 في «الفريق») ومدير أي قسم. بيشوف البيانات اللي في صلاحية اللي بيكلمه بس، وأي مهمة أو تنبيه بيستنى تأكيده.'),
      info,
      h('div', { class: 'form', style: 'margin-top:12px' },
        h('label', { class: 'small' }, 'إزاي يختار'), engine,
        h('b', { class: 'small' }, '⚡ Gemini (الخفيف، مجاني)'),
        h('p', { class: 'muted small' }, 'المفتاح من aistudio.google.com ← Get API key. الخطة المجانية ليها حد يومي للرسايل (بيتجدد كل يوم)، ولما يخلص المساعد بيكمّل على Claude لوحده لو مفتاحه موجود. على الخطة المجانية جوجل ممكن تستخدم الأسئلة والردود في تحسين خدماتها ومراجعين عندها ممكن يقروها، فماتحطش فيها بيانات حساسة.'),
        gKey, gModel,
        h('b', { class: 'small' }, '🧠 Claude (التقيل: التحليل والتوزيع والخطط)'),
        h('p', { class: 'muted small' }, 'المفتاح من console.anthropic.com ← API Keys، وتقدر تحط حد أقصى للصرف في الشهر من هناك. بيتستخدم لما تعلّم «تقيل» في الشات، أو الطلب فيه توزيع أو تحليل أو خطة، أو لما Gemini يقف.'),
        cKey, cModel,
        h('b', { class: 'small' }, '🛟 Groq (الأساسي للخفيف)'),
        h('p', { class: 'muted small' }, 'لو متحط، الأسئلة الخفيفة بتروحله الأول، ولو وقع بيكمّل على Gemini وبعده Claude. Groq مجاني: المفتاح من console.groq.com ← API Keys (حوالي 1000 رسالة في اليوم). الأسئلة والبيانات اللي بيقراها المساعد بتروح للمزوّد ده كمان.'),
        bProv, bKey, bModel,
        h('b', { class: 'small' }, '🔎 بحث الويب (اختياري، مجاني)'),
        h('p', { class: 'muted small' }, 'بيلاقي فيديوهات تيك توك وسناب لاقتراحات الاستوديو. شغال من غير مفتاح على قد الاستخدام الخفيف، ولو ظهر إن الحد خلص حط مفتاح مجاني من tavily.com (1000 بحث في الشهر من غير بطاقة).'),
        sKey,
        h('div', {}, b1, msg))),
    card('📝 تعليمات المساعد',
      h('p', { class: 'muted small' }, 'دي «التربية»: أسلوب الرد، أولويات الفريق، قواعد التوزيع، أي حاجة عايزه يمشي عليها دايمًا. بيلتزم بيها مع Gemini وClaude، ومش بتفتح له صلاحيات زيادة.'),
      h('div', { class: 'form' }, rules, h('div', {}, b2))));
}
