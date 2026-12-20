// مهمة مباشرة: القائد ينزّل مهمة لحد من فريقه من غير المساعد، ويتابع مين خلّص اللي نزّله (بإيده أو بالمساعد).
// على مستوى المنصة: تختار الشخص الأول، وبعدين البراند والقسم اللي ليك صلاحية توجّهه فيهم (والسيرفر بيتأكد تاني).
import { h, card, empty } from '../core/ui.js';
import { MODULES } from './index.js';
import { isLeader } from '../core/permissions.js';

const boss = m => !!(m?.isOwner || m?.isAdmin);

// البراندات والأقسام اللي «أنا» أقدر أوجّه «هو» فيها. نفس منطق canDirect في functions/src/assistant.js
export function targetsFor(me, p, brands) {
  const out = [];
  for (const b of brands) {
    const his = p.brands?.[b.id];
    if (!his && !boss(p)) continue;
    const enabled = MODULES.filter(m => m.scope === 'brand' && !m.always && b.modules?.[m.id]?.enabled);
    if (boss(me) || me.brands?.[b.id]?.manager) {
      out.push({ brand: b, general: true, mods: enabled.filter(m => his?.modules?.[m.id]) });
      continue;
    }
    const mods = enabled.filter(m => me.brands?.[b.id]?.modules?.[m.id] === 'manager' && his?.modules?.[m.id]);
    if (mods.length) out.push({ brand: b, general: false, mods });
  }
  return out;
}

export async function render({ store, member, brands, user }) {
  if (!isLeader(member)) return card('مهمة مباشرة', empty('القسم ده للمديرين بس.'));
  if (user.realEmail) return card('مهمة مباشرة', empty('إنت فاتح المنصة بعين حد تاني. اقفل «شوف بعينه» الأول.'));
  const wrap = h('div', { class: 'grid' });
  const mineBox = h('div', {}, h('div', { class: 'muted small' }, 'بيحمّل…'));
  wrap.append(form({ store, member, brands, onDone: () => refreshMine() }), card('مهام نزّلتها', mineBox));

  async function refreshMine() {
    try {
      const ts = await store.call('teamTask', { action: 'mine' });
      const open = ts.filter(t => !t.done), done = ts.filter(t => t.done).slice(0, 15);
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
      const row = t => h('li', {},
        h('div', {}, h('b', {}, t.title), h('small', { class: 'muted' }, ' ← ', t.assigneeName || t.assignee, ' · ', t.brandId ? brands.find(b => b.id === t.brandId)?.name || t.brandId : 'عامة')),
        h('div', { class: 'chips' },
          t.cancelled ? h('span', { class: 'pill gray' }, 'اتلغت') : t.done ? h('span', { class: 'pill green' }, '✓ خلصت') : null,
          !t.done && t.due ? h('span', { class: 'pill ' + (t.due < today ? 'red' : 'orange') }, 'لحد ' + t.due) : null,
          t.note ? h('small', { class: 'muted' }, t.note) : null));
      mineBox.replaceChildren(ts.length ? h('ul', { class: 'list' }, [...open, ...done].map(row)) : empty('لسه مانزّلتش مهام.'));
    } catch (e) { mineBox.replaceChildren(empty('⚠️ ' + e.message)); }
  }
  refreshMine();
  return wrap;
}

// الشخص ← البراند (اختياري للمالك ومدير النظام) ← القسم
function form({ store, member, brands, onDone }) {
  const who = h('select', {}, h('option', { value: '' }, 'بيحمّل الفريق…'));
  const bSel = h('select', {});
  const mSel = h('select', {});
  const title = h('input', { placeholder: 'المهمة', maxlength: 140 });
  const details = h('textarea', { rows: 3, placeholder: 'التفاصيل (اختياري)', maxlength: 1500 });
  const due = h('input', { type: 'date' });
  const msg = h('span', { class: 'small' });
  let people = [], targets = [];

  const drawBrands = () => {
    const p = people.find(x => x.email === who.value);
    targets = p ? targetsFor(member, p, brands) : [];
    bSel.replaceChildren(
      ...(boss(member) && p ? [h('option', { value: '' }, '🗂️ عامة (من غير براند)')] : []),
      ...targets.map(t => h('option', { value: t.brand.id }, t.brand.name)));
    bSel.hidden = !p;
    drawMods();
  };
  const drawMods = () => {
    const t = targets.find(x => x.brand.id === bSel.value);
    mSel.replaceChildren(...(!t ? [] : [...(t.general ? [h('option', { value: '' }, 'عام (من غير قسم)')] : []), ...t.mods.map(m => h('option', { value: m.id }, m.icon + ' ' + m.name))]));
    mSel.hidden = !t;
  };
  who.addEventListener('change', drawBrands); bSel.addEventListener('change', drawMods);
  // الفريق اللي تقدر توجّهه (السيرفر بيقصّه على صلاحيتك، لأن القواعد مابتسمحش لغير المدير يقرا الأعضاء)
  store.call('teamTask', { action: 'people' }).then(ms => {
    people = ms.filter(p => p.email !== member.email && (boss(member) || targetsFor(member, p, brands).length))
      .sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email, 'ar'));
    who.replaceChildren(h('option', { value: '' }, people.length ? 'اختار الشخص…' : 'مفيش حد تقدر تنزّله مهمة'), ...people.map(p => h('option', { value: p.email }, p.name || p.email)));
    drawBrands();
  }).catch(e => who.replaceChildren(h('option', { value: '' }, '⚠️ ' + e.message)));

  const btn = h('button', { class: 'primary', onclick: async () => {
    if (!who.value || !title.value.trim()) return (msg.textContent = ' ⚠️ اختار الشخص واكتب المهمة');
    btn.disabled = true; msg.textContent = ' بينزّل…';
    try {
      const r = await store.call('teamTask', { action: 'create', notify: true, tasks: [{ assignee: who.value, title: title.value, details: details.value, brandId: bSel.value || null, module: mSel.value || null, due: due.value || null }] });
      msg.textContent = ' ✓ ' + r.done; title.value = details.value = due.value = ''; onDone();
    } catch (e) { msg.textContent = ' ⚠️ ' + e.message; }
    btn.disabled = false;
  } }, 'نزّل المهمة');
  return card('✅ مهمة مباشرة', h('div', { class: 'form' }, who, bSel, mSel, title, details, h('label', { class: 'small' }, 'آخر ميعاد ', due), h('div', {}, btn, msg)));
}
