// أقسام المتجر لاختيار «الكامبين على إيه» (منطق صافي): القسم الرئيسي وتحته الفرعي بعدد منتجاته، وأسماء واضحة لو الاسم متكرر.
import { catPlacer, NO_CAT } from '../../../functions/src/library-model.js';

// products = [{ name, category, categories, img }]، tree = شجرة المتجر. بيرجّع { secs: [{ id, name, label, count, subs }], products: [{ name, img, places }] }
export function shopSections(products = [], tree = []) {
  const C = catPlacer(tree, products), seen = new Set(), list = [];
  for (const p of products) {
    const name = String(p.name || '').trim(); if (!name || seen.has(name)) continue; seen.add(name);
    list.push({ name, img: p.img || '', places: C.place(p.category === NO_CAT ? { ...p, category: '' } : p) });
  }
  const cats = C.cats(), n = new Map(), names = {};
  for (const p of list) for (const id of new Set(p.places.flat().filter(Boolean))) n.set(id, (n.get(id) || 0) + 1);
  for (const c of cats) names[c.name] = (names[c.name] || 0) + 1;
  const bySize = (a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ar');
  const secs = cats.filter(c => !c.parent).map(c => {
    const subs = cats.filter(s => s.parent === c.id).map(s => ({ id: s.id, name: s.name, count: n.get(s.id) || 0, label: names[s.name] > 1 ? `قسم ${c.name} › ${s.name}` : `قسم ${s.name}` })).sort(bySize);
    return { id: c.id, name: c.name, count: n.get(c.id) || 0, label: subs.length ? `كل قسم ${c.name}` : `قسم ${c.name}`, subs };
  }).sort(bySize);
  return { secs, products: list };
}

// ضغطة على قسم: الرئيسي بيشمل فروعه، فاختياره بيشيل الفروع، واختيار فرع بيشيل الرئيسي بتاعه
export function toggleSection(picked, secs, id) {
  const out = new Set(picked);
  if (out.delete(id)) return out;
  const main = secs.find(s => s.id === id), up = secs.find(s => s.subs.some(x => x.id === id));
  main?.subs.forEach(s => out.delete(s.id));
  if (up) out.delete(up.id);
  return out.add(id);
}

export const sectionLabels = (picked, secs) => secs.flatMap(s => [s, ...s.subs]).filter(s => picked.has(s.id)).map(s => ({ id: s.id, label: s.label }));
// النص اللي بيتحفظ على الكامبين: الأقسام الأول وبعدها المنتجات
export const pickText = (picked, secs, names) => [...sectionLabels(picked, secs).map(s => s.label), ...names].join(' + ');
