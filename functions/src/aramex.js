// أرامكس المباشر (عقد البراند نفسه): إنشاء شحنة + رابط البوليصة PDF من Shipping Services API (JSON).
// البيانات لكل براند في secrets/<brand>_aramex: username, password, accountNumber, accountPin, accountEntity, accountCountryCode.
// عام لأي براند: مفيش حاجة هنا خاصة ببراند معين؛ عنوان الشحن «من» من قواعد البراند (أو فرع المتجر الافتراضي).
const BASE = 'https://ws.aramex.net/ShippingAPI.V2';
const fail = msg => { const e = new Error(msg); e.userMessage = msg; throw e; };

export const clientInfo = s => ({
  UserName: String(s.username || '').trim(), Password: String(s.password || ''), Version: 'v1.0',
  AccountNumber: String(s.accountNumber || '').trim(), AccountPin: String(s.accountPin || '').trim(),
  AccountEntity: String(s.accountEntity || '').trim().toUpperCase(), AccountCountryCode: String(s.accountCountryCode || 'SA').trim().toUpperCase(), Source: 24,
});

// أرامكس بترفض الطلب كله (400 صفحة HTML) لو Transaction ناقص أي Reference من الخمسة
const tx = ref => ({ Reference1: String(ref || ''), Reference2: '', Reference3: '', Reference4: '', Reference5: '' });

async function call(path, body) {
  let r;
  try { r = await fetch(`${BASE}/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(45000) }); }
  catch (e) { const x = new Error('مقدرتش أوصل لأرامكس: ' + (e.message || e)); x.userMessage = x.message; x.unknown = true; throw x; } // ممكن يكون الطلب وصل
  const text = await r.text();
  let j; try { j = JSON.parse(text); } catch {
    const why = (text.match(/exception message is '([^']{0,200})/i) || [])[1] || text.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
    fail(`أرامكس رفضت شكل الطلب نفسه (${r.status})، مش بيانات حسابك. التفاصيل: ${why}`);
  }
  return j;
}
// رسايل أرامكس (Notifications) في سطر واحد
// شرح بالعربي لأشهر أكواد أرامكس، والكود الأصلي جنبه
const AR = {
  ERR75: 'أرامكس مقبلتش الدخول بالإيميل والباسورد دول. اتأكد إنهم نفس اللي بتدخل بيهم aramex.com، ولو داخلين عادي يبقى الحساب لسه مش متفعّل للـ API: اطلب من مدير حسابك في أرامكس يفعّل «Shipping API» للإيميل ده على رقم الحساب',
};
export const notes = j => [...(j?.Notifications || []), ...((j?.Shipments || []).flatMap(s => s.Notifications || []))]
  .map(n => (AR[n.Code] ? AR[n.Code] + ` (${n.Code})` : [n.Code, n.Message].filter(Boolean).join(': '))).filter(Boolean).join(' · ');

// اختبار الربط: قايمة مدن الدولة بنفس بيانات الحساب (بيرفض لو اليوزر/الباسورد/رقم الحساب غلط)
export async function aramexTest(s) {
  const ci = clientInfo(s);
  const miss = [['UserName', 'الإيميل'], ['Password', 'الباسورد'], ['AccountNumber', 'رقم الحساب'], ['AccountPin', 'الـ PIN'], ['AccountEntity', 'كود الفرع (Account Entity)']]
    .filter(([k]) => !ci[k]).map(([, l]) => l);
  if (miss.length) fail('لسه فاضي: ' + miss.join('، ') + '.');
  const j = await call('Location/Service_1_0.svc/json/FetchCities', { ClientInfo: ci, CountryCode: ci.AccountCountryCode, State: null, NameStartsWith: null, Transaction: tx('mahal-test') });
  if (j.HasErrors) fail('أرامكس رفضت: ' + (notes(j) || 'من غير تفاصيل'));
  return { cities: (j.Cities || []).length };
}

// أسامي المدن زي ما أرامكس عايزاها (بتتحفظ 6 ساعات عشان مانسألش كل بوليصة)
const cityCache = new Map();
export async function aramexCities(s, country = 'SA') {
  const ci = clientInfo(s), k = `${ci.AccountNumber}|${country}`, hit = cityCache.get(k);
  if (hit && Date.now() - hit.at < 6 * 36e5) return hit.list;
  const j = await call('Location/Service_1_0.svc/json/FetchCities', { ClientInfo: ci, CountryCode: country, State: null, NameStartsWith: null, Transaction: tx('mahal-cities') });
  if (j.HasErrors) fail('أرامكس رفضت: ' + (notes(j) || 'من غير تفاصيل'));
  const list = (j.Cities || []).map(c => String(c?.Name || c || '').trim()).filter(Boolean);
  cityCache.set(k, { at: Date.now(), list });
  return list;
}

const party = (p, acct) => ({
  Reference1: '', Reference2: '', AccountNumber: acct || '',
  PartyAddress: { Line1: String(p.line || p.city || '').slice(0, 100), Line2: String(p.line2 || '').slice(0, 100), Line3: '', City: p.city || '', StateOrProvinceCode: '', PostCode: p.postCode || '', CountryCode: (p.country || 'SA').toUpperCase(),
    Longitude: Number(p.lng) || 0, Latitude: Number(p.lat) || 0 },
  Contact: { Department: '', PersonName: p.name || '', Title: '', CompanyName: p.company || p.name || '', PhoneNumber1: p.phone || '', PhoneNumber1Ext: '', PhoneNumber2: '', PhoneNumber2Ext: '', FaxNumber: '', CellPhone: p.phone || '', EmailAddress: p.email || '', Type: '' },
});
const jsonDate = d => `/Date(${d.getTime()})/`;

// شحنة واحدة ← { awb, labelUrl }. لو أرامكس رفضت بيرمي رسالتها بالظبط.
export function shipmentBody(s, { ref, shipper, consignee, pieces = 1, weight = 0.5, desc = 'Goods', cod = 0, value = 0, currency = 'SAR', dims, product }) {
  const ci = clientInfo(s);
  const intl = (consignee.country || 'SA').toUpperCase() !== (shipper.country || ci.AccountCountryCode).toUpperCase();
  const pg = intl ? (product?.intlGroup || s.intlGroup || 'EXP') : (product?.domGroup || s.domGroup || 'DOM');
  const pt = intl ? (product?.intlType || s.intlType || 'EPX') : (product?.domType || s.domType || 'CDS');
  const now = new Date();
  return {
    ClientInfo: ci, LabelInfo: { ReportID: Number(s.reportId) || 9729, ReportType: 'URL' }, Transaction: tx(ref),
    Shipments: [{
      Reference1: String(ref || ''), Reference2: '', Reference3: '', ForeignHAWB: '', TransportType: 0, PickupLocation: '', PickupGUID: '', Comments: '', AccountingInstrcutions: '', OperationsInstructions: '',
      Shipper: party(shipper, ci.AccountNumber), Consignee: party(consignee), ThirdParty: party({}),
      ShippingDateTime: jsonDate(now), DueDate: jsonDate(new Date(now.getTime() + 3 * 864e5)),
      Details: {
        Dimensions: dims ? { Length: dims[0], Width: dims[1], Height: dims[2], Unit: 'CM' } : null,
        ActualWeight: { Value: Number(weight) || 0.5, Unit: 'KG' }, ChargeableWeight: null,
        DescriptionOfGoods: String(desc).slice(0, 100), GoodsOriginCountry: (shipper.country || 'SA').toUpperCase(), NumberOfPieces: Number(pieces) || 1,
        ProductGroup: pg, ProductType: pt, PaymentType: 'P', PaymentOptions: '',
        CustomsValueAmount: intl ? { Value: Number(value) || 0, CurrencyCode: currency } : null,
        CashOnDeliveryAmount: Number(cod) > 0 ? { Value: Number(cod), CurrencyCode: currency } : null,
        InsuranceAmount: null, CashAdditionalAmount: null, CashAdditionalAmountDescription: '', CollectAmount: null,
        Services: Number(cod) > 0 ? 'CODS' : '', Items: [],
      },
    }],
  };
}
export async function aramexCreate(s, args) {
  const j = await call('Shipping/Service_1_0.svc/json/CreateShipments', shipmentBody(s, args));
  const sh = (j.Shipments || [])[0];
  if (j.HasErrors || !sh || sh.HasErrors || !sh.ID) fail('أرامكس رفضت الشحنة: ' + (notes(j) || 'من غير تفاصيل'));
  return { awb: String(sh.ID), labelUrl: sh.ShipmentLabel?.LabelURL || null };
}
// رابط البوليصة من جديد (لو الرابط القديم خلص)
export async function aramexLabel(s, awb) {
  const j = await call('Shipping/Service_1_0.svc/json/PrintLabel', { ClientInfo: clientInfo(s), ShipmentNumber: String(awb), ProductGroup: null, OriginEntity: clientInfo(s).AccountEntity, LabelInfo: { ReportID: Number(s.reportId) || 9729, ReportType: 'URL' }, Transaction: tx('') });
  if (j.HasErrors) fail('أرامكس مارجعتش البوليصة: ' + (notes(j) || ''));
  return j.ShipmentLabel?.LabelURL || null;
}
