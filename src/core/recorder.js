// تسجيل صوت من المايك. const r = await startRecorder({ onTick, max }); const file = await r.stop(); أو r.cancel()
// stop بيرجّع File (ومعاه dur بالثواني)، أو null لو التسجيل فاضي أو اتلغى.
export const fmtDur = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export async function startRecorder({ onTick, onMax, max = 300 } = {}) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('المتصفح ده مش بيدعم تسجيل الصوت.');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { throw new Error('لازم تسمح للمتصفح يستخدم المايك (من علامة القفل جنب اللينك).'); }
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
  const mr = new MediaRecorder(stream, type ? { mimeType: type } : {}), chunks = [], t0 = Date.now();
  let dead = false;
  mr.ondataavailable = e => e.data?.size && chunks.push(e.data);
  const ended = new Promise(res => { mr.onstop = () => {
    clearInterval(tick); stream.getTracks().forEach(t => t.stop());
    const dur = Math.round((Date.now() - t0) / 1000);
    if (dead || dur < 1 || !chunks.length) return res(null);
    const mime = (mr.mimeType || type || 'audio/webm').split(';')[0], ext = /mp4/.test(mime) ? 'm4a' : /ogg/.test(mime) ? 'ogg' : 'webm';
    res(Object.assign(new File(chunks, `voice-${Date.now()}.${ext}`, { type: mime }), { dur }));
  }; });
  const tick = setInterval(() => { const s = (Date.now() - t0) / 1000; onTick?.(s); if (s >= max) { clearInterval(tick); onMax?.(); } }, 250);
  const end = () => { if (mr.state !== 'inactive') mr.stop(); return ended; };
  mr.start(1000);
  return { stop: end, cancel: () => { dead = true; return end(); } };
}
