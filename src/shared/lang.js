// نسخة تلقائية من functions/src/lang.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// لغة المنصة لكل شخص: اختياره هو (members.dialect)، ولو ماختارش بياخد لغة البراند بتاعه (brands.lang)، وإلا مصري.
// الأصل هنا والنسخة في src/shared (شوف sync-shared.mjs). لغة جديدة = سطر في LANGS + كلماتها في dialect-text.js (والإنجليزي قاموس جمل في english-words.js).
export const LANGS = [
  { id: 'eg', name: 'عربي مصري', ai: 'اتكلم بالعامية المصرية.', aiShort: 'رد بالعامية المصرية زي ما المصريين بيتكلموا (مش فصحى): "عندك"، "دلوقتي"، "إيه"، "مفيش".' },
  { id: 'sa', name: 'عربي سعودي', ai: 'الشخص اللي بتكلمه سعودي: اتكلم معاه باللهجة السعودية البيضاء (زي: وش، الحين، اليوم، أبي، زين، ما فيه)، مش بالمصري. اكتب المهام والتنبيهات اللي هتوصل للفريق بالعربي الواضح.', aiShort: 'رد باللهجة السعودية البيضاء.' },
  { id: 'ye', name: 'عربي يمني', ai: 'الشخص اللي بتكلمه يمني: اتكلم معاه باللهجة اليمنية البيضاء المفهومة (زي: أيش، ذلحين، اليوم، أشتي، تمام، ما فيش)، مش بالمصري. اكتب المهام والتنبيهات اللي هتوصل للفريق بالعربي الواضح.', aiShort: 'رد باللهجة اليمنية البيضاء المفهومة.' },
  { id: 'sd', name: 'عربي سوداني', ai: 'الشخص اللي بتكلمه سوداني: اتكلم معاه باللهجة السودانية المفهومة (زي: شنو، هسع، داير، كيف، ما في)، مش بالمصري. اكتب المهام والتنبيهات اللي هتوصل للفريق بالعربي الواضح.', aiShort: 'رد باللهجة السودانية المفهومة.' },
  { id: 'ar', name: 'عربية بيضاء (فصحى مبسّطة)', ai: 'اتكلم بالعربية البيضاء المبسّطة القريبة من الفصحى، من غير أي لهجة محلية.', aiShort: 'رد بالعربية البيضاء المبسّطة القريبة من الفصحى، من غير لهجة محلية.' },
  { id: 'en', name: 'English', ai: 'الشخص اللي بتكلمه بيشتغل بالإنجليزي: رد عليه بإنجليزي بسيط وواضح. اكتب المهام والتنبيهات اللي هتوصل للفريق بالعربي الواضح.', aiShort: 'رد بالإنجليزي البسيط (Reply in simple English).' },
];
export const langOf = id => LANGS.find(l => l.id === id) || null;
export const langName = id => (langOf(id) || LANGS[0]).name;

// لغة البراندات اللي الشخص فيها، لو كلها على لغة واحدة. مختلفة = null
export function brandsLang(member, brands) {
  const ids = [...new Set((brands || []).filter(b => member?.brands?.[b.id]).map(b => (langOf(b.lang) || LANGS[0]).id))];
  return ids.length === 1 ? ids[0] : null;
}
// المالك ومدير النظام على كل البراندات، فلغة براند واحد مابتغيّرش لغتهم
export function memberLang(member, brands) {
  if (langOf(member?.dialect)) return member.dialect;
  return (!member || member.isAdmin || member.isOwner ? null : brandsLang(member, brands)) || 'eg';
}
// اللي بيتكتب في العضو: لغة معروفة، أو null = زي البراند
export function cleanLang(v) {
  if (v == null || v === '') return null;
  if (!langOf(v)) throw new Error('اللغة مش معروفة.');
  return v;
}
