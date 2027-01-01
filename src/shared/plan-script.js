// نسخة تلقائية من functions/src/plan-script.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// خانة «السيناريو» في قطعة الخطة = كذا خانة متجمّعين بعناوينهم (الكلام، عنوان الريل، الفكرة، المرجع). هنا التجميع والفك، للسيرفر والواجهة.
const PARTS = [['tov', 'الكلام على التصميم (Tov):\n'], ['subtitle', 'عنوان الريل: '], ['design', 'فكرة التصميم: '], ['ref', 'المرجع: ']];
export const joinScript = (r, rest = '') => [...PARTS.map(([k, t]) => r[k] && t + r[k]), rest].filter(Boolean).join('\n\n');
// rest = كلام قبل أول عنوان (سيناريو اتكتب باليد من غير العناوين)
export function splitScript(s) {
  const text = String(s || '').replace(/\r/g, ''), at = PARTS.map(([k, t]) => { const i = text.startsWith(t) ? 0 : text.indexOf('\n\n' + t); return i < 0 ? null : { k, i, from: i ? i + 2 + t.length : t.length }; }).filter(Boolean).sort((a, b) => a.i - b.i);
  const out = { tov: '', subtitle: '', design: '', ref: '', rest: text.slice(0, at.length ? at[0].i : undefined).trim() };
  at.forEach((x, n) => { out[x.k] = text.slice(x.from, at[n + 1]?.i).trim(); });
  return out;
}
