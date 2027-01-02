// رحلة المنتج: من «طلب» لحد «جاهز للرفع» في الكتالوج. الكود عام لكل البراندات:
// المراحل ومين على كل مرحلة وبادئات الأكواد وقوالب الوصف كلها إعداد في config/journey لكل براند.
// نفس الملف بالظبط في functions/src/journey.js (السيرفر هو اللي بيطبّق كل خطوة).
//
// الطلب:  brands/<b>/m/products/requests/<REQ-001>  { code, name, category, notes, steps:{<id>:{done,by,at,returned}}, data:{…}, lines:[…], closed }
//         تكلفة سطور التسعير في costs/req__<code> { lines: { <lineId>: cost } } (عشان اللي مالوش صلاحية التكلفة مايشوفهاش)
// المنتج: سطر في الكتالوج items/<id> بحالة status:'journey' و journey:{ req, line, steps:{…}, data:{…}, startedAt }
//         ولما يتعتمد بيبقى status:'ready' (جاهز للرفع) ويفضل معاه journey للتاريخ.

import { rulesOf, descChecks, seoChecks, linkChecks, linkify, plainOf, normAr, keywordsOf, secN } from './checks.js';
export { rulesOf, rulesText, withWeight, sentenceChecks, normAr, keywordsOf } from './checks.js';

export const FIELD_TYPES = ['text', 'area', 'html', 'list', 'url', 'money', 'num', 'rows', 'images', 'sections', 'links'];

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
  { id: 'desc', on: 'product', name: 'الوصف', icon: '✍️', after: [], checks: 'desc', fields: [
    { key: 'subtitle', label: 'العنوان الفرعي', type: 'text' },
    { key: 'description', label: 'الوصف', type: 'sections', required: true }] },
  { id: 'images', on: 'product', name: 'الصور', icon: '📸', after: [], fields: [
    { key: 'images', label: 'الصور', type: 'images', required: true }] },
  { id: 'store', on: 'product', name: 'مراجعة المتجر', icon: '🏬', after: [], fields: [
    { key: 'j:exists', label: 'موجود على المتجر أو عند المنافسين؟', type: 'text' },
    { key: 'j:storeLink', label: 'اللينك', type: 'url' },
    { key: 'j:rating', label: 'التقييم', type: 'text' },
    { key: 'j:decision', label: 'القرار', type: 'text' }] },
  { id: 'seo', on: 'product', name: 'السيو', icon: '🔍', after: [], checks: 'seo', fields: [
    { key: 'seoTitle', label: 'عنوان الصفحة', type: 'text', required: true },
    { key: 'seoSlug', label: 'رابط الصفحة', type: 'text' },
    { key: 'seoDesc', label: 'وصف الصفحة', type: 'area', required: true },
    { key: 'tags', label: 'الوسوم', type: 'list' },
    { key: 'j:alt', label: 'وصف الصور (Alt)، كل صورة في سطر', type: 'area' },
    { key: 'j:schema', label: 'Schema', type: 'area' },
    { key: 'j:links', label: '🔗 الهيبرة: كلمة من الوصف ولينكها', type: 'links' }] },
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
    rules: rulesOf(cfg),
    design: designOf(cfg),
    props: propsOf(cfg),
  };
}

// خصائص المنتج عند التسعير (زي «الجنس» للعطور): إعداد للقسم مش كود. { label, options[], cats[] (فاضي = كل الأقسام), required }
const propsOf = cfg => (Array.isArray(cfg?.props) ? cfg.props : []).map(p => ({ label: text(p?.label).replace(/[.\/~*\[\]]/g, ' ').trim().slice(0, 40), options: uniq((p?.options || []).map(text).filter(Boolean)).slice(0, 20), cats: uniq((p?.cats || []).map(text).filter(Boolean)), required: !!p?.required })).filter(p => p.label);
export const propsFor = (cfg, category) => (cfg.props || []).filter(p => !p.cats.length || p.cats.some(c => text(category).startsWith(c)));
// قيم السطر النضيفة (اللي تخص قسمه بس، ومن الاختيارات لو فيه اختيارات)
export function lineProps(cfg, category, vals = {}) {
  const out = {};
  for (const p of propsFor(cfg, category)) { const v = text(vals?.[p.label]).slice(0, 100); if (v && (!p.options.length || p.options.includes(v))) out[p.label] = v; }
  return out;
}
export const propsMissing = (cfg, category, vals = {}) => propsFor(cfg, category).filter(p => p.required && !lineProps(cfg, category, vals)[p.label]).map(p => p.label);

export const stepsOn = (cfg, on) => cfg.steps.filter(s => s.on === on);
export const stepById = (cfg, id) => cfg.steps.find(s => s.id === id) || kwStepsAll(cfg).find(s => s.id === id);

// ─────────── 🔑 كلمات مفتاحية للمنتج لوحده ───────────
// منتج اتضاف وقت التسعير وكلمات الطلب مالهاش علاقة بيه: بيرجع لأصحاب مراحل البحث (الكلمات، والاقتراحات) بخانة الكلمات بس، مش الرحلة من الأول.
// journey.ownKw = { at, by, byName, note, was } ← المنتج ماشي على كلماته هو. المراحل المؤقتة kw_<مرحلة الطلب> في journey.steps، والكلمات في journey.data.keywords و keywords_<المرحلة>.
const KW = 'kw_';
const kwStepOf = cfg => stepsOn(cfg, 'request').find(s => s.fields.some(f => f.key === 'j:keywords'));
function kwStepsAll(cfg) {
  const main = kwStepOf(cfg); if (!main) return [];
  const ppl = new Set(peopleOf(cfg, main.id));
  // صاحب الكلمات الأول، وبعده أي حد تاني على مراحل الطلب (مش لو هو نفس الشخص)
  return [main, ...stepsOn(cfg, 'request').filter(s => s.id !== main.id && !s.kind)].map(s => ({ id: KW + s.id, src: s.id, on: 'product', name: 'كلمات مفتاحية للمنتج', icon: '🔑', after: [], ask: s.id === main.id || peopleOf(cfg, s.id).some(e => !ppl.has(e)),
    fields: [{ key: s.id === main.id ? 'j:keywords' : 'j:keywords_' + s.id, label: 'الكلمات المفتاحية للمنتج ده', type: 'list', required: true }] }));
}
export const kwTargets = cfg => kwStepsAll(cfg).filter(s => s.ask);
export const kwStepsOf = (cfg, doc) => doc?.journey?.ownKw ? kwStepsAll(cfg).filter(s => stepsOf(doc)[s.id]) : [];
export const kwPending = (cfg, doc) => kwStepsOf(cfg, doc).some(s => !isDone(doc, s.id));
// كلمات المنتج: كلماته هو لو اتطلبت له لوحده (كل اللي اتكتب من غير تكرار)، وإلا كلمات الطلب
export function keywordsFor(cfg, doc, req) {
  const data = doc?.journey?.data || doc?.data || {};
  if (!doc?.journey?.ownKw) return req?.data?.keywords || data.keywords || [];
  const seen = new Set();
  return kwStepsOf(cfg, doc).flatMap(s => getVal(doc, s.fields[0].key) || []).filter(k => { const n = normAr(keywordsOf([k])[0] || ''); return n && !seen.has(n) && seen.add(n); });
}
// ينفع يتبعت للكلمات؟ null = آه، وإلا السبب
export function kwBlock(cfg, doc) {
  if (!doc?.journey || doc.deleted) return 'المنتج مش في الرحلة.';
  if (doc.status !== 'journey') return 'المنتج ده خلص الرحلة. استخدم «تحديث منتج حالي».';
  if (doc.variantOf) return `ده وزن تاني جوه ${doc.variantOf} وبياخد كلماته.`;
  if (!kwTargets(cfg).length) return 'مفيش مرحلة كلمات مفتاحية في إعدادات الرحلة.';
  return kwPending(cfg, doc) ? 'المنتج ده مستني كلماته فعلًا.' : null;
}
// بيرجّع { patch, log }: الكلمات بس بتتفتح. الوصف والسيو بيستنوها، ولو كانوا خلصوا بيرجعوا يتظبطوا عليها (الصور والمتجر زي ما هم)
export function askKeywords(cfg, doc, who, note = '', at = nowIso()) {
  const no = kwBlock(cfg, doc); if (no) throw new Error(no);
  const patch = {}, was = {}, st = stepsOf(doc), set = (id, v) => { if (!(id in was)) was[id] = st[id] || null; patch['journey.steps.' + id] = v; };
  for (const s of kwTargets(cfg)) patch['journey.steps.' + s.id] = { done: false, asked: at };
  for (const s of stepsOn(cfg, 'product')) {
    if (!s.checks || !isDone(doc, s.id) || st[s.id].auto) continue;
    for (const d of dependents(cfg, s.id)) if (isDone(doc, d) && !patch['journey.steps.' + d]) set(d, { done: false, reopened: at, by: who.email });
    set(s.id, { done: false, returned: { note: '🔑 الكلمات المفتاحية للمنتج ده اتغيّرت: ظبّط شغلك عليها وخلّص تاني', by: 'system', byName: 'المنصة', at } });
  }
  patch['journey.ownKw'] = { at, by: who.email, byName: who.name || who.email, note: text(note).slice(0, 1000) || null, was, prev: doc.journey.ownKw ? { ...doc.journey.ownKw, was: null, prev: null, steps: Object.fromEntries(kwStepsOf(cfg, doc).map(s => [s.id, st[s.id]])) } : null };
  return { patch, log: '🔑 رجّعه للكلمات المفتاحية بس' + (text(note) ? ` (${text(note).slice(0, 80)})` : '') };
}
// إلغاء وهو لسه مستني: يرجع لكلماته اللي كان ماشي عليها، واللي اترجّع بسبب الطلب يرجع خلصان زي ما كان
export function cancelKeywords(cfg, doc, who) {
  if (!kwPending(cfg, doc)) throw new Error('المنتج ده مش مستني كلمات مفتاحية.');
  const { was = {}, prev } = doc.journey.ownKw, patch = {};
  for (const [id, s] of Object.entries(was || {})) if (s && !isDone(doc, id)) patch['journey.steps.' + id] = s;
  const { steps, ...own } = prev || {};
  for (const [id, s] of Object.entries(steps || {})) patch['journey.steps.' + id] = s;
  patch['journey.ownKw'] = prev ? own : null;
  return { patch, log: '🔑 لغى طلب الكلمات المفتاحية للمنتج', by: who.email };
}
const stepsOf = doc => (doc?.journey ? doc.journey.steps : doc?.steps) || {};
export const isDone = (doc, id) => !!stepsOf(doc)[id]?.done;

// done · open (دوره دلوقتي) · waiting (مستني مرحلة قبله)
export function stepState(cfg, doc, step) {
  if (isDone(doc, step.id)) return 'done';
  if (doc?.closed || doc?.journey?.pending) return 'waiting';
  // الكلمات المفتاحية للمنتج لسه ماجتش: الوصف والسيو والمراجعة والاعتماد مستنيينها (الصور والمتجر ماشيين عادي)
  if (step.on === 'product' && (step.checks || step.kind) && kwPending(cfg, doc)) return 'waiting';
  return step.after.every(a => isDone(doc, a)) ? 'open' : 'waiting';
}
export const openSteps = (cfg, doc, on) => [...(on === 'product' ? kwStepsOf(cfg, doc) : []), ...stepsOn(cfg, on)].filter(s => stepState(cfg, doc, s) === 'open');

// مين يقدر يشتغل على المرحلة: مدير القسم، أو اسمه في people[step]
export const peopleOf = (cfg, stepId) => (cfg.people[String(stepId).startsWith(KW) ? stepId.slice(KW.length) : stepId] || []).map(e => text(e).toLowerCase()).filter(Boolean);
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
  if (t === 'links') return (Array.isArray(v) ? v : []).slice(0, 50).map(r => ({ w: text(r?.w).slice(0, 200), u: text(r?.u).slice(0, 1000) })).filter(r => r.w || r.u);
  if (t === 'url') { const s = text(v); return /^https?:\/\//i.test(s) ? s.slice(0, 1000) : s ? 'https://' + s.replace(/^\/+/, '').slice(0, 990) : ''; }
  return String(v ?? '').slice(0, 20000);
}

// الوصف بالأقسام: قالب القسم [{n,label}] + القيم {n: نص} ← HTML
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// ─────────── الوصف النهائي (اللي بيترفع على المتجر) ───────────
// نفس تنسيق «جاهز للرفع» القديم: إطار، اسم المنتج، الجملة، جدول مواصفات، وأقسام بأيقونات، وختم البراند (إعداد design.seal).
// الألوان والأيقونات إعداد للبراند في config/journey.design (اللي مش مكتوب بياخد دول).
export const DESIGN_DEFAULT = {
  seal: '',
  styles: { box: 'direction: rtl; text-align: right; border: 1.5px solid #8b7355; border-radius: 10px; padding: 18px; background: #ffffff', h2: 'color: #3d2e1f; font-size: 22px; margin: 0 0 10px',
    p: 'color: #1f1f1f; font-size: 16px; line-height: 1.9; margin: 0 0 14px', h3: 'color: #b08d57; font-size: 18px; margin: 18px 0 10px', tb: 'width: 100%; border-collapse: collapse; font-size: 15px',
    th: 'background: #f6f1ea; border: 1px solid #d9cfc1; padding: 8px; color: #5a4e42; font-weight: bold', td: 'border: 1px solid #d9cfc1; padding: 8px', ul: 'line-height: 2; font-size: 15px; margin: 0',
    g: 'background: #f6f1ea; padding: 10px 12px; font-size: 15px; margin: 0', a: 'color: #1155cc; text-decoration: underline', end: 'text-align: center; color: #b08d57; margin: 18px 0 0; font-weight: bold; border-top: 1px dashed #d9cfc1' },
  specTitle: 'المواصفات',
  // [نمط عنوان القسم، أيقونة، شكل (ul/ol/box)، علامة قبل كل سطر، العنوان اللي يظهر]
  sections: [['^مناسب', '🎯', 'ul', '✅ ', 'مناسب لـ'], ['^الضمان', '🛡️', 'box', '', 'الضمان'], ['^ميز|^مميزات', '✨', 'ul', '🌿 ', 'المميزات'], ['^طريقة', '🔥', 'ol', '', 'طريقة الاستخدام'],
    ['^محتويات', '📦', 'ul', '• ', 'محتويات البوكس'], ['^المقدمة|^القلب|^القاعدة', '🌸', 'spec', '', 'النوتات العطرية']],
  specIcon: '🪵',
};
const designOf = cfg => ({ ...DESIGN_DEFAULT, ...(cfg?.design || {}), styles: { ...DESIGN_DEFAULT.styles, ...(cfg?.design?.styles || {}) } });

// opts: { rules, name, qty, links, design } ← الجملة بتتبني بالاسم والوزن، خانات «(الجملة)» مابتظهرش في الوصف،
// الأقسام بنفس العنوان ورا بعض بتبقى قايمة، والأقسام الفردية العادية بتبقى صفوف في جدول المواصفات، واللينكات بتتحط على كلماتها.
export function composeSections(tpl, vals, opts = {}) {
  const R = opts.rules, L = R?.sentence?.labels || {};
  const D = opts.design || DESIGN_DEFAULT, S = D.styles;
  const hidden = new Set([L.feature, L.suit, L.guarantee].filter(Boolean).map(text));
  const sent = R ? descChecks(R, tpl, vals, opts).sentence : null;
  const kindOf = lab => D.sections.find(x => new RegExp(x[0]).test(lab));
  // 1) قراية الأقسام بالترتيب
  const items = [];
  for (const s of tpl || []) {
    const lab = text(s.label);
    if (hidden.has(lab)) continue;
    const isSent = lab === text(L.sentence);
    const v = isSent && sent ? sent.sentence : text(vals?.[s.n]);
    if (v) items.push({ lab, v, isSent });
  }
  // 2) تجميع: الجملة/النص الأول ← lead · قسم معروف ← بلوكه · نفس العنوان مكرر ← قايمة · فردي ← صف مواصفات
  const blocks = [];
  const count = {}; for (const it of items) count[it.lab] = (count[it.lab] || 0) + 1;
  for (const it of items) {
    const last = blocks[blocks.length - 1];
    if (it.isSent) { blocks.push({ k: 'lead', items: [it.v] }); continue; }
    const sec = kindOf(it.lab);
    const key = sec ? 'sec:' + sec[4] : count[it.lab] > 1 ? 'list:' + it.lab : 'spec';
    if (last && last.key === key) { last.items.push(sec?.[2] === 'spec' || key === 'spec' ? [it.lab, it.v] : it.v); continue; }
    if (sec) blocks.push({ key, k: sec[2], icon: sec[1], pre: sec[3], title: sec[4], items: [sec[2] === 'spec' ? [it.lab, it.v] : it.v] });
    // المواصفات جدول واحد حتى لو اتقطعت بقسم تاني في النص (زي النوتات)
    else if (key === 'spec') { const prev = blocks.find(b => b.key === 'spec'); if (prev) prev.items.push([it.lab, it.v]); else blocks.push({ key, k: 'spec', icon: D.specIcon, title: D.specTitle, items: [[it.lab, it.v]] }); }
    else blocks.push({ key, k: 'ul', icon: '', pre: '• ', title: it.lab, items: [it.v] });
  }
  const br = v => esc(v).replace(/\n/g, '<br>');
  let h = `<div style="${S.box}">` + (opts.name ? `<h2 style="${S.h2}">${esc(opts.name)}</h2>` : '');
  for (const b of blocks) {
    if (b.k === 'lead') { h += b.items.map(v => v.split(/\n{2,}/).map(p => `<p style="${S.p}">${br(p)}</p>`).join('')).join(''); continue; }
    h += `<h3 style="${S.h3}">${b.icon ? b.icon + ' ' : ''}${esc(b.title)}</h3>`;
    if (b.k === 'spec') h += `<table style="${S.tb}"><tbody>` + b.items.map(([l, v], i) => `<tr><td style="${S.th}${i ? '' : '; width: 35%'}">${esc(l)}</td><td style="${S.td}">${br(v)}</td></tr>`).join('') + '</tbody></table>';
    else if (b.k === 'box') h += b.items.map(v => `<p style="${S.g}">${br(v)}</p>`).join('');
    else { const tg = b.k === 'ol' ? 'ol' : 'ul'; h += `<${tg} style="${S.ul}">` + b.items.map(v => `<li>${b.pre || ''}${br(v)}</li>`).join('') + `</${tg}>`; }
  }
  h += (D.seal ? `<p style="${S.end}">${esc(D.seal)}</p>` : '') + '</div>';
  return opts.links?.length ? linkify(h, opts.links, S.a) : h;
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

// مرحلة معيّنة مستنية من إمتى: من ساعة ما آخر مرحلة قبلها خلصت أو من ساعة ما رجعت، مش من آخر حركة على الشغل كله
// (مرحلتين ماشيين مع بعض: لو واحدة خلصت النهارده، التانية ماتبقاش «مستنية من النهارده»)
export function stepSince(doc, step) {
  const st = stepsOf(doc), before = (step.after || []).map(a => st[a]).filter(s => s?.done);
  if (before.some(s => !s.at)) return since(doc);
  const kw = doc?.journey?.ownKw && (step.checks || step.kind) ? Object.entries(st).filter(([id, s]) => id.startsWith(KW) && s?.done).map(([, s]) => s.at) : [];
  const at = [...before.map(s => s.at), ...kw, st[step.id]?.asked, st[step.id]?.returned?.at, doc?.journey?.startedAt || doc?.createdAt].filter(Boolean).sort();
  return at[at.length - 1] || since(doc);
}
// التسعير مطلوب لو فيه سطور لسه مابدأتش (أو مفيش سطور خالص)
export const pricingDue = r => !(r?.lines?.length && r.lines.every(l => l.sku));
// مطلوب مني: كل مرحلة مفتوحة أنا عليها (المدير بيشوف كله لو all)
export function myTasks(cfg, who, requests, items, { all = false } = {}) {
  const out = [];
  const mine = s => all ? true : peopleOf(cfg, s.id).includes(String(who?.email || '').toLowerCase());
  for (const r of requests) if (!r.closed) for (const s of openSteps(cfg, r, 'request')) if (mine(s) && (s.kind !== 'pricing' || pricingDue(r))) out.push({ kind: 'req', id: r.id || r.code, doc: r, step: s, since: stepSince(r, s) });
  for (const it of items) if (it.status === 'journey' && !it.deleted) for (const s of openSteps(cfg, it, 'product')) if (mine(s)) out.push({ kind: 'item', id: it.id, doc: it, step: s, since: stepSince(it, s) });
  return out.sort((a, b) => String(a.since || '').localeCompare(String(b.since || '')));
}

// ─────────── تطبيق خطوة (السيرفر) ───────────
// بيرجّع patch للمستند (مسارات بنقط) أو بيرمي Error برسالة للمستخدم. who = { email, name, isMgr, costAccess }
const nowIso = () => new Date().toISOString();
export function fieldsPatch(step, doc, values, isItem, cfg = null) {
  const patch = {};
  const dataP = isItem ? 'journey.data.' : 'data.';
  const keyPath = k => k.startsWith('j:') ? dataP + k.slice(2) : k;
  let secs = null, links = null, descKey = null;
  for (const f of step.fields) {
    if (!(f.key in (values || {}))) continue;
    if (f.type === 'sections') {
      const v = values[f.key];
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        secs = Object.fromEntries(Object.entries(v.sections || {}).map(([k, x]) => [String(k).slice(0, 20), String(x ?? '').slice(0, 8000)]));
        patch[dataP + 'sections'] = secs;
        descKey = f.key;
        if (!(cfg && templateFor(cfg, doc?.category))) patch[keyPath(f.key)] = String(v.html ?? '').slice(0, 60000);
      } else patch[keyPath(f.key)] = String(v ?? '').slice(0, 60000);
      continue;
    }
    patch[keyPath(f.key)] = clean(f, values[f.key]);
    if (f.type === 'links') links = patch[keyPath(f.key)];
  }
  // الوصف بيتبني من القالب على السيرفر (مش من اللي المتصفح بعته): لما الأقسام أو الهيبرة تتغير
  const tpl = cfg ? templateFor(cfg, doc?.category) : null;
  if (tpl && (secs || links)) {
    const cur = (isItem ? doc?.journey?.data : doc?.data) || {};
    const key = descKey || 'description';
    patch[keyPath(key)] = composeSections(tpl, secs || cur.sections || {}, { rules: cfg.rules, design: cfg.design, name: doc?.name, qty: cur.size, links: links || cur.links || [] }).slice(0, 60000);
  }
  return patch;
}

// مرحلة كتابة الوصف لسه ماخلصتش؟ (الهيبرة بتتحط على كلمات الوصف، فماينفعش تتطلب قبله)
export const descPending = (cfg, doc, step) => !!doc?.journey && stepsOn(cfg, 'product').some(s => s.id !== step?.id && s.checks === 'desc' && !isDone(doc, s.id));
// تشيك المرحلة (القواعد): صفوف [البند، الرسالة، تمام؟]. ctx.req = الطلب (فيه الكلمات المفتاحية)
export function stepChecks(cfg, step, doc, ctx = {}) {
  const kind = step.checks;
  if (!kind || !doc) return [];
  const R = cfg.rules || rulesOf({});
  const data = doc.journey?.data || doc.data || {};
  const keywords = keywordsFor(cfg, doc, ctx.req);
  const wait = kwPending(cfg, doc) ? [['الكلمات المفتاحية', '⛔ الكلمات المفتاحية للمنتج ده لسه ماجتش', false]] : [];
  if (kind === 'desc') {
    const tpl = templateFor(cfg, doc.category);
    return [...wait, ...(tpl ? descChecks(R, tpl, data.sections || {}, { name: doc.name, qty: data.size, keywords, fragNotes: data.fragNotes }).rows : [])];
  }
  if (kind === 'seo') return [
    ...wait,
    ...seoChecks(R, { title: doc.seoTitle, slug: doc.seoSlug, desc: doc.seoDesc, tags: doc.tags, alt: data.alt, schema: data.schema }, keywords),
    ...linkChecks(R, data.links || [], plainOf(doc.description), { pending: descPending(cfg, doc, step) }),
  ];
  return [];
}
export const descSig = d => { let h = 0; for (const c of plainOf(d?.description || '') + '|' + JSON.stringify(d?.journey?.data?.sections || {})) h = (h * 31 + c.codePointAt(0)) >>> 0; return h.toString(36); };
// الوصف اتغير (نصه أو أقسامه)؟ المراحل اللي فيها هيبرة (لينكات جوه الوصف) وخلصت بترجع، ومعاها اللي بعدها.
export function descReopen(cfg, doc, step, patch, at = nowIso()) {
  if (!step.fields.some(f => f.type === 'sections')) return {};
  const after = applyPatch(doc, patch), now = descSig(after);
  if (now === descSig(doc)) return {};
  const out = {};
  for (const s of cfg.steps) {
    if (s.id === step.id || s.on !== 'product' || !s.fields.some(f => f.type === 'links') || !isDone(doc, s.id)) continue;
    if (doc.journey?.steps?.[s.id]?.auto === 'update') continue; // منتج قديم سيوه ماتعملش هنا وماتطلبش في التحديث
    // لو اتسجّل الوصف اللي اتراجع عليه: يرجع بس لو الجديد مختلف عنه
    const seen = doc.journey?.steps?.[s.id]?.descSig;
    if (seen && seen === now) continue;
    out['journey.steps.' + s.id] = { done: false, returned: { note: '🔁 الوصف اتعدّل بعد ما خلصت: راجع اللينكات وخلّص تاني', by: 'system', byName: 'المنصة', at } };
    for (const d of dependents(cfg, s.id)) if (isDone(doc, d)) out['journey.steps.' + d] = { done: false, reopened: at, by: 'system' };
  }
  return out;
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

// بصمة خانات المرحلة: بتتسجّل وقت الترجيع عشان لما ترجع نقول للمراجع إيه اللي اتغيّر فعلًا
const hash = v => { let n = 0; for (const c of typeof v === 'string' ? v.trim() : JSON.stringify(v ?? '')) n = (n * 31 + c.codePointAt(0)) >>> 0; return n.toString(36); };
export const stepSig = (step, doc) => Object.fromEntries(step.fields.map(f => [f.key, f.type === 'sections' ? hash(doc?.journey?.data?.sections || doc?.data?.sections || getVal(doc, f.key)) : hash(getVal(doc, f.key))]));
// أسماء الخانات اللي اتغيّرت من ساعة الترجيع. null = مش راجعة، أو راجعة من المنصة أو من قبل تسجيل البصمة (مانعرفش)
export function changedSince(step, ret, doc) {
  if (!ret?.was) return null;
  const now = stepSig(step, doc);
  return step.fields.filter(f => f.key in ret.was && ret.was[f.key] !== now[f.key]).map(f => f.label);
}
// الطلب المقفول: بيانات مراحله (زي الكلمات المفتاحية) بتفضل تتعدّل طول ما فيه منتج منه لسه في الرحلة، لأن قواعد الوصف والسيو ماشية عليها
export const reqInUse = (code, items) => (items || []).some(i => i.journey?.req === code && i.status === 'journey' && !i.deleted);
// طلبات تانية مكتوب لها نفس الكلمات المفتاحية بالظبط (غالبًا نسخ ولصق)
export function sameKeywords(req, requests) {
  const sig = r => uniq(keywordsOf(r?.data?.keywords || []).map(normAr)).sort().join('|');
  const mine = sig(req);
  return mine ? (requests || []).filter(r => (r.code || r.id) !== (req.code || req.id) && sig(r) === mine) : [];
}

export function act(cfg, who, a, doc, ctx = {}) {
  const isItem = a.kind === 'item';
  const step = stepById(cfg, a.step);
  if (!step) throw new Error('المرحلة دي مش موجودة.');
  if (step.on !== (isItem ? 'product' : 'request')) throw new Error('المرحلة دي مش على النوع ده.');
  if (!doc) throw new Error(isItem ? 'المنتج مش موجود.' : 'الطلب مش موجود.');
  if (isItem && doc.status !== 'journey') throw new Error('المنتج ده خلص الرحلة.');
  if (!isItem && doc.closed && !(a.op === 'save' && !step.kind && isDone(doc, step.id) && ctx.inUse)) throw new Error('الطلب ده اتقفل.');
  if (step.src && !kwStepsOf(cfg, doc).some(s => s.id === step.id)) throw new Error('المنتج ده ماشي على كلمات الطلب.');
  const base = isItem ? 'journey.steps.' : 'steps.';
  const at = nowIso();

  if (a.op === 'return') {
    // «رجّع»: المراجع أو المعتمد أو المدير بيرجّع مرحلة لصاحبها بملاحظة
    if (!canStep(cfg, who, step.id)) throw new Error('مش دورك في المرحلة دي.');
    const to = stepById(cfg, a.to);
    if (!to || to.on !== step.on || to.id === step.id) throw new Error('اختار المرحلة اللي هترجع لها.');
    if (!text(a.note)) throw new Error('اكتب الملاحظة اللي محتاجة تتعدل.');
    const patch = { [base + to.id]: { done: false, returned: { note: text(a.note).slice(0, 2000), by: who.email, byName: who.name || who.email, at, was: stepSig(to, doc) } } };
    for (const d of dependents(cfg, to.id)) if (isDone(doc, d)) patch[base + d] = { done: false, reopened: at, by: who.email };
    return { patch, log: `رجّع «${to.name}» (${text(a.note).slice(0, 80)})` };
  }

  if (a.op === 'fix') {
    // «عدّل بنفسك»: المراجع أو المعتمد النهائي بيصلّح في مرحلة بيراجعها (الوصف/السيو) من غير ما يرجّعها لصاحبها. نفس القواعد بتتشيك.
    if (!canStep(cfg, who, step.id)) throw new Error('مش دورك في المرحلة دي.');
    const to = stepById(cfg, a.target);
    // المراجع بعد ما مراجعته خلصت: يعدّل السيو بس، ولحد الاعتماد النهائي
    const stF = stepState(cfg, doc, step);
    const late = step.kind === 'review' && stF === 'done' && to?.checks === 'seo' && !approvedDoc(cfg, doc, isItem);
    if (!['review', 'approve'].includes(step.kind) || (stF !== 'open' && !late)) throw new Error(step.kind === 'review' && stF === 'done' ? 'بعد ما المراجعة خلصت، التعديل المباشر على السيو بس ولحد الاعتماد النهائي.' : 'التعديل ده للمراجع أو المعتمد وقت دوره بس.');
    if (!to || !step.after.includes(to.id) || !to.fields.length) throw new Error('المرحلة دي مش من اللي بتراجعها.');
    const patch = fieldsPatch(to, doc, a.values, isItem, cfg);
    if (!Object.keys(patch).length) throw new Error('مفيش تعديل.');
    const after = applyPatch(doc, patch);
    const miss = missing(to, after), bad = stepChecks(cfg, to, after, ctx).filter(r => !r[2]);
    if (miss.length && !bad.length) throw new Error('ناقص: ' + miss.join('، '));
    if (bad.length) throw new Error('لسه القواعد مش مكتملة:\n' + bad.map(r => r[1].replace(/^⛔\s*/, '• ')).join('\n'));
    patch[`${base}${to.id}.fixedBy`] = who.name || who.email; patch[`${base}${to.id}.fixedAt`] = at;
    // المراجع شاف الوصف الجديد واللينكات مع بعض، فبصمة الوصف تتحدّث ومرحلة الهيبرة ماترجعش
    if (isItem) for (const s2 of stepsOn(cfg, 'product')) if (isDone(doc, s2.id) && s2.fields.some(f => f.type === 'links')) patch[`${base}${s2.id}.descSig`] = descSig(after);
    return { patch, log: `عدّل «${to.name}» بنفسه من «${step.name}»: ${to.fields.filter(f => f.key in (a.values || {})).map(f => f.label).join('، ').slice(0, 200)}` };
  }

  if (!canStep(cfg, who, step.id)) throw new Error('مش دورك في المرحلة دي.');
  const st = stepState(cfg, doc, step);
  if (st === 'waiting' && !who.isMgr) throw new Error('المرحلة دي لسه مستنية مراحل قبلها.');
  // صاحب المرحلة يعدّل شغله اللي خلص قبل الاعتماد النهائي (مراحل الشغل بس، مش المراجعة والاعتماد)، واللي بعدها بيرجع يتراجع
  const ownDone = st === 'done' && !step.kind && a.op === 'save' && peopleOf(cfg, step.id).includes(String(who.email || '').toLowerCase());
  if (st === 'done' && !who.isMgr && !ownDone) throw new Error('المرحلة دي خلصت. لو محتاجة تعديل، اطلب من المراجع يرجّعها.');
  if (step.kind === 'pricing') throw new Error('التسعير بيتعمل من سطور الطلب.');

  const patch = fieldsPatch(step, doc, a.values, isItem, cfg);
  // تعديل المدير على مرحلة خلصت بيرجّع اللي بعدها (عشان يتراجع تاني)
  // صاحب مرحلة في الطلب (زي الكلمات المفتاحية) بيعدّل من غير ما التسعير يرجع يتفتح
  if (st === 'done' && Object.keys(patch).length && !(ownDone && !isItem)) for (const d of dependents(cfg, step.id)) if (isDone(doc, d)) patch[base + d] = { done: false, reopened: at, by: who.email };
  // الوصف اتغير بعد ما مرحلة الهيبرة (السيو) خلصت ← ترجع لصاحبها يراجع اللينكات (زي «🔁 الوصف اتعدّل» في القديم)
  const reDesc = isItem ? descReopen(cfg, doc, step, patch, at) : {};
  if (Object.keys(reDesc).length) Object.assign(patch, reDesc);
  if (a.op === 'save') return { patch, log: `حفظ «${step.name}»` };
  if (a.op !== 'done') throw new Error('الخطوة دي مش مفهومة.');
  const after = applyPatch(doc, patch);
  const miss = missing(step, after);
  // الاعتماد النهائي بيعيد تشيك كل المراحل اللي ليها قواعد (الوصف والسيو)، عشان مايتعتمدش منتج ناقص
  const bad = (step.kind === 'approve' && doc.variantOf ? []
    : step.kind === 'approve'
    ? stepsOn(cfg, 'product').filter(s => s.checks && !(updating(doc) && !updating(doc).steps.includes(s.id))).flatMap(s => stepChecks(cfg, s, after, ctx).filter(r => !r[2]).map(r => [r[0], `⛔ ${s.name}: ${r[1].replace(/^⛔\s*/, '')}`, false]))
    : stepChecks(cfg, step, after, ctx).filter(r => !r[2]));
  if (miss.length && !bad.length) throw new Error('ناقص: ' + miss.join('، '));
  if (bad.length) throw new Error('لسه القواعد مش مكتملة:\n' + bad.map(r => r[1].replace(/^⛔\s*/, '• ')).join('\n'));
  // كانت راجعة بملاحظة: سجّل اللي اتغيّر (أو إنها رجعت زي ما هي) عشان المراجع يشوفه
  const ret = stepsOf(doc)[step.id]?.returned, changed = changedSince(step, ret, after);
  patch[base + step.id] = { done: true, by: who.email, byName: who.name || who.email, at, ...(changed ? { back: { note: ret.note || '', byName: ret.byName || '', at: ret.at || null, changed } } : {}), ...(isItem && step.fields.some(f => f.type === 'links') ? { descSig: descSig(after) } : {}) };
  // الوصف خلص ومرحلة الهيبرة كانت خلصت قبله من غير لينكات سليمة ← ترجع لصاحبها يحط اللينكات على الوصف النهائي
  if (isItem && step.checks === 'desc') {
    const now = applyPatch(after, { [base + step.id]: { done: true } });
    for (const s2 of stepsOn(cfg, 'product')) {
      if (s2.id === step.id || !s2.checks || !s2.fields.some(f => f.type === 'links') || !isDone(doc, s2.id) || patch[base + s2.id]) continue;
      if (!stepChecks(cfg, s2, now, ctx).some(r => !r[2])) continue;
      patch[base + s2.id] = { done: false, returned: { note: '🔗 الوصف خلص: حط لينكات الهيبرة على كلماته وخلّص تاني', by: 'system', byName: 'المنصة', at } };
      for (const d of dependents(cfg, s2.id)) if (isDone(doc, d)) patch[base + d] = { done: false, reopened: at, by: 'system' };
    }
  }
  if (step.kind === 'approve') {
    // تحديث منتج كان على المتجر: بيرجع لحالته، وتعديله بيستنى الرفع في مساحة المنصة
    const from = updating(doc)?.from;
    patch.status = ['live', 'hidden', 'out', 'paused'].includes(from) ? from : 'ready'; patch['journey.doneAt'] = at;
    if (updating(doc)) patch['journey.update.doneAt'] = at;
  }
  return { patch, log: step.kind === 'approve' ? 'اعتمد المنتج (جاهز للرفع)' : `خلّص «${step.name}»` };
}

// سطر تسعير ← منتج جديد في الكتالوج
export function startProduct(cfg, req, line, { skus, cost, at = nowIso(), by }) {
  if (!text(line?.name)) throw new Error('اكتب اسم المنتج.');
  if (line.sku) throw new Error(`السطر ده اتعمله منتج قبل كده (${line.sku}).`);
  if (line.price == null || !(+line.price > 0)) throw new Error('اكتب السعر.');
  if (cfg.requireCost && (cost == null || !(+cost > 0))) throw new Error('اكتب التكلفة.');
  const category = text(line.category || req.category);
  const pm = propsMissing(cfg, category, line.props);
  if (pm.length) throw new Error('حدد: ' + pm.join('، '));
  const props = lineProps(cfg, category, line.props);
  const prefix = cfg.prefixes[category] ?? cfg.prefixes['*'];
  const sku = text(line.skuWanted) || nextSku(prefix, skus, cfg.digits);
  if (!sku) throw new Error(`مفيش بادئة كود للقسم «${category || '—'}». ضيفها من إعدادات الرحلة أو اكتب الكود بإيدك.`);
  if (skus.some(s => text(s).toLowerCase() === sku.toLowerCase())) throw new Error(`الكود ${sku} موجود.`);
  const sale = line.salePrice != null && +line.salePrice > 0 && +line.salePrice < +line.price ? +line.salePrice : null;
  // «وزن تاني»: خيار جوه المنتج الأساسي على المنصة (مش منتج لوحده). بياخد وصف وصور وسيو الأساسي، فرحلته = الاعتماد بس.
  const baseSku = text(line.sizeOf);
  const variantSteps = baseSku ? Object.fromEntries(stepsOn(cfg, 'product').filter(s => s.kind !== 'approve').map(s => [s.id, { done: true, auto: 'variant', at }])) : {};
  if (baseSku && !text(line.size)) throw new Error('اكتب الحجم/الوزن للوزن التاني (ده اللي العميل هيختاره).');
  const item = {
    ...(baseSku ? { variantOf: baseSku, baseSize: text((req.lines || []).find(l => text(l.sku) === baseSku)?.size) || null } : {}),
    ...(text(line.size) ? { size: text(line.size) } : {}),
    sku, name: text(line.name), category: category || null, price: +line.price, salePrice: sale, weight: line.weight == null || line.weight === '' ? null : +line.weight,
    status: 'journey', custom: { ...(line.custom || {}) }, images: [], tags: [], deleted: false,
    journey: { req: req.code, line: line.id, steps: variantSteps, data: { notes: text(line.notes) || null, ship: text(line.ship) || null, ...(Object.keys(props).length ? { props } : {}), ...(text(line.sizeOf) ? { sizeOf: text(line.sizeOf) } : {}) }, startedAt: at, startedBy: by },
  };
  if (line.ownKw && !baseSku && kwTargets(cfg).length) return { sku, item: applyPatch(item, askKeywords(cfg, item, { email: by }, '', at).patch) };
  return { sku, item };
}

// ─────────── الإضافة المباشرة وتحديث منتج حالي (من الصفحة الأولى) ───────────
// طلب من غير بحث: مراحله بتتعدّى، ما عدا الكلمات المفتاحية بتفضل مفتوحة عند صاحبها (قواعد الوصف والسيو ماشية عليها)
export function directRequest(cfg, { code, name, category, notes, line, kind = 'direct' }, who, at = nowIso()) {
  const kw = kwStepOf(cfg)?.id;
  const steps = Object.fromEntries(stepsOn(cfg, 'request').filter(s => s.id !== kw && s.kind !== 'pricing').map(s => [s.id, { done: true, auto: kind, at }]));
  return { code, name: text(name).slice(0, 300), category: text(category) || null, notes: text(notes).slice(0, 3000) || null, direct: kind,
    createdAt: at, createdBy: who.email, createdByName: who.name || who.email, steps, data: {}, lines: [line], closed: false, at, by: who.email };
}
// المراحل اللي ينفع تتطلب في التحديث: مراحل الشغل على المنتج بس (مش المراجعة ولا الاعتماد)
export const updatable = cfg => stepsOn(cfg, 'product').filter(s => !s.kind && s.fields.some(f => !f.key.startsWith('j:')));
export const updating = doc => doc?.status === 'journey' && doc.journey?.update && !doc.journey.update.doneAt ? doc.journey.update : null;
// a = { steps: {<مرحلة>: ملاحظة}, price?, salePrice?, cost? } ← patch للمنتج. needReq = المنتج محتاج طلب عشان كلماته المفتاحية
export function startUpdate(cfg, doc, a, who, at = nowIso()) {
  if (!doc || doc.deleted) throw new Error('المنتج مش موجود.');
  if (doc.status === 'journey') throw new Error('المنتج ده في الرحلة دلوقتي. استنى لما يخلص أو عدّله من مرحلته.');
  const ok = updatable(cfg), asked = Object.keys(a?.steps || {}), chosen = asked.map(id => ok.find(s => s.id === id));
  if (chosen.some(s => !s)) throw new Error('المرحلة دي ماينفعش تتطلب في تحديث.');
  if (chosen.length && doc.variantOf) throw new Error(`ده وزن تاني جوه ${doc.variantOf}: حدّث الوصف والصور والسيو من المنتج الأساسي.`);
  const patch = {}, num = v => v === '' || v == null ? null : +v;
  if ('price' in a || 'salePrice' in a) {
    const price = 'price' in a ? num(a.price) : num(doc.price), sale = 'salePrice' in a ? num(a.salePrice) : num(doc.salePrice);
    if (!(price > 0)) throw new Error('اكتب السعر.');
    if (sale != null && !(sale > 0 && sale < price)) throw new Error('السعر بعد الخصم لازم يبقى أقل من السعر.');
    if (price !== num(doc.price)) patch.price = price;
    if (sale !== num(doc.salePrice)) patch.salePrice = sale;
  }
  if ('cost' in a && !(num(a.cost) > 0)) throw new Error('اكتب التكلفة.');
  if (!chosen.length && !Object.keys(patch).length && !('cost' in a)) throw new Error('اختار إيه اللي محتاج يتحدّث.');
  if (!chosen.length) return { patch, steps: [], needReq: false, log: 'حدّث ' + ['price' in patch || 'salePrice' in patch ? 'السعر' : null, 'cost' in a ? 'التكلفة' : null].filter(Boolean).join(' و') };
  const reopen = new Set([...chosen.flatMap(s => dependents(cfg, s.id)), ...stepsOn(cfg, 'product').filter(s => s.kind === 'approve').map(s => s.id)]);
  const steps = { ...stepsOf(doc) };
  for (const s of stepsOn(cfg, 'product')) {
    const c = chosen.includes(s);
    if (c) steps[s.id] = { done: false, returned: { note: text(a.steps[s.id]).slice(0, 2000) || 'محتاج تحديث', by: who.email, byName: who.name || who.email, at, was: stepSig(s, doc), update: true } };
    else if (reopen.has(s.id)) steps[s.id] = { done: false, reopened: at, by: who.email };
    else if (!steps[s.id]?.done) steps[s.id] = { done: true, auto: 'update', at };
  }
  patch.status = 'journey';
  patch.journey = { req: null, data: {}, ...(doc.journey || {}), pending: false, steps, startedAt: at, startedBy: who.email, update: { at, by: who.email, byName: who.name || who.email, from: doc.status || 'draft', steps: chosen.map(s => s.id) } };
  return { patch, steps: chosen.map(s => s.id), needReq: !doc.journey?.req && chosen.some(s => s.checks) && !!kwStepOf(cfg), log: `طلب تحديث: ${chosen.map(s => s.name).join('، ')}` + ('price' in patch || 'salePrice' in patch ? ' والسعر' : '') };
}
export const reqProgress = (cfg, req, items) => {
  const lines = req.lines || [];
  const made = items.filter(i => i.journey?.req === req.code && !i.deleted);
  return { lines: lines.length, started: lines.filter(l => l.sku).length, products: made.length, ready: made.filter(i => i.status !== 'journey').length };
};
// الطلب واقف عند مين: مراحله المفتوحة، وبعد التسعير مراحل منتجاته (متجمّعة بالمرحلة). since = أقدم واحد مستني
export function reqWaits(cfg, req, items) {
  const by = new Map();
  for (const t of myTasks(cfg, null, [req], items.filter(i => i.journey?.req === req.code), { all: true })) {
    const w = by.get(t.step.id) || { step: t.step, people: peopleOf(cfg, t.step.id), since: t.since, items: [] };
    if (t.kind === 'item') w.items.push(t.doc);
    by.set(t.step.id, w);
  }
  return [...kwStepsAll(cfg), ...cfg.steps].map(s => by.get(s.id)).filter(Boolean);
}
export { uniq };

// ─────────── ملفات الدرايف (نفس ملفات النظام القديم: الوصف، السيو، «📋 جاهز للرفع») ───────────
// بترجع الملفات اللي تتكتب في فولدر المنتج بعد ما المرحلة تخلص. السيرفر بيكتبها بالوسيط (driveDoc) ولو فشل مابيوقفش الرحلة.
const escH = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function seoHtml(doc) {
  const d = doc?.journey?.data || {};
  const row = (k, v) => `<p><b>${escH(k)}:</b> ${escH(v || '—')}</p>`;
  const links = (d.links || []).map(l => `<li>${escH(l.w)} ← ${escH(l.u)}</li>`).join('');
  return '<h2>🔍 السيو</h2>' + row('عنوان الصفحة', doc.seoTitle) + row('رابط الصفحة', doc.seoSlug) + row('وصف الصفحة', doc.seoDesc) +
    row('الوسوم', (doc.tags || []).join('، ')) + `<p><b>وصف الصور (Alt):</b></p><pre>${escH(d.alt || '—')}</pre>` +
    `<p><b>Schema:</b></p><pre>${escH(d.schema || '—')}</pre>` + (links ? `<p><b>🔗 الهيبرة:</b></p><ul>${links}</ul>` : '');
}
// كل الملفات اللي المنتج يستحقها دلوقتي (للمنتجات اللي خلصت مراحلها قبل ما الملفات تتعمل)
// ملفات النظام القديم (لو المنتج منقول): { desc, seo, final } لينكات
export const legacyFileLinks = doc => Object.fromEntries(Object.entries(doc?.journey?.data?.legacyFiles || {}).filter(([, v]) => v).map(([k, v]) => [k, /^https?:/.test(v) ? v : `https://docs.google.com/document/d/${v}/edit`]));
export function driveFilesDue(doc) {
  const out = [];
  if (isDone(doc, 'desc')) out.push(...driveFiles('desc', doc));
  if (isDone(doc, 'seo')) out.push(...driveFiles('seo', doc));
  if (isDone(doc, 'approve') || (doc?.journey && doc.status && doc.status !== 'journey')) out.push(...driveFiles('approve', doc));
  return out;
}
export function driveFiles(stepId, doc) {
  if (!doc) return [];
  const sku = doc.sku || doc.id || '', name = doc.name || '';
  const head = `<h1>${escH(sku)} — ${escH(name)}</h1>`;
  const desc = () => (doc.subtitle ? `<p><b>العنوان الفرعي:</b> ${escH(doc.subtitle)}</p>` : '') + (doc.description || '');
  if (stepId === 'desc') return [{ key: 'desc', title: `${sku} — ✍️ الوصف`, html: head + desc() }];
  if (stepId === 'seo') return [{ key: 'seo', title: `${sku} — 🔍 السيو`, html: head + seoHtml(doc) }];
  if (stepId === 'approve') return [{ key: 'final', title: `${sku} — 📋 جاهز للرفع`,
    html: head + '<h2>📝 الوصف</h2>' + desc() + '<hr>' + seoHtml(doc) }];
  return [];
}

// ─────────── الإشعارات والتذكير (السيرفر بيبعتهم من نظام إشعارات المنصة) ───────────
// المراحل اللي اتفتحت بالخطوة دي (ماكانتش مفتوحة قبلها): أصحابها بييجي لهم «جالك شغل»
export function newlyOpen(cfg, before, after, on) {
  if (!after || after.journey?.pending || after.closed || (on === 'product' && after.status !== 'journey')) return [];
  // طلب كل سطوره بدأت (زي الإضافة المباشرة): خلصان الكلمات مايبعتش «جالك شغل: التسعير»
  const due = s => s.kind !== 'pricing' || pricingDue(after);
  const was = new Set(before && !before.journey?.pending ? openSteps(cfg, before, on).map(s => s.id) : []);
  return openSteps(cfg, after, on).filter(due).filter(s => !was.has(s.id) || (stepsOf(after)[s.id]?.returned && !stepsOf(before)[s.id]?.returned));
}
// رسايل الإشعار لكل شخص: [{ to:[emails], title, body }]
export function notifyPlan(cfg, steps, doc, actor) {
  const label = [doc?.sku || doc?.code, doc?.name].filter(Boolean).join(' · ');
  return steps.map(s => {
    const ret = stepsOf(doc)[s.id]?.returned, note = ret?.note || (s.src ? doc.journey?.ownKw?.note : null);
    return { to: peopleOf(cfg, s.id).filter(e => e !== String(actor || '').toLowerCase()), title: ret?.update ? `🔄 تحديث مطلوب: ${s.name}` : ret ? `↩️ رجع لك: ${s.name}` : `📦 جالك شغل: ${s.name}`, body: label + (note ? `\n${note}` : '') };
  }).filter(x => x.to.length);
}
// اللي رجّع مرحلة بملاحظة بييجي له إشعار أول ما صاحبها يخلّصها تاني (مش لو المنصة هي اللي رجّعتها، ولا لو هو نفسه اللي خلّصها)
// المنتج اتعتمد نهائي (أو بقى جاهز/مرفوع)؟
export function approvedDoc(cfg, doc, isItem = true) {
  if (isItem && ['ready', 'live'].includes(doc.status)) return true;
  return stepsOn(cfg, isItem ? 'product' : 'request').some(s => s.kind === 'approve' && isDone(doc, s.id));
}

export function fixedPlan(cfg, before, after, stepId, actor) {
  const ret = stepsOf(before)[stepId]?.returned, s = stepById(cfg, stepId);
  const to = String(ret?.by || '').toLowerCase();
  if (!s || !ret || !to.includes('@') || to === String(actor || '').toLowerCase() || !isDone(after, stepId)) return [];
  const label = [after?.sku || after?.code, after?.name].filter(Boolean).join(' · ');
  const { byName: by = '', back } = stepsOf(after)[stepId] || {}, same = !!back && !back.changed.length;
  return [{ to: [to], title: same ? `⚠️ خلصت من غير ما يتغيّر فيها حاجة: ${s.name}` : `✅ اتعدّل اللي رجّعته: ${s.name}`, body: label + (back?.changed.length ? `
اللي اتغيّر: ${back.changed.join('، ')}` : '') + (by && !same ? `
${by} خلّص التعديل` : '') + (ret.note ? `
ملاحظتك: ${String(ret.note).slice(0, 200)}` : '') }];
}
// المراجع أو المعتمد عدّل مرحلة بنفسه من غير ترجيع ← مدير النظام بييجي له إشعار باللي اتعدّل
export function fixNotice(cfg, doc, stepId, who, values, admins) {
  const s = stepById(cfg, stepId), me = String(who?.email || '').toLowerCase();
  const to = [...new Set((admins || []).map(e => String(e || '').toLowerCase()))].filter(e => e && e !== me);
  if (!s || !to.length) return [];
  const label = [doc?.sku || doc?.code, doc?.name].filter(Boolean).join(' · ');
  const fields = s.fields.filter(f => f.key in (values || {})).map(f => f.label).filter(Boolean);
  return [{ to, title: `✏️ ${who?.name || me} عدّل «${s.name}» بنفسه`, body: label + (fields.length ? `\nاللي اتعدّل: ${fields.join('، ')}` : '') }];
}
// تذكير الواقف: لكل شخص الحاجات اللي دوره فيها بقالها أكتر من rules.staleDays يوم (0 = من غير تذكير)
export function remindPlan(cfg, requests, items, now = Date.now()) {
  const limit = +(cfg.rules?.staleDays ?? 3); if (!(limit > 0)) return [];
  const by = {};
  for (const t of myTasks(cfg, null, requests, items.filter(i => !i.journey?.pending), { all: true })) {
    const d = t.since ? Math.floor((now - Date.parse(t.since)) / 864e5) : 0;
    if (d < limit) continue;
    for (const e of peopleOf(cfg, t.step.id)) (by[e] ||= []).push({ d, text: `${t.doc.sku || t.doc.code || t.id}: ${t.step.name} (${d} يوم)` });
  }
  return Object.entries(by).map(([e, l]) => ({ to: [e], title: `⏰ عندك ${l.length} حاجة واقفة في رحلة المنتج`, body: l.sort((a, b) => b.d - a.d).slice(0, 6).map(x => x.text).join('\n') + (l.length > 6 ? `\n… و${l.length - 6} كمان` : '') }));
}

// 🩺 الفحص اليومي = ملخص الصبح للإدارة (مدير البراند ومدير القسم ومدير النظام): مين واقف عنده إيه، والجاهز اللي مااترفعش.
// بيطلع مع نفس تذكير الصبح (rules.staleDays، 0 = مقفول)، ولو مفيش حاجة واقفة ولا جاهزة مابيتبعتش.
export function digestPlan(cfg, requests, items, now = Date.now()) {
  const limit = +(cfg.rules?.staleDays ?? 3); if (!(limit > 0)) return null;
  const live = items.filter(i => !i.deleted && !i.journey?.pending);
  const by = new Map();
  for (const t of myTasks(cfg, null, requests, live, { all: true })) {
    const d = t.since ? Math.floor((now - Date.parse(t.since)) / 864e5) : 0;
    const x = by.get(t.step.id) || { step: t.step, n: 0, late: 0, oldest: 0 };
    x.n++; if (d >= limit) x.late++; x.oldest = Math.max(x.oldest, d); by.set(t.step.id, x);
  }
  const lateSteps = [...by.values()].filter(x => x.late).sort((a, b) => b.late - a.late || b.oldest - a.oldest);
  const ready = items.filter(i => !i.deleted && i.status === 'ready').length;
  const noOwner = [...by.values()].filter(x => !peopleOf(cfg, x.step.id).length);
  if (!lateSteps.length && !ready && !noOwner.length) return null;
  const inJ = live.filter(i => i.status === 'journey').length;
  const names = cfg.names || {};
  const lines = [
    ...lateSteps.map(x => `${x.step.icon || '•'} ${x.step.name}: ${x.late} واقف من ${limit} يوم أو أكتر (أقدمهم ${x.oldest} يوم)${peopleOf(cfg, x.step.id).length ? ' عند ' + peopleOf(cfg, x.step.id).map(e => names[e] || e.split('@')[0]).join('، ') : ''}`),
    ...noOwner.map(x => `⚠️ ${x.step.name}: ${x.n} مستني ومفيش حد على المرحلة`),
    ready ? `📋 ${ready} منتج جاهز للرفع ومااترفعش` : null].filter(Boolean);
  const late = lateSteps.reduce((n, x) => n + x.late, 0);
  return { title: late ? `🩺 رحلة المنتج: ${late} حاجة واقفة` : `🩺 رحلة المنتج: ${ready ? ready + ' جاهز للرفع' : 'مراحل من غير صاحب'}`, body: `في الرحلة ${inJ} منتج.\n` + lines.slice(0, 8).join('\n') };
}
// مين ياخد الملخص: مدير النظام ومدير البراند ومدير القسم (المالك مراقب، بيشوفه في لوحته)
export const digestTo = (members, brandId, moduleId = 'products') => members.filter(m => m.email && !m.isOwner && (m.isAdmin || m.brands?.[brandId]?.manager || m.brands?.[brandId]?.modules?.[moduleId] === 'manager')).map(m => String(m.email).toLowerCase());

// ─────────── 🌸 النوتات تلقائي (زي القديم) ───────────
// منتج جديد قسمه قالبه فيه أقسام النوتات (rules.requiredSections) ومالوش نوتات ← ياخد نوتات منتج تاني مستوحى من نفس العطر.
// المقارنة بكلمات الاسم + اسم الطلب من غير الكلمات العامة (cfg.notesStop بيزوّد على دول).
const NOTES_STOP = ['مجموعة', 'مجموعه', 'مستوحاة', 'مستوحاه', 'مستوحى', 'من', 'عطر', 'عطور', 'مخمرية', 'مخمريه', 'بديل', 'مل', 'de', 'the', 'eau', 'parfums', 'parfum', 'perfume', 'for', 'men', 'women'];
const noteTokens = (s, stop) => new Set(String(s || '').toLowerCase().replace(/\d+/g, ' ').split(/[^a-z\u0600-\u06FF']+/).map(w => normAr(w.replace(/^ال/, '').replace(/'/g, ''))).filter(w => w.length >= 3 && !stop.has(w)));
export function notesMatch(cfg, target, items, reqs = {}) {
  const tpl = templateFor(cfg, target.category);
  if (!tpl || !(cfg.rules?.requiredSections || []).some(l => secN(tpl, l) != null)) return null;
  const stop = new Set([...NOTES_STOP, ...(cfg.notesStop || [])].map(w => normAr(String(w).toLowerCase())));
  const tq = noteTokens(`${target.name || ''} ${target.reqName || ''}`, stop);
  let best = null, bs = 0, tie = false;
  for (const p of items) {
    const n = p.journey?.data?.fragNotes; if (!n || !(n.top || n.heart || n.base) || p.deleted) continue;
    const tp = noteTokens(`${p.name || ''} ${reqs[p.journey?.req]?.name || ''}`, stop);
    let sc = 0; for (const w of tq) if (tp.has(w)) sc++;
    if (sc > bs) { bs = sc; best = p; tie = false; }
    else if (sc && sc === bs && best && JSON.stringify(best.journey.data.fragNotes) !== JSON.stringify(n)) tie = true;
  }
  if (!best || !bs || tie) return null;
  const n = best.journey.data.fragNotes;
  return { top: n.top || '', heart: n.heart || '', base: n.base || '', from: best.sku };
}
