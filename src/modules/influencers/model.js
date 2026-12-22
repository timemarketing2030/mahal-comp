// البلوجرز والمؤثرين: الحسابات اللي مالهاش دعوة بالشاشة (بتتنادى من المتصفح ومن السيرفر).
// النسخة دي هي نفسها functions/src/influencers-model.js حرف بحرف (الاختبار بيتأكد)، فأي تعديل يتعمل في الاتنين.
//
// البيانات: brands/<b>/m/influencers/
//   people/<id>   البلوجر: { name, platforms: { instagram: { user, followers }, … }, niche, city, country,
//                  contactVia, contact (جوال/واتساب للتواصل الشغل), agent, region, engagement (%), videos: [فيديو] (عينات من محتواه), rates: { story, reel, snap, post, visit }, status, verify, tags, notes, deleted }
//   collabs/<id>  التعاون: { personId, personName, title, type, stage, platform, deliverables, products: [{ sku, name, qty, cost }],
//                  fee, shipCost, couponCode, commissionPct, dueDate, publishedAt, contentUrl (قديم), videos: [فيديو],
//                  results: { views, likes, comments, clicks, orders, revenue }, paid, paidAt, rating, review, notes, deleted }
//   فيديو = { url, platform, views, likes, comments, shares, saves (مكتوبة بالإيد، بتغلب), auto: { …نفس الأرقام من السحب, fetchedAt, error } }
//   campaigns/<id> الكامبين (تعميد كذا بلوجر مرة واحدة): { name, brandId, date, time, delivery: visit|ship, place, products: [{ sku, name, qty, cost }],
//                  script: { mode: script|free, text }, pay: { kind: product|cash|both, amount }, deliverables, notes, closed, deleted }
//                  scripts: جدول السكريبتات (لو script.mode = script): { by: self|writer, writer, writerName, status (SCRIPT_STATUS), due, note, ref,
//                           rows: { <personId>: { text, ref } }, reviewNote, requestedBy, taskId }. الكاتب بيكتب من مهمته (دالة influencerScripts)، والمدير بيراجع ويعتمد
//                  terms: { <personId>: { delivery, mode, kind, amount } } شروط كل بلوجر (termsFor)؛ delivery/script.mode/pay فوق = القيم القديمة/الافتراضية
//                  كل بلوجر فيه = تعاون لوحده (collab.campaignId) بياخد من الكامبين: البراند والميعاد والمنتجات والسكريبت والمقابل
//   التعاون كمان: brandId (البراند اللي التعاون ليه، من غيره = البراند الأساسي للقسم)، campaignId, campaignName, delivery, visitAt, script, payKind
//   stats/coupons السيرفر بيكتبها: { codes: { <CODE>: { orders, revenue, first, last } }, at }

export const PLATFORMS = {
  instagram: { label: 'إنستجرام', icon: '📸', url: u => `https://instagram.com/${u}` },
  tiktok: { label: 'تيك توك', icon: '🎵', url: u => `https://tiktok.com/@${u}` },
  snapchat: { label: 'سناب شات', icon: '👻', url: u => `https://snapchat.com/add/${u}` },
  youtube: { label: 'يوتيوب', icon: '▶️', url: u => `https://youtube.com/@${u}` },
  x: { label: 'إكس', icon: '✖️', url: u => `https://x.com/${u}` },
};

// حالة البلوجر نفسه (في الدليل)
// التحقق من الحساب (إن الحساب حقيقي والمتابعين مش وهميين)
export const VERIFY = { pending: 'مستني التحقق', ok: 'اتحقق', fake: 'متابعين وهميين / مرفوض' };

export const PERSON_STATUS = {
  candidate: 'مرشح', contacted: 'اتكلمنا معاه', active: 'بنتعامل معاه', paused: 'موقوف مؤقتًا', excluded: 'مستبعد',
};

// مراحل التعاون بالترتيب
export const STAGES = [
  ['idea', 'فكرة / ترشيح'], ['contacted', 'اتواصلنا'], ['negotiating', 'بنتفاوض'], ['agreed', 'اتفقنا'],
  ['shipped', 'المنتج اتبعت'], ['waiting', 'مستني النشر'], ['published', 'اتنشر'], ['done', 'خلص واتقيّم'], ['cancelled', 'اتلغى'],
];
export const STAGE_LABEL = Object.fromEntries(STAGES);
const OPEN_DUE = ['agreed', 'shipped', 'waiting']; // مراحل لو ميعاد النشر فات فيها يبقى متأخر
const LIVE = ['agreed', 'shipped', 'waiting', 'published', 'done']; // اتفقنا فعلًا (بيتحسب في الصرف)

export const COLLAB_TYPES = { paid: 'مدفوع', gift: 'هدية منتج', barter: 'تبادل / بدون مقابل', affiliate: 'عمولة على المبيعات' };
export const RATE_KINDS = { story: 'ستوري', reel: 'ريل / فيديو', snap: 'سناب', post: 'بوست', visit: 'زيارة / تغطية' };

// الكامبين: طريقة الاستلام، والسكريبت، والمقابل
export const DELIVERY = { visit: 'تغطية (حضور)', ship: 'إرسال للبيت' };
export const SCRIPT = { script: 'سكريبت', free: 'ارتجال' };
export const PAY = { product: 'منتج بس', cash: 'مبلغ بس', both: 'منتج + مبلغ' };

export const n = v => { const x = parseFloat(String(v ?? '').replace(/,/g, '')); return isFinite(x) ? x : 0; };
export const code = c => String(c || '').trim().toUpperCase();

// أكبر عدد متابعين على أي منصة، والإجمالي
export function followers(p) {
  const list = Object.values(p?.platforms || {}).map(x => n(x?.followers));
  return { max: list.length ? Math.max(...list) : 0, total: list.reduce((s, v) => s + v, 0) };
}

// تصنيف الحجم (المتعارف عليه في السوق) حسب أكبر منصة
export function tierOf(p) {
  const f = followers(p).max;
  if (!f) return null;
  if (f < 10e3) return { id: 'nano', label: 'نانو' };
  if (f < 100e3) return { id: 'micro', label: 'مايكرو' };
  if (f < 1e6) return { id: 'macro', label: 'ماكرو' };
  return { id: 'mega', label: 'ميجا' };
}

export const productsCost = c => (c?.products || []).reduce((s, x) => s + n(x.cost) * (n(x.qty) || 1), 0);

// نتايج الكود: من الطلبات تلقائي (stats/coupons)، ولو اتكتبت بالإيد بتغلب
export function couponResult(c, stats) {
  const auto = c?.couponCode ? stats?.codes?.[code(c.couponCode)] : null;
  const r = c?.results || {};
  const manualOrders = r.orders !== '' && r.orders != null, manualRev = r.revenue !== '' && r.revenue != null;
  return {
    orders: manualOrders ? n(r.orders) : n(auto?.orders),
    revenue: manualRev ? n(r.revenue) : n(auto?.revenue),
    source: manualOrders || manualRev ? 'manual' : auto ? 'orders' : null,
  };
}

// التكلفة الكاملة للتعاون: الأجر + تكلفة المنتجات + الشحن + العمولة على مبيعات الكود
export function collabCost(c, stats) {
  if (!c || c.deleted || c.stage === 'cancelled') return 0;
  const commission = n(c.commissionPct) ? couponResult(c, stats).revenue * n(c.commissionPct) / 100 : 0;
  return round(n(c.fee) + productsCost(c) + n(c.shipCost) + commission);
}

export function roi(c, stats) {
  const cost = collabCost(c, stats), rev = couponResult(c, stats).revenue;
  return cost > 0 && rev > 0 ? round(rev / cost, 2) : null;
}

const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

// متأخر = اتفقنا وميعاد النشر فات ولسه مااتنشرش
export const isOverdue = (c, today) => !c.deleted && OPEN_DUE.includes(c.stage) && !!c.dueDate && c.dueDate < today;

// الشهر اللي التعاون بيتحسب عليه: يوم الدفع، ولو لسه مااتدفعش ميعاد النشر
export const monthOf = c => (c.paidAt || c.dueDate || c.publishedAt || '').slice(0, 7);

// ملخص بلوجر من تعاوناته
export function personSummary(personId, collabs, stats) {
  const mine = collabs.filter(c => c.personId === personId && !c.deleted && LIVE.includes(c.stage));
  const rated = mine.filter(c => n(c.rating) > 0);
  const cost = mine.reduce((s, c) => s + collabCost(c, stats), 0);
  const revenue = mine.reduce((s, c) => s + couponResult(c, stats).revenue, 0);
  return {
    count: mine.length, cost: round(cost), revenue: round(revenue), roi: cost > 0 && revenue > 0 ? round(revenue / cost, 2) : null,
    rating: rated.length ? round(rated.reduce((s, c) => s + n(c.rating), 0) / rated.length, 1) : null,
    last: mine.map(c => c.publishedAt || c.dueDate || '').sort().pop() || null,
  };
}

// لوحة الشهر
export function dashboard(people, collabs, stats, { ym, today }) {
  const live = collabs.filter(c => !c.deleted);
  const month = live.filter(c => LIVE.includes(c.stage) && monthOf(c) === ym);
  const byStage = Object.fromEntries(STAGES.map(([k]) => [k, 0]));
  for (const c of live) byStage[c.stage] = (byStage[c.stage] || 0) + 1;
  const spend = month.reduce((s, c) => s + collabCost(c, stats), 0);
  const revenue = month.reduce((s, c) => s + couponResult(c, stats).revenue, 0);
  const unpaid = live.filter(c => LIVE.includes(c.stage) && !c.paid && (n(c.fee) > 0 || n(c.commissionPct) > 0));
  const top = people.filter(p => !p.deleted).map(p => ({ p, s: personSummary(p.id, live, stats) }))
    .filter(x => x.s.roi != null).sort((a, b) => b.s.roi - a.s.roi).slice(0, 5);
  return {
    spend: round(spend), revenue: round(revenue), roi: spend > 0 && revenue > 0 ? round(revenue / spend, 2) : null,
    published: month.filter(c => ['published', 'done'].includes(c.stage)).length, count: month.length,
    byStage, overdue: live.filter(c => isOverdue(c, today)).sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    unpaid, unpaidTotal: round(unpaid.reduce((s, c) => s + collabCost(c, stats), 0)), top,
    people: people.filter(p => !p.deleted).length, activePeople: people.filter(p => !p.deleted && p.status === 'active').length,
  };
}

// إحصائيات أكواد الخصم من الطلبات الموحّدة (order.coupons). الملغي والمرتجع مابيتحسبش.
const NOT_SALE = ['pending_payment', 'cancelled', 'failed', 'refunded'];
export function couponStatsFrom(orders, codes) {
  const want = new Set((codes || []).map(code).filter(Boolean));
  const out = {};
  for (const o of orders) {
    if (NOT_SALE.includes(o.status)) continue;
    for (const c of new Set((o.coupons || []).map(code))) {
      if (want.size && !want.has(c)) continue;
      const x = out[c] ||= { orders: 0, revenue: 0, first: null, last: null };
      x.orders++; x.revenue = round(x.revenue + n(o.total));
      const at = (o.createdAt || '').slice(0, 10);
      if (at && (!x.first || at < x.first)) x.first = at;
      if (at && (!x.last || at > x.last)) x.last = at;
    }
  }
  return out;
}

// التعاون المدفوع بيتحوّل لمصروف «تسويق» في الحسابات (id ثابت، فالتعديل بيكتب فوقه والإلغاء بيمسحه)
export function expenseFor(c, stats) {
  const amount = collabCost(c, stats);
  const keep = c && !c.deleted && c.paid && c.stage !== 'cancelled' && amount > 0;
  return {
    id: 'inf_' + c.id,
    data: keep
      ? { date: (c.paidAt || c.dueDate || '').slice(0, 10), amount, category: 'marketing', note: `بلوجر: ${c.personName || ''}${c.title ? ' — ' + c.title : ''}`.trim(), recurring: null, until: null, deleted: false, source: 'influencers', collabId: c.id }
      : { deleted: true, source: 'influencers', collabId: c?.id || null },
  };
}

// صفوف الباك أب (تاب لكل نوع في شيت «باك أب - <البراند>»)
export function backupTabs(people, collabs, stats) {
  const plat = (p, k) => p.platforms?.[k]?.user ? `${p.platforms[k].user} (${n(p.platforms[k].followers)})` : '';
  const P = people.filter(p => !p.deleted);
  const C = collabs.filter(c => !c.deleted);
  return [
    {
      tab: 'البلوجرز',
      header: ['المعرّف', 'الاسم', 'الحالة', 'التحقق', 'الحجم', ...Object.values(PLATFORMS).map(x => x.label), 'المجال', 'المدينة', 'المنطقة', 'الدولة', 'التفاعل %', 'وسيط المشاهدات', 'القوة', 'التواصل عن طريق', 'التواصل', 'الوكيل',
        ...Object.values(RATE_KINDS).map(l => 'سعر ' + l), 'وسوم', 'عدد التعاونات', 'إجمالي التكلفة', 'مبيعات الأكواد', 'التقييم', 'ملاحظات'],
      rows: P.map(p => { const s = personSummary(p.id, C, stats); return [p.id, p.name || '', PERSON_STATUS[p.status] || p.status || '', VERIFY[p.verify] || '', tierOf(p)?.label || '',
        ...Object.keys(PLATFORMS).map(k => plat(p, k)), p.niche || '', p.city || '', regionOf(p), p.country || '', engagementOf(p, C) ?? '', strengthOf(p, C).medianViews ?? '', strengthOf(p, C).level?.label || '', p.contactVia || '', p.contact || '', p.agent || '',
        ...Object.keys(RATE_KINDS).map(k => p.rates?.[k] ?? ''), (p.tags || []).join('، '), s.count, s.cost, s.revenue, s.rating ?? '', p.notes || '']; }),
    },
    {
      tab: 'التعاونات',
      header: ['المعرّف', 'البلوجر', 'العنوان', 'النوع', 'المرحلة', 'المنصة', 'المطلوب', 'المنتجات', 'الأجر', 'تكلفة المنتجات', 'الشحن', 'العمولة %', 'التكلفة الكاملة',
        'كود الخصم', 'طلبات الكود', 'مبيعات الكود', 'العائد', 'ميعاد النشر', 'اتنشر يوم', 'لينكات الفيديوهات', 'مشاهدات', 'لايكات', 'تعليقات', 'اتدفع', 'يوم الدفع', 'التقييم', 'ملاحظات'],
      rows: C.map(c => { const r = couponResult(c, stats); return [c.id, c.personName || '', c.title || '', COLLAB_TYPES[c.type] || c.type || '', STAGE_LABEL[c.stage] || c.stage || '',
        PLATFORMS[c.platform]?.label || c.platform || '', c.deliverables || '', (c.products || []).map(x => `${x.name || x.sku} × ${n(x.qty) || 1}`).join('، '),
        n(c.fee), productsCost(c), n(c.shipCost), n(c.commissionPct), collabCost(c, stats), c.couponCode || '', r.orders, r.revenue, roi(c, stats) ?? '',
        c.dueDate || '', c.publishedAt || '', videosOf(c).map(v => v.url).join(' '), collabMetrics(c).views ?? '', collabMetrics(c).likes ?? '', collabMetrics(c).comments ?? '',
        c.paid ? 'آه' : 'لأ', c.paidAt || '', n(c.rating) || '', c.notes || '']; }),
    },
  ];
}

// ─────────── الاستيراد من شيت (نسخ ولصق من إكسل/جوجل شيت، أو CSV) ───────────
// بيتعرّف على العناوين بالعربي والإنجليزي، ويطلع بلوجرز جاهزين للحفظ. التكرار بيتعرف بيوزر المنصة أو الجوال.
const COLS = [
  ['name', /^(الاسم|اسم|name)/i], ['phone', /(جوال|موبايل|واتس|هاتف|رقم|phone|mobile|whats)/i], ['city', /(مدينة|المدينة|city)/i],
  ['country', /(دولة|البلد|country)/i], ['followers', /(متابع|followers)/i], ['verify', /(تحقق|verif)/i], ['notes', /(ملاحظ|notes?)/i],
  ['niche', /(مجال|niche|category)/i], ['agent', /(وكيل|agent|manager)/i],
  ['tiktok', /(تيك|tiktok)/i], ['instagram', /(انست|إنست|insta)/i], ['snapchat', /(سناب|snap)/i], ['youtube', /(يوتيوب|youtube)/i], ['x', /(تويتر|إكس|^x$|twitter)/i],
  ['link', /(رابط|لينك|link|url)/i],
];
function splitRows(text) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').filter(l => l.trim());
  const tab = lines.some(l => l.includes('\t'));
  const cells = l => {
    if (tab) return l.split('\t');
    const out = []; let cur = '', q = false;
    for (let i = 0; i < l.length; i++) { const ch = l[i]; if (ch === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (ch === ',' && !q) { out.push(cur); cur = ''; } else cur += ch; }
    return out.push(cur), out;
  };
  return lines.map(l => cells(l).map(c => c.trim()));
}
export const handleOf = v => { const s = String(v || '').trim().replace(/\\_/g, '_'); const m = s.match(/(?:tiktok\.com\/@|instagram\.com\/|snapchat\.com\/add\/|youtube\.com\/@|x\.com\/|twitter\.com\/)([\w.\-]+)/i); return (m ? m[1] : s.replace(/^@/, '')).replace(/[/?#].*$/, '') || ''; };
const platFromLink = l => /tiktok/i.test(l) ? 'tiktok' : /instagram/i.test(l) ? 'instagram' : /snapchat/i.test(l) ? 'snapchat' : /youtu/i.test(l) ? 'youtube' : /(x|twitter)\.com/i.test(l) ? 'x' : null;
export const phoneKey = v => String(v || '').replace(/\D/g, '').replace(/^(00)?966/, '').replace(/^0+/, '');

export function parseImport(text, existing = []) {
  const rows = splitRows(text);
  const hi = rows.findIndex(r => r.filter(c => COLS.some(([, re]) => re.test(c))).length >= 2);
  if (hi < 0) return { people: [], skipped: 0, dupes: 0, error: 'مالقيتش صف العناوين (لازم يكون فيه مثلًا «الاسم» و«حساب تيك توك» أو «الجوال»).' };
  const map = rows[hi].map(c => COLS.find(([, re]) => re.test(c))?.[0] || null);
  // أول عمود يطابق بس (عشان «رقم الجوال» مايتلخبطش مع «م»)
  const seen = new Set(); map.forEach((k, i) => { if (k && seen.has(k)) map[i] = null; else if (k) seen.add(k); });
  const keys = new Set();
  for (const p of existing) { for (const [k, x] of Object.entries(p.platforms || {})) if (x?.user) keys.add(k + ':' + x.user.toLowerCase()); if (p.contact) keys.add('tel:' + phoneKey(p.contact)); }
  const people = []; let skipped = 0, dupes = 0;
  for (const r of rows.slice(hi + 1)) {
    const v = Object.fromEntries(map.map((k, i) => [k, r[i]]).filter(([k, x]) => k && x));
    if (!v.name && !v.tiktok && !v.instagram && !v.snapchat) { skipped++; continue; }
    const platforms = {};
    for (const k of Object.keys(PLATFORMS)) if (v[k]) platforms[k] = { user: handleOf(v[k]), followers: n(v.followers) || null };
    if (v.link) { const k = platFromLink(v.link); if (k && !platforms[k]) platforms[k] = { user: handleOf(v.link), followers: n(v.followers) || null }; }
    const phone = phoneKey(v.phone) ? String(v.phone).trim() : '';
    const ks = [...Object.entries(platforms).map(([k, x]) => k + ':' + x.user.toLowerCase()), ...(phone ? ['tel:' + phoneKey(phone)] : [])];
    if (ks.some(k => keys.has(k))) { dupes++; continue; }
    ks.forEach(k => keys.add(k));
    const vr = String(v.verify || '');
    people.push({
      name: v.name || Object.values(platforms)[0]?.user || '', platforms, city: /غير محدد/.test(v.city || '') ? '' : (v.city || ''), country: v.country || '',
      niche: v.niche || '', agent: v.agent || '', contact: phone, contactVia: phone ? 'whatsapp' : '', rates: {},
      status: 'candidate', verify: /رفض|وهمي|fake/i.test(vr) ? 'fake' : /^(تم|اتحقق|متحقق|verified|ok)/i.test(vr) ? 'ok' : 'pending',
      tags: [], notes: /غير مذكور/.test(v.notes || '') ? '' : (v.notes || ''), deleted: false,
    });
  }
  return { people, skipped, dupes, error: null };
}

// ─────────── المنطقة والتفاعل والنجاح معانا ───────────
// المنطقة من المدينة (السعودية)، ولو البلوجر ليه region مكتوبة بإيده بتغلب
const REGION_CITIES = {
  'القصيم': ['عنيزة', 'بريدة', 'الرس', 'البكيرية', 'المذنب', 'البدائع', 'رياض الخبراء', 'الأسياح', 'القصيم'],
  'الرياض': ['الرياض', 'الخرج', 'الدوادمي', 'المجمعة', 'الزلفي', 'شقراء', 'وادي الدواسر', 'الدرعية', 'عفيف', 'القويعية'],
  'مكة المكرمة': ['مكة', 'جدة', 'الطائف', 'رابغ', 'القنفذة', 'الليث'],
  'المدينة المنورة': ['المدينة', 'ينبع', 'العلا', 'بدر', 'خيبر'],
  'الشرقية': ['الدمام', 'الخبر', 'الظهران', 'الأحساء', 'الاحساء', 'الهفوف', 'الجبيل', 'القطيف', 'حفر الباطن', 'الخفجي', 'الشرقية'],
  'حائل': ['حائل'], 'تبوك': ['تبوك'], 'الجوف': ['الجوف', 'سكاكا', 'القريات'], 'الحدود الشمالية': ['عرعر', 'رفحاء', 'طريف'],
  'عسير': ['أبها', 'ابها', 'خميس مشيط', 'بيشة', 'النماص'], 'جازان': ['جازان', 'جيزان', 'صبيا', 'أبو عريش'], 'نجران': ['نجران', 'شرورة'], 'الباحة': ['الباحة'],
};
export const REGIONS = Object.keys(REGION_CITIES);
export function regionOf(p) {
  if (p?.region) return p.region;
  const c = String(p?.city || '');
  return REGIONS.find(r => REGION_CITIES[r].some(x => c.includes(x))) || '';
}

const LIVE_STAGES = ['agreed', 'shipped', 'waiting', 'published', 'done'];
const mineOf = (personId, collabs) => collabs.filter(c => c.personId === personId && !c.deleted && LIVE_STAGES.includes(c.stage));

// ─────────── الفيديوهات وأرقامها ───────────
export const VIDEO_KEYS = ['views', 'likes', 'comments', 'shares', 'saves'];
export const VIDEO_LABELS = { views: 'مشاهدات', likes: 'لايكات', comments: 'تعليقات', shares: 'مشاركات', saves: 'حفظ' };
const has = v => v !== '' && v != null;
// رقم في فيديو: المكتوب بالإيد بيغلب السحب التلقائي
export const vval = (v, k) => has(v?.[k]) ? n(v[k]) : has(v?.auto?.[k]) ? n(v.auto[k]) : null;
// فيديوهات التعاون (اللينك القديم contentUrl بيتعامل كفيديو)
export const videosOf = c => (c?.videos?.length ? c.videos : c?.contentUrl ? [{ url: c.contentUrl }] : []).filter(v => v?.url);
const rateOf = v => { const views = vval(v, 'views'); if (!views) return null; return ['likes', 'comments', 'shares', 'saves'].reduce((s, k) => s + (vval(v, k) || 0), 0) / views * 100; };

// أرقام التعاون: مجموع فيديوهاته، والمكتوب بالإيد في results بيغلب
export function collabMetrics(c) {
  const vs = videosOf(c), r = c?.results || {}, out = { videos: vs.length };
  for (const k of VIDEO_KEYS) {
    const sum = vs.reduce((s, v) => s + (vval(v, k) || 0), 0), any = vs.some(v => vval(v, k) != null);
    out[k] = has(r[k]) ? n(r[k]) : any ? sum : null;
  }
  return out;
}

// كل فيديوهات البلوجر: عيناته + فيديوهات تعاوناته معانا
export function allVideos(p, collabs) {
  return [...(p?.videos || []).filter(v => v?.url).map(v => ({ ...v, source: 'sample' })),
    ...mineOf(p?.id, collabs || []).flatMap(c => videosOf(c).map(v => ({ ...v, source: 'collab', collabId: c.id })))];
}

// نسبة التفاعل %: (لايكات + تعليقات + مشاركات + حفظ) ÷ مشاهدات، متوسط فيديوهاته. لو مفيش، نتايج التعاونات المكتوبة، وبعدين الرقم اللي في ملفه
export function engagementOf(p, collabs) {
  const rates = allVideos(p, collabs).map(rateOf).filter(x => x != null);
  if (rates.length) return round(rates.reduce((s, x) => s + x, 0) / rates.length, 1);
  const rs = mineOf(p.id, collabs).map(c => c.results || {}).filter(r => n(r.views) > 0);
  if (rs.length) return round(rs.reduce((s, r) => s + (n(r.likes) + n(r.comments)) / n(r.views) * 100, 0) / rs.length, 1);
  if (n(p.engagement)) return n(p.engagement);
  // من أرقام الحساب: متوسط لايكات الفيديو ÷ المتابعين
  const a = profileAvg(p);
  return a ? round(a.avgLikes / a.followers * 100, 1) : null;
}
// متوسط لايكات الفيديو من صفحة الحساب (تيك توك)، على أكبر منصة فيها الرقم ده
export function profileAvg(p) {
  const xs = Object.values(p?.platforms || {}).filter(x => n(x?.avgLikes) > 0 && n(x?.followers) > 0).sort((a, b) => n(b.followers) - n(a.followers));
  return xs[0] ? { avgLikes: n(xs[0].avgLikes), followers: n(xs[0].followers), videos: n(xs[0].videos) || null } : null;
}

// قوة البلوجر من فيديوهاته: متوسط ووسيط المشاهدات، التفاعل، والمشاهدات ÷ المتابعين
export function strengthOf(p, collabs) {
  const views = allVideos(p, collabs).map(v => vval(v, 'views')).filter(x => x != null).sort((a, b) => a - b);
  const eng = engagementOf(p, collabs), f = followers(p).max;
  if (!views.length) {
    // مفيش فيديوهات متسجلة: نحكم من أرقام الحساب (متوسط اللايكات للفيديو)
    const a = profileAvg(p);
    if (!a) return { videos: 0, avgViews: null, medianViews: null, avgLikes: null, engagement: eng, reach: null, level: null };
    const pts = (a.avgLikes >= 5e3 ? 3 : a.avgLikes >= 800 ? 2 : a.avgLikes >= 150 ? 1 : 0) + ((eng ?? 0) >= 8 ? 2 : (eng ?? 0) >= 4 ? 1 : 0);
    return { videos: 0, avgViews: null, medianViews: null, avgLikes: a.avgLikes, engagement: eng, reach: null, fromProfile: true,
      level: pts >= 4 ? { id: 'strong', label: 'قوي' } : pts >= 2 ? { id: 'mid', label: 'متوسط' } : { id: 'weak', label: 'ضعيف' } };
  }
  const avg = views.reduce((s, x) => s + x, 0) / views.length;
  const med = views.length % 2 ? views[(views.length - 1) / 2] : (views[views.length / 2 - 1] + views[views.length / 2]) / 2;
  const reach = f ? round(med / f * 100, 1) : null; // كام % من متابعينه بيشوفوا الفيديو
  // المستوى: الوسيط (مش المتوسط عشان فيديو واحد ضارب مايخدعش) + التفاعل
  const pts = (med >= 100e3 ? 3 : med >= 20e3 ? 2 : med >= 3e3 ? 1 : 0) + ((eng ?? 0) >= 8 ? 2 : (eng ?? 0) >= 4 ? 1 : 0) + ((reach ?? 0) >= 30 ? 1 : 0);
  const level = pts >= 4 ? { id: 'strong', label: 'قوي' } : pts >= 2 ? { id: 'mid', label: 'متوسط' } : { id: 'weak', label: 'ضعيف' };
  return { videos: views.length, avgViews: Math.round(avg), medianViews: Math.round(med), avgLikes: profileAvg(p)?.avgLikes ?? null, engagement: eng, reach, level };
}

// النجاح معانا: من التقييم والعائد
export function successOf(s) {
  if (!s?.count) return null;
  if ((s.rating ?? 0) >= 4.5 || (s.roi ?? 0) >= 2) return { id: 'great', label: 'ممتاز معانا' };
  if ((s.rating ?? 0) >= 3.5 || (s.roi ?? 0) >= 1) return { id: 'good', label: 'كويس' };
  return { id: 'weak', label: 'ضعيف' };
}

// المنتجات اللي روّج لها (من تعاوناته اللي اتفقنا عليها)
export function promoted(personId, collabs, stats) {
  const out = [];
  for (const c of mineOf(personId, collabs)) for (const x of c.products || []) {
    if (!x.sku && !x.name) continue;
    out.push({ sku: x.sku || '', name: x.name || x.sku, date: c.publishedAt || c.dueDate || '', collabId: c.id, stage: c.stage, rating: n(c.rating) || null, revenue: couponResult(c, stats).revenue });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
const sameProduct = (a, b) => (a.sku && b.sku && a.sku.toLowerCase() === b.sku.toLowerCase()) || (!a.sku && a.name && a.name === b.name);

// ترشيح بلوجرز لحملة: منتج (اختياري)، منطقة (اختياري)، ميزانية (اختياري). الدرجة من 100 + الأسباب.
export function recommend(people, collabs, stats, { product = null, region = '', budget = 0, today = '' } = {}) {
  const out = [];
  for (const p of people) {
    if (p.deleted || p.status === 'excluded' || p.verify === 'fake') continue;
    const s = personSummary(p.id, collabs, stats), eng = engagementOf(p, collabs), why = [], warn = [];
    let score = 30;
    if (s.rating != null) { score += (s.rating - 3) * 10; why.push(`تقييمه معانا ${s.rating}/5`); }
    if (s.roi != null) { score += Math.min(20, s.roi * 6); why.push(`عائده ×${s.roi}`); }
    if (eng != null) { score += Math.min(15, eng * 2); if (eng >= 3) why.push(`تفاعل ${eng}%`); }
    const st = strengthOf(p, collabs);
    if (st.level) { score += st.level.id === 'strong' ? 10 : st.level.id === 'mid' ? 4 : -4; why.push(st.medianViews != null ? `فيديوهاته بتجيب ~${st.medianViews.toLocaleString('en')} مشاهدة` : `متوسط ~${st.avgLikes.toLocaleString('en')} لايك للفيديو`); }
    if (p.verify === 'ok') { score += 5; } else warn.push('حسابه لسه مااتحققش');
    const reg = regionOf(p);
    if (region) { if (reg === region) { score += 15; why.push('من نفس المنطقة'); } else score -= 10; }
    const fee = Math.min(...Object.values(p.rates || {}).map(n).filter(x => x > 0), Infinity);
    if (budget && isFinite(fee)) { if (fee <= budget) { score += 5; why.push(`أقل سعر ${fee} في الميزانية`); } else { score -= 20; warn.push(`أقل سعر ${fee} فوق الميزانية`); } }
    if (product) {
      const done = promoted(p.id, collabs, stats).filter(x => sameProduct(x, product));
      if (done.length) {
        const last = done[0], good = (last.rating ?? 0) >= 4 || last.revenue > 0;
        if (good) { score += 5; why.push(`روّج للمنتج ده قبل كده ونجح (${last.date})`); } else { score -= 15; warn.push(`روّج للمنتج ده قبل كده (${last.date})`); }
      } else { score += 8; why.push('ماروّجش للمنتج ده قبل كده'); }
    }
    const open = collabs.some(c => c.personId === p.id && !c.deleted && ['contacted', 'negotiating', 'agreed', 'shipped', 'waiting'].includes(c.stage));
    if (open) { score -= 5; warn.push('عنده تعاون مفتوح دلوقتي'); }
    out.push({ p, score: Math.max(0, Math.min(100, Math.round(score))), why, warn, summary: s, engagement: eng, region: reg, strength: st });
  }
  return out.sort((a, b) => b.score - a.score);
}

// منتجات نقترحها على بلوجر: اللي ماروّجش لها، والأول اللي نجحت مع غيره (مبيعات/تقييم)، وبعدين اللي محدش روّج لها
export function suggestProducts(personId, collabs, catalog, stats, limit = 5) {
  const mine = promoted(personId, collabs, stats);
  const perf = new Map();
  for (const c of collabs) if (!c.deleted && LIVE_STAGES.includes(c.stage)) for (const x of c.products || []) {
    const k = String(x.sku || x.name).toLowerCase(), r = couponResult(c, stats).revenue;
    const v = perf.get(k) || { revenue: 0, rating: 0, count: 0 }; v.revenue += r; v.rating += n(c.rating); v.count++; perf.set(k, v);
  }
  return (catalog || []).filter(x => (x.sku || x.name) && !mine.some(m => sameProduct(m, x))).map(x => {
    const v = perf.get(String(x.sku || x.name).toLowerCase());
    return { ...x, why: v ? (v.revenue > 0 ? `باع ${round(v.revenue)} مع بلوجرز تانيين` : `اتروّج ${v.count} مرة قبل كده`) : 'محدش روّج له لسه', rank: v ? v.revenue + v.rating * 50 : 1 };
  }).sort((a, b) => b.rank - a.rank).slice(0, limit);
}

// ربط التعاون بحملة إعلانات (اختياري): c.adCampaign = { id, name, platform }. بيجمّع تكلفة البلوجرز ومبيعات أكوادهم لكل حملة
// عشان تتشاف جنب صرف الإعلان. c.adUsable = محتوى البلوجر ينفع يتعمل عليه إعلان.
export function byAdCampaign(collabs, stats) {
  const out = {};
  for (const c of collabs || []) {
    const id = c?.adCampaign?.id;
    if (!id || c.deleted || c.stage === 'cancelled') continue;
    const g = out[id] ||= { id, name: c.adCampaign.name || id, platform: c.adCampaign.platform || '', count: 0, cost: 0, revenue: 0, orders: 0, people: [], usable: 0 };
    const r = couponResult(c, stats);
    g.count++; g.cost = round(g.cost + collabCost(c, stats)); g.revenue = round(g.revenue + r.revenue); g.orders += r.orders;
    if (c.personName && !g.people.includes(c.personName)) g.people.push(c.personName);
    if (c.adUsable) g.usable++;
  }
  return Object.values(out).sort((a, b) => b.cost - a.cost);
}

// ─────────── الكامبين (التعميد) ───────────
// التعاون اللي بيتعمل لكل بلوجر في الكامبين: بياخد كل حاجة من الكامبين، وبيحافظ على اللي اتكتب فيه قبل كده (المرحلة والنتايج والدفع)
// شروط كل بلوجر في الكامبين (اسلام: الاستلام والسكريبت والمقابل بيتحددوا لكل بلوجر لوحده):
// camp.terms[personId] = { delivery, mode, kind, amount, time, place, deliverables } (والساعة والمكان والمطلوب كمان لكل بلوجر)، واللي مش متحدد بياخد قيمة الكامبين القديمة أو الافتراضي
export function termsFor(camp, personId) {
  const t = camp?.terms?.[personId] || {};
  const kind = t.kind || camp?.pay?.kind || 'product';
  return { delivery: t.delivery || camp?.delivery || 'ship', mode: t.mode || camp?.script?.mode || 'free', kind,
    amount: kind === 'product' ? 0 : n(t.amount ?? camp?.pay?.amount),
    time: t.time ?? camp?.time ?? '', place: t.place ?? camp?.place ?? '', deliverables: t.deliverables ?? camp?.deliverables ?? '' };
}
export function collabFromCampaign(camp, person, old = {}) {
  const T = termsFor(camp, person.id), kind = T.kind, fee = T.amount;
  return {
    ...old,
    personId: person.id, personName: person.name || '',
    campaignId: camp.id, campaignName: camp.name || '', brandId: camp.brandId || old.brandId || '',
    title: old.title || camp.name || '',
    type: kind === 'product' ? 'gift' : 'paid', payKind: kind,
    stage: old.stage || 'agreed',
    delivery: T.delivery, place: T.place, visitAt: camp.date ? `${camp.date}${T.time ? 'T' + T.time : ''}` : '',
    dueDate: old.dueDate || camp.date || '',
    script: scriptFor(camp, person.id),
    deliverables: T.deliverables || old.deliverables || '',
    products: kind === 'cash' ? [] : (camp.products || []).map(x => ({ ...x })),
    fee: old.paid ? old.fee : fee,
    results: old.results || {}, deleted: false,
  };
}

// حالة جدول السكريبتات
export const SCRIPT_STATUS = { draft: 'مسودة', requested: 'عند الكاتب', written: 'مستني مراجعة', changes: 'رجع للتعديل', approved: 'اتعتمد' };
// سكريبت بلوجر في كامبين: سطره في الجدول، وإلا السكريبت العام، والريفرنس بتاعه وإلا ريفرنس الجدول
export function scriptFor(camp, personId) {
  const mode = termsFor(camp, personId).mode;
  if (mode !== 'script') return { mode, text: '' };
  const row = camp.scripts?.rows?.[personId] || {};
  return { mode, text: String(row.text || camp.script?.text || ''), ref: String(row.ref || camp.scripts?.ref || ''), approved: camp.scripts?.status === 'approved' };
}
// تنضيف سطور الجدول اللي جاية من بره (الكاتب أو المدير): نص لحد 4000 حرف ولينك ريفرنس https بس
export function cleanRows(rows, ids, { refs = true } = {}) {
  const out = {};
  for (const id of ids) {
    const r = rows?.[id]; if (!r) continue;
    const ref = String(r.ref || '').trim();
    out[id] = { text: String(r.text || '').slice(0, 4000), ...(refs ? { ref: /^https:\/\/\S{3,500}$/.test(ref) ? ref : '' } : {}) };
  }
  return out;
}

// ملخص الكامبين من تعاوناته: عدد البلوجرز، كام وصل لكل مرحلة، والتكلفة الكاملة
export function campaignSummary(camp, collabs, stats) {
  const mine = (collabs || []).filter(c => c.campaignId === camp.id && !c.deleted && c.stage !== 'cancelled');
  const byStage = {};
  for (const c of mine) byStage[c.stage || 'agreed'] = (byStage[c.stage || 'agreed'] || 0) + 1;
  const published = mine.filter(c => ['published', 'done'].includes(c.stage)).length;
  return { count: mine.length, byStage, published, cost: mine.reduce((s, c) => s + collabCost(c, stats), 0) };
}

// البراند بتاع التعاون (الكامبين بيحدده؛ القديم من غيره = البراند الأساسي للقسم)
export const brandOf = (c, home) => c?.brandId || home;
