// شروط الكامبين وهدفها كاختيارات (منطق صافي): كل نقطة ليها اختياراتها، واللي يتختار بيتكتب سطور مرتبة في ملاحظة الكامبين.
// ask = اختيار محتاج تفصيلة تتكتب جنبه. one = اختيار واحد بس.
import { platformLine, sizesFor } from '../../shared/camp-sizes.js';
export const TERMS = [
  { id: 'goal', label: 'الهدف', one: true, opts: [['مبيعات'], ['زيارات للمتجر'], ['رسايل من العملاء'], ['تعريف بالبراند'], ['إطلاق منتج جديد'], ['ترجيع عملاء سابقين'], ['تصفية مخزون']] },
  { id: 'offer', label: 'العرض أو الخصم', opts: [['من غير عرض'], ['خصم', 'مثلًا 20%'], ['كوبون', 'الكود'], ['شحن مجاني'], ['هدية مع الطلب', 'إيه الهدية؟'], ['سعر خاص للبكج', 'السعر أو التفاصيل']] },
  { id: 'who', label: 'الجمهور', opts: [['رجال'], ['نساء'], ['من 18 لـ 24'], ['من 25 لـ 34'], ['من 35 لـ 44'], ['45 وأكبر'], ['عملاء جداد'], ['عملاء سابقين'], ['سابوا السلة'], ['مدن معيّنة', 'اكتب المدن']] },
  { id: 'must', label: 'شروط لازم تتنفذ', opts: [['السعر يبان'], ['اللوجو يبان'], ['تصوير حقيقي للمنتج'], ['تعليق صوتي'], ['كلام مكتوب على الفيديو'], ['من غير موسيقى'], ['لينك المنتج في الإعلان']] },
];
export const SIZES = ['9:16', '4:5', '1:1', '16:9'];
export const PIECES = [['ريل', '9:16'], ['ستوري', '9:16'], ['فيديو', '16:9'], ['بوست', '4:5'], ['كاروسيل', '4:5'], ['تصميم مفرد', '1:1']]; // النوع ومقاسه المعتاد
const NONE = 'من غير عرض';

// picked = { goal: { 'مبيعات': '' }, offer: { 'خصم': '20%' } }
export function toggleTerm(picked, group, name) {
  const cur = { ...(picked[group.id] || {}) };
  if (name in cur) delete cur[name];
  else { if (group.one || name === NONE) for (const k of Object.keys(cur)) delete cur[k]; delete cur[NONE]; cur[name] = ''; }
  return { ...picked, [group.id]: cur };
}

// pieces = { 'ريل': { n: 3, size: '9:16' } }. platforms = منصات الإعلان: المقاسات بتتحدد منها بدل المقاس المكتوب
export function termsText(picked = {}, pieces = {}, extra = '', platforms = []) {
  const lines = TERMS.map(g => { const cur = picked[g.id] || {}, l = g.opts.filter(([o]) => o in cur).map(([o]) => [o, String(cur[o] || '').trim()].filter(Boolean).join(' ')); return l.length ? `${g.label}: ${l.join('، ')}` : ''; });
  const ps = PIECES.filter(([t]) => pieces[t]?.n > 0).map(([t, size]) => `${pieces[t].n} ${t} (${sizesFor(platforms, t).map(s => s.ratio).join(' + ') || pieces[t].size || size})`);
  lines.splice(3, 0, ps.length ? `القطع المطلوبة: ${ps.join('، ')}` : '');
  return [platformLine(platforms), ...lines, String(extra).trim()].filter(Boolean).join('\n');
}
