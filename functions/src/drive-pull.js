// الشغل المتسلّم بلينك درايف: المنصة بتسحب ملفاته على المهمة نفسها، فيبان للمعتمد وينزل في مكانه زي أي ملف مرفوع. الوسيط: docs/relay/links.gs
import { PART, driveRef, pullRows } from './task-files.js';
import { relayCall as relay } from './salla-http.js';
const CLOSED = 'المنصة مش قادرة تفتح لينك الدرايف ده. من الدرايف: مشاركة ← «أي شخص لديه الرابط»، وجرّب تاني. أو ارفع الملف نفسه من «📎 ارفع الشغل».';
// ملفات اللينك اللي تتسحب. files = اللي على المهمة دلوقتي، who = صاحب اللينك. بيرجّع { rows, skip }
export async function linkFiles(url, who, files = [], call = relay) {
  const r = await call({ action: 'driveList', id: driveRef(url), for: who }, { timeoutMs: 90000 }).catch(e => { throw new Error('الدرايف ماردّش: ' + e.message); });
  if (!r?.ok) throw new Error(r?.code === 'closed' || r?.code === 'private' ? CLOSED : 'الدرايف ماردّش صح. جرّب تاني بعد شوية، أو ارفع الملف نفسه.');
  return pullRows(r.files || [], files, !!r.more);
}
// بيجيب الملف حتة حتة ويسلّمها لـ save(i, buf). بيرجّع المصغّرة لو الدرايف عنده
export async function pullBytes({ id, size }, save, call = relay) {
  let thumb = null;
  for (let i = 0; i * PART < size; i++) {
    const start = i * PART, end = Math.min(start + PART, size) - 1; let buf = null, why = '';
    for (let k = 0; k < 3 && !buf; k++) {
      const r = await call({ action: 'driveBytes', id, start, end, thumb: i === 0 }, { timeoutMs: 120000 }).catch(e => ({ error: e.message })), b = r?.ok ? Buffer.from(String(r.data || ''), 'base64') : null;
      if (b?.length === end - start + 1) { buf = b; if (r.thumb) thumb = Buffer.from(r.thumb, 'base64'); } else why = r?.error || 'الملف ماكملش';
    }
    if (!buf) throw new Error('الملف مااتسحبش من الدرايف: ' + why);
    await save(i, buf);
  }
  return thumb;
}
// ملف كبير فضل على الدرايف: نسخته في فولدر البراند بتتعمل من الدرايف للدرايف
export async function copyOnDrive({ id, root, path, name, who }, call = relay) {
  const r = await call({ action: 'driveCopy', id, folderId: root, path, name, for: who || '' }, { timeoutMs: 180000 });
  if (r?.code === 'more') return null; // ملف كبير بيتنسخ من حساب لحساب: بيكمّل المرة الجاية
  if (!r?.ok || !r.id) throw new Error(r?.error || 'الدرايف مانسخش الملف.');
  return r;
}
