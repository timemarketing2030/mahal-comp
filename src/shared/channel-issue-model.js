// نسخة تلقائية من functions/src/channel-issue-model.js. ماتعدّلش هنا: عدّل الأصل وشغّل node functions/sync-shared.mjs
// إصدار طلبات منصة بتشحن بشركتنا (زي أمازون Self-Ship): منطق من غير شبكة، مشترك بين السيرفر والشاشة.
// 1) المدينة: المنصة بتديها بالعربي وشركة الشحن عايزاها بالإنجليزي زي قايمتها. 2) العنوان المنسوخ من لوحة المنصة بيتوزع على الخانات.

export const CH_NAME = { amazon: 'أمازون', noon: 'نون', trendyol: 'ترينديول', tiktok_shop: 'تيك توك شوب', woocommerce: 'المتجر', salla: 'سلة' };

// أول اسم إنجليزي هو المفضل، وأي اسم تاني موجود في قايمة شركة الشحن بياخد مكانه
const CITIES = `الرياض=Riyadh|جدة=Jeddah|مكة,مكة المكرمة=Makkah,Mecca|المدينة,المدينة المنورة=Madinah,Al Madinah,Medina,Al Madinah Al Munawwarah|الدمام=Dammam|الخبر=Khobar,Al Khobar|الظهران=Dhahran|الطائف=Taif|بريدة=Buraydah,Buraidah
عنيزة=Unayzah,Unaizah,Onaizah|الرس=Ar Rass,Al Rass,Rass|البكيرية=Al Bukayriyah,Bukayriyah,Bukeiriah|المذنب=Al Mithnab,Midinhab,Methneb|البدائع=Badaya,Al Badai|تبوك=Tabuk|حائل=Hail|أبها=Abha|خميس مشيط=Khamis Mushait|نجران=Najran|جازان,جيزان=Jazan,Gizan,Jizan
الجبيل=Jubail,Al Jubail|ينبع=Yanbu|الأحساء,الاحساء=Al Hassa,Al Ahsa,Hassa|الهفوف=Hofuf,Al Hofuf|المبرز=Mubaraz,Al Mubarraz|القطيف=Qatif|الخرج=Al Kharj,Kharj|حفر الباطن=Hafr Al Batin,Hafer Al Batin|عرعر=Arar|سكاكا=Sakaka|الباحة=Baha,Al Baha|بيشة=Bisha
القريات=Qurayat,Gurayat|رفحاء=Rafha|طريف=Turaif|دومة الجندل=Domat Al Jandal|المجمعة=Majma,Al Majmaah|الزلفي=Zulfi,Az Zulfi|شقراء=Shaqra|الدوادمي=Duwadimi,Dawadmi,Dawadami|عفيف=Afif|وادي الدواسر=Wadi Al Dawasir,Wadi El Dwaser|الأفلاج=Aflaj,Al Aflaj|حوطة بني تميم=Hawtat Bani Tamim
الدرعية=Diriyah,Dere'iyeh|المزاحمية=Muzahmiyah,Mozahmiya|رابغ=Rabigh|القنفذة=Qunfudah,Al Qunfudhah|الليث=Laith,Al Lith|صبيا=Sabya|أبو عريش=Abu Arish,Abo Arish,Abou Arish|صامطة=Samtah,Samta|محايل,محايل عسير=Muhayil,Mohayel Aseer|النماص=Namas,An Namas|سراة عبيدة=Sarat Abidah,Sarat Obeida|شرورة=Sharurah,Sharourah
العلا=Al Ula,Ula|خيبر=Khaibar,Khaybar|الوجه=Wajh,Al Wajh|ضباء=Duba,Dhuba|أملج=Umluj|تيماء=Tayma,Taima|بقيق=Abqaiq,Buqayq|الخفجي=Khafji,Al Khafji|رأس تنورة=Ras Tanura|النعيرية=Nairiyah,Nayriyah|صفوى=Safwa|سيهات=Seihat,Saihat|تاروت=Tarut|البدع=Al Bada|بلجرشي=Baljurashi,Biljurashi`
  .split(/[|\n]/).map(x => { const [ar, en] = x.split('='); return { ar: ar.split(',').map(s => s.trim()), en: en.split(',').map(s => s.trim()) }; });

const digits = v => String(v ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
const clean = v => digits(v).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim();
const key = v => { const s = clean(v).toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/^(مدينه|محافظه|city of)\s+/, '');
  return s.replace(/^(al|el|ar|as|ad|an|az|at|ash)[\s-]+/, '').replace(/^ال(?=.{3})/, '').replace(/[^a-z0-9\u0621-\u064a]/g, ''); };

// كل الأسماء المعروفة للمدينة (المكتوب الأول): لشركة بتدوّر بالاسم وماعندهاش قايمة كاملة
export function cityNames(city) {
  const c = clean(city), k = key(c), g = CITIES.find(x => [...x.ar, ...x.en].some(n => key(n) === k));
  return [...new Set([c, ...(g ? [...g.ar, ...g.en] : [])])].filter(Boolean);
}
// اسم المدينة زي ما شركة الشحن كاتباه، أو '' لو مش متأكدين (وقتها حد يختارها، مانخمنش)
export function matchCity(city, list = []) {
  const k = key(city);
  if (!k) return '';
  const by = new Map((list || []).map(c => [key(c), c])), g = CITIES.find(x => [...x.ar, ...x.en].some(n => key(n) === k));
  if (by.has(k)) return by.get(k);
  if (!g) return list?.length ? '' : /^[a-z\s'’-]+$/i.test(clean(city)) ? clean(city) : '';
  if (!list?.length) return g.en[0];
  for (const n of g.en) if (by.has(key(n))) return by.get(key(n));
  return '';
}

// العميل بدّل الخانتين: خانة المدينة مش مدينة، وخانة العنوان كلها اسم مدينة. بنرجّع كل واحدة مكانها ونقول للي بيصدر يراجع
export const swapNote = (raw, city) => `العميل كاتب «${raw}» في خانة المدينة و«${city}» في خانة العنوان، فبدّلناهم. راجع العنوان مع العميل لو مش واضح.`;
export function unswap(to, raw, list) {
  const city = to.city || !clean(raw) || !clean(to.line) ? '' : matchCity(to.line, list);
  return city ? { city, line: `${clean(raw)}، ${clean(to.line)}` } : null;
}

// جوال العميل: أرقام بس، والسعودي بيتكتب 05…
export function cleanPhone(v) {
  const d = clean(v).replace(/(ext|x|تحويلة).*$/i, '').replace(/\D/g, '').replace(/^00/, '');
  return /^9665\d{8}$/.test(d) ? '0' + d.slice(3) : /^5\d{8}$/.test(d) ? '0' + d : d;
}
export const phoneOk = (v, country = 'SA') => { const d = cleanPhone(v); return country === 'SA' ? /^0\d{8,9}$/.test(d) || /^966\d{8,9}$/.test(d) : /^\d{7,15}$/.test(d); };

// اللي ناقص عشان البوليصة تطلع (فاضي = جاهز). list = null: الشركة مالهاش قايمة مدن، والسيرفر بيتأكد من المدينة بالبحث
export const missingOf = (to = {}, list = []) => { const cc = clean(to.country || 'SA').toUpperCase();
  return [!clean(to.name) && 'الاسم', !clean(to.phone) ? 'الجوال' : !phoneOk(to.phone, cc) && 'الجوال مش مظبوط',
    !clean(to.city) ? 'المدينة' : cc === 'SA' && list !== null && !matchCity(to.city, list) && 'المدينة مش في قايمة شركة الشحن', !clean(to.line) && 'العنوان'].filter(Boolean); };

// عنوان المتجر «من»: نفس الفحص، بس رقم المحل ممكن يبقى موحّد (9200…) فمابنراجعش شكله
export const fromGaps = (f, list) => missingOf({ ...f, name: f?.name || '-' }, list).filter(x => x !== 'الجوال مش مظبوط');

const LABEL = /^(ship(ping)?\s*(to|address)|deliver(y)?\s*(to|address)|address|عنوان\s*(الشحن|التوصيل|التسليم)|الشحن\s*إلى|يشحن\s*إلى|شحن\s*إلى|العنوان)\s*[:：]?\s*/i;
const PHONE_LABEL = /^(phone|mobile|tel|contact|الهاتف|هاتف|رقم الهاتف|الجوال|جوال|رقم الجوال)[^:：\d+]*[:：]?\s*/i;
const COUNTRY = /^(saudi arabia|kingdom of saudi arabia|ksa|sa|السعودية|المملكة العربية السعودية)$/i;
const SKIP = /^(address type|نوع العنوان|contact buyer|الاتصال بالمشتري|buyer|المشتري|residential|commercial|سكني|تجاري|edit|تعديل)/i;

// عنوان متنسوخ كله من لوحة المنصة ← { name, phone, city, line, postCode }. اللي مش واضح بيفضل فاضي عشان حد يكتبه.
export function parseAddress(text, { list = [], hint = '' } = {}) {
  const out = { name: '', phone: '', city: '', line: '', postCode: '' }, rest = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    let l = clean(raw).replace(LABEL, '').trim();
    if (!l || COUNTRY.test(l) || SKIP.test(l)) continue;
    const labelled = PHONE_LABEL.test(l), p = l.replace(PHONE_LABEL, '');
    if (!out.phone && (labelled || /^[+\d\s()-]{9,}$/.test(p)) && phoneOk(p)) { out.phone = cleanPhone(p); continue; }
    if (labelled && /\d/.test(p)) continue;
    if (!out.name) { out.name = l; continue; }
    rest.push(l);
  }
  // المدينة بتبقى في سطر من آخر العنوان، لوحدها أو مع المنطقة والرمز البريدي. لو الطلب نفسه فيه مدينته (hint) بندوّر عليها هي،
  // عشان «جدة، مكة المكرمة» (المدينة ثم المنطقة) ماتتقريش غلط.
  const bare = s => s.replace(/\b\d{5}(-\d{4})?\b/g, '').trim(), want = matchCity(hint, list);
  const cityIn = s => { const c = matchCity(bare(s), list); return c && (want ? c === want : list.length || CITIES.some(g => [...g.ar, ...g.en].some(n => key(n) === key(bare(s))))) ? c : ''; };
  out.city = want;
  // العنوان الملصوق فيه مدينة تانية ومفيهوش مدينة الطلب = غالبًا عنوان طلب تاني، فبننبّه
  const all = rest.flatMap(s => s.split(/[,،]/)).map(s => s.trim()).filter(Boolean);
  out.clash = want && !all.some(cityIn) ? all.map(s => CITIES.some(g => [...g.ar, ...g.en].some(n => key(n) === key(bare(s)))) && matchCity(bare(s), list)).filter(Boolean).pop() || '' : '';
  for (let i = rest.length - 1; i >= 0; i--) {
    const ps = rest[i].split(/[,،]/).map(s => s.trim()).filter(Boolean), k = ps.findIndex(cityIn);
    if (k < 0) continue;
    out.city = cityIn(ps[k]);
    out.postCode = (rest[i].match(/\b\d{5}\b/) || [''])[0];
    const left = k ? ps.slice(0, k) : i ? [] : ps.slice(1);
    const nat = (rest[i].match(/\b[A-Z]{4}\d{4}\b/i) || [''])[0]; // العنوان الوطني المختصر بييجي بعد المنطقة
    if (nat && !left.some(x => x.includes(nat))) left.push(nat);
    if (left.length) rest[i] = left.join('، '); else rest.splice(i, 1);
    break;
  }
  for (let i = rest.length - 1; i >= 0; i--) if (/^\d{5}(-\d{4})?$/.test(rest[i])) { out.postCode ||= rest[i]; rest.splice(i, 1); }
  out.line = rest.join('، ');
  return out;
}

// رد أمازون (Orders API v2026-01-01، recipient.deliveryAddress) ← نفس الشكل
export function amazonRecipientOf(body) {
  const a = (body?.order || body)?.recipient?.deliveryAddress;
  if (!a || !(a.name || a.addressLine1 || a.phone)) return null;
  const x = a.extendedFields || {};
  const line = [a.addressLine1, a.addressLine2, a.addressLine3, a.districtOrCounty || x.neighborhood].map(clean).filter(Boolean);
  return { name: clean(a.name || a.companyName), phone: cleanPhone(a.phone), city: clean(a.city || a.municipality), line: [...new Set(line)].join('، '), postCode: clean(a.postalCode), country: clean(a.countryCode || 'SA').toUpperCase() };
}

// ===== قواعد الإصدار لكل منصة =====
// قواعد البراند العامة (brand.rules) هي قواعد المتجر الأساسي. كل منصة تانية بتبدأ منها، وبتغيّر اللي يخصها في brand.rules.channels.<المنصة>.
// shipBy: البوليصة منين (اسم شركة من CARRIERS = من هنا بحساب البراند، platform = من لوحة المنصة)، platformInvoice: الفاتورة مع الطرد (need = بتترفع من لوحة المنصة، make = بنعملها من بيانات طلب المتجر، off = مش مطلوبة)، invoicePages: اللي يتطبع من ملفها (invoice-pages.js).
export const CARRIERS = { aramex: { name: 'أرامكس', acc: 'عقد أرامكس' }, logestechs: { name: 'سحاب', acc: 'حساب سحاب' } };
// الشركة اللي بوليصتها بتطلع من هنا على المنصة دي (null = البوليصة من لوحة المنصة)
export const carrierOf = R => (Object.hasOwn(CARRIERS, R?.shipBy || '') ? R.shipBy : null);
export const OWN_COURIER = ['amazon', 'woocommerce', 'zid', 'shopify'];
export function channelRules(rules = {}, channel = 'salla') {
  if (!channel || channel === 'salla') return rules;
  const own = Object.fromEntries(Object.entries(rules.channels?.[channel] || {}).filter(([, v]) => v !== '' && v != null));
  return { ...rules, cod: 'issue', shipBy: OWN_COURIER.includes(channel) ? 'aramex' : 'platform', platformInvoice: { amazon: 'need', woocommerce: 'make' }[channel] || 'off', invoicePages: channel === 'amazon' ? 'one' : 'all', shipWeight: 0.5, shipWarn: '12', ...own };
}
// طلب محتاج حد يأكد فلوسه قبل ما يتجهز: تحويل بنكي (قاعدة bank)، أو دفع عند الاستلام لو قاعدته «يتراجع الأول» (null = مش محتاج)
const isCod = o => !!(o.checks?.cod || o.payment?.method === 'COD');
export const payNeed = (o, R) => (R.bank === 'hold' && o.checks?.bankTransfer && o.payment?.status !== 'paid' ? 'bank' : R.cod === 'review' && isCod(o) ? 'cod' : null);
// سبب وقف طلب المنصة حسب قواعدها (null = يتصدر). payOk = تأكيد الفلوس اللي اتسجل على الطلب
export function channelHold(o, R, payOk = null) {
  const need = payNeed(o, R);
  if (need && payOk?.kind !== need) return need === 'bank' ? 'تحويل بنكي، مستني تأكيد إن الفلوس وصلت' : 'دفع عند الاستلام، مستني مراجعة';
  if (R.cod === 'hold' && isCod(o)) return 'دفع عند الاستلام، وقواعد المنصة بتوقفه';
  if (R.international === 'hold' && (o.checks?.international || (o.customer?.country && o.customer.country !== 'SA'))) return 'شحن دولي، وقواعد المنصة بتوقفه';
  return null;
}

// ملاحظات ووقف الطلب: سلة برقم الطلب، والمنصات التانية باسم المنصة قدامه عشان رقمين متشابهين مايتلخبطوش
export const noteKey = (channel, ref) => (!channel || channel === 'salla' ? String(ref) : `${channel}_${ref}`);
export const noteHold = n => (n?.hold ? `موقوف من المنصة: ${n.text || 'من غير سبب'}${n.byName ? ' — ' + n.byName : ''}` : null);

// الطلب عند خدمة العملاء (مهمة مفتوحة): واقف لحد ما تخلص أو حد يرجّعه للقايمة
export const deskHold = x => (x && (x.open || x.status === 'open') ? `عند خدمة العملاء${(x.open || x).assigneeName ? ` (${(x.open || x).assigneeName})` : ''}` : null);

// طلب المتجر اللي سلة قبلت أمر إصداره ولسه ماعملتلوش بوليصة: مايروحش للمجهز، بيفضل في تجميعة مفتوحة لحد ما تطلع
export const noLabelYet = (channel, o) => channel === 'salla' && !o.pickup && !o.tracking && !o.labelUrl;

// اللي ناقص في التجميعة قبل ما تتبعت للمجهز (فاضي = كاملة)
export function bundleGaps(b, R = {}) {
  return (b?.orders || []).flatMap(o => [
    carrierOf(R) && !o.tracking && `${o.ref}: من غير بوليصة`,
    b.channel === 'amazon' && R.amazonConfirm !== 'off' && o.tracking && !o.confirmed && `${o.ref}: الشحن لسه ماتأكدش على أمازون`,
    R.platformInvoice === 'need' && !o.invoice && `${o.ref}: الفاتورة لسه ماترفعتش`,
    R.platformInvoice === 'make' && !o.invoice && `${o.ref}: الفاتورة لسه ماتعملتش`].filter(Boolean));
}

// أسواق بيكتب فيها اسم المنتج حد تاني أو بلغة السوق. متجر البراند نفسه اسمه هو الأصل، فمابيتغيّرش
export const NAMED = ['amazon', 'noon', 'trendyol', 'tiktok_shop'];
