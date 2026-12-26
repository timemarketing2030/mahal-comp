// «تجربة المكالمات»: صفحة بسيطة نعرف منها إن الصوت والصورة بيعدّوا من كل بلد من غير VPN، قبل ما نبني المكالمات جوه الشات.
// المكتبة بتتحمل أول ما تدوس «ادخل» بس. الغرفة = محادثة «الكل»، وبتتقفل لوحدها أول ما تسيب الصفحة.
import { h, card } from '../core/ui.js';
import { trialText, pathFrom, speedOf, regionUrls, regionPicker } from './calls-model.js';

const CHAT = 'all';
let lib;
const loadLib = () => lib ||= new Promise((ok, no) => {
  const s = h('script', { src: new URL('../vendor/livekit-client.umd.js', import.meta.url).href });
  s.onload = () => ok(window.LivekitClient); s.onerror = () => { lib = null; s.remove(); no(new Error('مكتبة المكالمات ماتحمّلتش. راجع النت وجرّب تاني.')); };
  document.head.append(s);
});
const deviceId = () => { let d = localStorage.getItem('mahal_call_dev'); if (!d) localStorage.setItem('mahal_call_dev', d = Math.random().toString(36).slice(2, 12)); return d; };
const deviceName = () => { const u = navigator.userAgent; return /iPhone|iPad/.test(u) ? 'آيفون' : /Android/.test(u) ? 'أندرويد' : /Windows/.test(u) ? 'ويندوز' : /Mac/.test(u) ? 'ماك' : 'كمبيوتر'; };
const mediaErr = (e, what) => { console.warn('call media', e?.name, e?.message);
  return /NotAllowed|Permission/i.test(e?.name + e?.message) ? `المتصفح مانع ${what}. اسمح من علامة القفل جنب العنوان.` : /NotFound/i.test(e?.name + e?.message) ? `مالقيناش ${what} على الجهاز ده.` : /NotReadable|InUse/i.test(e?.name) ? `فيه برنامج تاني ماسك ${what}.` : `ماقدرناش نشغّل ${what}.`; };
const callErr = m => /internal|not-found/i.test(m) ? 'سيرفر المكالمات لسه مااتنشرش.' : m;

export async function render({ store }) {
  const box = h('div', { class: 'call-try' });
  const want = { mic: true, cam: true };
  let room = null, LK = null, tick = 0, note = '', busy = false, net = null, best = 1, heard = false, started = 0, t0 = 0, sent = 0, micOk = false, camOk = false;
  const people = () => room ? [room.localParticipant, ...room.remoteParticipants.values()] : [];

  const toggle = (k, on, off) => { const b = h('button', { class: 'btn', onclick: () => { want[k] = !want[k]; paint(); } }); const paint = () => { b.textContent = want[k] ? on : off; b.setAttribute('aria-pressed', want[k]); }; paint(); return b; };

  function lobby(err, last) {
    const go = h('button', { class: 'btn primary call-go', onclick: () => join(go) }, last ? '📞 ادخل تاني' : '📞 ادخل المكالمة');
    box.replaceChildren(card('📞 تجربة المكالمات',
      h('p', {}, h('b', {}, 'اقفل الـ VPN الأول'), '، وبعدين ادخل. عايزين نعرف إن الصوت والصورة بيوصلوا من بلدك.'),
      h('p', { class: 'muted small' }, 'المتصفح هيطلب إذن المايك والكاميرا، دوس «سماح». أي حد في الفريق معاه اللينك هيدخل نفس المكالمة. مفيش تسجيل.'),
      err ? h('p', { class: 'err' }, '⚠️ ' + err) : null,
      last ? h('div', { class: 'call-res' }, h('b', {}, '✅ التجربة اتسجلت'), h('div', { class: 'small' }, trialText(last))) : null,
      h('div', { class: 'call-pick' }, toggle('mic', '🎤 هدخل بالمايك', '🔇 من غير مايك'), toggle('cam', '📷 هدخل بالكاميرا', '🚫 من غير كاميرا')), go));
  }

  const result = extra => ({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '', host: location.hostname, device: deviceName(), ...extra });
  const report = r => store.call('callToken', { report: r }).catch(e => console.warn('call report', e.message));
  const snapshot = () => result({ ok: true, ...(net || {}), joinMs: started - t0, secs: Math.round((Date.now() - started) / 1000), people: best, heard,
    mic: micOk, cam: camOk, region: room?.serverInfo?.region || '' });

  async function connect(auth, relay) {
    const r = new LK.Room({ adaptiveStream: true, dynacast: true });
    r.on('disconnected', () => { if (room === r) ended('المكالمة اتقطعت. جرّب تدخل تاني.'); });
    for (const ev of ['participantConnected', 'participantDisconnected', 'trackSubscribed', 'trackUnsubscribed', 'trackMuted', 'trackUnmuted', 'localTrackPublished', 'localTrackUnpublished', 'activeSpeakersChanged', 'connectionStateChanged', 'audioPlaybackChanged'])
      r.on(ev, () => { if (room === r) paint(); });
    const urls = regionUrls(auth.url); if (urls.length > 1) r.regionUrlProvider = regionPicker(urls);
    try { await r.connect(urls[0], auth.token, { peerConnectionTimeout: 20e3, websocketTimeout: 8e3, ...(relay ? { rtcConfig: { iceTransportPolicy: 'relay' } } : {}) }); return r; }
    catch (e) { r.disconnect(); throw e; }
  }

  async function join(btn) {
    if (busy) return; busy = true; btn.disabled = true; btn.textContent = 'بيتصل…';
    note = ''; net = null; best = 1; heard = false; sent = 0; micOk = camOk = false; t0 = Date.now();
    let auth;
    try { [LK, auth] = await Promise.all([loadLib(), store.call('callToken', { chatId: CHAT, device: deviceId() })]); }
    catch (e) { busy = false; return lobby(callErr(e.message)); }
    let r;
    try { r = await connect(auth, false); }
    catch (e1) {
      console.warn('call direct', e1);
      btn.textContent = 'بيجرّب طريق تاني…';
      try { r = await connect(auth, true); } catch (e) {
        busy = false; console.warn('call relay', e);
        report(result({ ok: false, error: 'ماوصلش لسيرفر المكالمات: ' + (e.message || e.name) }));
        return lobby('الاتصال بسيرفر المكالمات ماكملش من الشبكة دي. النتيجة اتسجلت. لو تقدر، جرّب مرة تانية من شبكة غيرها (واي فاي أو بيانات الموبايل).');
      }
    }
    busy = false;
    if (!box.isConnected) return r.disconnect(); // ساب الصفحة وهو بيتصل
    room = r; started = Date.now(); r.startAudio().catch(() => {});
    stage();
    if (want.mic) await r.localParticipant.setMicrophoneEnabled(true).catch(e => { note = mediaErr(e, 'المايك'); });
    if (room === r && want.cam) await r.localParticipant.setCameraEnabled(true).catch(e => { note = [note, mediaErr(e, 'الكاميرا')].filter(Boolean).join(' '); });
    if (room !== r) return;
    paint(); measure();
    tick = setInterval(() => { if (!box.isConnected) return leave(); measure(); }, 3000);
  }

  // الطريق الفعلي والتأخير. بتتسجل أول ما الاتصال يتقاس وتاني بعد 20 ثانية، عشان لو الصفحة اتقفلت فجأة النتيجة تفضل موجودة
  async function measure() {
    const r = room; if (!r) return;
    for (const pc of [r.engine?.pcManager?.publisher, r.engine?.pcManager?.subscriber]) {
      try { const p = pc && pathFrom(await pc.getStats()); if (p) { net = p; break; } } catch { /* لسه بيتصل */ }
    }
    if (room !== r) return;
    paint();
    if (net && (!sent || (sent === 1 && Date.now() - started > 20e3))) { sent++; report(snapshot()); }
  }

  // ── شاشة المكالمة ──
  let grid, line, bar, tiles;
  function stage() {
    tiles = new Map(); grid = h('div', { class: 'call-grid' }); line = h('div', { class: 'call-line' }); bar = h('div', { class: 'call-bar' });
    box.replaceChildren(h('div', { class: 'call-stage' }, line, grid, bar));
    paint();
  }
  function tileOf(p) {
    let t = tiles.get(p.identity);
    if (!t) {
      const mine = p === room.localParticipant, video = h('video', { autoplay: true, playsinline: true, muted: true });
      video.muted = true; // الصوت في عنصر لوحده
      t = { video, audio: mine ? null : h('audio', { autoplay: true }), name: h('span', {}), mic: h('span', {}), face: h('div', { class: 'call-face' }) };
      t.el = h('div', { class: 'call-tile' + (mine ? ' me' : '') }, t.face, video, t.audio, h('div', { class: 'call-name' }, t.mic, t.name));
      tiles.set(p.identity, t);
    }
    return t;
  }
  const attach = (t, k, track, el) => { if (t[k] === track) return; if (t[k]) t[k].detach(el); t[k] = track; if (track) track.attach(el); };
  function paint() {
    if (!room || !grid) return;
    const all = people(), ids = new Set(all.map(p => p.identity));
    for (const [id, t] of tiles) if (!ids.has(id)) { attach(t, 'vt', null, t.video); if (t.audio) attach(t, 'at', null, t.audio); t.el.remove(); tiles.delete(id); }
    best = Math.max(best, all.length);
    for (const p of all) {
      const t = tileOf(p), mine = p === room.localParticipant, cam = p.getTrackPublication('camera'), mic = p.getTrackPublication('microphone');
      const on = !!(cam?.track && !cam.isMuted), name = p.name || 'عضو';
      attach(t, 'vt', on ? cam.track : null, t.video); t.video.hidden = !on;
      if (t.audio) attach(t, 'at', mic?.track || null, t.audio);
      if (!mine && p.isSpeaking) heard = true;
      t.name.textContent = mine ? `${name} (أنت)` : name; t.mic.textContent = p.isMicrophoneEnabled ? '🎤' : '🔇'; t.face.textContent = name.trim().charAt(0);
      t.el.classList.toggle('talk', p.isSpeaking);
      if (!t.el.isConnected) grid.append(t.el);
    }
    grid.dataset.n = Math.min(all.length, 9);
    const re = room.state === 'reconnecting' || room.state === 'signalReconnecting';
    line.replaceChildren(...[h('b', {}, re ? '🟡 النت ضعيف، بيرجع…' : '🟢 متصل'), h('span', {}, `${all.length} في المكالمة`),
      net ? h('span', {}, net.path === 'direct' ? 'اتصال مباشر' : 'عن طريق سيرفر وسيط') : h('span', {}, 'بيقيس الاتصال…'),
      net?.rtt != null ? h('span', {}, `تأخير ${net.rtt} ملّي (${speedOf(net.rtt)})`) : null,
      note ? h('span', { class: 'call-note' }, '⚠️ ' + note) : null].filter(Boolean));
    const me = room.localParticipant; micOk ||= me.isMicrophoneEnabled; camOk ||= me.isCameraEnabled;
    const b = (icon, label, run, cls = '') => h('button', { class: 'call-btn ' + cls, onclick: run, title: label }, h('span', {}, icon), h('small', {}, label));
    const set = (fn, on, what) => async () => { note = ''; try { await me[fn](on); } catch (e) { note = mediaErr(e, what); } paint(); };
    bar.replaceChildren(
      room.canPlaybackAudio ? '' : b('🔊', 'شغّل الصوت', () => room.startAudio().then(paint, () => {}), 'warn'),
      me.isMicrophoneEnabled ? b('🎤', 'اقفل المايك', set('setMicrophoneEnabled', false, 'المايك')) : b('🔇', 'افتح المايك', set('setMicrophoneEnabled', true, 'المايك'), 'off'),
      me.isCameraEnabled ? b('📷', 'اقفل الكاميرا', set('setCameraEnabled', false, 'الكاميرا')) : b('🚫', 'افتح الكاميرا', set('setCameraEnabled', true, 'الكاميرا'), 'off'),
      b('📞', 'اخرج', leave, 'end'));
  }
  function close() {
    clearInterval(tick); const last = snapshot(), r = room; room = null; grid = null;
    r.disconnect(); report(last); return last;
  }
  function leave() { if (room) lobby('', close()); }
  function ended(why) { if (room) { close(); lobby(why); } }
  addEventListener('hashchange', () => { if (room) close(); }, { once: true });

  lobby();
  return box;
}
