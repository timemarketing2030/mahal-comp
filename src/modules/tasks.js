// مهمة مباشرة: القائد ينزّل مهمة لحد من فريقه من غير المساعد، ويتابع مين خلّص اللي نزّله (بإيده أو بالمساعد).
// بتتفتح من مكانين: «مهمة مباشرة» على مستوى المنصة، و«مهام الفريق» جوه البراند (brand موجود: فريق البراند ده ومهامه بس + متابعته).
// على مستوى المنصة: تختار الشخص الأول، وبعدين البراند والقسم اللي ليك صلاحية توجّهه فيهم (والسيرفر بيتأكد تاني).
import { h, card, empty } from '../core/ui.js';
import { MODULES } from './index.js';
import { isLeader, leadsBrand } from '../core/permissions.js';
import { chatAboutTask } from '../core/chat.js';
import { parseWork } from '../core/todo-model.js';
import { teamWork } from './follow.js';
import { taskTitle } from '../core/task-card.js';
import { filesGrid } from '../core/task-files.js';
import { needsOk } from '../shared/task-stage.js';
import { stageLine, judgeBtns } from '../core/task-stage.js';
import { loadDueRules, autoDue, moveDueBtn, canMoveDue, dueAskBox, movedText } from '../core/task-due.js';
import { undoToast } from '../core/undo.js';
import { canUnapprove, unapproveBtn } from '../core/task-undo.js';

const boss = m => !!(m?.isOwner || m?.isAdmin);
// مدير البراند: المالك ومدير النظام يختاروا «مهمة» أو «تذكير» (إشعار)، وغيرهم تذكير بس؛ مدير القسم والموظفين مهام عادي. المالك مراقب ومابيظهرش هنا.
const isBrandMgr = p => Object.values(p?.brands || {}).some(b => b?.manager);

// البراندات والأقسام اللي «أنا» أقدر أوجّه «هو» فيها. نفس منطق canDirect في functions/src/assistant.js
export function targetsFor(me, p, brands) {
  const out = [];
  for (const b of brands) {
    const his = p.brands?.[b.id];
    if (!his) continue; // اللي مالوش دور في البراند مايظهرلوش فيه (حتى لو مدير نظام)
    const enabled = MODULES.filter(m => m.scope === 'brand' && !m.always && b.modules?.[m.id]?.enabled);
    // الأمين العام: لو «ينزّل مهام» مفتوحة له، ولمدير البراند لو «مدراء البراندات» مفتوحة كمان
    const off = me.brands?.[b.id]?.secretaryOff || [], sec = me.brands?.[b.id]?.secretary === true && !off.includes('assign') && !(his.manager && off.includes('managers'));
    if (boss(me) || me.brands?.[b.id]?.manager || sec) {
      out.push({ brand: b, general: true, mods: enabled.filter(m => his?.modules?.[m.id] && (boss(me) || me.brands[b.id].manager || m.id !== 'accounting')) });
      continue;
    }
    const mods = enabled.filter(m => me.brands?.[b.id]?.modules?.[m.id] === 'manager' && his?.modules?.[m.id]);
    if (mods.length) out.push({ brand: b, general: false, mods });
  }
  return out;
}

const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
const plusDays = n => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date(Date.now() + n * 864e5));
const shortDay = d => new Date(d + 'T12:00:00Z').toLocaleDateString('ar-EG-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'numeric', timeZone: 'UTC' });
const initial = p => (String(p.name || p.email || '?').trim()[0] || '?').toUpperCase();
const avatar = (p, cls = '') => h('span', { class: 'tk-av ' + cls }, initial(p));
// زرار من مجموعة (بيتلوّن لما يتختار)
const seg = (items, cur, pick) => h('div', { class: 'tk-seg' }, items.map(([v, label]) =>
  h('button', { type: 'button', class: v === cur ? 'on' : '', onclick: () => pick(v) }, label)));

export async function render({ store, member, brands, user, brand = null }) {
  const name = brand ? 'مهام الفريق' : 'مهمة مباشرة';
  if (brand) brands = [brand];
  if (brand ? !leadsBrand(member, brand) : !isLeader(member)) return card(name, empty('القسم ده للمديرين بس.'));
  if (user.realEmail) return card(name, empty('إنت فاتح المنصة بعين حد تاني. اقفل «شوف بعينه» الأول.'));
  const wrap = h('div', { class: 'tk-page' });
  const list = h('section', { class: 'card tk-list' }, h('div', { class: 'muted small' }, 'بيحمّل…'));
  const add = form({ store, member, brands, inBrand: !!brand, onDone: () => { refreshMine(); team?.refresh(); } });
  let team = null;
  wrap.append(add.el, list);

  const ui = { tab: 'open' };
  let all = [];
  const brandName = id => id ? brands.find(b => b.id === id)?.name || id : 'عامة';
  function draw() {
    const t0 = today();
    const open = all.filter(t => !t.done && !t.cancelled), late = open.filter(t => t.due && t.due < t0), done = all.filter(needsOk), shut = all.filter(t => t.cancelled || (t.done && !t.approvedAt && !needsOk(t))), okd = all.filter(t => t.approvedAt).sort((a, b) => String(b.approvedAt).localeCompare(String(a.approvedAt)));
    if (ui.tab === 'shut' && !shut.length) ui.tab = 'open';
    const shown = { open, late, done, ok: okd, shut }[ui.tab];
    const stat = (v, n, label, cls) => h('button', { type: 'button', class: 'tk-stat ' + cls + (ui.tab === v ? ' on' : ''), onclick: () => { ui.tab = v; draw(); } }, h('b', {}, n), h('span', {}, label));
    const row = t => h('li', { class: 'tk-row' + (t.approvedAt ? ' done' : '') },
      avatar({ name: t.assigneeName || t.assignee }),
      h('div', { class: 'tk-main' },
        t.parentTitle ? h('small', { class: 'tk-up', title: 'مربوطة بمهمة عليك' }, '🔗 من: ', t.parentTitle) : null, taskTitle(t, { after: () => { refreshMine(); team?.refresh(); } }),
        h('div', { class: 'tk-meta' }, t.assigneeName || t.assignee, ' · ', brandName(t.brandId), t.ref && (t.ref.label || t.ref.order) ? ' · 📝 ' + (t.ref.label || 'طلب #' + t.ref.order) : null, movedText(t) ? ' · ' + movedText(t) : null, t.note ? h('span', { class: 'tk-note' }, ' · 💬 ', t.note) : null), t.cancelled ? null : stageLine(t), filesGrid(t, { pick: needsOk(t) }), dueAskBox(store, t, { judge: canMoveDue(t, member, user.email), after: () => { draw(); team?.refresh(); } })),
      h('div', { class: 'tk-side' },
        t.cancelled ? h('span', { class: 'pill gray' }, 'اتلغت') : t.approvedAt ? null : t.done ? h('span', { class: 'pill green' }, '✓ خلصت')
          : t.due ? h('span', { class: 'pill ' + (t.due < t0 ? 'red' : t.due === t0 ? 'orange' : 'blue') }, t.due < t0 ? 'متأخرة · ' + t.due.slice(5) : t.due === t0 ? 'النهارده' : 'لحد ' + t.due.slice(5))
          : h('span', { class: 'pill gray' }, 'من غير ميعاد'),
        canMoveDue(t, member, user.email) && !t.dueAsk ? moveDueBtn(store, t, () => { draw(); team?.refresh(); }) : null,
        needsOk(t) ? judgeBtns(store, t, refreshMine) : null,
        // المعتمد مقفول هو وشاته لحد ما يترجّع للاعتماد
        canUnapprove(t, user.email, member) ? unapproveBtn(store, t, refreshMine) : null,
        !t.cancelled && !t.approvedAt ? h('button', { type: 'button', class: 'tk-chat', title: 'ابعتله رسالة في الشات عن المهمة دي (بمنشن)', onclick: ev => chatAboutTask(t, ev) }, '💬') : null));
    list.replaceChildren(
      h('h3', {}, '📤 مهام نزّلتها'),
      h('div', { class: 'tk-stats' }, stat('open', open.length, 'مفتوحة', 'blue'), stat('late', late.length, 'متأخرة', 'red'), stat('done', done.length, 'مستنية اعتماد', 'orange'), stat('ok', okd.length, 'معتمدة', 'green')),
      // الملغي واللي بيتقفل من مكانه: مش مستنيين اعتماد، وبيترجّعوا من الكارت
      shut.length ? h('button', { type: 'button', class: 'pill tk-shut' + (ui.tab === 'shut' ? ' on' : ''), 'aria-pressed': String(ui.tab === 'shut'), onclick: () => { ui.tab = ui.tab === 'shut' ? 'open' : 'shut'; draw(); } }, `🗂️ ملغية أو اتقفلت من غير اعتماد (${shut.length})`) : '',
      shown.length ? h('ul', { class: 'tk-rows' }, shown.map(row))
        : h('div', { class: 'tk-empty' }, h('div', { class: 'big' }, ui.tab === 'late' ? '👌' : ui.tab === 'done' ? '👌' : ui.tab === 'ok' ? '👍' : '📝'),
          ui.tab === 'late' ? 'مفيش حاجة متأخرة' : ui.tab === 'done' ? 'مفيش شغل مستني اعتماد' : ui.tab === 'ok' ? 'لسه مفيش مهام اتعتمدت' : all.length ? 'كل المهام اتقفلت 🎉' : 'لسه مانزّلتش مهام. اختار حد من الفريق وابدأ.'));
  }
  async function refreshMine() {
    try { all = (await store.call('teamTask', { action: 'mine' })).filter(t => !brand || t.brandId === brand.id); draw(); }
    catch (e) { list.replaceChildren(h('h3', {}, '📤 مهام نزّلتها'), empty('⚠️ ' + e.message)); }
  }
  refreshMine();
  if (!brand) return wrap;
  // جوه البراند: شغل الفريق المفتوح وإنجاز التودو تحت الفورم على طول
  team = teamWork({ store, member, brands, user, brandId: brand.id, give: who => { add.pick(who, today()); add.el.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
  return h('div', {}, wrap, h('h3', { class: 'tk-team-h' }, '👁️ شغل الفريق: واقف فين ومين استلم'), team.el);
}

// الشخص ← البراند (اختياري للمالك ومدير النظام) ← القسم ← المهمة
function form({ store, member, brands, onDone, inBrand = false }) {
  const st = { who: '', brand: '', mod: '', due: '', prio: 'normal', kind: 'task', follow: false };
  let people = [], targets = [];
  const q = h('input', { type: 'search', class: 'tk-search', placeholder: '🔍 دوّر على حد من الفريق' });
  const peopleBox = h('div', { class: 'tk-people' }, h('div', { class: 'muted small' }, 'بيحمّل الفريق…'));
  const whereBox = h('div', {});
  // شغل الشخص: كل بند مهمة لوحدها، وتحتها مهام فرعية بالترتيب لو محتاجة. اللزق من كذا سطر بيتقسم لوحده
  const blank = (x = {}) => ({ title: '', details: '', steps: [], more: !!x.details, ...x });
  let work = [blank()];
  const workBox = h('div', { class: 'tk-work' });
  try { const pf = JSON.parse(sessionStorage.getItem('mahal_task_prefill') || 'null'); if (pf) { work = [blank({ title: pf.title || '', details: pf.details || '' })]; st.parent = pf.parent || null; st.pre = pf.who || ''; st.due = pf.due || ''; sessionStorage.removeItem('mahal_task_prefill'); } } catch { }
  const focusAt = sel => { const l = workBox.querySelectorAll(sel); l[l.length - 1]?.focus(); };
  function drawWork() {
    const rem = reminder();
    if (rem) work = [Object.assign(work[0] || blank(), { more: true })];
    workBox.replaceChildren(...work.map((w, i) => {
      const title = h('input', { class: 'tk-input tk-title-in', value: w.title, maxlength: 140, 'aria-label': rem ? 'التذكير' : `المطلوب ${i + 1}`, placeholder: rem ? 'فكّره بإيه؟ مثلًا: تقرير الأسبوع مطلوب الخميس' : i ? 'مطلوب تاني لنفس الشخص' : 'المطلوب إيه؟ مثلًا: راجع طلبات النهارده المتأخرة',
        oninput: e => { w.title = e.target.value; },
        onkeydown: e => { if (e.key === 'Enter' && !rem && w.title.trim()) { e.preventDefault(); work.splice(i + 1, 0, blank()); drawWork(); workBox.querySelectorAll('.tk-title-in')[i + 1]?.focus(); } },
        onpaste: e => { const l = parseWork(e.clipboardData?.getData('text')); if (rem || l.length + (l[0]?.steps.length || 0) < 2) return; e.preventDefault(); work.splice(i, 1, ...(w.title.trim() ? [w] : []), ...l.map(blank)); drawWork(); } });
      const stepRow = (v, k) => h('div', { class: 'tk-stepline' }, h('span', { class: 'td-box' }, k + 1),
        h('input', { class: 'tk-input tk-step-in', value: v, maxlength: 140, placeholder: 'مهمة فرعية ' + (k + 1), 'aria-label': 'مهمة فرعية ' + (k + 1), oninput: e => { w.steps[k] = e.target.value; },
          onkeydown: e => { if (e.key === 'Enter' && w.steps[k].trim()) { e.preventDefault(); w.steps.splice(k + 1, 0, ''); drawWork(); workBox.children[i].querySelectorAll('.tk-step-in')[k + 1]?.focus(); } } }),
        h('button', { type: 'button', class: 'td-del', 'aria-label': 'شيل المهمة الفرعية', onclick: () => { w.steps.splice(k, 1); drawWork(); } }, '✕'));
      return h('div', { class: 'tk-item' },
        h('div', { class: 'tk-stepline' }, title, work.length > 1 ? h('button', { type: 'button', class: 'td-del', 'aria-label': 'شيل المطلوب ده', onclick: () => { work.splice(i, 1); drawWork(); } }, '✕') : null),
        w.more ? h('textarea', { class: 'tk-input', rows: 3, placeholder: 'تفاصيل أو لينكات (اختياري)', maxlength: 1500, oninput: e => { w.details = e.target.value; } }, w.details) : null,
        w.steps.length ? h('div', { class: 'tk-steps' }, w.steps.map(stepRow)) : null,
        rem ? null : h('div', { class: 'chips' },
          h('button', { type: 'button', class: 'btn small', onclick: () => { w.steps.push(''); drawWork(); workBox.children[i].querySelectorAll('.tk-step-in')[w.steps.length - 1]?.focus(); } }, '＋ مهمة فرعية'),
          w.more ? null : h('button', { type: 'button', class: 'btn small', onclick: () => { w.more = true; drawWork(); workBox.children[i].querySelector('textarea')?.focus(); } }, '📝 تفاصيل')));
    }), ...(rem || work.length >= 30 ? [] : [h('button', { type: 'button', class: 'btn tk-more', onclick: () => { work.push(blank()); drawWork(); focusAt('.tk-title-in'); } }, '＋ مطلوب تاني لنفس الشخص')]));
  }
  const dueBox = h('div', {}), prioBox = h('div', {});
  // «يتابعها مدير القسم»: المهمة مباشرة للموظف، والمدير يتابع ويعتمد الأول. اسمه بييجي من السيرفر حسب القسم المختار
  const followBox = h('label', { class: 'tk-follow', hidden: true }), whoCache = new Map(); let folFor = '';
  const drawFollow = async () => {
    const key = [st.who, st.brand, st.mod].join('|'); folFor = key;
    if (!st.who || !st.brand || reminder() || st.who === member.email) { followBox.hidden = true; return; }
    if (!whoCache.has(key)) { followBox.hidden = true; try { whoCache.set(key, (await store.call('teamTask', { action: 'followWho', to: st.who, brandId: st.brand, module: st.mod || null }))?.name || ''); } catch (e) { console.warn('follow who', e.message); return; } }
    if (folFor !== key) return;
    const name = whoCache.get(key), box = h('input', { type: 'checkbox', onchange: e => { st.follow = e.target.checked; } }); box.checked = st.follow;
    followBox.hidden = !name; followBox.replaceChildren(box, h('span', {}, h('b', {}, '👁️ يتابعها ', st.mod ? 'مدير القسم' : 'مدير البراند', ': ', h('span', { class: 'no-dialect' }, name)), h('small', { class: 'muted' }, 'المهمة بتروح للموظف مباشرة، والمدير يتابعها ويعتمد الشغل الأول وبعدها يوصلك.')));
  };
  const msg = h('div', { class: 'tk-msg' });
  const step = (n, label, ...body) => h('div', { class: 'tk-step' }, h('div', { class: 'tk-step-h' }, h('span', { class: 'tk-n' }, n), label), ...body);
  const kindBox = h('div', {});
  const head = h('h3', {}, '✅ مهمة جديدة'), reqLabel = h('span', {}, 'المطلوب');

  // جاي من «وزّع منها»: اللي هينزل هيتربط بالمهمة دي
  const upBox = h('div', {}), drawUp = () => upBox.replaceChildren(st.parent ? h('div', { class: 'tk-upbox' }, h('span', {}, '🔗 هتتربط بمهمتك: ', h('b', { dir: 'auto' }, st.parent.title)), h('button', { type: 'button', class: 'td-del', title: 'نزّلها من غير ربط', 'aria-label': 'شيل الربط', onclick: () => { const p = st.parent; st.parent = null; drawUp(); undoToast('هتنزل من غير ربط', () => { st.parent = p; drawUp(); }); } }, '✕')) : '');
  drawUp();
  const drawPeople = () => {
    const f = q.value.trim();
    const list = people.filter(p => !f || (p.name || '').includes(f) || p.email.includes(f.toLowerCase()));
    peopleBox.replaceChildren(...(list.length ? list.map(p => h('button', { type: 'button', class: 'tk-person' + (st.who === p.email ? ' on' : ''), title: p.email,
      onclick: () => { st.who = p.email; st.brand = null; st.mod = ''; drawPeople(); drawWhere(); drawMode(); } }, avatar(p), h('span', {}, p.name || p.email), isBrandMgr(p) ? h('small', { class: 'tk-tag' }, boss(member) ? '👑' : '👑 تذكير') : null))
      : [h('div', { class: 'muted small' }, people.length ? 'مفيش حد بالاسم ده' : 'مفيش حد تقدر تنزّله مهمة')]));
  };
  const drawWhere = () => {
    const p = people.find(x => x.email === st.who);
    if (!p) return drawFollow(), whereBox.replaceChildren(h('div', { class: 'muted small' }, 'اختار الشخص الأول.'));
    targets = targetsFor(member, p, brands);
    const bOpts = [...targets.map(t => [t.brand.id, t.brand.name]), ...(boss(member) && !inBrand ? [['', '🗂️ عامة']] : [])];
    if (st.brand === null || !bOpts.some(([v]) => v === st.brand)) st.brand = bOpts[0]?.[0] ?? '';
    const t = targets.find(x => x.brand.id === st.brand);
    const mOpts = !t || reminder() ? [] : [...(t.general ? [['', 'عام']] : []), ...t.mods.map(m => [m.id, m.icon + ' ' + m.name])];
    if (!mOpts.some(([v]) => v === st.mod)) st.mod = mOpts[0]?.[0] ?? '';
    whereBox.replaceChildren(...[
      bOpts.length > 1 ? seg(bOpts, st.brand, v => { st.brand = v; drawWhere(); drawDue(); }) : h('div', { class: 'small muted' }, bOpts[0]?.[1] || ''),
      mOpts.length > 1 ? seg(mOpts, st.mod, v => { st.mod = v; drawWhere(); }) : null].filter(Boolean));
    drawFollow();
  };
  // من غير اختيار = الميعاد التلقائي من قواعد المواعيد (الإدارة ← مواعيد المهام)
  let rulesOf = null; loadDueRules(store, brands).then(r => { rulesOf = r; drawDue(); });
  const auto = () => reminder() ? 'من غير' : 'تلقائي' + (rulesOf ? ': ' + shortDay(autoDue(rulesOf(st.brand), st.prio)) : '');
  const drawDue = () => {
    const d = h('input', { type: 'date', value: st.due, min: today(), 'aria-label': 'الميعاد', onchange: e => { st.due = e.target.value; drawDue(); } });
    dueBox.replaceChildren(h('div', { class: 'tk-due' }, seg([['', auto()], [today(), 'النهارده'], [plusDays(1), 'بكرة'], [plusDays(3), 'بعد 3 أيام']], st.due, v => { st.due = v; drawDue(); }), d));
  };
  const drawPrio = () => prioBox.replaceChildren(seg([['normal', 'عادية'], ['high', '🔥 مهمة'], ['low', 'على مهلها']], st.prio, v => { st.prio = v; drawPrio(); drawDue(); }));
  // مدير البراند: تذكير، أو مهمة لو اللي بيبعت المالك أو مدير النظام
  const reminder = () => isBrandMgr(people.find(x => x.email === st.who)) && (!boss(member) || st.kind === 'note');
  const drawMode = () => {
    const r = reminder();
    head.textContent = r ? '⏰ تذكير لمدير البراند' : '✅ مهمة جديدة';
    reqLabel.textContent = r ? 'التذكير' : 'المطلوب';
    kindBox.replaceChildren(...(boss(member) && isBrandMgr(people.find(x => x.email === st.who)) ? [seg([['task', '✅ مهمة في قايمته'], ['note', '⏰ تذكير بس']], st.kind, v => { st.kind = v; drawWhere(); drawMode(); })] : []));
    drawWork(); drawDue();
    prioBox.hidden = r; drawFollow();
    btn.textContent = r ? '⏰ ابعت التذكير' : '📨 نزّل المهمة';
  };
  q.addEventListener('input', drawPeople);
  drawWhere(); drawDue(); drawPrio(); drawWork();

  // الفريق اللي تقدر توجّهه (السيرفر بيقصّه على صلاحيتك، لأن القواعد مابتسمحش لغير المدير يقرا الأعضاء)
  store.call('teamTask', { action: 'people' }).then(ms => {
    people = ms.filter(p => p.email !== member.email && !p.isOwner && ((boss(member) && !inBrand) || targetsFor(member, p, brands).length))
      .sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email, 'ar'));
    if (st.pre && people.some(p => p.email === st.pre)) { st.who = st.pre; st.brand = null; }
    drawPeople(); drawWhere(); drawMode();
  }).catch(e => peopleBox.replaceChildren(h('div', { class: 'small' }, '⚠️ ' + e.message)));

  const btn = h('button', { class: 'primary tk-send', onclick: async () => {
    if (!st.who) return (msg.textContent = '⚠️ اختار الشخص'), (msg.className = 'tk-msg bad');
    const items = work.map(w => ({ title: w.title.trim(), details: w.details, steps: w.steps.map(x => x.trim()).filter(Boolean) }));
    if (items.some(w => !w.title && (w.steps.length || w.details.trim()))) return (msg.textContent = '⚠️ فيه مطلوب من غير عنوان'), (msg.className = 'tk-msg bad');
    const ready = items.filter(w => w.title);
    if (!ready.length) return (msg.textContent = '⚠️ اكتب المطلوب'), (msg.className = 'tk-msg bad'), focusAt('.tk-title-in');
    if (st.due && st.due < today()) return (msg.textContent = '⚠️ الميعاد في يوم فات. اختار النهارده أو يوم جاي.'), (msg.className = 'tk-msg bad');
    btn.disabled = true; msg.className = 'tk-msg'; msg.textContent = 'بينزّل…';
    try {
      if (reminder()) {
        const body = [ready[0].details.trim(), st.due && `الميعاد: ${st.due}`].filter(Boolean).join('\n');
        await store.call('sendNotice', { to: [st.who], type: 'notice', title: '⏰ تذكير: ' + ready[0].title, body, brandId: st.brand || null });
        msg.className = 'tk-msg ok'; msg.textContent = '✓ التذكير وصل';
        work = [blank()]; drawWork(); st.due = ''; drawDue();
        btn.disabled = false; return;
      }
      const r = await store.call('teamTask', { action: 'create', notify: true, ...(st.parent ? { parentId: st.parent.id } : {}), tasks: ready.map(w => ({ assignee: st.who, ...w, brandId: st.brand || null, module: st.mod || null, due: st.due || null, priority: st.prio, ...(st.follow && !followBox.hidden ? { follow: true } : {}) })) });
      msg.className = 'tk-msg ok'; msg.textContent = '✓ ' + r.done;
      work = [blank()]; drawWork(); st.due = ''; st.prio = 'normal'; st.follow = false; st.parent = null; drawUp(); drawDue(); drawPrio(); drawFollow(); onDone();
    } catch (e) { msg.className = 'tk-msg bad'; msg.textContent = '⚠️ ' + e.message; }
    btn.disabled = false;
  } }, '📨 نزّل المهمة');
  const pick = (who, due) => { if (!people.some(p => p.email === who)) return; st.who = who; st.brand = null; st.mod = ''; st.due = due || ''; q.value = ''; drawPeople(); drawWhere(); drawDue(); drawMode(); };
  const el = h('section', { class: 'card tk-form' },
    head, upBox,
    step(1, 'لمين؟', q, peopleBox, kindBox),
    step(2, 'فين؟', whereBox),
    step(3, reqLabel, workBox),
    step(4, 'الميعاد والأهمية', dueBox, prioBox), followBox,
    btn, msg);
  return { el, pick };
}
