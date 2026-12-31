// التجريبي: نزول الشغل المعتمد في مكانه (المكتبة وصور المنتجات والطلبات) على بيانات المتصفح
import * as L from '../shared/task-land.js';
export function demoUnland(db, t) {
  const l = t.landed, M = db.m?.[t.brandId] || {}; if (l?.state === 'done') {
    for (const i of l.undo.ids || []) delete M.content.media[i];
    if (l.kind === 'product') M.products.items[l.id].images = L.unlandImages(M.products.items[l.id].images, l.undo);
    if (l.kind === 'newProduct') M.products.requests[l.id].closed = true;
  }
  t.landed = null;
}
export function demoLand(db, user, d, t, boss, save) {
  if (d.drive) return structuredClone(L.landView(t));
  const no = L.placeBlock(t, user.email, boss); if (no) throw new Error(no);
  const mods = db.brands.find(b => b.id === t.brandId)?.modules || {}, M = (db.m ||= {})[t.brandId] ||= {}, items = Object.entries(M.products?.items || {}).filter(([, x]) => !x.deleted).map(([id, x]) => ({ id, sku: x.sku, name: x.name, n: (x.images || []).length }));
  const kinds = L.placesFor(t, ['content', 'products'].filter(m => mods[m]?.enabled !== false && mods[m])).filter(k => k !== 'piece');
  if (d.list) return { list: items };
  const codes = L.codesIn(t), pl = { kinds, ...L.guessPlace(t, kinds, { items: items.filter(i => codes.includes(i.sku)) }) };
  if (d.look) return structuredClone(pl);
  const at = new Date().toISOString(), p = d.place ? L.cleanPlace(d.place, kinds) : pl.sure ? pl.place : null, view = () => structuredClone(L.landView(t));
  if (d.place && !p) throw new Error('اختار مكان من المتاح للمهمة دي.');
  if (p?.kind === 'product') p.label = L.labelOf(items.find(i => i.id === p.id));
  if (!t.approvedAt) { t.land = p; save(); return view(); }
  if (!p) { t.landed = pl.ask ? { state: 'ask', at } : null; save(); return structuredClone({ ...pl, landed: null }); }
  demoUnland(db, t); t.land = p; const files = L.landFiles(t, p.kind); let undo = {}, more = {};
  const lib = L.libFiles(t, p.kind);
  if (p.kind === 'product') { const x = M.products.items[p.id], added = files.map(f => f.url); undo = { added, prev: p.mode === 'swap' ? x.images || [] : null }; x.images = L.landImages(x.images, added, p.mode); }
  if (p.kind === 'newProduct') { const R = (M.products ||= {}).requests ||= {}, code = 'REQ-' + String(Object.keys(R).length + 900); R[code] = { id: code, code, name: t.title, notes: t.details || '', createdAt: at, createdBy: user.email, steps: {}, data: {}, lines: [], closed: false, taskFiles: files }; more = { id: code, label: code }; }
  if (lib.length) { const C = (M.content ||= {}).media ||= {}; undo.ids = lib.map(f => { const i = L.rowId(t.id, f); C[i] = { id: i, ...L.mediaRow(t, t.id, f, at, p.kind) }; return i; }); more.drive = { state: 'done', n: lib.length, of: lib.length, url: 'https://drive.google.com/', at }; }
  t.landed = p.kind === 'none' ? { state: 'none', at } : { state: 'done', at, by: user.email, ...p, ...more, n: files.length, undo }; save(); return view();
}
