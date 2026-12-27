// فريق البراند: مدير البراند (brands[b].manager) يضيف أعضاء لبراندُه ويوزّع أدوار أقسامه.
// كله من السيرفر (brandTeam) وهو اللي بيحكم: براندُه بس، من غير الحسابات، ومن غير مدير النظام والمالك ومديري البراند.
import { h, card, empty } from '../core/ui.js';
import { uiConfirm, uiError, uiForm } from '../core/dialog.js';
import { undoToast } from '../core/undo.js';
import { MODULES, ROLE_LABELS, ROLE_HELP } from './index.js';

const PRIVATE = ['accounting', 'suppliers']; // مابيتوزّعوش من هنا
const tel = v => /^[+\d٠-٩][\d٠-٩\s-]{7,}$/.test(String(v || '').trim());

export async function render({ store, member, brand, user }) {
  // القسم جوه كل براند: مدير البراند بيشوف فريق البراند اللي هو فاتحه (ومدير النظام أي براند)
  if (!brand || !(member?.isAdmin || member?.brands?.[brand.id]?.manager === true)) return card('فريق البراند', empty('القسم ده لمدير البراند بس.'));
  const mine = [brand];
  const ui = { brand: brand.id, open: null };
  const box = h('div', {}, h('div', { class: 'muted small' }, 'بيحمّل…'));
  const readOnly = !!user?.realEmail; // «شوف بعينه»: فرجة بس
  let team = [];
  const B = () => mine.find(b => b.id === ui.brand);
  const mods = () => MODULES.filter(m => m.scope === 'brand' && !m.central && !m.parent && !PRIVATE.includes(m.id) && B().modules?.[m.id]?.enabled === true);
  const call = data => store.call('brandTeam', { brandId: ui.brand, ...data });
  const load = async () => { try { team = await call({ action: 'list' }); } catch (e) { box.replaceChildren(empty('⚠️ ' + (e.message || 'الفريق ماحمّلش'))); return; } draw(); };
  const summary = p => p.manager ? '👑 مدير البراند' : [p.secretary ? '🏛️ الأمين العام' : null, p.follower ? '👁️ متابع الفريق' : null, ...mods().filter(m => p.modules[m.id]).map(m => `${m.icon} ${ROLE_LABELS[p.modules[m.id]] || p.modules[m.id]}`)].filter(Boolean).join(' · ') || 'مالوش دور لسه';

  async function setRole(p, mod, r) {
    const was = p.modules[mod.id] || null;
    if (was === r) return;
    const put = async v => { await call({ action: 'role', email: p.email, module: mod.id, role: v }); if (v) p.modules[mod.id] = v; else delete p.modules[mod.id]; draw(); };
    try { await put(r); } catch (e) { return uiError(e.message || String(e)); }
    undoToast(`${p.name}: ${mod.name} ← ${r ? ROLE_LABELS[r] || r : 'مالوش دور'}`, () => put(was));
  }
  async function setFollower(p, on) {
    const put = async v => { await call({ action: 'follower', email: p.email, on: v }); p.follower = v; draw(); };
    try { await put(on); } catch (e) { return uiError(e.message || String(e)); }
    undoToast(`${p.name}: ${on ? 'بقى متابع الفريق' : 'اتشال من متابعة الفريق'}`, () => put(!on));
  }
  async function remove(p) {
    if (!await uiConfirm(`تشيل ${p.name} من فريق ${B().name}؟\nهيتشال من البراند ده بس، وأدواره فيه هتتمسح. حسابه وأي براند تاني زي ما هم.`, { ok: 'شيله', danger: true })) return;
    try { await call({ action: 'remove', email: p.email }); } catch (e) { return uiError(e.message || String(e)); }
    ui.open = null; await load();
  }
  async function add() {
    const v = await uiForm(`تضيف مين لفريق ${B().name}؟\nاكتب إيميله أو رقم موبايله. هيدخل المنصة ويشوف البراند ده بس، وبعدها توزّع عليه أدواره.`,
      { name: ['الاسم', h('input', { autocomplete: 'off' })], id: ['الإيميل أو رقم الموبايل', h('input', { dir: 'ltr', autocomplete: 'off', inputmode: 'email' })] },
      { ok: 'ضيفه', check: x => !x.id ? 'اكتب الإيميل أو الرقم.' : !tel(x.id) && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x.id) ? 'الإيميل أو الرقم مش مظبوط.' : null });
    if (!v) return;
    try { ui.open = (await call({ action: 'add', name: v.name, ...(tel(v.id) ? { phone: v.id } : { email: v.id }) })).email; } catch (e) { return uiError(e.message || String(e)); }
    await load();
  }

  const person = p => {
    const open = ui.open === p.email;
    const head = h('button', { type: 'button', class: 'bt-head', 'aria-expanded': String(open), onclick: () => { ui.open = open ? null : p.email; draw(); } },
      h('strong', {}, p.name || p.email), h('small', { class: 'muted' }, summary(p)), h('span', { class: 'bt-arrow' }, p.locked ? '🔒' : open ? '▴' : '▾'));
    if (!open) return h('section', { class: 'card bt-person' }, head);
    if (p.locked) return h('section', { class: 'card bt-person' }, head, h('p', { class: 'muted small' }, 'أدواره بتتغيّر من مدير النظام بس.'));
    return h('section', { class: 'card bt-person' }, head,
      h('label', { class: 'check mr-mgr' }, h('input', { type: 'checkbox', checked: p.follower, disabled: readOnly, onchange: e => setFollower(p, e.target.checked) }), ' 👁️ متابع الفريق ', h('small', { class: 'muted' }, '(يشوف مهام الفريق ويفكّرهم بس)')),
      h('div', { class: 'mr-grid' }, mods().flatMap(mod => [h('span', { class: 'mr-mod' }, `${mod.icon} ${mod.name}`),
        h('div', { class: 'mr-chips', role: 'radiogroup', 'aria-label': mod.name }, [['', 'مالوش'], ...mod.roles.map(r => [r, ROLE_LABELS[r] || r])].map(([r, l]) => {
          const on = (p.modules[mod.id] || '') === r;
          return h('button', { type: 'button', role: 'radio', 'aria-checked': String(on), class: on ? 'on' : '', disabled: readOnly, title: r ? ROLE_HELP[mod.id]?.[r] || '' : 'مالوش دور في القسم ده', onclick: () => setRole(p, mod, r || null) }, l);
        }))])),
      readOnly ? null : h('div', { class: 'bt-foot' }, h('button', { type: 'button', class: 'link danger', onclick: () => remove(p) }, 'شيله من فريق البراند')));
  };

  function draw() {
    box.replaceChildren(
      ...(mine.length > 1 ? [h('div', { class: 'tabs' }, mine.map(b => h('button', { type: 'button', class: b.id === ui.brand ? 'on' : '', onclick: () => { ui.brand = b.id; ui.open = null; load(); } }, b.name)))] : []),
      h('div', { class: 'bt-top' }, h('strong', {}, `فريق ${B().name} (${team.length})`), readOnly ? null : h('button', { type: 'button', class: 'btn small', onclick: add }, '+ عضو جديد')),
      ...(team.length ? team.map(person) : [empty('مفيش حد في الفريق لسه.')]));
  }
  load();
  return h('div', {}, h('p', { class: 'muted small' }, 'بتضيف أعضاء لبراندك وتوزّع أدوار أقسامه. الحسابات ومدير البراند ومدير النظام من مدير النظام بس.'), box);
}
