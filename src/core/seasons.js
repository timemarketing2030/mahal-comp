// تقويم المواسم حسب السوق (مش حسب البراند): بيتستخدم في خطة المحتوى والإعلانات. كل براند بيختار سوقه (brand.market، الافتراضي sa)
// ويقدر يزوّد مواسمه الخاصة أو يقفل موسم من إعداداته (brand.seasons: [{ id?, n, s, e, k, lead, off? }]).
// s/e: بداية ونهاية الموسم، lead: التحضير قبله بكام يوم، k: النوع. الهجري تقريبي لحد الإعلان الرسمي (ap).
export const SEASON_KINDS = { religious: ['🌙', 'دينية'], national: ['🏳️', 'وطنية'], commerce: ['🛍', 'تخفيضات وهدايا'], school: ['🎒', 'دراسة وإجازات'], weather: ['❄️', 'الجو'], payday: ['💰', 'الرواتب'], custom: ['📌', 'مضافة'] };
const MARKETS = {
  sa: [
    { id: 'winter26', n: 'الشتاء والمجالس', s: '2026-12-01', e: '2027-02-28', k: 'weather', lead: 14 },
    { id: 'yearend26', n: 'نهاية السنة وهدايا آخر السنة', s: '2026-12-24', e: '2026-12-31', k: 'commerce', lead: 10 },
    { id: 'midyear27', n: 'إجازة منتصف العام الدراسي', s: '2027-01-07', e: '2027-01-16', k: 'school', lead: 14 },
    { id: 'ramadan27', n: 'رمضان', s: '2027-02-08', e: '2027-03-08', k: 'religious', lead: 45, ap: 1 },
    { id: 'founding27', n: 'يوم التأسيس', s: '2027-02-22', e: '2027-02-22', k: 'national', lead: 30 },
    { id: 'last10_27', n: 'العشر الأواخر', s: '2027-02-28', e: '2027-03-08', k: 'religious', lead: 10, ap: 1 },
    { id: 'fitr27', n: 'عيد الفطر', s: '2027-03-09', e: '2027-03-12', k: 'religious', lead: 30, ap: 1 },
    { id: 'flag27', n: 'يوم العلم', s: '2027-03-11', e: '2027-03-11', k: 'national', lead: 14 },
    { id: 'mother27', n: 'يوم الأم', s: '2027-03-21', e: '2027-03-21', k: 'commerce', lead: 14 },
    { id: 'dhul27', n: 'العشر من ذي الحجة والحج', s: '2027-05-07', e: '2027-05-15', k: 'religious', lead: 14, ap: 1 },
    { id: 'adha27', n: 'عيد الأضحى', s: '2027-05-16', e: '2027-05-19', k: 'religious', lead: 30, ap: 1 },
    { id: 'hijri1449', n: 'رأس السنة الهجرية', s: '2027-06-06', e: '2027-06-06', k: 'religious', lead: 7, ap: 1 },
    { id: 'summer27', n: 'الإجازة الصيفية والسفر', s: '2027-06-15', e: '2027-08-20', k: 'school', lead: 21, ap: 1 },
    { id: 'wed27', n: 'موسم الزواجات', s: '2027-06-15', e: '2027-08-31', k: 'commerce', lead: 21, ap: 1 },
    { id: 'school27', n: 'العودة للمدارس', s: '2027-08-15', e: '2027-08-31', k: 'school', lead: 14, ap: 1 },
    { id: 'national27', n: 'اليوم الوطني', s: '2027-09-23', e: '2027-09-23', k: 'national', lead: 30 },
    { id: 'single27', n: 'تخفيضات 11.11', s: '2027-11-11', e: '2027-11-11', k: 'commerce', lead: 21 },
    { id: 'white27', n: 'الجمعة البيضاء', s: '2027-11-22', e: '2027-11-30', k: 'commerce', lead: 30 },
    { id: 'winter27', n: 'الشتاء والمجالس', s: '2027-12-01', e: '2028-02-28', k: 'weather', lead: 14 },
    { id: 'double27', n: 'تخفيضات 12.12', s: '2027-12-12', e: '2027-12-12', k: 'commerce', lead: 21 },
  ],
};
const shift = (ymd, n) => { const d = new Date(ymd + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// مواسم البراند: مواسم سوقه + اللي زوّده، من غير اللي قفله
export function brandSeasons(brand) {
  const own = Array.isArray(brand?.seasons) ? brand.seasons : [], off = new Set(own.filter(x => x.off).map(x => x.id));
  return [...(MARKETS[brand?.market || 'sa'] || []).filter(x => !off.has(x.id)), ...own.filter(x => !x.off && x.n && x.s).map((x, i) => ({ id: x.id || 'own' + i, k: 'custom', lead: 14, e: x.s, ...x }))];
}
// أحداث شهر: «يوم الموسم» (start) في بدايته، و«تمهيد» (lead) قبله بمدة التحضير (بحد أقصى أسبوعين قبل البداية عشان يبقى محتوى مش تخطيط)
export function seasonEvents(seasons, month) {
  const out = [];
  seasons.forEach(s => {
    if (s.s.slice(0, 7) === month) out.push({ date: s.s, type: 'start', season: s });
    const pre = shift(s.s, -Math.min(Number(s.lead) || 14, 14));
    if (pre.slice(0, 7) === month) out.push({ date: pre, type: 'lead', season: s });
  });
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
// المواسم الشغالة أو اللي تحضيرها بدأ في تاريخ معين (للإعلانات والتنبيهات)
export const seasonsAt = (seasons, ymd) => seasons.filter(s => ymd >= shift(s.s, -(Number(s.lead) || 14)) && ymd <= (s.e || s.s)).map(s => ({ ...s, phase: ymd < s.s ? 'lead' : 'on', daysTo: Math.round((new Date(s.s + 'T12:00:00Z') - new Date(ymd + 'T12:00:00Z')) / 864e5) }));

// ── المواسم في الإعلانات ──
// الإعلان بيبدأ قبل الموسم (مش يومه زي المحتوى): تجهيز ← تسخين آخر أسبوع ← القمة ← آخر فرصة ← مراجعة النتيجة.
// كل نوع موسم ليه طابعه: الديني والوطني إعلان تهنئة يوم المناسبة من غير بيع مباشر، والتخفيضات عرض بمدة واضحة.
export const AD_PHASES = { soon: ['🗓', 'جاي'], prep: ['🧰', 'تجهيز'], warm: ['🔥', 'تسخين'], peak: ['🚀', 'القمة'], last: ['⏰', 'آخر فرصة'], review: ['📊', 'راجع النتيجة'] };
const AD_KIND_TIP = {
  religious: 'يوم المناسبة إعلان تهنئة من غير بيع مباشر، والعرض قبلها وبعدها.',
  national: 'يوم المناسبة إعلان تهنئة بهوية اليوم، والعرض مربوط بيه ومحدود بمدته.',
  commerce: 'عرض واضح بمدة محددة وعدّاد، والمنافسة على المزاد بتعلّي التكلفة فابدأ بدري.',
  school: 'الجمهور وقته أوسع: زوّد الفيديو وإعادة الاستهداف.',
  weather: 'موسم طويل: حملة مستمرة بتجديد الكرييتف كل أسبوعين.',
  payday: 'ركّز الصرف على أيام نزول الرواتب.',
  custom: '',
};
const AD_TIP = {
  soon: () => 'لسه بدري، بس حط ميعاد التجهيز في بالك.',
  prep: (s, x) => `جهّز الكرييتف والعرض وصفحة الهبوط. التسخين يبدأ ${x.warmFrom}.`,
  warm: () => 'شغّل حملة التسخين (فيديو ووصول) وكبّر جمهور إعادة الاستهداف قبل البداية.',
  peak: () => 'الصرف الأساسي دلوقتي: حملات البيع وإعادة الاستهداف، وراقب العائد يوم بيوم.',
  last: () => 'رسالة «آخر فرصة» لجمهور إعادة الاستهداف واللي ساب السلة.',
  review: () => 'الموسم خلص: قارن صرفه ومبيعاته وسجّل اللي نفع للسنة الجاية.',
};
// مواسم الإعلانات حوالين تاريخ: اللي خلص من أقل من أسبوع، والشغال، واللي جاي خلال ahead يوم. مترتبة بالأقرب.
export function adSeasons(seasons, today, { ahead = 60, after = 7 } = {}) {
  const gap = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5);
  return seasons.map(s => {
    const e = s.e || s.s, lead = Number(s.lead) || 14, len = gap(s.s, e) + 1;
    const prepFrom = shift(s.s, -lead), warmFrom = shift(s.s, -Math.min(7, lead));
    const phase = today > e ? (gap(e, today) <= after ? 'review' : null)
      : today >= s.s ? (len >= 5 && gap(today, e) <= 1 ? 'last' : 'peak')
      : today >= warmFrom ? 'warm' : today >= prepFrom ? 'prep' : gap(today, prepFrom) <= ahead ? 'soon' : null;
    if (!phase) return null;
    const x = { ...s, e, phase, prepFrom, warmFrom, daysTo: gap(today, s.s), daysLeft: gap(today, e), len };
    return { ...x, tip: [AD_TIP[phase](s, x), phase === 'review' ? '' : AD_KIND_TIP[s.k] || ''].filter(Boolean).join(' ') };
  }).filter(Boolean).sort((a, b) => a.s.localeCompare(b.s));
}
