// أقسام «مكتبة الميديا» وتقسيمها لفولدرات (منطق صافي من غير واجهة).
// الملف الواحد ممكن يظهر في أكتر من قسم: فيديو خام بتاع كامبين بيبان في «كامبينات» وفي «فيديوهات خام».
import { day, monthName } from './plan-model.js';

export const planKey = p => /^\d{4}-\d{2}/.test(String(p || '')) ? String(p).slice(0, 7) : '';
const norm = s => String(s || '').replace(/[ً-ٟـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').toLowerCase().replace(/\s+/g, ' ').trim();
const DEAD = ['rejected', 'archived', 'merged'];

// القسم: [المفتاح، الأيقونة، الاسم، الشرط، فولدراته حسب إيه، وصف قصير]
export const SECTIONS = [
  ['site', '🏠', 'واجهة الموقع', i => i.section === 'site', 'banner', 'بنرات المتجر بمقاس الكمبيوتر والموبايل'],
  ['plans', '📅', 'بلانات الشهور', i => !!i.plan, 'plan', 'شغل كل خطة شهر'],
  ['videos', '🎬', 'فيديوهات', i => i.kind === 'video' && i.sub !== 'raw', 'product', 'الفيديوهات النهائية'],
  ['camps', '📣', 'كامبينات', i => !!i.campaign, 'campaign', 'قطع كل كامبين'],
  ['bloggers', '🤳', 'بلوجرز', i => !!i.personId, 'person', 'فيديوهات كل بلوجر'],
  ['raw', '🎞️', 'فيديوهات خام', i => i.kind === 'video' && i.sub === 'raw', 'product', 'التصوير قبل المونتاج'],
  ['images', '🖼️', 'صور وتصاميم', i => i.kind === 'image', 'product', 'البوستات والتصاميم'],
  ['products', '📦', 'حسب المنتج', i => !!i.product, 'product', 'كل ملفات المنتج في مكان واحد'],
  ['files', '📄', 'ملفات تانية', i => i.kind === 'file', 'month', 'مستندات وملفات مضغوطة'],
].map(([id, icon, name, test, group, hint]) => ({ id, icon, name, test, group, hint }));

export const GROUPS = { banner: 'بالبنر', plan: 'بالشهر', campaign: 'بالكامبين', person: 'بالبلوجر', product: 'بالمنتج', month: 'بالشهر' };
// القسم بيتقسم بطريقته الأساسية، والبديل: بالمنتج (أو بالشهر لو هو أصلًا بالمنتج)
export const groupsFor = s => s.id === 'files' ? ['month'] : s.id === 'site' ? ['banner', 'month'] : [s.group, s.group === 'product' ? 'month' : 'product'];
const NONE = { banner: 'من غير اسم', plan: 'من غير خطة', campaign: 'من غير كامبين', person: 'من غير بلوجر', product: 'من غير منتج', month: 'من غير شهر' };
// ملفات الفولدر مترتبة بالنوع
export const TYPES = [['🎬 فيديوهات نهائية', i => i.kind === 'video' && i.sub !== 'raw'], ['🎞️ فيديوهات خام', i => i.kind === 'video' && i.sub === 'raw'], ['🖼️ صور وتصاميم', i => i.kind === 'image'], ['📄 ملفات تانية', i => i.kind === 'file']];
// بنر واجهة الموقع: مقاس الكمبيوتر، والموبايل، وأي ملف مقاسه مش معروف
export const SIZES = [['🖥️ مقاس الكمبيوتر', i => i.slot === 'desktop'], ['📱 مقاس الموبايل', i => i.slot === 'mobile'], ['📎 ملفات تانية', i => !['desktop', 'mobile'].includes(i.slot)]];
export const byType = (items, types = TYPES) => types.map(([label, t]) => ({ label, items: items.filter(t) })).filter(g => g.items.length);

// ملفات الاستوديو (mediaItems) + ملفات البلوجرز، وكل ملف متحدد له الخطة والكامبين من قطعته
export function libraryItems(items, ideas = [], bloggers = [], people = []) {
  const byId = Object.fromEntries(ideas.map(i => [i.id, i])), names = Object.fromEntries(people.map(p => [p.id, p.name]));
  const out = items.map(i => { const p = byId[i.idea_id] || {};
    return { ...i, plan: planKey(p.plan || i.plan), campaign: String(p.campaign || i.campaign || ''), product: String(i.product || p.product || '').trim() }; });
  const have = new Set(out.map(i => String(i.file_id || '')).filter(Boolean));
  bloggers.filter(m => !m.deleted && (m.file_id || m.url) && !have.has(String(m.file_id || ''))).forEach(m => out.push({ ...m, plan: '', campaign: '', own: false, blogger: true,
    kind: m.kind || (/^video\//.test(m.mime || '') ? 'video' : /^image\//.test(m.mime || '') ? 'image' : 'file'), sub: m.sub === 'final' ? 'final' : 'raw', size: Number(m.size) || 0,
    personId: m.personId || '—', person: names[m.personId] || m.personName || 'بلوجر', product: String(m.product || '').trim(), by: '', at: m.uploadedAt || m.at || '' }));
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

export const keyOf = (it, by) => by === 'product' ? norm(it.product) : by === 'person' ? String(it.personId || '') : String(it[by] || '');

// فولدرات القسم: [{ key, label, items, pieces }]. الخطط والكامبينات اللي لسه من غير ملفات بتظهر برضو (pieces = قطعها)
export function folders(items, by, { ideas = [], camps = [] } = {}) {
  const map = new Map(), get = (key, label) => { if (!map.has(key)) map.set(key, { key, label, items: [], pieces: [] }); return map.get(key); };
  const campName = Object.fromEntries(camps.map(c => [c.id, c.name]));
  const label = (key, it) => !key ? NONE[by] : by === 'plan' || by === 'month' ? monthName(key) : by === 'campaign' ? campName[key] || key : by === 'person' ? it.person : by === 'banner' ? it.bannerName || it.name : it.product;
  if (by === 'campaign') camps.forEach(c => get(String(c.id), c.name || c.id));
  if (by === 'plan' || by === 'campaign') ideas.forEach(p => { const key = by === 'plan' ? planKey(p.plan) : String(p.campaign || ''); if (key && !DEAD.includes(p.stage)) get(key, label(key)).pieces.push(p); });
  items.forEach(it => { const key = keyOf(it, by); get(key, label(key, it)).items.push(it); });
  const list = [...map.values()], last = f => f.key ? 0 : 1;
  if (by === 'plan' || by === 'month') return list.sort((a, b) => last(a) - last(b) || b.key.localeCompare(a.key));
  return list.sort((a, b) => last(a) - last(b) || b.items.length - a.items.length || String(a.label).localeCompare(String(b.label), 'ar'));
}
// قطع الفولدر اللي لسه مالهاش ولا ملف
export const missing = f => { const has = new Set(f.items.map(i => i.idea_id)); return f.pieces.filter(p => !has.has(p.id)).sort((a, b) => day(a.publish_date).localeCompare(day(b.publish_date))); };
