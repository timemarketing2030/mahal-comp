// الموظف المثالي: درجة شهرية من 100 لكل موظف بأرقام دوره قدام التارجت + الحضور + تقييم المدير.
// القواعد في rules.js (افتراضي) + brands/<b>/m/star/config/rules (تعديلات البراند).
// أرقام الشهر: m/star/inputs/<ym> (المدير بس) · النتيجة المنشورة: m/star/months/<ym> (للكل) + m/star/people/<email>/months/<ym> (لصاحبها).
import { h, card, empty } from '../../core/ui.js';
import { uiConfirm } from '../../core/dialog.js';
import { mergeRules, starRolesOf, scoreMonth, combineCentral, winners, attendanceFromSessions, workDaysIn, localParts, rewardText, DEFAULT_RULES } from './rules.js';
import { roleIn } from '../../core/permissions.js';
import { brandSuccess, successText, managersOf } from './brand-success.js';

// الإعدادات العامة (الأوزان والسقف وأيام الشغل والدوام والمكافأة) واحدة للمنصة كلها ومدير النظام بيظبطها،
// ومتخزنة في مستند المنصة (starRules). أرقام كل دور وتارجته وحجم شغله بتفضل لكل براند.
const GENERAL = ['weights', 'cap', 'minDays', 'shiftStart', 'shiftEnd', 'tz', 'workDays', 'visibility', 'reward', 'trackSince', 'successMargin'];
const pick = (o, keys) => Object.fromEntries(keys.filter(k => o?.[k] !== undefined).map(k => [k, o[k]]));
const parse = j => { try { return JSON.parse(j || '{}'); } catch { return {}; } };

const ui = { tab: 'rank', ym: null };
const ymOf = (d = new Date(), tz = DEFAULT_RULES.tz) => localParts(d, tz).ymd.slice(0, 7);
const prevYm = ym => { const [y, m] = ym.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const nextYm = ym => { const [y, m] = ym.split('-').map(Number); return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`; };
const ymLabel = ym => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { month: 'long', year: 'numeric' }).format(new Date(ym + '-15T12:00:00Z'));
const fmt = v => v == null ? '—' : (Math.round(v * 10) / 10).toString();
const pct = r => r == null ? '—' : Math.round(r * 100) + '%';
const color = s => s == null ? '' : s >= 85 ? 'good' : s >= 65 ? 'mid' : 'low';

export async function render(ctx) {
  const { store, brand, member, role } = ctx;
  const canEdit = !!(member.isAdmin || (!member.isOwner && role === 'manager'));
  const canGeneral = !!member.isAdmin; // الإعدادات العامة والنشر المركزي: مدير النظام
  const canReward = !!(member.isAdmin || member.isOwner); // المكافأة: مدير النظام والمالك
  const isBoss = !!(member.isAdmin || member.isOwner || role === 'manager');
  // المالك (صاحب الشغل) مابيشوفش القواعد والأوزان وأرقام الشهر: بيشوف ملخص بسيط لكل واحد بس.
  // مدير النظام هو اللي بيظبط القواعد.
  const friendly = !!(member.isOwner && !member.isAdmin);
  ui.ym ||= ymOf();
  const toast = msg => { const t = h('div', { class: 'ff-toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 3500); };

  const getDoc = async (coll, id) => (await store.mdocs(brand.id, 'star', coll).catch(() => [])).find(d => d.id === id) || null;
  const saved0 = (await getDoc('config', 'rules')) || {};
  // القواعد بتتحفظ نص JSON (الحفظ بيدمج، فالمسح والرجوع للافتراضي مايشتغلوش على خريطة)
  const over = parse(saved0.json);
  const ws = await store.workspace().catch(() => ({}));
  const central = parse(ws?.starRules);
  const rulesFor = o => mergeRules({ ...o, ...pick(central, GENERAL) });
  let rules = rulesFor(over);
  const centralRules = () => mergeRules(pick({ ...pick(over, GENERAL), ...central }, GENERAL));
  // البراندات اللي الشخص ده يشوف ترتيبها (المركزي = كلهم لمدير النظام والمالك، ومدير البراند براندات فريقه)
  const myBrands = () => (ctx.brands || [brand]).filter(b => member.isAdmin || member.isOwner || roleIn(member, b.id, 'star') === 'manager');

  let membersP = null;
  const members = () => (membersP ||= store.members().catch(() => []));
  async function people(R = rules, B = brand) {
    return (await members()).map(m => ({ email: m.email, name: m.name || m.email, roles: starRolesOf(R, m, B) })).filter(p => p.roles.length);
  }
  const attCache = {};
  function attendance(ym) {
    if (!store.sessions) return Promise.resolve(null);
    return (attCache[ym] ||= (async () => {
      try {
        const from = ym + '-01T00:00:00Z', to = nextYm(ym) + '-01T00:00:00Z';
        return attendanceFromSessions(rules, await store.sessions({ since: from, from, to }), ym, { people: (await members()).map(m => m.email) });
      } catch { return null; }
    })());
  }
  const dropNull = o => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v != null));
  // الاستوديو (لو البراند ليه استوديو شغال): مرة واحدة لكل شهر، ولو الشخص مش داخل الاستوديو بيرجع null من غير ما يوقف الحساب
  const studioCache = {};
  function contentNumbers(ym, B) {
    if (!(B.modules?.content?.enabled && (B.modules?.content?.legacyUrl || B.modules?.content?.native))) return Promise.resolve(null);
    return (studioCache[B.id + ym] ||= import('../content/score.js').then(m => m.starInputs(store, ym, B)).catch(() => null));
  }
  // أرقام براند واحد للشهر (R/B: قواعد وبراند تاني غير المفتوح، للترتيب المركزي)
  async function compute(ym, B = brand, R = rules) {
    const get = async (coll, id) => (await store.mdocs(B.id, 'star', coll).catch(() => [])).find(d => d.id === id) || null;
    const [ppl, inputDoc, auto] = await Promise.all([people(R, B), get('inputs', ym), attendance(ym)]);
    const input = structuredClone(inputDoc || {});
    // الحضور من سجل الدخول، ولو المدير كتب رقم بإيده بيغلب
    if (auto) for (const [e, a] of Object.entries(auto)) input.attendance = { ...input.attendance, [e]: { ...a, ...(input.attendance?.[e] || {}) } };
    // أرقام المحتوى من استوديو البراند (سلّم كام، في الميعاد، الجودة، الأفكار، سرعة الرد، رجعله كام): تلقائي، والمدير لو كتب رقم بإيده بيغلب
    const studio = await contentNumbers(ym, B);
    if (studio) for (const p of ppl.filter(x => x.roles.includes('content'))) {
      const c = studio[p.email.toLowerCase()]; if (!c) continue;
      const { name, returned, ...nums } = c;
      const auto = Object.fromEntries(Object.entries(nums).filter(([, v]) => v != null));
      input.numbers = { ...input.numbers, [p.email]: { ...input.numbers?.[p.email], content: { ...auto, ...dropNull(input.numbers?.[p.email]?.content) } } };
      if (returned != null && input.penalties?.[p.email]?.content?.returned == null)
        input.penalties = { ...input.penalties, [p.email]: { ...input.penalties?.[p.email], content: { ...input.penalties?.[p.email]?.content, returned } } };
      (input.autoNumbers ||= {})[p.email] = auto;
    }
    const wd = workDaysIn(R, ym);
    const final = ym < ymOf();
    return { ppl, input, rows: scoreMonth(R, ppl, input, { workDays: wd, final }), wd, final, autoAttendance: !!auto };
  }
  // الترتيب المركزي: كل براند بقواعد أدواره، وبعدين كل واحد درجة واحدة على المطلوب منه في كل أدواره
  async function computeCentral(ym) {
    const bs = myBrands();
    const parts = await Promise.all(bs.map(async B => {
      const R = B.id === brand.id ? rules : rulesFor(parse((await store.mdocs(B.id, 'star', 'config').catch(() => [])).find(d => d.id === 'rules')?.json));
      const c = await compute(ym, B, R);
      return { brand: { id: B.id, name: B.name }, rules: R, rows: c.rows, loads: c.input.loads || {}, c };
    }));
    const CR = centralRules();
    const final = ym < ymOf();
    return { rows: combineCentral(CR, parts, { final }), parts, final, wd: workDaysIn(CR, ym), autoAttendance: parts.some(p => p.c.autoAttendance), brands: bs };
  }

  const bar = h('div', { class: 'tabs' });
  const body = h('div', {});
  const monthNav = () => h('div', { class: 'star-month' },
    h('button', { class: 'btn', onclick: () => { ui.ym = prevYm(ui.ym); draw(); } }, '→'),
    h('b', {}, ymLabel(ui.ym)),
    h('button', { class: 'btn', disabled: ui.ym >= ymOf(), onclick: () => { ui.ym = nextYm(ui.ym); draw(); } }, '←'));

  async function draw() {
    const tabs = friendly ? [['rank', '🏆 الفريق الشهر ده']]
      : [['rank', '🏆 الترتيب'], ...(canEdit ? [['input', '📝 أرقام الشهر']] : []), ['rules', canEdit || canReward ? '⚙️ القواعد' : '📋 القواعد']];
    if (!tabs.some(([k]) => k === ui.tab)) ui.tab = 'rank';
    bar.replaceChildren(...tabs.map(([k, l]) => h('button', { class: k === ui.tab ? 'on' : '', onclick: () => { ui.tab = k; draw(); } }, l)));
    body.replaceChildren(h('div', { class: 'muted' }, 'جاري التحميل…'));
    try {
      body.replaceChildren(ui.tab === 'input' ? await inputTab() : ui.tab === 'rules' ? rulesTab() : friendly ? await rankFriendly() : isBoss ? await rankBoss() : await rankMine());
    } catch (e) { body.replaceChildren(empty('⚠️ ' + e.message)); }
  }

  // ─────────── الترتيب (المدير) ───────────
  async function rankBoss() {
    const { rows, final, wd, autoAttendance, brands: bs, parts } = await computeCentral(ui.ym);
    const pub = await getDoc('months', ui.ym);
    const w = winners(rows);
    const wrap = h('div', { class: 'star-stack' });
    wrap.append(card(null, monthNav(),
      h('p', {}, '🌍 ترتيب واحد ', bs.length > 1 ? `لكل البراندات (${bs.map(b => b.name).join('، ')})` : `لفريق ${bs[0]?.name || brand.name}`,
        '. كل واحد بيتقيّم على المطلوب منه هو بس: نسبة إنجازه في كل دور ليه، موزونة بحجم الشغل.'),
      h('p', { class: 'muted' }, `أيام الشغل ${final ? 'في الشهر' : 'لحد النهارده'}: ${wd} · الحضور ${autoAttendance ? 'من سجل الدخول' : 'بيتكتب في «أرقام الشهر» لحد ما سجل الدخول يشتغل'} · ${final ? 'الشهر خلص' : 'الترتيب بيتحدث لحظيًا'}`),
      pub ? h('p', {}, `✅ النتيجة اتنشرت ${new Date(pub.publishedAt).toLocaleDateString('ar-EG-u-nu-latn')}`) : null));
    if (!rows.length) { wrap.append(empty('مفيش موظفين ليهم أدوار في أقسام البراند ده لسه. الأدوار بتيجي من صلاحيات الفريق في الإدارة.')); return wrap; }
    if (w.star) wrap.append(card('🌟 الموظف المثالي' + (final ? '' : ' (لحد دلوقتي)'),
      h('div', { class: 'star-winner' }, h('b', {}, w.star.name), h('span', { class: 'star-score ' + color(w.star.score) }, fmt(w.star.score))),
      h('div', { class: 'chips' }, Object.values(w.roles).map(x => h('span', { class: 'chip' }, `⭐ ${x.role}: ${x.name} (${fmt(x.score)})`))),
      rewardText(rules.reward) ? h('p', { class: 'muted' }, '🎁 ' + rewardText(rules.reward)) : null));

    const tbody = h('tbody', {});
    for (const r of rows) {
      const det = h('tr', { class: 'star-det', hidden: true }, h('td', { colspan: 8 }, detail(r)));
      const multi = bs.length > 1;
      tbody.append(h('tr', { class: 'star-row', onclick: () => { det.hidden = !det.hidden; } },
        h('td', {}, r.rank ? ['🥇', '🥈', '🥉'][r.rank - 1] || r.rank : '—'),
        h('td', {}, h('b', {}, r.name), h('div', { class: 'muted' }, r.roles.map(x => `${x.label}${multi ? ' (' + x.brandName + ')' : ''} ${pct(x.done)}`).join(' · '))),
        h('td', {}, h('span', { class: 'star-score ' + color(r.score) }, fmt(r.score)), r.partial ? h('small', { class: 'muted' }, ' ناقص') : null),
        h('td', {}, fmt(r.rolePart), h('small', { class: 'muted' }, '/' + rules.weights.role)),
        h('td', {}, fmt(r.attendancePart), h('small', { class: 'muted' }, '/' + rules.weights.attendance)),
        h('td', {}, r.managerStars == null ? '—' : '★'.repeat(Math.max(0, Math.min(5, Math.round(r.managerStars))))),
        h('td', {}, r.penaltyPoints ? h('span', { dir: 'ltr' }, '−' + r.penaltyPoints) : '—'),
        h('td', {}, r.eligible ? '' : h('small', { class: 'muted' }, r.why))), det);
    }
    wrap.append(h('div', { class: 'table-wrap' }, h('table', { class: 'star-table' },
      h('thead', {}, h('tr', {}, ['', 'الموظف', 'الدرجة', 'أرقام الدور', 'الحضور', 'تقييم المدير', 'خصومات', ''].map(x => h('th', {}, x)))), tbody)));
    wrap.append(h('p', { class: 'muted' }, 'دوس على أي موظف تشوف تفاصيل درجته.'));

    wrap.append(successCard(rows) || '');
    if (canGeneral) wrap.append(card('نشر النتيجة',
      h('p', { class: 'muted' }, final ? 'النشر بيقفل نتيجة الشهر لكل البراندات: كل موظف يشوف درجته وتفاصيلها، والكل يشوف الفايزين' + (rules.visibility === 'all' ? ' والترتيب كامل' : '') + '، ويوصلهم إشعار.' : 'الشهر لسه ماخلصش. تقدر تنشر بعد ما يخلص (يوم 1).'),
      h('button', { class: 'btn primary', disabled: !final, onclick: () => publish(rows, w, parts) }, pub ? 'انشر تاني (تحديث)' : 'انشر نتيجة الشهر')));
    else if (canEdit) wrap.append(h('p', { class: 'muted' }, 'النتيجة بينشرها مدير النظام أول الشهر للكل مرة واحدة.'));
    return wrap;
  }

  // نجاح البراند لكل مدير براند: برّه الترتيب، وللمالك ومدير النظام بس (فيه الربح)
  function successCard(rows) {
    if (!(member.isAdmin || member.isOwner)) return null;
    const box = h('div', { class: 'star-stack' });
    const ym = ui.ym, today = localParts(new Date(), rules.tz).ymd, [y, m] = ym.split('-').map(Number);
    const to = ym === today.slice(0, 7) ? today : `${ym}-${new Date(Date.UTC(y, m, 0)).getUTCDate()}`;
    (async () => {
      const all = await members(), bs = myBrands().filter(b => managersOf(all, b.id).length);
      if (!bs.length) return;
      const acc = bs.filter(b => b.modules?.accounting?.enabled);
      const r = acc.length ? await store.call('accountingSummary', { brandIds: acc.map(b => b.id), from: ym + '-01', to }).catch(() => null) : null;
      const list = bs.map(b => ({ m: managersOf(all, b.id), s: brandSuccess({ brand: b, sum: r?.brands.find(x => x.brandId === b.id), rows, managers: managersOf(all, b.id).map(x => x.email), to, marginTarget: rules.successMargin }) }));
      box.append(card('👑 نجاح البراند (لمدير البراند)',
        h('p', { class: 'muted small' }, 'رقم لوحده برّه ترتيب الموظفين، وبيبان للمالك ومدير النظام بس: المبيعات قدام التارجت لحد النهارده، وصافي الربح، ومتوسط أداء الفريق، بوزن متساوي.'),
        h('ul', { class: 'list' }, list.map(({ m, s }) => h('li', {}, h('div', {}, h('b', {}, m.map(x => x.name || x.email).join('، ')), ' · ', s.brandName, h('div', { class: 'muted small' }, successText(s))),
          h('span', { class: 'star-score ' + color(s.score) }, fmt(s.score)))))));
    })().catch(() => {});
    return box;
  }

  // ─────────── ملخص ظريف (مدير النظام): من غير أوزان ولا نقط ───────────
  async function rankFriendly() {
    const { rows, final } = await computeCentral(ui.ym);
    const w = winners(rows);
    const wrap = h('div', { class: 'star-stack' });
    wrap.append(card(null, monthNav(), w.star ? h('p', {}, `🌟 ${final ? 'الموظف المثالي' : 'ماشي في الأول لحد دلوقتي'}: `, h('b', {}, w.star.name)) : null));
    if (!rows.length) { wrap.append(empty('مفيش حد ليه دور في أقسام البراند ده لسه.')); return wrap; }
    const mood = s => s == null ? '🙂 لسه الأرقام بتتجمع' : s >= 85 ? '🔥 شهر قوي' : s >= 65 ? '🙂 ماشي كويس' : '💪 محتاج دفعة';
    wrap.append(h('div', { class: 'grid' }, rows.map(r => {
      const best = r.roles.flatMap(x => x.metrics).filter(m => m.ratio != null).sort((a, b) => b.ratio - a.ratio)[0];
      const att = r.attendance.find(a => a.value != null);
      return card(null, h('div', { class: 'member-head' }, h('b', {}, r.name), h('small', { class: 'muted' }, ' ', r.roles.map(x => x.label).join(' · '))),
        h('p', {}, mood(r.score), r.rank && r.rank <= 3 ? ' ' + ['🥇', '🥈', '🥉'][r.rank - 1] : ''),
        best ? h('p', { class: 'muted small' }, `أحسن حاجة عنده: ${best.label} (${best.value == null ? '' : fmt(best.value) + ' '}${best.unit || ''})`) : null,
        att ? h('p', { class: 'muted small' }, `${att.label}: ${fmt(att.value)} ${att.unit || ''}`) : null,
        r.managerNote ? h('p', { class: 'small' }, '💬 ' + r.managerNote) : null);
    })));
    wrap.append(successCard(rows) || '');
    return wrap;
  }

  function detail(r) {
    const line = (m) => h('tr', {}, h('td', {}, m.label), h('td', {}, m.value == null ? '—' : fmt(m.value) + ' ' + (m.unit || '')),
      h('td', {}, m.target == null ? '—' : fmt(m.target)), h('td', {}, pct(m.ratio)), h('td', {}, m.weight));
    const head = h('tr', {}, ['المقياس', 'الرقم', 'التارجت', 'الإنجاز', 'الوزن'].map(x => h('th', {}, x)));
    return h('div', { class: 'star-detail' },
      ...r.roles.map(x => h('div', {}, h('b', {}, x.label), x.brandName ? h('small', { class: 'muted' }, ` · ${x.brandName} · إنجاز ${pct(x.done)} · حجم الشغل ${fmt(x.load)}`) : null, h('table', {}, head.cloneNode(true), ...x.metrics.map(line)),
        x.penalties.filter(p => p.count).map(p => h('div', { class: 'muted' }, `${p.label}: ${p.count} × −${p.points}`)))),
      h('div', {}, h('b', {}, 'الحضور والالتزام'), h('table', {}, head.cloneNode(true), ...r.attendance.map(line))),
      r.managerNote ? h('p', {}, '💬 المدير: ' + r.managerNote) : null);
  }

  // النشر مركزي: نفس النتيجة بتتكتب في كل براند (عشان القواعد بتقفل بيانات القسم على البراند)، ودرجة كل واحد في البراندات اللي ليه فيها دور
  async function publish(rows, w, parts) {
    if (!await uiConfirm(`تنشر نتيجة ${ymLabel(ui.ym)} لكل البراندات؟ كل موظف هيشوف درجته ويوصله إشعار.`, { ok: 'انشر النتيجة' })) return;
    try {
      const strip = r => ({ email: r.email, name: r.name, rank: r.rank, score: r.score, eligible: r.eligible, why: r.why, rolePart: r.rolePart, attendancePart: r.attendancePart, managerPart: r.managerPart, penaltyPoints: r.penaltyPoints, roles: r.roles, attendance: r.attendance, managerStars: r.managerStars, managerNote: r.managerNote });
      const of = rows.filter(x => x.rank).length;
      const doc = {
        ym: ui.ym, publishedAt: new Date().toISOString(), central: true, star: w.star, roles: w.roles, reward: rewardText(rules.reward), count: rows.length,
        table: rules.visibility === 'all' ? rows.map(r => ({ name: r.name, rank: r.rank, score: r.score, roles: r.roles.map(x => x.label) })) : null,
      };
      for (const p of parts) {
        await store.setMdoc(p.brand.id, 'star', 'months', ui.ym, doc);
        const mine = new Set(p.rows.map(r => r.email));
        await Promise.all(rows.filter(r => mine.has(r.email)).map(r => store.setMdoc(p.brand.id, 'star', `people/${r.email}/months`, ui.ym, { ...strip(r), of })));
      }
      try {
        await store.call('sendNotice', { to: rows.map(r => r.email), brandId: brand.id, type: 'star',
          title: '🏆 نتيجة الموظف المثالي — ' + ymLabel(ui.ym), body: w.star ? `الموظف المثالي: ${w.star.name}. افتح القسم وشوف درجتك.` : 'افتح القسم وشوف درجتك.', link: `#/${brand.id}/star` });
      } catch { /* الإشعارات لسه مش جاهزة: النتيجة اتنشرت برضه */ }
      store.log('star', `نشر نتيجة الموظف المثالي ${ui.ym}`, { brandId: brand.id });
      toast('✅ اتنشرت'); draw();
    } catch (e) { toast('⚠️ ' + e.message); }
  }

  // ─────────── الترتيب (الموظف) ───────────
  async function rankMine() {
    const [months, mine] = await Promise.all([
      store.mdocs(brand.id, 'star', 'months').catch(() => []),
      store.mdocs(brand.id, 'star', `people/${ctx.user.email}/months`).catch(() => []),
    ]);
    const wrap = h('div', { class: 'star-stack' });
    const last = months.sort((a, b) => b.id.localeCompare(a.id))[0];
    if (!last) { wrap.append(empty('لسه مفيش نتيجة منشورة. النتيجة بتتنشر أول كل شهر.')); return wrap; }
    wrap.append(card(`🌟 الموظف المثالي — ${ymLabel(last.id)}`,
      last.star ? h('div', { class: 'star-winner' }, h('b', {}, last.star.name), h('span', { class: 'star-score ' + color(last.star.score) }, fmt(last.star.score))) : empty('مفيش فايز الشهر ده'),
      h('div', { class: 'chips' }, Object.values(last.roles || {}).map(x => h('span', { class: 'chip' }, `⭐ ${x.role}: ${x.name}`))),
      last.reward ? h('p', { class: 'muted' }, '🎁 ' + last.reward) : null));
    const me = mine.sort((a, b) => b.id.localeCompare(a.id));
    if (me[0]) wrap.append(card(`درجتي — ${ymLabel(me[0].id)}`,
      h('div', { class: 'star-winner' }, h('span', { class: 'star-score ' + color(me[0].score) }, fmt(me[0].score)), me[0].rank ? h('span', {}, `الترتيب ${me[0].rank} من ${me[0].of}`) : null),
      me[0].why ? h('p', { class: 'muted' }, me[0].why) : null, detail(me[0])));
    if (me.length > 1) wrap.append(card('الشهور اللي فاتت', h('ul', { class: 'list' }, me.slice(1, 13).map(x => h('li', {}, h('span', {}, ymLabel(x.id)), h('b', {}, fmt(x.score)))))));
    if (last.table) wrap.append(h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['', 'الموظف', 'الدرجة'].map(x => h('th', {}, x)))),
      h('tbody', {}, last.table.map(r => h('tr', {}, h('td', {}, r.rank || '—'), h('td', {}, r.name), h('td', {}, fmt(r.score))))))));
    return wrap;
  }

  // ─────────── أرقام الشهر (المدير) ───────────
  async function inputTab() {
    const { ppl, input } = await compute(ui.ym);
    const saved = structuredClone((await getDoc('inputs', ui.ym)) || {});
    delete saved.id; delete saved.at; delete saved.by;
    const set = (path, v) => { let o = saved; for (const k of path.slice(0, -1)) o = (o[k] ||= {}); o[path.at(-1)] = v === '' ? null : isNaN(+v) ? v : +v; dirty = true; };
    let dirty = false;
    const inp = (path, val, w = 80) => h('input', { type: 'number', step: 'any', value: val ?? '', style: { width: w + 'px' }, onchange: e => set(path, e.target.value) });
    const get = (path, from = saved) => path.reduce((o, k) => o?.[k], from);
    const wrap = h('div', { class: 'star-stack' });
    wrap.append(card(null, monthNav(), h('p', { class: 'muted' }, 'اكتب أرقام كل موظف في الشهر. الأرقام اللي بتيجي لوحدها (الحضور من سجل الدخول، وأرقام المحتوى من الاستوديو) بتظهر جنب كل خانة «تلقائي»، ولو كتبت رقم بإيدك بيغلب.')));
    if (!ppl.length) { wrap.append(empty('مفيش موظفين ليهم أدوار في البراند ده.')); return wrap; }

    for (const [rid, r] of Object.entries(rules.roles)) {
      const list = ppl.filter(p => p.roles.includes(rid));
      if (!list.length) continue;
      const ms = r.metrics.filter(m => !m.auto);
      const head = h('tr', {}, h('th', {}, 'الموظف'), h('th', {}, 'حجم الشغل', h('div', { class: 'muted' }, `1 عادي · 2 ضعف (افتراضي ${r.load ?? 1})`)), ...ms.map(m => h('th', {}, m.label, h('div', { class: 'muted' }, m.target === 'person' ? 'الرقم / التارجت' : m.unit || ''))), ...(r.penalties || []).map(p => h('th', {}, p.label, h('div', { class: 'muted' }, '−' + p.points))));
      const rows = list.map(p => h('tr', {}, h('td', {}, p.name), h('td', {}, inp(['loads', p.email, rid], get(['loads', p.email, rid]), 60)),
        ...ms.map(m => h('td', {}, inp(['numbers', p.email, rid, m.id], get(['numbers', p.email, rid, m.id])),
          get(['numbers', p.email, rid, m.id]) == null && get(['numbers', p.email, rid, m.id], input) != null ? h('small', { class: 'muted' }, ' تلقائي: ' + fmt(get(['numbers', p.email, rid, m.id], input))) : null,
          m.target === 'person' ? [' / ', inp(['targets', p.email, rid, m.id], get(['targets', p.email, rid, m.id]))] : null)),
        ...(r.penalties || []).map(x => h('td', {}, inp(['penalties', p.email, rid, x.id], get(['penalties', p.email, rid, x.id]), 60),
          get(['penalties', p.email, rid, x.id]) == null && get(['penalties', p.email, rid, x.id], input) != null ? h('small', { class: 'muted' }, ' تلقائي: ' + get(['penalties', p.email, rid, x.id], input)) : null))));
      wrap.append(card(r.label, h('div', { class: 'table-wrap' }, h('table', { class: 'star-input' }, h('thead', {}, head), h('tbody', {}, rows)))));
    }

    const ah = h('tr', {}, h('th', {}, 'الموظف'), ...rules.attendance.map(a => h('th', {}, a.label)), h('th', {}, 'تقييم المدير (1–5)'), h('th', {}, 'ملاحظة المدير'), h('th', {}, 'مخالفة جسيمة (تخرجه من المسابقة)'));
    const arows = ppl.map(p => h('tr', {}, h('td', {}, p.name),
      ...rules.attendance.map(a => h('td', {}, inp(['attendance', p.email, a.id], get(['attendance', p.email, a.id]) ?? null, 70),
        get(['attendance', p.email, a.id], input) != null && get(['attendance', p.email, a.id]) == null ? h('small', { class: 'muted' }, ' تلقائي: ' + get(['attendance', p.email, a.id], input)) : null)),
      h('td', {}, Object.assign(inp(['manager', p.email, 'stars'], get(['manager', p.email, 'stars']), 60), { min: 1, max: 5 })),
      h('td', {}, h('input', { value: get(['manager', p.email, 'note']) || '', onchange: e => { set(['manager', p.email, 'note'], e.target.value); } })),
      h('td', {}, h('input', { value: get(['violations', p.email]) || '', placeholder: 'السبب لو فيه', onchange: e => { set(['violations', p.email], e.target.value); } }))));
    wrap.append(card('الحضور وتقييم المدير', h('div', { class: 'table-wrap' }, h('table', { class: 'star-input' }, h('thead', {}, ah), h('tbody', {}, arows)))));

    wrap.append(h('div', { class: 'row' }, h('button', { class: 'btn primary', onclick: async () => {
      try { await store.setMdoc(brand.id, 'star', 'inputs', ui.ym, saved); dirty = false; store.log('star', `عدّل أرقام الموظف المثالي ${ui.ym}`, { brandId: brand.id }); toast('✅ اتحفظ'); ui.tab = 'rank'; draw(); }
      catch (e) { toast('⚠️ ' + e.message); }
    } }, 'احفظ وشوف الترتيب')));
    return wrap;
  }

  // ─────────── القواعد ───────────
  function rulesTab() {
    const edit = structuredClone(over);
    if (typeof edit.reward === 'string') edit.reward = { note: edit.reward };
    const set = (path, v) => { let o = edit; for (const k of path.slice(0, -1)) o = (o[k] ||= {}); o[path.at(-1)] = v; };
    const setMetric = (rid, mid, key, v) => {
      const arr = (((edit.roles ||= {})[rid] ||= {}).metrics ||= []);
      let m = arr.find(x => x.id === mid); if (!m) arr.push(m = { id: mid });
      m[key] = v;
    };
    const ro = !canEdit;
    const roG = !canGeneral; // الإعدادات العامة لمدير النظام بس
    const gen = structuredClone(central);
    const setG = (path, v) => { let o = gen; for (const k of path.slice(0, -1)) o = (o[k] ||= {}); o[path.at(-1)] = v; };
    const g = (val, on, w = 70) => roG ? h('b', {}, val ?? '—') : h('input', { type: 'number', step: 'any', value: val ?? '', style: { width: w + 'px' }, onchange: e => on(e.target.value === '' ? null : +e.target.value) });
    const n = (val, on, w = 70) => ro ? h('b', {}, val ?? '—') : h('input', { type: 'number', step: 'any', value: val ?? '', style: { width: w + 'px' }, onchange: e => on(e.target.value === '' ? null : +e.target.value) });
    const targetTxt = m => m.target === 'person' ? 'تارجت الموظف' : m.target === 'team' ? 'متوسط الفريق' : m.target === 'workdays' ? 'كل أيام الشغل' : null;
    const sum = rules.weights.role + rules.weights.attendance + rules.weights.manager;

    const wrap = h('div', { class: 'star-stack' });
    wrap.append(card('الفكرة',
      h('p', {}, `ترتيب واحد مركزي لكل البراندات. كل موظف بيتقيّم على المطلوب منه هو بس: كل دور ليه (في أي براند) بيدّي نسبة إنجاز من أرقامه قدام التارجت، ولو عنده أكتر من دور بيتحسب متوسطهم موزون بحجم الشغل في كل دور. الدرجة من 100: ${rules.weights.role} من إنجاز أدواره، و${rules.weights.attendance} من الحضور والالتزام، و${rules.weights.manager} تقييم مدير البراند. أي مقياس إنجازه بيتحسب لحد ${Math.round(rules.cap * 100)}% بس. الخصومات بتتطرح من الدرجة. اللي يدخل المسابقة يكون اشتغل ${rules.minDays} يوم على الأقل ومفيش عليه مخالفة جسيمة. مدير البراند مابيتقيّمش على الإدارة نفسها (ليه «نجاح البراند» لوحده برّه الترتيب)، ولو ليه دور تاني بيتقيّم عليه عادي.`),
      sum !== 100 ? h('p', { class: 'danger' }, `⚠️ مجموع الأوزان ${sum} مش 100.`) : null));
    wrap.append(card('الإعدادات العامة (لكل البراندات)', roG ? h('p', { class: 'muted' }, 'بيظبطها مدير النظام.') : null, h('div', { class: 'row' },
      h('label', { class: 'field' }, 'وزن إنجاز الأدوار', g(rules.weights.role, v => setG(['weights', 'role'], v))),
      h('label', { class: 'field' }, 'وزن الحضور', g(rules.weights.attendance, v => setG(['weights', 'attendance'], v))),
      h('label', { class: 'field' }, 'وزن تقييم المدير', g(rules.weights.manager, v => setG(['weights', 'manager'], v))),
      h('label', { class: 'field' }, 'أقصى إنجاز للمقياس %', g(Math.round(rules.cap * 100), v => setG(['cap'], v / 100))),
      h('label', { class: 'field' }, 'أقل أيام شغل', g(rules.minDays, v => setG(['minDays'], v))),
      h('label', { class: 'field' }, 'هامش الربح المطلوب لنجاح البراند %', g(rules.successMargin, v => setG(['successMargin'], v))),
      h('label', { class: 'field' }, 'بداية الدوام', roG ? h('b', {}, rules.shiftStart) : h('input', { type: 'time', value: rules.shiftStart, onchange: e => setG(['shiftStart'], e.target.value) })),
      h('label', { class: 'field' }, 'نهاية الدوام', roG ? h('b', {}, rules.shiftEnd) : h('input', { type: 'time', value: rules.shiftEnd, onchange: e => setG(['shiftEnd'], e.target.value) })),
      h('label', { class: 'field' }, 'مين يشوف الترتيب', roG ? h('b', {}, rules.visibility === 'all' ? 'الفريق كله' : 'كل واحد درجته + الفايزين') :
        h('select', { onchange: e => setG(['visibility'], e.target.value) },
          h('option', { value: 'self', selected: rules.visibility !== 'all' }, 'كل واحد درجته + الفايزين'),
          h('option', { value: 'all', selected: rules.visibility === 'all' }, 'الترتيب كامل للفريق'))),
      )));
    const rw = typeof rules.reward === 'object' && rules.reward ? rules.reward : { note: rules.reward || '' };
    const setR = (k, v) => setG(['reward', k], v);
    wrap.append(card('🎁 المكافأة', h('p', { class: 'muted' }, 'بيحددها مدير النظام والمالك. اختار واحدة أو أكتر.'),
      !canGeneral ? h('p', {}, rewardText(rules.reward) || '—') : h('div', { class: 'row' },
        h('label', { class: 'field' }, 'مبلغ (ر.س)', h('input', { type: 'number', min: 0, value: rw.money ?? '', style: { width: '110px' }, onchange: e => setR('money', e.target.value === '' ? null : +e.target.value) })),
        h('label', { class: 'field' }, 'أيام إجازة', h('input', { type: 'number', min: 0, value: rw.leaveDays ?? '', style: { width: '90px' }, onchange: e => setR('leaveDays', e.target.value === '' ? null : +e.target.value) })),
        h('label', { class: 'field' }, 'شهادة', h('input', { type: 'checkbox', checked: !!rw.certificate, onchange: e => setR('certificate', e.target.checked) })),
        h('label', { class: 'field', style: { flex: '1 1 200px' } }, 'ملاحظة', h('input', { value: rw.note || '', onchange: e => setR('note', e.target.value) })))));

    for (const [rid, r] of Object.entries(rules.roles)) {
      wrap.append(card(r.label, h('p', { class: 'muted small' }, 'حجم الشغل الافتراضي للدور ده (1 عادي، 2 ضعف، 0.5 نص): ',
        n(r.load ?? 1, v => set(['roles', rid, 'load'], v), 60), ' · بيتغيّر لكل موظف في «أرقام الشهر».'), h('div', { class: 'table-wrap' }, h('table', {},
        h('thead', {}, h('tr', {}, ['المقياس', 'الوزن', 'التارجت'].map(x => h('th', {}, x)))),
        h('tbody', {}, r.metrics.map(m => h('tr', {}, h('td', {}, m.label, m.lower ? h('small', { class: 'muted' }, ' (الأقل أحسن)') : null),
          h('td', {}, n(m.weight, v => setMetric(rid, m.id, 'weight', v), 60)),
          h('td', {}, targetTxt(m) ? h('span', { class: 'muted' }, targetTxt(m)) : [n(m.target, v => setMetric(rid, m.id, 'target', v)), ' ', m.unit || '']))),
        (r.penalties || []).map(p => h('tr', {}, h('td', {}, '➖ ' + p.label), h('td', {}, '−' + p.points + ' للمرة'), h('td', {}))))))));
    }
    wrap.append(card('الحضور والالتزام', h('ul', { class: 'list' }, rules.attendance.map(a => h('li', {}, h('span', {}, a.label), h('b', {}, a.weight))))));

    if (canEdit || canGeneral) wrap.append(h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => saveRules(edit, canGeneral ? gen : null) }, 'احفظ القواعد'),
      canEdit ? h('button', { class: 'btn', onclick: async () => await uiConfirm('ترجع قواعد أدوار البراند ده للقيم الافتراضية؟', { ok: 'رجّع الافتراضي', danger: true }) && saveRules({}, null) }, 'رجّع الافتراضي') : null));
    return wrap;
  }
  async function saveRules(edit, gen) {
    try {
      if (canEdit) {
        await store.setMdoc(brand.id, 'star', 'config', 'rules', { json: JSON.stringify(edit) });
        Object.keys(over).forEach(k => delete over[k]); Object.assign(over, edit);
      }
      if (gen) {
        await store.saveWorkspace({ starRules: JSON.stringify(pick(gen, GENERAL)) }, 'عدّل الإعدادات العامة للموظف المثالي');
        Object.keys(central).forEach(k => delete central[k]); Object.assign(central, pick(gen, GENERAL));
      }
      rules = rulesFor(over);
      store.log('star', 'عدّل قواعد الموظف المثالي', { brandId: brand.id });
      toast('✅ القواعد اتحفظت'); draw();
    } catch (e) { toast('⚠️ ' + e.message); }
  }

  await draw();
  return h('div', { class: 'star' }, bar, body);
}
