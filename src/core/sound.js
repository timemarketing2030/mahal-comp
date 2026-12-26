// صوت تنبيه جوه التطبيق (لما المنصة مفتوحة ويوصل إشعار أو رسالة). صوت مولّد، من غير ملفات.
// المتصفح بيسمح بالصوت بعد أول لمسة/ضغطة في الصفحة، فبنجهّزه وقتها. الكتم من «حسابي» (localStorage).
let ctx = null;
const unlock = () => { try { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); ctx.resume?.(); } catch {} };
['pointerdown', 'keydown', 'touchstart'].forEach(ev => addEventListener(ev, unlock, { passive: true, capture: true }));

export const soundOn = () => localStorage.getItem('mahal_sound') !== 'off' && localStorage.getItem('mahal_mute') !== '1'; // mahal_mute = الجهاز ده مكتوم
export const soundPref = () => localStorage.getItem('mahal_sound') !== 'off'; // اختيار الصوت لوحده (من غير الكتم)
export const setSound = on => on ? localStorage.removeItem('mahal_sound') : localStorage.setItem('mahal_sound', 'off');

let last = 0;
// kind: calling (انت بترن على حد: نغمة انتظار، جزء من المكالمة فمابتتكتمش) · ring (حد بيتصل) · note (إشعار) نغمتين طالعين · chat (رسالة) نقرة خفيفة · mention (حد عملك منشن) تلات نغمات أعلى
export function chime(kind = 'note') {
  if ((kind !== 'calling' && !soundOn()) || !ctx || Date.now() - last < 1500) return;
  last = Date.now();
  const notes = kind === 'calling' ? [[440, 0, .9], [480, 0, .9]] : kind === 'ring' ? [[523, 0, .28], [659, .32, .28], [523, .8, .28], [659, 1.12, .28]] : kind === 'chat' ? [[880, 0, .09]] : kind === 'mention' ? [[784, 0, .12], [988, .14, .12], [1319, .28, .25]] : [[660, 0, .12], [990, .13, .18]];
  for (const [f, t, d] of notes) {
    const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + t;
    o.type = 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.25, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + d);
    o.connect(g).connect(ctx.destination); o.start(at); o.stop(at + d + 0.02);
  }
  if (kind !== 'calling') navigator.vibrate?.(kind === 'ring' ? [400, 200, 400, 200, 400] : kind === 'chat' ? 60 : kind === 'mention' ? [250, 100, 250, 100, 400] : [120, 60, 120]);
}
