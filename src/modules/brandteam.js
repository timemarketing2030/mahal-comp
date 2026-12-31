// فريق البراند: مدير البراند (brands[b].manager) يضيف أعضاء لبراندُه ويوزّع أدوار أقسامه.
// كله من السيرفر (brandTeam) وهو اللي بيحكم: براندُه بس، من غير الحسابات، ومن غير مدير النظام والمالك ومديري البراند.
// مالك البراند بيفتحه من «إدارة البراند» (teamView) بصلاحيات أوسع: يعيّن مدير البراند، يوزّع الحسابات، ويعمل أدوار جاهزة (rolesView).
import { h, card, empty, langSelect } from '../core/ui.js';
import { langName } from '../shared/lang.js';
import { uiConfirm, uiError, uiForm } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { MODULES, ROLE_LABELS, ROLE_HELP, BRAND_MANAGER_HELP } from './index.js';
import { ownerCan } from '../core/permissions.js';

// الأقسام اللي بتتوزّع في البراند: الموردين لأ خالص، والحسابات لمالك البراند ومدير النظام بس
const givesAccounting = (member, brand) => !!member?.isAdmin || ownerCan(member, brand.id, 'accounting');
const runsTeam = (member, brand) => !!member?.isAdmin || ownerCan(member, brand.id, 'team');
const modsOf = (member, brand) => MODULES.filter(m => m.scope === 'brand' && !m.central && !m.parent && m.id !== 'suppliers' && (m.id !== 'accounting' || givesAccounting(member, brand)) && !m.always && brand.modules?.[m.id]?.enabled === true);
// سطر لكل قسم: اسمه وأزرار الأدوار (واحد بس شغال)
const roleGrid = (mods, cur, pick, disabled) => h('div', { class: 'mr-grid' }, mods.flatMap(mod => [h('span', { class: 'mr-mod' }, `${mod.icon} ${mod.name}`),
  h('div', { class: 'mr-chips', role: 'radiogroup', 'aria-label': mod.name }, [['', 'مالوش'], ...mod.roles.map(r => [r, ROLE_LABELS[r] || r])].map(([r, l]) => {
    const on = (cur(mod.id) || '') === r;
    return h('button', { type: 'button', role: 'radio', 'aria-checked': String(on), class: on ? 'on' : '', disabled, title: r ? ROLE_HELP[mod.id]?.[r] || '' : 'مالوش دور في القسم ده', onclick: () => pick(mod, r || null) }, l);
  }))]));
const tel = v => /^[+\d٠-٩][\d٠-٩\s-]{7,}$/.test(String(v || '').trim());

export async function render(ctx) {
  const { member, brand } = ctx;
  // القسم جوه كل براند: مدير البراند بيشوف فريق البراند اللي هو فاتحه (ومدير النظام أي براند)
  if (!brand || !(member?.isAdmin || member?.brands?.[brand.id]?.manager === true)) return card('فريق البراند', empty('القسم ده لمدير البراند بس.'));
  return h('div', {}, h('p', { class: 'muted small' }, 'بتضيف أعضاء لبراندك وتوزّع أدوار أقسامه. الحسابات ومدير البراند ومدير النظام من مدير النظام بس.'), teamView(ctx));
}

// more(p, reload): جزء زيادة جوه العضو المفتوح (لمدير النظام) · ro: قراية بس · onRoles: بعد أي تغيير في الأدوار
export function teamView({ store, member, brand, user, ro = false, onChange = () => {}, onRoles = () => {}, more = () => null }) {
  const ui = { open: null }, chief = runsTeam(member, brand);
  const box = h('div', {}, h('div', { class: 'muted small' }, 'بيحمّل…'));
  const readOnly = ro || !!user?.realEmail; // «شوف بعينه»: فرجة بس
  let team = [], sets = [];
  const B = () => brand;
  const mods = () => modsOf(member, brand);
  const call = async data => { const r = await store.call('brandTeam', { brandId: brand.id, ...data }); if (['role', 'roles', 'setApply', 'manager', 'remove'].includes(data.action)) onRoles(); return r; };
  const load = async () => { try { [team, sets] = await Promise.all([call({ action: 'list' }), call({ action: 'sets' }).then(r => r.sets || [], () => [])]); } catch (e) { box.replaceChildren(empty('⚠️ ' + (e.message || 'الفريق ماحمّلش'))); return; } draw(); };
  const summary = p => p.brandOwner ? '🔑 مالك البراند' : p.manager ? '👑 مدير البراند' : [p.roleSet ? '🎭 ' + p.roleSet.title : null, p.secretary ? '🏛️ الأمين العام' : null, p.follower ? '👁️ متابع الفريق' : null, ...mods().filter(m => p.modules[m.id]).map(m => `${m.icon} ${ROLE_LABELS[p.modules[m.id]] || p.modules[m.id]}`)].filter(Boolean).join(' · ') || 'مالوش دور لسه';

  async function setRole(p, mod, r) {
    const was = p.modules[mod.id] || null;
    if (was === r) return;
    const set = p.roleSet, put = async v => { await call({ action: 'role', email: p.email, module: mod.id, role: v }); p.roleSet = null; if (v) p.modules[mod.id] = v; else delete p.modules[mod.id]; draw(); };
    try { await put(r); } catch (e) { return uiError(e.message || String(e)); }
    undoToast(`${p.name}: ${mod.name} ← ${r ? ROLE_LABELS[r] || r : 'مالوش دور'}`, async () => { await put(was); if (set) await back({ ...p, roleSet: set }); });
  }
  // رجوع لأدواره اللي كانت قبل الضغطة
  const back = async was => { await call({ action: 'roles', email: was.email, modules: was.modules, follower: was.follower, id: was.roleSet?.id || null }); await load(); };
  async function applySet(p, s) {
    const was = { ...p, modules: { ...p.modules } }, has = Object.keys(p.modules).length > 0 && p.roleSet?.id !== s.id;
    if (has && !await uiConfirm(`تدّي ${p.name} دور «${s.title}»؟\nأدواره الحالية في البراند هتتبدّل بأدوار الدور ده.`, { ok: 'ادّيله الدور' })) return;
    try { await call({ action: 'setApply', email: p.email, id: s.id }); } catch (e) { return uiError(e.message || String(e)); }
    await load(); undoToast(`${p.name}: بقى «${s.title}»`, () => back(was));
  }
  async function setManager(p, on) {
    if (on && !await uiConfirm(`تخلّي ${p.name} مدير ${B().name}؟\nهيدير كل الأقسام ما عدا الحسابات، وينزّل مهام للفريق، ويضيف أعضاء.`, { ok: 'خلّيه المدير' })) { draw(); return; }
    const put = async v => { await call({ action: 'manager', email: p.email, on: v }); await load(); onChange(); };
    try { await put(on); } catch (e) { draw(); return uiError(e.message || String(e)); }
    undoToast(on ? `${p.name} بقى مدير البراند` : `${p.name} مابقاش مدير البراند، ورجع لأدواره`, () => put(!on));
  }
  async function setFollower(p, on) {
    const put = async v => { await call({ action: 'follower', email: p.email, on: v }); p.follower = v; draw(); };
    try { await put(on); } catch (e) { return uiError(e.message || String(e)); }
    undoToast(`${p.name}: ${on ? 'بقى متابع الفريق' : 'اتشال من متابعة الفريق'}`, () => put(!on));
  }
  async function remove(p) {
    if (!await uiConfirm(`تشيل ${p.name} من فريق ${B().name}؟\nهيتشال من البراند ده بس، وأدواره فيه هتتمسح. حسابه وأي براند تاني زي ما هم.`, { ok: 'شيله', danger: true })) return;
    try { await call({ action: 'remove', email: p.email }); } catch (e) { return uiError(e.message || String(e)); }
    ui.open = null; await load(); onChange();
  }
  async function add() {
    const v = await uiForm(`تضيف مين لفريق ${B().name}؟\nاكتب إيميله أو رقم موبايله. هيدخل المنصة ويشوف البراند ده بس، وبعدها توزّع عليه أدواره.`,
      { name: ['الاسم', h('input', { autocomplete: 'off' })], id: ['الإيميل أو رقم الموبايل', h('input', { dir: 'ltr', autocomplete: 'off', inputmode: 'email' })],
        lang: ['لغة المنصة عنده', langSelect('', { inherit: LIKE() })] },
      { ok: 'ضيفه', check: x => !x.id ? 'اكتب الإيميل أو الرقم.' : !tel(x.id) && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.id) ? 'الإيميل أو الرقم مش مظبوط.' : null });
    if (!v) return;
    try { ui.open = (await call({ action: 'add', name: v.name, lang: v.lang || null, ...(tel(v.id) ? { phone: v.id } : { email: v.id }) })).email; } catch (e) { return uiError(e.message || String(e)); }
    await load(); onChange();
  }

  // اللي مش مختار لغة: رقمه السعودي أو اليمني بيحددها لو البراند نفسه مالوش لغة
  const LIKE = () => `زي لغة البراند (${langName(B().lang)})`;
  async function setLang(p, v) {
    const was = p.lang || null, put = async l => { await call({ action: 'lang', email: p.email, lang: l }); p.lang = l; draw(); };
    try { await put(v || null); } catch (e) { draw(); return uiError(e.message || String(e)); }
    undoToast(`${p.name}: المنصة هتظهرله ${v ? langName(v) : 'بلغة البراند'}`, () => put(was));
  }
  const langRow = p => h('label', { class: 'field bt-lang' }, h('span', {}, '🌐 لغة المنصة عنده'), langSelect(p.lang, { inherit: LIKE(), disabled: readOnly, onchange: e => setLang(p, e.target.value) }));

  const person = p => {
    const open = ui.open === p.email;
    const head = h('button', { type: 'button', class: 'bt-head', 'aria-expanded': String(open), onclick: () => { ui.open = open ? null : p.email; draw(); } },
      h('strong', {}, p.name || p.email), h('small', { class: 'muted' }, summary(p)), h('span', { class: 'bt-arrow' }, p.locked ? '🔒' : open ? '▴' : '▾'));
    if (!open) return h('section', { class: 'card bt-person' }, head);
    if (p.locked) return h('section', { class: 'card bt-person' }, head, h('p', { class: 'muted small' }, p.brandOwner || p.secretary || chief ? 'أدواره بتتغيّر من مدير النظام بس.' : 'أدواره بتتغيّر من مالك البراند أو مدير النظام.'), more(p, load));
    const mgr = chief ? h('label', { class: 'check mr-mgr', title: BRAND_MANAGER_HELP }, h('input', { type: 'checkbox', checked: p.manager, disabled: readOnly, onchange: e => setManager(p, e.target.checked) }), ' 👑 مدير البراند ', h('small', { class: 'muted' }, '(مدير كل الأقسام ما عدا الحسابات)')) : null;
    const foot = readOnly ? null : h('div', { class: 'bt-foot' }, h('button', { type: 'button', class: 'link danger', onclick: () => remove(p) }, 'شيله من فريق البراند'));
    if (p.manager) return h('section', { class: 'card bt-person' }, head, mgr, langRow(p), more(p, load), foot);
    return h('section', { class: 'card bt-person' }, head, mgr, langRow(p),
      sets.length ? h('div', { class: 'bt-sets' }, h('b', { class: 'small' }, '🎭 دور جاهز:'), h('div', { class: 'mr-chips' }, sets.map(s => h('button', { type: 'button', class: p.roleSet?.id === s.id ? 'on' : '', 'aria-pressed': String(p.roleSet?.id === s.id), disabled: readOnly, onclick: () => p.roleSet?.id === s.id ? null : applySet(p, s) }, s.title)))) : null,
      h('label', { class: 'check mr-mgr' }, h('input', { type: 'checkbox', checked: p.follower, disabled: readOnly, onchange: e => setFollower(p, e.target.checked) }), ' 👁️ متابع الفريق ', h('small', { class: 'muted' }, '(يشوف مهام الفريق ويفكّرهم بس)')),
      roleGrid(mods(), id => p.modules[id], (mod, r) => setRole(p, mod, r), readOnly), more(p, load), foot);
  };

  function draw() {
    box.replaceChildren(
      h('div', { class: 'bt-top' }, h('strong', {}, `فريق ${B().name} (${team.length})`), readOnly ? null : h('button', { type: 'button', class: 'btn small', onclick: add }, '+ عضو جديد')),
      ...(team.length ? team.map(person) : [empty('مفيش حد في الفريق لسه.')]));
  }
  load();
  return box;
}

// «الأدوار»: مالك البراند يعمل دور باسمه (زي «مسؤول المتجر») ويحدد له دور في كل قسم، ويدّيه لأي حد بضغطة من الفريق.
// تعديل الدور بيوصل لكل اللي عليهم.
export function rolesView({ store, member, brand, user, ro: view = false, onChange = () => {}, onRoles = () => {} }) {
  const box = h('div', {}, h('div', { class: 'muted small' }, 'بيحمّل…')), ro = view || !!user?.realEmail, mods = modsOf(member, brand);
  const call = data => store.call('brandTeam', { brandId: brand.id, ...data });
  let sets = [], team = [], edit = null;
  const load = async () => { try { [sets, team] = await Promise.all([call({ action: 'sets' }).then(r => r.sets || []), call({ action: 'list' })]); } catch (e) { box.replaceChildren(empty('⚠️ ' + (e.message || 'الأدوار ماحمّلتش'))); return; } draw(); };
  const holders = s => team.filter(p => p.roleSet?.id === s.id);
  const line = s => [s.follower ? '👁️ متابع الفريق' : null, ...mods.filter(m => s.modules[m.id]).map(m => `${m.icon} ${m.name}: ${ROLE_LABELS[s.modules[m.id]] || s.modules[m.id]}`)].filter(Boolean).join(' · ') || 'أقسامه مقفولة في البراند دلوقتي';
  async function save(btn) {
    if (!edit.title.trim()) return uiError('اكتب اسم الدور الأول.', { title: 'ناقص الاسم' });
    if (!Object.keys(edit.modules).length) return uiError('اختار دور في قسم واحد على الأقل.', { title: 'الدور فاضي' });
    const n = edit.id ? holders(edit).length : 0;
    if (n && !await uiConfirm(`تحفظ التعديل؟\nالدور ده على ${n === 1 ? 'شخص واحد' : n + ' أشخاص'}، وأدوارهم هتتغيّر معاه.`, { ok: 'احفظ وطبّق' })) return;
    btn.disabled = true;
    try { await call({ action: 'setSave', id: edit.id || null, title: edit.title.trim(), modules: edit.modules, follower: edit.follower }); } catch (e) { btn.disabled = false; return uiError(e.message || String(e)); }
    edit = null; if (n) onRoles(); await load(); onChange();
  }
  async function drop(s) {
    const n = holders(s).length;
    if (!await uiConfirm(`تمسح دور «${s.title}»؟${n ? `\nعليه ${n === 1 ? 'شخص واحد' : n + ' أشخاص'}: أدوارهم في الأقسام هتفضل زي ما هي، واسم الدور بس اللي هيتشال.` : ''}`, { ok: 'امسح الدور', danger: true })) return;
    try { await call({ action: 'setDelete', id: s.id }); } catch (e) { return uiError(e.message || String(e)); }
    edit = null; await load(); onChange();
  }
  const form = () => {
    const grid = h('div'), paint = () => grid.replaceChildren(roleGrid(mods, id => edit.modules[id], (mod, r) => { if (r) edit.modules[mod.id] = r; else delete edit.modules[mod.id]; paint(); }));
    paint();
    const go = h('button', { type: 'button', class: 'primary', onclick: () => save(go) }, edit.id ? 'احفظ التعديل' : 'احفظ الدور');
    return h('section', { class: 'card bt-person' }, h('h3', {}, edit.id ? 'تعديل الدور' : 'دور جديد'),
      h('label', { class: 'field' }, h('span', {}, 'اسم الدور'), h('input', { value: edit.title, maxlength: 40, placeholder: 'مثلًا: مسؤول المتجر', oninput: e => { edit.title = e.target.value; } })),
      h('label', { class: 'check mr-mgr' }, h('input', { type: 'checkbox', checked: edit.follower, onchange: e => { edit.follower = e.target.checked; } }), ' 👁️ متابع الفريق ', h('small', { class: 'muted' }, '(يشوف مهام الفريق ويفكّرهم بس)')),
      grid, h('div', { class: 'chips bt-foot' }, go, h('button', { type: 'button', class: 'link', onclick: () => { edit = null; draw(); } }, 'إلغاء')));
  };
  const start = s => { edit = { id: s?.id || null, title: s?.title || '', modules: { ...(s?.modules || {}) }, follower: !!s?.follower }; draw(); };
  function draw() {
    box.replaceChildren(h('p', { class: 'muted small' }, 'اعمل دور باسمه مرة واحدة، وادّيه لأي حد من «الفريق» بضغطة. لو عدّلته بيتعدّل عند كل اللي عليهم.'),
      h('div', { class: 'bt-top' }, h('strong', {}, `الأدوار (${sets.length})`), ro || edit ? null : h('button', { type: 'button', class: 'btn small', onclick: () => start(null) }, '+ دور جديد')),
      ...(edit ? [form()] : []),
      ...sets.filter(s => s.id !== edit?.id).map(s => h('section', { class: 'card bt-person' },
        h('div', { class: 'bt-set' }, h('strong', {}, '🎭 ', s.title), h('span', { class: 'pill gray' }, holders(s).length ? holders(s).map(p => p.name).join('، ') : 'محدش عليه لسه')),
        h('p', { class: 'small muted' }, line(s)),
        ro ? null : h('div', { class: 'chips' }, h('button', { type: 'button', class: 'btn small', onclick: () => start(s) }, 'تعديل'), h('button', { type: 'button', class: 'link danger', onclick: () => drop(s) }, 'مسح')))),
      ...(sets.length || edit ? [] : [empty('لسه مفيش أدوار. دوس «+ دور جديد» واعمل أول واحد.')]));
  }
  load();
  return box;
}
