// الشات الداخلي: قنوات حسب الصلاحية + رسايل خاصة + جروبات. الكتابة كلها من السيرفر (chatSend) عشان يبعت push.
// المعرّفات:
//   all                 📰 الأخبار: الكل بيقرا، والمالك ومدير النظام بس اللي بينزّلوا فيها
//   b~<brand>           فريق البراند
//   bm~<brand>~<module> فريق قسم في البراند (+ مدير البراند والمديرين)
//   dm~<a>~<b>          رسايل خاصة بين اتنين (الإيميلين مترتبين)
//   g~<id>              جروب: أعضاؤه في members بتاع مستند الشات (brandId = اتعمل من شات براند، فبيظهر جواه)
//   me~<email>          «🤖 تذكيراتي»: محادثة الشخص مع المنصة (تذكير المهام والتصعيد)
const boss = m => !!(m?.isOwner || m?.isAdmin);

export function parseChatId(id) {
  const s = String(id || '');
  if (s === 'all') return { kind: 'channel', scope: 'all' };
  const p = s.split('~');
  if (p[0] === 'b' && p.length === 2 && p[1]) return { kind: 'channel', scope: 'brand', brandId: p[1] };
  if (p[0] === 'bm' && p.length === 3 && p[1] && p[2]) return { kind: 'channel', scope: 'module', brandId: p[1], module: p[2] };
  if (p[0] === 'dm' && p.length === 3 && p[1] && p[2] && p[1] < p[2]) return { kind: 'dm', members: [p[1], p[2]] };
  if (p[0] === 'me' && p.length === 2 && /^[^@\s~]+@[^@\s~]+$/.test(p[1])) return { kind: 'me', members: [p[1]] };
  if (p[0] === 'g' && p.length === 2 && /^[\w-]{6,40}$/.test(p[1])) return { kind: 'group' };
  return null;
}

export const dmId = (a, b) => 'dm~' + [String(a).toLowerCase(), String(b).toLowerCase()].sort().join('~');

// مين يقدر يشوف/يكتب في الشات ده. chat = مستند الشات (للجروبات بس)
export function canChat(m, id, chat = null) {
  const c = parseChatId(id);
  if (!m || !c) return false;
  if (c.kind === 'dm' || c.kind === 'me') return c.members.includes(m.email);
  if (c.kind === 'group') return !!chat?.members?.includes(m.email);
  if (boss(m)) return true;
  // outside = من بره الشركة (زي مالك براند وفريقه): غرفة «كل الفريق» مش ليه، وغرف براندُه بس
  if (c.scope === 'all') return m.outside !== true;
  const b = m.brands?.[c.brandId];
  if (!b) return false;
  if (c.scope === 'brand') return true;
  return !!(b.manager || b.modules?.[c.module]);
}

// مين يكتب: زي اللي بيشوف، ماعدا «الأخبار» (all) للمالك ومدير النظام بس
export const canPost = (m, id, chat = null) => canChat(m, id, chat) && !chat?.closed && (id !== 'all' || boss(m));

// براند الجروب الجديد: من المحادثة اللي اتعمل منها (from) أو من شات البراند (brandId)، ولازم يكون شايف البراند. null = جروب عام
export function groupBrand(me, { brandId, from } = {}, fromDoc = null) {
  const b = parseChatId(from)?.brandId || (from ? fromDoc?.brandId : brandId) || '';
  return b && /^[\w-]{1,60}$/.test(b) && canChat(me, 'b~' + b) ? b : null;
}

// الناس اللي بتظهر له في الشات: اللي من بره الشركة بيشوف فريق برانداته ومدير النظام بس
export const peopleFor = (me, members) => me?.outside !== true || boss(me) ? members
  : members.filter(m => m.email === me.email || m.isAdmin || Object.keys(me.brands || {}).some(b => m.brands?.[b]));

// المستلمين: كل اللي يقدر يشوف الشات، ماعدا الباعت واللي كاتم الشات
export function chatRecipients(members, id, chat, sender, muted = new Set()) {
  return members.filter(m => m.email && m.email !== sender && !muted.has(m.email) && canChat(m, id, chat)).map(m => m.email);
}

// «قائد» يقدر يعمل جروب: المالك، مدير النظام، مدير براند، أو مدير قسم
export const canMakeGroup = m => boss(m) || Object.values(m?.brands || {}).some(b => b?.manager || Object.values(b?.modules || {}).includes('manager'));

// «اجتماع» = جروب المكالمة: أي عضو يعمله من محادثة يقدر يشوفها، وأعضاؤه من اللي شايفين المحادثة دي بس. بيرجّع { name, members } أو null
export function meetingOf(me, { name, members = [], from }, fromChat, team) {
  if (!me || !parseChatId(from) || parseChatId(from).kind === 'me' || !canChat(me, from, fromChat)) return null;
  const clean = String(name || '').replace(/^📞\s*/, '').trim().slice(0, 56);
  if (!clean) return null;
  const ok = new Set(team.filter(m => canChat(m, from, fromChat)).map(m => m.email));
  const list = [...new Set([me.email, ...members.map(e => String(e).toLowerCase())])].filter(e => ok.has(e)).slice(0, 60);
  return list.length < 2 ? null : { name: '📞 ' + clean, members: list };
}

export const cleanText = t => String(t || '').replace(/\r/g, '').trim().slice(0, 4000);

// ستيكر = كود إيموجي متحرك من Noto (زي 1f602 أو 1f44d_1f3fb)
export const cleanSticker = s => (/^[0-9a-f]{4,6}(_[0-9a-f]{4,6}){0,4}$/.test(String(s || '')) ? String(s) : '');

// تفاعلات سريعة على الرسالة (زي واتساب): كل إيموجي = قايمة إيميلات اللي داسوا عليه
export const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏', '🔥', '✅'];
export function toggleReaction(reactions, emoji, email) {
  if (!REACTIONS.includes(emoji)) return null;
  const out = {};
  for (const [k, v] of Object.entries(reactions || {})) if (REACTIONS.includes(k) && Array.isArray(v)) out[k] = v.filter(Boolean);
  const list = out[emoji] || [];
  out[emoji] = list.includes(email) ? list.filter(e => e !== email) : [...list, email];
  if (!out[emoji].length) delete out[emoji];
  return out;
}

// الرد على رسالة: نسخة صغيرة من الرسالة الأصلية تتخزن مع الرد (عشان تفضل ظاهرة لو اتعدلت)
export function replyOf(id, m) {
  if (!m || m.deleted) return null;
  return { id: String(id), name: String(m.name || m.from || '').slice(0, 60), text: m.sticker ? '🎭 ستيكر' : String(m.text || '').slice(0, 120) };
}

// تحويل رسالة (↪️ زي واتساب): بنقل المحتوى من الرسالة الأصلية على السيرفر، مش من المتصفح.
// المرفق لازم يكون من المحادثة الأصلية على البكت بتاعنا، والمهمة مابتتنقلش (الكارت بتاع صاحبه)
export function forwardOf(m, srcChatId, bucket) {
  if (!m || m.deleted) return null;
  const sticker = cleanSticker(m.sticker);
  if (sticker) return { text: '', sticker };
  const file = cleanFile(m.file, srcChatId, bucket);
  const text = cleanText(m.text || (m.task?.title ? '📋 ' + m.task.title : ''));
  const link = cleanLink(m.link);
  const links = Array.isArray(m.links) ? m.links.slice(0, 10).map(cleanLink).filter(Boolean) : [];
  if (!text && !file && !link && !links.length) return null;
  return { text, ...(file ? { file } : {}), ...(link ? { link } : {}), ...(links.length ? { links } : {}) };
}

// خيط الرد: الرد بيروح لأول رسالة في الموضوع (لو رديت على رد، بيروح لأصله). null = مش موجودة أو اتمسحت
export function threadRoot(id, m) {
  if (!m || m.deleted || !/^[\w-]{1,40}$/.test(String(id || ''))) return null;
  return m.thread ? String(m.thread) : String(id);
}
// مين يتبلّغ برد في خيط: صاحب الرسالة الأصلية واللي ردّوا قبل كده (ويقدروا يشوفوا الشات)، ماعدا الباعت
export function threadRecipients(root, members, id, chat, sender) {
  const want = new Set([root?.from, ...(root?.threadPeople || [])].filter(Boolean));
  return members.filter(m => want.has(m.email) && m.email !== sender && canChat(m, id, chat)).map(m => m.email);
}

// تعديل/مسح: صاحب الرسالة بس، والمسح كمان للمدير. التعديل خلال يوم.
export const EDIT_WINDOW_MS = 7 * 24 * 3600 * 1000; // تعديل رسالتك خلال أسبوع
export function canEditMsg(me, m, now = Date.now()) {
  if (!m || m.deleted || m.sticker || m.from !== me?.email) return false;
  const at = m.at?.toMillis?.() ?? new Date(m.at).getTime();
  return now - at <= EDIT_WINDOW_MS;
}
export const canDeleteMsg = (me, m) => !!(m && !m.deleted && (m.from === me?.email || boss(me)));

// ── المرفقات (صور وملفات) ── بتترفع من السيرفر لـ Storage في chat/<chatId>/… ولينكها فيه token مش متخمّن
export const MAX_FILE = 10 * 1024 * 1024;
const BLOCKED_EXT = /\.(exe|bat|cmd|msi|scr|js|vbs|ps1|sh|apk|jar|com|html?|svg)$/i;
export function cleanFileName(n) {
  const s = String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').trim().slice(-100);
  return s || 'ملف';
}
export function checkUpload({ name, type, size }) {
  if (!size || size > MAX_FILE) return 'الملف لازم يكون أقل من 10 ميجا.';
  if (BLOCKED_EXT.test(String(name || ''))) return 'نوع الملف ده مش مسموح.';
  if (/html|svg|javascript/i.test(String(type || ''))) return 'نوع الملف ده مش مسموح.';
  return '';
}
// المرفق اللي جاي مع الرسالة لازم يكون من نفس المحادثة على البكت بتاعنا
export function cleanFile(f, chatId, bucket) {
  if (!f || typeof f !== 'object') return null;
  const prefix = `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(`chat/${chatId}/`)}`;
  const url = String(f.url || '');
  if (!url.startsWith(prefix) || !/[?&]token=[\w-]{20,}/.test(url)) return null;
  const out = { url, name: cleanFileName(f.name), type: String(f.type || '').slice(0, 80), size: Math.max(0, Math.min(MAX_FILE, Number(f.size) || 0)) };
  if (/^audio\//.test(out.type) && f.dur > 0) out.dur = Math.round(Math.min(f.dur, 3600));
  if (/^image\//.test(out.type) && f.w > 0 && f.h > 0) Object.assign(out, { w: Math.round(Math.min(f.w, 10000)), h: Math.round(Math.min(f.h, 10000)) });
  return out;
}

// تثبيت رسالة: في الخاص الاتنين، في الجروب أي عضو، في القنوات القادة بس
export function canPin(me, id) {
  const c = parseChatId(id);
  if (!c) return false;
  if (c.kind === 'dm' || c.kind === 'group' || c.kind === 'me') return true;
  return canMakeGroup(me);
}

// ── تذكير المهام في الشات ── بيتبعت في «🤖 تذكيراتي» بتاعة الشخص (me~<email>) ككارت مهمة
export const meChat = email => 'me~' + String(email).toLowerCase();
const DAY = 86400000;
// state: open | done (مستنية اعتماد) | approved — عشان الكارت يعرض الزراير الصح
export const taskState = t => t.approvedAt ? 'approved' : t.done ? 'done' : 'open';
export function taskCard(t) {
  return { id: String(t.id), title: String(t.title || '').slice(0, 140), due: /^\d{4}-\d{2}-\d{2}$/.test(t.due || '') ? t.due : null, assignee: t.assignee || '', assigneeName: t.assigneeName || '', by: t.by || '', byName: t.byName || '', brandId: t.brandId || null, state: taskState(t), ...(t.files?.length ? { files: t.files.length } : {}) };
}
// سطر في كارت «📝 تودو» (كذا مهمة لنفس الشخص في رسالة واحدة): الكارت + المهام الفرعية بحالتها
export const TODO_LINES = 20;
export const todoLine = t => ({ ...taskCard(t), ...(t.cancelled ? { cancelled: true } : {}), ...(t.seenAt ? { got: 'got' } : t.viewedAt ? { got: 'viewed' } : {}), ...(t.steps?.length ? { steps: t.steps.slice(0, 30).map(s => ({ id: String(s.id), text: String(s.text || '').slice(0, 140), done: !!s.done })) } : {}) });
export const todoIds = ids => [...new Set((Array.isArray(ids) ? ids : []).map(String))].filter(x => /^[\w-]{1,60}$/.test(x)).slice(0, TODO_LINES);
// القايمة بتتبعت من اللي نزّل مهامها بس، وكلها لنفس الشخص، وهو لازم يكون شايف المحادثة
export const todoLines = (tasks, email, sees) => tasks.length && tasks.every(t => t && !t.cancelled && t.by === email && t.assignee === tasks[0].assignee) && sees(tasks[0].assignee) ? tasks.map(todoLine) : null;
// التراجع عن الضغطات اللي بالغلط. بيرجّعوا سبب الرفض، أو null لو ينفع.
// «رجّعها مفتوحة»: صاحب المهمة بس، وقبل ما الشغل يتعتمد
export function reopenBlock(t, email) {
  if (!t || t.assignee !== email) return 'المهمة مش موجودة.';
  if (t.cancelled) return 'المهمة دي اتلغت، فمش هينفع تتفتح.';
  if (!t.done) return 'المهمة مفتوحة أصلًا.';
  if (t.approvedAt) return `الشغل ده اتعتمد${t.approvedByName ? ' من ' + t.approvedByName : ''}. لو لسه محتاج شغل، كلّمه يرجّعهولك للتعديل.`;
  return null;
}
// «تراجع» عن الاعتماد: اللي اعتمد بنفسه، وخلال الدقايق دي بس (نفس الرقم في src/core/task-undo.js)
export const UNAPPROVE_MIN = 10;
export function unapproveBlock(t, email, now = Date.now()) {
  if (!t || t.cancelled) return 'المهمة مش موجودة.';
  const last = t.approvedAt || t.followOkAt; // مرحلة المتابع بتترجع بنفس الطريقة طول ما الاعتماد النهائي لسه
  if (!t.done || !last) return 'المهمة مش متعتمدة دلوقتي.';
  if ((t.approvedAt ? t.approvedBy : t.followOkBy) !== email) return 'اللي اعتمد الشغل هو بس اللي يقدر يتراجع.';
  const at = last.toMillis?.() ?? new Date(last).getTime();
  return now - at <= UNAPPROVE_MIN * 60000 ? null : `عدّى أكتر من ${UNAPPROVE_MIN} دقايق على الاعتماد، فمش هينفع تراجع.`;
}
// لينك لمكان شغل جوه المنصة (زي مرحلة في رحلة المنتج): بيتفتح #/<brand>/<module> بس، فمفيش لينك بره
export function cleanLink(l) {
  if (!l || typeof l !== 'object') return null;
  const brandId = String(l.brandId || ''), module = String(l.module || ''), tab = String(l.tab || ''), step = String(l.step || '');
  if (!/^[\w-]{1,60}$/.test(brandId) || !/^[\w-]{1,40}$/.test(module) || !/^[\w:-]{0,60}$/.test(tab) || !/^[\w-]{0,40}$/.test(step)) return null;
  const label = cleanText(l.label).replace(/\n/g, ' ').slice(0, 80);
  if (!label) return null;
  // lib = مكان في مكتبة الميديا: {sec, open, prod} (القسم، الفولدر أو قسم المتجر، id المنتج)
  const L = l.lib && typeof l.lib === 'object' ? l.lib : null;
  const lib = L && /^[a-z]{1,20}$/.test(String(L.sec || '')) ? { sec: String(L.sec), ...(L.open ? { open: cleanText(L.open).replace(/\n/g, ' ').slice(0, 80) } : {}), ...(/^[\w.-]{1,80}$/.test(String(L.prod || '')) ? { prod: String(L.prod) } : {}) } : null;
  return { brandId, module, ...(tab ? { tab } : {}), ...(step ? { step } : {}), ...(lib ? { lib } : {}), ...(/^[\w.-]{1,80}$/.test(String(l.item || '')) ? { item: String(l.item) } : {}), label, icon: [...String(l.icon || '🔗')].slice(0, 2).join('') };
}
// مين يشوف/يربط رسالة بمهمة: صاحبها واللي نزّلها، أو القائد اللي فريقه فيه المهمة (seesAll)
export const canTalkTask = (email, t, seesAll = false) => !!t && (t.assignee === email || t.by === email || t.follow === email || (t.team || []).some(p => p.email === email) || seesAll);
// كلام كارت المهمة في الخاص بين صاحبها واللي نزّلها
export function taskTalkText(kind, { note = '', files = 0 } = {}) {
  const n = String(note || '').trim().slice(0, 500);
  return kind === 'reopen' ? '↩️ رجّعتها مفتوحة: كنت علّمتها «خلصت» بالغلط، ولسه شغال عليها.'
    : kind === 'unapprove' ? '↩️ الاعتماد اتلغى (كان بالغلط). الشغل لسه بيتراجع، ومش مطلوب منك حاجة دلوقتي.'
    : kind === 'done' ? (files ? '📤 رفعت الشغل على المهمة دي' : '✅ خلّصت المهمة دي') + (n ? `\n💬 ${n}` : '') + '\nمستني اعتمادك.'
    : kind === 'follow' ? '👁️ راجعت الشغل ده واعتمدته' + (n ? `\n💬 ${n}` : '') + '\nمستني اعتمادك النهائي.'
    : kind === 'approve' ? '👍 اعتمدت الشغل ده. تسلم إيدك!' + (n ? `\n💬 ${n}` : '')
    : '↩️ محتاج تعديل' + (n ? `:\n${n}` : '.');
}
// kind: due (النهارده آخر ميعاد) | late (متأخرة لصاحبها) | lateBoss (لللي نزّلها) | escalate (لمدير البراند) | nudge (حد فكّره بإيده)
export function reminderText(kind, t, { late = 0, from = '' } = {}) {
  const who = t.assigneeName || t.assignee;
  return kind === 'due' ? `⏰ النهارده آخر ميعاد للمهمة دي.`
    : kind === 'late' ? `⚠️ المهمة دي متأخرة ${late} يوم. لو خلصت دوس «✓ خلصت».`
    : kind === 'lateBoss' ? `⚠️ ${who} اتأخر ${late} يوم في مهمة انت نزّلتها.`
    : kind === 'escalate' ? `🚨 تصعيد: ${who} متأخر ${late} يوم في مهمة من ${t.byName || t.by || 'المنصة'}.`
    : `⏰ ${from || 'المدير'} بيفكّرك بالمهمة دي.`;
}
export const lateDays = (due, today) => Math.round((Date.parse(today) - Date.parse(due)) / DAY);
// التصعيد بعد 3 أيام تأخير: مديرين البراند، ولو مفيش (أو المهمة عامة) مدير النظام. من غير اللي نزّلها واللي ماسكها.
export const ESCALATE_AFTER = 3;
export function escalationTargets(members, t) {
  const skip = new Set([t.assignee, t.by].filter(Boolean));
  let to = t.brandId ? members.filter(m => m.brands?.[t.brandId]?.manager) : [];
  if (!to.filter(m => !skip.has(m.email)).length) to = members.filter(m => m.isAdmin);
  return [...new Set(to.map(m => m.email))].filter(e => !skip.has(e));
}

// ── اجتماع بميعاد ──
// الميعاد لازم يكون جاي (بعد دقيقة على الأقل) وفي خلال 60 يوم. بيرجّع Date أو null
export function meetTime(at, now = Date.now()) {
  const t = new Date(at || '').getTime();
  return Number.isFinite(t) && t > now + 60e3 && t < now + 60 * 864e5 ? new Date(t) : null;
}
// الاجتماعات اللي ميعادها خلال 10 دقايق (أو فات من أقل من 5) ولسه ماتبعتلهاش تذكير. chats = [{ id, ...doc }]
export const REMIND_BEFORE = 10 * 60e3;
export function dueMeetings(chats, now = Date.now()) {
  const ms = at => at?.toMillis?.() ?? (at ? new Date(at).getTime() : 0);
  return chats.filter(c => c?.meeting && c.meetAt && !c.meetReminded && ms(c.meetAt) - now <= REMIND_BEFORE && now - ms(c.meetAt) < 5 * 60e3 && Array.isArray(c.members) && c.members.length)
    .map(c => ({ id: c.id, name: String(c.name || '').replace(/^📞\s*/, '') || 'اجتماع', members: c.members, mins: Math.max(0, Math.round((ms(c.meetAt) - now) / 60e3)) }));
}

// مين فاتح (زي واتساب): من الجلسات. المتصفح بينبض كل دقيقة والشاشة ظاهرة والشخص بيتحرك،
// فآخر نبضة من أقل من دقيقتين ونص والجلسة ماتقفلتش = متصل دلوقتي. غير كده «آخر ظهور» = أحدث نبضة.
export const ONLINE_MS = 150e3;
export function presenceOf(sessions, now = Date.now()) {
  const out = {};
  for (const s of sessions || []) {
    const em = String(s.email || '').toLowerCase(), at = s.lastSeen ? new Date(s.lastSeen).getTime() : 0;
    if (!em || !at) continue;
    const on = !s.end && now - at < ONLINE_MS, p = out[em];
    if (!p || at > p.t) out[em] = { t: at, on: on || !!p?.on }; else if (on) p.on = true;
  }
  return Object.fromEntries(Object.entries(out).map(([em, p]) => [em, { seen: new Date(p.t).toISOString(), on: p.on }]));
}

// ── 📊 استطلاع رأي ── سؤال و2–10 اختيارات، والأصوات votes = { "رقم الاختيار": [إيميلات] } (Firestore مابيقبلش array جوه array)
export function cleanPoll(p) {
  if (!p || typeof p !== 'object') return null;
  const q = cleanText(p.q).replace(/\n+/g, ' ').slice(0, 200);
  const opts = [...new Set((Array.isArray(p.opts) ? p.opts : []).map(o => cleanText(o).replace(/\n+/g, ' ').slice(0, 80)).filter(Boolean))].slice(0, 10);
  if (!q || opts.length < 2) return null;
  return { q, opts, multi: p.multi === true, votes: {} };
}
// صوتك: picks = أرقام الاختيارات (واحد لو مش multi). [] = تشيل صوتك
export function votePoll(poll, picks, email) {
  if (!poll || !Array.isArray(poll.opts)) return null;
  let ix = [...new Set((Array.isArray(picks) ? picks : [picks]).map(Number))].filter(i => Number.isInteger(i) && i >= 0 && i < poll.opts.length);
  if (!poll.multi) ix = ix.slice(0, 1);
  const votes = {};
  poll.opts.forEach((_, i) => { const l = (poll.votes?.[i] || []).filter(e => e !== email); if (ix.includes(i)) l.push(email); if (l.length) votes[i] = l; });
  return { ...poll, votes };
}

// ── ⏰ فكّرني بالرسالة ── ميعاد من دقيقة لـ 60 يوم قدام
export function remindTime(at, now = Date.now()) {
  const t = new Date(at).getTime();
  return Number.isFinite(t) && t > now + 30e3 && t < now + 60 * 86400e3 ? new Date(t) : null;
}

// ── 🔗 معاينة اللينك ── أول لينك في الرسالة. السيرفر بيجيب الصفحة وبيقرا og:title/description/image.
export const firstUrl = t => (String(t || '').match(/https?:\/\/[^\s<>"']+/i) || [])[0]?.replace(/[)\].,،!?؟]+$/, '') || '';
// عناوين جوه الشبكة (والسيرفر نفسه ومعلوماته) ممنوعة عشان محدش يخلي السيرفر يقرا حاجة داخلية
export function privateIp(ip) {
  const s = String(ip || '').toLowerCase();
  if (/^::ffff:/.test(s)) return privateIp(s.slice(7));
  if (s.includes(':')) return s === '::1' || s === '::' || /^f[cd]/.test(s) || /^fe[89ab]/.test(s);
  const p = s.split('.').map(Number);
  if (p.length !== 4 || p.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}
const unent = s => String(s || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/\s+/g, ' ').trim();
export function parsePreview(html, url) {
  const h = String(html || '').slice(0, 300000);
  const meta = k => { for (const re of [new RegExp(`<meta[^>]+(?:property|name)=["']${k}["'][^>]*content=["']([^"']*)["']`, 'i'), new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${k}["']`, 'i')]) { const m = h.match(re); if (m) return unent(m[1]); } return ''; };
  const title = (meta('og:title') || meta('twitter:title') || unent((h.match(/<title[^>]*>([^<]*)<\/title>/i) || [])[1])).slice(0, 140);
  const desc = (meta('og:description') || meta('description') || meta('twitter:description')).slice(0, 200);
  let img = meta('og:image') || meta('twitter:image');
  try { img = img ? new URL(img, url).href : ''; } catch { img = ''; }
  if (!/^https:\/\//.test(img) || img.length > 600) img = '';
  let site = meta('og:site_name').slice(0, 60);
  try { site ||= new URL(url).hostname.replace(/^www\./, ''); } catch { }
  return title || desc ? { url: String(url).slice(0, 600), title, desc, ...(img ? { img } : {}), site } : null;
}
