// الجزء اللي لمدير النظام بس في «إدارة البراند» (كان جوه صفحة البراند في «الإدارة»): قواعد الشغل، قفل الأقسام وإعداداتها ولينكات الأنظمة،
// قنوات الرسايل والنشر، فولدر الدرايف، ودليل الربط، والأرشفة. مالك البراند مابيشوفوش، والمالك (متابع) بيشوفه قراية.
// الحفظ هنا على مستند البراند مباشرة (store.saveBrand)، والقواعد في firestore.rules بتسمح بيه لمدير النظام بس.
import { h, card } from '../core/ui.js';
import { uiConfirm, uiError } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { studioNative } from '../core/remote.js';
import { CONNECTORS, CONNECTOR_KINDS, CAPABILITY_LABELS, brandHas } from '../connectors/index.js';
import { routinesView } from './todo-admin.js';
import { taskRulesView } from './task-rules.js';
import { planRulesView } from './plan-rules.js';
import { RULE_GROUPS, RULE_DEFAULTS } from '../core/rules.js';
import { FIELDS } from '../shared/brand-traits.js';
import { MODULES, modLabel, ROLE_LABELS, ROLE_HELP, BRAND_MANAGER_HELP, BRAND_OWNER_HELP, SECRETARY_HELP } from './index.js';
import { channelRow } from './channel-connect.js';

export const brandModules = MODULES.filter(m => m.scope === 'brand' && !m.always && !m.follows);
// فريق تطبيق المبيعات بييجي من هنا: أي تغيير في أدوار المبيعات بيتنقل للتطبيق (لو البراند وافق إن المنصة هي الأساس)
export const syncSales = (store, brand) => import('./sales/team-sync.js').then(x => x.syncSalesTeam(store, brand)).then(r => {
  if (r && !r.ok && r.problems) uiError(r.problems.join('\n'), { title: 'فريق المبيعات ناقص' });
}).catch(e => console.warn('sales sync', e));
// فريق استوديو المحتوى بييجي من هنا برضو: الدور والتخصص بيتنقلوا لصفوف الاستوديو على السيرفر
export const syncStudio = (store, brand) => studioNative(brand) && brand.modules?.content?.enabled ? store.call('studio', { brandId: brand.id, action: 'teamSync' }).catch(e => console.warn('studio sync', e)) : Promise.resolve();

const IN_STORE = ['sales', 'payment', 'shipping'], ON_GOOGLE = ['gscSite', 'gaProperty']; // دول ليهم صفحاتهم في «إدارة البراند»
// القنوات اللي مالهاش صفحة تانية (رسايل، نشر، وأي نوع قديم). الإعلانات بتتربط من صفحتها
const isExtra = ch => { const k = CONNECTORS[ch.type]?.kind; return k !== 'ads' && !IN_STORE.includes(k); };
export const rulesReviewed = b => Object.keys(b.rules || {}).length > 0;

const opened = new Set(); // المجموعات المفتوحة، عشان ماتتقفلش بعد كل حفظ
const fold = (key, title, ...kids) => h('details', { class: 'rules-group', open: opened.has(key), ontoggle: e => { e.target.open ? opened.add(key) : opened.delete(key); } }, h('summary', {}, title), ...kids);

// refresh: القايمة اتغيرت (قسم اتفتح أو اتقفل) · redraw: الصفحة دي بس · onArchive: بعد الأرشفة
export function systemView({ store, brand: b, redraw, refresh, onArchive }) {
  b.modules ||= {}; b.channels ||= [];
  const save = async (what, full) => {
    try { await store.saveBrand(b, `${b.name}: ${what}`); } catch (e) { uiError(e.message); await redraw(); return false; }
    if (full === 'menu') { const y = scrollY; await refresh(); let n = 0; const back = () => { scrollTo(0, y); if (Math.abs(scrollY - y) > 2 && n++ < 40) setTimeout(back, 50); }; back(); } else if (full) await redraw();
    return true;
  };

  const setMod = async (m, on) => { const put = v => { b.modules[m.id] = { ...(b.modules[m.id] || {}), enabled: v }; return save(`${v ? 'فعّل' : 'قفل'} قسم ${m.name}`, 'menu'); };
    if (await put(on)) undoToast(`«${m.name}» ${on ? 'اتفعّل' : 'اتقفل بالكامل'}`, () => put(!on)); };
  const mods = h('div', { class: 'checks' }, brandModules.map(m => {
    const cfg = b.modules[m.id] || {}, noLegacy = m.status === 'legacy' && !cfg.legacyUrl, missing = (m.requires || []).filter(cap => !brandHas(b, cap));
    const note = noLegacy ? 'النظام القديم للقسم ده مش متحط للبراند ده' : missing.length ? 'محتاج قناة فيها: ' + missing.map(x => CAPABILITY_LABELS[x] || x).join('، ') : m.status === 'planned' ? 'قريبًا' : cfg.enabled && cfg.hidden ? 'مخفي من «خصائص البراند»' : '';
    return h('label', { title: note }, h('input', { type: 'checkbox', disabled: noLegacy, checked: !!cfg.enabled && !noLegacy, onchange: e => setMod(m, e.target.checked) }), ' ', m.icon, ' ', m.name, note ? h('small', { class: 'muted' }, ' · ', note) : null);
  }));
  // إعدادات الأقسام اللي مش في «خصائص البراند» (لينكات الأنظمة، الشيتات، الموصّلات)
  const fields = brandModules.filter(m => m.config && b.modules[m.id]?.enabled)
    .map(m => [m, m.config.filter(f => !(FIELDS[m.id] || []).includes(f.id) && !ON_GOOGLE.includes(f.id) && (!f.legacy || b.modules[m.id].legacyUrl))]).filter(([, l]) => l.length)
    .map(([m, list]) => fold('m:' + m.id, `⚙️ ${m.icon} ${m.name}`, h('div', { class: 'row' }, list.map(f => { const c = b.modules[m.id];
      return f.type === 'bool'
        ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: c[f.id] ?? !!f.def, onchange: async e => { const put = v => { b.modules[m.id][f.id] = v; return save(`${v ? 'شغّل' : 'وقّف'} ${f.label}`, true); }, on = e.target.checked;
          if (await put(on)) undoToast(`${on ? 'اشتغل' : 'وقف'}: ${f.label}`, () => put(!on)); } }), ` ${f.label}`)
        : h('label', { class: 'field' }, h('span', {}, f.label), h('input', { value: c[f.id] || '', dir: f.dir || 'ltr', size: 50, onchange: e => { c[f.id] = e.target.value.trim(); save(`غيّر ${f.label}`); } })); }))));

  const nameOf = ch => CONNECTORS[ch.type]?.name || ch.type;
  const cx = { b, store, redraw, refresh: () => {}, admin: true, team: store.members().then(ms => ms.filter(m => m.isAdmin || m.isOwner || m.brands?.[b.id])).catch(() => []),
    ops: {
      label: (ch, i, v) => { ch.label = v; save(`غيّر اسم قناة ${nameOf(ch)}`); },
      owner: (ch, i, v, who) => { ch.owner = v; save(`مسؤول ${nameOf(ch)}: ${who}`); },
      toggle: async (ch, i, on) => { const put = v => { b.channels[i].status = v ? (ch.info ? (ch.info.waiting ? 'waiting' : 'live') : 'pending') : 'off'; return save(`${nameOf(ch)}: ${v ? 'تشغيل' : 'إيقاف'}`, true); };
        if (await put(on)) undoToast(`${nameOf(ch)}: ${on ? 'اشتغلت' : 'وقفت مؤقتًا'}`, () => put(!on)); },
      remove: (ch, i) => { b.channels.splice(i, 1); save(`شال قناة ${nameOf(ch)}`, true); },
    } };
  const extra = b.channels.map((ch, i) => [ch, i]).filter(([ch]) => isExtra(ch));
  const add = h('select', { 'aria-label': 'إضافة منصة أو قناة', onchange: e => { const type = e.target.value; if (!type) return; b.channels.push({ type, status: 'pending' }); save(`ضاف قناة ${CONNECTORS[type].name}`, true); } },
    h('option', { value: '' }, '+ إضافة منصة / قناة'),
    Object.entries(CONNECTOR_KINDS).filter(([k]) => k !== 'ads').map(([k, l]) => h('optgroup', { label: l }, Object.entries(CONNECTORS).filter(([, c]) => c.kind === k && !c.hidden).map(([id, c]) => h('option', { value: id }, c.name)))));

  const dates = h('div', {}, h('p', { class: 'muted small' }, 'بيحمّل…'));
  Promise.all([taskRulesView({ store, only: b }), b.modules.content?.enabled ? planRulesView({ store, only: b }) : null]).then(l => dates.replaceChildren(...l.filter(Boolean)), e => dates.replaceChildren(h('p', { class: 'small err' }, '⚠️ ' + e.message)));
  return h('div', {},
    card('📏 قواعد الشغل', rulesBox(b, store, redraw)),
    card('⏰ المواعيد', h('p', { class: 'muted small' }, 'ماشي على القاعدة العامة لحد ما تختار غيرها للبراند ده.'), dates),
    card('🧩 الأقسام وإعداداتها', h('p', { class: 'muted small' }, 'القفل هنا بيوقف القسم خالص في البراند ده. لو عايز تخفيه من القايمة بس، اقفله من «خصائص البراند».'), mods, fields),
    card('💬 قنوات الرسايل والنشر', extra.length ? h('ul', { class: 'list' }, extra.map(([ch, i]) => channelRow(ch, i, cx))) : h('p', { class: 'muted small' }, 'لسه مفيش حاجة هنا.'), add,
      h('p', { class: 'muted small' }, 'المتجر والدفع والشحن بيظهروا في صفحتهم. من هنا تقدر كمان تضيف حساب تاني لنفس المنصة.')),
    card('🗂️ الملفات والباك أب', storageBox(b, redraw, store)),
    card('🏷️ المعرّف والأرشفة',
      h('p', {}, 'المعرّف: ', h('code', {}, b.id), h('small', { class: 'muted' }, ' (ثابت لأنه مربوط بالبيانات واللينكات)')),
      b.extensions?.length ? h('p', { class: 'muted small' }, 'إضافات خاصة بالبراند ده: ', b.extensions.join('، ')) : null,
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!b.demo, onchange: async e => { const put = v => { b.demo = v; return save(v ? 'علّمه براند تجريبي' : 'شال علامة براند تجريبي', true); }, on = e.target.checked;
        if (await put(on)) undoToast(on ? `${b.name} بقى تجريبي ومخفي عن المالك` : `${b.name} رجع يظهر للمالك`, () => put(!on)); } }), ' 🧪 براند تجريبي: مايظهرش في لوحة المالك'),
      h('button', { type: 'button', class: 'link danger', onclick: async () => {
        if (!await uiConfirm(`أرشفة ${b.name}؟ هيختفي من القايمة للكل، وبياناته محفوظة وتقدر ترجّعه من «الإدارة ← إدارة البراندات».`, { ok: 'أرشف البراند', danger: true })) return;
        b.archived = true;
        try { await store.saveBrand(b, `أرشف البراند ${b.name}`); } catch (e) { b.archived = false; return uiError(e.message); }
        await onArchive();
      } }, 'أرشفة البراند')));
}

// فوق فريق البراند، لمدير النظام: ناس من براند تاني بنفس أدوارهم، وملخص كل دور بيشوف إيه
export async function teamExtras({ store, brand: B, redraw }) {
  const [members, allBrands] = await Promise.all([store.members(), store.brands()]);
  const brandList = allBrands.filter(b => !b.archived), staff = members.filter(m => !m.isOwner && !m.isAdmin);
  const enabled = brandModules.filter(mod => B.modules?.[mod.id]?.enabled);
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
      await redraw();
    } }, 'ضيفهم')) : null;

  // ملخص كل دور بيشوف إيه، عشان اللي بيوزّع الأدوار (خصوصًا في براند جديد) يفتكر
  const help = h('details', { class: 'rules-group', open: !staff.some(m => m.brands?.[B.id]) },
    h('summary', {}, '📖 كل دور بيشوف إيه'),
    h('p', { class: 'small' }, 'القاعدة: الموظف يشوف شغله وتخصصه بس. الإدارة (مدير القسم في قسمه، مدير البراند، المالك، مدير النظام) تشوف القسم كله. واحد ممكن ياخد أكتر من دور في أقسام مختلفة.'),
    h('p', { class: 'small' }, '🔑 ', BRAND_OWNER_HELP),
    h('p', { class: 'small' }, '👑 ', BRAND_MANAGER_HELP),
    h('p', { class: 'small' }, '🏛️ ', SECRETARY_HELP),
    h('div', { class: 'table-wrap' }, h('table', { class: 'roles' },
      h('thead', {}, h('tr', {}, h('th', {}, 'القسم'), h('th', {}, 'الأدوار'))),
      h('tbody', {}, enabled.map(mod => h('tr', {}, h('th', { scope: 'row' }, mod.icon, ' ', modLabel(B, mod)),
        h('td', { class: 'small' }, mod.roles.map(r => h('div', {}, h('b', {}, ROLE_LABELS[r] || r), ': ', ROLE_HELP[mod.id]?.[r] || '—')))))))));
  const more = h('details', { class: 'rules-group', ontoggle: e => { if (e.target === more && more.open && !more.dataset.on) { more.dataset.on = 1; routinesView({ store, only: B }).then(x => more.append(x), er => more.append(h('p', { class: 'small err' }, '⚠️ ' + er.message))); } } },
    h('summary', {}, '✅ بنود زيادة في «قايمة النهارده» لشخص معيّن'), h('p', { class: 'muted small' }, 'بتتزوّد على بنود دوره في البراند ده.'));
  return h('div', {}, help, more, suggest);
}
// الأدوار اتغيّرت من فريق البراند: تطبيق المبيعات والاستوديو ياخدوا التوزيع الجديد
export const syncTeams = (store, B) => { if (B.modules?.sales?.enabled) syncSales(store, B); syncStudio(store, B); };

// سطر باك أب: آخر نسخة، والشيت، و«باك أب دلوقتي». للبراند (الملفات والباك أب) وللمنصة (الإدارة)
export function backupLine(store, s, id, name, sheet, noSheet) {
  const when = t => t ? new Date(t).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : 'لسه';
  const msg = h('span', { class: 'small' });
  const run = h('button', { onclick: async () => {
    run.disabled = true; msg.textContent = ' بينسخ… (البراند الكبير بياخد دقايق، والسيرفر بيكمل لوحده لو قفلت الصفحة)';
    try { const r = (await store.call('backupNow', { id }))[id]; msg.textContent = r?.ok ? ` ✓ ${r.tabs} تاب، ${r.rows} صف` : ' ⚠️ ' + (r?.error || 'ماكملش'); }
    catch (e) { msg.textContent = ' ⚠️ ' + e.message + ' — حدّث الصفحة بعد شوية وشوف آخر نسخة.'; }
    run.disabled = false;
  } }, 'باك أب دلوقتي');
  return h('li', {},
    h('div', {}, h('b', {}, name), ' ', s.at ? h('span', { class: s.ok ? 'muted small' : 'small err' }, s.ok ? `✓ آخر نسخة ${when(s.at)} · ${s.tabs || 0} تاب · ${s.rows || 0} صف` : `⚠️ ${when(s.at)}: ${s.error || 'ماكملش'}${s.failed?.length ? ' (التابات: ' + s.failed.join('، ') + ')' : ''}`) : h('span', { class: 'muted small' }, 'لسه مااتعملش باك أب')),
    s.copy && !s.copy.ok ? h('p', { class: 'small err' }, `⚠️ درايف البراند ماردّش، فالباك أب ده نزل على درايف المنصة: ${s.copy.error}`) : null,
    h('div', { class: 'chips' }, sheet?.url ? h('a', { href: sheet.url, target: '_blank', rel: 'noopener', class: 'btn' }, '🗂️ افتح الشيت') : noSheet, run, msg),
    s.index?.length ? h('details', {}, h('summary', { class: 'small' }, 'التابات'), h('ul', { class: 'small' }, s.index.map(e => h('li', {}, `${e.tab}: ${e.rows} صف`, e.truncated ? ` (أول 20000 من ${e.truncated})` : '', e.note ? ` (${e.note})` : '')))) : null);
}

// فولدر البراند على الدرايف: الملفات (صور، فيديوهات) والباك أب بس. البيانات نفسها على Firebase.
function storageBox(b, redraw, store) {
  const st = b.storage, copy = h('div');
  store.backupStatus().catch(() => []).then(l => copy.replaceChildren(h('ul', { class: 'list' }, backupLine(store, l.find(x => x.id === b.id) || {}, b.id, 'باك أب البراند', null, null))));
  const msg = h('span', { class: 'small' });
  const btn = h('button', { class: 'btn', onclick: async () => {
    btn.disabled = true; msg.textContent = ' بيجهّز…';
    try { b.storage = await store.call('provisionBrand', { brandId: b.id }); await redraw(); }
    catch (e) { msg.textContent = ' ⚠️ ' + e.message; btn.disabled = false; }
  } }, st ? 'راجع الفولدرات' : '📁 جهّز فولدر الدرايف وشيت الباك أب');
  const link = (x, t) => x?.url ? h('a', { href: x.url, target: '_blank', rel: 'noopener', class: 'btn' }, t) : null;
  return h('div', {},
    st ? h('div', { class: 'chips' }, link(st.folder, '📁 فولدر البراند'), link(st.products, '🖼️ صور المنتجات'), link(st.content, '🎬 المحتوى'), link(st.drive && st.drive.backup !== false && st.copySheet || st.sheet, '🗂️ شيت الباك أب'))
      : h('p', { class: 'muted small' }, 'لسه مفيش فولدر للبراند ده على الدرايف.'),
    st?.drive ? h('p', { class: 'small' }, '☁️ البراند رابط درايفه، فالفولدرات دي عنده. الربط من صفحة «درايف البراند».') : null,
    h('p', { class: 'muted small' }, 'البيانات كلها على المنصة (Firebase). الدرايف للصور والفيديوهات، والشيت نسخة احتياطية بس بتتحدّث كل يوم لوحدها لكل الأقسام.'),
    st ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.autoShare === true, onchange: async e => {
      const on = e.target.checked; msg.textContent = ' بيحدّث المشاركة…';
      try { await store.call('syncShares', { brandId: b.id, enable: on }); st.autoShare = on; msg.textContent = on ? ' ✓ الفولدرات اتشاركت مع الفريق حسب أدوارهم' : ' ✓ وقفت المشاركة التلقائية'; }
      catch (x) { msg.textContent = ' ⚠️ ' + x.message; e.target.checked = !on; }
    } }), ' شارك الفولدرات تلقائيًا مع إيميلات الفريق حسب أدوارهم (المنتجات ← صور المنتجات، المحتوى ← المحتوى، الباك أب ← المديرين بس)') : null,
    h('div', {}, btn, msg), copy);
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
