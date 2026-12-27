// ملاحظات الدعم الفني: أي عضو يبعت ملاحظة على المنصة (كلام، صوت، صور) وتوصل لمدير النظام، ويرد عليه وتتقفل لما تتصلّح.
// من غير firebase عشان الوضع التجريبي يستخدم نفس المنطق.
// المستند supportNotes/{id}: { by, byName, text, files: [{url, name, type, size, dur?}], ctx: {page, title, version, device, width},
//   status: new | working | done, at, updatedAt, replies: [{ by, byName, text, files, at }] }
// القراية والكتابة من دالة support بس (مفيش قاعدة في firestore.rules، فالمتصفح مقفول عليه).
export const SUPPORT_MAX = { files: 6, text: 3000, replies: 100 };
export const SUPPORT_STATUS = ['new', 'working', 'done'];
export const isSupport = m => m?.isAdmin === true;

const clean = (v, n) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n);
const line = (v, n) => clean(v, n * 2).replace(/\s+/g, ' ').slice(0, n);

// صور وصوت بس، وأقل من 10 ميجا
export function checkSupportFile({ type, size }) {
  if (!/^(image\/(jpeg|png|webp|gif|heic|heif)|audio\/[\w.+-]+)$/.test(String(type || ''))) return 'ينفع صور وتسجيل صوت بس.';
  if (!size || size > 10 * 1024 * 1024) return 'الملف لازم يكون أقل من 10 ميجا.';
  return '';
}
// المرفق لازم يكون مرفوع من دالة support على البكت بتاعنا (prefix)
export function cleanSupportFile(f, prefix) {
  const url = String(f?.url || ''), type = String(f?.type || '');
  if (!url.startsWith(prefix) || checkSupportFile({ type, size: Number(f.size) || 0 })) return null;
  return { url, type, name: line(f.name, 100) || 'ملف', size: Number(f.size), ...(f.dur > 0 && /^audio\//.test(type) ? { dur: Math.round(Math.min(f.dur, 600)) } : {}) };
}
const cleanCtx = c => ({
  page: /^#\/[\w-]{1,60}(\/[\w-]{1,60})?$/.test(String(c?.page || '')) ? c.page : '',
  title: line(c?.title, 80), version: line(c?.version, 20), device: line(c?.device, 60), width: Math.max(0, Math.min(10000, Math.round(Number(c?.width) || 0))),
});
export const supportPreview = x => clean(x.text, 300) || [
  x.files?.some(f => /^audio\//.test(f.type)) ? '🎤 رسالة صوتية' : '', x.files?.some(f => /^image\//.test(f.type)) ? '📷 صورة' : ''].filter(Boolean).join(' · ');

// بيرجّع { doc, tell }: tell = support (كل مدير نظام) أو owner (صاحب الملاحظة) أو null. بيرمي خطأ بكلام مفهوم.
export function applySupport(doc, me, data, { prefix, now = new Date().toISOString() }) {
  const body = () => {
    const raw = Array.isArray(data.files) ? data.files : [];
    if (raw.length > SUPPORT_MAX.files) throw new Error(`أقصى عدد ${SUPPORT_MAX.files} مرفقات في المرة.`);
    const files = raw.map(f => cleanSupportFile(f, prefix)), text = clean(data.text, SUPPORT_MAX.text);
    if (files.includes(null)) throw new Error('فيه مرفق مش مظبوط. شيله وضيفه تاني.');
    if (!text && !files.length) throw new Error('اكتب الملاحظة أو سجّل صوت أو ضيف صورة.');
    return { by: me.email, byName: me.name || me.email, text, files, at: now };
  };
  if (data.action === 'send') return { doc: { ...body(), ctx: cleanCtx(data.ctx), status: 'new', updatedAt: now, replies: [] }, tell: 'support' };
  if (!doc || (doc.by !== me.email && !isSupport(me))) throw new Error('الملاحظة مش موجودة.');
  if (data.action === 'reply') {
    if ((doc.replies || []).length >= SUPPORT_MAX.replies) throw new Error('الردود كترت هنا. ابعت ملاحظة جديدة.');
    const mine = doc.by === me.email;
    // صاحبها رد بعد ما اتقفلت = لسه فيه مشكلة، فبترجع جديدة
    return { doc: { ...doc, replies: [...(doc.replies || []), body()], updatedAt: now, status: mine && doc.status === 'done' ? 'new' : doc.status }, tell: mine ? 'support' : 'owner' };
  }
  if (data.action === 'status') {
    if (!isSupport(me)) throw new Error('الحالة بيغيّرها الدعم الفني بس.');
    if (!SUPPORT_STATUS.includes(data.status)) throw new Error('حالة مش معروفة.');
    return { doc: { ...doc, status: data.status, updatedAt: now }, tell: data.status === 'done' && doc.status !== 'done' && doc.by !== me.email ? 'owner' : null };
  }
  throw new Error('طلب مش معروف.');
}
