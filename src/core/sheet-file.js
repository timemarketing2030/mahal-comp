// قراية ملف جدول من جهاز المستخدم ← صفوف نصوص، من غير مكتبات: Excel (.xlsx) وCSV/TSV وجداول Word (.docx).
// بترجّع [{ name, rows }] (ورقة لكل تاب ظاهر، أو لكل جدول في Word). التواريخ بتطلع YYYY-MM-DD.
export const SHEET_ACCEPT = '.xlsx,.csv,.tsv,.txt,.docx,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const MAX_SHEET_FILE = 15e6;
const MAX_XML = 60e6; // بعد فك الضغط

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const un = s => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? m);
const attr = (tag, k) => { const m = tag.match(new RegExp(`(?:^|\\s)${k}="([^"]*)"`)); return m ? un(m[1]) : ''; };

// ملف ZIP ← قارئ بالاسم (من الفهرس اللي في آخر الملف)
function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), files = new Map();
  let e = buf.byteLength - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('الملف ده مش مقروء. احفظه من جديد وجرّب.');
  let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0 && v.getUint32(p, true) === 0x02014b50; i--) {
    const n = v.getUint16(p + 28, true);
    files.set(new TextDecoder().decode(u8.subarray(p + 46, p + 46 + n)), { how: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), full: v.getUint32(p + 24, true), at: v.getUint32(p + 42, true) });
    p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async name => {
    const f = files.get(name); if (!f) return '';
    if (f.full > MAX_XML) throw new Error('الملف كبير زيادة. سيب فيه خطة الشهر بس وجرّب.');
    const s = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true), data = u8.subarray(s, s + f.size);
    if (f.how === 0) return new TextDecoder().decode(data);
    if (typeof DecompressionStream === 'undefined') throw new Error('المتصفح ده قديم ومابيقراش الملف. احفظه CSV وارفعه، أو حدّث المتصفح.');
    return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  };
}

// رقم إكسيل ← تاريخ (الوقت بيتشال)
const serial = (n, y1904) => new Date(Date.UTC(1899, 11, 30) + (Math.floor(n) + (y1904 ? 1462 : 0)) * 864e5).toISOString().slice(0, 10);
const isDateFmt = (id, code) => (id >= 14 && id <= 17) || id === 22 || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) || /[dy]/i.test(String(code || '').replace(/"[^"]*"|\\.|\[[^\]]*\]/g, ''));
const colNo = ref => { let n = 0; for (const c of ref.match(/^[A-Z]+/)?.[0] || '') n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
const texts = x => [...x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => un(m[1])).join('');

async function readXlsx(get) {
  const wb = await get('xl/workbook.xml'), rels = await get('xl/_rels/workbook.xml.rels'), styles = await get('xl/styles.xml'), sst = await get('xl/sharedStrings.xml');
  const strings = [...sst.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)].map(m => texts(m[1] || ''));
  const fmts = Object.fromEntries([...styles.matchAll(/<numFmt\s[^>]*>/g)].map(m => [attr(m[0], 'numFmtId'), attr(m[0], 'formatCode')]));
  const dates = [...(styles.match(/<cellXfs[\s\S]*?<\/cellXfs>/)?.[0] || '').matchAll(/<xf\s[^>]*>/g)].map(m => { const id = attr(m[0], 'numFmtId'); return isDateFmt(+id, fmts[id]); });
  const target = Object.fromEntries([...rels.matchAll(/<Relationship\s[^>]*>/g)].map(m => [attr(m[0], 'Id'), attr(m[0], 'Target')])), y1904 = /date1904="(1|true)"/.test(wb), out = [];
  for (const [tag] of wb.matchAll(/<sheet\s[^>]*>/g)) {
    if (/hidden/i.test(attr(tag, 'state'))) continue;
    const t = target[attr(tag, 'r:id')] || '', path = t.startsWith('/') ? t.slice(1) : 'xl/' + t, xml = await get(path), rows = [];
    // لينكات الخلايا (كلمة عليها لينك): row.links = { رقم العمود: اللينك }
    const srels = xml.includes('<hyperlink') ? await get(path.replace(/([^/]+)$/, '_rels/$1.rels')) : '', url = Object.fromEntries([...srels.matchAll(/<Relationship\s[^>]*>/g)].map(m => [attr(m[0], 'Id'), attr(m[0], 'Target')]));
    const link = Object.fromEntries([...xml.matchAll(/<hyperlink\s[^>]*>/g)].map(m => [attr(m[0], 'ref').split(':')[0], url[attr(m[0], 'r:id')]]).filter(x => /^https?:/.test(x[1] || '')));
    for (const [, body] of xml.matchAll(/<row\b[^>]*?(?<!\/)>([\s\S]*?)<\/row>/g)) {
      const row = [], links = {};
      for (const [, a, x = ''] of body.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const type = attr(a, 't'), raw = un(x.match(/<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/)?.[1] || ''), i = attr(a, 'r') ? colNo(attr(a, 'r')) : row.length;
        const to = link[attr(a, 'r')] || un(x.match(/<f(?:\s[^>]*)?>\s*HYPERLINK\(([\s\S]*?)<\/f>/i)?.[1] || '').match(/^"(https?:[^"]+)"/)?.[1]; if (to) links[i] = to;
        row[i] = type === 's' ? strings[+raw] || '' : type === 'inlineStr' ? texts(x) : type === 'e' ? '' : type === 'd' ? raw.slice(0, 10)
          : (!type || type === 'n') && raw !== '' && dates[+attr(a, 's')] && +raw >= 1 ? serial(+raw, y1904) : raw;
      }
      const cells = Array.from(row, c => c ?? ''); if (Object.keys(links).length) cells.links = links; rows.push(cells);
    }
    out.push({ name: attr(tag, 'name'), rows });
  }
  return out;
}

// Word: كل جدول = ورقة، والفقرات جوه الخانة سطور
async function readDocx(get) {
  const xml = await get('word/document.xml');
  const para = p => [...p.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:(?:br|cr)\b[^>]*>|<w:tab\/>/g)].map(m => m[1] != null ? un(m[1]) : m[0] === '<w:tab/>' ? ' ' : '\n').join('');
  return [...xml.matchAll(/<w:tbl>([\s\S]*?)<\/w:tbl>/g)].map(([, t], k) => ({ name: 'جدول ' + (k + 1), rows: [...t.matchAll(/<w:tr\b[^>]*>([\s\S]*?)<\/w:tr>/g)].map(([, r]) =>
    [...r.matchAll(/<w:tc>([\s\S]*?)<\/w:tc>/g)].map(([, c]) => [...c.matchAll(/<w:p\b[^>]*?(?<!\/)>([\s\S]*?)<\/w:p>/g)].map(m => para(m[1])).join('\n').trim())) }));
}

// نص الملف: UTF-8، أو UTF-16، أو ترميز ويندوز العربي (إكسيل القديم بيحفظ CSV بيه)
export function decodeText(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(buf);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1256').decode(buf); }
}

// parse = محوّل النص لصفوف (CSV/TSV)
export async function readSheetFile(file, parse) {
  if (file.size > MAX_SHEET_FILE) throw new Error('الملف أكبر من 15 ميجا. سيب فيه خطة الشهر بس من غير صور وجرّب.');
  const buf = await file.arrayBuffer(), b = new Uint8Array(buf, 0, Math.min(8, buf.byteLength)), name = String(file.name || '').toLowerCase();
  if (!buf.byteLength) throw new Error('الملف فاضي.');
  if (b[0] === 0xd0 && b[1] === 0xcf) throw new Error('الملف ده بصيغة قديمة أو عليه باسورد. افتحه واحفظه «Excel (.xlsx)» وارفعه تاني.');
  if (b[0] === 0x50 && b[1] === 0x4b) {
    const get = unzip(buf);
    if (await get('xl/workbook.xml')) return readXlsx(get);
    if (await get('word/document.xml')) { const t = await readDocx(get); if (!t.length) throw new Error('ملف Word ده مفيهوش جدول. حط الخطة في جدول بصف عناوين، أو ارفعها Excel.'); return t; }
    throw new Error('النوع ده مابيتقريش. ارفع Excel (.xlsx) أو CSV.');
  }
  if ((b[0] === 0x25 && b[1] === 0x50) || /\.(pdf|png|jpe?g|webp|heic|gif)$/.test(name)) throw new Error('ملفات PDF والصور مابتتقريش. ارفع الخطة Excel (.xlsx) أو CSV.');
  return [{ name: '', rows: parse(decodeText(buf)) }];
}
