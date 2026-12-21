// مكتبة آراء العملاء على الدرايف (بدل مهمة Claude المجدولة): تطبيق المبيعات بيبعت الرأي (الكلام + سكرين + فويس)،
// والسيرفر بيسمّي الملفات ويرفعها بالوسيط في فولدر المكتبة المتحدد في قواعد البراند (reviewsFolder). منطق صافي عشان يتختبر.
const one = (v, n) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const EXT = { screenshot: 'jpg', jpeg: 'jpg', jpg: 'jpg', png: 'png', webp: 'webp', ogg: 'ogg', mp3: 'mp3', mpeg: 'mp3', webm: 'webm', mp4: 'm4a', m4a: 'm4a', wav: 'wav', aac: 'aac', opus: 'ogg' };

export const folderIdOf = v => (String(v || '').match(/[-\w]{25,}/) || [])[0] || null;

// data URL → { mime, b64 } أو null
export function parseDataUrl(d) {
  const m = /^data:([a-z0-9.+-]+\/[a-z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(d || ''));
  return m ? { mime: m[1].toLowerCase(), b64: m[2].replace(/\s+/g, '') } : null;
}

// اسم الملف زي المكتبة القديمة: «اليوم - أول اسم العميل - ★★★★★ — «الكلام» — سكرين.jpg» (+ ⭐ لو مميز)
export function baseName(it) {
  const r = Math.max(0, Math.min(5, Math.round(Number(it.rating) || 0)));
  const first = one(it.name, 60).split(' ')[0] || 'عميل';
  const note = one(it.note, 40);
  return `${one(it.day, 10) || 'بدون تاريخ'} - ${first} - ${'★'.repeat(r) || 'بدون تقييم'}${note ? ` — «${note}»` : ''}`;
}

// بيرجّع قايمة الملفات اللي تترفع: [{ fileName, mime, b64 }]. رأي من غير ملفات = ملف نص.
export function libFiles(it) {
  const base = baseName(it), star = it.star ? ' ⭐' : '', out = [];
  for (const f of (Array.isArray(it.files) ? it.files : []).slice(0, 4)) {
    const d = parseDataUrl(f?.data); if (!d) continue;
    const voice = f.kind === 'voice' || d.mime.startsWith('audio/');
    if (!voice && !d.mime.startsWith('image/')) continue;
    const ext = EXT[String(f.ext || '').toLowerCase()] || EXT[d.mime.split('/')[1]] || (voice ? 'ogg' : 'jpg');
    out.push({ fileName: `${base} — ${voice ? 'فويس' : 'سكرين'}${star}.${ext}`, mime: d.mime, b64: d.b64, voice });
  }
  if (!out.length) {
    const text = [`العميل: ${one(it.name, 80)}`, `المدينة: ${one(it.city, 60)}`, `التقييم: ${Number(it.rating) || 0} من 5`, `الموظف: ${one(it.rep, 60)}`,
      it.order ? `الطلب: ${one(it.order, 30)}` : '', '', String(it.note || '').slice(0, 4000)].filter((x, i) => x !== '' || i === 5).join('\n');
    out.push({ fileName: `${base}${star}.txt`, mime: 'text/plain', b64: Buffer.from(text, 'utf8').toString('base64'), voice: false });
  }
  return out;
}
