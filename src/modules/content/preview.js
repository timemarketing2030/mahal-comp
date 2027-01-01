// صورة خفيفة من الملف وقت الرفع (من الصورة نفسها أو من أول الفيديو)، عشان الشغل يبان في الخطة من غير دخول على الدرايف.
// thumb للكارت، وview للعرض الكبير (الصور بس). أي مشكلة = من غير معاينة، والرفع نفسه مابيقفش.
const SIDES = { thumb: 480, view: 1600 };
const jpeg = (src, w, h, max, q) => {
  const k = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q).split(',')[1];
};
const once = (el, ev, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('timeout')), ms); el.addEventListener(ev, () => { clearTimeout(t); ok(); }, { once: true }); el.addEventListener('error', () => { clearTimeout(t); no(new Error('media')); }, { once: true }); });

export async function previewOf(file) {
  const vid = /^video\//.test(file.type) || /\.(mp4|mov|m4v|webm)$/i.test(file.name), img = /^image\//.test(file.type);
  if (!vid && !img) return null;
  const url = URL.createObjectURL(file);
  try {
    if (img) { const i = new Image(), done = once(i, 'load', 20000); i.src = url; await done; const [w, h] = [i.naturalWidth, i.naturalHeight]; return { thumb: jpeg(i, w, h, SIDES.thumb, .8), view: jpeg(i, w, h, SIDES.view, .85) }; }
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
    const ready = once(v, 'loadeddata', 20000); v.src = url; await ready;
    const seek = once(v, 'seeked', 10000); v.currentTime = Math.min(1, (v.duration || 2) / 2); await seek; // أول لقطة غالبًا سودا
    return v.videoWidth ? { thumb: jpeg(v, v.videoWidth, v.videoHeight, SIDES.thumb, .8) } : null;
  } catch (e) { console.warn('preview', e.message); return null; } finally { URL.revokeObjectURL(url); }
}

// أبعاد الصورة أو الفيديو من غير رفع: { w, h }، أو null لو المتصفح ماعرفش يقراه (زي فيديو آيفون على ويندوز)
export async function measure(file) {
  const vid = /^video\//.test(file.type) || /\.(mp4|mov|m4v|webm)$/i.test(file.name), url = URL.createObjectURL(file);
  try {
    if (!vid) { const i = new Image(), done = once(i, 'load', 15000); i.src = url; await done; return { w: i.naturalWidth, h: i.naturalHeight }; }
    const v = document.createElement('video'); v.muted = true; v.preload = 'metadata'; const ready = once(v, 'loadedmetadata', 15000); v.src = url; await ready;
    return v.videoWidth ? { w: v.videoWidth, h: v.videoHeight } : null;
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}
