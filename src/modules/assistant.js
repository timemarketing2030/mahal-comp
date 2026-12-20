// المساعد الذكي: شات مع Claude فاهم بيانات المنصة (حسب صلاحيتك)، بينزّل مهام للفريق ويبعت تنبيهات بعد ما تأكّد.
// وجنبه: «مهمة مباشرة» من غير المساعد، و«مهام نزّلتها» تتابع مين خلّص.
import { h, card, empty } from '../core/ui.js';
import { MODULES } from './index.js';

const KIND_ICON = { assign_tasks: '✅', send_notification: '📣', update_task: '✏️' };
const STATUS = { pending: '', done: '✓ اتنفّذ', cancelled: 'اتلغى', failed: '⚠️ ماتنفّذش' };
const SUGGEST = [
  'إيه أخبار المبيعات النهارده مقارنة بامبارح؟',
  'وزّع السلات المتروكة النهارده على فريق المبيعات',
  'مين من الفريق مادخلش المنصة النهارده؟',
  'إيه المهام المفتوحة اللي ميعادها عدّى؟',
  'ابعت تنبيه لفريق التجهيز إن فيه ضغط طلبات النهارده',
];

export async function render({ store, member, brands, user }) {
  if (user.realEmail) return card('المساعد الذكي', empty('إنت فاتح المنصة بعين حد تاني. المساعد بيشتغل بحسابك إنت بس، اقفل «شوف بعينه» الأول.'));
  const wrap = h('div', { class: 'grid ai-page' });
  let chatId = sessionStorage.getItem('mahal_ai_chat') || null;

  // ── الشات ──
  const log = h('div', { class: 'ai-log' });
  const input = h('textarea', { rows: 2, placeholder: 'اسأل أو اطلب: «نزّل مهمة لفريق المحتوى…»، «ابعت تنبيه…»، «إيه أرقام الأسبوع ده؟»', maxlength: 4000 });
  const send = h('button', { class: 'primary' }, 'ابعت');
  const status = h('span', { class: 'muted small' });
  // «تقيل»: الرسالة دي تروح لـ Claude (التحليل والتوزيع). من غيره السيرفر بيختار: Gemini للخفيف، وClaude لو الطلب فيه توزيع أو تحليل.
  const heavy = h('input', { type: 'checkbox' });
  const heavyBox = h('label', { class: 'small ai-heavy', title: 'للتحليل والتوزيع والخطط. من غيره المساعد بيختار لوحده.' }, heavy, ' 🧠 تقيل (Claude)');
  const histSel = h('select', { class: 'ai-hist' });

  const ENGINE = { claude: '🧠 Claude', gemini: '⚡ Gemini' };
  const bubble = (role, text, actions = [], engine = null) => h('div', { class: 'ai-msg ' + role },
    h('div', { class: 'ai-text' }, text),
    ...actions.map(a => actionCard(a)),
    engine ? h('div', { class: 'ai-engine' }, ENGINE[engine] || engine) : null);

  function actionCard(a) {
    const res = h('div', { class: 'small muted' }, a.result || STATUS[a.status] || '');
    const box = h('div', { class: 'ai-action ' + (a.status || 'pending') },
      h('div', { class: 'small' }, h('b', {}, KIND_ICON[a.kind] || '•', ' ', { assign_tasks: 'مهام', send_notification: 'تنبيه', update_task: 'تعديل مهمة' }[a.kind] || a.kind)),
      h('div', { class: 'ai-summary' }, a.summary), res);
    if (a.status === 'pending') {
      const go = h('button', { class: 'primary' }, '✓ نفّذ'), no = h('button', {}, 'إلغاء');
      const decide = async ok => {
        go.disabled = no.disabled = true; res.textContent = ok ? 'بينفّذ…' : 'بيلغي…';
        try {
          const r = await store.call('assistantAct', { id: a.id, ok });
          a.status = r.status; res.textContent = r.result || STATUS[r.status]; box.className = 'ai-action ' + r.status; btns.remove();
          if (ok) refreshMine();
        } catch (e) { res.textContent = '⚠️ ' + e.message; box.className = 'ai-action failed'; btns.remove(); }
      };
      go.addEventListener('click', () => decide(true)); no.addEventListener('click', () => decide(false));
      const btns = h('div', { class: 'chips' }, go, no);
      box.append(btns);
    }
    return box;
  }

  const showEmpty = () => log.replaceChildren(h('div', { class: 'ai-empty' },
    h('p', { class: 'muted' }, 'المساعد شايف البيانات اللي إنت ليك صلاحية عليها بس. أي مهمة أو تنبيه بيجهّزه بيستنى «نفّذ» منك.'),
    h('div', { class: 'chips' }, SUGGEST.map(s => h('button', { class: 'link', onclick: () => { input.value = s; input.focus(); } }, s)))));

  async function openChat(id) {
    chatId = id || null;
    if (id) sessionStorage.setItem('mahal_ai_chat', id); else sessionStorage.removeItem('mahal_ai_chat');
    if (!id) return showEmpty();
    log.replaceChildren(h('div', { class: 'muted small' }, 'بيحمّل المحادثة…'));
    const c = await store.aiChat(id).catch(() => null);
    if (!c) { chatId = null; sessionStorage.removeItem('mahal_ai_chat'); return showEmpty(); }
    log.replaceChildren(...(c.view || []).map(v => bubble(v.role, v.text, v.actions || [], v.engine)));
    log.scrollTop = log.scrollHeight;
  }

  async function loadHistory() {
    const list = await store.aiChats(user.email).catch(() => []);
    histSel.replaceChildren(h('option', { value: '' }, '+ محادثة جديدة'),
      ...list.map(c => h('option', { value: c.id, selected: c.id === chatId }, (c.title || 'محادثة').slice(0, 50))));
  }
  histSel.addEventListener('change', () => openChat(histSel.value));

  async function submit() {
    const text = input.value.trim();
    if (!text || send.disabled) return;
    if (!chatId) log.replaceChildren();
    log.append(bubble('user', text));
    const wait = bubble('assistant', 'بيفكّر ويجيب البيانات…'); wait.classList.add('wait');
    log.append(wait); log.scrollTop = log.scrollHeight;
    input.value = ''; send.disabled = true; status.textContent = '';
    try {
      const r = await store.call('assistantChat', { chatId, text, heavy: heavy.checked });
      heavy.checked = false;
      const fresh = !chatId;
      chatId = r.chatId; sessionStorage.setItem('mahal_ai_chat', chatId);
      wait.replaceWith(bubble('assistant', r.reply, r.actions || [], r.engine));
      if (r.fellBack) status.textContent = 'Gemini ماكانش متاح، فرد Claude.';
      if (fresh) loadHistory();
    } catch (e) {
      wait.replaceWith(bubble('assistant error', '⚠️ ' + e.message));
      input.value = text;
    }
    send.disabled = false; log.scrollTop = log.scrollHeight;
  }
  send.addEventListener('click', submit);
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });
  const del = h('button', { class: 'link danger', onclick: async () => {
    if (!chatId || !confirm('تمسح المحادثة دي؟')) return;
    await store.deleteAiChat(chatId).catch(() => {}); await openChat(null); loadHistory();
  } }, 'امسح');

  wrap.append(card('🤖 المساعد الذكي',
    h('div', { class: 'chips' }, histSel, del),
    log,
    h('div', { class: 'ai-input' }, input, h('div', {}, send)),
    h('div', { class: 'chips' }, heavyBox, status)));
  await Promise.all([openChat(chatId), loadHistory()]);

  // ── مهمة مباشرة (من غير المساعد) ──
  wrap.append(directTask({ store, member, brands, onDone: () => refreshMine() }));

  // ── مهام نزّلتها ──
  const mineBox = h('div', {}, h('div', { class: 'muted small' }, 'بيحمّل…'));
  wrap.append(card('مهام نزّلتها', mineBox));
  async function refreshMine() {
    try {
      const ts = await store.call('teamTask', { action: 'mine' });
      const open = ts.filter(t => !t.done), done = ts.filter(t => t.done).slice(0, 15);
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh' }).format(new Date());
      const row = t => h('li', {},
        h('div', {}, h('b', {}, t.title), h('small', { class: 'muted' }, ' ← ', t.assigneeName || t.assignee, ' · ', brands.find(b => b.id === t.brandId)?.name || t.brandId)),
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

// نموذج مهمة مباشرة: البراند ← القسم ← الشخص (اللي ليك صلاحية عليه بس، والسيرفر بيتأكد تاني)
function directTask({ store, member, brands, onDone }) {
  const boss = member.isOwner || member.isAdmin;
  const bSel = h('select', {}, brands.filter(b => boss || member.brands?.[b.id]).map(b => h('option', { value: b.id }, b.name)));
  const mSel = h('select', {});
  const who = h('select', {});
  const title = h('input', { placeholder: 'المهمة', maxlength: 140 });
  const details = h('textarea', { rows: 2, placeholder: 'التفاصيل (اختياري)', maxlength: 1500 });
  const due = h('input', { type: 'date' });
  const msg = h('span', { class: 'small' });
  let people = [];
  const canMod = (b, m) => boss || member.brands?.[b]?.manager || member.brands?.[b]?.modules?.[m] === 'manager';
  const drawMods = () => {
    const b = brands.find(x => x.id === bSel.value);
    const mods = MODULES.filter(m => m.scope === 'brand' && !m.always && b?.modules?.[m.id]?.enabled && canMod(b.id, m.id));
    mSel.replaceChildren(...(boss || member.brands?.[b?.id]?.manager ? [h('option', { value: '' }, 'عام (من غير قسم)')] : []), ...mods.map(m => h('option', { value: m.id }, m.icon + ' ' + m.name)));
    drawWho();
  };
  const drawWho = () => {
    const b = bSel.value, m = mSel.value;
    const list = people.filter(p => p.email !== member.email && (m ? p.brands?.[b]?.modules?.[m] : p.brands?.[b]));
    who.replaceChildren(...(list.length ? list.map(p => h('option', { value: p.email }, p.name || p.email)) : [h('option', { value: '' }, 'مفيش حد في القسم ده')]));
  };
  bSel.addEventListener('change', drawMods); mSel.addEventListener('change', drawWho);
  // أسامي الفريق اللي يشوفهم (السيرفر بيقصّها على صلاحيته، لأن القواعد مابتسمحش لغير المدير يقرا الأعضاء)
  store.call('teamTask', { action: 'people' }).then(ms => { people = ms; drawMods(); }).catch(() => { people = []; drawMods(); });
  const btn = h('button', { class: 'primary', onclick: async () => {
    if (!who.value || !title.value.trim()) return (msg.textContent = ' ⚠️ اختار الشخص واكتب المهمة');
    btn.disabled = true; msg.textContent = ' بينزّل…';
    try {
      const r = await store.call('teamTask', { action: 'create', notify: true, tasks: [{ assignee: who.value, title: title.value, details: details.value, brandId: bSel.value, module: mSel.value || null, due: due.value || null }] });
      msg.textContent = ' ✓ ' + r.done; title.value = details.value = due.value = ''; onDone();
    } catch (e) { msg.textContent = ' ⚠️ ' + e.message; }
    btn.disabled = false;
  } }, 'نزّل المهمة');
  return card('مهمة مباشرة', h('div', { class: 'form' }, bSel, mSel, who, title, details, h('label', { class: 'small' }, 'آخر ميعاد ', due), h('div', {}, btn, msg)));
}
