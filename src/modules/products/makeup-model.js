// 🧪 مكونات المنتج للمصمم: بتتجمّع من اللي مكتوب فعلًا (أقسام الوصف، النوتات، ملاحظات التسعير، أو وصف المتجر) من غير ما حد يكتبها تاني.
// عام لكل البراندات: أسماء الأقسام من قالب الوصف بتاع البراند. منطق صافي (من غير DOM) عشان يتجرّب لوحده.
import { templateFor, normAr } from './journey.js';

const text = s => String(s ?? '').trim();
export const labKey = s => normAr(text(s).toLowerCase().replace(/^[^a-z\u0600-\u06FF]+/, '')).replace(/^ال/, '').replace(/[:：]$/, '').trim();
// أقسام المكونات: النوتات، المحتويات، التركيبة… والعود والدهن مكوّنهم نوعهم ومنشأهم وشكلهم ورائحتهم
const MAIN = /^(مكون|محتوي|تركيب|نوت|مقدم|قلب|قاعد|قمه|خلط|زيوت|خامات|نوع|منشا|اصل|شكل|رائح|عائل|طابع)/;
export const isMain = label => MAIN.test(labKey(label));

// أزواج [عنوان، قيمة] من مصدر واحد: نفس العنوان المتكرر بيتجمع
const group = pairs => { const m = new Map(); for (const [l, v] of pairs) { const k = labKey(l), x = text(v); if (!k || !x) continue; const o = m.get(k); if (o) o[1] += '\n' + x; else m.set(k, [text(l), x]); } return m; };

// «المقدمة: برغموت» جوه ملاحظات التسعير ← مكوّن، والباقي ملاحظة عادية
export function splitNotes(notes) {
  const pairs = [], rest = [];
  for (const line of text(notes).split('\n')) { const m = /^([^:：]{2,40})[:：]\s*(.+)$/.exec(line.trim()); if (m && isMain(m[1])) pairs.push([m[1], m[2]]); else if (line.trim()) rest.push(line.trim()); }
  return { pairs, rest: rest.join('\n') };
}

// html: أزواج متقرية من وصف جاهز (لو المنتج مالوش أقسام) · fields: أعمدة البراند الخاصة [{id,label}]
// ← { main: [[عنوان، قيمة]], more: [[عنوان، قيمة]], note, from }
export function makeup(cfg, item, { fields = [], html = [] } = {}) {
  const d = item?.journey?.data || {}, L = cfg?.rules?.sentence?.labels || {};
  const skip = new Set([L.feature, L.suit, L.guarantee, L.sentence].filter(Boolean).map(text));   // خانات الجملة التسويقية
  const tpl = (cfg && templateFor(cfg, item?.category)) || [];
  const secs = tpl.filter(s => !skip.has(text(s.label))).map(s => [s.label, d.sections?.[s.n]]);
  const n = d.fragNotes || {}, notes = splitNotes(d.notes);
  const all = new Map();
  const add = pairs => { for (const [k, v] of group(pairs)) if (!all.has(k)) all.set(k, v); };
  add(secs);
  add([['المقدمة', n.top], ['القلب', n.heart], ['القاعدة', n.base]]);
  add(notes.pairs);
  add(fields.map(f => [f.label, item?.custom?.[f.id]]));
  if (!secs.some(([, v]) => text(v))) add(html);
  const rows = [...all.values()];
  return { main: rows.filter(([l]) => isMain(l)), more: rows.filter(([l]) => !isMain(l)), note: notes.rest, from: n.top || n.heart || n.base ? d.notesFrom || '' : '' };
}

// قطعة الاستوديو مكتوب فيها اسم المنتج بس: هات منتجها من الكتالوج (الاسم أو الكود بالظبط بعد توحيد الحروف)
export const nameParts = name => [...new Set([text(name), ...text(name).split(/[،,\n]/).map(text)])].filter(Boolean);
const nameKey = s => normAr(text(s).toLowerCase()).replace(/\s+/g, ' ');
export function findByName(items, name) {
  const one = q => { const k = nameKey(q); return k ? items.find(i => !i.deleted && (nameKey(i.name) === k || nameKey(i.sku) === k)) : null; };
  const whole = one(name); if (whole) return [whole];
  return [...new Set(text(name).split(/[،,\n]/).map(one).filter(Boolean))];
}
