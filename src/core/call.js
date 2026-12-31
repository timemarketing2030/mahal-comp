// المكالمات جوه الشات: مكالمة واحدة على مستوى التطبيق كله، شاشتها فوق أي قسم وبتتصغّر لنافذة عايمة وانت بتتنقل.
// الغرفة = المحادثة (callToken بيدّي إذن لأعضائها بس). الرنة = رسالة في المحادثة فيها زرار «ادخل المكالمة» ومنشن للأعضاء (chatSend)،
// فالإشعار بيوصلهم على الموبايل حتى لو المنصة مقفولة، واللي فاتحها بيظهرله شريط «بيتصل» (من core/chat.js).
import { say } from './dialect.js';
import { h } from './ui.js';
import { store } from './store.js';
import { chime } from './sound.js';
import { uiConfirm, uiError, uiForm, uiCopy } from './dialog.js';
import { undoToast } from './undo.js';
import { regionUrls, regionPicker, pathFrom } from '../modules/calls-model.js';

export const CALL_TEXT = '📞 مكالمة';
const MISSED_TEXT = 'مكالمة فائتة 📞', MEET_TEXT = '📅 اجتماع'; // أول نص رسالة الرنة (core/chat.js بيعرف بيه إن فيه حد بيتصل)
const CALL_LINK = { brandId: 'all', module: 'chat', tab: 'call', label: 'ادخل المكالمة', icon: '📞' };
export const isCallMsg = m => !m?.deleted && m?.link?.module === 'chat' && m.link.tab === 'call';
// كل مكالمة = «اجتماع»: جروب اسمه بيبدأ بـ📞 فيه أعضاء المحادثة، وشات المكالمة هو شاته، فبيفضل محفوظ في الشات تحت تاب «📞 اجتماعات».
// الرنة بتتبعت في المحادثة الأصلية وفيها رقم الاجتماع (link.item). من غير رقم = المكالمة في المحادثة نفسها.
export const isMeet = c => c?.kind === 'group' && String(c.name || '').startsWith('📞');
export const callRoom = (m, chatId) => /^[\w.-]{4,80}$/.test(m?.link?.item || '') ? 'g~' + m.link.item : chatId;
export const callName = (m, title) => (m?.link?.item && m.link.label) || title;
export const meetDate = (d = new Date()) => new Intl.DateTimeFormat('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(d);

let cur = null, lib = null, myEmail = '', appCtx = null;
// ctx = { user, member, brands } بتوع الشات: شات المكالمة بيتعرض بيهم بنفس شاشة الشات العادي
export const setCallUser = (email, ctx = null) => { myEmail = email || ''; appCtx = ctx; if (myEmail) setTimeout(() => { joinFromHash(); answerFromHash(); }, 800); };
const subs = new Set();
const emit = () => subs.forEach(f => { try { f(cur?.chatId || ''); } catch { /* مستمع وقع */ } });
export const callNow = () => cur?.chatId || '';
export const onCallChange = cb => { subs.add(cb); return () => subs.delete(cb); };

const loadLib = () => lib ||= new Promise((ok, no) => {
  if (window.LivekitClient) return ok(window.LivekitClient);
  const s = h('script', { src: new URL('../vendor/livekit-client.umd.js', import.meta.url).href });
  s.onload = () => ok(window.LivekitClient); s.onerror = () => { lib = null; s.remove(); no(new Error('مكتبة المكالمات ماتحمّلتش. راجع النت وجرّب تاني.')); };
  document.head.append(s);
});
const deviceId = () => { let d = localStorage.getItem('mahal_call_dev'); if (!d) localStorage.setItem('mahal_call_dev', d = Math.random().toString(36).slice(2, 12)); return d; };
const mediaErr = (e, what) => { console.warn('call media', e?.name, e?.message);
  return /NotAllowed|Permission/i.test(e?.name + e?.message) ? `المتصفح مانع ${what}. اسمح من علامة القفل جنب العنوان.` : /NotFound/i.test(e?.name + e?.message) ? `مالقيناش ${what} على الجهاز ده.` : /NotReadable|InUse/i.test(e?.name) ? `فيه برنامج تاني ماسك ${what}.` : `ماقدرناش نشغّل ${what}.`; };
const clock = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const canShare = () => !!navigator.mediaDevices?.getDisplayMedia;

async function connect(C, auth, relay) {
  const r = new C.LK.Room({ adaptiveStream: true, dynacast: true });
  const urls = regionUrls(auth.url); if (urls.length > 1) r.regionUrlProvider = regionPicker(urls);
  r.on('disconnected', why => { if (cur === C && C.room === r) { end(); if (why === C.LK.DisconnectReason?.PARTICIPANT_REMOVED) return uiError('خرجت من المكالمة.\nالمضيف طلّعك منها. لو ده بالغلط كلّمه وادخل تاني.'); uiError('المكالمة اتقطعت.\nراجع النت وادخل تاني من زرار «ادخل المكالمة» في المحادثة.'); } });
  for (const ev of ['participantConnected', 'participantDisconnected', 'trackSubscribed', 'trackUnsubscribed', 'trackMuted', 'trackUnmuted', 'trackPublished', 'trackUnpublished', 'localTrackPublished', 'localTrackUnpublished', 'activeSpeakersChanged', 'connectionStateChanged', 'audioPlaybackChanged'])
    r.on(ev, () => { if (cur === C) paint(); });
  // صوت الناس (والصوت اللي مع مشاركة الشاشة) في عناصر لوحدها، مش مربوطة بمربعات الفيديو
  r.on('trackSubscribed', t => { if (t.kind === 'audio') { C.audio.append(t.attach()); if (C.out) fixOut(C); } });
  r.on('trackUnsubscribed', t => { if (t.kind === 'audio') t.detach().forEach(el => el.remove()); });
  r.on('participantConnected', () => { if (C.hand) sendHand(C); sendAtt(C); });
  r.on('participantDisconnected', p => C.hands.delete(p.identity));
  // اتصال شخصي: الطرف التاني قفل = المكالمة خلصت (زي أي اتصال)
  r.on('participantDisconnected', () => setTimeout(() => { if (cur === C && C.dm && C.met && !r.remoteParticipants.size) { end(); undoToast(`📞 المكالمة مع ${C.title} خلصت.`, () => startCall(C.chatId, C.title), { secs: 6, label: '📞 اتصل تاني' }); } }, 1500));
  r.on('dataReceived', (bytes, p) => { try { const d = JSON.parse(new TextDecoder().decode(bytes)); if (d.t === 'move' && C.dm && /^g~[\w.-]{4,80}$/.test(d.room || '')) { C.moved = true; end(); return void joinCall(d.room, String(d.title || 'مكالمة جماعية').slice(0, 56)); } if (d.t === 'muted' && d.to === r.localParticipant.identity) { C.note = 'المضيف كتم مايكك. افتحه لما تحب تتكلم.'; if (cur === C) paint(); } if (d.t === 'att' && Array.isArray(d.a)) for (const [n, secs] of d.a.slice(0, 80)) if (typeof n === 'string' && secs > (C.att.get(n) || 0)) C.att.set(n.slice(0, 60), Math.min(+secs || 0, 86400)); if (d.t === 'hand' && p) { C.hands[d.on ? 'add' : 'delete'](p.identity); if (cur === C) paint(); } } catch { /* رسالة مش لينا */ } });
  try { await r.connect(urls[0], auth.token, { peerConnectionTimeout: 20e3, websocketTimeout: 8e3, ...(relay ? { rtcConfig: { iceTransportPolicy: 'relay' } } : {}) }); return r; }
  catch (e) { r.disconnect(); throw e; }
}
// ── سجل الحضور: كل واحد بيعدّ وقت اللي شايفهم، وبيبعت عدّه للي يدخل بعده، وآخر واحد يخرج بيكتب الملخص في شات المكالمة ──
const sendAtt = C => C.room?.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ t: 'att', a: [...C.att].slice(0, 80) })), { reliable: true }).catch(() => {});
function countAtt(C) {
  const r = C.room; if (!r || !C.met) return;
  for (const p of [r.localParticipant, ...r.remoteParticipants.values()]) { const n = (p.name || 'عضو').slice(0, 60); C.att.set(n, (C.att.get(n) || 0) + 5); }
}
function attLog(C) {
  const list = [...C.att].filter(([, s]) => s >= 5).sort((a, b) => b[1] - a[1]); if (list.length < 2) return '';
  const long = list[0][1], mins = s => Math.max(1, Math.round(s / 60)) + ' د';
  return C.dm ? `📋 المكالمة خلصت · المدة ${clock(long)}` : `📋 الاجتماع خلص · المدة ${clock(long)}\nحضر (${list.length}): ${list.map(([n, s]) => `${n} ${mins(s)}`).join('، ')}`.slice(0, 1500);
}
const sendHand = C => C.room?.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ t: 'hand', on: C.hand })), { reliable: true }).catch(() => {});

// دخول مكالمة محادثة. ring = رن على الأعضاء بعد ما تدخل
// pre = شاشة «جاهز تدخل؟» الأول (للي داخل مكالمة شغالة من الكارت أو اللينك، مش للي بيرد على رنة)
export async function joinCall(chatId, title, { ring = '', pre = false } = {}) {
  if (cur?.chatId === chatId) return expand();
  if (cur && !await uiConfirm(`تسيب المكالمة اللي انت فيها؟\nانت دلوقتي في مكالمة «${cur.title}»، ولازم تخرج منها عشان تدخل دي.`, { ok: 'اخرج وادخل دي' })) return;
  if (cur) end();
  stopRing(); // دخلت مكالمة: شريط «بيتصل» مالوش لازمة
  const C = cur = { chatId, title: title || 'مكالمة', room: null, LK: null, tiles: new Map(), hands: new Set(), att: new Map(), hand: false, note: '', net: null, rang: 0, ringIn: ring || chatId, dm: chatId.startsWith('dm~'), met: false, started: 0, timers: [], audio: h('div', { hidden: true }) };
  build(C); emit();
  const fail = msg => { if (cur === C) { end(); uiError(msg); } };
  if (pre && !C.dm) { C.want = await prejoin(C); if (!C.want) { if (cur === C) end(); return; } if (cur !== C) return; C.state.textContent = 'بيتصل…'; }
  let auth;
  const ask = more => store.call('callToken', { chatId, device: deviceId(), ...more });
  try {
    [C.LK, auth] = await Promise.all([loadLib(), ask({})]);
    // مش من أعضاء المكالمة (داخل باللينك): يطلب إذن، وبيستنى لحد ما حد من جواها يسمحله
    if (auth.ask) {
      if (!await uiConfirm('تطلب إذن الدخول؟\nانت مش من أعضاء المكالمة دي. اسمك هيظهر للي جواها، وأول ما حد يسمحلك هتدخل.', { ok: 'اطلب إذن' })) { if (cur === C) end(); return; }
      const t0 = Date.now();
      do {
        if (cur !== C) return;
        if (Date.now() - t0 > 5 * 60e3) return fail('محدش رد على طلبك.\nجرّب تاني، أو كلّم حد من اللي في المكالمة يسمحلك.');
        C.state.textContent = 'مستني حد يسمحلك…';
        auth = await ask({ knock: true });
        if (auth.wait) await new Promise(ok => setTimeout(ok, 3500));
      } while (auth.wait);
    }
    if (auth.denied) return fail('طلبك اترفض.\nحد من اللي في المكالمة رفض دخولك. تقدر تطلب تاني بعد دقيقتين.');
    if (auth.title) { C.title = auth.title; C.titleEl.textContent = '📞 ' + C.title; }
    C.guest = !!auth.guest; C.host = !!auth.host;
  }
  catch (e) { return fail('المكالمة مابدأتش.\n' + (/internal|not-found/i.test(e.message) ? 'سيرفر المكالمات مش شغال دلوقتي.' : e.message)); }
  if (cur !== C) return;
  let r;
  try { r = await connect(C, auth, false); }
  catch (e1) {
    console.warn('call direct', e1);
    if (cur !== C) return;
    C.state.textContent = 'بيجرّب طريق تاني…';
    try { r = await connect(C, auth, true); } catch (e) { console.warn('call relay', e); return fail('المكالمة مابدأتش.\nالاتصال بسيرفر المكالمات ماكملش من الشبكة دي. جرّب تاني، أو من شبكة غيرها (واي فاي أو بيانات الموبايل).'); }
  }
  if (cur !== C) return r.disconnect(); // قفل وهو بيتصل
  C.room = r; C.started = 0; r.startAudio().catch(() => {});
  keepAwake(C); try { navigator.mediaSession.metadata = new MediaMetadata({ title: '📞 ' + C.title, artist: 'مكالمة شغالة' }); } catch { /* المتصفح مابيدعمش */ }
  paint();
  if (C.want?.mic !== false) await r.localParticipant.setMicrophoneEnabled(true).catch(e => { C.note = mediaErr(e, 'المايك'); });
  if (cur !== C) return;
  if (C.want?.cam) await r.localParticipant.setCameraEnabled(true).catch(e => { C.note = mediaErr(e, 'الكاميرا'); });
  if (cur !== C) return;
  r.on('mediaDevicesChanged', () => { if (cur === C && !C.devBox.hidden) drawDevices(C); });
  paint(); measure(C);
  C.timers.push(setInterval(() => top(C), 1000), setInterval(() => { measure(C); countAtt(C); }, 5000));
  if (ring) ringAll(C);
  if (!C.guest) { watchTalk(C); watchKnocks(C); }
}
// زرار 📞 في المحادثة: بيسأل عن اسم الاجتماع الأول (الرنة بتوصل للناس ومالهاش رجوع)، وبيعمل الاجتماع بأعضاء المحادثة.
// meet = المحادثة نفسها اجتماع قديم، فالمكالمة بتكمل فيه من غير اجتماع جديد.
export async function startCall(chatId, title, { meet = false } = {}) {
  if (cur?.chatId === chatId) return expand();
  // الخاص = اتصال عادي: بيرن على طول من غير اسم ولا اجتماع، والمكالمة في المحادثة نفسها (الرنة بتتبعت بعد ما الاتصال يقوم، فـ«إلغاء» قبلها بيلغيها)
  if (chatId.startsWith('dm~')) return joinCall(chatId, title, { ring: chatId });
  if (meet) return await uiConfirm(`تتصل بأعضاء «${title}» تاني؟\nهيوصلهم إشعار إنك بتتصل، وهتدخل بالمايك مفتوح والكاميرا مقفولة.`, { ok: '📞 اتصل' }) ? joinCall(chatId, title, { ring: chatId }) : null;
  const nameIn = h('input', { maxlength: 56, autocomplete: 'off' }), atIn = h('input', { type: 'datetime-local' });
  nameIn.value = `${title} · ${meetDate()}`.slice(0, 56);
  const pad = n => String(n).padStart(2, '0'), d0 = new Date(); atIn.min = `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(d0.getDate())}T${pad(d0.getHours())}:${pad(d0.getMinutes())}`;
  const v = await uiForm(`اجتماع جديد؟\nمن غير ميعاد: هيوصل إشعار لكل أعضاء «${title}» إنك بتتصل دلوقتي. بميعاد: هيوصلهم الميعاد، وتذكير قبله بـ10 دقايق. شات الاجتماع بيتحفظ بالاسم ده تحت «📞 اجتماعات».`,
    { name: ['اسم الاجتماع', nameIn], at: ['الميعاد (سيبه فاضي = اتصل دلوقتي)', atIn] },
    { ok: '📞 اتصل أو احجز', check: f => !f.name ? 'اكتب اسم للاجتماع.' : f.at && !(new Date(f.at).getTime() > Date.now() + 60e3) ? 'الميعاد لازم يكون جاي.' : '' });
  if (!v) return;
  const name = v.name.replace(/^📞\s*/, '').slice(0, 56), at = v.at ? new Date(v.at) : null;
  let room = chatId, ppl = [];
  try { // اللي مالوش صلاحية يعمل جروب بيتكلم في المحادثة نفسها
    ppl = await store.chatPeople(chatId) || [];
    room = (await store.chatGroup({ name: '📞 ' + name, members: ppl.map(p => p.email), meeting: true, from: chatId, ...(at ? { at: at.toISOString() } : {}) })).id || chatId;
  } catch (e) { console.warn('call meeting', e.message); if (at) return uiError('الاجتماع ماتحجزش.\n' + (e.message || 'جرّب تاني.')); }
  if (!at) return joinCall(room, room === chatId ? title : name, { ring: chatId });
  if (room === chatId) return uiError('الاجتماع ماتحجزش.\nجرّب تاني بعد شوية.');
  // بميعاد: إعلان في المحادثة بزرار الدخول ومنشن للأعضاء (من غير رنة)
  try { await store.chatSend(chatId, `${MEET_TEXT} «${name}» ${meetDate(at)}. هيوصلكم تذكير قبله بـ10 دقايق.`, '', { link: { ...CALL_LINK, label: name.slice(0, 80), item: room.slice(2) }, mentions: ppl.map(p => p.email).filter(e => e !== myEmail) }); }
  catch (e) { uiError('الاجتماع اتحجز بس الإعلان ماتبعتش.\n' + (e.message || '') + '\nهتلاقيه تحت «📞 اجتماعات».'); }
}
async function ringAll(C) {
  if (Date.now() - C.rang < 60e3) return;
  C.rang = Date.now(); C.note = '';
  try {
    const ppl = await store.chatPeople(C.ringIn), own = C.ringIn === C.chatId;
    await store.chatSend(C.ringIn, C.dm ? `${CALL_TEXT} ليك. دوس «ادخل المكالمة» ورد.` : `${CALL_TEXT} بدأت${own ? '' : ': ' + C.title}. دوس «ادخل المكالمة».`, '', { link: own ? CALL_LINK : { ...CALL_LINK, label: C.title.slice(0, 80), item: C.chatId.slice(2) }, mentions: (ppl || []).map(p => p.email).slice(0, 30) });
  } catch (e) { C.rang = 0; C.note = 'الرنة ماوصلتش: ' + (e.message || 'جرّب تاني'); }
  if (cur === C) paint();
}
// ── طلبات الدخول باللينك: بتظهر لأعضاء المحادثة اللي في المكالمة ──
function watchKnocks(C) {
  if (C.dm) return;
  const seen = new Set(), ms = at => at?.toMillis?.() ?? (at ? new Date(at).getTime() : 0);
  const draw = d => {
    if (cur !== C) return;
    const list = Object.entries(d?.callKnocks || {}).filter(([, k]) => k && !k.ok && !k.no && Date.now() - ms(k.at) < 10 * 60e3);
    if (list.some(([key]) => !seen.has(key))) { chime('mention'); expand(); }
    list.forEach(([key]) => seen.add(key));
    const reply = (key, ok, el) => { el.querySelectorAll('button').forEach(b => { b.disabled = true; }); store.call('callToken', { chatId: C.chatId, admit: key, ok }).catch(e => { C.note = 'الرد ماوصلش: ' + (e.message || 'جرّب تاني'); seen.delete(key); if (cur === C) top(C); }); };
    C.knockBox.replaceChildren(...list.map(([key, k]) => { const el = h('div', { class: 'cx-knock' }, h('span', {}, '🚪 ', h('b', {}, k.name || 'عضو'), ' عايز يدخل المكالمة'),
      h('button', { class: 'ck-yes', onclick: () => reply(key, true, el) }, 'اسمح'), h('button', { class: 'ck-no', onclick: () => reply(key, false, el) }, 'ارفض')); return el; }));
    C.knockBox.hidden = !list.length;
  };
  C.offKnock = store.watchChat(C.chatId, draw);
}
const callLink = chatId => location.href.split('#')[0] + '#/all/chat/join~' + encodeURIComponent(chatId);
// لينك الدعوة اتفتح: ادخل المكالمة (العضو بيدخل على طول، وغيره بيطلب إذن)
function joinFromHash() {
  const m = /^#\/all\/chat\/join~(.+)$/.exec(location.hash); if (!m || !myEmail) return;
  let id = ''; try { id = decodeURIComponent(m[1]); } catch { /* لينك مكسور */ }
  location.hash = '#/all/chat';
  if (id && !id.startsWith('dm~') && !id.startsWith('me~')) joinCall(id, 'مكالمة', { pre: true });
}
// إشعار الرنة اتداس والمنصة مقفولة (sw.js): افتح المحادثة ورد على طول لو الرنة لسه جديدة، وإلا الكارت في المحادثة موجود
export const freshRing = (list, now = Date.now()) => { const l = [...(list || [])].filter(m => !m.deleted).sort((a, b) => String(b.at).localeCompare(String(a.at))), m = l[0], ms = m?.at?.toMillis?.() ?? (m?.at ? new Date(m.at).getTime() : 0); return m && isCallMsg(m) && String(m.text || '').startsWith(CALL_TEXT) && now - ms < 90e3 ? m : null; };
function answerFromHash() {
  const m = /^#\/all\/chat\/answer~(.+)$/.exec(location.hash); if (!m || !myEmail) return;
  let id = ''; try { id = decodeURIComponent(m[1]); } catch { /* لينك مكسور */ }
  location.hash = '#/all/chat/' + encodeURIComponent(id);
  if (!id || cur) return;
  let off = null, done = false;
  const fin = list => { if (done) return; done = true; clearTimeout(tm); setTimeout(() => { try { off?.(); } catch { /* اتقفل */ } }); const r = freshRing(list); if (r && r.from !== myEmail && !cur) joinCall(callRoom(r, id), callName(r, r.name || 'مكالمة')); };
  const tm = setTimeout(() => fin(null), 5000);
  off = store.watchMessages(id, list => { if (list?.length) fin(list); });
}
addEventListener('hashchange', answerFromHash);
addEventListener('hashchange', joinFromHash);
// ── شاشة قبل الدخول: تشوف نفسك وتختار هتدخل بالمايك والكاميرا ولا لأ ──
function prejoin(C) {
  return new Promise(done => {
    let stream = null, mic = true, cam = false;
    const v = h('video', { autoplay: true, playsinline: true, muted: true }); v.muted = true;
    const off = h('span', { class: 'pj-off' }, 'الكاميرا مقفولة'), note = h('small', { class: 'pj-note' });
    const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; v.srcObject = null; };
    const draw = () => { micB.textContent = mic ? '🎤 المايك مفتوح' : '🔇 المايك مقفول'; micB.classList.toggle('off', !mic); camB.textContent = cam ? '📷 الكاميرا مفتوحة' : '🚫 الكاميرا مقفولة'; camB.classList.toggle('off', !cam); v.hidden = !cam; off.hidden = cam; };
    const micB = h('button', { class: 'pj-t', onclick: () => { mic = !mic; draw(); } });
    const camB = h('button', { class: 'pj-t', onclick: async () => {
      note.textContent = '';
      if (cam) { cam = false; stop(); return draw(); }
      try { stream = await navigator.mediaDevices.getUserMedia({ video: true }); if (!box.isConnected) return stop(); v.srcObject = stream; cam = true; } catch (e) { note.textContent = '⚠️ ' + mediaErr(e, 'الكاميرا'); }
      draw();
    } });
    const fin = ok => { if (!C.pre) return; C.pre = null; stop(); box.remove(); done(ok ? { mic, cam } : null); };
    const box = h('div', { class: 'callx-pre' }, h('div', { class: 'pj-view' }, v, off), h('b', {}, 'جاهز تدخل؟'), h('small', {}, 'اختار هتدخل إزاي. تقدر تغيّره جوه المكالمة في أي وقت.'),
      h('div', { class: 'pj-row' }, micB, camB), note, h('button', { class: 'pj-go', onclick: () => fin(true) }, '📞 ادخل المكالمة'));
    C.pre = fin; C.state.textContent = 'قبل الدخول'; C.main.append(box); draw();
  });
}
// ── الأجهزة: السماعة (ومنها البلوتوث) والمايك والكاميرا ──
// ── الموبايل: الشاشة ماتقفلش، والمكالمة ترجع لوحدها بعد القفل، وسماعة الأذن ──
// قفل الشاشة بيوقّف صفحة المتصفح (والمايك معاها على الآيفون)، فبنمنع القفل التلقائي طول المكالمة. المتصفح بيسيب القفل ده كل ما الصفحة تستخبى، فبنطلبه تاني لما ترجع.
const keepAwake = C => { if (C.wake && !C.wake.released) return; navigator.wakeLock?.request('screen').then(w => { if (cur === C) C.wake = w; else w.release(); }).catch(() => {}); };
// والصفحة مستخبية: إشعار صامت «المكالمة شغالة» يبان على شاشة القفل ويرجّعك لها (للي مفعّل الإشعارات)
async function liveNote(C, on) {
  try {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker?.ready; if (!reg) return;
    if (on && cur === C && document.hidden) return await reg.showNotification(say('📞 المكالمة شغالة'), { body: `«${C.title}» ${say('لسه مفتوحة. دوس هنا ترجعلها.')}`, tag: 'call-live', silent: true, icon: 'assets/icon-192.png', badge: 'assets/icon-192.png', dir: 'rtl', lang: 'ar', data: { link: location.hash || '#/all/chat' } });
    (await reg.getNotifications({ tag: 'call-live' })).forEach(n => n.close());
  } catch { /* المتصفح مابيدعمش */ }
}
document.addEventListener('visibilitychange', () => {
  const C = cur, r = C?.room; if (!r) return;
  if (document.hidden) { C.hidAt = Date.now(); liveNote(C, true); return; }
  liveNote(C, false); keepAwake(C); r.startAudio().catch(() => {});
  // المايك اللي النظام وقّفه والشاشة مقفولة: نشغّله تاني من غير ما المستخدم يدوس حاجة
  const pub = r.localParticipant.getTrackPublication('microphone'), mt = pub?.track?.mediaStreamTrack;
  if (pub?.track && !pub.isMuted && mt && (mt.readyState === 'ended' || mt.muted)) pub.track.restartTrack().catch(e => { C.note = mediaErr(e, 'المايك'); if (cur === C) paint(); });
  if (Date.now() - (C.hidAt || Date.now()) > 15e3) C.note = 'المكالمة كانت في الخلفية، والصوت والمايك رجعوا. الشاشة المقفولة بتوقّف المايك، فسيبها مفتوحة أو استخدم «📱 على الودن».';
  paint();
});
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const TOUCH = !!window.matchMedia?.('(pointer:coarse)').matches;
// سفاري الآيفون: setSinkId بينجح ومابيغيّرش المخرج لو عنصر الصوت فيه تراك واحد (WebKit 320087)، وبتراكين بيتحوّل. فبنضيف تراك صامت.
function fixOut(C) {
  if (!IOS || !C.out) return;
  try {
    if (!C.quiet) { const ctx = C.quietCtx = new (window.AudioContext || window.webkitAudioContext)(); C.quiet = ctx.createMediaStreamDestination().stream.getAudioTracks()[0]; }
    for (const el of C.audio.querySelectorAll('audio')) {
      const ts = el.srcObject?.getAudioTracks?.() || []; if (ts.length !== 1) continue;
      el.srcObject = new MediaStream([ts[0], C.quiet]); el.setSinkId?.(C.out).catch(() => {}); el.play?.().catch(() => {});
    }
  } catch (e) { console.warn('call out', e); }
}
async function setOut(C, id) { await C.room.switchActiveDevice('audiooutput', id); C.out = id; fixOut(C); }
// «على الودن»: الصفحة ماتقدرش تحس إن الجوال على ودنك (حساس القرب للتطبيقات بس)، فالزرار ده بيحوّل الصوت لسماعة الأذن
// وبيسوّد الشاشة ويقفل اللمس عشان خدّك مايدوسش حاجة. دوستين = رجوع للسبيكر.
async function earMode(C, on) {
  const r = C.room; if (!r) return;
  C.note = ''; C.earBox.hidden = !on; C.earBtn.classList.toggle('on', on);
  let outs = []; try { outs = (await C.LK.Room.getLocalDevices('audiooutput', false)).filter(d => d.deviceId && d.label); } catch { /* المتصفح مابيعرضهاش */ }
  if (cur !== C) return;
  const find = icon => outs.find(d => outName(d.label).startsWith(icon)), ear = find('📱');
  try {
    if (on) {
      C.earHint.textContent = ear ? 'الصوت على سماعة الأذن' : 'المتصفح ده مابيدّيش سماعة الأذن، فالصوت لسه على السبيكر. وطّي الصوت من زراير الجوال.';
      if (ear) { C.outBack = r.getActiveDevice('audiooutput') || ''; await setOut(C, ear.deviceId); }
    } else if (ear && C.out === ear.deviceId) await setOut(C, (C.outBack && C.outBack !== ear.deviceId ? C.outBack : '') || find('🔊')?.deviceId || 'default');
  } catch (e) { C.note = 'تحويل الصوت مانفعش: ' + (e?.message || 'جرّب تاني'); }
  if (cur === C) top(C);
}
const DEVS = [['audioinput', '🎤 المايك'], ['audiooutput', '🔊 السماعة'], ['videoinput', '📷 الكاميرا']];
// اسم مفهوم لمخرج الصوت من اسم الجهاز اللي المتصفح بيديه
export const outName = label => { const l = String(label || '');
  return /bluetooth|airpods|buds|hands-?free|بلوتوث/i.test(l) ? '🎧 بلوتوث' + (/bluetooth$|^bluetooth/i.test(l.trim()) ? '' : ' · ' + l.replace(/\s*\(.*?\)\s*/g, ' ').trim().slice(0, 24))
    : /earpiece|receiver|handset|سماعة الأذن/i.test(l) ? '📱 سماعة الجوال' : /speaker ?phone|speaker|مكبر/i.test(l) ? '🔊 سبيكر' : /wired|headphone|headset|usb/i.test(l) ? '🎧 سماعة سلك' : l; };
async function drawDevices(C) {
  const r = C.room; if (!r) return;
  const rows = [];
  for (const [kind, label] of DEVS) {
    let list = [];
    try { list = (await C.LK.Room.getLocalDevices(kind, false)).filter(d => d.deviceId && d.label); } catch { /* المتصفح مابيعرضهاش */ }
    if (cur !== C) return;
    // مخرج الصوت: أزرار كبيرة (سبيكر / سماعة الجوال / بلوتوث) بدل قايمة
    if (kind === 'audiooutput' && list.length) {
      const real = list.filter(d => d.deviceId !== 'default' && d.deviceId !== 'communications'), outs = real.length ? real : list, now = r.getActiveDevice(kind);
      rows.push(h('div', { class: 'cd-row cd-out' }, h('span', {}, label), h('div', { class: 'cd-outs' }, outs.map(d => h('button', { class: 'cd-o' + (d.deviceId === now ? ' on' : ''), onclick: async () => { C.note = ''; try { await setOut(C, d.deviceId); } catch (e) { C.note = 'التبديل مانفعش: ' + (e?.message || 'جرّب تاني'); } if (cur === C) { top(C); drawDevices(C); } } }, outName(d.label))))));
      if (outs.length < 2) rows.push(h('p', { class: 'cd-row' }, h('small', {}, 'المتصفح ده مش بيعرض غير مخرج واحد. للتبديل بين السبيكر وسماعة الجوال والبلوتوث استخدم إعدادات الصوت في الجهاز نفسه.')));
      continue;
    }
    if (!list.length) { rows.push(h('p', { class: 'cd-row' }, h('span', {}, label), h('small', {}, kind === 'audiooutput' ? 'المتصفح ده مابيسمحش باختيار السماعة من جوه الصفحة. الصوت بيطلع من اللي الجهاز مختاره: وصّل البلوتوث وهيتحوّل عليه، ومن شريط الصوت في الجهاز تختار سبيكر أو سماعة الجوال.' : kind === 'videoinput' ? 'افتح الكاميرا مرة عشان الكاميرات تظهر هنا.' : 'افتح المايك مرة عشان المايكات تظهر هنا.'))); continue; }
    const sel = h('select', { 'aria-label': label, onchange: async () => { C.note = ''; try { await r.switchActiveDevice(kind, sel.value); } catch (e) { C.note = 'التبديل مانفعش: ' + (e?.message || 'جرّب جهاز تاني'); } if (cur === C) top(C); } }, list.map(d => h('option', { value: d.deviceId }, d.label)));
    const now = r.getActiveDevice(kind); if (now && list.some(d => d.deviceId === now)) sel.value = now;
    rows.push(h('label', { class: 'cd-row' }, h('span', {}, label), sel));
  }
  C.devBox.replaceChildren(h('div', { class: 'cx-head' }, h('b', {}, '🎧 الأجهزة'), h('button', { class: 'callx-min', title: 'اقفل الأجهزة', onclick: () => { C.devBox.hidden = true; } }, '✕')), ...rows);
}
const toggleDevices = C => { C.devBox.hidden = !C.devBox.hidden; C.hostBox.hidden = true; C.addBox.hidden = true; if (!C.devBox.hidden) drawDevices(C); };
async function measure(C) {
  const r = C.room; if (!r) return;
  for (const pc of [r.engine?.pcManager?.publisher, r.engine?.pcManager?.subscriber]) {
    try { const p = pc && pathFrom(await pc.getStats()); if (p) { C.net = p; break; } } catch { /* لسه بيتصل */ }
  }
}

// ── شات المكالمة = شات الاجتماع نفسه (بيتحفظ في الشات) ──
// بيراقب الرسايل عشان علامة «جديد» على زرار الشات وهو مقفول
function watchTalk(C) {
  let first = true;
  C.offTalk = store.watchMessages(C.chatId, list => {
    if (cur !== C) return;
    const m = [...(list || [])].filter(x => !x.deleted).sort((x, y) => String(y.at).localeCompare(String(x.at)))[0];
    if (!first && m && m.id !== C.talkLast && C.talk.hidden && m.from !== myEmail) { C.talkNew = true; bars(C); }
    first = false; C.talkLast = m?.id;
  });
}
// اللوحة = شاشة المحادثة العادية نفسها (مرفقات، رد، منشن، تحويل، مهام…). بتتبني عند الفتح وبتتشال عند القفل
async function toggleTalk(C, open = C.talk.hidden) {
  C.talk.hidden = !open; C.el.classList.toggle('talking', open); C.talkNew = false; bars(C);
  if (!open) return C.talkBox.replaceChildren();
  if (C.talkBox.childNodes.length) return;
  C.talkBox.replaceChildren(h('p', { class: 'cx-empty' }, 'بيحمّل الشات…'));
  try {
    const { render } = await import('../modules/chat.js');
    const view = await render({ store, ...(appCtx || {}), embed: C.chatId });
    if (cur === C && !C.talk.hidden) C.talkBox.replaceChildren(view);
  } catch (e) { console.warn('call chat', e); if (cur === C) C.talkBox.replaceChildren(h('p', { class: 'cx-empty' }, 'الشات مافتحش. افتحه من قسم الشات.')); }
}

// ── الشاشة ──
function build(C) {
  C.state = h('span', {}, 'بيتصل…'); C.count = h('span', {}); C.warn = h('span', { class: 'call-note' });
  C.knockBox = h('div', { class: 'callx-knock', hidden: true }); C.devBox = h('div', { class: 'callx-dev', hidden: true }); C.addBox = h('div', { class: 'callx-dev', hidden: true }); C.hostBox = h('div', { class: 'callx-dev', hidden: true }); C.titleEl = h('b', {}, '📞 ' + C.title);
  C.grid = h('div', { class: 'call-grid' }); C.bar = h('div', { class: 'call-bar' }); C.miniBar = h('div', { class: 'callx-minibar' });
  C.shareV = h('video', { autoplay: true, playsinline: true, muted: true }); C.shareV.muted = true;
  C.shareName = h('small', {});
  C.shareBox = h('div', { class: 'callx-share', hidden: true }, C.shareV, C.shareName);
  C.talkBox = h('div', { class: 'cx-box' });
  C.talk = h('div', { class: 'callx-talk', hidden: true }, h('div', { class: 'cx-head' }, h('b', {}, '💬 شات المكالمة'), h('button', { class: 'callx-min', title: 'اقفل الشات', onclick: () => toggleTalk(C, false) }, '✕')), C.talkBox);
  C.main = h('div', { class: 'callx-main' }, C.shareBox, C.grid);
  C.earBtn = h('button', { class: 'callx-min callx-earb', hidden: true, title: 'حوّل الصوت لسماعة الأذن وسوّد الشاشة', onclick: () => earMode(C, true) }, '📱 على الودن');
  C.earHint = h('small', {}); C.earClock = h('b', {}); let tap = 0;
  C.earBox = h('div', { class: 'callx-ear', hidden: true, onclick: () => { if (Date.now() - tap < 450) earMode(C, false); tap = Date.now(); } }, h('span', {}, '📞'), C.earClock, C.earHint, h('small', {}, 'دوس مرتين ورا بعض عشان ترجع للسبيكر والشاشة'));
  C.el = h('div', { class: 'callx', role: 'dialog', 'aria-label': 'مكالمة ' + C.title },
    h('div', { class: 'callx-top' }, h('span', { class: 'callx-title' }, C.titleEl, h('span', { class: 'call-line' }, C.state, C.count, C.warn)),
      C.earBtn, h('button', { class: 'callx-min', title: 'صغّر المكالمة وكمّل شغلك', onclick: minimize }, '⤡ صغّر')),
    h('div', { class: 'callx-body' }, C.main, C.talk), C.knockBox, C.devBox, C.addBox, C.hostBox, C.bar, C.miniBar, C.audio, C.earBox);
  document.body.append(C.el);
  dragMini(C); bars(C);
}
const minimize = () => { const C = cur; if (!C) return; if (!C.talk.hidden) toggleTalk(C, false); C.el.classList.add('mini'); if (C.pos) place(C, ...C.pos); };
const expand = () => { const C = cur; if (!C) return; C.el.classList.remove('mini'); C.el.style.cssText = ''; };
// النافذة المصغّرة بتتسحب لأي مكان (عشان ماتغطيش اللي بتشتغل عليه)، والضغطة عليها بتكبّرها
function place(C, x, y) {
  const r = C.el.getBoundingClientRect();
  C.pos = [Math.max(6, Math.min(x, innerWidth - r.width - 6)), Math.max(6, Math.min(y, innerHeight - r.height - 6))];
  Object.assign(C.el.style, { left: C.pos[0] + 'px', top: C.pos[1] + 'px', right: 'auto', bottom: 'auto' });
}
function dragMini(C) {
  let from = null, moved = false;
  C.main.addEventListener('pointerdown', ev => { if (!C.el.classList.contains('mini')) return; const r = C.el.getBoundingClientRect(); from = [ev.clientX, ev.clientY, r.left, r.top]; moved = false; C.main.setPointerCapture?.(ev.pointerId); });
  C.main.addEventListener('pointermove', ev => { if (!from) return; const dx = ev.clientX - from[0], dy = ev.clientY - from[1]; if (!moved && Math.hypot(dx, dy) < 6) return; moved = true; place(C, from[2] + dx, from[3] + dy); });
  const up = () => { if (!from) return; from = null; if (!moved) expand(); };
  C.main.addEventListener('pointerup', up); C.main.addEventListener('pointercancel', () => { from = null; });
}
function end() {
  const C = cur; if (!C) return;
  cur = null; C.pre?.(false);
  // اتصال شخصي رنّيت فيه ومحدش رد: رسالة «مكالمة فائتة» (وبتوقّف الرنة عنده)
  if (C.dm && C.rang && !C.met && !C.moved) store.chatSend(C.chatId, MISSED_TEXT, '').catch(() => {});
  // آخر واحد خرج: ملخص الحضور في شات المكالمة
  if (C.met && !C.guest && !C.moved && C.room && !C.room.remoteParticipants.size) { const log = attLog(C); if (log) store.chatSend(C.chatId, log, '').catch(() => {}); }
  C.timers.forEach(clearInterval); try { C.offTalk?.(); C.offKnock?.(); } catch { /* اتقفل */ } C.wake?.release?.().catch?.(() => {}); liveNote(C, false); try { C.quietCtx?.close(); navigator.mediaSession.metadata = null; } catch { /* مفيش */ }
  const r = C.room; C.room = null; try { r?.disconnect(); } catch { /* اتقفلت خلاص */ }
  C.el.remove(); emit();
}
export const leaveCall = end;

function top(C) {
  const r = C.room; if (!r) return;
  const n = r.remoteParticipants.size + 1, re = r.state === 'reconnecting' || r.state === 'signalReconnecting';
  // العدّاد بيبدأ لما أول واحد يدخل معاك، مش من وقت ما رنّيت
  if (n > 1 && !C.met) { C.met = true; C.started = Date.now(); }
  const ringing = n === 1 && !C.met && C.rang && Date.now() - C.rang < 45e3;
  C.state.textContent = re ? '🟡 النت ضعيف، بيرجع…' : C.started ? '🟢 ' + clock(Math.round((Date.now() - C.started) / 1000)) : ringing ? '📞' : '🟢 متصل';
  C.count.textContent = n === 1 ? (ringing ? 'بيرن…' : !C.met && C.rang ? 'محدش رد. دوس 🔔 ترن تاني' : C.met ? 'انت لوحدك دلوقتي' : 'لسه محدش دخل معاك') : `${n} في المكالمة` + (C.net?.rtt > 300 ? ' · النت بطيء' : '');
  C.el.classList.toggle('ringing', !!ringing);
  if (ringing && Date.now() - (C.toneAt || 0) > 3000) { C.toneAt = Date.now(); chime('calling'); } // نغمة الانتظار عند المتصل
  C.warn.textContent = C.note ? '⚠️ ' + C.note : '';
  C.earBtn.hidden = !TOUCH; C.earClock.textContent = `${C.title} · ${C.started ? clock(Math.round((Date.now() - C.started) / 1000)) : C.count.textContent}`;
}
const btn = (icon, label, run, cls = '') => h('button', { class: 'call-btn ' + cls, onclick: ev => { ev.stopPropagation(); run(); }, title: label }, h('span', {}, icon), h('small', {}, label));
function bars(C) {
  const r = C.room, me = r?.localParticipant;
  if (!me) { C.bar.replaceChildren(btn('📞', 'إلغاء', end, 'end')); C.miniBar.replaceChildren(btn('📞', 'إلغاء', end, 'end')); return; }
  const set = (fn, on, what, opt) => async () => { C.note = ''; try { await me[fn](on, opt); } catch (e) { if (!(what === 'مشاركة الشاشة' && /NotAllowed|Abort/i.test(e?.name))) C.note = mediaErr(e, what); } if (cur === C) paint(); };
  const mic = me.isMicrophoneEnabled ? btn('🎤', 'اقفل المايك', set('setMicrophoneEnabled', false, 'المايك')) : btn('🔇', 'افتح المايك', set('setMicrophoneEnabled', true, 'المايك'), 'off');
  const mic2 = me.isMicrophoneEnabled ? btn('🎤', 'اقفل المايك', set('setMicrophoneEnabled', false, 'المايك')) : btn('🔇', 'افتح المايك', set('setMicrophoneEnabled', true, 'المايك'), 'off');
  C.bar.replaceChildren(...[
    r.canPlaybackAudio ? null : btn('🔊', 'شغّل الصوت', () => r.startAudio().then(paint, () => {}), 'warn'),
    mic,
    me.isCameraEnabled ? btn('📷', 'اقفل الكاميرا', set('setCameraEnabled', false, 'الكاميرا')) : btn('🚫', 'افتح الكاميرا', set('setCameraEnabled', true, 'الكاميرا'), 'off'),
    canShare() ? (me.isScreenShareEnabled ? btn('🖥️', 'وقّف المشاركة', set('setScreenShareEnabled', false, 'مشاركة الشاشة'), 'warn') : btn('🖥️', 'شارك شاشتك', set('setScreenShareEnabled', true, 'مشاركة الشاشة', { audio: true }))) : null,
    C.guest ? null : btn('💬', C.talk.hidden ? 'الشات' : 'اقفل الشات', () => toggleTalk(C), C.talkNew ? 'warn' : ''),
    btn('🎧', 'الأجهزة', () => toggleDevices(C)),
    btn('✋', C.hand ? 'نزّل إيدك' : 'ارفع إيدك', () => { C.hand = !C.hand; sendHand(C); paint(); }, C.hand ? 'warn' : ''),
    r.remoteParticipants.size || C.guest ? null : btn('🔔', Date.now() - C.rang < 60e3 ? 'الرنة اتبعتت' : 'رن عليهم', () => ringAll(C), Date.now() - C.rang < 60e3 ? 'off' : ''),
    C.guest || (C.dm && !r.remoteParticipants.size) ? null : btn('➕', 'ضيف حد', () => toggleAdd(C)),
    btn('📞', 'اخرج', end, 'end')].filter(Boolean));
  C.miniBar.replaceChildren(mic2, btn('⤢', 'كبّر', expand), btn('📞', 'اخرج', end, 'end'));
}
// ── «ضيف حد»: تختار ناس من الفريق وهم مش في المكالمة، بياخدوا إذن دخول ورنة في الخاص بتاعهم ──
const dmWith = email => 'dm~' + [myEmail.toLowerCase(), String(email).toLowerCase()].sort().join('~');
// اتصال شخصي وعايز تضيف تالت: بيتعمل اجتماع بالاتنين، والطرف التاني بيتنقل له لوحده (رسالة move)، وبعدها التالت بيتضاف ويترن عليه
async function growCall(C, list) {
  const name = `مكالمة جماعية · ${meetDate()}`.slice(0, 56);
  let id = '';
  try { const ppl = await store.chatPeople(C.chatId) || []; id = (await store.chatGroup({ name: '📞 ' + name, members: ppl.map(p => p.email), meeting: true, from: C.chatId })).id || ''; }
  catch (e) { C.note = 'الإضافة ماكملتش: ' + (e.message || 'جرّب تاني'); if (cur === C) top(C); return 0; }
  if (!id.startsWith('g~') || cur !== C || !C.room) return 0;
  await C.room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ t: 'move', room: id, title: name })), { reliable: true }).catch(() => {});
  await new Promise(ok => setTimeout(ok, 700));
  if (cur !== C) return 0;
  C.moved = true; end();
  await joinCall(id, name);
  return cur?.chatId === id && cur.room ? addPeople(cur, list) : 0;
}
async function addPeople(C, list) {
  if (C.dm) return growCall(C, list);
  C.note = '';
  let direct = false;
  try { direct = !!(await store.call('callToken', { chatId: C.chatId, invite: list.map(p => p.email) }))?.invited; } catch (e) { C.note = 'الإضافة ماكملتش: ' + (e.message || 'جرّب تاني'); if (cur === C) top(C); return 0; }
  // الرنة: رسالة في الخاص مع كل واحد فيها زرار دخول المكالمة دي
  const room = C.chatId.startsWith('g~'), sent = await Promise.allSettled(list.map(p => store.chatSend(dmWith(p.email), room ? `${CALL_TEXT} بدأت: ${C.title}. دوس «ادخل المكالمة».` : `${CALL_TEXT} «${C.title}» شغالة وعايزينك فيها. ادخل من اللينك: ${callLink(C.chatId)}`, '', { ...(room ? { link: { ...CALL_LINK, label: C.title.slice(0, 80), item: C.chatId.slice(2) } } : {}), mentions: [p.email] })));
  const ok = sent.filter(x => x.status === 'fulfilled').length;
  C.note = !ok ? 'الرنة ماوصلتش لحد. جرّب تاني.' : ok < list.length ? `الرنة وصلت لـ${ok} من ${list.length}.` : '';
  if (ok && !direct) C.note = 'اترن عليهم. لما يدخلوا هيطلبوا إذن وانت تسمحلهم من هنا.';
  if (cur === C) top(C);
  return ok;
}
async function drawAdd(C) {
  const head = h('div', { class: 'cx-head' }, h('b', {}, '➕ ضيف حد للمكالمة'), h('button', { class: 'callx-min', title: 'اقفل', onclick: () => { C.addBox.hidden = true; } }, '✕'));
  const link = C.dm ? null : h('button', { class: 'ch-row', onclick: () => uiCopy('لينك المكالمة\nابعته لأي حد من الفريق. اللي من أعضاء المكالمة بيدخل على طول، وغيره بيطلب إذن وانت تسمحله من هنا.', callLink(C.chatId)) }, '🔗 انسخ لينك الدعوة');
  C.addBox.replaceChildren(head, h('p', { class: 'cd-row' }, h('small', {}, 'بيحمّل الفريق…')), ...[link].filter(Boolean));
  let all = [];
  try { all = (await store.chatPeople()) || []; } catch (e) { console.warn('call add', e.message); }
  if (cur !== C || C.addBox.hidden) return;
  const inside = new Set([...C.room.remoteParticipants.values()].map(p => p.name)), pick = new Set();
  const ppl = all.filter(p => p.email && p.email !== myEmail && !inside.has(p.name || p.email.split('@')[0])).sort((a, b) => String(a.name || a.email).localeCompare(String(b.name || b.email), 'ar'));
  const q = h('input', { class: 'ca-q', type: 'search', placeholder: 'دوّر بالاسم', 'aria-label': 'دوّر بالاسم', autocomplete: 'off' }), listEl = h('div', { class: 'ca-list' });
  const go = h('button', { class: 'ch-row ca-go', disabled: true, onclick: async () => {
    const list = ppl.filter(p => pick.has(p.email)); if (!list.length) return;
    go.disabled = true; go.textContent = 'بيرن عليهم…';
    const ok = await addPeople(C, list);
    if (cur !== C) return;
    if (ok) C.addBox.hidden = true; else if (C.room) draw();
  } });
  const draw = () => {
    const w = q.value.trim().toLowerCase(), show = ppl.filter(p => !w || String(p.name || '').toLowerCase().includes(w) || p.email.toLowerCase().includes(w));
    listEl.replaceChildren(...(show.length ? show.map(p => h('button', { class: 'ca-p' + (pick.has(p.email) ? ' on' : ''), 'aria-pressed': String(pick.has(p.email)), onclick: () => { pick.has(p.email) ? pick.delete(p.email) : pick.size < 20 && pick.add(p.email); draw(); } }, h('span', {}, pick.has(p.email) ? '✅' : '➕'), h('b', {}, p.name || p.email.split('@')[0])))
      : [h('small', { class: 'ca-none' }, ppl.length ? 'مفيش حد بالاسم ده.' : 'كل الفريق في المكالمة.')]));
    go.disabled = !pick.size; go.textContent = pick.size ? `📞 ضيف ورن على ${pick.size === 1 ? 'واحد' : pick.size}` : 'اختار اللي تضيفه';
  };
  q.addEventListener('input', draw);
  C.addBox.replaceChildren(head, h('p', { class: 'cd-row' }, h('small', {}, C.dm ? 'الاتصال هيتحوّل لمكالمة جماعية: انت والطرف التاني هتتنقلوا لها لوحدكم في ثانية، واللي تختاره هيوصله رنة ويدخل معاكم.' : 'اللي تختاره هيوصله رنة في الخاص ويدخل المكالمة على طول، ولو المكالمة اجتماع هيبقى من أعضائه ويشوف شاته.')), q, listEl, go, ...[link].filter(Boolean));
  draw();
}
const toggleAdd = C => { C.addBox.hidden = !C.addBox.hidden; C.devBox.hidden = true; C.hostBox.hidden = true; if (!C.addBox.hidden) drawAdd(C); };
// ── تحكم المضيف: ⋮ على مربع أي حد = اكتم مايكه / اكتم الكل / طلّعه ──
async function hostDo(C, act, people) {
  const targets = people.map(p => ({ identity: p.identity, sid: p.getTrackPublication('microphone')?.trackSid || '' })).filter(t => act === 'kick' || t.sid);
  if (!targets.length) return;
  C.note = '';
  try {
    await store.call('callToken', { chatId: C.chatId, host: { act, targets } });
    if (act === 'mute') for (const t of targets) C.room?.localParticipant.publishData(new TextEncoder().encode(JSON.stringify({ t: 'muted', to: t.identity })), { reliable: true }).catch(() => {});
  } catch (e) { C.note = 'ماتنفذش: ' + (e.message || 'جرّب تاني'); }
  if (cur === C) paint();
}
function hostMenu(C, p) {
  const name = p.name || 'عضو', others = () => [...C.room.remoteParticipants.values()];
  const close = () => { C.hostBox.hidden = true; };
  const row = (label, run, cls = '') => h('button', { class: 'ch-row ' + cls, onclick: () => { close(); run(); } }, label);
  C.hostBox.replaceChildren(h('div', { class: 'cx-head' }, h('b', {}, '🛡️ ' + name), h('button', { class: 'callx-min', title: 'اقفل', onclick: close }, '✕')),
    p.isMicrophoneEnabled ? row('🔇 اكتم مايكه', () => hostDo(C, 'mute', [p])) : h('p', { class: 'cd-row' }, h('small', {}, 'مايكه مقفول أصلًا.')),
    others().length > 1 && others().some(x => x.isMicrophoneEnabled) ? row('🔇 اكتم الكل', () => hostDo(C, 'mute', others().filter(x => x.isMicrophoneEnabled))) : null,
    row('🚪 طلّعه من المكالمة', async () => { if (await uiConfirm(`تطلّع ${name} من المكالمة؟\nهيخرج فورًا وهيعرف إن المضيف طلّعه. يقدر يدخل تاني من زرار المكالمة.`, { ok: 'طلّعه', danger: true })) hostDo(C, 'kick', [p]); }, 'danger'));
  C.hostBox.hidden = false; C.devBox.hidden = true; C.addBox.hidden = true;
}
function tileOf(C, p) {
  let t = C.tiles.get(p.identity);
  if (!t) {
    const video = h('video', { autoplay: true, playsinline: true, muted: true }); video.muted = true;
    t = { video, name: h('span', {}), mic: h('span', {}), face: h('div', { class: 'call-face' }), track: null };
    t.el = h('div', { class: 'call-tile' + (p === C.room.localParticipant ? ' me' : '') }, t.face, video, h('div', { class: 'call-name' }, t.mic, t.name),
      C.host && p !== C.room.localParticipant ? h('button', { class: 'call-more', title: 'تحكم المضيف', onclick: ev => { ev.stopPropagation(); hostMenu(C, p); } }, '⋮') : null);
    C.tiles.set(p.identity, t);
  }
  return t;
}
const show = (holder, key, track, el) => { if (holder[key] === track) return; holder[key]?.detach(el); holder[key] = track; track?.attach(el); };
function paint() {
  const C = cur, r = C?.room; if (!r) return;
  const me = r.localParticipant, all = [me, ...r.remoteParticipants.values()], ids = new Set(all.map(p => p.identity));
  for (const [id, t] of C.tiles) if (!ids.has(id)) { show(t, 'track', null, t.video); t.el.remove(); C.tiles.delete(id); }
  let sharer = null, talker = null;
  for (const p of all) {
    const t = tileOf(C, p), mine = p === me, cam = p.getTrackPublication('camera'), on = !!(cam?.track && !cam.isMuted), name = p.name || 'عضو';
    show(t, 'track', on ? cam.track : null, t.video); t.video.hidden = !on;
    t.name.textContent = mine ? `${name} (أنت)` : name;
    t.mic.textContent = ((mine ? C.hand : C.hands.has(p.identity)) ? '✋ ' : '') + (p.isMicrophoneEnabled ? '🎤' : '🔇');
    t.face.textContent = name.trim().charAt(0); t.el.classList.toggle('talk', p.isSpeaking);
    if (!t.el.isConnected) C.grid.append(t.el);
    const ss = p.getTrackPublication('screen_share');
    if (!sharer && ss?.track && !ss.isMuted) sharer = { track: ss.track, name: mine ? 'انت بتشارك شاشتك' : `🖥️ ${name} بيشارك شاشته` };
    if (!mine && (!talker || (p.isSpeaking && !talker.isSpeaking))) talker = p;
  }
  // النافذة المصغّرة بتعرض الشاشة المتشاركة، وإلا اللي بيتكلم، وإلا أنت
  const focus = (talker || me).identity;
  for (const [id, t] of C.tiles) t.el.classList.toggle('focus', id === focus);
  show(C, 'shareTrack', sharer?.track || null, C.shareV);
  C.shareBox.hidden = !sharer; C.shareName.textContent = sharer?.name || ''; C.main.classList.toggle('sharing', !!sharer);
  C.grid.dataset.n = Math.min(all.length, 9);
  top(C); bars(C);
}

// ── حد بيتصل (والمنصة مفتوحة): شريط فوق برنّة لحد 30 ثانية ──
let ringEl = null, ringChat = '', stopRing = () => {};
// غرفة المكالمة من رسالة الرنة نفسها (آخر رنة في المحادثة)، ولو ماوصلتش في 4 ثواني يبقى المحادثة نفسها
const lastRing = chatId => new Promise(ok => {
  let off = null, done = false;
  const fin = m => { if (done) return; done = true; clearTimeout(tm); setTimeout(() => { try { off?.(); } catch { /* اتقفل */ } }); ok(m); };
  const tm = setTimeout(() => fin(null), 4000);
  off = store.watchMessages(chatId, list => { const m = [...(list || [])].filter(isCallMsg).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0]; if (m) fin(m); });
});
const answer = async (chatId, title) => { const m = await lastRing(chatId); return joinCall(callRoom(m, chatId), callName(m, title)); };
// المحادثة جالها رسالة تانية بعد الرنة (زي «مكالمة فائتة»): الرنة تقف
export const ringOver = chatId => { if (ringChat === chatId) stopRing(); };
// chatId = المحادثة اللي الرنة اتبعتت فيها · meet = اسم الاجتماع لو المكالمة في اجتماع
export function incomingCall({ chatId, from, title, meet }) {
  const mine = () => cur && (cur.chatId === chatId || cur.ringIn === chatId);
  if (mine() || ringEl) return;
  let n = 0;
  const stop = stopRing = () => { clearInterval(tm); ringEl?.remove(); ringEl = null; ringChat = ''; };
  ringChat = chatId;
  const tm = setInterval(() => { if (++n > 11 || mine()) stop(); else chime('ring'); }, 2600);
  ringEl = h('div', { class: 'call-ring', role: 'alertdialog' }, h('span', { class: 'cr-ic' }, '📞'),
    h('span', { class: 'cr-t' }, h('b', {}, `${from || 'حد'} بيتصل${chatId.startsWith('dm~') ? ' بيك' : ''}`), h('small', {}, chatId.startsWith('dm~') ? (meet ? `بيضيفك لمكالمة «${meet}»` : 'اتصال شخصي') : meet ? `${meet} · ${title}` : title || '')),
    h('button', { class: 'cr-yes', onclick: () => { stop(); answer(chatId, title); } }, 'رد'),
    h('button', { class: 'cr-no', onclick: () => { stop(); undoToast('اتجاهلت المكالمة. تقدر تدخلها من المحادثة في أي وقت.', () => answer(chatId, title), { label: '📞 ادخل' }); } }, 'تجاهل'));
  document.body.append(ringEl); chime('ring');
}

// كارت الرنة جوه المحادثة: مكان ثابت تدخل منه المكالمة
export function callCard(m, chatId, title) {
  const room = callRoom(m, chatId), name = callName(m, title), on = cur?.chatId === room;
  return h('div', { class: 'msg-call' }, h('span', { class: 'mc-ic' }, '📞'),
    h('span', { class: 'mc-t' }, h('b', {}, room !== chatId ? name : chatId.startsWith('dm~') ? 'اتصال' : 'مكالمة'), h('small', {}, on ? 'انت فيها دلوقتي' : (String(m.text || '').startsWith(MEET_TEXT) ? 'حجزه ' : 'بدأها ') + (m.name || 'عضو'))),
    h('button', { class: 'mc-go', onclick: ev => { ev.stopPropagation(); joinCall(room, name, { pre: true }); } }, on ? 'افتحها' : 'ادخل المكالمة'));
}
