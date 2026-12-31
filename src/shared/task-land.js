// نسخة تلقائية من functions/src/task-land.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// «الشغل ينزل في مكانه» بعد الاعتماد النهائي: مكتبة الميديا، صور منتج، طلب منتج جديد، أو قطعة في الاستوديو.
// المكان بيتعرف لوحده من قسم المهمة والكود المكتوب فيها، ولو مش واضح المعتمد بيتسأل مرة. من غير firebase.
// t.land = المكان اللي اتحدد قبل الاعتماد { kind, id?, label?, mode? }
// t.landed = { state: 'todo' | 'busy' | 'ask' | 'done' | 'fail' | 'none', kind?, id?, label?, n?, at, error?, undo? }
import { embedUrl } from './task-files.js';
export const PLACES = {
  library: { icon: '📚', name: 'مكتبة الميديا', mod: 'content' },
  product: { icon: '📸', name: 'صور منتج موجود', mod: 'products' },
  newProduct: { icon: '📦', name: 'طلب منتج جديد', mod: 'products' },
  piece: { icon: '🎬', name: 'قطعة في الاستوديو', mod: 'content' },
};
export const BUSY_MS = 6 * 60 * 1000;
const isImg = f => /^image\//.test(f.type || '');
export const landFiles = (t, kind) => (t.files || []).filter(f => (kind === 'product' ? isImg(f) : true) && /^https:\/\//.test(f.url || ''));
// ليها شغل ينفع ينزل في حتة؟
export const canLand = t => !!t?.brandId && !t.cancelled && landFiles(t).length > 0;
// الأقسام المتاحة: مفعّلة في البراند، وحد من أصحاب المهمة ليه دور فيها
export const placesFor = (t, mods) => !canLand(t) ? [] : Object.keys(PLACES).filter(k => mods.includes(PLACES[k].mod) && (k !== 'product' || landFiles(t, k).length));

// أكواد مكتوبة في المهمة: Prf_019 أو REQ-067 أو رقم قطعة
export function codesIn(t) {
  const s = [t.title, t.details, t.note, t.ref?.label].filter(Boolean).join(' ').replace(/https?:\/\/\S+/g, ' ');
  return [...new Set(s.match(/[A-Za-z][A-Za-z]*[-_]?[\w-]*\d[\w-]*/g) || [])].slice(0, 10);
}
// found = { items: [{ id, sku, name, n }], pieces: [{ id, name }] } اللي أكوادهم مكتوبة في المهمة
// sure: ينزل من غير سؤال. ask: المعتمد يتسأل (place = المقترح). لا ده ولا ده: مانسألش، والزرار موجود في الكارت
export function guessPlace(t, kinds, found = {}) {
  if (t.land && (t.land.kind === 'none' || kinds.includes(t.land.kind))) return { place: t.land, sure: true };
  if (!kinds.length) return { place: null };
  const items = kinds.includes('product') ? found.items || [] : [], pieces = kinds.includes('piece') ? found.pieces || [] : [], mod = t.module || '';
  const lib = kinds.includes('library') ? { kind: 'library' } : null, media = landFiles(t).some(f => /^(image|video)\//.test(f.type || '') || (f.type === 'link' && embedUrl(f.url))); // لينك شيت أو صفحة مش ملف مكتبة
  const item = items[0] && { kind: 'product', id: items[0].id, label: labelOf(items[0]), mode: 'add' }, piece = pieces[0] && { kind: 'piece', id: pieces[0].id, label: pieces[0].name || pieces[0].id };
  if (mod === 'products') return item ? { place: item, ...(items.length === 1 && !items[0].n ? { sure: true } : { ask: true }) } : { place: null, ask: true }; // المنتج اللي ليه صور: نزوّد ولا نبدّل؟
  if (mod === 'content') {
    if (piece && pieces.length === 1 && !item) return { place: piece, sure: true };
    if (piece || item) return { place: piece || item, ask: true };
    return !media ? { place: lib } : lib ? { place: lib, sure: true } : { place: null, ask: true };
  }
  if (item || piece) return { place: item || piece, ask: true };
  return media && !mod ? { place: lib, ask: true } : { place: lib };
}
export const labelOf = i => [i.sku, i.name].filter(Boolean).join(' · ').slice(0, 120);
export function cleanPlace(d, kinds) {
  if (d?.kind === 'none') return { kind: 'none' };
  if (!kinds.includes(d?.kind)) return null;
  const id = String(d.id || '').slice(0, 150), need = d.kind === 'product' || d.kind === 'piece';
  if (need && (!id || id.includes('/'))) return null;
  return { kind: d.kind, ...(need ? { id } : {}), ...(d.kind === 'product' ? { mode: d.mode === 'swap' ? 'swap' : 'add' } : {}) };
}
// مين يحدد المكان: اللي نزّلها والمتابع قبل الاعتماد، وبعده اللي اعتمد واللي نزّلها. ومدير النظام دايمًا
export function placeBlock(t, email, boss = false, now = Date.now()) {
  if (!t || t.cancelled) return 'المهمة مش موجودة.';
  if (!t.brandId) return 'المهمة دي مش تبع براند، فمالهاش مكان تنزل فيه.';
  if (!boss && t.by !== email && t.approvedBy !== email && !(t.follow === email && !t.approvedAt)) return 'المكان بيحدده اللي نزّل المهمة أو اللي اعتمدها.';
  if (t.landed?.state === 'busy' && now - Date.parse(t.landed.at) < BUSY_MS) return 'الشغل بينزل في مكانه دلوقتي. استنى شوية.';
  return null;
}

// صور المنتج بعد النزول، وبعد الرجوع فيه. added = الروابط اللي المهمة ضافتها، prev = الصور قبلها (لو اتبدّلت)
export const landImages = (images, added, mode) => mode === 'swap' ? added : [...(images || []), ...added];
const urlOf = x => (typeof x === 'string' ? x : x?.url);
export function unlandImages(images, { added = [], prev = null }) {
  const left = (images || []).filter(x => !added.includes(urlOf(x)));
  return prev ? [...prev, ...left.filter(x => !prev.some(p => urlOf(p) === urlOf(x)))] : left;
}
// ملف المهمة كسطر في مكتبة الميديا
const driveId = u => (String(u).match(/drive\.google\.com\/(?:file\/d\/|(?:open|uc)\?(?:.*&)?id=)([\w-]{20,})/) || [])[1] || '';
export const mediaRow = (t, id, f, at) => ({ name: String(f.name || 'ملف'), mime: f.type === 'link' ? '' : f.type || '', size: f.size || 0, url: f.url, ...(f.thumb ? { thumb: f.thumb } : {}), ...(driveId(f.url) ? { file_id: driveId(f.url) } : {}), sub: 'final', status: '', note: t.title, by: t.assigneeName || t.assignee || '', by_email: t.assignee || '', at, task: id });
export const assetRow = (t, f, at, sub) => ({ name: String(f.name || 'ملف'), id: driveId(f.url), url: f.url, ...(f.thumb ? { thumb: f.thumb } : {}), mime: f.type === 'link' ? '' : f.type || '', size: f.size || 0, sub, folder: '', by: t.assigneeName || t.assignee || '', at });
// الكارت مابيبعتش تفاصيل الرجوع للشاشة
export const landView = t => ({ ...(t.land ? { land: t.land } : {}), ...(t.landed ? { landed: (({ undo, ...l }) => l)(t.landed) } : {}) });
