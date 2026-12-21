// نقل رحلة المنتج من «تطبيق المنتجات v2» القديم (نفس مشروع Firebase، القاعدة الافتراضية: v2_products و v2_requests و v2_config)
// للرحلة الجديدة جوه المنصة. ده تحويل بيانات بس (مفيش كتابة في القديم). بيتفعّل للبراند من إعدادات الرحلة (legacyV2).
// كل الدوال هنا من غير IO عشان تتختبر.
import { composeSections, rulesOf } from './journey.js';

const t = s => String(s ?? '').trim();
const num = v => { const n = parseFloat(String(v ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^\d.\-]/g, '')); return isFinite(n) ? n : null; };
const done = (by, at) => ({ done: true, by: by || 'legacy', byName: 'النظام القديم', at: at || null });
const list = v => (Array.isArray(v) ? v : String(v ?? '').split(/\n|،|,/)).map(t).filter(Boolean);

// القسم ← بادئة الكود (v2_config/cats.rows [{path,prefix,active}])
export function prefixesFrom(rows = []) {
  const out = {};
  for (const r of rows) if (r?.path && r?.prefix && r.active !== false) out[t(r.path)] = t(r.prefix).replace(/_?$/, '_');
  return out;
}

// قالب الوصف لكل قسم من فورم ملفات الوصف القديمة (صفوف «كتابة»): [{n, label, hint}]
export function templatesFrom(products = []) {
  const out = {};
  for (const p of products) {
    const cat = t(p.cat), form = (p.aly?.form || []).filter(r => r && r.type === 'كتابة' && r.n != null);
    if (!cat || !form.length) continue;
    if (!out[cat] || form.length > out[cat].length) out[cat] = form.map(r => ({ n: String(r.n), label: t(r.key).replace(/^✏️\s*/, ''), hint: t(r.hint) || undefined }));
  }
  return out;
}

export function mapRequest(q) {
  const abd = q.abd || {}, chr = q.chr || {};
  const steps = {};
  if (abd.status === 'تم') steps.suggest = done(null, abd.doneAt || abd.at);
  if (chr.status === 'تم') steps.research = done(null, chr.doneAt || chr.at);
  const cost = {};
  const lines = (q.items || []).map((x, i) => {
    const id = 'L' + (i + 1);
    if (num(x.cost) != null) cost[id] = num(x.cost);
    return { id, name: t(x.name), weight: null, size: t(x.weight) || null, price: num(x.before) ?? num(x.after), salePrice: num(x.before) != null && num(x.after) != null && num(x.after) < num(x.before) ? num(x.after) : null,
      ship: t(x.ship) || null, notes: [x.top && 'المقدمة: ' + t(x.top), x.heart && 'القلب: ' + t(x.heart), x.base && 'القاعدة: ' + t(x.base)].filter(Boolean).join('\n') || t(x.notes) || null };
  });
  return {
    doc: {
      code: q.code, name: t(q.name), category: t(q.path) || [q.main, q.sub, q.sub2].map(t).filter(Boolean).join(' › ') || null, notes: t(q.notes) || null,
      createdAt: q.at || q.createdAt || null, createdBy: 'legacy', steps, closed: false, source: 'legacy',
      data: {
        suggestions: (abd.items || []).map(x => ({ name: t(x.n ?? x.name), offer: t(x.o ?? x.offer), link: t(x.l ?? x.link) })).filter(r => r.name || r.link || r.offer),
        noteDesc: t(abd.noteDesc) || null, noteSeo: t(abd.noteSeo) || null,
        competitors: list(chr.comps), keywords: (chr.kws || []).map(k => t(k?.w ?? k)).filter(Boolean),
      },
      lines,
    },
    cost,
  };
}

// existing = المنتج لو موجود في الكتالوج (مثلاً اتسحب من المتجر)؛ بنحافظ على روابطه وحالته على المتجر
export function mapProduct(p, { templates = {}, existing = null, design: designFor = undefined } = {}) {
  const a = p.aly || {}, c = p.chr || {}, b = p.abd || {}, d = p.din || {}, h = p.ahm || {}, s = c.seo || {};
  const approved = /معتمد/.test(t(p.approve));
  const steps = {};
  if (a.status === 'تم') steps.desc = done(null, a.doneAt);
  if (h.status === 'تم') steps.images = done(null, h.doneAt);
  if (d.status === 'تم') steps.store = done(null, d.doneAt);
  if (c.final) steps.seo = done(null, c.finalAt);
  const rv = t(b.review);
  if (rv && !/تعديل/.test(rv)) steps.review = done(null, b.reviewAt);
  else if (/تعديل/.test(rv)) steps.seo = { done: false, returned: { note: t(b.note) || 'مطلوب تعديل', by: 'legacy', byName: 'المراجعة (النظام القديم)', at: b.reviewAt || null } };
  if (approved) steps.approve = done(null, p.approveAt);
  const before = num(p.before), after = num(p.after);
  const tpl = templates[t(p.cat)] || [];
  const secs = Object.fromEntries(Object.entries(a.fields || {}).map(([k, v]) => [String(k), t(v)]).filter(([, v]) => v));
  const links = (c.links || []).map(l => ({ w: t(l?.w), u: t(l?.u) })).filter(l => l.w && l.u);
  const desc = tpl.length && Object.keys(secs).length ? composeSections(tpl, secs, { rules: rulesOf({}), design: designFor, name: t(p.pname || p.name), qty: t(p.weight), links }) : null;
  const notes = p.notes || {};
  const live = existing && ['live', 'hidden', 'out', 'paused'].includes(existing.status);
  const item = {
    sku: t(p.sku), name: t(p.pname || p.name) || existing?.name || t(p.sku), category: t(p.cat) || existing?.category || null,
    price: before ?? after ?? existing?.price ?? null, salePrice: before != null && after != null && after < before ? after : (existing?.salePrice ?? null),
    weight: existing?.weight ?? null,
    status: approved ? (live ? existing.status : 'ready') : 'journey',
    custom: { ...(existing?.custom || {}) },
    deleted: false,
    journey: {
      req: t(p.req) || null, steps, startedAt: p.at || p.importedAt || null, source: 'legacy', pending: !p.stage && !approved,
      data: {
        size: t(p.weight) || null, ship: t(p.ship) || null, gender: t(p.gender) || null,
        fragNotes: notes.top || notes.heart || notes.base ? { top: t(notes.top), heart: t(notes.heart), base: t(notes.base) } : null,
        sections: secs, exists: t(d.exists) || null, storeLink: t(d.link) || null, rating: t(d.rating) || null, decision: t(d.decision) || null,
        alt: t(s['5']) || null, schema: t(s['6']) || null, links, reviewNote: t(b.note) || null,
        legacyFiles: { desc: a.doc || null, seo: c.doc || null, final: c.finalDoc || null },
      },
    },
  };
  if (desc) item.description = desc; else if (existing?.description) item.description = existing.description;
  if (t(s['1'])) item.seoTitle = t(s['1']);
  if (t(s['2'])) item.seoSlug = t(s['2']);
  if (t(s['3'])) item.seoDesc = t(s['3']);
  if (t(s['4'])) item.tags = list(s['4']);
  const folder = h.folder || p.folder;
  if (folder) item.imagesFolder = 'https://drive.google.com/drive/folders/' + folder;
  if (!existing?.images?.length) item.images = []; // الصور بتتجاب من فولدره بزرار «هات من الدرايف»
  return { item, cost: num(p.cost) };
}
