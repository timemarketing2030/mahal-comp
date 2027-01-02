// نسخة تلقائية من functions/src/team-work.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// «شغل كل واحد بالأرقام» في لوحة المالك (اسلام 1-1-2027): كام تصميم وكام تعديل وكام تغيير لكل واحد، من كل البراندات مع بعض.
// عدّ صافي من غير Firebase: السيرفر بيجمع السجلات (team-work-fn.js) وبيبعت للمتصفح الأرقام بس.
// «تعديل» = شغل رجع له وسلّمه تاني (فالتصميم مابيتعدّش مرتين)، و«تغيير» = حاجة غيّرها بنفسه.

// المفتاح ← الاسم في الكارت. الترتيب ده هو ترتيب العرض.
export const WORK = {
  design: 'تصميم', write: 'محتوى', shoot: 'تصوير', adpiece: 'قطعة إعلان', camp: 'كامبين', publish: 'منشور', article: 'مقال', seo: 'شغل سيو', research: 'بحث كلمات',
  product: 'منتج', step: 'خطوة منتج', pack: 'طلب اتجهز', ship: 'بوليصة', collab: 'تعاون بلوجر', talk: 'تواصل', sale: 'بيعة', task: 'مهمة', idea: 'فكرة',
  fix: 'تعديل', change: 'تغيير', review: 'مراجعة',
};
const LAST = ['fix', 'change', 'review'];
export const EVENT_TYPES = ['products', 'seo', 'stock', 'fulfillment', 'ads', 'influencers', 'series', 'salla_issue', 'aramex_ship'];

const low = e => String(e || '').trim().toLowerCase();
export const isoOf = t => { if (!t) return ''; const d = typeof t === 'string' ? new Date(t) : t.toDate ? t.toDate() : new Date(t); return Number.isNaN(+d) ? '' : d.toISOString(); };
const dayOf = t => { if (typeof t === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t)) return t; const i = isoOf(t); return i && new Date(Date.parse(i) + 3 * 36e5).toISOString().slice(0, 10); }; // يوم الرياض

// مراحل الاستوديو بالاسم اللي بيتكتب في سجل القطعة (STAGES في studio/logic.cjs) ← نوع الشغل اللي اتسلّم
const STAGE = { 'البريف والسيناريو': 'write', 'التصوير': 'shoot', 'التصميم والمونتاج': 'design', 'جاهز للنشر': 'publish', 'جاهزة للإعلانات': 'adpiece',
  'مراجعة واعتماد السيناريو': 'review', 'اعتماد السيناريو': 'review', 'اعتماد التصوير الخام': 'review', 'اعتماد التنفيذ': 'review', 'اعتماد قطعة الكامبين': 'review' };
const WROTE = /^(رفع الخطة الشهرية|رفع إضافة على الخطة|كتبت القطعة في شيت كامبين)/, CHECKED = /^(راجعت الخطة|اعتمد الخطة|رجّع الخطة)/;
const TOUCHED = /^(حفظ تعديلات في|بدّل الملف|غيّر ميعاد النشر|عدّل في الخطة|ظبط اسم المنتج)/;

// خطوات رحلة المنتج (DEFAULT_STEPS في journey.js) بنوعها، عشان شغل المصمم والكاتب على المنتجات يبان باسمه. خطوة البراند ضافها = «خطوة منتج»
const STEP = { 'الصور': 'design', 'الوصف': 'write', 'السيو': 'seo', 'منافسين وكلمات مفتاحية': 'research', 'كلمات مفتاحية للمنتج': 'research', 'مراجعة المتجر': 'review', 'مراجعة الوصف والسيو': 'review' };

const logOf = l => { if (Array.isArray(l)) return l; try { const a = JSON.parse(l || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
// سجل قطعة واحدة ← [[اسم الشخص، نوع الشغل، الوقت]]
export function pieceWork(log) {
  const out = [], back = new Set();
  for (const l of logOf(log)) {
    const t = String(l?.text || ''), put = k => out.push([l.by, k, l.at]), adv = t.split(' ← ');
    const sent = /^رجّعها لـ (.+?) — /.exec(t), undo = t.startsWith('اتراجع عن التعديل');
    if (adv.length === 2 && STAGE[adv[0]]) { const k = STAGE[adv[0]]; put(k !== 'review' && back.delete(adv[0]) ? 'fix' : k); }
    else if (sent) { back.add(sent[1]); put('review'); }
    else if (undo) { back.clear(); const i = out.findLastIndex(x => x[1] === 'review' && x[0] === l.by); if (i >= 0) out.splice(i, 1); }
    else if (WROTE.test(t)) put('write');
    else if (CHECKED.test(t)) put('review');
    else if (TOUCHED.test(t)) put('change');
  }
  return out;
}

// حركة من سجل المنصة ← [نوع الشغل، العدد] أو null. back = خطوات منتجات رجعت ولسه ماتسلّمتش (الحركات لازم تيجي بترتيب الوقت)
export function eventWork(e, back = new Set()) {
  const t = String(e.text || '');
  if (e.type === 'salla_issue') { const n = (e.result || []).filter(r => r.ok).length; return n ? ['ship', n] : null; }
  if (e.type === 'aramex_ship') return ['ship', 1];
  if (e.type === 'fulfillment') return /^جهّز التجميعة/.test(t) ? null : ['change', 1]; // التجميعات بتتعدّ بعدد طلباتها من bundles
  if (e.type === 'influencers') return [/^(سجّل تعاون|عمل كامبين)/.test(t) ? (t.startsWith('عمل') ? 'camp' : 'collab') : 'change', 1];
  if (e.type === 'series') return [/^ضاف حلقة/.test(t) ? 'write' : 'change', 1];
  if (e.type === 'seo') return [/^كتب مسودة مقال/.test(t) ? 'article' : 'seo', 1];
  if (e.type === 'products') {
    const m = /^(.+?): (خلّص|رجّع) «(.+?)»/.exec(t), key = m && `${e.brandId}|${m[1]}|${m[3]}`;
    if (m?.[2] === 'رجّع') { back.add(key); return ['review', 1]; }
    if (m) return [back.delete(key) ? 'fix' : STEP[m[3]] || 'step', 1];
    if (/: اعتمد المنتج/.test(t)) return ['review', 1];
    if (/^(سحب منتجات|استورد|نقل )/.test(t)) return null;
    return [/^(رفع على|ضاف منتج|بدأ منتج|طلب منتج)/.test(t) ? 'product' : 'change', 1];
  }
  return ['change', 1];
}

// عدّاد الفترة: people[إيميل][براند أو ''][مفتاح] = عدد
export function counter({ members = [], from, to }) {
  const people = {}, known = new Set(members.map(m => low(m.email))), inR = t => { const d = dayOf(t); return !!d && d >= from && d <= to; };
  const add = (email, brand, key, n = 1) => { const e = low(email); if (!known.has(e) || !n) return; const b = ((people[e] ||= {})[brand || ''] ||= {}); b[key] = (b[key] || 0) + n; };
  // السجلات القديمة مكتوبة بالاسم: فريق الاستوديو في البراند الأول، وبعده أعضاء المنصة. اسم على شخصين = مايتحسبش لحد
  const byName = team => {
    const M = new Map(), put = (n, e) => { const k = String(n || '').trim(); if (k) M.set(k, M.has(k) && M.get(k) !== e ? null : e); };
    for (const m of members) put(m.name, low(m.email));
    for (const [e, n] of team) if (known.has(low(e)) && n) M.set(String(n).trim(), low(e));
    return n => M.get(String(n || '').trim()) || (known.has(low(n)) ? low(n) : null);
  };
  return {
    people,
    // pieces = قطع الاستوديو، camps = الكامبينات، team = [[إيميل، اسم]]، bundles = تجميعات التجهيز، sales = { إيميل: { talk, sale } }
    brand({ id, pieces = [], camps = [], team = [], bundles = [], sales = {} }) {
      const who = byName(team);
      for (const p of pieces) {
        for (const [n, k, at] of pieceWork(p.log)) if (inR(at)) add(who(n), id, k);
        if (!p.plan && !p.campaign && inR(p.created_at)) add(p.created_by_email, id, 'idea');
      }
      for (const c of camps) if (inR(c.created_at)) add(c.by_email, id, 'camp');
      for (const b of bundles) {
        const p = b.pack || {}, ticks = Object.values(p.ticks || {}), rest = p.doneAt ? Math.max(0, (b.orders || []).length - ticks.length) : 0;
        const e = who(p.doneBy) || ((p.to || []).length === 1 ? p.to[0] : null);
        add(e, id, 'pack', ticks.filter(inR).length + (rest && inR(p.doneAt) ? rest : 0));
      }
      for (const [e, s] of Object.entries(sales)) { add(e, id, 'talk', s.talk); add(e, id, 'sale', s.sale); }
    },
    events(list) {
      const back = new Set();
      for (const e of list.slice().sort((a, b) => isoOf(a.at).localeCompare(isoOf(b.at)))) { const w = eventWork(e, back); if (w && inR(e.at)) add(e.by, e.brandId, w[0], w[1]); }
    },
    tasks(list) {
      for (const t of list) if (t.done && !t.cancelled && inR(t.doneAt)) { add(t.assignee, t.brandId, 'task'); add(t.assignee, t.brandId, 'fix', +t.reworks || 0); }
    },
  };
}

// مجموع شخص على كل البراندات (أو براند واحد) ← [[مفتاح، عدد]]: الشغل الأكتر الأول، وبعده تعديل وتغيير ومراجعة
export function workOf(person, brand = 'all', brands = null) {
  const sum = {};
  for (const [b, c] of Object.entries(person || {})) if (brand === 'all' ? !brands || !b || brands.includes(b) : b === brand) for (const [k, n] of Object.entries(c)) if (WORK[k]) sum[k] = (sum[k] || 0) + n;
  const keys = Object.keys(WORK), rank = k => (LAST.includes(k) ? 1 : 0);
  return Object.entries(sum).sort((a, b) => rank(a[0]) - rank(b[0]) || (rank(a[0]) ? 0 : b[1] - a[1]) || keys.indexOf(a[0]) - keys.indexOf(b[0]));
}
// أول max خانات، و«تصميم» و«تعديل» و«تغيير» مايقعوش منهم (دول اللي المالك سأل عنهم)
export function topWork(list, max = 6) {
  const must = list.filter(([k]) => ['design', 'fix', 'change'].includes(k));
  if (list.length <= max) return list;
  const keep = new Set([...must, ...list.filter(x => !must.includes(x)).slice(0, max - must.length)]);
  return list.filter(x => keep.has(x));
}
