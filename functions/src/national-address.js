// العنوان الوطني السعودي (سبل، api.address.gov.sa): النقطة على الخريطة من العنوان المختصر (4 حروف + 4 أرقام).
// بنبعت العنوان المختصر بس؛ مفيش اسم ولا رقم عميل. المفتاح لكل براند في secrets/<brand>_national_address: apiKey.
const BASE = 'https://apina.address.gov.sa/NationalAddress/';
const fail = (msg, x = {}) => { throw Object.assign(new Error(msg), { userMessage: msg }, x); };
export const SHORT = /^[A-Z]{4}\d{4}$/;
export const cleanShort = v => String(v || '').replace(/[\s-]/g, '').toUpperCase();

// الباقة المجانية: طلب كل 5 ثواني. 429 = استنى وجرّب تاني (مرتين بالكتير)
const WAIT = 5500;
async function call(path, apiKey, short, fetcher, wait = WAIT, left = 2) {
  let r;
  try { r = await fetcher(`${BASE}${path}?${new URLSearchParams({ format: 'json', language: 'A', encode: 'utf8', page: '1', shortaddress: short, api_key: apiKey })}`, { signal: AbortSignal.timeout(20000) }); }
  catch { fail('مقدرتش أوصل لخدمة العنوان الوطني دلوقتي'); }
  if (r.status === 429 && left > 0) { await new Promise(ok => setTimeout(ok, wait)); return call(path, apiKey, short, fetcher, wait, left - 1); }
  if (r.status === 401) fail('خدمة العنوان الوطني رفضت المفتاح');
  if (r.status === 403) fail('عدد طلبات العنوان الوطني المسموح خلص، أو المفتاح مش مشترك في الخدمة');
  const j = await r.json().catch(() => null);
  if (!r.ok || !j) fail(`خدمة العنوان الوطني ردت بخطأ (${r.status})`);
  return j;
}
const pointOf = a => { const lat = Number(a?.Latitude), lng = Number(a?.Longitude); return lat > 16 && lat < 33 && lng > 34 && lng < 56 ? { lat, lng } : null; };
const digits = v => String(v ?? '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '');

// بيرجّع {lat, lng}، أو بيرمي سبب. final = العنوان نفسه فيه مشكلة (إعادة المحاولة مش هتفرق)، ومن غيرها العطل مؤقت.
// قبل ما ناخد النقطة بنتأكد إن الرمز البريدي أو الرقم الإضافي في العنوان الوطني نفس اللي في الطلب، عشان مانبعتش الشحنة لمكان تاني.
export async function locate(apiKey, shipTo, fetcher = fetch, wait = WAIT) {
  const short = cleanShort(shipTo?.short_address);
  if (!SHORT.test(short)) fail('العنوان الوطني المختصر مش موجود في الطلب', { final: true });
  const a = (await call('NationalAddressByShortAddress/NationalAddressByShortAddress', apiKey, short, fetcher, wait)).Addresses?.[0];
  if (!a) fail(`العنوان المختصر ${short} مش موجود في العنوان الوطني`, { final: true });
  const pairs = [[a.PostCode, shipTo.postal_code], [a.AdditionalNumber, shipTo.additional_number]].map(p => p.map(digits)).filter(([x, y]) => x && y);
  if (!pairs.length || pairs.some(([x, y]) => x !== y)) fail(`العنوان المختصر ${short} مش مطابق لباقي عنوان الطلب`, { final: true });
  const p = pointOf(a) || pointOf((await call('GeoCodeByShortAddress/GeoCodeByShortlAddress', apiKey, short, fetcher, wait)).Addresses?.[0]);
  if (!p) fail(`العنوان الوطني مارجّعش نقطة لـ ${short}`, { final: true });
  return p;
}

// اختبار الربط: عنوان المثال اللي في توثيق سبل. المهم إن المفتاح يتقبل ويرد
export async function natTest(apiKey, fetcher = fetch) {
  const j = await call('GeoCodeByShortAddress/GeoCodeByShortlAddress', apiKey, 'RKDA8080', fetcher);
  if (j.success === false || !pointOf(j.Addresses?.[0])) fail('المفتاح اتقبل بس الخدمة مارجّعتش نقطة: ' + String(j.statusdescription || 'من غير تفاصيل').slice(0, 120));
}
