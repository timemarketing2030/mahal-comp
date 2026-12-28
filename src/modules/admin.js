// الإدارة: البراندات (الهوية، القنوات، الأقسام) والفريق والموصّلات. كله إعدادات من غير كود.
import { h, card, empty, applyTheme, brandMark, brandLogo, brandLogoUrl, LOGO_CHOICES } from '../core/ui.js';
import { uiAlert, uiConfirm, uiCopy, uiError, uiPrompt } from '../core/dialog.js';
import { CONNECTORS, CONNECTOR_KINDS, CAPABILITY_LABELS, CONNECT_FIELDS, brandHas } from '../connectors/index.js';
import { studioNative } from '../core/remote.js';
import { MODULES, modLabel, ROLE_LABELS, ROLE_HELP, BRAND_MANAGER_HELP, SECRETARY_HELP } from './index.js';
import { SECRETARY_OPTS } from '../core/permissions.js';
import { modulesFor } from '../core/permissions.js';
import { sessionsView, isOnline, dur, byPersonDay } from './sessions-view.js';
import { adsConnectView } from './ads-connect.js';
import { socialConnectView } from './social-connect.js';
import { socialAccountsView } from './social-accounts.js';
import { googleConnectView } from './google-connect.js';
import { callsConnectView } from './calls-connect.js';
import { fulfillmentLink } from './admin-fulfillment-link.js';
import { storeReportsLink } from './admin-store-reports.js';
import { routinesView } from './todo-admin.js';
import { planRulesView } from './plan-rules.js';
import { taskRulesView } from './task-rules.js';
import { guideBox, guidesPage } from '../connectors/guides.js';
import { RULE_GROUPS, RULE_DEFAULTS } from '../core/rules.js';
import { ALT_SITE, PHONE_LOGIN } from '../core/config.js';
import { isPhoneMember, localPhone, needsAltSite, normalizePhone, PHONE_HINT } from '../core/phone-model.js';

// الحالة بتفضل لحد ما الصفحة تتقفل: القسم المفتوح، تاب البراند، العضو المفتوح.
const ui = { sec: 'team', btab: 'identity', member: null, q: '' };

// القايمة الجانبية: الشركة (الناس والربط والمتابعة) منفصلة عن إعدادات كل براند.
// قاعدة الترتيب: اللي يخص الشركة كلها هنا مرة واحدة، واللي يخص براند واحد جوه صفحة البراند، واللي يخص شخص واحد في كارته.
const NAV = [
  ['الفريق', [['team', '👥', 'الأعضاء'], ['sessions', '🟢', 'الحضور والجلسات']]],
  ['البراندات', 'brands'],
  ['قواعد الشغل العامة', [['routines', '✅', 'قوايم الشغل'], ['taskrules', '📅', 'مواعيد المهام'], ['planrules', '⏰', 'قواعد خطة المحتوى']]],
  ['الربط (لكل البراندات)', [['ads', '📊', 'الإعلانات'], ['social', '📱', 'السوشيال'], ['google', '🔎', 'جوجل (سيرش كونسول وأناليتكس)'], ['calls', '📞', 'المكالمات'], ['ai', '🤖', 'المساعد الذكي']]],
  ['المتابعة', [['log', '📜', 'سجل النشاط'], ['backup', '🗂️', 'الباك أب']]],
];
const BRAND_TABS = [['identity', 'الهوية واللوجو'], ['channels', 'القنوات والربط'], ['modules', 'الأقسام وقواعدها'], ['team', 'فريق البراند'], ['files', 'الملفات'], ['more', 'متقدم']];
// لينكات قديمة لصفحات اتدمجت (عشان أي زرار أو بحث قديم يفتح المكان الجديد)
const MOVED = { perms: ['B', 'team'], boards: ['team'], guides: ['B', 'channels'] };
// البحث: كل إعداد وهو فين. «B» = صفحة البراند المفتوح.
const SEARCH = [
  ['إضافة عضو جديد', 'team'], ['الجنسية / اللهجة السعودية', 'team'], ['مدير نظام كامل', 'team'], ['شيل عضو من الفريق', 'team'], ['أدوار العضو في كل براند', 'team'],
  ['شوف بعينه / افتح لوحته', 'team'], ['حضور كل واحد الأسبوع ده', 'team'], ['رسالة الدخول للعضو الجديد', 'team'],
  ['مدير البراند 👑', 'B', 'team'], ['جدول أدوار الأقسام (مبيعات، محتوى، تجهيز…)', 'B', 'team'], ['اقتراح فريق لبراند جديد', 'B', 'team'], ['كل دور بيشوف إيه', 'B', 'team'],
  ['قايمة النهارده / تودو ليست كل دور', 'routines'],
  ['مواعيد المهام (ميعاد تلقائي، يوم الأجازة، التذكير)', 'taskrules'],
  ['مواعيد خطة المحتوى (يوم الخطة، الدفعات، التصوير، التذكير)', 'planrules'],
  ['ربط ميتا وجوجل وتيك توك وسناب', 'ads'], ['حسابات الإعلانات لكل براند', 'ads'], ['دليل ربط الإعلانات', 'ads'],
  ['ربط OneUp / النشر والجدولة على السوشيال', 'social'], ['حسابات السوشيال لكل براند', 'social'], ['ربط فيسبوك وإنستجرام ويوتيوب وتيك توك', 'social'],
  ['ربط سيرش كونسول / جوجل أناليتكس', 'google'], ['السيو: بحث جوجل والزيارات لكل براند', 'google'],
  ['ربط المكالمات (LiveKit)', 'calls'], ['نتايج تجربة اتصال المكالمات', 'calls'],
  ['مفتاح Gemini', 'ai'], ['مفتاح Claude', 'ai'], ['تعليمات المساعد', 'ai'], ['استهلاك المساعد', 'ai'],
  ['الحضور ومين فاتح دلوقتي', 'sessions'], ['سجل النشاط', 'log'], ['الباك أب / النسخة الاحتياطية في الشيت', 'backup'],
  ['براند جديد / قالب جاهز / الأرشيف', 'newbrand'],
  ['الاسم والوصف والعملة', 'B', 'identity'], ['الألوان واللوجو والرمز', 'B', 'identity'],
  ['ربط سلة / ووكومرس / نون / أمازون / تيك توك شوب', 'B', 'channels'], ['الدفع والشحن (ميسّر، تابي، أوتو)', 'B', 'channels'], ['اسحب الطلبات دلوقتي', 'B', 'channels'],
  ['دليل الربط / المنصات المدعومة', 'B', 'channels'],
  ['تفعيل الأقسام', 'B', 'modules'], ['شيت التسعير / تكلفة المنتجات', 'B', 'modules'], ['مساعد خدمة العملاء', 'B', 'modules'], ['نسخة الإعلانات الاحتياطية', 'B', 'modules'],
  ['قواعد الشغل (الشحن، التجهيز)', 'B', 'modules'], ['حد الكوبونات لكل موظف', 'B', 'modules'],
  ['فولدر الدرايف', 'B', 'files'], ['أرشفة البراند', 'B', 'more'],
];

export async function render(ctx) {
  const q = new URLSearchParams(location.search);
  if (q.get('ads')) ui.sec = 'ads';
  if (q.get('soc')) ui.sec = 'social';
  if (q.get('wp')) ui.sec = 'google';
  if (location.hash.startsWith('#/all/admin/planrules')) { ui.sec = 'planrules'; history.replaceState(null, '', location.pathname + location.search + '#/all/admin'); }
  // الإدارة مركزية (من غير براند في اللينك)، فالبراند اللي اتربط راجع في b
  const linked = q.get('b') || ctx.brand?.id;
  if ((q.get('ch') || q.get('reports')) && linked) { ui.sec = 'brand:' + linked; ui.btab = 'channels'; }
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
  let brandList = [];
  const go = (sec, btab) => { ui.sec = sec; if (btab) ui.btab = btab; ui.q = ''; search.value = ''; results.hidden = true; draw(); };
  const search = h('input', { type: 'search', class: 'adm-search', placeholder: 'دوّر على أي إعداد… مثلًا: جنسية، Gemini، سلة، كوبون', 'aria-label': 'دوّر في الإعدادات',
    oninput: e => {
      const t = e.target.value.trim();
      const cur = ui.sec.startsWith('brand:') ? ui.sec : brandList[0] && 'brand:' + brandList[0].id;
      const bName = cur && brandList.find(b => 'brand:' + b.id === cur)?.name;
      const hits = t ? SEARCH.filter(([l]) => l.includes(t)).filter(([, s]) => s !== 'B' || cur).slice(0, 8) : [];
      results.hidden = !hits.length;
      results.replaceChildren(...hits.map(([l, s, bt]) => h('button', { onclick: () => go(s === 'B' ? cur : s, bt) },
        h('b', {}, l), h('small', { class: 'muted' }, s === 'B' ? `${bName} ← ${BRAND_TABS.find(x => x[0] === bt)[1]}` : labelOf(s)))));
    } });
  const labelOf = s => NAV.flatMap(([, it]) => Array.isArray(it) ? it : []).find(x => x[0] === s)?.[2] || (s === 'newbrand' ? 'البراندات ← براند جديد' : '');

  async function draw() {
    brandList = (await ctx.store.brands()).filter(b => !b.archived);
    if (MOVED[ui.sec]) { const [to, bt] = MOVED[ui.sec]; ui.sec = to === 'B' ? (brandList[0] ? 'brand:' + brandList[0].id : 'newbrand') : to; if (bt) ui.btab = bt; }
    if (ui.btab === 'rules') ui.btab = 'modules';
    if (ui.sec.startsWith('brand:') && !brandList.some(b => 'brand:' + b.id === ui.sec)) ui.sec = 'newbrand';
    const btn = (sec, icon, label) => h('button', { class: ui.sec === sec ? 'on' : '', onclick: () => go(sec) }, h('span', { class: 'ic' }, icon), label);
    nav.replaceChildren(...NAV.flatMap(([title, items]) => [h('div', { class: 'adm-group' }, title),
      ...(items === 'brands'
        ? [...brandList.map(b => btn('brand:' + b.id, brandLogo(b, 20), b.name)), btn('newbrand', '＋', 'براند جديد')]
        : items.map(([s, i, l]) => btn(s, i, l)))]));
    main.replaceChildren(h('div', { class: 'loading' }, 'بيحمّل…'));
    const views = { team, routines: routinesView, planrules: planRulesView, taskrules: taskRulesView, sessions: sessionsView, log, ads: adsConnectView, social, google: googleConnectView, calls: callsConnectView, ai: aiSettings, newbrand: brands, backup: backupView };
    main.replaceChildren(ui.sec.startsWith('brand:')
      ? brandEditor(brandList.find(b => 'brand:' + b.id === ui.sec), ctx.store, ctx.refresh, draw, go)
      : await views[ui.sec](ctx, draw, go));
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

// جزء بيتحمّل بعد ما الصفحة تظهر (بيانات من السيرفر)
const lazy = fn => { const box = h('div', {}, h('div', { class: 'loading' }, 'بيحمّل…')); Promise.resolve().then(fn).then(x => box.replaceChildren(x)).catch(e => box.replaceChildren(empty('⚠️ ' + e.message))); return box; };
const brandModules = MODULES.filter(m => m.scope === 'brand' && !m.always && !m.follows);
export const CHANNEL_STATUS = { pending: 'مش متوصلة', live: 'متوصلة', error: 'الربط فيه مشكلة', off: 'موقوفة' };
const STATUS_PILL = { pending: 'gray', live: 'green', error: 'red', off: 'gray' };
// فريق تطبيق المبيعات بييجي من هنا: أي تغيير في أدوار المبيعات بيتنقل للتطبيق (لو البراند وافق إن المنصة هي الأساس)
const syncSales = (store, brand) => import('./sales/team-sync.js').then(x => x.syncSalesTeam(store, brand)).then(r => {
  if (r && !r.ok && r.problems) uiError(r.problems.join('\n'), { title: 'فريق المبيعات ناقص' });
}).catch(e => console.warn('sales sync', e));
// فريق استوديو المحتوى بييجي من هنا برضو: الدور والتخصص بيتنقلوا لصفوف الاستوديو على السيرفر
const syncStudio = (store, brand) => studioNative(brand) && brand.modules?.content?.enabled ? store.call('studio', { brandId: brand.id, action: 'teamSync' }).catch(e => console.warn('studio sync', e)) : Promise.resolve();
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
export const AD_TYPE = { meta_ads: 'meta', google_ads: 'google', tiktok_ads: 'tiktok', snap_ads: 'snap' };
// القنوات اللي السيرفر بيسحب منها (طلبات، أو حركات دفع وشحن للحسابات)
const SYNCABLE = ['woocommerce', 'salla', 'trendyol', 'noon', 'amazon', 'tiktok_shop', 'moyasar', 'tabby', 'oto'];
// رسالة الرجوع من صفحة موافقة منصة بيع (?ch=ok|err)
function channelReturnNotice() {
  const q = new URLSearchParams(location.search);
  if (!q.get('ch')) return null;
  const ok = q.get('ch') === 'ok';
  history.replaceState(null, '', location.pathname + location.hash);
  return h('p', { class: ok ? 'small ok' : 'small err' }, ok ? `✅ اتربطت (${q.get('n') || ''}). الطلبات هتتسحب في أول دورة (كل ربع ساعة) أو دوس «اسحب دلوقتي».` : `⚠️ الربط ماكملش: ${q.get('m') || ''}`);
}
const statusOf = ch => (ch.status === 'on' ? 'live' : CHANNEL_STATUS[ch.status] ? ch.status : 'pending');

// كل براند منفصل: القايمة فيها البراندات، وبتفتح براند واحد بس تعدّله.
// براند جديد (فاضي أو من قالب) + البراندات المؤرشفة. البراندات الشغالة نفسها في القايمة الجانبية.
async function brands({ store, refresh }, redraw) {
  const list = await store.brands();
  const archived = list.filter(b => b.archived);
  const { SEED } = await import('../demo/seed.js');
  const left = SEED.brands.filter(t => !list.some(b => b.id === t.id));
  const open = async id => { ui.sec = 'brand:' + id; ui.btab = 'identity'; await redraw(); refresh(); };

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
  return h('div', {},
    card('براند جديد',
      h('p', { class: 'muted small' }, 'بعد ما تضيفه بيفتحلك صفحته، تكمّل منها الهوية والقنوات والأقسام.'),
      h('div', { class: 'chips' },
        h('button', { class: 'primary', onclick: addBlank }, '+ براند جديد فاضي'),
        left.map(t => h('button', { onclick: () => addTemplate(t) }, `${t.identity.logo} ${t.name} (قالب جاهز)`)))),
    archived.length ? card('البراندات المؤرشفة', h('ul', { class: 'list' }, archived.map(b => h('li', {}, h('span', {}, brandLogo(b, 20), ' ', b.name), h('button', {
      class: 'link', onclick: async () => { delete b.archived; await store.saveBrand({ ...b, archived: false }, `رجّع البراند ${b.name} من الأرشيف`); await open(b.id); },
    }, 'استرجاع'))))) : null);
}

function brandEditor(b, store, refresh, redraw, go) {
  b.identity ||= {}; b.channels ||= []; b.modules ||= {};
  // حفظ هادي للتفاصيل، وحفظ مع تحديث القايمة للي بيغيّر شكل المنصة (الاسم، الرمز، الأقسام).
  const save = async (full, what) => { await store.saveBrand(b, what && `${b.name}: ${what}`); if (full) { await redraw(); refresh(); } };

  const identity = h('div', { class: 'row' },
    field('الاسم', h('input', { value: b.name, onchange: e => { b.name = e.target.value.trim() || b.name; save(true, 'غيّر الاسم'); } })),
    field('وصف قصير', h('input', { value: b.tagline || '', placeholder: 'مثلاً: أحذية وشنط رجالي', onchange: e => { b.tagline = e.target.value; save(false, 'غيّر الوصف'); } })),

    field('اللون الأساسي', h('input', { type: 'color', value: b.identity.primary || '#2b2f36', oninput: e => applyTheme({ identity: { ...b.identity, primary: e.target.value } }), onchange: e => { b.identity.primary = e.target.value; save(true, 'غيّر اللون الأساسي'); } })),
    field('لون التمييز', h('input', { type: 'color', value: b.identity.accent || '#c9a227', oninput: e => applyTheme({ identity: { ...b.identity, accent: e.target.value } }), onchange: e => { b.identity.accent = e.target.value; save(true, 'غيّر لون التمييز'); } })),
    field('العملة', h('select', { onchange: e => { b.currency = e.target.value; save(false, 'غيّر العملة لـ ' + b.currency); } },
      ['SAR', 'AED', 'KWD', 'QAR', 'BHD', 'OMR', 'EGP', 'USD'].map(c => h('option', { value: c, selected: (b.currency || 'SAR') === c }, c)))),
  );

  const pick = h('div', { class: 'logo-pick' },
    LOGO_CHOICES.map(x => h('button', { type: 'button', class: b.identity.logo === x ? 'on' : '', onclick: () => { b.identity.logo = x; save(true, 'غيّر الرمز'); } }, x)),
    h('input', { value: b.identity.logo || '', size: 3, title: 'أو اكتب/الصق أي رمز', placeholder: brandMark(b), onchange: e => { b.identity.logo = e.target.value.trim(); save(true, 'غيّر الرمز'); } }));

  // قنوات الإعلانات حالتها الحقيقية من «ربط الإعلانات» (حسابات البراند اللي اتسحبت)، مش من الكارت
  let adsP = null;
  const adState = ch => {
    adsP ||= store.call('adPlatforms', {}).then(r => r.platforms || []).catch(() => null);
    return adsP.then(list => {
      if (!list) return null;
      const mine = p => (p?.accounts || []).filter(a => a.brandId === b.id && !a.off && a.lastSync);
      if (ch.type === 'ads_sheet') {
        const live = list.filter(p => p.ready && mine(p).length);
        const left = list.filter(p => p.ready && !mine(p).length).map(p => p.name);
        return live.length && !left.length ? { st: 'off', text: 'مش محتاجه: كل منصات الإعلانات متربطة والصرف بييجي لوحده', note: '' }
          : { st: 'live', text: left.length ? 'للمنصات اللي مش متربطة بس: ' + left.join('، ') : '', note: '' };
      }
      const p = list.find(x => x.id === AD_TYPE[ch.type]);
      const acc = mine(p);
      if (acc.length) return { st: 'live', text: `${acc.length} حساب إعلاني للبراند · آخر سحب ${new Date(acc.map(a => a.lastSync).sort().pop()).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })}` };
      if (p?.status === 'live') return { st: 'pending', text: 'المنصة متربطة بس مفيش حساب متحدد للبراند ده (حدده من «ربط الإعلانات»)' };
      return { st: 'pending', text: '' };
    });
  };
  const adRow = (ch, i, c) => {
    const pill = h('span', { class: 'pill' }, '…');
    const note = h('small', { class: 'muted' }, '');
    adState(ch).then(r => {
      const st = r?.st || statusOf(ch);
      pill.className = 'pill ' + STATUS_PILL[st]; pill.textContent = ch.type === 'ads_sheet' && st === 'off' ? 'مش محتاجه' : CHANNEL_STATUS[st];
      note.textContent = r?.text || '';
    });
    return h('li', { class: 'channel' },
      h('div', { class: 'channel-head' },
        h('span', {}, c?.icon || '🔌', ' ', h('b', {}, c?.name || ch.type), ' ', pill),
        h('span', { class: 'chips' },
          ch.type !== 'ads_sheet' ? h('button', { onclick: () => go('ads') }, 'حسابات الإعلانات ←') : null,
          h('button', { class: 'x', title: 'شيل القناة', onclick: async () => { if (await uiConfirm(`تشيل ${c?.name || ch.type} من ${b.name}؟`, { ok: 'شيل القناة', danger: true })) { b.channels.splice(i, 1); save(true, `شال قناة ${c?.name || ch.type}`); } } }, '×'))),
      note);
  };
  // مسؤول قناة البيع (زي أمازون/نون): بيظهرله طلباتها ومنتجاتها اللي لسه مااترفعتش في «صفحتي»، ومنتجات منصته جوه «المنصات»
  const teamP = store.members().then(ms => ms.filter(m => m.isAdmin || m.isOwner || m.brands?.[b.id])).catch(() => []);
  const ownerSel = ch => {
    const sel = h('select', { title: 'مسؤول القناة', onchange: e => { ch.owner = e.target.value || null; save(false, `مسؤول ${CONNECTORS[ch.type]?.name || ch.type}: ${e.target.selectedOptions[0]?.textContent || 'محدش'}`); } },
      h('option', { value: '' }, '👤 مسؤولها: محدش'));
    teamP.then(ms => sel.append(...ms.map(m => h('option', { value: m.email, selected: String(ch.owner || '').toLowerCase() === m.email.toLowerCase() }, '👤 ' + (m.name || m.email)))));
    return sel;
  };
  const channelRow = (ch, i) => {
    const c = CONNECTORS[ch.type];
    if (c?.kind === 'ads') return adRow(ch, i, c);
    const spec = CONNECT_FIELDS[ch.type];
    const st = statusOf(ch);
    const caps = (ch.capabilities || c?.capabilities || []).map(x => CAPABILITY_LABELS[x] || x).join('، ');
    const panel = h('div');
    const openForm = () => {
      const vals = {};
      const msg = h('p', { class: 'small' });
      const go = h('button', { class: 'primary', onclick: async () => {
        const missing = vals.shared ? [] : (spec?.fields || []).filter(f => f.required && !vals[f.id]).map(f => '«' + f.label + '»');
        const bad = vals.shared ? null : (spec?.fields || []).find(f => f.reject && f.reject[String(vals[f.id] || '').toUpperCase()]);
        if (bad) { msg.className = 'small err'; msg.textContent = `⚠️ «${bad.label}»: ${bad.reject[String(vals[bad.id]).toUpperCase()]}.`; return; }
        if (missing.length) { msg.className = 'small err'; msg.textContent = '⚠️ لسه فاضي: ' + missing.join('، ') + '. الكلام الرمادي جوه الخانة مثال بس، لازم تكتب القيمة بإيدك.'; return; }
        go.disabled = true; go.textContent = 'بيجرّب الربط…'; msg.textContent = ''; msg.className = 'small';
        try {
          const r = await store.call('connectChannel', { brandId: b.id, index: i, fields: vals });
          Object.assign(ch, { status: 'live', info: r.info, lastError: null, lastCheck: new Date().toISOString() });
          if (r.sync && !r.sync.error) uiAlert(`✅ اتربطت. اتسحب ${r.sync.count} طلب.`);
          await redraw(); refresh();
        } catch (e) {
          msg.textContent = '⚠️ ' + e.message; msg.className = 'small err'; go.disabled = false; go.textContent = 'جرّب واربط';
          ch.lastError = e.message; const old = panel.closest('li')?.querySelector('.ch-err'); if (old) old.textContent = ' ⚠️ ' + e.message;
        }
      } }, 'جرّب واربط');
      // ووكومرس: ربط بضغطة. ووردبريس بيسألك توافق، ومفاتيح القراية والكتابة بتتبعت للسيرفر لوحدها.
      const oneClick = ch.type === 'woocommerce' ? (() => {
        const site = h('input', { value: /\./.test(ch.label || '') ? ch.label : '', placeholder: 'example.com', dir: 'ltr', size: 24 });
        const m2 = h('p', { class: 'small' });
        const btn = h('button', { class: 'primary', onclick: async () => {
          if (!site.value.trim()) { m2.textContent = '⚠️ اكتب لينك المتجر.'; m2.className = 'small err'; return; }
          btn.disabled = true; btn.textContent = 'بيفتح ووردبريس…';
          try { const r = await store.call('wooAuthStart', { brandId: b.id, index: i, url: site.value.trim() }); location.href = r.url; }
          catch (e) { m2.textContent = '⚠️ ' + e.message; m2.className = 'small err'; btn.disabled = false; btn.textContent = '🔗 اربط بضغطة'; }
        } }, '🔗 اربط بضغطة');
        return h('div', { class: 'shared-key' }, h('div', { class: 'chips' }, site, btn),
          h('p', { class: 'muted small' }, 'هيفتحلك صفحة موافقة في ووردبريس (لازم تكون داخل كأدمن). دوس «Approve» وهترجع هنا والمتجر متربط، من غير ما تنسخ أي مفاتيح.'), m2,
          h('p', { class: 'muted small' }, 'أو بالمفاتيح يدوي:'));
      })() : null;
      // تيك توك شوب: تطبيق المنصة بيتسجّل مرة واحدة (App key/secret + Service ID)، وبعدين أي براند بيوافق بضغطة
      if (ch.type === 'tiktok_shop') {
        const app = {};
        const appBox = h('div');
        const m3 = h('p', { class: 'small' });
        const btn = h('button', { class: 'primary', onclick: async () => {
          btn.disabled = true; btn.textContent = 'بيفتح تيك توك شوب…'; m3.textContent = '';
          try { const r = await store.call('ttsAuthStart', { brandId: b.id, index: i, ...app }); location.href = r.url; }
          catch (e) { m3.textContent = '⚠️ ' + e.message; m3.className = 'small err'; btn.disabled = false; btn.textContent = '🔗 اربط بضغطة'; }
        } }, '🔗 اربط بضغطة');
        store.call('ttsAppStatus', {}).then(r => appBox.replaceChildren(r.ready
          ? h('p', { class: 'muted small' }, '✅ تطبيق المنصة متسجّل. دوس «اربط بضغطة»، ادخل بحساب صاحب المتجر على تيك توك شوب، ووافق.')
          : h('div', {}, h('p', { class: 'muted small' }, `أول مرة بس: من TikTok Shop Partner Center افتح تطبيق «Mahal Comp» وخلّي Redirect URL هو ${r.redirect}، وانسخ الـ 3 دول:`),
            h('div', { class: 'row' }, [['appKey', 'App key'], ['appSecret', 'App secret'], ['serviceId', 'Service ID']].map(([k, l]) => field(l, h('input', {
              type: 'text', class: k === 'appSecret' ? 'masked' : '', dir: 'ltr', autocomplete: 'one-time-code', 'data-lpignore': 'true', spellcheck: 'false',
              oninput: e => { app[k] = e.target.value.trim(); } }))))))).catch(e => appBox.replaceChildren(h('p', { class: 'small err' }, '⚠️ ' + e.message)));
        panel.replaceChildren(h('div', { class: 'connect-box' },
          h('p', { class: 'muted small' }, spec.help), guideBox(ch.type, true), appBox,
          h('div', { class: 'chips' }, btn, h('button', { class: 'link', onclick: () => panel.replaceChildren() }, 'إلغاء')), m3,
          h('p', { class: 'muted small' }, '🔒 الموافقة بتتعمل في صفحة تيك توك نفسها، والتوكن بيتحفظ على السيرفر بس وبيتجدد لوحده.')));
        return;
      }
      panel.replaceChildren(h('div', { class: 'connect-box' },
        oneClick,
        spec.shared ? h('div', { class: 'shared-key' },
          h('button', { class: 'primary', onclick: () => { for (const k in vals) delete vals[k]; vals.shared = true; go.click(); } }, '🔑 ' + spec.shared.label),
          h('p', { class: 'muted small' }, spec.shared.note),
          h('p', { class: 'muted small' }, 'أو بطريقة تانية:')) : null,
        h('p', { class: 'muted small', dir: 'auto' }, spec.help.replace('{brand}', b.id)),
        guideBox(ch.type, true),
        spec.fields.length ? h('div', { class: 'row' }, spec.fields.map(f => field(f.label, h('input', {
          type: 'text', class: f.secret ? 'masked' : '', name: 'mc_' + f.id + '_' + Math.random().toString(36).slice(2), placeholder: f.placeholder || '', autocomplete: 'one-time-code', 'data-lpignore': 'true', 'data-1p-ignore': 'true', spellcheck: 'false', dir: 'ltr',
          oninput: e => { vals[f.id] = e.target.value.trim(); },
        })))) : null,
        h('div', { class: 'chips' }, go, h('button', { class: 'link', onclick: () => panel.replaceChildren() }, 'إلغاء')),
        msg,
        h('p', { class: 'muted small' }, '🔒 المفاتيح بتتبعت للسيرفر مرة واحدة وبتتحفظ هناك بس. محدش يقدر يشوفها تاني من المنصة، ولا حتى انت.')));
    };
    const info = ch.info ? [ch.info.account, ch.info.orders != null ? `${ch.info.orders} طلب` : null, ch.info.payments != null ? `${ch.info.payments} عملية دفع` : null,
      ch.info.shipments30d != null ? `${ch.info.shipments30d} شحنة آخر 30 يوم` : null, ch.info.carriers?.length ? ch.info.carriers.join('، ') : null,
      ch.info.version ? `نسخة ${ch.info.version}` : null, ch.info.products || null].filter(Boolean).join(' · ') : '';
    const unit = c?.kind === 'payment' ? 'عملية' : c?.kind === 'shipping' ? 'شحنة' : 'طلب';
    return h('li', { class: 'channel' },
      h('div', { class: 'channel-head' },
        h('span', {}, c?.icon || '🔌', ' ', h('b', {}, c?.name || ch.type), ' ',
          h('span', { class: 'pill ' + STATUS_PILL[st] }, CHANNEL_STATUS[st]), ' ',
          h('input', { value: ch.label || '', placeholder: 'اسم الحساب / الدومين', size: 16, onchange: e => { ch.label = e.target.value; save(false, `غيّر اسم قناة ${c?.name || ch.type}`); } }),
          c?.kind === 'sales' ? [' ', ownerSel(ch)] : null),
        h('span', { class: 'chips' },
          spec ? h('button', { class: st === 'live' ? '' : 'primary', onclick: openForm }, st === 'live' ? 'إعادة ربط' : 'ربط') :
            h('small', { class: 'muted' }, 'الربط بالـ API للمنصة دي لسه بيتبني'),
          st === 'live' && SYNCABLE.includes(ch.type) ? h('button', { class: 'link', onclick: async e => {
            e.target.disabled = true; e.target.textContent = 'بيسحب…';
            try { const r = await store.call('syncNow', { brandId: b.id, index: i }); r.error ? uiError(r.error) : uiAlert(`✅ اتسحب ${r.count} ${unit} جديد أو متعدّل.`); await redraw(); }
            catch (err) { uiError(err.message); e.target.disabled = false; e.target.textContent = 'اسحب دلوقتي'; }
          } }, 'اسحب دلوقتي') : null,
          st === 'live' ? h('button', { class: 'link', onclick: async () => {
            if (!await uiConfirm(`تفصل ${c?.name}؟ المفاتيح هتتمسح من السيرفر.`, { ok: 'افصل', danger: true })) return;
            try { await store.call('disconnectChannel', { brandId: b.id, index: i }); ch.status = 'pending'; delete ch.info; await redraw(); refresh(); } catch (e) { uiError(e.message); }
          } }, 'فصل') : null,
          h('button', { class: 'link', title: 'إيقاف مؤقت: القناة ماتتحسبش في البراند', onclick: () => { ch.status = st === 'off' ? (ch.info ? 'live' : 'pending') : 'off'; save(true, `${c?.name || ch.type}: ${ch.status === 'off' ? 'إيقاف' : 'تشغيل'}`); } }, st === 'off' ? 'تشغيل' : 'إيقاف'),
          h('button', { class: 'x', title: 'شيل القناة', onclick: async () => { if (await uiConfirm(`تشيل ${c?.name || ch.type} من ${b.name}؟`, { ok: 'شيل القناة', danger: true })) { b.channels.splice(i, 1); save(true, `شال قناة ${c?.name || ch.type}`); } } }, '×'))),
      h('small', { class: 'muted' }, info || caps),
      ch.lastSync ? h('small', { class: 'muted' }, ` · آخر سحب ${new Date(ch.lastSync).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })} (${ch.lastSyncCount || 0} ${unit})`) : null,
      ch.syncError ? h('small', { class: 'err', style: 'overflow-wrap:anywhere' }, ' ⚠️ ', ch.syncError, ch.syncErrorSince ? ` (من ${new Date(ch.syncErrorSince).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })})` : null) : null,
      ch.lastError ? h('small', { class: 'err ch-err' }, ' ⚠️ ', ch.lastError) : null,
      panel);
  };
  // القنوات متقسمة حسب نوعها (بيع، دفع، شحن، إعلانات…) والترقيم الأصلي محفوظ للسيرفر
  // الإعلانات مش هنا: بتتربط مرة واحدة لكل البراندات من «حسابات الإعلانات» وكل حساب بيتنسب لبراند هناك.
  // هنا سطر واحد بيقول البراند ده ليه إيه، ولينك للصفحة. شيت الصرف اليدوي القديم مابيظهرش خالص.
  const adCh = b.channels.filter(ch => CONNECTORS[ch.type]?.kind === 'ads' && ch.type !== 'ads_sheet');
  const adsLine = h('div', {}, h('h4', {}, CONNECTOR_KINDS.ads || 'الإعلانات'),
    h('p', { class: 'small' }, adCh.length ? adCh.map(ch => `${CONNECTORS[ch.type]?.icon || ''} ${CONNECTORS[ch.type]?.name || ch.type}`).join(' · ') : 'لسه مفيش حساب إعلاني متنسب للبراند ده.',
      ' ', h('button', { class: 'link', onclick: () => go('ads') }, 'ربط الإعلانات وتوزيع الحسابات على البراندات ←')));
  const kindsUsed = Object.entries(CONNECTOR_KINDS).filter(([k]) => k !== 'ads' && b.channels.some(ch => (CONNECTORS[ch.type]?.kind || 'other') === k));
  const others = b.channels.map((ch, i) => [ch, i]).filter(([ch]) => !CONNECTOR_KINDS[CONNECTORS[ch.type]?.kind]);
  const channels = h('div', {}, channelReturnNotice(),
    b.channels.length ? [...kindsUsed.map(([k, l]) => h('div', {}, h('h4', {}, l),
      h('ul', { class: 'list' }, b.channels.map((ch, i) => [ch, i]).filter(([ch]) => CONNECTORS[ch.type]?.kind === k).map(([ch, i]) => channelRow(ch, i))))),
      others.length ? h('ul', { class: 'list' }, others.map(([ch, i]) => channelRow(ch, i))) : null] : h('p', { class: 'muted small' }, 'البراند ده لسه مش على أي منصة.'),
    adsLine,
    h('select', {
      onchange: e => { if (!e.target.value) return; b.channels.push({ type: e.target.value, status: 'pending' }); save(true, `ضاف قناة ${CONNECTORS[e.target.value]?.name || e.target.value}`); },
    }, h('option', { value: '' }, '+ إضافة منصة / قناة'),
      Object.entries(CONNECTOR_KINDS).filter(([k]) => k !== 'ads').map(([k, l]) => h('optgroup', { label: l },
        Object.entries(CONNECTORS).filter(([, c]) => c.kind === k && !c.hidden).map(([id, c]) => h('option', { value: id }, c.name))))),
    // شركات الشحن ظاهرة بزراير (عشان ماتضيعش جوه القايمة): أي شركة مش مضافة للبراند تتضاف بضغطة وبعدين «ربط»
    (() => { const add = Object.entries(CONNECTORS).filter(([id, c]) => c.kind === 'shipping' && !c.hidden && !b.channels.some(ch => ch.type === id));
      return add.length ? h('div', { class: 'chips', style: 'margin-top:8px' }, h('b', { class: 'small' }, '🚚 شركات الشحن: '),
        add.map(([id, c]) => h('button', { class: 'btn small', onclick: () => { b.channels.push({ type: id, status: 'pending' }); save(true, `ضاف قناة ${c.name}`); } }, `+ ${c.icon || ''} ${c.name}`))) : null; })());

  const mods = h('div', { class: 'checks' }, brandModules.map(m => {
    const cfg = b.modules[m.id] || {};
    const noLegacy = m.status === 'legacy' && !cfg.legacyUrl;
    const missing = (m.requires || []).filter(cap => !brandHas(b, cap));
    const note = noLegacy ? 'النظام القديم للقسم ده مش متحط للبراند ده (لينك النظام في إعدادات القسم)، وهيتاح لكل البراندات لما القسم يبقى جوه المنصة'
      : missing.length ? 'محتاج قناة فيها: ' + missing.map(x => CAPABILITY_LABELS[x] || x).join('، ')
      : m.status === 'planned' ? 'قريبًا' : '';
    return h('label', { title: note },
      h('input', { type: 'checkbox', disabled: noLegacy, checked: !!cfg.enabled && !noLegacy, onchange: e => { b.modules[m.id] = { ...cfg, enabled: e.target.checked }; save(true, `${e.target.checked ? 'فعّل' : 'قفل'} قسم ${m.name}`); } }),
      ' ', m.icon, ' ', m.name, note ? h('small', { class: 'muted' }, ' · ', note) : null);
  }));
  // إعدادات كل قسم مفعّل بتتفتح لوحدها تحت القايمة (بدل ما كلها تبقى مفرودة)
  const modConfig = brandModules.filter(m => m.config && b.modules[m.id]?.enabled).map(m => ({ ...m, config: m.config.filter(f => !f.legacy || b.modules[m.id].legacyUrl) })).filter(m => m.config.length).map(m => h('details', { class: 'rules-group' },
    h('summary', {}, `⚙️ إعدادات ${m.icon} ${m.name}`),
    h('div', { class: 'row' }, m.config.map(f => f.type === 'bool'
      ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: b.modules[m.id][f.id] ?? !!f.def,
          onchange: e => { b.modules[m.id][f.id] = e.target.checked; save(true, `${e.target.checked ? 'شغّل' : 'وقّف'} ${f.label}`); } }), ` ${f.label}`)
      : field(f.label, h('input', { value: b.modules[m.id][f.id] || '', dir: f.dir || 'ltr', size: 50,
      onchange: e => { b.modules[m.id][f.id] = e.target.value.trim(); save(true, `غيّر ${f.label}`); } }))))));

  const pages = {
    identity: () => [identity,
      h('h4', {}, 'اللوجو'),
      h('div', { class: 'row', style: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, brandLogo(b, 56),
        h('input', { value: b.identity.logoUrl || '', placeholder: brandLogoUrl(b) ? 'اللوجو الافتراضي شغال — حط رابط صورة تانية لو عايز تغيّره' : 'رابط صورة اللوجو (https://…png)', dir: 'ltr', style: 'flex:1;min-width:220px',
          onchange: e => { const v = e.target.value.trim(); if (v && !/^https:\/\//.test(v)) { e.target.value = b.identity.logoUrl || ''; return uiAlert('الرابط لازم يبدأ بـ https://', { tone: 'warn' }); } b.identity.logoUrl = v; save(true, 'غيّر اللوجو'); } })),
      h('details', {}, h('summary', { class: 'small' }, 'الرمز الاحتياطي (لو صورة اللوجو ماحملتش)'), pick)],
    channels: () => [channels, b.modules?.fulfillment?.enabled ? fulfillmentLink(b, store) : null, b.modules?.ads?.enabled ? storeReportsLink(b, store) : null,
      h('p', { class: 'muted small' }, '«ربط» بيجرّب البيانات على السيرفر، ولو نجحت الحالة بتبقى «متوصلة». «إيقاف» = القناة ماتتحسبش في البراند مؤقتًا.'),
      h('details', { class: 'rules-group' }, h('summary', {}, '📘 دليل الربط وكل المنصات اللي المنصة بتدعمها'), guidesPage(), lazy(connectors))],
    modules: () => [mods, ...modConfig, h('h4', { style: 'margin-top:18px' }, '📏 قواعد الشغل'), rulesBox(b, store, redraw)],
    team: () => [lazy(() => brandTeam(b, store, redraw))],
    files: () => [storageBox(b, redraw, store), h('p', { class: 'small' }, '🗂️ الباك أب بتاع البراند ده وكل البراندات من ', h('button', { class: 'link', onclick: () => go('backup') }, 'المتابعة ← الباك أب'), '.')],
    more: () => [
      h('p', {}, 'المعرّف: ', h('code', {}, b.id), h('small', { class: 'muted' }, ' (ثابت لأنه مربوط بالبيانات واللينكات)')),
      b.extensions?.length ? h('p', { class: 'muted small' }, 'إضافات خاصة بالبراند ده: ', b.extensions.join('، ')) : null,
      h('button', { class: 'link danger', onclick: async () => {
        if (!await uiConfirm(`أرشفة ${b.name}؟ هيختفي من القايمة للكل، وبياناته محفوظة وتقدر ترجّعه.`, { ok: 'أرشف البراند', danger: true })) return;
        b.archived = true; await store.saveBrand(b, `أرشف البراند ${b.name}`); ui.sec = 'newbrand'; await redraw(); refresh();
      } }, 'أرشفة البراند')],
  };
  if (!pages[ui.btab]) ui.btab = 'identity';
  return card([brandLogo(b, 28), ' ', b.name],
    h('div', { class: 'tabs adm-subtabs' }, BRAND_TABS.map(([k, l]) => h('button', { class: k === ui.btab ? 'on' : '', onclick: () => { ui.btab = k; redraw(); } }, l))),
    ...pages[ui.btab]());
}

// ملخص أدوار العضو في سطر: «اسم البراند: 👑 مدير البراند · 📞 المبيعات: مدير»
function rolesLine(m, brandList) {
  if (m.isOwner) return 'المالك: كل البراندات وكل الأقسام';
  if (m.isAdmin) return 'مدير نظام: كل البراندات وكل الأقسام';
  const parts = brandList.map(b => {
    const x = m.brands?.[b.id]; if (!x) return null;
    const mods = Object.entries(x.modules || {}).map(([id, r]) => { const mod = brandModules.find(y => y.id === id); return mod ? `${mod.icon} ${mod.name}: ${ROLE_LABELS[r] || r}` : null; }).filter(Boolean);
    return `${b.name}: ` + [x.manager ? '👑 مدير البراند' : null, x.secretary ? '🏛️ الأمين العام' : null, x.follower ? '👁️ متابع الفريق' : null, ...mods].filter(Boolean).join(' · ');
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

// الأعضاء: سطر لكل عضو، ودوسة على السطر بتفتح كارته (بياناته، أدواره في كل براند، «افتح لوحته»).
// أدوار عضو في براند واحد (جوه كارت العضو في «الفريق»): مدير البراند + دور لكل قسم مفعّل. نفس منطق «فريق البراند».
function memberRoles(m, B, store) {
  const enabled = brandModules.filter(mod => B.modules?.[mod.id]?.enabled);
  const touch = () => { m.brands ||= {}; m.brands[B.id] ||= { modules: {} }; m.brands[B.id].modules ||= {}; return m.brands[B.id]; };
  const tidy = () => { const x = m.brands?.[B.id]; if (x && !x.manager && !x.follower && !x.secretary && !Object.keys(x.modules || {}).length) delete m.brands[B.id]; };
  const cur = id => m.brands?.[B.id]?.modules?.[id] || '';
  const summary = () => {
    const x = m.brands?.[B.id];
    if (!hasRole(m, B)) return 'مالوش دور';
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
    else delete x.manager;
    tidy();
    await store.saveMember(m, `${e.target.checked ? 'خلّى' : 'شال'} ${m.name || m.email} ${e.target.checked ? 'مدير براند' : 'من إدارة براند'} ${B.name}`);
    if (enabled.some(mod => mod.id === 'sales')) syncSales(store, B);
    syncStudio(store, B);
    const fresh = memberRoles(m, B, store); fresh.open = true; box.replaceWith(fresh);
  } }), ' 👑 مدير البراند ', h('small', { class: 'muted' }, '(مدير في كل الأقسام ما عدا الحسابات)'));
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
  const box = h('details', { class: 'mr-brand', open: hasRole(m, B) },
    h('summary', {}, h('b', {}, B.name), ' ', sum),
    mgr, sec, secOpts, fol, focus,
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

async function team({ store, user }, redraw, go) {
  const [members, allBrands, sessions] = await Promise.all([store.members(), store.brands(), recentSessions(store, 30)]);
  const brandList = allBrands.filter(b => !b.archived);
  const last = e => sessions.filter(s => s.email === e).map(s => s.lastSeen).sort().pop();
  const online = e => sessions.some(s => s.email === e && isOnline(s));
  const open = members.find(m => m.email === ui.member);
  const weekAgo = Date.now() - 7 * 864e5;
  const week = byPersonDay(sessions.filter(x => Date.parse(x.lastSeen || x.start || 0) >= weekAgo));
  const daysOf = e => week.filter(r => r.email === e);

  const drawer = m => {
    const self = m.email === user.email;
    const nat = h('select', { onchange: async e => {
      if (e.target.value === 'sa') m.dialect = 'sa'; else delete m.dialect;
      await store.saveMember(m, `غيّر جنسية ${m.name || m.email} لـ ${m.dialect === 'sa' ? 'سعودي' : 'غير سعودي'}`);
    } }, h('option', { value: '' }, 'غير سعودي'), h('option', { value: 'sa', selected: m.dialect === 'sa' }, '🇸🇦 سعودي'));
    return card(null,
      h('div', { class: 'member-head' }, h('b', {}, m.name || m.email), isPhoneMember(m.email) ? null : h('small', { class: 'muted' }, ' ', m.email),
        h('button', { class: 'link', style: 'margin-inline-start:auto', onclick: () => { ui.member = null; redraw(); } }, 'قفل')),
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
          ui.member = v; redraw();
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
      m.isOwner || m.isAdmin ? h('p', { class: 'small' }, rolesLine(m, brandList)) : brandList.map(B => memberRoles(m, B, store)),
      hideModsBox(m, store, self, redraw),
      m.isOwner || self ? null : h('button', { class: 'link danger', onclick: async () => {
        if (!await uiConfirm(`تشيل ${m.name || m.email} من الفريق؟ مش هيقدر يدخل المنصة تاني.`, { ok: 'شيله من الفريق', danger: true })) return;
        await store.deleteMember(m.email); ui.member = null; redraw();
      } }, 'شيل من الفريق'));
  };

  const rows = members.map(m => h('tr', { class: 'adm-row' + (m.email === ui.member ? ' on' : ''), onclick: () => { ui.member = ui.member === m.email ? null : m.email; redraw(); } },
    h('td', {}, h('b', {}, m.name || m.email), ' ', m.isOwner ? h('span', { class: 'pill green' }, 'المالك') : m.isAdmin ? h('span', { class: 'pill blue' }, 'مدير نظام') : null),
    h('td', { class: 'small adm-roles' }, rolesLine(m, brandList)),
    h('td', { class: 'small' }, m.dialect === 'sa' ? '🇸🇦 سعودي' : 'غير سعودي'),
    h('td', { class: 'small' }, online(m.email) ? '🟢 دلوقتي' : ago(last(m.email))),
    h('td', { class: 'small' }, m.email === user.email ? '—' : (n => n ? `${n >= 5 ? '🔥' : '🙂'} ${n} من 7 أيام` : '😴 مادخلش')(daysOf(m.email).length))));
  return h('div', { class: 'star-stack' },
    card(`الأعضاء (${members.length})`,
      h('p', { class: 'muted small' }, 'دوس على أي حد تفتح كارته: بياناته، أدواره في كل براند، و«👁️ افتح لوحته» تشوف المنصة بعينه. جدول أدوار براند كامل في صفحة البراند ← «فريق البراند».'),
      h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['الاسم', 'شغله فين', 'الجنسية', 'آخر ظهور', 'الأسبوع ده'].map(x => h('th', {}, x)))), h('tbody', {}, rows))),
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
    open ? drawer(open) : null);
}

// فريق البراند (جوه صفحة البراند): جدول واحد (الناس × الأقسام المفعّلة). المالك ومدير النظام بيشوفوا كله فمش في الجدول.
// نفس الأدوار بتتعدّل كمان من كارت العضو في «الأعضاء» (لكل براند).
async function brandTeam(B, store, redraw) {
  const [members, allBrands] = await Promise.all([store.members(), store.brands()]);
  const brandList = allBrands.filter(b => !b.archived);
  const staff = members.filter(m => !m.isOwner && !m.isAdmin);
  const enabled = brandModules.filter(mod => B.modules?.[mod.id]?.enabled);
  const touch = m => { m.brands ||= {}; m.brands[B.id] ||= { modules: {} }; m.brands[B.id].modules ||= {}; return m.brands[B.id]; };
  const tidy = m => { const x = m.brands[B.id]; if (!x.manager && !x.follower && !x.secretary && !Object.keys(x.modules || {}).length) delete m.brands[B.id]; };

  // اقتراح: ناس شغالة في براند تاني ومالهمش دور هنا ← نفس أدوارهم في الأقسام المفعّلة هنا
  const cands = staff.filter(m => !m.brands?.[B.id]).map(m => {
    const from = Object.entries(m.brands || {}).find(([id]) => id !== B.id);
    if (!from) return null;
    const roles = Object.fromEntries(Object.entries(from[1].modules || {}).filter(([mod]) => enabled.some(x => x.id === mod)));
    return Object.keys(roles).length ? { m, roles, fromName: brandList.find(x => x.id === from[0])?.name || from[0] } : null;
  }).filter(Boolean);
  const picks = new Set(cands.map(c => c.m.email));
  const suggest = cands.length ? h('details', { class: 'rules-group' }, h('summary', {}, `💡 ${cands.length} من براند تاني ممكن يشتغلوا في ${B.name} بنفس أدوارهم`),
    h('ul', { class: 'list' }, cands.map(c => h('li', {},
      h('label', {}, h('input', { type: 'checkbox', checked: true, onchange: e => e.target.checked ? picks.add(c.m.email) : picks.delete(c.m.email) }), ' ', h('b', {}, c.m.name || c.m.email)),
      h('small', { class: 'muted' }, Object.entries(c.roles).map(([mod, r]) => `${brandModules.find(x => x.id === mod)?.name}: ${ROLE_LABELS[r] || r}`).join('، '), ` (زي ${c.fromName})`)))),
    h('button', { class: 'primary', onclick: async e => {
      e.target.disabled = true;
      for (const c of cands.filter(c => picks.has(c.m.email))) {
        c.m.brands = { ...(c.m.brands || {}), [B.id]: { modules: { ...c.roles } } };
        await store.saveMember(c.m, `ضاف ${c.m.name || c.m.email} لفريق ${B.name} بنفس أدواره في ${c.fromName}`);
      }
      if (enabled.some(mod => mod.id === 'sales')) syncSales(store, B);
      syncStudio(store, B);
      redraw();
    } }, 'ضيفهم')) : null;

  const rows = staff.map(m => h('tr', {},
    h('th', { scope: 'row' }, m.name || m.email),
    h('td', {}, h('input', { type: 'checkbox', checked: !!m.brands?.[B.id]?.manager, 'aria-label': `مدير براند ${B.name}`, title: 'ينزّل مهام ويبعت تنبيهات لكل فريق البراند، والمساعد الذكي بيوريه كل أقسامه',
      onchange: async e => {
        const x = touch(m);
        // مدير البراند = مدير في كل الأقسام المفعّلة ما عدا الحسابات (الحسابات للمالك ومدير النظام والمحاسب)
        if (e.target.checked) { x.manager = true; enabled.filter(mod => mod.id !== 'accounting').forEach(mod => { x.modules[mod.id] = 'manager'; }); }
        else delete x.manager;
        tidy(m);
        await store.saveMember(m, `${e.target.checked ? 'خلّى' : 'شال'} ${m.name || m.email} ${e.target.checked ? 'مدير براند' : 'من إدارة براند'} ${B.name}`);
        if (enabled.some(mod => mod.id === 'sales')) syncSales(store, B);
        syncStudio(store, B);
      } })),
    enabled.map(mod => h('td', {}, h('select', { 'aria-label': `${m.name || m.email}: ${mod.name}`, onchange: async e => {
      const v = e.target.value; const x = touch(m);
      if (v) x.modules[mod.id] = v; else delete x.modules[mod.id]; tidy(m);
      await store.saveMember(m, `${m.name || m.email}: ${mod.name} في ${B.name} ← ${v ? ROLE_LABELS[v] || v : 'مالوش دور'}`);
      if (mod.id === 'sales') syncSales(store, B);
      if (['content', 'ads'].includes(mod.id)) syncStudio(store, B);
    } }, h('option', { value: '' }, '—'), mod.roles.map(r => h('option', { value: r, title: ROLE_HELP[mod.id]?.[r] || '', selected: m.brands?.[B.id]?.modules?.[mod.id] === r }, ROLE_LABELS[r] || r)))))));
  // ملخص كل دور بيشوف إيه، عشان اللي بيوزّع الأدوار (خصوصًا في براند جديد) يفتكر
  const help = h('details', { class: 'rules-group', open: !staff.some(m => m.brands?.[B.id]) },
    h('summary', {}, '📖 كل دور بيشوف إيه'),
    h('p', { class: 'small' }, 'القاعدة: الموظف يشوف شغله وتخصصه بس. الإدارة (مدير القسم في قسمه، مدير البراند، المالك، مدير النظام) تشوف القسم كله. واحد ممكن ياخد أكتر من دور في أقسام مختلفة.'),
    h('p', { class: 'small' }, '👑 ', BRAND_MANAGER_HELP),
    h('p', { class: 'small' }, '🏛️ ', SECRETARY_HELP),
    h('div', { class: 'table-wrap' }, h('table', { class: 'roles' },
      h('thead', {}, h('tr', {}, h('th', {}, 'القسم'), h('th', {}, 'الأدوار'))),
      h('tbody', {}, enabled.map(mod => h('tr', {}, h('th', { scope: 'row' }, mod.icon, ' ', modLabel(B, mod)),
        h('td', { class: 'small' }, mod.roles.map(r => h('div', {}, h('b', {}, ROLE_LABELS[r] || r), ': ', ROLE_HELP[mod.id]?.[r] || '—')))))))));
  return h('div', {},
    help,
    suggest,
    staff.length ? h('div', { class: 'table-wrap' }, h('table', { class: 'roles' },
      h('thead', {}, h('tr', {}, h('th', {}, 'العضو'), h('th', {}, '👑 مدير البراند'), enabled.map(mod => h('th', {}, mod.icon, ' ', modLabel(B, mod))))),
      h('tbody', {}, rows))) : empty('مفيش أعضاء غير المالك ومديرين النظام.'),
    h('p', { class: 'muted small' }, `بيظهر هنا الأقسام المفعّلة في ${B.name} بس. المالك ومدير النظام بيشوفوا كل حاجة فمش في الجدول.`));
}

// «افتح لوحته» (شوف بعينه): بتفتح المنصة بعين العضو. مكانها كارت العضو في «الأعضاء» بس.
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
      brands.filter(b => !b.archived).map(b => line(b.id, b.name, b.storage?.sheet, h('span', { class: 'muted small' }, 'لسه مفيش شيت (إعدادات البراند ← الملفات والباك أب)'))),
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

async function connectors() {
  return h('div', { class: 'grid' }, Object.entries(CONNECTOR_KINDS).map(([k, l]) => card(l,
    h('ul', { class: 'list' }, Object.entries(CONNECTORS).filter(([, c]) => c.kind === k && !c.hidden).map(([, c]) =>
      h('li', {}, h('span', {}, c.icon, ' ', h('b', {}, c.name)),
        h('small', { class: 'muted' }, c.capabilities.map(x => CAPABILITY_LABELS[x] || x).join('، '))))))));
}

// التجريبي بيعرض الخانة دايمًا؛ في المنصة بتظهر لما الدخول بالموبايل يتفعّل
// كلمة مرور سهلة تتكتب (من غير حروف بتتلخبط زي l و1 وO و0)
const newPass = () => [...crypto.getRandomValues(new Uint32Array(10))].map(n => 'abcdefghjkmnpqrstuvwxyz23456789'[n % 31]).join('');
const siteFor = m => needsAltSite(m.phone) && ALT_SITE ? ALT_SITE : location.origin + location.pathname;
const phoneOn = store => PHONE_LOGIN || store.mode === 'demo';
const field = (label, input) => h('label', { class: 'field' }, h('span', {}, label), input);

// فولدر البراند على الدرايف: الملفات (صور، فيديوهات) والباك أب بس. البيانات نفسها على Firebase.
function storageBox(b, redraw, store) {
  const st = b.storage;
  const msg = h('span', { class: 'small' });
  const btn = h('button', { onclick: async () => {
    btn.disabled = true; msg.textContent = ' بيجهّز…';
    try { b.storage = await store.call('provisionBrand', { brandId: b.id }); await redraw(); }
    catch (e) { msg.textContent = ' ⚠️ ' + e.message; btn.disabled = false; }
  } }, st ? 'راجع الفولدرات' : '📁 جهّز فولدر الدرايف وشيت الباك أب');
  const link = (x, t) => x?.url ? h('a', { href: x.url, target: '_blank', rel: 'noopener', class: 'btn' }, t) : null;
  return h('div', {},
    st ? h('div', { class: 'chips' }, link(st.folder, '📁 فولدر البراند'), link(st.products, '🖼️ صور المنتجات'), link(st.content, '🎬 المحتوى'), link(st.sheet, '🗂️ شيت الباك أب'))
      : h('p', { class: 'muted small' }, 'لسه مفيش فولدر للبراند ده على الدرايف.'),
    h('p', { class: 'muted small' }, 'البيانات كلها على المنصة (Firebase). الدرايف للصور والفيديوهات، والشيت نسخة احتياطية بس بتتحدّث كل يوم لوحدها لكل الأقسام (الإدارة ← الباك أب).'),
    st ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.autoShare === true, onchange: async e => {
      const on = e.target.checked; msg.textContent = ' بيحدّث المشاركة…';
      try { await store.call('syncShares', { brandId: b.id, enable: on }); st.autoShare = on; msg.textContent = on ? ' ✓ الفولدرات اتشاركت مع الفريق حسب أدوارهم' : ' ✓ وقفت المشاركة التلقائية'; }
      catch (x) { msg.textContent = ' ⚠️ ' + x.message; e.target.checked = !on; }
    } }), ' شارك الفولدرات تلقائيًا مع إيميلات الفريق حسب أدوارهم (المنتجات ← صور المنتجات، المحتوى ← المحتوى، الباك أب ← المديرين بس)') : null,
    h('div', {}, btn, msg));
}

// قواعد الشغل للبراند (brand.rules): القيمة الحالية + الاختيارات المقترحة. السيرفر بيطبّق اللي عليه «✓ متطبّقة».
// براند مستنده لسه مافيهوش rules بيشتغل بالقيم القديمة لحد أول حفظ هنا.
function rulesBox(b, store, redraw) {
  const saved = Object.keys(b.rules || {}).length > 0;
  const draft = { ...RULE_DEFAULTS, ...(b.rules || {}) };
  const msg = h('span', { class: 'small' });
  const save = async what => {
    b.rules = { ...draft };
    try { await store.saveBrand(b, `${b.name}: قواعد الشغل — ${what}`); msg.textContent = ' ✓ اتحفظ'; msg.className = 'small'; }
    catch (e) { msg.textContent = ' ⚠️ ' + e.message; msg.className = 'small err'; }
  };
  const input = r => {
    if (r.type === 'multi') return h('div', { class: 'checks' }, r.options.map(([v, l]) => h('label', {},
      h('input', { type: 'checkbox', checked: (draft[r.id] || []).includes(v), onchange: e => {
        const set = new Set(draft[r.id] || []); e.target.checked ? set.add(v) : set.delete(v); draft[r.id] = [...set]; save(r.label);
      } }), ' ', l)));
    if (r.type === 'text' || r.type === 'number') return h('input', { type: r.type, value: draft[r.id] ?? '', placeholder: r.placeholder || '', dir: 'auto', size: 40,
      onchange: e => { draft[r.id] = r.type === 'number' ? Number(e.target.value) || 0 : e.target.value.trim(); save(r.label); } });
    return h('select', { onchange: e => { draft[r.id] = e.target.value; save(r.label); } },
      r.options.map(([v, l]) => h('option', { value: v, selected: draft[r.id] === v }, l + (v === r.def ? ' (الافتراضي)' : ''))));
  };
  const groups = RULE_GROUPS.map(g => h('details', { class: 'rules-group' },
    h('summary', {}, g.title),
    g.rules.map(r => h('div', { class: 'field' }, h('span', {}, r.label, r.enforced ? h('small', { class: 'muted' }, ' · ✓ متطبّقة') : h('small', { class: 'muted' }, ' · محفوظة للقسم لما ينتقل')), input(r))),
    g.id === 'sales' ? couponPerEmployee(b, store, draft, save) : null));
  const seedBtn = h('button', { class: 'link', onclick: async () => {
    const { SEED } = await import('../demo/seed.js');
    const preset = SEED.brands.find(x => x.id === b.id)?.rules;
    if (!preset) { msg.textContent = ' مفيش قواعد جاهزة للبراند ده، اختار بنفسك واحفظ.'; return; }
    if (!await uiConfirm(`تطبّق القواعد الجاهزة لـ${b.name}؟`, { ok: 'طبّق القواعد' })) return;
    Object.assign(draft, preset); await save('طبّق القواعد الجاهزة'); await redraw();
  } }, 'طبّق القواعد الجاهزة للبراند');
  seedBtn.hidden = true; import('../demo/seed.js').then(({ SEED }) => { seedBtn.hidden = !SEED.brands.find(x => x.id === b.id)?.rules; }).catch(() => {}); // بيظهر للبراند اللي ليه قواعد جاهزة بس
  return h('div', {},
    saved ? null : h('p', { class: 'small err' }, 'القواعد لسه ماتراجعتش للبراند ده، وشغالة بالافتراضي العام (الأكثر أمانًا). راجع شركات الشحن والتحويل البنكي قبل أول إصدار.'),
    h('p', { class: 'muted small' }, 'مكتوبة بالأدوار مش بالأسماء. أي تغيير بيتحفظ على طول وبيتسجل في سجل النشاط.'),
    groups, h('div', { class: 'chips' }, seedBtn, saved ? null : h('button', { class: 'primary', onclick: () => save('حفظ أول مرة') }, 'احفظ القواعد زي ما هي'), msg));
}

// حد الكوبونات في اليوم لكل موظف مبيعات/خدمة عملاء (فاضي = الحد العام)
function couponPerEmployee(b, store, draft, save) {
  const box = h('div', { class: 'field' }, h('span', {}, 'حد مختلف لموظف معيّن'), h('small', { class: 'muted' }, 'بيحمّل…'));
  store.members().then(ms => {
    const staff = ms.filter(m => !m.isAdmin && !m.isOwner && m.brands?.[b.id]?.modules?.sales && m.brands[b.id].modules.sales !== 'viewer');
    box.replaceChildren(h('span', {}, 'حد مختلف لموظف معيّن (فاضي = الحد العام)'),
      staff.length ? h('div', { class: 'row' }, staff.map(m => h('label', { class: 'field' }, h('span', {}, m.name || m.email),
        h('input', { type: 'number', min: 0, size: 4, value: draft.couponPerDayBy?.[m.email] ?? '', onchange: e => {
          const by = { ...(draft.couponPerDayBy || {}) };
          if (e.target.value === '') delete by[m.email]; else by[m.email] = Number(e.target.value) || 0;
          draft.couponPerDayBy = by; save('حد كوبونات ' + (m.name || m.email));
        } })))) : h('small', { class: 'muted' }, 'مفيش موظفين مبيعات في البراند ده لسه.'));
  }).catch(() => box.replaceChildren(h('small', { class: 'err' }, 'مقدرتش أجيب الفريق.')));
  return box;
}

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
