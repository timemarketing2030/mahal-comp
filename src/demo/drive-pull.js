// التجريبي: سحب ملفات من لينك درايف (صورتين متمثّلين). الحقيقي في functions/src/drive-pull.js
import { addPulled, driveRef, pullRows, urlBlock } from '../shared/task-files.js';
import { isSite, slotName } from '../shared/task-land.js';
const pic = (w, hh, c) => { const k = document.createElement('canvas'), x = k.getContext('2d'); k.width = w / 3; k.height = hh / 3; x.fillStyle = c; x.fillRect(0, 0, k.width, k.height); x.fillStyle = '#fff8'; x.beginPath(); x.arc(k.width / 2, k.height / 2, Math.min(k.width, k.height) / 4, 0, 7); x.fill(); return k.toDataURL('image/jpeg', 0.7); };
const ROWS = [['demo-pc', 'pc.png', 1920, 600, '#8a5a2b'], ['demo-mobile', 'Mobile.png', 1080, 1350, '#2b5a8a']];
export function demoPull(t, d, user) {
  const old = d.from && (t.files || []).find(f => f.id === d.from), url = old ? old.url : d.url, no = urlBlock(url); if (no) throw new Error(no);
  if (!driveRef(url)) return null;
  if (/closed/.test(url)) throw new Error('المنصة مش قادرة تفتح لينك الدرايف ده. من الدرايف: مشاركة ← «أي شخص لديه الرابط»، وجرّب تاني. أو ارفع الملف نفسه من «📎 ارفع الشغل».');
  const { rows, skip } = pullRows(ROWS.map(([id, name, w, h]) => ({ id, name, type: 'image/png', size: 9e5, w, h })), t.files || []);
  if (d.action === 'link') return { pull: rows.map(r => ({ file: r.id, name: r.name, size: r.size })), skip };
  const r = rows.find(x => x.id === d.file), [, , w, h, c] = ROWS.find(x => x[0] === d.file), slot = isSite(t) ? slotName(r.name) : '';
  return { files: addPulled(t.files, { id: crypto.randomUUID(), src: r.id, name: r.name, type: r.type, size: r.size, url: pic(w, h, c), w, h, ...(slot ? { slot } : {}), by: old?.by || user?.email, byName: old?.byName || user?.name || user?.email, at: new Date().toISOString() }, d.from, d.last === true) };
}
