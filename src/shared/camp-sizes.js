// نسخة تلقائية من functions/src/camp-sizes.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// منصات الكامبين ومقاسات كل منصة، وبريف المصوّر والمصمم (منطق صافي، مشترك بين السيرفر والواجهة).
// المقاسات من صفحات المنصات نفسها (يناير 2027): جوجل Performance Max، سناب، تيك توك، ميتا. المساحة الفاضية بتاعة سناب من مواقع متخصصة.
// المنصات بتتحفظ سطر في ملاحظة الكامبين («المنصات: جوجل، سناب»)، والمقاسات بتتحسب منها ومن نوع القطعة، فمفيش حاجة بتتكتب مرتين.
export const AD_PLATFORMS = [
  { id: 'meta', name: 'ميتا', video: ['9:16', '4:5'], image: ['4:5', '9:16'], sec: [1, 90], top: 270, bottom: 670 },
  { id: 'google', name: 'جوجل', video: ['9:16', '16:9', '1:1'], image: ['1.91:1', '1:1', '4:5'], sec: [10, 60] },
  { id: 'snap', name: 'سناب', video: ['9:16'], image: ['9:16'], sec: [3, 180], top: 150, bottom: 330 },
  { id: 'tiktok', name: 'تيك توك', video: ['9:16'], image: ['9:16'], sec: [1, 600], guide: true },
];
// px = المقاس المطلوب تسليمه [عرض، طول]
export const RATIOS = {
  '9:16': { name: 'بالطول', px: [1080, 1920] }, '4:5': { name: 'طولي قصير', px: [1080, 1350] }, '1:1': { name: 'مربع', px: [1080, 1080] },
  '16:9': { name: 'بالعرض', px: [1920, 1080] }, '1.91:1': { name: 'بانر بالعرض', px: [1200, 628] },
};
const ORDER = Object.keys(RATIOS), val = r => { const [a, b] = r.split(':'); return a / b; };
const IMAGE = ['بوست', 'كاروسيل', 'تصميم مفرد'], TALL = ['ريل', 'ستوري'];
export const isImageType = t => IMAGE.includes(String(t || ''));

// مقاس الملف من أبعاده (بسماحية 3% للقص)، و'' لو مش من المقاسات المعروفة
export function ratioOf(w, h) {
  if (!(w > 0 && h > 0)) return '';
  const r = w / h, best = ORDER.map(k => [k, Math.abs(r / val(k) - 1)]).sort((a, b) => a[1] - b[1])[0];
  return best[1] <= .03 ? best[0] : '';
}

// ───── سطور ملاحظة الكامبين ─────
const PLAT_LINE = /^المنصات:\s*(.+)$/, NEED_LINE = /^القطع المطلوبة:\s*(.+)$/, FACT = /^(الهدف|العرض أو الخصم|الجمهور|شروط لازم تتنفذ):\s*(.+)$/;
export const platformLine = ids => { const l = AD_PLATFORMS.filter(p => (ids || []).includes(p.id)).map(p => p.name); return l.length ? `المنصات: ${l.join('، ')}` : ''; };
// { platforms: [ids], need: [{ type, n, sizes }], facts: [[اسم، قيمة]], links: [], rest: 'باقي الكلام' }
export function readTerms(note) {
  const out = { platforms: [], need: [], facts: [], links: [], rest: '' }, rest = [];
  for (const line of String(note || '').split('\n').map(x => x.trim()).filter(Boolean)) {
    let m = line.match(PLAT_LINE);
    if (m) { const names = m[1].split('،').map(x => x.trim()); out.platforms = AD_PLATFORMS.filter(p => names.includes(p.name)).map(p => p.id); continue; }
    if ((m = line.match(NEED_LINE))) { for (const x of m[1].split('،')) { const y = x.trim().match(/^(\d+)\s+(.+?)(?:\s*\(([^)]*)\))?$/); if (y) out.need.push({ type: y[2], n: +y[1], sizes: (y[3] || '').split('+').map(s => s.trim()).filter(s => RATIOS[s]) }); } continue; }
    if ((m = line.match(FACT))) { out.facts.push([m[1], m[2]]); continue; }
    const urls = line.match(/https?:\/\/[^\s]+/g); if (urls) out.links.push(...urls);
    const left = line.replace(/https?:\/\/[^\s]+/g, '').trim(); if (left) rest.push(left);
  }
  out.rest = rest.join('\n'); return out;
}
// سطر المنصات بيتبدّل، وباقي الملاحظة زي ما هي
export const setPlatforms = (note, ids) => [platformLine(ids), ...String(note || '').split('\n').filter(l => !PLAT_LINE.test(l.trim()))].filter(l => l.trim()).join('\n');

// المقاسات المطلوبة للنوع ده على المنصات دي: [{ ratio, name, px, platforms: [أسماء] }]. المقاس المشترك مرة واحدة
export function sizesFor(platforms, type) {
  const by = new Map();
  for (const p of AD_PLATFORMS.filter(x => (platforms || []).includes(x.id)))
    for (const r of TALL.includes(type) ? ['9:16'] : isImageType(type) ? p.image : p.video) (by.get(r) || by.set(r, []).get(r)).push(p.name);
  return ORDER.filter(r => by.has(r)).map(r => ({ ratio: r, ...RATIOS[r], platforms: by.get(r) }));
}
// مقاسات قطعة في كامبينها: من المنصات، وإلا المقاس المكتوب لنوعها في «القطع المطلوبة»
export function pieceSizes(camp, type) {
  const t = readTerms(camp?.note); if (t.platforms.length) return sizesFor(t.platforms, type);
  return (t.need.find(x => x.type === type)?.sizes || []).map(r => ({ ratio: r, ...RATIOS[r], platforms: [] }));
}
// اللي اتسلّم واللي ناقص. files = ملفات القطعة الظاهرة (فيها ratio)
export function sizeState(sizes, files) {
  const have = new Set((files || []).map(f => f.ratio).filter(Boolean)), list = sizes.map(s => ({ ...s, ok: have.has(s.ratio) }));
  return { list, missing: list.filter(s => !s.ok), done: list.filter(s => s.ok).length, unknown: (files || []).filter(f => !f.ratio).length };
}
// كل منصة: ملفاتها واللي ناقصها
export function platformFiles(camp, type, files) {
  return AD_PLATFORMS.filter(p => readTerms(camp?.note).platforms.includes(p.id)).map(p => {
    const sizes = sizesFor([p.id], type), l = (files || []).filter(f => sizes.some(s => s.ratio === f.ratio));
    return { id: p.id, name: p.name, files: l, missing: sizes.filter(s => !l.some(f => f.ratio === s.ratio)) };
  });
}
// القطع المطلوبة اللي لسه محدش بدأها: [{ type, left, sizes }]
const DEAD = ['rejected', 'archived', 'merged'];
export function openSlots(camp, pieces) {
  const t = readTerms(camp?.note);
  return t.need.map(x => ({ type: x.type, left: x.n - (pieces || []).filter(p => p.content_type === x.type && !DEAD.includes(p.stage)).length, sizes: pieceSizes(camp, x.type).length ? pieceSizes(camp, x.type) : x.sizes.map(r => ({ ratio: r, ...RATIOS[r], platforms: [] })) })).filter(x => x.left > 0);
}

// بريف المقاسات: who = 'shooter' أو 'designer'. سطور جاهزة للعرض
export function sizeBrief(camp, type, who) {
  const sizes = pieceSizes(camp, type); if (!sizes.length) return [];
  const has = r => sizes.some(s => s.ratio === r), image = isImageType(type), on = AD_PLATFORMS.filter(p => readTerms(camp?.note).platforms.includes(p.id));
  const tall = has('9:16') || has('4:5'), wide = has('16:9') || has('1.91:1');
  if (who === 'shooter') return [tall && wide ? 'صوّر كل لقطة مرتين: مرة بالطول ومرة بالعرض.' : wide ? 'صوّر بالعرض.' : tall ? 'صوّر بالطول.' : 'صوّر مربع.',
    sizes.length > 1 ? 'المنتج في نص الكادر وحواليه مساحة، عشان باقي المقاسات تتقص منها.' : ''].filter(Boolean);
  const out = [sizes.length > 1 ? `سلّم ${sizes.length} ملفات من نفس ${image ? 'التصميم' : 'الفيديو'}:` : 'سلّم ملف واحد:', ...sizes.map(s => `${s.name} ${s.px[0]}×${s.px[1]}${s.platforms.length ? ` (${s.platforms.join('، ')})` : ''}`)];
  if (!image && on.length) out.push(`المدة من ${Math.max(...on.map(p => p.sec[0]))} لـ ${Math.min(...on.map(p => p.sec[1]))} ثانية.`);
  const top = Math.max(0, ...on.map(p => p.top || 0)), bottom = Math.max(0, ...on.map(p => p.bottom || 0));
  if (has('9:16') && bottom) out.push(`في ملف «بالطول» سيب حوالي ${top} بكسل من فوق و${bottom} من تحت من غير كلام ولا لوجو، عشان زراير المنصة بتغطيهم.`);
  if (on.some(p => p.id === 'google') && image) out.push('خلّي الكلام واللوجو في نص التصميم، جوجل ممكن تقص الأطراف.');
  return out;
}
