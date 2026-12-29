// قواعد الوصف والسيو والعدّاد: نفس قواعد تطبيق المنتجات القديم (shortChecks_ / seoChecks_ / finalChecks_)
// بس الأرقام والأسامي إعداد لكل براند في config/journey.rules (اللي مش مكتوب بياخد القيم دي).
// نفس الملف بالظبط في functions/src/checks.js (السيرفر بيرفض «خلصت» لو فيه ⛔).
// كل تشيك بيرجّع صفوف [البند، الرسالة، تمام؟]؛ الصف اللي تمام ومعلّم info تنبيه بس.

export const RULES_DEFAULT = {
  seo: { titleMin: 30, titleMax: 60, descMin: 120, descMax: 155, urlMax: 60, tagsMin: 3, tagsMax: 10, altsMin: 3, altMax: 125, schema: true },
  // الجملة (أول الوصف): الاسم والوزن تلقائي + جملة واحدة فيها الميزة ومناسب لـ والضمان وكلمتين مفتاحيتين
  sentence: {
    min: 150, max: 160, keywords: 2, linkAllowance: 20,
    labels: { sentence: '✍️ الجملة', feature: 'الميزة', suit: 'مناسب لـ (الجملة)', guarantee: 'الضمان (الجملة)' },
    guarantees: ['ضمان الأصالة', 'ضمان الجودة', 'أصلي 100%', 'ضمان الاستبدال', 'ضمان الاسترجاع', 'ضمان الأصالة والجودة', 'ضمان الاستبدال والاسترجاع'],
  },
  // أقسام لازم تتملى لو موجودة في قالب القسم (العطور: النوتات)
  requiredSections: ['المقدمة', 'القلب', 'القاعدة'],
  // الهيبرة: أقل عدد لينكات في الوصف قبل ما السيو يخلص
  minLinks: 1,
  // المتابعة: المرحلة اللي أقدم منتج فيها واقف أكتر من كده بتتعلّم ⚠️
  staleDays: 3,
};

const isObj = x => x && typeof x === 'object' && !Array.isArray(x);
function merge(a, b) {
  const o = { ...a };
  for (const [k, v] of Object.entries(b || {})) o[k] = isObj(v) && isObj(a[k]) ? merge(a[k], v) : v;
  return o;
}
export const rulesOf = cfg => merge(RULES_DEFAULT, cfg?.rules || {});

const text = s => String(s ?? '').trim();
export const normAr = x => String(x ?? '').replace(/[ًٌٍَُِّْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ');
const hasLetters = t => /[A-Za-z\u0600-\u06FF]/.test(t);
const TRAIL = /[\s.،,؛:!؟?…-]+$/;

// الكلمات المفتاحية من مرحلة البحث: «الكلمة — ملاحظة» ← الكلمة
export const keywordsOf = list => (Array.isArray(list) ? list : String(list || '').split(/\n+/)).map(l => String(l).split('—')[0].trim()).filter(Boolean);

// النص بيذكر الحاجة دي؟ (بالظبط، أو نص كلماتها على الأقل من غير «ال/و/بال»)
export function mentions(sentence, txt) {
  const s = normAr(sentence);
  return String(txt).split(/\n+|،|,|؟|\?|\.|!|؛/).map(t => t.trim()).filter(Boolean).some(t => {
    if (s.includes(normAr(t))) return true;
    const ws = normAr(t).replace(/[^\u0600-\u06FF\w\s]/g, ' ').split(/\s+/).map(w => w.replace(/^(وال|بال|لل|ال|و)/, '')).filter(w => w.length >= 3);
    return ws.length > 0 && ws.filter(w => s.includes(w)).length >= Math.ceil(ws.length / 2);
  });
}

// الاسم + الوزن من غير ما الوزن يتكرر
const WEIGHT_IN_NAME = /[(\[]?\s*[0-9٠-٩]+(?:[.,٫][0-9٠-٩]+)?\s*(?:كيلو ?جرام|كيلو|كجم|جرامات|جرام|غرامات|غرام|جم|غم|مللي|ملي|مل|تولات|تولة|تولا|أوقيات|أوقية|اوقية|أوقيه|اوقيه|قطع|قطعة|حبات|حبة|kg|gm|gr|g|ml|oz)\s*[)\]]?/gi;
export function withWeight(name, qty) {
  name = text(name); qty = text(qty);
  if (!qty || normAr(name).includes(normAr(qty))) return name;
  const clean = name.replace(WEIGHT_IN_NAME, '').replace(/\s{2,}/g, ' ').replace(/[\s\-–—|،,]+$/, '').trim();
  return normAr(clean).includes(normAr(qty)) ? clean : (clean + ' ' + qty).trim();
}

// رقم القسم في القالب بالاسم
export const secN = (tpl, label) => (tpl || []).find(s => text(s.label) === text(label))?.n;

// ─────────── الجملة (أول الوصف) ───────────
// vals: {n: نص} من أقسام القالب · name/qty من المنتج · kws من مرحلة البحث
export function sentenceChecks(R, tpl, vals, { name, qty, keywords } = {}) {
  const S = R.sentence, L = S.labels;
  const get = l => { const n = secN(tpl, l); return n == null ? null : text(vals?.[n]); };
  let body = get(L.sentence);
  if (body == null) return null;   // القالب ده مافيهوش جملة
  const prefix = withWeight(name, qty);
  if (prefix && body.indexOf(prefix) === 0) body = body.slice(prefix.length).replace(/^[ \t]+/, '').trim();
  const sentence = body ? (prefix + (/^[،,؛:.]/.test(body) ? '' : ' ') + body).trim().replace(TRAIL, '') + '.' : '';
  const len = sentence.length;
  const fixed = prefix.length + (body && /^[،,؛:.]/.test(body) ? 0 : 1) + 1;
  const bodyLen = body.replace(TRAIL, '').trim().length;
  const lo = S.min - fixed, hi = S.max - fixed;
  const kws = keywordsOf(keywords).slice(0, 5);
  const stripAl = s => normAr(s).split(' ').map(w => w.replace(/^(وال|بال|لل|ال)/, '')).join(' ');
  const inName = k => !!prefix && (normAr(prefix).includes(normAr(k)) || stripAl(prefix).includes(stripAl(k)));
  const used = kws.filter(k => inName(k) || normAr(sentence).includes(normAr(k)));
  const need = Math.min(S.keywords, kws.length);
  const feat = get(L.feature) || '', suit = get(L.suit), guar = get(L.guarantee) || '';
  const point = (label, field, fieldName) => {
    if (!field) return [label, `⛔ اكتب ${label} في خانة «${fieldName}» الأول`, false];
    if (!body) return [label, '✍️ ' + field, false];
    return mentions(sentence, field) ? [label, '✅ ' + field, true] : [label, `⛔ ضيف ${label} «${field}» في الجملة`, false];
  };
  const rows = [
    ['الاسم والوزن', prefix ? `✅ ${prefix} (في الأول لوحدهم)` : '⚠️ لسه اسم المنتج مش موجود', !!prefix],
    ['الكلمات المفتاحية', !kws.length ? '⚠️ لسه مفيش كلمات مفتاحية من مرحلة البحث'
      : used.length >= need ? `✅ ${used.length} من ${kws.length}` : `⛔ ضيف ${need - used.length} كلمة مفتاحية كمان (استخدمت ${used.length} من ${need})`, kws.length > 0 && used.length >= need],
    point(L.feature, feat, L.feature),
  ];
  if (suit != null) rows.push(point('مناسب لـ', suit, L.suit));
  if (guar) {
    const g = point('الضمان', guar, L.guarantee);
    if (!g[2] && body && /ضمان|استبدال|استرجاع|ترجع/.test(normAr(body).replace(/ه/g, 'ة') + body)) { g[1] = '✅ الضمان موجود في الجملة'; g[2] = true; }
    rows.push(g);
  } else rows.push(['الضمان', /ضمان/.test(body) ? '✅ موجود' : '⛔ ضيف الضمان في الجملة', /ضمان/.test(body)]);
  if (!body) rows.push(budgetRow(S, prefix, feat, suit || '', guar));
  const inner = body.replace(TRAIL, '');
  const dots = (inner.replace(/[0-9٠-٩][.٫][0-9٠-٩]/g, '').match(/[.!؟?…]/g) || []).length;
  if (body) rows.push(['نقط وسط الجملة', dots ? `⛔ فيه ${dots} نقطة وسط الجملة، شيلها أو حط فاصلة (،) مكانها. لازم تبقى جملة واحدة` : '✅ جملة واحدة من غير نقط في النص', !dots]);
  const cnt = ['عدد الحروف', !body ? '✍️ لسه الجملة مااتكتبتش' : len < S.min ? `⛔ ${len} حرف، زوّد ${S.min - len} حرف` : len > S.max ? `⛔ ${len} حرف، اختصر ${len - S.max} حرف` : `✅ ${len} حرف`, !!body && len >= S.min && len <= S.max];
  if (body && prefix) cnt[1] += ` = الاسم والوزن ${prefix.length} + جملتك ${bodyLen} + مسافة ونقطة ${fixed - prefix.length}`;
  rows.push(cnt);
  if (prefix) rows.push(['حروفك', `📐 الاسم والوزن = ${prefix.length} حرف (بيتخصموا لوحدهم مع المسافة والنقطة)، فجملتك من ${lo} لـ ${hi} حرف` + (body ? `. كتبت ${bodyLen}` + (bodyLen < lo ? `، زوّد ${lo - bodyLen}` : bodyLen > hi ? `، اختصر ${bodyLen - hi}` : ' ✅') : ''), true, 'info']);
  return { sentence, prefix, len, lo, hi, bodyLen, kws: kws.map(k => ({ k, used: used.includes(k), name: inName(k) })), rows };
}

// تنبيه (مش بيوقف): الخانات اللي هتدخل الجملة هتوصل لكام حرف
function budgetRow(S, prefix, feat, suit, guar) {
  const P = prefix.length, F = feat.length, Su = suit.length, G = guar.length;
  const total = P + 1 + F + Su + G + S.linkAllowance;
  const parts = ['الاسم والوزن ' + P]; if (F) parts.push('الميزة ' + F); if (Su) parts.push('مناسب لـ ' + Su); if (G) parts.push('الضمان ' + G);
  let msg = `📐 ${parts.join(' + ')} + ربط ~${S.linkAllowance} ≈ ${total} من ${S.max} حرف`;
  if (G) {
    const room = S.max - (total - G);
    if (G > room) {
      const fit = (S.guarantees || []).filter(x => x.length <= Math.max(room, 0));
      msg += `\n⚠️ الضمان طويل (${G} حرف)، المتاح له حوالي ${Math.max(room, 0)} حرف. اختصره` + (fit.length ? '، أو اختار: ' + fit.slice(-3).reverse().map(x => `«${x}» (${x.length})`).join(' • ') : '') + '. والكلام الطويل حطه في قسم «الضمان» تحت';
    }
  } else if (F || Su) msg += `\n💡 فاضلك حوالي ${Math.max(S.max - total, 0)} حرف للضمان والكلمات المفتاحية`;
  if (total > S.max && !(G && G > S.max - (total - G))) msg += `\n⚠️ الخانات دي لوحدها هتعدّي ${S.max} حرف، اختصر الأطول فيهم`;
  return ['حساب الحروف', msg, true, 'info'];
}

// ─────────── الوصف كله ───────────
export function descChecks(R, tpl, vals, ctx = {}) {
  const sc = sentenceChecks(R, tpl, vals, ctx);
  const rows = sc ? [...sc.rows] : [];
  const req = (R.requiredSections || []).filter(l => secN(tpl, l) != null);
  if (req.length) {
    const miss = req.filter(l => !text(vals?.[secN(tpl, l)]));
    rows.push(['🌸 ' + req.join(' و'), miss.length ? `⛔ اكتب ${miss.join(' و')}` + (ctx.fragNotes ? ' (من النوتات اللي فوق)' : '') : `✅ ${req.join(' و')} مكتوبين`, !miss.length]);
  }
  return { rows, sentence: sc };
}

// ─────────── السيو ───────────
// v: { title, slug, desc, tags, alt, schema } · kws: الكلمات المفتاحية
export function seoChecks(R, v, keywords) {
  const S = R.seo, kws = keywordsOf(keywords);
  const kwIn = t => !kws.length || kws.some(k => normAr(t).includes(normAr(k)));
  const kwHint = kws.length ? ` (زي «${kws[0]}»)` : '';
  const rows = [];
  const title = text(v.title).replace(/\s+/g, ' ');
  rows.push(!hasLetters(title) ? ['عنوان الصفحة', '⛔ اكتب عنوان الصفحة', false]
    : title.length < S.titleMin ? ['عنوان الصفحة', `⛔ العنوان ${title.length} حرف بس، زوّد ${S.titleMin - title.length} (من ${S.titleMin} لـ ${S.titleMax})`, false]
    : title.length > S.titleMax ? ['عنوان الصفحة', `⛔ العنوان ${title.length} حرف، اختصر ${title.length - S.titleMax} (الحد ${S.titleMax})`, false]
    : !kwIn(title) ? ['عنوان الصفحة', '⛔ حط كلمة مفتاحية في العنوان' + kwHint, false]
    : ['عنوان الصفحة', `✅ العنوان ${title.length}/${S.titleMax} حرف وفيه كلمة مفتاحية`, true]);
  const url = text(v.slug);
  rows.push(!hasLetters(url) ? ['الرابط', '⛔ اكتب رابط الصفحة', false]
    : /\s/.test(url) ? ['الرابط', '⛔ الرابط فيه مسافات، حط - بين الكلمات (مثلاً: عود-مروكي-طبيعي)', false]
    : /_/.test(url) ? ['الرابط', '⛔ الرابط فيه _، جوجل بيفضّل - بين الكلمات', false]
    : url.length > S.urlMax ? ['الرابط', `⛔ الرابط ${url.length} حرف، اختصره لـ ${S.urlMax} (الكلمة المفتاحية بس من غير حشو)`, false]
    : ['الرابط', `✅ الرابط ${url.length}/${S.urlMax}`, true]);
  const desc = text(v.desc).replace(/\s+/g, ' ');
  rows.push(!hasLetters(desc) ? ['وصف الصفحة', '⛔ اكتب وصف الصفحة', false]
    : desc.length < S.descMin ? ['وصف الصفحة', `⛔ وصف الصفحة ${desc.length} حرف، زوّد ${S.descMin - desc.length} (من ${S.descMin} لـ ${S.descMax})`, false]
    : desc.length > S.descMax ? ['وصف الصفحة', `⛔ وصف الصفحة ${desc.length} حرف، اختصر ${desc.length - S.descMax} (من ${S.descMin} لـ ${S.descMax})`, false]
    : !kwIn(desc) ? ['وصف الصفحة', '⛔ حط كلمة مفتاحية في وصف الصفحة' + kwHint, false]
    : ['وصف الصفحة', `✅ وصف الصفحة ${desc.length} حرف وفيه كلمة مفتاحية`, true]);
  const tags = (Array.isArray(v.tags) ? v.tags : String(v.tags || '').split(/\n|،|,|#/)).map(x => text(x)).filter(hasLetters);
  rows.push(tags.length < S.tagsMin ? ['الوسوم', `⛔ ${tags.length} وسم، ضيف ${S.tagsMin - tags.length} كمان (كل وسم في سطر، من ${S.tagsMin} لـ ${S.tagsMax})`, false]
    : tags.length > S.tagsMax ? ['الوسوم', `⛔ ${tags.length} وسم، كتير. خليهم ${S.tagsMax} بالكتير (الأهم بس)`, false]
    : ['الوسوم', `✅ ${tags.length} وسوم`, true]);
  const alts = (Array.isArray(v.alt) ? v.alt : String(v.alt || '').split(/\n/)).map(x => String(x).replace(/^\s*[0-9٠-٩]+\s*[-.)]\s*/, '').trim()).filter(hasLetters);
  const longAlt = alts.filter(a => a.length > S.altMax).length;
  rows.push(longAlt ? ['Alt الصور', `⛔ ${longAlt} Alt أطول من ${S.altMax} حرف، اختصرهم (وصف قصير للصورة)`, false]
    : alts.length < S.altsMin ? ['Alt الصور', `⛔ ${alts.length} Alt بس، اكتب ${S.altsMin - alts.length} كمان (أقل حاجة ${S.altsMin} صور، كل صورة في سطر)`, false]
    : ['Alt الصور', `✅ ${alts.length} Alt للصور`, true]);
  if (S.schema) rows.push(!hasLetters(text(v.schema)) ? ['السكيما', '⛔ اكتب السكيما', false] : ['السكيما', '✅ السكيما', true]);
  return rows;
}

// ─────────── الهيبرة ───────────
// links: [{ w: الكلمة, u: الرابط }] · النص: نص الوصف من غير HTML
export function linkChecks(R, links, plain, { pending = false } = {}) {
  // pending: وصف المنتج لسه ماخلصش، فالكلمة اللي مش موجودة فيه مش غلطة صاحب الهيبرة (المرحلة بترجعله بعد الوصف)
  const ok = [], bad = [], wait = [];
  const p = normAr(plain);
  for (const l of links || []) {
    const w = text(l?.w), u = text(l?.u);
    if (!w && !u) continue;
    if (!/^https?:\/\/\S+$/.test(u)) bad.push(`اللينك بتاع «${w.slice(0, 40)}» مش صح (لازم يبدأ بـ https://)`);
    else if (!w) bad.push('اكتب الكلمة اللي هيتحط عليها اللينك');
    else if (!p.includes(normAr(w))) (pending ? wait : bad).push(`مش لاقي «${w.slice(0, 40)}» في وصف المنتج (الوصف الطويل بتاع مرحلة الوصف، مش «وصف الصفحة»). اللينك بيتحط على كلمة مكتوبة فيه بنفس الحروف`);
    else ok.push(l);
  }
  const rows = bad.map(b => ['الهيبرة', '⛔ ' + b, false]);
  if (pending && (wait.length || ok.length < (R.minLinks || 0))) {
    rows.push(['الهيبرة', '⏳ وصف المنتج لسه ماخلصش، فالهيبرة مش هتوقفك دلوقتي' + (wait.length ? ` («${wait.length === 1 ? text(links.find(l => !ok.includes(l) && text(l?.w))?.w).slice(0, 40) : wait.length + ' كلمات'}» لسه مش في الوصف)` : '') + '. أول ما الوصف يخلص المرحلة هترجعلك تحط اللينكات على كلماته', true, 'info']);
    return rows;
  }
  rows.push(ok.length < (R.minLinks || 0) ? ['الهيبرة', R.minLinks > 1 ? `⛔ لازم ${R.minLinks} لينكات على الأقل في الوصف (حط كلمة من الوصف ولينكها)` : '⛔ لسه الوصف مااتهيبرش (مفيش ولا لينك). حط كلمة من الوصف ولينكها', false]
    : ['الهيبرة', `✅ ${ok.length} لينك في الوصف`, true]);
  return rows;
}

// يحط اللينكات على أول ظهور للكلمة في نص الـ HTML (برا أي وسم ومش جوه لينك تاني)
const escA = s => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escT = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// لو الكلمة مش مكتوبة بنفس الحروف بالظبط (أ/ا، ة/ه، ى/ي، تشكيل، مسافات) بندوّر عليها زي ما linkChecks بيقارن
const looseRe = w => new RegExp([...normAr(w)].map(c => c === ' ' ? '\\s+' : (c === 'ا' ? '[اأإآ]' : c === 'ه' ? '[هة]' : c === 'ي' ? '[يى]' : c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) + '[\u064B-\u0652\u0640]*').join(''));
export function linkify(html, links, style = '') {
  let out = String(html || '');
  for (const l of links || []) {
    const w = text(l?.w), u = text(l?.u);
    if (!w || !/^https?:\/\/\S+$/.test(u)) continue;
    const needle = escT(w), loose = looseRe(needle);
    const parts = out.split(/(<[^>]+>)/);
    // مش جوه لينك تاني ولا جوه عنوان (اسم المنتج وعناوين الأقسام مابيتهيبروش)
    let inA = false, inH = false, done = false;
    for (let i = 0; i < parts.length && !done; i++) {
      const p = parts[i];
      if (p.startsWith('<')) { if (/^<a[\s>]/i.test(p)) inA = true; else if (/^<\/a>/i.test(p)) inA = false; else if (/^<h[1-6][\s>]/i.test(p)) inH = true; else if (/^<\/h[1-6]>/i.test(p)) inH = false; continue; }
      if (inA || inH) continue;
      const at0 = p.indexOf(needle), m = at0 < 0 ? p.match(loose) : null, at = m ? m.index : at0, hit = m ? m[0] : needle;
      if (at >= 0) { parts[i] = p.slice(0, at) + `<a href="${escA(u)}"${style ? ` style="${escA(style)}"` : ''}>${hit}</a>` + p.slice(at + hit.length); done = true; }
    }
    out = parts.join('');
  }
  return out;
}
export const plainOf = html => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

// قايمة القواعد بالكلام (بتظهر للفريق في فورم المرحلة)
export function rulesText(R, kind) {
  const S = R.seo, W = R.sentence;
  if (kind === 'seo') return [
    `عنوان الصفحة: من ${S.titleMin} لـ ${S.titleMax} حرف وفيه كلمة مفتاحية`,
    `الرابط: من غير مسافات ولا _، حط - بين الكلمات، ${S.urlMax} حرف بالكتير`,
    `وصف الصفحة: من ${S.descMin} لـ ${S.descMax} حرف وفيه كلمة مفتاحية`,
    `الوسوم: كل وسم في سطر، من ${S.tagsMin} لـ ${S.tagsMax}`,
    `Alt الصور: كل صورة في سطر، أقل حاجة ${S.altsMin}، وكل واحد ${S.altMax} حرف بالكتير`,
    S.schema ? 'السكيما: لازم تتكتب' : null,
    R.minLinks ? `الهيبرة: ${R.minLinks} لينك على الأقل على كلمة من الوصف` : null,
  ].filter(Boolean);
  if (kind === 'desc') return [
    `${W.labels.sentence}: جملة واحدة من ${W.min} لـ ${W.max} حرف. الاسم والوزن بيتحطوا في أولها لوحدهم، والنقطة في الآخر لوحدها`,
    `فيها ${W.labels.feature} و«مناسب لـ» والضمان، و${W.keywords} كلمة مفتاحية على الأقل (اللي في اسم المنتج بتتحسب)`,
    'من غير نقط وسط الجملة (استخدم الفاصلة)، ومن غير إيموجي',
    (R.requiredSections || []).length ? `لو القسم فيه ${R.requiredSections.join(' و')} لازم يتكتبوا` : null,
  ].filter(Boolean);
  return [];
}
