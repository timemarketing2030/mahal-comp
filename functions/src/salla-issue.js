// إصدار بوليصات سلة من المنصة بصلاحية الطلبات بس (من غير متصفح):
// القواعد كلها من إعدادات البراند (brand.rules، شوف src/core/rules.js):
// 1) لو شركة الشحن من اللي بتتحول (rules.convertMatch، مش الدولي) → نغيّرها للشركة المحددة بنفس سعر الشحن قبل الإصدار.
// 2) «إنشاء بوليصة شحن» من أوامر الطلبات في سلة (POST orders/actions create_shipping_policy).
// الطلبات اللي بتتصدر هي اللي في مرحلة «بانتظار الإصدار» في لوحة الطلبات، وبنفحصها تاني هنا بقواعد البراند.
import { pickupShip, sallaAttribution, sallaOrderUrl } from './normalize/salla.js';
import { slimItems } from './item-options.js';
import { TEAM_MADE, orderOrigin } from './order-origin.js';
import { getFirestore } from 'firebase-admin/firestore';
import { resolveSecret } from './sync.js';
import { RULE_DEFAULTS, matcher } from './rules.js';
import { locate } from './national-address.js';
import { ADDRESS_KINDS, addressProblem, addressRejected, dropAddressFlags, handoffView, liveIncomplete } from './handoff.js';

const API = 'https://api.salla.dev/admin/v2/';
// الحالات اللي ينفع نصدر منها بس؛ أي حالة تانية (تم التنفيذ، جاري التوصيل...) يبقى اتصدر قبل كده أو مش جاهز.
const ISSUABLE = new Set(['under_review', 'in_progress']);
export async function relay() {
  const r = (await getFirestore('mahal').doc('workspaces/mahal/secrets/_salla_relay').get()).data();
  if (!r?.url) throw new Error('الوسيط مش متسجّل');
  return r;
}
// نفس الترتيب، بس n في نفس الوقت
export async function inBatches(list, n, fn) {
  const out = []; let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k]); } }));
  return out;
}
// القراية لو سلة قالت «براحة» (429) بتتعاد مرتين. الكتابة عمرها ما بتتعاد لوحدها
export async function salla(r, token, method, path, payload) {
  for (let i = 0; ; i++) {
    const out = await sallaOnce(r, token, method, path, payload);
    if (method !== 'get' || out.status !== 429 || i === 2) return out;
    await new Promise(ok => setTimeout(ok, salla.wait * (i + 1)));
  }
}
salla.wait = 2000;
async function sallaOnce(r, token, method, path, payload) {
  const res = await fetch(r.url, { method: 'POST', redirect: 'follow', signal: AbortSignal.timeout(60000), headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: r.key, url: API + path, token, method, payload }) });
  const out = await res.json().catch(() => null);
  if (!out) throw new Error('الوسيط ماردّش صح (' + res.status + ')');
  return out; // {status, body}
}
// رسالة سلة + الحقول اللي رفضتها (alert.invalid_fields لوحدها مابتقولش الناقص إيه)
export const errMsg = b => {
  if (!b) return '';
  const base = b.error?.message || b.message || JSON.stringify(b.error || b).slice(0, 200);
  const f = b.error?.fields || b.fields;
  const det = f && typeof f === 'object' ? Object.entries(f).map(([k, v]) => k + ': ' + (Array.isArray(v) ? v.join('، ') : String(v))).join(' · ') : '';
  return det ? base + ' — ' + det.slice(0, 300) : base;
};
// عنوان الشحن بالشكل اللي «تعديل الطلب» في سلة بيطلبه، من تفاصيل الطلب (لو فيها أرقام الدولة والمدينة)
// العنوان في تفاصيل الطلب: shipments[].ship_to (الشكل الجديد) أو shipping.address/ship_to (القديم)
export const addrOf = det => det?.shipping?.address || det?.ship_to || det?.shipping?.ship_to || (det?.shipments || []).find(x => x?.ship_to)?.ship_to || null;
export function shipToOf(det) {
  const a = addrOf(det);
  if (!a) return null;
  const num = v => (v && typeof v === 'object' ? v.id : v);
  const country = num(a.country_id ?? a.country), city = num(a.city_id ?? a.city);
  if (!Number(country) || !Number(city)) return null;
  const out = { country: Number(country), city: Number(city) };
  const d = num(a.district_id ?? a.district); if (Number(d)) out.district = Number(d);
  for (const k of ['block', 'street_number', 'postal_code', 'short_address', 'building_number', 'additional_number']) if (a[k]) out[k] = String(a[k]);
  const line = a.address_line || a.shipping_address || a.address;
  if (line) { out.address = String(line); out.address_line = String(line); }
  const g = a.geo_coordinates || (a.latitude ? { lat: a.latitude, lng: a.longitude } : null);
  if (g?.lat) out.geo_coordinates = { lat: Number(g.lat), lng: Number(g.lng) };
  return out;
}

// استلام من الفرع؟ شحنة الطلب في سلة هي المرجع (type: pickup أو شركة شحن اسمها «الاستلام من الفرع»)، والعلامات بديل لو الشحنة ماوصلتش.
export function isPickup(found, shipments, flags = '') {
  const list = (Array.isArray(shipments) ? shipments : []).filter(s => s?.type && s.type !== 'return');
  if (list.length) return list.some(pickupShip);
  return !!found?.features?.pickable || /pickup/i.test(found?.shipping?.type || found?.delivery_method || '') || /استلام (من )?(ال)?فرع/.test(String(flags || ''));
}
const amountOf = found => Number(found?.total?.amount ?? found?.amounts?.total?.amount ?? 0) || 0;
const isMirror = (found, rules) => (rules.mirrorPrice === 'real' ? !!rules.mirrorStatusId && String(found?.status?.customized?.id || found?.status?.id || '') === String(rules.mirrorStatusId) : amountOf(found) > 0 && amountOf(found) <= 1);
// طلب الاستلام مدفوع ولا لأ، والباقي على العميل وقت الاستلام
export function payState(found, rules = RULE_DEFAULTS, bankOk = false) {
  const total = amountOf(found), pay = String(found?.payment_method || ''), rem = found?.payment_actions?.remaining_action;
  if (rem?.has_remaining_amount) return { paid: false, due: Number(rem.remaining_amount?.amount ?? rem.remaining_amount) || total };
  const unpaid = total > 0 && (found?.is_pending_payment || /^cod$|cash_on_delivery|^waiting$/i.test(pay) || (/bank/i.test(pay) && !bankOk && !isMirror(found, rules)));
  return unpaid ? { paid: false, due: total } : { paid: true, due: 0 };
}

// طلب عمله حد من الفريق من لوحة المتجر (غالبًا إكمال طلب)، مش العميل من المتجر: تأكيد تحويله من الفريق نفسه
// قرار الفريق على الطلب ده: «متأكد» بيخليه جاهز، و«محتاج المالك» بيرجّعه لتأكيد المالك زي طلب العميل
const teamSaid = (done, what) => !!done?.teamTransfer && (done.teamTransfer.decision || 'sure') === what;
export const teamMade = (found, rules = RULE_DEFAULTS) => rules.bankTeam !== 'owner' && found?.source === 'merchant-dashboard';

// ليه الطلب مايتصدرش حسب قواعد البراند (أو null). found = الطلب من سلة، o = سطره في لوحة الطلبات.
export function holdReason(found, o, rules = RULE_DEFAULTS, bankOk = false) {
  if (o.note?.hold) return `موقوف من المنصة: ${o.note.text || 'من غير سبب'}${o.note.byName ? ' — ' + o.note.byName : ''}`;
  const flags = String(o.flags || ''), courier = String(o.courier || ''), pay = String(found.payment_method || '');
  const intl = matcher(rules.internationalMatch);
  const mirror = isMirror(found, rules);
  // الاستلام من الفرع مالوش شحن ولا عنوان ولا تحصيل مع المندوب، فقواعد الدفع عند الاستلام والدولي والعنوان مش عليه
  const pickup = o.pickup ?? isPickup(found, null, flags);
  if (pickup && rules.pickup === 'hold') return 'استلام من الفرع — مستني قرار';
  if (rules.bank === 'hold' && /bank/i.test(pay) && !mirror && !bankOk) return teamMade(found, rules) ? 'تحويل بنكي — الطلب معمول من الفريق، مستني تأكيدهم' : 'تحويل بنكي — مستني تأكيد المالك إن الفلوس وصلت';
  if (!pickup && rules.cod === 'hold' && (/^cod$|cash_on_delivery/i.test(pay) || /دفع عند الاستلام/.test(flags))) return 'دفع عند الاستلام — مايتصدرش';
  if (!pickup && rules.international === 'hold' && ((intl && intl.test(courier)) || /شحن دولي/.test(flags))) return 'شحن دولي — مايتصدرش لحد ما شركة الدولي تتفعّل';
  if (rules.fraud === 'hold' && /احتيال/.test(flags)) return 'عليه «تنبيه احتيال» — مستني قرار مدير النظام';
  if (rules.gift === 'hold' && /إهداء|اهداء|🎁/.test(flags)) return 'إهداء — مستني رسالة الدعم';
  if (!pickup && rules.address === 'hold' && /عنوان ناقص/.test(flags)) return 'عنوان ناقص — مستني العميل يكمّل العنوان الوطني (رسالة الدعم جاهزة)';
  return null;
}

// المستني الإصدار من سلة نفسها دلوقتي (آخر 150 طلب، الأحدث الأول): عشان طلب لسه ماتسحبش للمنصة مايقعش من القايمة.
// known (Map): الطلب زي ما سلة رجّعته، عشان المعاينة ماتدوّرش عليه برقمه تاني.
export async function pendingOnSalla(db, WS, brandId, days = 30, known = null) {
  const sec = await resolveSecret((await db.doc(`${WS}/secrets/${brandId}_salla`).get()).data());
  if (!sec?.accessToken) return null;
  const r = await relay(), cut = Date.now() - days * 864e5, out = [];
  const pages = [1, 2, 3].map(page => salla(r, sec.accessToken, 'get', `orders?per_page=50&page=${page}`).catch(error => ({ error })));
  for (let page = 1; page <= 3; page++) {
    const l = await pages[page - 1];
    if (l.error) { if (page === 1) throw l.error; return out; }
    if (l.status !== 200) return page === 1 ? null : out;
    const list = l.body?.data || [];
    for (const x of list) {
      const at = x.date?.date ? new Date(x.date.date.replace(' ', 'T') + '+03:00') : null;
      if (ISSUABLE.has(x.status?.slug || '')) out.push({ ref: String(x.reference_id), customer: x.customer?.full_name?.trim() || '', city: x.customer?.city || '', total: Number(x.total?.amount || 0),
        at: at ? at.toISOString() : null, flags: [x.features?.has_suspicious_alert && 'تنبيه احتيال', x.features?.is_international && 'شحن دولي', x.features?.pickable && 'استلام من الفرع'].filter(Boolean).join(' '),
        items: slimItems(x.items) });
      if (ISSUABLE.has(x.status?.slug || '')) known?.set(String(x.reference_id), x);
    }
    const last = list[list.length - 1]?.date?.date;
    if (list.length < 50 || (last && new Date(last.replace(' ', 'T') + '+03:00').getTime() < cut)) break;
  }
  return out;
}

export function isTarget(courier, rules) {
  const c = String(courier || ''), n = String(rules?.convertToName || '').trim();
  return !!c && ((!!n && c.includes(n)) || (!!rules?.convertToId && c.includes(String(rules.convertToId))));
}

// اسم شركة الشحن من بيانات الطلب، بأي شكل من أشكال سلة (الشحنة المرتجعة مش هي شركة التوصيل)
export const courierOf = x => x?.shipping?.company?.name || (typeof x?.shipping?.company === 'string' ? x.shipping.company : '')
  || (Array.isArray(x?.shipments) ? x.shipments : []).find(s => s?.courier_name && s.type !== 'return')?.courier_name || '';

// رقم بوليصة شغالة على الطلب في سلة (الملغية والمرتجعة مابتتحسبش)
export const liveTracking = shipments => { const s = (Array.isArray(shipments) ? shipments : []).find(x => x && x.type !== 'return' && !/cancel/i.test(String(x.status?.slug || x.status || '')) && Number(x.tracking_number || x.shipping_number) !== 0 && (x.tracking_number || x.shipping_number));
  return s ? String(s.tracking_number || s.shipping_number) : ''; };
// علامات الفرز من سلة نفسها دلوقتي، بتتضاف للمتخزن عندنا
export function liveFlags(found, shipments) {
  const to = (Array.isArray(shipments) ? shipments : []).find(x => x?.type !== 'return' && x?.ship_to)?.ship_to || {};
  return [found?.features?.has_suspicious_alert && 'تنبيه احتيال', (found?.features?.is_international || (to.country_code && String(to.country_code).toUpperCase() !== 'SA')) && 'شحن دولي'].filter(Boolean);
}

// عنوان مكتوب كامل بس من غير نقطة على الخريطة (سلة بترجّع latitude/longitude = 0): سلة بترفض تحويل الشركة عليه بـ ship_to.geo_coordinates.
// النقطة بتتجاب من العنوان الوطني المختصر لو البراند رابط «العنوان الوطني»، وإلا بتتحدد من خريطة سلة. مابنخمّنش إحداثيات.
const GEO_FIELD = /geo_coordinates|الكود الجغرافي/i;
export const pointMissing = shipTo => !!shipTo && !shipTo.geo_coordinates;
export const pointMsg = (shipTo, name) => `العنوان مكتوب بس مالوش نقطة على الخريطة، وسلة محتاجاها عشان تحوّله لـ${name}. افتح الطلب في سلة ← «تعديل عنوان التوصيل» ← دوّر في الخريطة ${shipTo?.short_address ? `بـ ${shipTo.short_address}` : 'بالحي والمدينة'} ← اتأكد من المدينة والحي ← احفظ، وارجع حدّث وصدّره من هنا`;
const ADDRESS_FIELD = /ship_to|address|العنوان|الجغرافي|الحي|district/i;
// تحويل طلب واحد لشركة الشحن البديلة، وبعده بنتأكد من سلة نفسها إن الطلب فضل «شحن» على الشركة الصح بنفس الإجمالي.
// مابنبعتش branch_id: مع delivery_method=shipping الطلب 307692261 اتقلب «استلام من الفرع» واتمسح عنوانه (2026-12-22)،
// وكود تعديل التوصيل في لوحة سلة فيه courier_id وshipping_cost وship_to ومفيهوش branch_id. استنتاج، ماتأكدش بتحويل حقيقي لسه.
// call(method, path, body) = نداء سلة. بيرجّع {ok, msg, flipped, status}. flipped = سلة غيّرت نوع التوصيل أو الشركة غلط.
export async function convertOrder(call, { id, target, name, shippingCost, shipTo, total }, rules) {
  const u = await call('put', 'orders/' + id, { delivery_method: 'shipping', courier_id: target, shipping_cost: shippingCost, ship_to: shipTo });
  if (u.status >= 300 && pointMissing(shipTo) && GEO_FIELD.test(errMsg(u.body))) return { ok: false, status: u.status, address: true, noPoint: true, msg: pointMsg(shipTo, name) };
  if (u.status >= 300) return { ok: false, status: u.status, address: ADDRESS_FIELD.test(errMsg(u.body)), msg: `تحويل الشركة لـ${name} اترفض: ` + errMsg(u.body) };
  const s = (await call('get', `orders/${id}/shipments`).catch(() => null))?.body?.data;
  const list = Array.isArray(s) ? s.filter(x => x?.type !== 'return') : [];
  const d = u.body?.data || {};
  if (list.some(x => x.type === 'pickup') || d.delivery_method === 'pickup' || d.features?.pickable) {
    return { ok: false, status: u.status, flipped: true, msg: `سلة قلبت الطلب «استلام من الفرع» وهو بيتحول لـ${name} — مايتصدرش. رجّعه «شحن وتوصيل» من صفحة الطلب في سلة` };
  }
  const courier = courierOf({ shipments: list });
  if (!courier || !(isTarget(courier, rules) || list.some(x => Number(x.courier_id) === Number(target)))) {
    return { ok: false, status: u.status, flipped: !!courier, msg: courier ? `الطلب لسه على «${courier}» بعد التحويل لـ${name} — مايتصدرش، راجعه في سلة` : `مقدرتش أتأكد من سلة إن الطلب اتحول لـ${name} — مايتصدرش، راجعه في سلة وبعدين اعمل تحديث` };
  }
  const after = Number(d.amounts?.total?.amount ?? d.total?.amount ?? NaN);
  if (total && Number.isFinite(after) && Math.abs(after - total) > 0.01) {
    return { ok: false, status: u.status, msg: `اتحول لـ${name} بس الإجمالي اتغير من ${total} لـ ${after} — مايتصدرش، راجع سعر الشحن في سلة` };
  }
  return { ok: true, status: u.status };
}

// عنوان الطلب بالشكل اللي سلة عايزاه: لو التفاصيل فيها أسامي الدولة والمدينة بس، بنجيب أرقامهم من سلة
// تفاصيل الطلب اللي سلة بتديها لتطبيقنا مافيهاش العنوان، بس orders/{id}/shipments (صلاحية الطلبات) فيها ship_to
export async function withShipments(r, token, det) {
  if (!det?.id || addrOf(det)) return det;
  const s = (await salla(r, token, 'get', `orders/${det.id}/shipments`).catch(() => null))?.body?.data;
  return Array.isArray(s) && s.length ? { ...det, shipments: s } : det;
}
async function resolveShipTo(r, token, det0) {
  const det = await withShipments(r, token, det0);
  const direct = shipToOf(det);
  if (direct) return direct;
  const a = addrOf(det);
  if (!a) return null;
  const nm = v => String((v && typeof v === 'object' ? v.name : v) || '').trim();
  const same = (x, n) => !!n && [x.name, x.name_en, x.code, x.name_ar].some(v => String(v || '').trim().toLowerCase() === n.toLowerCase());
  const cn = nm(a.country), code = String(a.country_code || '').toUpperCase(), cityN = nm(a.city);
  const cs = (await salla(r, token, 'get', 'countries?per_page=300').catch(() => null))?.body?.data || [];
  const country = cs.find(x => (code && String(x.code || x.iso_code || '').toUpperCase() === code) || same(x, cn));
  if (!country || !cityN) return null;
  let city = null;
  for (let page = 1; page <= 10 && !city; page++) {
    const l = (await salla(r, token, 'get', `countries/${country.id}/cities?per_page=100&page=${page}`).catch(() => null))?.body?.data || [];
    city = l.find(x => same(x, cityN));
    if (l.length < 100) break;
  }
  if (!city) return null;
  return shipToOf({ ship_to: { ...a, country_id: country.id, city_id: city.id, district: typeof a.district === 'object' ? a.district : undefined } });
}

// الطلب في سلة برقمه + شحناته (لينك الطلب والتأكد من العنوان بعد ما خدمة العملاء تعدّله)
export async function sallaOrderByRef(db, WS, brandId, ref) {
  const sec = await resolveSecret((await db.doc(`${WS}/secrets/${brandId}_salla`).get()).data());
  if (!sec?.accessToken) return null;
  const r = await relay(), l = await salla(r, sec.accessToken, 'get', 'orders?keyword=' + encodeURIComponent(ref));
  const order = (l.body?.data || []).find(x => String(x.reference_id) === String(ref));
  if (!order) return null;
  const s = await salla(r, sec.accessToken, 'get', `orders/${order.id}/shipments`);
  if (!(s.status < 300)) throw new Error('سلة ماردّتش بشحنة الطلب');
  return { order, shipments: s.body?.data || [], issuable: ISSUABLE.has(order.status?.slug || ''), admin: sallaOrderUrl(order.id) };
}

// orders: [{ref, courier}] من المنصة. المرجع سلة نفسها: شركة الشحن والعنوان ورقم البوليصة من شحنة الطلب دلوقتي،
// والمتخزن عندنا بديل بس لو سلة ماردّتش. notes: Map رقم الطلب ← ملاحظة التجهيز ({text, hold}). dryRun = خطة بس من غير أي تغيير.
export async function issueOnSalla(db, WS, brandId, orders, { dryRun = true, rules = RULE_DEFAULTS, bankOk = [], fraudOk = [], handoffs = new Map(), notes = new Map(), bundled = new Set(), relayInfo = null, origins = false, known = null } = {}) {
  const bankSet = new Set((bankOk || []).map(String)); // تحويلات المالك أكد إن فلوسها وصلت من زرار «اتأكد»
  const fraudSet = new Set((fraudOk || []).map(String)); // تنبيهات احتيال مدير النظام راجعها وقبلها
  const CONVERT = matcher(rules.convertMatch), KEEP = matcher(rules.internationalMatch), TARGET = Number(rules.convertToId) || 0;
  const sec = await resolveSecret((await db.doc(`${WS}/secrets/${brandId}_salla`).get()).data());
  if (!sec?.accessToken) throw new Error('سلة مش متوصلة للبراند ده');
  const r = relayInfo || await relay(), token = sec.accessToken;
  // لو تحويل قلب طلب قبل كده، التحويل الأوتوماتيك بيقف للبراند ده لحد ما السبب يتصلح (المستند ده بيتمسح)
  const breaker = db.doc(`${WS}/secrets/_salla_convert_${brandId}`);
  const convertStopped = !!(await breaker.get()).data()?.stopped;
  const natKey = (await db.doc(`${WS}/brands/${brandId}`).get()).data()?.channels?.find(c => c.type === 'national_address' && c.status === 'live' && c.secretKey)?.secretKey || null;
  let amazonList = null;
  // فحص طلب واحد (قراية بس). كل طلب محتاج نداءين لأربعة من سلة، فبنفحص كذا طلب مع بعض بدل واحد ورا التاني
  const check = async o => {
    const plan = [];
    const ref = String(o.ref).trim();
    if (/^\d{3}-\d{7}-\d{7}$/.test(ref)) { // طلب أمازون: بيتعمل له طلب في سلة باسم العميل وحالته «طلبات أمازون»
      const linked = String(o.flags || '').match(/طلب سلة\s*#?(\d{6,12})/);
      if (linked) { // ثريد الطلبات بيكتب رقم طلب سلة المقابل في الملاحظات
        const l = await salla(r, token, 'get', 'orders?keyword=' + linked[1]);
        const x = (l.body?.data || []).find(y => String(y.reference_id) === linked[1]);
        if (x && !ISSUABLE.has(x.status?.slug || '')) { plan.push({ ref, ok: false, skip: true, amazon: true, statusName: x.status?.name, msg: `اتعمل في سلة #${linked[1]} واتصدر` }); return plan; }
      }
      const mirrors = await (amazonList ||= (async () => { if (!rules.mirrorStatusId) return [];
        const l = await salla(r, token, 'get', `orders?status=${encodeURIComponent(rules.mirrorStatusId)}&per_page=50`);
        return (l.body?.data || []).filter(x => String(x.status?.customized?.id || x.status?.id) === String(rules.mirrorStatusId) || /أمازون/.test(x.status?.name || '')); })());
      const ph = String(o.phone || '').replace(/\D/g, '').slice(-9), nm = String(o.customer || '').trim().toLowerCase();
      const m = mirrors.find(x => { const c = x.customer || {}; const xp = String((c.mobile_code || '') + (c.mobile || '')).replace(/\D/g, '').slice(-9);
        const xn = String(c.full_name || c.name || [c.first_name, c.last_name].join(' ')).toLowerCase();
        return (ph && xp === ph) || (nm && xn.includes(nm)); });
      plan.push(m ? { ref, ok: false, skip: true, amazon: true, statusName: 'طلبات أمازون', msg: `اتعمل في سلة #${m.reference_id} واتصدر` }
                  : { ref, ok: false, amazon: true, msg: 'طلب أمازون — بيتصدر من مسار أمازون (إصدار استثنائي)' });
      return plan;
    }
    // المعاينة بتاخده من قايمة سلة اللي لسه مقروءة دلوقتي. الإصدار الفعلي بيسأل سلة عنه من جديد دايمًا
    const found = (dryRun && known?.get(ref)) || ((await salla(r, token, 'get', 'orders?keyword=' + encodeURIComponent(ref))).body?.data || []).find(x => String(x.reference_id) === ref);
    if (!found) {
      // متخزن عندنا وسلة مابترجعوش: نتأكد برقمه الداخلي. 404 بس يعني اتمسح؛ أي رد تاني ممكن يبقى عطل مؤقت فمانخرجوش من القايمة
      const gone = o.id && (await salla(r, token, 'get', 'orders/' + o.id).catch(() => null))?.status === 404;
      plan.push(gone ? { ref, id: o.id, ok: false, skip: true, step: 'find', status: 'deleted', statusName: 'ممسوح', msg: 'حالته في سلة «ممسوح»' }
                     : { ref, ok: false, step: 'find', msg: 'الطلب مش لاقيه في سلة' });
      return plan;
    }
    const status = found.status?.slug || '';
    // شحنة الطلب من سلة مرة واحدة لكل طلب لسه مستني الإصدار: منها الشركة والعنوان ورقم البوليصة
    const ship = ISSUABLE.has(status) ? await salla(r, token, 'get', `orders/${found.id}/shipments`).catch(() => null) : null;
    const ships = ship?.status < 300 && Array.isArray(ship.body?.data) ? ship.body.data : null;
    // سجل الطلب في سلة: بيتقري مرة واحدة لو احتجناه (مين عمل الطلب، ورفض العنوان)
    let hist = null; const history = () => hist ||= salla(r, token, 'get', `orders/${found.id}/histories`).catch(() => null);
    const makerName = async () => { const h = (await history())?.body?.data; return String((Array.isArray(h) ? h : []).at(-1)?.created_by?.name || '').trim(); };
    let det = null;
    let courier = courierOf({ shipments: ships }) || o.courier || courierOf(found);
    if (!courier && ISSUABLE.has(status)) { det = (await salla(r, token, 'get', 'orders/' + found.id).catch(() => null))?.body?.data || null; courier = courierOf(det); }
    if (det && ships?.length) det = { ...det, shipments: ships };
    const extra = ISSUABLE.has(status) ? liveFlags(found, ships).filter(x => !String(o.flags || '').includes(x)) : [];
    o = { ...o, courier, tracking: o.tracking || liveTracking(ships), flags: [o.flags, ...extra].filter(Boolean).join(' '), note: notes.get(ref) || null };
    const hx = handoffs.get(ref), did = hx?.done || {}, made = teamMade(found, rules) && /bank/i.test(found.payment_method || ''), askOwner = made && teamSaid(did, 'owner'), team = made && !askOwner;
    const bankOkd = bankSet.has(ref) || (team && teamSaid(did, 'sure')); // «متأكد» من الفريق على طلب عملوه هم = تأكيد
    const pickup = o.pickup = isPickup(found, ships, o.flags), pay = pickup ? payState(found, rules, bankOkd) : null;
    const cu = found.customer || det?.customer || {};
    // اسم الشركة البديلة نفسها ممكن يطابق قاعدة التحويل (سحاب اسمها «سحاب للحلول اللوجستية» و«لوجست» في القاعدة)، فاللي عليها أصلًا مابيتحولش
    const needsConvert = c => !!CONVERT && !isTarget(c, rules) && CONVERT.test(c || '') && !(KEEP && KEEP.test(c || ''));
    const convert = !pickup && needsConvert(o.courier);
    // خدمة العملاء خلصت العنوان: العلامة المتخزنة قديمة، فالمرجع العنوان اللي في سلة دلوقتي
    if (ISSUABLE.has(status) && ADDRESS_KINDS.some(k => did[k]) && dropAddressFlags(o.flags) !== String(o.flags || '').trim()) {
      if (ship?.status < 300 && !addressProblem(found, ships)) o = { ...o, flags: dropAddressFlags(o.flags) };
    }
    const item = { ref, id: found.id, courier: o.courier || '', convert, convertTo: convert ? rules.convertToName || '' : '', status, statusName: found.status?.name || status,
      customer: o.customer || cu.full_name || [cu.first_name, cu.last_name].filter(Boolean).join(' ') || '', phone: String((cu.mobile_code || '') + (cu.mobile || '')).replace(/\D/g, '') || o.phone || '',
      city: o.city || cu.city || '', total: Number(found.total?.amount ?? found.amounts?.total?.amount ?? o.total ?? 0) || 0, pay: found.payment_method || '', items: o.items || null, at: o.at || null, flags: String(o.flags || ''),
      admin: sallaOrderUrl(found.id), handoff: handoffView(hx), note: o.note, ...(pickup ? { pickup: true, ...pay } : {}) };
    // الحالة في سلة الأول: طلب اتصدر أو اتشحن مايتعرضش كـ«مستني تأكيد التحويل» ولا أي انتظار تاني
    const hold = ISSUABLE.has(status) ? holdReason(found, o, { ...rules, ...(did.gift ? { gift: 'issue' } : {}), ...(fraudSet.has(ref) ? { fraud: 'issue' } : {}), ...(askOwner ? { bankTeam: 'owner' } : {}) }, bankOkd) : null;
    // عند خدمة العملاء: مستني «تم»، إلا لو المالك أكد التحويل بنفسه في النص
    const atSupport = hx?.open && !(['transfer', 'teamTransfer'].includes(hx.open.kind) && bankSet.has(ref)) ? hx.open : null;
    if (askOwner && /تأكيد المالك/.test(hold || '')) item.askedBy = did.teamTransfer.assigneeName || 'الفريق';
    if (team && /مستني تأكيدهم/.test(hold || '')) { // حتى لو عند خدمة العملاء. مين اللي عمله: أول سطر في سجل الطلب
      item.teamMade = true; item.teamBy = await makerName();
    }
    if (!ISSUABLE.has(status)) { item.ok = false; item.skip = true; item.msg = 'حالته في سلة «' + item.statusName + '» — غالبًا اتصدر قبل كده'; }
    else if (pickup && bundled.has(ref)) { item.ok = false; item.skip = true; item.msg = 'استلام من الفرع — عند المحل'; }
    else if (atSupport) { item.ok = false; item.skip = true; item.msg = `عند خدمة العملاء (${atSupport.assigneeName}) — ${atSupport.label}`; }
    else if (hold) { item.ok = false; item.skip = true; item.msg = hold; }
    else if (!pickup && !o.courier) { item.ok = false; item.skip = true; item.msg = 'شركة الشحن مش ظاهرة في شحنة الطلب في سلة — مايتصدرش عشان مايطلعش على شركة غلط'; }
    else if (convert && !TARGET) { item.ok = false; item.skip = true; item.msg = 'الشركة دي المفروض تتحول بس رقم الشركة البديلة مش متحدد في قواعد البراند'; }
    else if (o.tracking) { item.ok = false; item.skip = true; item.msg = 'ليه بوليصة قبل كده (' + o.tracking + ')'; }
    else if (!ISSUABLE.has(status)) { item.ok = false; item.skip = true; item.msg = 'حالته في سلة «' + item.statusName + '» — غالبًا اتصدر قبل كده'; }
    if (item.convert && item.ok !== false && !item.skip && convertStopped) {
      item.ok = false; item.skip = true; item.manual = sallaOrderUrl(found.id);
      item.msg = `حوّله لـ${rules.convertToName || 'الشركة البديلة'} من صفحة الطلب في سلة (قلم «شركة التوصيل»، بنفس سعر الشحن)، وبعدها اعمل تحديث هنا وصدّره`;
    }
    if (item.convert && item.ok !== false && !item.skip) { // التحويل محتاج عنوان الشحن؛ لو سلة مابتديهوش لتطبيقنا نقول من المعاينة
      const dd = det || (await salla(r, token, 'get', 'orders/' + found.id).catch(() => null))?.body?.data || null;
      if (!(await resolveShipTo(r, token, dd))) { item.ok = false; item.skip = true; item.manual = sallaOrderUrl(found.id);
        item.msg = `محتاج يتحول لـ${rules.convertToName || 'الشركة البديلة'} من صفحة الطلب في سلة (عنوان الشحن ناقص أو مش متعرّف في سلة)، وبعدها يتصدر من هنا`; }
    }
    // طلب شحن سلة قلبته استلام وهو بيتحول لشركة تانية: مايتعاملش كاستلام حقيقي
    if (pickup && item.ok !== false && !item.skip && (await db.doc(`${WS}/secrets/_salla_ship_${brandId}_${found.id}`).get()).data()?.flipped) {
      item.ok = false; item.skip = true; item.flipped = true; item.manual = sallaOrderUrl(found.id);
      item.msg = 'كان شحن واتقلب «استلام من الفرع» وقت تحويل الشركة — رجّعه «شحن وتوصيل» من صفحة الطلب في سلة';
    }
    // جاهز؟ نتأكد إن عنوانه في سلة مش ناقص، وإن سلة مارفضتوش قبل كده بسبب العنوان (وقت التحويل أو الإصدار)
    if (!pickup && item.ok !== false && !item.skip) {
      const [hs, was] = await Promise.all([history(),
        convert ? db.doc(`${WS}/secrets/_salla_ship_${brandId}_${found.id}`).get().then(d => d.data(), () => null) : null]);
      const fixedAt = ADDRESS_KINDS.map(k => did[k]?.doneAt).filter(Boolean).sort().pop() || null;
      // الرفض كان عشان نقطة الخريطة: لو اتحددت خلاص الرفض القديم اتحل، ولو لسه مانعيدش محاولة هتترفض تاني
      const to = was?.noPoint ? shipToOf({ shipments: ships || [] }) : null, stillNoPoint = pointMissing(to), pointFixed = !!to && !stillNoPoint;
      const geoFail = was?.geoFail && was.shipTo?.short_address === to?.short_address ? was.geoFail : null; // العنوان اتغير في سلة = نجرّب تاني
      if (stillNoPoint && (!natKey || geoFail)) { item.ok = false; item.skip = true; item.manual = sallaOrderUrl(found.id); item.msg = (geoFail ? geoFail + '. ' : '') + pointMsg(to, rules.convertToName || 'الشركة البديلة'); }
      else if (rules.address === 'hold' && ships && liveIncomplete(ships)) { item.ok = false; item.skip = true; item.msg = 'عنوان ناقص في سلة — حوّله لخدمة العملاء تكمّله من العميل'; }
      else if ((was?.addressFail && !pointFixed && !stillNoPoint && !(fixedAt && Date.parse(fixedAt) > (was.at?.toMillis?.() || 0))) || (Array.isArray(hs?.body?.data) && addressRejected(hs.body.data, fixedAt))) item.addressIssue = 'سلة رفضت الطلب ده قبل كده بسبب العنوان';
    }
    // جه منين وعن طريق مين (للعرض بس، مابيأثرش على الإصدار). طلب لسه تفاصيله ماوصلتش للمنصة: مصدره من سلة
    if (origins && dryRun && ISSUABLE.has(status)) {
      let a = o.attribution;
      const team = TEAM_MADE.test(found.source || ''), mirror = isMirror(found, rules);
      if (!a?.source && !team) a = sallaAttribution((await salla(r, token, 'get', 'orders/' + found.id).catch(() => null))?.body?.data?.source_details);
      item.origin = orderOrigin({ attribution: a, coupons: o.coupons, made: team, mirror, maker: team && !mirror ? await makerName() : '', rep: o.rep });
    }
    plan.push(item);
    return plan;
  };
  const plan = (await inBatches(orders, 4, check)).flat();
  if (dryRun) return { dryRun: true, plan };

  const name = rules.convertToName || 'الشركة البديلة';
  let stopped = false;
  for (const p of plan.filter(p => p.id && p.convert && !p.skip)) {
    if (stopped) { p.ok = false; p.step = 'convert'; p.msg = `ماتحولش: التحويل الأوتوماتيك لـ${name} وقف بعد مشكلة في الطلب اللي قبله. الطلب ده زي ما هو`; continue; }
    const d = (await salla(r, token, 'get', 'orders/' + p.id).catch(() => null))?.body?.data || null;
    p.manual = sallaOrderUrl(d?.id);
    const to = d && await resolveShipTo(r, token, d);
    if (!to) {
      p.ok = false; p.step = 'convert';
      p.msg = `تحويل الشركة لـ${name} محتاج عنوان الشحن، وماعرفناش نقراه من شحنة الطلب في سلة. حوّله من صفحة الطلب في سلة (قلم «شركة التوصيل») وبعدين صدّره من هنا`;
      continue;
    }
    // نفس تكلفة الشحن اللي العميل دفعها (والمجاني 0)
    const shippingCost = Number(d.amounts?.shipping_cost?.amount ?? d.amounts?.shipping_cost ?? 0) || 0;
    // نسخة من العنوان قبل التعديل في مكان مقفول، عشان لو سلة مسحته نقدر نرجّعه. بتتمسح أول ما التحويل ينجح.
    const backup = db.doc(`${WS}/secrets/_salla_ship_${brandId}_${p.id}`);
    let geoFail = null, geoWhy = '';
    if (natKey && pointMissing(to)) {
      try { to.geo_coordinates = await locate((await db.doc(`${WS}/secrets/${natKey}`).get()).data()?.apiKey, to); }
      catch (e) { geoWhy = e.userMessage || 'تحديد النقطة فشل'; if (e.final) geoFail = geoWhy; }
    }
    await backup.set({ ref: p.ref, shipTo: to, shippingCost, courier: p.courier, at: new Date() });
    const c = await convertOrder((m, path, body) => salla(r, token, m, path, body), { id: p.id, target: TARGET, name, shippingCost, shipTo: to, total: p.total }, rules);
    p.convertStatus = c.status;
    if (c.ok) { p.manual = null; await backup.delete().catch(() => null); continue; }
    p.ok = false; p.step = 'convert'; p.msg = (c.noPoint && geoWhy ? geoWhy + '. ' : '') + c.msg;
    if (c.address) await backup.set({ addressFail: true, noPoint: !!c.noPoint, geoFail }, { merge: true }).catch(() => null);
    if (c.flipped) { stopped = true; await backup.set({ flipped: true }, { merge: true }).catch(() => null); p.msg += '. (العنوان القديم محفوظ، والتحويل الأوتوماتيك وقف لحد المراجعة)'; await breaker.set({ stopped: true, ref: p.ref, msg: c.msg, at: new Date() }); }
  }
  // الاستلام من الفرع مالوش بوليصة: بيظهر في «تجهيز المحل» (pickups.js) من غير ما نبعت لسلة حاجة
  for (const p of plan.filter(p => p.id && p.pickup && p.ok !== false && !p.skip)) { p.ok = true; p.step = 'pickup'; p.msg = 'راح لتجهيز المحل'; }
  const ids = plan.filter(p => p.id && p.ok !== false && !p.pickup).map(p => p.id);
  if (!ids.length) return { plan, issued: 0 };
  const a = await salla(r, token, 'post', 'orders/actions', { operations: [{ action_name: 'create_shipping_policy' }], filters: { order_ids: ids } });
  const ops = a.body?.data || [];
  for (const p of plan.filter(p => ids.includes(p.id))) {
    p.ok = a.status < 300 && a.body?.success !== false;
    p.step = 'issue'; p.msg = p.ok ? (ops[0]?.status || 'اتبعت') : ('الإصدار اترفض: ' + errMsg(a.body));
  }
  if (rules.afterStatus === 'in_progress') { // قاعدة البراند: الطلب يرجع «قيد التنفيذ» بعد الإصدار بدل «تم التنفيذ»
    for (const p of plan.filter(p => p.ok && p.step === 'issue')) {
      const s2 = await salla(r, token, 'post', `orders/${p.id}/status`, { slug: 'in_progress' }).catch(e => ({ status: 599, body: { message: e.message } }));
      if (s2.status >= 300) p.msg += ' · الحالة مارجعتش «قيد التنفيذ»: ' + errMsg(s2.body);
    }
  }
  return { plan, issued: ids.length, actionStatus: a.status, operations: ops };
}

// رفض الإصدار بسبب رصيد محفظة الشحن؟ (سلة مابتديش الرصيد في الـ API، فده الإنذار الوحيد اللي المنصة تقدر تشوفه)
const LOW_BALANCE = /رصيد|المحفظ|محفظة|insufficient|balance|wallet|top.?up|اشحن/i;
export function lowBalanceRefs(out = {}) {
  const ops = JSON.stringify(out.operations || []);
  const bad = (out.plan || []).filter(p => p.ok === false && !p.skip && LOW_BALANCE.test(p.msg || ''));
  if (bad.length) return bad.map(p => String(p.ref));
  return LOW_BALANCE.test(ops) && /fail|error|reject|فشل|رفض/i.test(ops) ? (out.plan || []).filter(p => p.step === 'issue').map(p => String(p.ref)) : [];
}
