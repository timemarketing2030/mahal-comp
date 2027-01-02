// البلوجرز والمؤثرين: دليل البلوجرز + كل تعاون من أول التواصل لحد الدفع والنتايج + لوحة الشهر + باك أب للشيت.
// الصلاحيات بالأدوار: مشاهد يشوف · منسق يضيف ويعدّل (من غير الدفع) · مدير القسم كل حاجة (الدفع والمسح والاستيراد).
// بيظهر تاب جوه استوديو المحتوى (parent: 'content'). البيانات تحت brands/<b>/m/influencers/… (شوف model.js).
// السيرفر (functions/src/influencers.js) بعد كل حفظ ومرة كل يوم: بيحسب مبيعات أكواد الخصم من الطلبات، وبينزّل التعاون المدفوع
// في الحسابات كمصروف تسويق، وبياخد باك أب لشيت «باك أب - <البراند>» لو فيه تغيير.
import { h, card, empty, money } from '../../core/ui.js';
import { uiConfirm, uiForm } from '../../core/dialog.js';
import { openScripts } from './scripts.js';
import { undoToast } from '../../core/undo.js';
import * as M from './model.js';
import { libraryTab, uploadBox, mediaCard } from './library.js';

const ui = { tab: 'dash', q: '', status: '', region: '', city: '', plat: '', tier: '', minF: '', minEng: '', minViews: '', strength: '', success: '', prod: '', sort: 'name', moreOpen: false, sel: new Set(), stage: '', edit: null, ym: null, rec: { product: '', region: '', budget: '' } };
const riyadh = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
const ymLabel = ym => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' }).format(new Date(ym + '-15T12:00:00Z'));
const shiftYm = (ym, d) => { const [y, m] = ym.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + d, 15)); return t.toISOString().slice(0, 7); };
const fmtN = v => v ? new Intl.NumberFormat('ar-EG-u-nu-latn', { notation: v >= 1e4 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(v) : '—';
const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const stars = v => v ? '★'.repeat(Math.round(v)) + '☆'.repeat(5 - Math.round(v)) : '—';
const safeUrl = u => /^https?:\/\//i.test(String(u || '')) ? u : null;
const waLink = p => { const d = M.phoneKey(p); return d ? `https://wa.me/966${d}` : null; };

export async function render(ctx) {
  const { store, brand, member, role } = ctx;
  // القسم عام لكل البراندات: البيانات تحت البراند الأساسي (brand)، والكامبين/التعاون بيختار البراند اللي ليه من دول
  const allBrands = (ctx.brands?.length ? ctx.brands : [brand]).filter(Boolean);
  const brandName = id => allBrands.find(b => b.id === (id || brand.id))?.name || '';
  const multiBrand = allBrands.length > 1;
  // مفتوح من جوه براند: الكامبينات والتعاونات بتاعته بس (قايمة البلوجرز واحدة)، والجديد بيتسجل عليه
  const focus = ctx.focus || null, newFor = (focus || brand).id;
  if (ui.focus !== (focus?.id || '')) { ui.focus = focus?.id || ''; ui.edit = null; ui.sel.clear(); }
  const isMgr = !!(member.isAdmin || member.isOwner || role === 'manager');
  const canEdit = isMgr || role === 'coordinator';
  const cur = brand.currency || 'SAR';
  const cash = v => money(v, cur);
  ui.ym ||= riyadh().slice(0, 7);
  const toast = msg => { const t = h('div', { class: 'ff-toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3500); };

  let people = [], collabs = [], stats = {}, backup = null, media = [], campaigns = [];
  async function load() {
    const [p, c, s, md, cp] = await Promise.all([
      store.mdocs(brand.id, 'influencers', 'people'), store.mdocs(brand.id, 'influencers', 'collabs'), store.mdocs(brand.id, 'influencers', 'stats').catch(() => []),
      store.mdocs(brand.id, 'influencers', 'media').catch(() => []), store.mdocs(brand.id, 'influencers', 'campaigns').catch(() => []),
    ]);
    const here = x => !x.deleted && (!focus || (x.brandId || brand.id) === focus.id);
    campaigns = cp.filter(here).sort((a, b) => (b.date || b.at || '').localeCompare(a.date || a.at || ''));
    media = md.filter(x => !x.deleted);
    people = p.filter(x => !x.deleted).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'));
    collabs = c.filter(here);
    stats = s.find(x => x.id === 'coupons') || {};
    backup = s.find(x => x.id === 'backup') || null;
  }
  const personById = id => people.find(p => p.id === id);
  const catalogs = new Map(); // كتالوج المنتجات (اسم/كود/سعر/تكلفة) لكل براند من السيرفر، مرة واحدة
  const getCatalog = (of = brand.id) => { if (!catalogs.has(of)) catalogs.set(of, store.call('influencersCatalog', { brandId: brand.id, of }).then(r => r.items || []).catch(() => [])); return catalogs.get(of); };
  // كل المنتجات اللي اتروّج لها في التعاونات (للفلترة حتى لو الكتالوج مش متاح)
  const usedProducts = () => { const m = new Map(); for (const c of collabs) for (const x of c.products || []) { const k = (x.sku || x.name || '').toLowerCase(); if (k && !m.has(k)) m.set(k, x); } return [...m.values()]; };

  const bar = h('div', { class: 'tabs inf-tabs' });
  const body = h('div', {});
  async function draw(reload = true) {
    const tabs = [['dash', '📊 اللوحة'], ['people', `👥 البلوجرز`], ['collabs', '🤝 التعاونات'], ['rec', '💡 ترشيح'], ['library', '📚 المكتبة'], ...(isMgr ? [['import', '⬆️ استيراد'], ['backup', '🗄️ الباك أب']] : [])];
    bar.replaceChildren(...tabs.map(([k, l]) => h('button', { class: k === ui.tab ? 'on' : '', onclick: () => { ui.tab = k; ui.edit = null; draw(false); } }, l)));
    body.replaceChildren(h('div', { class: 'muted' }, 'جاري التحميل…'));
    try {
      if (reload) await load();
      const view = ui.edit ? (ui.edit.kind === 'person' ? personForm(ui.edit.item) : ui.edit.kind === 'campaign' ? campaignForm(ui.edit.item) : collabForm(ui.edit.item))
        : ui.tab === 'people' ? peopleTab() : ui.tab === 'collabs' ? collabsTab() : ui.tab === 'rec' ? recTab() : ui.tab === 'library' ? libraryTab({ store, brand, people, media, canEdit, toast, reload: () => draw(), openPerson: id => { const p = personById(id); if (p) open('person', p); } }) : ui.tab === 'import' ? importTab() : ui.tab === 'backup' ? backupTab() : dashTab();
      body.replaceChildren(view);
    } catch (e) { body.replaceChildren(empty('⚠️ ' + e.message)); }
  }
  const open = (kind, item) => { ui.edit = { kind, item }; draw(false); window.scrollTo?.(0, 0); };

  // ─────────── اللوحة ───────────
  function dashTab() {
    const d = M.dashboard(people, collabs, stats, { ym: ui.ym, today: riyadh() });
    const wrap = h('div', { class: 'inf-stack' });
    wrap.append(h('div', { class: 'star-month' },
      h('button', { class: 'btn', onclick: () => { ui.ym = shiftYm(ui.ym, -1); draw(false); } }, '→'), h('b', {}, ymLabel(ui.ym)),
      h('button', { class: 'btn', disabled: ui.ym >= riyadh().slice(0, 7), onclick: () => { ui.ym = shiftYm(ui.ym, 1); draw(false); } }, '←')));
    const kpi = (label, value, sub) => h('div', { class: 'kpi' }, h('small', {}, label), h('b', {}, value), sub ? h('small', { class: 'muted' }, sub) : null);
    wrap.append(h('div', { class: 'kpis' },
      kpi('صرف الشهر', cash(d.spend), `${d.count} تعاون`),
      kpi('مبيعات الأكواد', cash(d.revenue), d.roi ? `العائد ×${d.roi}` : 'لسه مفيش'),
      kpi('اتنشر', String(d.published), 'في الشهر ده'),
      kpi('البلوجرز', String(d.people), `${d.activePeople} بنتعامل معاهم`),
      isMgr ? kpi('مستحق مااتدفعش', cash(d.unpaidTotal), `${d.unpaid.length} تعاون`) : null));

    wrap.append(card('مراحل التعاونات', h('div', { class: 'inf-pipe' }, M.STAGES.filter(([k]) => k !== 'cancelled').map(([k, l]) =>
      h('button', { class: 'inf-stage', onclick: () => { ui.tab = 'collabs'; ui.stage = k; draw(false); } }, h('b', {}, d.byStage[k] || 0), h('small', {}, l))))));

    wrap.append(card(`⏰ متأخر عن ميعاد النشر (${d.overdue.length})`, d.overdue.length
      ? h('ul', { class: 'list' }, d.overdue.map(c => h('li', { class: 'inf-li', onclick: () => open('collab', c) },
          h('b', {}, c.personName || '—'), ' · ', c.title || M.STAGE_LABEL[c.stage], h('span', { class: 'pill' }, `كان ${c.dueDate}`))))
      : h('p', { class: 'muted' }, 'مفيش حاجة متأخرة 👌')));

    if (isMgr && d.unpaid.length) wrap.append(card('💳 مستني الدفع', h('ul', { class: 'list' }, d.unpaid.map(c => h('li', { class: 'inf-li', onclick: () => open('collab', c) },
      h('b', {}, c.personName || '—'), ' · ', c.title || '', h('span', { class: 'pill' }, cash(M.collabCost(c, stats))))))));

    wrap.append(card('🏅 أعلى عائد', d.top.length
      ? h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['البلوجر', 'تعاونات', 'التكلفة', 'المبيعات', 'العائد', 'التقييم'].map(x => h('th', {}, x)))),
          h('tbody', {}, d.top.map(({ p, s }) => h('tr', { class: 'inf-row', onclick: () => open('person', p) },
            h('td', {}, p.name), h('td', {}, s.count), h('td', {}, cash(s.cost)), h('td', {}, cash(s.revenue)), h('td', {}, '×' + s.roi), h('td', {}, stars(s.rating)))))))
      : h('p', { class: 'muted' }, 'العائد بيظهر لما التعاون يبقى ليه كود خصم وتيجي عليه طلبات، أو تكتب المبيعات بإيدك.')));
    if (stats.at) wrap.append(h('p', { class: 'muted small' }, `مبيعات الأكواد اتحسبت من الطلبات ${new Date(stats.at).toLocaleString('ar-EG-u-nu-latn')}.`));
    return wrap;
  }

  // ─────────── البلوجرز ───────────
  // شاشة البلوجرز: عدّادات بتفلتر بضغطة، وبحث وترتيب، والفلاتر التفصيلية مقفولة تحت «فلاتر أكتر»، وقايمة بستة أعمدة بتبقى كروت على الموبايل
  function peopleTab() {
    const wrap = h('div', { class: 'inf-stack' });
    const list = h('div', {}), countsBox = h('div', { class: 'inf-counts' }), selBar = h('div', { class: 'inf-selbar', hidden: true });
    for (const id of [...ui.sel]) if (!people.some(p => p.id === id)) ui.sel.delete(id);
    // التعميد: علّم على كذا بلوجر وضيفهم لكامبين مرة واحدة
    const drawSel = () => {
      selBar.hidden = !ui.sel.size;
      selBar.replaceChildren(h('b', {}, `اخترت ${ui.sel.size} بلوجر`),
        h('button', { class: 'primary', onclick: () => pickCampaign([...ui.sel]) }, '🎯 ضيفهم لكامبين'),
        h('button', { class: 'btn', onclick: () => { ui.sel.clear(); fill(); } }, 'إلغاء'));
    };
    const info = new Map(people.map(p => { const s = M.personSummary(p.id, collabs, stats); return [p.id, { s, eng: M.engagementOf(p, collabs), succ: M.successOf(s), f: M.followers(p).max, prods: M.promoted(p.id, collabs, stats), str: M.strengthOf(p, collabs) }]; }));
    const I = p => info.get(p.id);
    const q = h('input', { type: 'search', placeholder: '🔍 دوّر بالاسم أو اليوزر أو المدينة…', value: ui.q, oninput: e => { ui.q = e.target.value; fill(); } });
    const cities = [...new Set(people.flatMap(p => String(p.city || '').split(/[،,\-]/).map(x => x.trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b, 'ar'));
    const regions = [...new Set(people.map(M.regionOf).filter(Boolean))];
    const fld2 = (label, el) => h('label', { class: 'inf-f' }, h('span', {}, label), el);
    const pick = (key, first, opts) => h('select', { onchange: e => { ui[key] = e.target.value; fill(); } }, h('option', { value: '' }, first), opts.map(([k, l]) => h('option', { value: k, selected: ui[key] === k }, l)));
    const num = (key, ph) => h('input', { value: ui[key], placeholder: ph, inputmode: 'decimal', dir: 'ltr', oninput: e => { ui[key] = e.target.value; fill(); } });
    const prods = usedProducts();
    const MORE = ['status', 'region', 'city', 'plat', 'tier', 'success', 'prod', 'minF', 'minEng', 'minViews'];
    const moreCount = () => MORE.filter(k => ui[k]).length;
    const moreBtn = h('button', { class: 'btn' });
    const more = h('div', { class: 'inf-more card', hidden: !ui.moreOpen },
      h('div', { class: 'inf-grid' },
        fld2('الحالة', h('select', { onchange: e => { ui.status = e.target.value; fill(); } }, h('option', { value: '' }, 'الكل'),
          Object.entries(M.PERSON_STATUS).map(([k, l]) => h('option', { value: k, selected: ui.status === k }, l)),
          Object.entries(M.VERIFY).map(([k, l]) => h('option', { value: 'v:' + k, selected: ui.status === 'v:' + k }, '🔎 ' + l)))),
        fld2('المنطقة', pick('region', 'الكل', regions.map(r => [r, r]))),
        fld2('المدينة', pick('city', 'الكل', cities.map(c => [c, c]))),
        fld2('المنصة', pick('plat', 'الكل', Object.entries(M.PLATFORMS).map(([k, P]) => [k, P.icon + ' ' + P.label]))),
        fld2('الحجم', pick('tier', 'الكل', [['nano', 'نانو (أقل من 10 آلاف)'], ['micro', 'مايكرو (10–100 ألف)'], ['macro', 'ماكرو (100 ألف–مليون)'], ['mega', 'ميجا (مليون+)'], ['none', 'المتابعين مش متسجلين']])),
        fld2('النجاح معانا', pick('success', 'الكل', [['great', 'ممتاز معانا'], ['good', 'كويس فأعلى'], ['weak', 'ضعيف'], ['new', 'لسه مااشتغلناش معاه']])),
        prods.length ? fld2('المنتجات', pick('prod', 'الكل', prods.flatMap(x => { const k = (x.sku || x.name).toLowerCase(); return [['+' + k, 'روّج لـ ' + (x.name || x.sku)], ['-' + k, 'ماروّجش لـ ' + (x.name || x.sku)]]; }))) : null,
        fld2('متابعين من', num('minF', 'مثلًا 10000')), fld2('تفاعل % من', num('minEng', 'مثلًا 5')), fld2('مشاهدات الفيديو من', num('minViews', 'مثلًا 20000'))),
      h('div', { class: 'chips' },
        h('button', { class: 'btn small', onclick: () => { MORE.forEach(k => { ui[k] = ''; }); ui.strength = ''; draw(false); } }, '✕ امسح الفلاتر'),
        canEdit ? h('button', { class: 'btn small', title: 'المتابعين واللايكات وعدد الفيديوهات من صفحة كل حساب (تيك توك وإنستجرام)', onclick: async e => {
          e.target.disabled = true; e.target.textContent = '🔄 بيسحب… (ممكن ياخد دقايق)';
          try { const r = await store.call('influencerProfiles', { brandId: brand.id }); toast(`✅ اتسحب ${r.ok} حساب${r.errors.length ? ` · ${r.errors.length} ماتسحبوش` : ''}${r.more ? ' · دوس تاني للباقي' : ''}`); draw(); }
          catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; e.target.textContent = '🔄 حدّث أرقام الحسابات'; }
        } }, '🔄 حدّث أرقام الحسابات') : null));
    moreBtn.onclick = () => { ui.moreOpen = !ui.moreOpen; more.hidden = !ui.moreOpen; };
    wrap.append(countsBox,
      h('div', { class: 'inf-bar' }, q,
        h('select', { onchange: e => { ui.sort = e.target.value; fill(); } }, [['name', 'ترتيب: الاسم'], ['strength', 'الأقوى'], ['views', 'الأكثر مشاهدات'], ['followers', 'الأكثر متابعين'], ['eng', 'الأعلى تفاعل'], ['success', 'الأنجح معانا']].map(([k, l]) => h('option', { value: k, selected: ui.sort === k }, l))),
        moreBtn,
        canEdit ? h('button', { class: 'primary', onclick: () => open('person', { status: 'candidate', verify: 'pending', platforms: {}, rates: {} }) }, '+ بلوجر') : null),
      more);

    const COUNTS = [
      ['', 'الكل', 'كل البلوجرز', () => true],
      ['strong', 'قوي', 'تفاعل ومشاهدات عالية', p => I(p).str.level?.id === 'strong'],
      ['mid', 'متوسط', 'ينفع حسب المنتج', p => I(p).str.level?.id === 'mid'],
      ['weak', 'ضعيف', 'أرقامه قليلة', p => I(p).str.level?.id === 'weak'],
      ['with', 'اشتغلنا معاهم', 'ليهم تعاون معانا', p => I(p).s.count > 0],
      ['none', 'من غير أرقام', 'حسابه مااتسحبش', p => !I(p).str.level],
    ];
    function fill() {
      const s = ui.q.trim().toLowerCase();
      const base = people.filter(p => (!ui.status || (ui.status.startsWith('v:') ? p.verify === ui.status.slice(2) : p.status === ui.status))
        && (!ui.city || String(p.city || '').includes(ui.city)) && (!ui.plat || p.platforms?.[ui.plat]?.user)
        && (!ui.tier || (ui.tier === 'none' ? !M.tierOf(p) : M.tierOf(p)?.id === ui.tier))
        && (!M.n(ui.minViews) || (I(p).str.medianViews ?? 0) >= M.n(ui.minViews))
        && (!ui.region || M.regionOf(p) === ui.region) && (!M.n(ui.minF) || I(p).f >= M.n(ui.minF)) && (!M.n(ui.minEng) || (I(p).eng ?? 0) >= M.n(ui.minEng))
        && (!ui.success || (ui.success === 'new' ? !I(p).succ : ui.success === 'good' ? ['great', 'good'].includes(I(p).succ?.id) : I(p).succ?.id === ui.success))
        && (!ui.prod || (ui.prod[0] === '+') === I(p).prods.some(x => (x.sku || x.name).toLowerCase() === ui.prod.slice(1)))
        && (!s || [p.name, p.city, p.niche, p.contact, ...(p.tags || []), ...Object.values(p.platforms || {}).map(x => x?.user)].some(v => String(v || '').toLowerCase().includes(s))));
      const active = COUNTS.find(c => c[0] === ui.strength) || COUNTS[0];
      countsBox.replaceChildren(...COUNTS.map(([k, l, d, f]) => h('button', { class: 'inf-count' + (k === active[0] ? ' on' : '') + (k ? ' inf-c-' + k : ''), onclick: () => { ui.strength = k; fill(); } },
        h('b', {}, base.filter(f).length), h('span', {}, l), h('small', {}, d))));
      const rows = base.filter(active[3]);
      const mc = moreCount(); moreBtn.textContent = mc ? `⚙️ فلاتر أكتر (${mc})` : '⚙️ فلاتر أكتر';
      const SR = { great: 3, good: 2, weak: 1 }, LV = { strong: 3, mid: 2, weak: 1 };
      if (ui.sort === 'strength') rows.sort((a, b) => (LV[I(b).str.level?.id] || 0) - (LV[I(a).str.level?.id] || 0) || (I(b).str.medianViews ?? I(b).str.avgLikes ?? 0) - (I(a).str.medianViews ?? I(a).str.avgLikes ?? 0));
      else if (ui.sort === 'views') rows.sort((a, b) => (I(b).str.medianViews ?? -1) - (I(a).str.medianViews ?? -1));
      else if (ui.sort === 'followers') rows.sort((a, b) => I(b).f - I(a).f);
      else if (ui.sort === 'eng') rows.sort((a, b) => (I(b).eng ?? -1) - (I(a).eng ?? -1));
      else if (ui.sort === 'success') rows.sort((a, b) => (SR[I(b).succ?.id] || 0) - (SR[I(a).succ?.id] || 0) || (I(b).s.roi ?? 0) - (I(a).s.roi ?? 0));
      if (!rows.length) return list.replaceChildren(empty(people.length ? 'مفيش بلوجرز بالفلتر ده.' : 'لسه مفيش بلوجرز. ضيف واحد أو استورد من شيت.'));
      const allOn = rows.every(p => ui.sel.has(p.id));
      const tick = p => canEdit ? h('input', { type: 'checkbox', class: 'inf-tick', title: 'علّم عليه عشان تضيفه لكامبين', checked: ui.sel.has(p.id), onclick: e => e.stopPropagation(),
        onchange: e => { e.target.checked ? ui.sel.add(p.id) : ui.sel.delete(p.id); drawSel(); } }) : null;
      drawSel();
      list.replaceChildren(h('div', { class: 'inf-list' + (canEdit ? ' can-pick' : '') },
        h('div', { class: 'inf-li inf-head' }, h('span', {}, canEdit ? h('label', { class: 'inf-all' }, h('input', { type: 'checkbox', checked: allOn && rows.length > 0, onchange: e => { rows.forEach(p => e.target.checked ? ui.sel.add(p.id) : ui.sel.delete(p.id)); fill(); } }), ' البلوجر') : 'البلوجر'),
          ...['الحساب', 'القوة', 'التفاعل', 'معانا', ''].map(x => h('span', {}, x))),
        ...rows.map(p => {
          const { s, eng, succ, str, f } = I(p), wa = p.contactVia === 'whatsapp' ? waLink(p.contact) : null;
          const main = Object.entries(p.platforms || {}).filter(([k, x]) => x?.user && M.PLATFORMS[k]).sort((a, b) => M.n(b[1].followers) - M.n(a[1].followers))[0];
          const extra = Object.values(p.platforms || {}).filter(x => x?.user).length - 1;
          return h('div', { class: 'inf-li', onclick: () => open('person', p) },
            h('div', { class: 'inf-who' }, h('b', {}, tick(p), p.name || '—', ' ', p.verify === 'ok' ? h('span', { title: 'اتحقق منه' }, '✅') : p.verify === 'fake' ? h('span', { title: 'وهمي' }, '⛔') : null),
              h('small', { class: 'muted' }, [p.city || M.regionOf(p), p.status && p.status !== 'candidate' ? M.PERSON_STATUS[p.status] : ''].filter(Boolean).join(' · ') || '—')),
            h('div', {}, main ? h('a', { class: 'chip', href: M.PLATFORMS[main[0]].url(main[1].user), target: '_blank', rel: 'noopener', onclick: e => e.stopPropagation() }, M.PLATFORMS[main[0]].icon, ' ', main[1].user) : '—',
              h('small', { class: 'muted' }, f ? `${fmtN(f)} متابع` : 'المتابعين مش متسجلين', extra > 0 ? ` · +${extra} منصة` : '')),
            h('div', {}, str.level ? h('span', { class: 'pill inf-s-' + str.level.id }, str.level.label) : h('span', { class: 'muted' }, '—'),
              str.medianViews != null ? h('small', { class: 'muted' }, `~${fmtN(str.medianViews)} مشاهدة`) : str.avgLikes != null ? h('small', { class: 'muted' }, `~${fmtN(str.avgLikes)} لايك/فيديو`) : null),
            h('div', { class: 'inf-eng' }, h('small', { class: 'inf-lbl' }, 'التفاعل '), eng != null ? eng + '%' : '—'),
            h('div', {}, succ ? h('span', { class: 'pill inf-' + succ.id }, succ.label) : h('small', { class: 'muted' }, 'لسه'), s.count ? h('small', { class: 'muted' }, `${s.count} تعاون · ${stars(s.rating)}`) : null),
            h('div', { class: 'inf-act' }, wa ? h('a', { class: 'btn small', href: wa, target: '_blank', rel: 'noopener', onclick: e => e.stopPropagation() }, 'واتساب') : null));
        })),
        h('p', { class: 'muted small' }, `${rows.length} من ${people.length} بلوجر`));
    }
    fill(); wrap.append(list, selBar);
    return wrap;
  }
  function platChips(p) {
    return h('div', { class: 'chips' }, Object.entries(p.platforms || {}).filter(([, x]) => x?.user).map(([k, x]) => {
      const P = M.PLATFORMS[k]; if (!P) return null;
      return h('a', { class: 'chip', href: P.url(x.user), target: '_blank', rel: 'noopener', onclick: e => e.stopPropagation(), title: P.label },
        P.icon, ' ', x.user, x.followers ? ` · ${fmtN(M.n(x.followers))}` : '');
    }));
  }

  // نموذج بسيط: كل حقل بيكتب في نسخة v
  const inp = (v, path, attrs = {}) => {
    const get = () => path.reduce((o, k) => o?.[k], v);
    const set = val => { let o = v; path.slice(0, -1).forEach(k => { o = o[k] ||= {}; }); o[path.at(-1)] = val; };
    return h('input', { value: get() ?? '', ...attrs, oninput: e => set(attrs.type === 'checkbox' ? e.target.checked : e.target.value) });
  };
  const sel = (v, key, opts, attrs = {}) => h('select', { ...attrs, onchange: e => { v[key] = e.target.value; attrs.onpick?.(e.target.value); } },
    Object.entries(opts).map(([k, l]) => h('option', { value: k, selected: String(v[key] ?? '') === k }, l)));
  const fld = (label, el) => h('label', { class: 'inf-f' }, h('span', {}, label), el);

  // ─────────── محرر الفيديوهات (تعاون أو عينات بلوجر) ───────────
  // كل فيديو: لينك + الأرقام اللي اتسحبت لوحدها (auto) + خانات للكتابة بالإيد (بتغلب). السحب بيحصل بعد الحفظ.
  function videoEditor(list, ro, onChange = () => {}) {
    const box = h('div', { class: 'inf-videos' });
    const fmtAt = iso => iso ? new Date(iso).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short' }) : '';
    const draw = () => box.replaceChildren(...list.map((x, i) => {
      const P = M.PLATFORMS[x.platform || platformOfUrl(x.url)], a = x.auto || {};
      const manual = h('div', { class: 'inf-plat', hidden: !M.VIDEO_KEYS.some(k => x[k] !== '' && x[k] != null) },
        M.VIDEO_KEYS.map(k => inp(x, [k], { placeholder: M.VIDEO_LABELS[k], inputmode: 'numeric', dir: 'ltr', size: 8, oninput: onChange })));
      const nums = M.VIDEO_KEYS.filter(k => M.vval(x, k) != null).map(k => h('span', { class: 'chip' }, `${M.VIDEO_LABELS[k]} ${fmtN(M.vval(x, k))}`));
      const url = safeUrl(x.url);
      return h('div', { class: 'inf-video' },
        h('div', { class: 'inf-plat' }, h('span', {}, P?.icon || '🎬'),
          inp(x, ['url'], { placeholder: 'لينك الفيديو (تيك توك، إنستجرام، يوتيوب، سناب)', dir: 'ltr', oninput: () => { x.auto = null; x.platform = platformOfUrl(x.url); } }),
          url ? h('a', { href: url, target: '_blank', rel: 'noopener', class: 'small' }, 'افتح ↗') : null,
          ro ? null : h('button', { class: 'btn small', title: 'اكتب الأرقام بإيدك', onclick: () => { manual.hidden = !manual.hidden; } }, '✏️'),
          ro ? null : h('button', { class: 'btn small', onclick: () => { list.splice(i, 1); draw(); onChange(); } }, '✕')),
        nums.length ? h('div', { class: 'chips' }, nums, M.vval(x, 'views') ? h('span', { class: 'chip' }, `تفاعل ${Math.round(['likes', 'comments', 'shares', 'saves'].reduce((t, k) => t + (M.vval(x, k) || 0), 0) / M.vval(x, 'views') * 1000) / 10}%`) : null) : null,
        h('div', { class: 'muted small' }, a.fetchedAt ? (a.error ? `⚠️ آخر سحب ${fmtAt(a.fetchedAt)}: ${a.error}` : `🔄 اتسحب ${fmtAt(a.fetchedAt)}${a.postedAt ? ' · اتنشر ' + a.postedAt : ''}`) : x.url ? 'الأرقام هتتسحب بعد الحفظ' : ''),
        manual);
    }), ro ? '' : h('button', { class: 'btn small', onclick: () => { list.push({ url: '' }); draw(); } }, '+ فيديو'));
    draw();
    return box;
  }
  const platformOfUrl = u => /tiktok/i.test(u || '') ? 'tiktok' : /instagram/i.test(u || '') ? 'instagram' : /youtu/i.test(u || '') ? 'youtube' : /snapchat/i.test(u || '') ? 'snapchat' : /(twitter|x)\.com/i.test(u || '') ? 'x' : null;
  const cleanVideos = list => (list || []).filter(x => String(x.url || '').trim()).map(x => {
    const o = { url: String(x.url).trim(), platform: x.platform || platformOfUrl(x.url), auto: x.auto || null };
    for (const k of M.VIDEO_KEYS) o[k] = x[k] === '' || x[k] == null ? null : M.n(x[k]);
    return o;
  });
  // بعد الحفظ: اسحب أرقام الفيديوهات اللي لسه مااتسحبتش (أو كلها لو all)
  async function pullVideos(kind, id, list, all = false) {
    if (!list.some(x => all || !x.auto)) return;
    toast('🔄 بيسحب أرقام الفيديوهات…');
    try { await store.call('influencerVideos', { brandId: brand.id, kind, id }); } catch (e) { toast('⚠️ ' + e.message); }
  }

  function personForm(item) {
    const v = structuredClone(item); v.platforms ||= {}; v.rates ||= {}; v.videos ||= [];
    const ro = !canEdit;
    const s = v.id ? M.personSummary(v.id, collabs, stats) : null;
    const str = v.id ? M.strengthOf(item, collabs) : null;
    const msg = h('span', { class: 'small' });
    const save = async () => {
      if (!String(v.name || '').trim()) { msg.textContent = '⚠️ اكتب الاسم.'; return; }
      for (const k of Object.keys(v.platforms)) { const x = v.platforms[k]; if (!x?.user) { delete v.platforms[k]; continue; } x.user = M.handleOf(x.user); x.followers = M.n(x.followers) || null; }
      v.engagement = v.engagement === '' || v.engagement == null ? null : M.n(v.engagement);
      for (const k of Object.keys(v.rates)) v.rates[k] = v.rates[k] === '' || v.rates[k] == null ? null : M.n(v.rates[k]);
      v.tags = typeof v.tags === 'string' ? v.tags.split(/[,،]/).map(x => x.trim()).filter(Boolean) : (v.tags || []);
      v.videos = cleanVideos(v.videos);
      const id = v.id || newId('p'); const { id: _, at, by, ...data } = v;
      await store.setMdoc(brand.id, 'influencers', 'people', id, { ...data, name: v.name.trim(), deleted: false });
      store.log('influencers', `${item.id ? 'عدّل' : 'ضاف'} البلوجر ${v.name.trim()}`, { brandId: brand.id });
      // أول مرة أو اليوزر اتغير: اسحب أرقام الحساب
      if (Object.entries(v.platforms).some(([k, x]) => x.user && (!x.statsAt || item.platforms?.[k]?.user !== x.user)))
        store.call('influencerProfiles', { brandId: brand.id, ids: [id] }).catch(() => {});
      await pullVideos('person', id, v.videos);
      toast('✅ اتحفظ'); ui.edit = null; draw();
    };
    const del = async () => {
      if (!await uiConfirm(`تشيل ${v.name} من الدليل؟ التعاونات القديمة بتفضل.`, { ok: 'شيله', danger: true })) return;
      await store.setMdoc(brand.id, 'influencers', 'people', v.id, { deleted: true });
      store.log('influencers', `شال البلوجر ${v.name}`, { brandId: brand.id }); ui.edit = null; draw();
    };
    const mine = v.id ? collabs.filter(c => c.personId === v.id).sort((a, b) => (b.dueDate || '').localeCompare(a.dueDate || '')) : [];
    const pr = v.id ? M.promoted(v.id, collabs, stats) : [];
    const sugBox = h('div', {}, h('p', { class: 'muted small' }, 'بيجهّز الاقتراحات…'));
    if (v.id) getCatalog(newFor).then(cat => {
      const sug = M.suggestProducts(v.id, collabs, cat, stats);
      sugBox.replaceChildren(sug.length ? h('ul', { class: 'list' }, sug.map(x => h('li', {}, h('b', {}, x.name || x.sku), x.sku ? h('small', { class: 'muted', dir: 'ltr' }, ' ' + x.sku) : null, ' · ', h('span', { class: 'muted small' }, x.why),
        canEdit ? h('button', { class: 'btn small', style: 'margin-inline-start:8px', onclick: () => open('collab', { personId: v.id, personName: v.name, type: 'paid', stage: 'contacted', products: [{ name: x.name, sku: x.sku, qty: 1, cost: x.cost, price: x.price }], results: {} }) }, '+ تعاون بيه') : null)))
        : h('p', { class: 'muted small' }, 'مفيش اقتراحات (الكتالوج فاضي أو مش متاح).'));
    });
    return h('div', { class: 'inf-stack' },
      h('div', { class: 'chips' }, h('button', { class: 'btn', onclick: () => { ui.edit = null; draw(false); } }, '→ رجوع'),
        v.id && canEdit ? h('button', { class: 'btn', onclick: () => open('collab', { personId: v.id, personName: v.name, type: 'paid', stage: 'contacted', products: [], results: {} }) }, '+ تعاون جديد معاه') : null),
      card(v.id ? v.name : 'بلوجر جديد',
        s && s.count ? h('p', { class: 'muted' }, `${s.count} تعاون · التكلفة ${cash(s.cost)} · المبيعات ${cash(s.revenue)}${s.roi ? ' · العائد ×' + s.roi : ''} · التقييم ${stars(s.rating)}`) : null,
        h('fieldset', { class: 'inf-grid', disabled: ro },
          fld('الاسم', inp(v, ['name'])), fld('الحالة', sel(v, 'status', M.PERSON_STATUS)), fld('التحقق من الحساب', sel(v, 'verify', M.VERIFY)),
          fld('المجال (موضة، لايف ستايل…)', inp(v, ['niche'])), fld('المدينة', inp(v, ['city'])),
          fld('المنطقة', sel(v, 'region', { '': `تلقائي من المدينة${M.regionOf({ city: v.city }) ? ' (' + M.regionOf({ city: v.city }) + ')' : ''}`, ...Object.fromEntries(M.REGIONS.map(r => [r, r])) })),
          fld('الدولة', inp(v, ['country'])), fld('نسبة التفاعل % (من حسابه، لحد ما تعاوناتنا تحسبها)', inp(v, ['engagement'], { inputmode: 'decimal', dir: 'ltr' })),
          fld('التواصل عن طريق', sel(v, 'contactVia', { '': '—', whatsapp: 'واتساب', dm: 'رسايل المنصة', email: 'إيميل', agent: 'وكيل / وكالة' })),
          fld('رقم أو حساب التواصل', inp(v, ['contact'], { dir: 'ltr' })), fld('الوكيل / الوكالة', inp(v, ['agent']))),
        h('h4', {}, 'الحسابات'),
        h('fieldset', { class: 'inf-plats', disabled: ro }, Object.entries(M.PLATFORMS).map(([k, P]) => { const x = v.platforms[k] || {}; return h('div', {},
          h('div', { class: 'inf-plat' }, h('span', {}, P.icon, ' ', P.label), inp(v, ['platforms', k, 'user'], { placeholder: 'اليوزر أو اللينك', dir: 'ltr' }),
            inp(v, ['platforms', k, 'followers'], { placeholder: 'المتابعين', inputmode: 'numeric', dir: 'ltr' })),
          x.statsAt ? h('div', { class: 'muted small' }, x.statsError ? `⚠️ ${x.statsError}` : [`🔄 من صفحته ${new Date(x.statsAt).toLocaleDateString('ar-EG-u-nu-latn')}`,
            x.videos ? `${fmtN(x.videos)} فيديو` : null, x.likes ? `${fmtN(x.likes)} لايك` : null, x.avgLikes ? `~${fmtN(x.avgLikes)} لايك للفيديو` : null, x.private ? 'الحساب خاص' : null].filter(Boolean).join(' · ')) : null); })),
        v.id && canEdit && Object.entries(v.platforms).some(([k, x]) => x?.user && ['tiktok', 'instagram'].includes(k))
          ? h('button', { class: 'btn small', onclick: async e => { e.target.disabled = true; try { const r = await store.call('influencerProfiles', { brandId: brand.id, ids: [v.id] }); toast(r.ok ? '✅ اتسحبت أرقام الحساب' : '⚠️ ' + (r.errors[0] || 'ماقدرتش أسحب')); draw(); } catch (err) { toast('⚠️ ' + err.message); e.target.disabled = false; } } }, '🔄 اسحب المتابعين واللايكات من صفحته') : null,
        h('h4', {}, '🎬 فيديوهات من محتواه (عشان نعرف قوته قبل ما نتعاون)'),
        h('p', { class: 'muted small' }, 'حط لينكات كام فيديو نزلهم (مش لازم معانا). المشاهدات والتفاعل بتتسحب لوحدها بعد الحفظ وبتتحدث كل أسبوع.'),
        h('fieldset', { disabled: ro }, videoEditor(v.videos, ro)),
        str?.level ? h('div', { class: 'kpis' },
          h('div', { class: 'kpi' }, h('small', {}, 'القوة'), h('b', {}, str.level.label), h('small', { class: 'muted' }, str.fromProfile ? 'من أرقام حسابه' : `من ${str.videos} فيديو`)),
          str.medianViews != null ? h('div', { class: 'kpi' }, h('small', {}, 'الفيديو بيجيب عادةً'), h('b', {}, fmtN(str.medianViews)), h('small', { class: 'muted' }, `متوسط ${fmtN(str.avgViews)} مشاهدة`)) : null,
          str.avgLikes != null ? h('div', { class: 'kpi' }, h('small', {}, 'لايكات للفيديو'), h('b', {}, fmtN(str.avgLikes)), h('small', { class: 'muted' }, 'متوسط من صفحته')) : null,
          h('div', { class: 'kpi' }, h('small', {}, 'التفاعل'), h('b', {}, str.engagement != null ? str.engagement + '%' : '—'), h('small', { class: 'muted' }, str.reach != null ? `بيوصل لـ${str.reach}% من متابعينه` : ''))) : null,
        h('h4', {}, `الأسعار (${cur})`),
        h('fieldset', { class: 'inf-grid', disabled: ro }, Object.entries(M.RATE_KINDS).map(([k, l]) => fld(l, inp(v, ['rates', k], { inputmode: 'decimal', dir: 'ltr' })))),
        h('fieldset', { class: 'inf-grid', disabled: ro },
          fld('وسوم (بفاصلة)', h('input', { value: (v.tags || []).join('، '), oninput: e => { v.tags = e.target.value; } })),
          fld('ملاحظات', h('textarea', { rows: 3, oninput: e => { v.notes = e.target.value; } }, v.notes || ''))),
        canEdit ? h('div', { class: 'chips' }, h('button', { class: 'primary', onclick: save }, 'احفظ'), isMgr && v.id ? h('button', { class: 'btn', onclick: del }, 'شيله من الدليل') : null, msg) : null),
      v.id ? card('📦 المنتجات اللي روّج لها', pr.length ? h('ul', { class: 'list' }, pr.map(x => h('li', {}, h('b', {}, x.name), ` · ${x.date || '—'} · ${M.STAGE_LABEL[x.stage]}`, x.revenue ? ` · باع ${cash(x.revenue)}` : '', x.rating ? ' · ' + stars(x.rating) : '')))
        : h('p', { class: 'muted small' }, 'لسه ماروّجش لأي منتج معانا.')) : null,
      v.id ? card('💡 منتجات نقترحها عليه', sugBox) : null,
      mine.length ? card('التعاونات', collabTable(mine)) : null);
  }

  // ─────────── الترشيح ───────────
  function recTab() {
    const R = ui.rec, out = h('div', { class: 'inf-stack' });
    const dl = h('datalist', { id: 'inf-rec-cat' });
    let cat = [];
    getCatalog(newFor).then(c => { cat = c; dl.replaceChildren(...c.map(x => h('option', { value: x.name }, x.sku))); });
    const run = () => {
      const pv = String(R.product || '').trim();
      const product = pv ? (cat.find(x => x.name === pv || (x.sku && x.sku.toLowerCase() === pv.toLowerCase())) || usedProducts().find(x => x.name === pv || x.sku === pv) || { name: pv, sku: '' }) : null;
      const list = M.recommend(people, collabs, stats, { product, region: R.region, budget: M.n(R.budget), today: riyadh() }).slice(0, 15);
      out.replaceChildren(...(list.length ? list.map(({ p, score, why, warn, engagement, region }) => card(null,
        h('div', { class: 'inf-rec-head' }, h('span', { class: 'star-score ' + (score >= 70 ? 'good' : score >= 45 ? 'mid' : 'low') }, score), h('b', {}, p.name),
          h('span', { class: 'muted small' }, [region || p.city, M.tierOf(p)?.label, engagement != null ? `تفاعل ${engagement}%` : null].filter(Boolean).join(' · '))),
        platChips(p),
        why.length ? h('div', { class: 'small' }, '👍 ', why.join(' · ')) : null, warn.length ? h('div', { class: 'small muted' }, '⚠️ ', warn.join(' · ')) : null,
        h('div', { class: 'chips' }, h('button', { class: 'btn small', onclick: () => open('person', p) }, 'ملفه'),
          canEdit ? h('button', { class: 'btn small', onclick: () => open('collab', { personId: p.id, personName: p.name, type: 'paid', stage: 'contacted', products: product ? [{ name: product.name, sku: product.sku, qty: 1, cost: product.cost ?? null, price: product.price ?? null }] : [], results: {} }) }, '+ تعاون') : null)))
        : [empty('مفيش بلوجرز مناسبين (المستبعدين واللي متابعينهم وهميين مش بيظهروا).')]));
    };
    const f = (k, el) => { el.addEventListener('change', e => { R[k] = e.target.value; run(); }); return el; };
    const top = card('💡 رشّحلي بلوجرز',
      h('p', { class: 'muted small' }, 'الترتيب من: تقييمه وعائده معانا، التفاعل، التحقق، المنطقة، الميزانية، وهل روّج للمنتج ده قبل كده (لو نجح بيترشح تاني، ولو لأ بينزل). المستبعد والمتابعين الوهميين مش بيظهروا.'),
      h('div', { class: 'filters' }, dl,
        f('product', h('input', { list: 'inf-rec-cat', value: R.product, placeholder: 'المنتج (اختياري)' })),
        f('region', h('select', {}, h('option', { value: '' }, 'أي منطقة'), M.REGIONS.map(r => h('option', { value: r, selected: R.region === r }, r)))),
        f('budget', h('input', { value: R.budget, placeholder: `الميزانية (${cur})`, inputmode: 'decimal', dir: 'ltr', size: 10 }))));
    run();
    return h('div', { class: 'inf-stack' }, top, out);
  }

  // ─────────── التعاونات ───────────
  function collabTable(rows) {
    return h('div', { class: 'table-wrap' }, h('table', { class: 'inf-table' },
      h('thead', {}, h('tr', {}, ['البلوجر', 'العنوان', 'النوع', 'المرحلة', 'ميعاد النشر', 'التكلفة', 'الكود', 'المبيعات', 'العائد', ...(isMgr ? ['الدفع'] : [])].map(x => h('th', {}, x)))),
      h('tbody', {}, rows.map(c => {
        const r = M.couponResult(c, stats), late = M.isOverdue(c, riyadh());
        return h('tr', { class: 'inf-row' + (late ? ' late' : ''), onclick: () => open('collab', c) },
          h('td', {}, h('b', {}, c.personName || '—')), h('td', {}, c.title || '—'), h('td', {}, M.COLLAB_TYPES[c.type] || '—'),
          h('td', {}, h('span', { class: 'pill' }, M.STAGE_LABEL[c.stage] || c.stage)), h('td', {}, c.dueDate || '—', late ? ' ⏰' : ''),
          h('td', {}, cash(M.collabCost(c, stats))), h('td', { dir: 'ltr' }, c.couponCode || '—'),
          h('td', {}, r.revenue ? cash(r.revenue) + ` (${r.orders})` : '—'), h('td', {}, M.roi(c, stats) ? '×' + M.roi(c, stats) : '—'),
          isMgr ? h('td', {}, c.paid ? '✅' : (M.n(c.fee) || M.n(c.commissionPct)) && ['agreed', 'shipped', 'waiting', 'published', 'done'].includes(c.stage) ? '⏳' : '—') : null);
      }))));
  }

  // ─────────── الكامبينات (التعميد: كذا بلوجر مرة واحدة) ───────────
  const campColl = c => collabs.filter(x => x.campaignId === c.id && !x.deleted);
  // اختار كامبين موجود أو اعمل جديد للبلوجرز المعلّم عليهم
  async function pickCampaign(ids) {
    const open1 = campaigns.filter(c => !c.closed);
    if (!open1.length) return openCampaign({ peopleIds: ids });
    const s1 = h('select', {}, h('option', { value: '' }, '➕ كامبين جديد'), open1.map(c => h('option', { value: c.id }, `${c.name}${c.date ? ' · ' + c.date : ''}${multiBrand ? ' · ' + brandName(c.brandId) : ''}`)));
    const r = await uiForm(`تضيف ${ids.length} بلوجر لأنهي كامبين؟`, { camp: ['الكامبين', s1] }, { ok: 'كمّل' });
    if (!r) return;
    if (!r.camp) return openCampaign({ peopleIds: ids });
    const c = campaigns.find(x => x.id === r.camp);
    const added = await addToCampaign(c, ids);
    ui.sel.clear();
    undoToast(`✅ اتضاف ${added.length} بلوجر لـ«${c.name}»`, async () => {
      for (const id of added) await store.setMdoc(brand.id, 'influencers', 'collabs', id, { deleted: true });
      draw();
    });
    draw();
  }
  // بيعمل تعاون لكل بلوجر مش موجود في الكامبين، وبيرجّع أرقام التعاونات الجديدة
  async function addToCampaign(camp, ids) {
    const have = new Set(campColl(camp).map(x => x.personId)), made = [];
    for (const pid of ids) {
      const p = personById(pid); if (!p || have.has(pid)) continue;
      const id = newId('c');
      await store.setMdoc(brand.id, 'influencers', 'collabs', id, M.collabFromCampaign(camp, p));
      made.push(id);
    }
    if (made.length) store.log('influencers', `ضاف ${made.length} بلوجر لكامبين ${camp.name}`, { brandId: camp.brandId || brand.id });
    return made;
  }
  const openCampaign = item => open('campaign', item);

  function campaignForm(item) {
    const v = structuredClone(item); v.products ||= []; v.script ||= { mode: 'free', text: '' }; v.pay ||= { kind: 'product', amount: '' };
    v.brandId ||= v.id ? brand.id : newFor; v.delivery ||= 'ship';
    const chosen = new Set(v.id ? campColl(v).map(x => x.personId) : (v.peopleIds || []));
    // شروط كل بلوجر: الاستلام والسكريبت والمقابل (الجديد بياخد شروط آخر واحد اتضاف)
    v.terms = Object.fromEntries([...chosen].map(pid => { const t = M.termsFor(v, pid); return [pid, { ...t, amount: t.amount || '' }]; }));
    let lastTerms = Object.values(v.terms).at(-1) || { delivery: 'ship', mode: 'free', kind: 'product', amount: '' };
    const anyOf = f => [...chosen].some(pid => f(v.terms[pid] || {}));
    const syncSections = () => { prodWrap.hidden = !anyOf(t => t.kind !== 'cash'); scriptText.hidden = !anyOf(t => t.mode === 'script'); };
    const ro = !canEdit, msg = h('span', { class: 'small' });
    // المنتجات من كتالوج البراند المختار
    const dl = h('datalist', { id: 'inf-cat-c' }); let cat = [];
    const loadCat = () => getCatalog(v.brandId).then(c => { cat = c; dl.replaceChildren(...c.map(x => h('option', { value: x.name }, x.sku))); });
    if (!ro) loadCat();
    const prodList = h('div', {});
    const fromCat = (x, val, row) => { const m = cat.find(c => c.name === val || (c.sku && c.sku.toLowerCase() === String(val).trim().toLowerCase())); if (!m) return; x.name = m.name; x.sku = m.sku; x.cost = m.cost; x.price = m.price; const ins = row.querySelectorAll('input'); ins[0].value = x.name; ins[1].value = x.qty || 1; };
    const drawProducts = () => prodList.replaceChildren(dl, ...v.products.map((x, i) => { const row = h('div', { class: 'inf-plat' },
      inp(x, ['name'], { placeholder: 'المنتج (من الكتالوج)', list: 'inf-cat-c', onchange: e => fromCat(x, e.target.value, row) }),
      inp(x, ['qty'], { placeholder: 'العدد', inputmode: 'numeric', dir: 'ltr', size: 4 }),
      ro ? null : h('button', { class: 'btn small', onclick: () => { v.products.splice(i, 1); drawProducts(); } }, '✕')); return row; }),
      ro ? '' : h('button', { class: 'btn small', onclick: () => { v.products.push({ qty: 1 }); drawProducts(); } }, '+ منتج'));
    drawProducts();
    // البلوجرز: اللي في الكامبين + إضافة
    const peopleBox = h('div', {});
    const drawPeople = () => {
      const list = [...chosen].map(personById).filter(Boolean);
      const cs = v.id ? campColl(v) : [];
      peopleBox.replaceChildren(
        list.length ? h('div', { class: 'inf-camp-people' }, list.map(p => { const c = cs.find(x => x.personId === p.id);
          const t = v.terms[p.id] ||= { ...lastTerms };
          const amt = h('input', { class: 'inf-amt', inputmode: 'decimal', dir: 'ltr', placeholder: `المبلغ (${cur})`, value: t.amount || '', hidden: t.kind === 'product', disabled: ro, oninput: e => { t.amount = e.target.value; lastTerms = { ...t }; } });
          const txt = (key, label, a = {}) => h('label', { class: 'inf-tf' }, h('span', {}, label), h('input', { ...a, disabled: ro, value: t[key] || '', oninput: e => { t[key] = e.target.value; lastTerms = { ...t }; } }));
          const pick = (key, opts, after) => h('select', { disabled: ro, 'aria-label': key, onchange: e => { t[key] = e.target.value; lastTerms = { ...t }; after?.(); syncSections(); } },
            Object.entries(opts).map(([k, l]) => h('option', { value: k, selected: t[key] === k }, l)));
          return h('div', { class: 'inf-camp-p' },
            h('div', { class: 'inf-camp-p-top' }, h('b', {}, p.name), c ? h('button', { class: 'chip', title: 'افتح التعاون', onclick: () => open('collab', c) }, M.STAGE_LABEL[c.stage] || '—') : h('span', { class: 'muted small' }, 'جديد'),
              ro ? null : h('button', { class: 'btn small', title: 'شيله من الكامبين', onclick: () => { chosen.delete(p.id); drawPeople(); syncSections(); } }, '✕')),
            h('div', { class: 'inf-terms' }, pick('delivery', M.DELIVERY), pick('mode', M.SCRIPT), pick('kind', M.PAY, () => { amt.hidden = t.kind === 'product'; }), amt),
            h('div', { class: 'inf-terms2' }, txt('time', 'الساعة', { type: 'time' }), txt('place', 'المكان / ملاحظة للاستلام'), txt('deliverables', 'المطلوب منه (ستوري + ريل…)'))); }))
          : h('p', { class: 'muted small' }, 'لسه مفيش بلوجرز. اختارهم من تحت، أو من قايمة البلوجرز بالعلامة ✓.'),
        ro ? null : h('select', { onchange: e => { if (e.target.value) { chosen.add(e.target.value); drawPeople(); syncSections(); } } },
          h('option', { value: '' }, '+ ضيف بلوجر'), people.filter(p => !chosen.has(p.id)).map(p => h('option', { value: p.id }, p.name + (p.city ? ` (${p.city})` : '')))));
    };
    drawPeople();
    const sc = v.scripts || {};
    const scriptText = h('div', { class: 'inf-wide' }, h('h4', {}, 'السكريبتات'),
      h('label', { class: 'inf-f' }, h('span', {}, 'فكرة عامة للسكريبت (اختياري)'), h('textarea', { rows: 2, oninput: e => { v.script.text = e.target.value; } }, v.script.text || '')),
      h('div', { class: 'inf-scripts-box' },
        h('b', {}, '✍️ جدول السكريبتات'), v.id ? h('span', { class: 'pill' + (sc.status === 'approved' ? ' green' : sc.status === 'written' || sc.status === 'changes' ? ' red' : '') }, M.SCRIPT_STATUS[sc.status || 'draft'] + (sc.by === 'writer' && sc.writerName ? ' · ' + sc.writerName : '')) : null,
        v.id ? h('button', { type: 'button', class: 'primary', onclick: () => openScripts({ store, brandId: brand.id, id: v.id, onChange: () => draw() }) }, 'افتح الجدول')
          : h('span', { class: 'muted small' }, 'احفظ الكامبين الأول، وبعدها تملا الجدول بنفسك أو تبعته لكاتب المحتوى.')));
    const save = async () => {
      if (!String(v.name || '').trim()) { msg.textContent = '⚠️ اكتب اسم الكامبين.'; return; }
      if (!chosen.size) { msg.textContent = '⚠️ ضيف بلوجر واحد على الأقل.'; return; }
      const id = v.id || newId('k');
      const terms = Object.fromEntries([...chosen].map(pid => { const t = v.terms[pid] || lastTerms; return [pid, { delivery: t.delivery, mode: t.mode, kind: t.kind, amount: t.kind === 'product' ? null : M.n(t.amount), time: t.time || '', place: String(t.place || '').trim(), deliverables: String(t.deliverables || '').trim() }]; }));
      if (Object.values(terms).some(t => t.kind !== 'product' && !(t.amount > 0))) { msg.textContent = '⚠️ اكتب المبلغ للي واخد مبلغ.'; return; }
      const data = { name: String(v.name).trim(), brandId: v.brandId, date: v.date || '', terms,
        products: v.products.filter(x => x.name || x.sku).map(x => ({ name: x.name || '', sku: x.sku || '', qty: M.n(x.qty) || 1, cost: x.cost ?? null, price: x.price ?? null })),
        script: { mode: Object.values(terms).some(t => t.mode === 'script') ? 'script' : 'free', text: v.script.text || '' },
        notes: v.notes || '', closed: !!v.closed, deleted: false };
      await store.setMdoc(brand.id, 'influencers', 'campaigns', id, data);
      const camp = { id, ...data };
      // البلوجرز اللي في الكامبين: تحديث تعاوناتهم بنفس البيانات، والجداد يتعملهم تعاون، واللي اتشال يتلغي
      for (const c of campColl(camp)) {
        if (chosen.has(c.personId)) await store.setMdoc(brand.id, 'influencers', 'collabs', c.id, M.collabFromCampaign(camp, personById(c.personId) || { id: c.personId, name: c.personName }, c));
        else await store.setMdoc(brand.id, 'influencers', 'collabs', c.id, { stage: 'cancelled' });
      }
      await addToCampaign(camp, [...chosen]);
      store.log('influencers', `${item.id ? 'عدّل' : 'عمل'} كامبين ${camp.name} (${chosen.size} بلوجر)`, { brandId: camp.brandId });
      store.call('influencersRefresh', { brandId: brand.id }).catch(() => {});
      ui.sel.clear(); toast('✅ اتحفظ الكامبين'); ui.edit = null; ui.tab = 'collabs'; draw();
    };
    const sum = v.id ? M.campaignSummary(v, collabs, stats) : null;
    // المنتجات بتظهر بس لو المقابل فيه منتج
    const prodWrap = h('div', {}, h('h4', {}, 'المنتجات (للي واخد منتج)'), h('fieldset', { class: 'inf-plain', disabled: ro }, prodList));
    syncSections();
    return h('div', { class: 'inf-stack' },
      h('div', { class: 'chips' }, h('button', { class: 'btn', onclick: () => { ui.edit = null; draw(false); } }, '→ رجوع')),
      card(v.id ? `🎯 ${v.name}` : '🎯 كامبين جديد',
        sum ? h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('small', {}, 'البلوجرز'), h('b', {}, sum.count)), h('div', { class: 'kpi' }, h('small', {}, 'نزّلوا'), h('b', {}, sum.published)), h('div', { class: 'kpi' }, h('small', {}, 'التكلفة'), h('b', {}, cash(sum.cost)))) : null,
        h('fieldset', { class: 'inf-grid', disabled: ro },
          fld('اسم الكامبين', inp(v, ['name'], { placeholder: 'مثلًا: إطلاق المنتج الجديد — يناير' })),
          multiBrand ? fld('البراند', sel(v, 'brandId', Object.fromEntries(allBrands.map(b => [b.id, b.name])), { onpick: () => { if (!ro) loadCat(); } })) : null,
          fld('اليوم', inp(v, ['date'], { type: 'date' }))),
        h('h4', {}, `البلوجرز (${chosen.size})`), h('p', { class: 'muted small' }, 'لكل بلوجر: تغطية ولا إرسال للبيت، وسكريبت ولا ارتجال، والمقابل، والساعة والمكان والمطلوب منه.'), peopleBox,
        prodWrap,
        h('fieldset', { class: 'inf-grid', disabled: ro }, scriptText),
        h('fieldset', { class: 'inf-grid', disabled: ro }, fld('ملاحظات', h('textarea', { rows: 2, oninput: e => { v.notes = e.target.value; } }, v.notes || '')),
          v.id ? h('label', { class: 'check' }, inp(v, ['closed'], { type: 'checkbox', checked: !!v.closed }), ' الكامبين خلص (يتقفل)') : null),
        canEdit ? h('div', { class: 'chips' }, h('button', { class: 'primary', onclick: save }, v.id ? 'احفظ الكامبين' : 'اعمل الكامبين'), msg) : null));
  }

  // قايمة الكامبينات فوق التعاونات
  function campaignsBlock() {
    const list = campaigns.filter(c => !c.closed || ui.showClosed);
    return h('div', { class: 'card' },
      h('div', { class: 'inf-rec-head' }, h('b', {}, '🎯 الكامبينات'), h('span', { class: 'muted small' }, 'كذا بلوجر في نفس الوقت، وكل واحد بشروطه'),
        canEdit ? h('button', { class: 'primary', onclick: () => openCampaign({}) }, '+ كامبين') : null,
        campaigns.some(c => c.closed) ? h('button', { class: 'btn small', onclick: () => { ui.showClosed = !ui.showClosed; draw(false); } }, ui.showClosed ? 'خبّي اللي خلص' : 'اعرض اللي خلص') : null),
      list.length ? h('div', { class: 'inf-camps' }, list.map(c => { const s = M.campaignSummary(c, collabs, stats);
        return h('button', { class: 'inf-camp', onclick: () => openCampaign(c) },
          h('b', {}, c.name), h('small', { class: 'muted' }, [multiBrand ? brandName(c.brandId) : '', c.date, c.time, M.DELIVERY[c.delivery]?.split(' (')[0]].filter(Boolean).join(' · ')),
          h('span', {}, `${s.count} بلوجر · نزّل ${s.published}`),
          c.script?.mode === 'script' ? h('small', { class: c.scripts?.status === 'written' ? 'warn-text' : 'muted' }, '✍️ ' + M.SCRIPT_STATUS[c.scripts?.status || 'draft']) : null, c.closed ? h('small', { class: 'muted' }, 'خلص') : null); }))
        : h('p', { class: 'muted small' }, 'لسه مفيش كامبينات. علّم على كذا بلوجر من تاب «البلوجرز» ودوس «ضيفهم لكامبين»، أو دوس «+ كامبين».'));
  }

  function collabsTab() {
    const wrap = h('div', { class: 'inf-stack' });
    const list = h('div', {});
    const st = h('select', { onchange: e => { ui.stage = e.target.value; fill(); } }, h('option', { value: '' }, 'كل المراحل'), h('option', { value: 'late', selected: ui.stage === 'late' }, '⏰ المتأخر بس'),
      M.STAGES.map(([k, l]) => h('option', { value: k, selected: ui.stage === k }, l)));
    const q = h('input', { placeholder: 'بحث بالبلوجر أو العنوان أو الكود…', value: ui.q, oninput: e => { ui.q = e.target.value; fill(); } });
    wrap.append(campaignsBlock(), h('div', { class: 'filters' }, q, st, canEdit ? h('button', { class: 'btn', onclick: () => open('collab', { type: 'paid', stage: 'contacted', products: [], results: {}, brandId: newFor }) }, '+ تعاون لوحده') : null));
    function fill() {
      const s = ui.q.trim().toLowerCase(), today = riyadh();
      const rows = collabs.filter(c => (!ui.stage || (ui.stage === 'late' ? M.isOverdue(c, today) : c.stage === ui.stage))
        && (!s || [c.personName, c.title, c.couponCode].some(x => String(x || '').toLowerCase().includes(s))))
        .sort((a, b) => (b.dueDate || b.at || '').localeCompare(a.dueDate || a.at || ''));
      list.replaceChildren(rows.length ? collabTable(rows) : empty(collabs.length ? 'مفيش نتايج.' : 'لسه مفيش تعاونات.'));
    }
    fill(); wrap.append(list);
    return wrap;
  }

  function collabForm(item) {
    const v = structuredClone(item); v.products ||= []; v.results ||= {}; v.brandId ||= v.id ? brand.id : newFor; v.script ||= { mode: '', text: '' };
    v.videos = v.videos?.length ? v.videos : v.contentUrl ? [{ url: v.contentUrl }] : [];
    const ro = !canEdit;
    const msg = h('span', { class: 'small' });
    const costBox = h('div', { class: 'kpis' });
    const recalc = () => {
      const r = M.couponResult(v, stats), x = M.roi(v, stats);
      costBox.replaceChildren(
        h('div', { class: 'kpi' }, h('small', {}, 'التكلفة الكاملة'), h('b', {}, cash(M.collabCost(v, stats))), h('small', { class: 'muted' }, `منتجات ${cash(M.productsCost(v))}`)),
        h('div', { class: 'kpi' }, h('small', {}, 'مبيعات الكود'), h('b', {}, cash(r.revenue)), h('small', { class: 'muted' }, `${r.orders} طلب${r.source === 'orders' ? ' · من الطلبات' : r.source === 'manual' ? ' · مكتوبة بالإيد' : ''}`)),
        h('div', { class: 'kpi' }, h('small', {}, 'العائد'), h('b', {}, x ? '×' + x : '—')));
    };
    const live = el => { el.addEventListener('input', recalc); el.addEventListener('change', recalc); return el; };
    // ربط اختياري بحملة إعلانات: القايمة من حملات آخر 60 يوم؛ لو القسم مش متاح للشخص بيكتب اسم الحملة بإيده
    const adBox = h('div', {}, h('span', { class: 'muted small' }, 'بيحمّل الحملات…'));
    const adManual = () => adBox.replaceChildren(h('input', { value: v.adCampaign?.name || '', placeholder: 'اسم الحملة (اختياري)', disabled: ro,
      oninput: e => { const t = e.target.value.trim(); v.adCampaign = t ? { id: 'name:' + t, name: t, platform: '' } : null; } }));
    (async () => {
      try {
        const to = riyadh(), from = new Date(Date.parse(to) - 60 * 864e5).toISOString().slice(0, 10);
        const r = await store.call('adsDashboard', { brandId: v.brandId || brand.id, from, to });
        const list = (r.campaigns || []).map(c => ({ id: String(c.campaignId), name: c.name || String(c.campaignId), platform: c.platform }));
        if (v.adCampaign?.id && !list.some(c => c.id === v.adCampaign.id)) list.unshift(v.adCampaign);
        if (!list.length) return adManual();
        adBox.replaceChildren(h('select', { disabled: ro, onchange: e => { v.adCampaign = list.find(c => c.id === e.target.value) || null; } },
          h('option', { value: '' }, 'من غير ربط'), list.map(c => h('option', { value: c.id, selected: v.adCampaign?.id === c.id }, `${c.platform ? c.platform + ' · ' : ''}${c.name}`))));
      } catch { adManual(); }
    })();
    const personSel = h('select', { onchange: e => { v.personId = e.target.value; v.personName = personById(v.personId)?.name || ''; } },
      h('option', { value: '' }, '— اختار البلوجر —'), people.map(p => h('option', { value: p.id, selected: v.personId === p.id }, p.name + (p.city ? ` (${p.city})` : ''))));
    const prodList = h('div', {});
    // كتالوج المنتجات: اختار المنتج بالاسم أو الكود، والكود والتكلفة بيتملوا لوحدهم (ولو التكلفة فاضية السيرفر بيجيبها بالكود)
    const dl = h('datalist', { id: 'inf-cat' });
    let cat = [];
    const loadCat = () => getCatalog(v.brandId).then(c => { cat = c; dl.replaceChildren(...cat.map(x => h('option', { value: x.name }, x.sku))); });
    if (!ro) loadCat();
    const fromCat = (x, val, row) => {
      const m = cat.find(c => c.name === val || (c.sku && c.sku.toLowerCase() === String(val).trim().toLowerCase())); if (!m) return;
      x.name = m.name; x.sku = m.sku; if (x.cost == null || x.cost === '') x.cost = m.cost; x.price = m.price;
      const ins = row.querySelectorAll('input'); ins[0].value = x.name; ins[1].value = x.sku; ins[3].value = x.cost ?? ''; recalc();
    };
    const drawProducts = () => prodList.replaceChildren(dl, ...v.products.map((x, i) => { const row = h('div', { class: 'inf-plat' },
      inp(x, ['name'], { placeholder: 'المنتج (من الكتالوج أو اكتبه)', list: 'inf-cat', onchange: e => fromCat(x, e.target.value, row) }),
      inp(x, ['sku'], { placeholder: 'الكود', dir: 'ltr', size: 10, onchange: e => fromCat(x, e.target.value, row) }),
      live(inp(x, ['qty'], { placeholder: 'العدد', inputmode: 'numeric', dir: 'ltr', size: 4 })), live(inp(x, ['cost'], { placeholder: 'تكلفة الواحدة', inputmode: 'decimal', dir: 'ltr', size: 8 })),
      x.price ? h('small', { class: 'muted' }, 'سعر البيع ' + cash(x.price)) : null,
      ro ? null : h('button', { class: 'btn small', onclick: () => { v.products.splice(i, 1); drawProducts(); recalc(); } }, '✕')); return row; }),
      ro ? '' : h('button', { class: 'btn small', onclick: () => { v.products.push({ qty: 1 }); drawProducts(); } }, '+ منتج'));
    drawProducts(); recalc();

    const save = async () => {
      if (!v.personId) { msg.textContent = '⚠️ اختار البلوجر.'; return; }
      if (v.paid && !v.paidAt) v.paidAt = riyadh();
      v.couponCode = M.code(v.couponCode) || null;
      for (const k of ['fee', 'shipCost', 'commissionPct']) v[k] = v[k] === '' || v[k] == null ? null : M.n(v[k]);
      v.products = v.products.filter(x => x.name || x.sku).map(x => ({ name: x.name || '', sku: x.sku || '', qty: M.n(x.qty) || 1, cost: x.cost === '' || x.cost == null ? null : M.n(x.cost), price: x.price ?? null }));
      for (const k of ['views', 'likes', 'comments', 'clicks', 'orders', 'revenue']) v.results[k] = v.results[k] === '' || v.results[k] == null ? null : M.n(v.results[k]);
      v.videos = cleanVideos(v.videos); v.contentUrl = v.videos[0]?.url || null;
      if (['published', 'done'].includes(v.stage) && !v.publishedAt) v.publishedAt = riyadh();
      const id = v.id || newId('c'); const { id: _, at, by, ...data } = v;
      if (!isMgr) { delete data.paid; delete data.paidAt; }
      await store.setMdoc(brand.id, 'influencers', 'collabs', id, { ...data, deleted: false });
      if (v.personId && v.stage !== 'cancelled' && ['agreed', 'shipped', 'waiting', 'published', 'done'].includes(v.stage) && personById(v.personId)?.status !== 'active')
        await store.setMdoc(brand.id, 'influencers', 'people', v.personId, { status: 'active' });
      store.log('influencers', `${item.id ? 'عدّل' : 'سجّل'} تعاون مع ${v.personName}: ${M.STAGE_LABEL[v.stage]}`, { brandId: brand.id });
      await pullVideos('collab', id, v.videos);
      store.call('influencersRefresh', { brandId: brand.id }).catch(() => {});
      toast('✅ اتحفظ'); ui.edit = null; draw();
    };
    const del = async () => {
      if (!await uiConfirm('تمسح التعاون ده؟', { ok: 'امسح', danger: true })) return;
      await store.setMdoc(brand.id, 'influencers', 'collabs', v.id, { deleted: true });
      store.log('influencers', `مسح تعاون مع ${v.personName}`, { brandId: brand.id });
      store.call('influencersRefresh', { brandId: brand.id }).catch(() => {});
      ui.edit = null; draw();
    };
    const tot = M.collabMetrics(item);
    const scriptBox = h('label', { class: 'inf-f inf-wide', hidden: v.script.mode !== 'script' }, h('span', {}, 'نص السكريبت'), h('textarea', { rows: 3, oninput: e => { v.script.text = e.target.value; } }, v.script.text || ''));
    return h('div', { class: 'inf-stack' },
      h('div', { class: 'chips' }, h('button', { class: 'btn', onclick: () => { ui.edit = null; draw(false); } }, '→ رجوع')),
      card(v.id ? `تعاون مع ${v.personName || ''}` : 'تعاون جديد', costBox,
        h('fieldset', { class: 'inf-grid', disabled: ro },
          fld('البلوجر', personSel), fld('العنوان (زي: إطلاق المنتج الجديد)', inp(v, ['title'])),
          multiBrand ? fld('البراند', sel(v, 'brandId', Object.fromEntries(allBrands.map(b => [b.id, b.name])), { onpick: () => { if (!ro) loadCat(); } })) : null,
          v.campaignId ? fld('الكامبين', h('button', { type: 'button', class: 'chip', onclick: () => { const c = campaigns.find(x => x.id === v.campaignId); if (c) openCampaign(c); } }, '🎯 ' + (v.campaignName || 'افتح الكامبين'))) : null,
          fld('الاستلام', sel(v, 'delivery', { '': '—', ...M.DELIVERY })), fld('ميعاد الحضور / الاستلام', inp(v, ['visitAt'], { type: 'datetime-local' })), fld('المكان', inp(v, ['place'])),
          fld('السكريبت', sel(v.script, 'mode', { '': '—', ...M.SCRIPT }, { onpick: k => { scriptBox.hidden = k !== 'script'; } })), scriptBox,
          fld('النوع', sel(v, 'type', M.COLLAB_TYPES)), fld('المرحلة', sel(v, 'stage', M.STAGE_LABEL)),
          fld('المنصة', sel(v, 'platform', { '': '—', ...Object.fromEntries(Object.entries(M.PLATFORMS).map(([k, P]) => [k, P.label])) })),
          fld('المطلوب (ستوري + ريل…)', inp(v, ['deliverables'])),
          fld('ميعاد النشر المتفق عليه', inp(v, ['dueDate'], { type: 'date' })), fld('اتنشر يوم', inp(v, ['publishedAt'], { type: 'date' }))),
        h('h4', {}, 'التكلفة: منتجات اتبعتت و/أو مبلغ'), h('p', { class: 'muted small' }, 'اختار المنتج من الكتالوج وتكلفته بتتسحب لوحدها (لو ليها تكلفة في المنتجات أو الحسابات). المبلغ يتكتب في «الأجر» تحت.'), h('fieldset', { class: 'inf-plain', disabled: ro }, prodList),
        h('h4', {}, 'الفلوس'),
        h('fieldset', { class: 'inf-grid', disabled: ro },
          fld(`الأجر (${cur})`, live(inp(v, ['fee'], { inputmode: 'decimal', dir: 'ltr' }))), fld('تكلفة الشحن', live(inp(v, ['shipCost'], { inputmode: 'decimal', dir: 'ltr' }))),
          fld('كود الخصم', live(inp(v, ['couponCode'], { dir: 'ltr', placeholder: 'LULU10' }))), fld('عمولة % على مبيعات الكود', live(inp(v, ['commissionPct'], { inputmode: 'decimal', dir: 'ltr' })))),
        isMgr ? h('div', { class: 'inf-grid' },
          h('label', { class: 'check' }, inp(v, ['paid'], { type: 'checkbox', checked: !!v.paid }), ' اتدفع'), fld('يوم الدفع', inp(v, ['paidAt'], { type: 'date' })),
          h('p', { class: 'muted small' }, brand.modules?.influencers?.noAccounting ? '' : 'لما يتعلّم «اتدفع» التكلفة الكاملة بتنزل في الحسابات كمصروف تسويق يوم الدفع.'))
          : v.paid ? h('p', {}, `✅ اتدفع ${v.paidAt || ''}`) : null,
        h('h4', {}, 'الإعلانات (اختياري)'),
        h('p', { class: 'muted small' }, 'لو التعاون ده تبع حملة إعلانات اربطه بيها: تكلفته ومبيعات كوده هيظهروا جنب صرف الحملة في داشبورد الإعلانات.'),
        h('div', { class: 'inf-grid' }, fld('حملة الإعلانات', adBox),
          h('label', { class: 'check' }, inp(v, ['adUsable'], { type: 'checkbox', checked: !!v.adUsable, disabled: ro }), ' المحتوى ينفع يتعمل عليه إعلان')),
        h('h4', {}, '🎬 الفيديوهات اللي نزلها'),
        h('p', { class: 'muted small' }, 'حط لينك كل فيديو نزله للتعاون ده. المشاهدات واللايكات والتعليقات والمشاركات بتتسحب لوحدها بعد الحفظ، وبتتحدث كل يوم لمدة 45 يوم من النشر.'),
        h('fieldset', { disabled: ro }, videoEditor(v.videos, ro)),
        tot.videos ? h('div', { class: 'kpis' }, M.VIDEO_KEYS.filter(k => tot[k] != null).map(k => h('div', { class: 'kpi' }, h('small', {}, M.VIDEO_LABELS[k]), h('b', {}, fmtN(tot[k])), h('small', { class: 'muted' }, `مجموع ${tot.videos} فيديو`)))) : null,
        v.id && canEdit && v.videos.length ? h('button', { class: 'btn small', onclick: async e => { e.target.disabled = true; await pullVideos('collab', v.id, v.videos, true); await load(); open('collab', collabs.find(c => c.id === v.id) || item); } }, '🔄 حدّث الأرقام دلوقتي') : null,
        h('h4', {}, '📚 الفيديو الخام'),
        h('p', { class: 'muted small' }, 'الفيديو اللي البلوجر بعته قبل النشر (أو بعد المونتاج) بيترفع على درايف البراند ويظهر في «المكتبة».'),
        (() => { const mine = v.id ? media.filter(m => m.collabId === v.id) : [];
          return h('div', {}, mine.length ? h('div', { class: 'md-grid' }, mine.map(m => mediaCard(m))) : null,
            !v.id ? h('p', { class: 'muted small' }, 'احفظ التعاون الأول وبعدين ارفع.')
            : canEdit && v.personId ? uploadBox({ store, brand, people, toast, fixed: { personId: v.personId, collabId: v.id, product: (v.products || []).map(x => x.name).filter(Boolean).join('، ') }, onDone: async () => { await load(); open('collab', collabs.find(c => c.id === v.id) || item); } }) : null); })(),
        h('h4', {}, 'النتايج'),
        h('fieldset', { class: 'inf-grid', disabled: ro },
          fld('ضغطات على اللينك', inp(v, ['results', 'clicks'], { inputmode: 'numeric', dir: 'ltr' })),
          fld('طلبات (لو مش بالكود)', live(inp(v, ['results', 'orders'], { inputmode: 'numeric', dir: 'ltr', placeholder: 'تلقائي من الكود' }))),
          fld('مبيعات (لو مش بالكود)', live(inp(v, ['results', 'revenue'], { inputmode: 'decimal', dir: 'ltr', placeholder: 'تلقائي من الكود' })))),
        h('h4', {}, 'التقييم'),
        h('fieldset', { class: 'inf-grid', disabled: ro },
          fld('التقييم', sel(v, 'rating', { '': '—', 5: '★★★★★ ممتاز', 4: '★★★★ كويس جدًا', 3: '★★★ عادي', 2: '★★ ضعيف', 1: '★ مش هنكرر' })),
          fld('ملاحظات (الالتزام، جودة المحتوى، التفاعل…)', h('textarea', { rows: 3, oninput: e => { v.notes = e.target.value; } }, v.notes || ''))),
        canEdit ? h('div', { class: 'chips' }, h('button', { class: 'primary', onclick: save }, 'احفظ'), isMgr && v.id ? h('button', { class: 'btn', onclick: del }, 'امسح') : null, msg) : null));
  }

  // ─────────── الاستيراد ───────────
  function importTab() {
    const ta = h('textarea', { rows: 10, placeholder: 'انسخ الجدول من إكسل أو جوجل شيت (مع صف العناوين) والصقه هنا', style: 'width:100%' });
    const out = h('div', {});
    let parsed = null;
    const preview = () => {
      parsed = M.parseImport(ta.value, people);
      if (parsed.error) return out.replaceChildren(h('p', { class: 'err' }, '⚠️ ' + parsed.error));
      out.replaceChildren(h('p', {}, `هيتضاف ${parsed.people.length} بلوجر${parsed.dupes ? ` · ${parsed.dupes} موجودين قبل كده هيتسابوا` : ''}${parsed.skipped ? ` · ${parsed.skipped} صف فاضي` : ''}.`),
        parsed.people.length ? h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['الاسم', 'الحسابات', 'المدينة', 'التواصل', 'التحقق'].map(x => h('th', {}, x)))),
          h('tbody', {}, parsed.people.slice(0, 200).map(p => h('tr', {}, h('td', {}, p.name), h('td', {}, platChips(p)), h('td', {}, p.city || '—'), h('td', { dir: 'ltr' }, p.contact || '—'), h('td', {}, M.VERIFY[p.verify])))))) : null,
        parsed.people.length ? h('button', { class: 'primary', onclick: go }, `ضيف ${parsed.people.length} بلوجر`) : null);
    };
    async function go(e) {
      e.target.disabled = true;
      let i = 0;
      for (const p of parsed.people) { await store.setMdoc(brand.id, 'influencers', 'people', newId('p'), p); i++; if (i % 10 === 0) e.target.textContent = `بيضيف… ${i}`; }
      store.log('influencers', `استورد ${i} بلوجر من شيت`, { brandId: brand.id });
      store.call('influencersRefresh', { brandId: brand.id }).catch(() => {});
      toast(`✅ اتضاف ${i}`); ui.tab = 'people'; draw();
    }
    return card('استيراد بلوجرز من شيت',
      h('p', { class: 'muted' }, 'بيتعرّف لوحده على أعمدة: الاسم، حساب تيك توك/إنستجرام/سناب، رابط الحساب، الجوال، المدينة، عدد المتابعين، حالة التحقق، ملاحظات. اللي موجود قبل كده (نفس اليوزر أو الجوال) مابيتكررش.'),
      ta, h('div', { class: 'chips' }, h('button', { class: 'btn', onclick: preview }, 'عاين')), out);
  }

  // ─────────── الباك أب ───────────
  function backupTab() {
    const st = brand.storage || {}, sheet = st.drive && st.drive.backup !== false && st.copySheet || st.sheet;
    const msg = h('p', {});
    const run = async e => {
      e.target.disabled = true; msg.textContent = 'بياخد باك أب…';
      try {
        const r = await store.call('influencersRefresh', { brandId: brand.id, force: true });
        msg.textContent = r.backup?.ok ? `✅ اتاخد: ${r.backup.people} بلوجر و${r.backup.collabs} تعاون.` : '⚠️ ' + (r.backup?.error || 'الباك أب ماتمّش.');
      } catch (err) { msg.textContent = '⚠️ ' + err.message; }
      e.target.disabled = false;
    };
    return card('🗄️ الباك أب',
      h('p', {}, 'البيانات الأساسية على Firebase. نسخة منها بتتكتب بعد كل تعديل ومرة كل يوم الساعة 3 الفجر في شيت ', sheet?.url ? h('a', { href: sheet.url, target: '_blank', rel: 'noopener' }, `«باك أب - ${brand.name}»`) : `«باك أب - ${brand.name}»`, ' في تابين «البلوجرز» و«التعاونات».'),
      !sheet?.url ? h('p', { class: 'err' }, 'شيت الباك أب للبراند ده لسه مااتعملش (إدارة البراند ← إعدادات مدير النظام ← الملفات والباك أب).') : null,
      backup ? h('p', { class: 'muted' }, backup.ok ? `آخر باك أب: ${new Date(backup.at).toLocaleString('ar-EG-u-nu-latn')} (${backup.people} بلوجر، ${backup.collabs} تعاون)` : `آخر محاولة ${new Date(backup.at).toLocaleString('ar-EG-u-nu-latn')} فشلت: ${backup.error}`) : h('p', { class: 'muted' }, 'لسه مااتاخدش باك أب.'),
      h('button', { class: 'primary', onclick: run }, 'باك أب دلوقتي'), msg);
  }

  await draw();
  const scope = focus && multiBrand ? h('p', { class: 'muted small' }, `بتشوف كامبينات وتعاونات ${focus.name} بس، وقايمة البلوجرز واحدة لكل البراندات. `, h('a', { href: '#/all/influencers' }, 'اعرض كل البراندات')) : null;
  return h('div', { class: 'inf' }, bar, scope, body);
}
