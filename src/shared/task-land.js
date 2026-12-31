// نسخة تلقائية من functions/src/task-land.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// «الشغل ينزل في مكانه» بعد الاعتماد النهائي: مكتبة الميديا، صور منتج، طلب منتج جديد، أو قطعة في الاستوديو.
// المكان بيتعرف لوحده من قسم المهمة والكود المكتوب فيها، ولو مش واضح المعتمد بيتسأل مرة. من غير firebase.
// t.land = المكان اللي اتحدد قبل الاعتماد { kind, id?, label?, mode? }
// t.landed = { state: 'todo' | 'busy' | 'ask' | 'done' | 'fail' | 'none', kind?, id?, label?, n?, at, error?, undo?, drive? }
// أي صورة أو فيديو معتمد بينزل في المكتبة (لوحده أو جنب المنتج/الطلب)، ومنها نسخة على فولدر البراند في الدرايف:
// t.landed.drive = { state: 'todo' | 'busy' | 'done' | 'fail' | 'stuck', n, of, url?, error?, tries, at }، وt.driveFiles = { ملف المهمة: ملف الدرايف } عشان مايتنسخش مرتين
import { embedUrl } from './task-files.js';
export const PLACES = {
  library: { icon: '📚', name: 'مكتبة الميديا', mod: 'content' },
  site: { icon: '🏠', name: 'واجهة الموقع', mod: 'content' },
  product: { icon: '📸', name: 'صور منتج موجود', mod: 'products' },
  newProduct: { icon: '📦', name: 'طلب منتج جديد', mod: 'products' },
  piece: { icon: '🎬', name: 'قطعة في الاستوديو', mod: 'content' },
};
// «واجهة الموقع»: بنرات الصفحة الرئيسية، كل بنر بمقاسين. f.slot = المقاس اللي صاحبه رفعه فيه، وإلا بيتعرف من شكل الصورة
export const SLOTS = { desktop: { icon: '🖥️', name: 'كمبيوتر' }, mobile: { icon: '📱', name: 'موبايل' } };
const SITE = /(^|[^\p{L}])[وبل]?(ال|ل)?(بنر|بانر|سلايدر)(ات|ين)?(?!\p{L})|واجه[ةه] (الموقع|المتجر)|(ال|لل)صفح[ةه] الرئيس|\b(banner|hero|slider)s?\b/iu;
export const isSite = t => t?.land ? t.land.kind === 'site' : SITE.test([t?.title, t?.details].filter(Boolean).join(' '));
export function slotOf(f, files = []) {
  if (SLOTS[f?.slot]) return f.slot;
  if (!(f?.w > 0 && f?.h > 0)) return '';
  if (f.w / f.h < 1.3) return 'mobile';
  return f.w < 0.6 * Math.max(...files.filter(x => x.w / x.h >= 1.3).map(x => x.w), f.w) ? 'mobile' : 'desktop'; // الاتنين بالعرض: الصغير هو الموبايل
}
// المقاس من اسم الملف أو فولدره (Mobile.png، «موبايل/1.jpg»)
export const slotName = s => { const m = /موبايل|جوال|\b(mobile|phone|mob)\b/i.test(s), d = /كمبيوتر|ديسك ?توب|لاب ?توب|\b(desktop|pc|laptop)\b/i.test(s); return m === d ? '' : m ? 'mobile' : 'desktop'; };
export const slotsLeft = t => { const l = (t.files || []).filter(f => !f.redo || !(t.files || []).some(x => x.fresh)), have = l.map(f => slotOf(f, l)); return Object.keys(SLOTS).filter(k => !have.includes(k)); };
export const BUSY_MS = 6 * 60 * 1000;
const isImg = f => /^image\//.test(f.type || '');
export const landFiles = (t, kind) => (t.files || []).filter(f => (kind === 'product' ? isImg(f) : true) && /^https:\/\//.test(f.url || ''));
// ليها شغل ينفع ينزل في حتة؟
export const canLand = t => !!t?.brandId && !t.cancelled && landFiles(t).length > 0;
// الأقسام المتاحة: مفعّلة في البراند، وحد من أصحاب المهمة ليه دور فيها
// المكتبة بتستقبل شغل أي قسم، فبتتفتح لوحدها ('library' في mods) طول ما المحتوى شغال في البراند
export const placesFor = (t, mods) => !canLand(t) ? [] : Object.keys(PLACES).filter(k => (mods.includes(PLACES[k].mod) || (k === 'site' && mods.includes('library')) || mods.includes(k)) && (k !== 'product' || landFiles(t, k).length));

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
  const lib = kinds.includes('library') ? { kind: 'library' } : null, media = landFiles(t).some(isMedia);
  if (kinds.includes('site') && media && isSite(t)) return { place: { kind: 'site' }, sure: true };
  const item = items[0] && { kind: 'product', id: items[0].id, label: labelOf(items[0]), mode: 'add' }, piece = pieces[0] && { kind: 'piece', id: pieces[0].id, label: pieces[0].name || pieces[0].id };
  if (mod === 'products') return item ? { place: item, ...(items.length === 1 && !items[0].n ? { sure: true } : { ask: true }) } : lib && media && !landFiles(t, 'product').length ? { place: lib, sure: true } : { place: media ? lib : null, ask: true }; // المنتج اللي ليه صور: نزوّد ولا نبدّل؟
  if (mod === 'content') {
    if (piece && pieces.length === 1 && !item) return { place: piece, sure: true };
    if (piece || item) return { place: piece || item, ask: true };
    return !media ? { place: lib } : lib ? { place: lib, sure: true } : { place: null, ask: true };
  }
  if (item || piece) return { place: item || piece, ask: true };
  return media && lib ? { place: lib, sure: true } : { place: lib };
}
// لينك شيت أو صفحة مش ملف مكتبة
export const isMedia = f => /^(image|video)\//.test(f.type || '') || (f.type === 'link' && !!embedUrl(f.url));
// ملفات المهمة اللي ليها سطر في المكتبة: كلها لو المكان هو المكتبة، ولو نزلت على منتج أو طلب فالصور والفيديوهات اللي المنتج مابياخدهاش. القطعة ملفاتها بتبان في المكتبة لوحدها
export const libFiles = (t, kind) => kind === 'library' || kind === 'site' ? landFiles(t) : kind === 'newProduct' ? landFiles(t).filter(isMedia) : kind === 'product' ? landFiles(t).filter(f => isMedia(f) && !isImg(f)) : [];
// اللي محتاج نسخة على الدرايف: المرفوع على المنصة، والكبير اللي فضل على درايف الموظف (اللينك العادي مش ملف، وصور المنتج بتتنسخ وهي نازلة)
export const driveFiles = (t, l = t.landed) => l?.state !== 'done' ? [] : (l.kind === 'piece' ? landFiles(t) : libFiles(t, l.kind).filter(f => l.undo?.ids?.includes(rowId(l.task, f)))).filter(f => f.type !== 'link' || f.src);
export const rowId = (id, f) => `task_${id}_${f.id}`;
export const DRIVE_TRIES = 5;
// تتنسخ دلوقتي؟ (مش شغالة، أو وقفت في النص)
export const driveDue = (l, now = Date.now()) => l?.state === 'done' && !!l.drive && l.drive.state !== 'done' && !(l.drive.state === 'busy' && now - Date.parse(l.drive.at) < BUSY_MS);
const clean = s => String(s || '').replace(/[\\/]/g, ' ').replace(/\s+/g, ' ').trim();
// مكان النسخة جوه فولدر المحتوى: القطعة في فولدرها، والباقي فولدر باسم المهمة وتاريخ نزولها
export const drivePath = (t, sub = 'final') => t.landed.kind === 'piece' ? ['الاستوديو', clean(t.landed.id).slice(0, 80), sub === 'raw' ? 'خام' : 'نهائي'] : ['الاستوديو', t.landed.kind === 'site' ? 'واجهة الموقع' : 'المهام', `${clean(t.title).slice(0, 70) || 'مهمة'} (${String(t.landed.at).slice(0, 10)})`];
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
// ملف «واجهة الموقع»: البنر (المهمة) ومقاسه
const siteRow = (t, id, f) => ({ section: 'site', banner: id, bannerName: String(t.title || '').slice(0, 140), slot: slotOf(f, t.files), ...(f.w && f.h ? { w: f.w, h: f.h } : {}) });
export const mediaRow = (t, id, f, at, kind = 'library') => ({ ...(kind === 'site' ? siteRow(t, id, f) : {}), name: String(f.name || 'ملف'), mime: f.type === 'link' ? '' : f.type || '', size: f.size || 0, url: f.url, ...(f.thumb ? { thumb: f.thumb } : {}), ...(driveId(f.url) ? { file_id: driveId(f.url) } : {}), sub: 'final', status: '', note: t.title, by: t.assigneeName || t.assignee || '', by_email: t.assignee || '', at, task: id });
export const assetRow = (t, f, at, sub) => ({ name: String(f.name || 'ملف'), id: driveId(f.url), url: f.url, ...(f.thumb ? { thumb: f.thumb } : {}), mime: f.type === 'link' ? '' : f.type || '', size: f.size || 0, sub, folder: '', by: t.assigneeName || t.assignee || '', at });
// الكارت مابيبعتش تفاصيل الرجوع للشاشة
export const landView = t => ({ ...(t.land ? { land: t.land } : {}), ...(t.landed ? { landed: (({ undo, ...l }) => l)(t.landed) } : {}) });
