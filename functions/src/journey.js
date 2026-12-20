// رحلة المنتج: من «طلب» لحد «جاهز للرفع» في الكتالوج. الكود عام لكل البراندات:
// المراحل ومين على كل مرحلة وبادئات الأكواد وقوالب الوصف كلها إعداد في config/journey لكل براند.
// نفس الملف بالظبط في functions/src/journey.js (السيرفر هو اللي بيطبّق كل خطوة).
//
// الطلب:  brands/<b>/m/products/requests/<REQ-001>  { code, name, category, notes, steps:{<id>:{done,by,at,returned}}, data:{…}, lines:[…], closed }
//         تكلفة سطور التسعير في costs/req__<code> { lines: { <lineId>: cost } } (عشان اللي مالوش صلاحية التكلفة مايشوفهاش)
// المنتج: سطر في الكتالوج items/<id> بحالة status:'journey' و journey:{ req, line, steps:{…}, data:{…}, startedAt }
//         ولما يتعتمد بيبقى status:'ready' (جاهز للرفع) ويفضل معاه journey للتاريخ.

export const FIELD_TYPES = ['text', 'area', 'html', 'list', 'url', 'money', 'num', 'rows', 'images', 'sections'];

// القالب الافتراضي (البراند يعدّله من «إعدادات الرحلة»)
export const DEFAULT_STEPS = [
  { id: 'suggest', on: 'request', name: 'اقتراحات وعروض', icon: '💡', after: [], fields: [
    { key: 'j:suggestions', label: 'المنتجات المقترحة', type: 'rows', cols: [['name', 'المنتج'], ['offer', 'العرض'], ['link', 'اللينك']], required: true },
    { key: 'j:noteDesc', label: 'ملاحظات على الوصف', type: 'area' },
    { key: 'j:noteSeo', label: 'ملاحظات على السيو', type: 'area' }] },
  { id: 'research', on: 'request', name: 'منافسين وكلمات مفتاحية', icon: '🔎', after: [], fields: [
    { key: 'j:competitors', label: 'لينكات المنافسين', type: 'list' },
    { key: 'j:keywords', label: 'الكلمات المفتاحية', type: 'list', required: true }] },
  { id: 'pricing', on: 'request', name: 'التسعير وبدء المنتجات', icon: '💰', kind: 'pricing', after: ['suggest', 'research'], fields: [] },
  { id: 'desc', on: 'product', name: 'الوصف', icon: '✍️', after: [], fields: [
    { key: 'subtitle', label: 'العنوان الفرعي', type: 'text' },
    { key: 'description', label: 'الوصف', type: 'sections', required: true }] },
  { id: 'images', on: 'product', name: 'الصور', icon: '📸', after: [], fields: [
    { key: 'images', label: 'الصور', type: 'images', required: true }] },
  { id: 'store', on: 'product', name: 'مراجعة المتجر', icon: '🏬', after: [], fields: [
    { key: 'j:exists', label: 'موجود على المتجر أو عند المنافسين؟', type: 'text' },
    { key: 'j:storeLink', label: 'اللينك', type: 'url' },
    { key: 'j:rating', label: 'التقييم', type: 'text' },
    { key: 'j:decision', label: 'القرار', type: 'text' }] },
  { id: 'seo', on: 'product', name: 'السيو', icon: '🔍', after: [], fields: [
    { key: 'seoTitle', label: 'عنوان الصفحة', type: 'text', required: true },
    { key: 'seoSlug', label: 'رابط الصفحة', type: 'text' },
    { key: 'seoDesc', label: 'وصف الصفحة', type: 'area', required: true },
    { key: 'tags', label: 'الوسوم', type: 'list' },
    { key: 'j:alt', label: 'وصف الصور (Alt)', type: 'text' },
    { key: 'j:schema', label: 'Schema', type: 'area' }] },
  { id: 'review', on: 'product', name: 'مراجعة الوصف والسيو', icon: '🧐', kind: 'review', after: ['desc', 'seo'], fields: [
    { key: 'j:reviewNote', label: 'ملاحظات المراجعة', type: 'area' }] },
  { id: 'approve', on: 'product', name: 'الاعتماد النهائي', icon: '✅', kind: 'approve', after: ['desc', 'images', 'store', 'seo', 'review'], fields: [] },
];
// «عمل طلب جديد» مش مرحلة، بس ليه ناس
export const REQUEST_DUTY = { id: 'request', name: 'يعمل طلبات جديدة', icon: '📝' };

const text = s => String(s ?? '').trim();
const uniq = a => [...new Set(a)];

export function normalize(cfg = {}) {
  const steps = Array.isArray(cfg.steps) && cfg.steps.length ? cfg.steps : DEFAULT_STEPS;
  const ids = new Set(steps.map(s => s.id));
  return {
    steps: steps.map(s => ({ ...s, after: (s.after || []).filter(a => ids.has(a) && a !== s.id), fields: s.fields || [] })),
    people: cfg.people || {},
    prefixes: cfg.prefixes || {},
    categories: (cfg.categories || []).map(text).filter(Boolean),
    templates: cfg.templates || {},
    requireCost: cfg.requireCost !== false,
    digits: +cfg.digits || 3,
    names: cfg.names || {},
  };
}

export const stepsOn = (cfg, on) => cfg.steps.filter(s => s.on === on);
export const stepById = (cfg, id) => cfg.steps.find(s => s.id === id);
const stepsOf = doc => (doc?.journey ? doc.journey.steps : doc?.steps) || {};
export const isDone = (doc, id) => !!stepsOf(doc)[id]?.done;

// done · open (دوره دلوقتي) · waiting (مستني مرحلة قبله)
export function stepState(cfg, doc, step) {
  if (isDone(doc, step.id)) return 'done';
  if (doc?.closed || doc?.journey?.pending) return 'waiting';
  return step.after.every(a => isDone(doc, a)) ? 'open' : 'waiting';
}
export const openSteps = (cfg, doc, on) => stepsOn(cfg, on).filter(s => stepState(cfg, doc, s) === 'open');

// مين يقدر يشتغل على المرحلة: مدير القسم، أو اسمه في people[step]
export const peopleOf = (cfg, stepId) => (cfg.people[stepId] || []).map(e => text(e).toLowerCase()).filter(Boolean);
export const canStep = (cfg, who, stepId) => !!who && (who.isMgr || peopleOf(cfg, stepId).includes(String(who.email || '').toLowerCase()));
export const dutiesOf = (cfg, email) => [REQUEST_DUTY, ...cfg.steps].filter(s => peopleOf(cfg, s.id).includes(String(email || '').toLowerCase())).map(s => s.id);

// قيمة حقل: من غير بادئة = حقل في المنتج نفسه · j:x = بيانات الرحلة
export function getVal(doc, key) {
  if (key.startsWith('j:')) return (doc?.journey ? doc.journey.data : doc?.data)?.[key.slice(2)];
  return doc?.[key];
}
const empty = v => v == null || (typeof v === 'string' ? !text(v.replace(/<[^>]*>/g, '')) : Array.isArray(v) ? !v.length : typeof v === 'object' ? !Object.keys(v).length : false);
export const missing = (step, doc) => step.fields.filter(f => f.required && empty(getVal(doc, f.key))).map(f => f.label);

// تنضيف القيمة حسب نوع الحقل (السيرفر بيستخدمها قبل الكتابة)
export function clean(field, v) {
  const t = field.type || 'text';
  if (t === 'money' || t === 'num') { const n = v === '' || v == null ? null : +String(v).replace(/[^\d.\-]/g, ''); return n == null || !isFinite(n) ? null : n; }
  if (t === 'list' || t === 'images') return (Array.isArray(v) ? v : String(v ?? '').split(/\n|،|,/)).map(text).filter(Boolean).slice(0, 200);
  if (t === 'rows') return (Array.isArray(v) ? v : []).slice(0, 100).map(r => Object.fromEntries((field.cols || []).map(([k]) => [k, text(r?.[k]).slice(0, 1000)]))).filter(r => Object.values(r).some(Boolean));
  if (t === 'url') { const s = text(v); return /^https?:\/\//i.test(s) ? s.slice(0, 1000) : s ? 'https://' + s.replace(/^\/+/, '').slice(0, 990) : ''; }
  return String(v ?? '').slice(0, 20000);
}

// الوصف بالأقسام: قالب القسم [{n,label}] + القيم {n: نص} ← HTML
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export function composeSections(tpl, vals) {
  return (tpl || []).map(s => [s.label, text(vals?.[s.n])]).filter(([, v]) => v)
    .map(([l, v]) => (l ? `<h3>${esc(l)}</h3>` : '') + v.split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('')).join('\n');
}
export const templateFor = (cfg, category) => cfg.templates[text(category)] || cfg.templates['*'] || null;

// الكود الجاي لبادئة: أكبر رقم موجود + 1، بعدد خانات ثابت (Oud_001)
export function nextSku(prefix, skus, digits = 3) {
  const p = text(prefix); if (!p) return null;
  const esc2 = p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('^' + esc2 + '(\\d+)$', 'i');
  const max = skus.reduce((m, s) => { const x = text(s).match(re); return x ? Math.max(m, +x[1]) : m; }, 0);
  return p + String(max + 1).padStart(digits, '0');
}
export function nextReqCode(codes) {
  const max = codes.reduce((m, c) => { const x = String(c).match(/^REQ-(\d+)$/); return x ? Math.max(m, +x[1]) : m; }, 0);
  return 'REQ-' + String(max + 1).padStart(3, '0');
}

// مراحل بتعتمد على مرحلة (مباشر أو غير مباشر): لما مرحلة ترجع، دول يرجعوا معاها
export function dependents(cfg, id) {
  const out = new Set(), q = [id];
  while (q.length) { const x = q.shift(); for (const s of cfg.steps) if (s.after.includes(x) && !out.has(s.id)) { out.add(s.id); q.push(s.id); } }
  return [...out];
}

// المنتج فين دلوقتي (للكتالوج والمتابعة)
export function whereIs(cfg, doc, names = cfg.names || {}) {
  if (doc?.journey?.pending) return { label: '⏳ مستني يبدأ', steps: [] };
  if (doc?.status && doc.status !== 'journey') return { label: doc.status === 'ready' ? '✅ جاهز للرفع' : '✅ خلص الرحلة', steps: [] };
  const open = openSteps(cfg, doc, doc?.journey ? 'product' : 'request');
  if (!open.length) return { label: doc?.journey ? '✅ خلص' : '💰 التسعير', steps: [] };
  const who = s => { const p = peopleOf(cfg, s.id).map(e => names[e] || e.split('@')[0]); return p.length ? ` (${p.join('، ')})` : ''; };
  return { label: '⏳ ' + open.map(s => s.name + who(s)).join(' · '), steps: open.map(s => s.id) };
}

// منتظر من إمتى (آخر مرحلة خلصت أو بداية المنتج)
export function since(doc) {
  const st = Object.values(stepsOf(doc)).map(s => s?.at).filter(Boolean).sort();
  return st[st.length - 1] || doc?.journey?.startedAt || doc?.createdAt || null;
}

// مطلوب مني: كل مرحلة مفتوحة أنا عليها (المدير بيشوف كله لو all)
export function myTasks(cfg, who, requests, items, { all = false } = {}) {
  const out = [];
  const mine = s => all ? true : peopleOf(cfg, s.id).includes(String(who?.email || '').toLowerCase());
  // التسعير بيظهر لو فيه سطور لسه مابدأتش (أو مفيش سطور خالص)
  const pricingDue = r => !(r.lines?.length && r.lines.every(l => l.sku));
  for (const r of requests) if (!r.closed) for (const s of openSteps(cfg, r, 'request')) if (mine(s) && (s.kind !== 'pricing' || pricingDue(r))) out.push({ kind: 'req', id: r.id || r.code, doc: r, step: s, since: since(r) });
  for (const it of items) if (it.status === 'journey' && !it.deleted) for (const s of openSteps(cfg, it, 'product')) if (mine(s)) out.push({ kind: 'item', id: it.id, doc: it, step: s, since: since(it) });
  return out.sort((a, b) => String(a.since || '').localeCompare(String(b.since || '')));
}

// ─────────── تطبيق خطوة (السيرفر) ───────────
// بيرجّع patch للمستند (مسارات بنقط) أو بيرمي Error برسالة للمستخدم. who = { email, name, isMgr, costAccess }
const nowIso = () => new Date().toISOString();
export function fieldsPatch(step, doc, values, isItem, cfg = null) {
  const patch = {};
  for (const f of step.fields) {
    if (!(f.key in (values || {}))) continue;
    if (f.type === 'sections') {
      const v = values[f.key];
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const secs = Object.fromEntries(Object.entries(v.sections || {}).map(([k, x]) => [String(k).slice(0, 20), String(x ?? '').slice(0, 8000)]));
        patch[(isItem ? 'journey.data.' : 'data.') + 'sections'] = secs;
        // الوصف بيتبني من القالب على السيرفر (مش من اللي المتصفح بعته) لو للقسم قالب
        const tpl = cfg ? templateFor(cfg, doc?.category) : null;
        patch[f.key.startsWith('j:') ? (isItem ? 'journey.data.' : 'data.') + f.key.slice(2) : f.key] = (tpl ? composeSections(tpl, secs) : String(v.html ?? '')).slice(0, 60000);
      } else patch[f.key.startsWith('j:') ? (isItem ? 'journey.data.' : 'data.') + f.key.slice(2) : f.key] = String(v ?? '').slice(0, 60000);
      continue;
    }
    const path = f.key.startsWith('j:') ? (isItem ? 'journey.data.' : 'data.') + f.key.slice(2) : f.key;
    patch[path] = clean(f, values[f.key]);
  }
  return patch;
}
// نفس الـ patch بس متطبّق على نسخة من المستند (عشان نتأكد من الناقص قبل ما نكتب)
export function applyPatch(doc, patch) {
  const d = structuredClone(doc || {});
  for (const [p, v] of Object.entries(patch)) {
    const ks = p.split('.'); let o = d;
    for (const k of ks.slice(0, -1)) o = (o[k] && typeof o[k] === 'object') ? o[k] : (o[k] = {});
    o[ks[ks.length - 1]] = v;
  }
  return d;
}

export function act(cfg, who, a, doc) {
  const isItem = a.kind === 'item';
  const step = stepById(cfg, a.step);
  if (!step) throw new Error('المرحلة دي مش موجودة.');
  if (step.on !== (isItem ? 'product' : 'request')) throw new Error('المرحلة دي مش على النوع ده.');
  if (!doc) throw new Error(isItem ? 'المنتج مش موجود.' : 'الطلب مش موجود.');
  if (isItem && doc.status !== 'journey') throw new Error('المنتج ده خلص الرحلة.');
  if (!isItem && doc.closed) throw new Error('الطلب ده اتقفل.');
  const base = isItem ? 'journey.steps.' : 'steps.';
  const at = nowIso();

  if (a.op === 'return') {
    // «رجّع»: المراجع أو المعتمد أو المدير بيرجّع مرحلة لصاحبها بملاحظة
    if (!canStep(cfg, who, step.id)) throw new Error('مش دورك في المرحلة دي.');
    const to = stepById(cfg, a.to);
    if (!to || to.on !== step.on || to.id === step.id) throw new Error('اختار المرحلة اللي هترجع لها.');
    if (!text(a.note)) throw new Error('اكتب الملاحظة اللي محتاجة تتعدل.');
    const patch = { [base + to.id]: { done: false, returned: { note: text(a.note).slice(0, 2000), by: who.email, byName: who.name || who.email, at } } };
    for (const d of dependents(cfg, to.id)) if (isDone(doc, d)) patch[base + d] = { done: false, reopened: at, by: who.email };
    return { patch, log: `رجّع «${to.name}» (${text(a.note).slice(0, 80)})` };
  }

  if (!canStep(cfg, who, step.id)) throw new Error('مش دورك في المرحلة دي.');
  const st = stepState(cfg, doc, step);
  if (st === 'waiting' && !who.isMgr) throw new Error('المرحلة دي لسه مستنية مراحل قبلها.');
  if (st === 'done' && !who.isMgr) throw new Error('المرحلة دي خلصت. لو محتاجة تعديل، اطلب من المراجع يرجّعها.');
  if (step.kind === 'pricing') throw new Error('التسعير بيتعمل من سطور الطلب.');

  const patch = fieldsPatch(step, doc, a.values, isItem, cfg);
  // تعديل المدير على مرحلة خلصت بيرجّع اللي بعدها (عشان يتراجع تاني)
  if (st === 'done' && Object.keys(patch).length) for (const d of dependents(cfg, step.id)) if (isDone(doc, d)) patch[base + d] = { done: false, reopened: at, by: who.email };
  if (a.op === 'save') return { patch, log: `حفظ «${step.name}»` };
  if (a.op !== 'done') throw new Error('الخطوة دي مش مفهومة.');
  const after = applyPatch(doc, patch);
  const miss = missing(step, after);
  if (miss.length) throw new Error('ناقص: ' + miss.join('، '));
  patch[base + step.id] = { done: true, by: who.email, byName: who.name || who.email, at };
  if (step.kind === 'approve') { patch.status = 'ready'; patch['journey.doneAt'] = at; }
  return { patch, log: step.kind === 'approve' ? 'اعتمد المنتج (جاهز للرفع)' : `خلّص «${step.name}»` };
}

// سطر تسعير ← منتج جديد في الكتالوج
export function startProduct(cfg, req, line, { skus, cost, at = nowIso(), by }) {
  if (!text(line?.name)) throw new Error('اكتب اسم المنتج.');
  if (line.sku) throw new Error(`السطر ده اتعمله منتج قبل كده (${line.sku}).`);
  if (line.price == null || !(+line.price > 0)) throw new Error('اكتب السعر.');
  if (cfg.requireCost && (cost == null || !(+cost > 0))) throw new Error('اكتب التكلفة.');
  const category = text(line.category || req.category);
  const prefix = cfg.prefixes[category] ?? cfg.prefixes['*'];
  const sku = text(line.skuWanted) || nextSku(prefix, skus, cfg.digits);
  if (!sku) throw new Error(`مفيش بادئة كود للقسم «${category || '—'}». ضيفها من إعدادات الرحلة أو اكتب الكود بإيدك.`);
  if (skus.some(s => text(s).toLowerCase() === sku.toLowerCase())) throw new Error(`الكود ${sku} موجود.`);
  const sale = line.salePrice != null && +line.salePrice > 0 && +line.salePrice < +line.price ? +line.salePrice : null;
  const item = {
    sku, name: text(line.name), category: category || null, price: +line.price, salePrice: sale, weight: line.weight == null || line.weight === '' ? null : +line.weight,
    status: 'journey', custom: { ...(line.custom || {}) }, images: [], tags: [], deleted: false,
    journey: { req: req.code, line: line.id, steps: {}, data: { notes: text(line.notes) || null, ship: text(line.ship) || null }, startedAt: at, startedBy: by },
  };
  return { sku, item };
}
export const reqProgress = (cfg, req, items) => {
  const lines = req.lines || [];
  const made = items.filter(i => i.journey?.req === req.code && !i.deleted);
  return { lines: lines.length, started: lines.filter(l => l.sku).length, products: made.length, ready: made.filter(i => i.status !== 'journey').length };
};
export { uniq };
