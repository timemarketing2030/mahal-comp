import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createVerify } from 'node:crypto';
import { normalizeTrendyolOrder, normalizeNoonOrder, normalizeAmazonOrder } from '../src/normalize/marketplaces.js';
import { noonJwt, parseNoonKey, trendyolHeaders } from '../src/marketplaces.js';

test('trendyol package → unified order', () => {
  const o = normalizeTrendyolOrder({ shipmentPackageId: 991, orderNumber: '10001', shipmentPackageStatus: 'Shipped', orderDate: 1797700000000,
    lastModifiedDate: 1797710000000, currencyCode: 'SAR', packageTotalPrice: 180, packageTotalDiscount: 20,
    lines: [{ stockCode: 'OUD1', productName: 'عود', quantity: 2, lineUnitPrice: 100, lineGrossAmount: 200, barcode: 'B1' }],
    shipmentAddress: { city: 'Riyadh', countryCode: 'SA' }, cargoTrackingNumber: 777, cargoProviderName: 'Aramex' }, { brandId: 'ajdad' });
  assert.equal(o.id, 'trendyol_991'); assert.equal(o.status, 'shipped'); assert.equal(o.total, 180); assert.equal(o.discount, 20);
  assert.equal(o.items[0].sku, 'OUD1'); assert.equal(o.shipping.tracking, '777'); assert.equal(o.customer.city, 'Riyadh');
  assert.equal(o.checks.international, false);
});

test('noon FBPI order status from items', () => {
  const base = { fbpi_order_nr: 'F1', mp_order_nr: 'N123', currency_code: 'SAR', order_created_at: '2026-12-20T10:00:00Z', mp_country_code: 'SA', customer_country_code: 'SA' };
  const a = normalizeNoonOrder({ ...base, items: [{ partner_sku: 'X', mp_status: 'MP_ITEM_STATUS_CONFIRMED', integration_status: 'INTEGRATION_ITEM_STATUS_SHIPPED', delivered_invoice_price: 50 },
    { partner_sku: 'Y', mp_status: 'MP_ITEM_STATUS_CANCELLED', delivered_invoice_price: 30 }] }, { brandId: 'b' });
  assert.equal(a.status, 'shipped'); assert.equal(a.total, 50); assert.equal(a.number, 'N123');
  const c = normalizeNoonOrder({ ...base, items: [{ mp_status: 'MP_ITEM_STATUS_CANCELLED', delivered_invoice_price: 10 }] }, { brandId: 'b' });
  assert.equal(c.status, 'cancelled');
});

test('amazon order + items', () => {
  const o = normalizeAmazonOrder({ AmazonOrderId: '403-1', OrderStatus: 'Unshipped', PurchaseDate: '2026-12-20T08:00:00Z', LastUpdateDate: '2026-12-20T09:00:00Z',
    OrderTotal: { Amount: '115.00', CurrencyCode: 'SAR' }, FulfillmentChannel: 'MFN', PaymentMethod: 'Other', ShippingAddress: { City: 'Jeddah', CountryCode: 'SA' },
    _items: [{ SellerSKU: 'S1', Title: 'دهن', QuantityOrdered: 2, ItemPrice: { Amount: '100.00' }, ItemTax: { Amount: '15.00' }, ShippingPrice: { Amount: '0' } }] }, { brandId: 'ajdad' });
  assert.equal(o.id, 'amazon_403-1'); assert.equal(o.status, 'new'); assert.equal(o.total, 115); assert.equal(o.tax, 15);
  assert.equal(o.items[0].price, 50); assert.equal(o.customer.name, null); assert.equal(o.customer.city, 'Jeddah');
});

test('noon JWT is RS256 with sub/iat/jti', () => {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const k = parseNoonKey(JSON.stringify({ key_id: 'kid1', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), project_code: 'PRJ1' }));
  const jwt = noonJwt(k, 1797700000123);
  const [h, b, sig] = jwt.split('.');
  assert.equal(JSON.parse(Buffer.from(h, 'base64url')).alg, 'RS256');
  const body = JSON.parse(Buffer.from(b, 'base64url'));
  assert.equal(body.sub, 'kid1'); assert.equal(body.iat, 1797700000); assert.ok(body.jti);
  assert.ok(createVerify('RSA-SHA256').update(`${h}.${b}`).verify(publicKey, sig, 'base64url'));
  assert.throws(() => parseNoonKey('{"key_id":1}'));
});

test('trendyol headers', () => {
  const hd = trendyolHeaders({ sellerId: '5', apiKey: 'k', apiSecret: 's', storeFront: 'SA' });
  assert.equal(hd['User-Agent'], '5 - SelfIntegration'); assert.equal(hd.storeFrontCode, 'SA');
  assert.equal(hd.Authorization, 'Basic ' + Buffer.from('k:s').toString('base64'));
});

test('noon FBN csv rows → orders', async () => {
  const { parseCsv } = await import('../src/marketplaces.js');
  const { noonRowsToOrders, normalizeNoonFbnOrder } = await import('../src/normalize/marketplaces.js');
  const rows = parseCsv('\uFEFForder_nr,partner_sku,item_status,order_status,offer_price,currency_code,order_created_at,city\r\nN1,OUD1,Shipped,Shipped,"100.50",SAR,2026-12-19T10:00:00Z,Riyadh\nN1,OUD2,Cancelled,Shipped,50,SAR,2026-12-19T10:00:00Z,Riyadh\nN2,X,Delivered,Delivered,30,SAR,2026-12-18T10:00:00Z,"Jeddah, KSA"\n');
  const orders = noonRowsToOrders(rows);
  assert.equal(orders.length, 2);
  const a = normalizeNoonFbnOrder(orders[0], { brandId: 'ajdad' });
  assert.equal(a.id, 'noon_N1'); assert.equal(a.status, 'shipped'); assert.equal(a.total, 100.5); assert.equal(a.items.length, 2);
  const b = normalizeNoonFbnOrder(orders[1], { brandId: 'ajdad' });
  assert.equal(b.status, 'delivered'); assert.equal(b.customer.city, 'Jeddah, KSA');
});

import { amazonShipmentBody, amazonCarrier } from '../src/marketplaces.js';
test('amazon: confirmShipment body — remaining qty only, Aramex by name, fails without items/tracking', () => {
  const b = amazonShipmentBody({ marketplaceId: 'A17E79C6D8DWNP', tracking: 47123456789, shipDate: '2026-12-21T10:00:00Z', items: [
    { OrderItemId: '111', QuantityOrdered: 2, QuantityShipped: 0 }, { OrderItemId: '222', QuantityOrdered: 1, QuantityShipped: 1 }, { QuantityOrdered: 1 }] });
  assert.equal(b.marketplaceId, 'A17E79C6D8DWNP');
  assert.deepEqual(b.packageDetail.orderItems, [{ orderItemId: '111', quantity: 2 }]);
  assert.equal(b.packageDetail.carrierCode, 'Aramex');
  assert.equal(amazonCarrier('أرامكس').carrierCode, 'Aramex');
  assert.equal(amazonCarrier('سمسا').carrierCode, 'SMSA');
  assert.deepEqual(amazonCarrier('شركة تانية'), { carrierCode: 'Other', carrierName: 'شركة تانية' });
  assert.equal(b.packageDetail.carrierName, 'Aramex');
  assert.equal(b.packageDetail.trackingNumber, '47123456789');
  assert.equal(b.packageDetail.shipDate, '2026-12-21T10:00:00.000Z');
  assert.throws(() => amazonShipmentBody({ items: [{ OrderItemId: '1', QuantityOrdered: 1, QuantityShipped: 1 }], tracking: 'x' }), /ماتشحنتش/);
  assert.throws(() => amazonShipmentBody({ items: [{ OrderItemId: '1', QuantityOrdered: 1 }] }), /رقم التتبع/);
});

test('ترينديول: منتج معتمد (variant) ← المنتج الموحّد، وتحديث السعر والمخزون للموجود بس', async () => {
  const P = await import('../src/products.js');
  const c = { contentId: 9, title: 'عود  مروكي', category: { id: 3, name: 'عود' }, images: [{ url: '/ty/1.jpg' }],
    _v: { barcode: 'B1', stockCode: 'Oud_001', onSale: true, stock: { quantity: 4 }, price: { listPrice: 200, salePrice: 150 }, productUrl: 'https://x/p' } };
  const r = P.fromChannel.trendyol(c);
  assert.equal(r.ref, 'B1'); assert.equal(r.sku, 'Oud_001'); assert.equal(r.name, 'عود مروكي');
  assert.equal(r.price, 200); assert.equal(r.salePrice, 150); assert.equal(r.qty, 4); assert.equal(r.status, 'live');
  assert.equal(r.images[0], 'https://cdn.dsmcdn.com/ty/1.jpg');
  assert.equal(P.fromChannel.trendyol({ ...c, _v: { ...c._v, onSale: false } }).status, 'hidden');
  const it = { sku: 'Oud_001', name: 'عود مروكي', price: 220, salePrice: null, qty: 7 };
  const p = P.planPush('trendyol', it, r);
  assert.equal(p.action, 'update');
  assert.deepEqual(p.payload, { listPrice: 220, salePrice: 220, quantity: 7 });
  assert.equal(P.planPush('trendyol', { ...it, images: ['a'] }, null).action, 'blocked');
  // نون: من غير تجهيز ولا تصنيف = ناقص
  assert.equal(P.planPush('noon', it, null).action, 'blocked');
});

test('نون: صف تقرير الكتالوج ← المنتج الموحّد، وparams التقرير من وصفه', async () => {
  const P = await import('../src/products.js');
  const { noonCatalogParams } = await import('../src/marketplaces.js');
  const r = P.fromChannel.noon({ partner_sku: 'Oud_002', title: 'دهن عود', msrp: '300', price: '250', stock: '0', is_live: 'true', image_url_1: 'https://i/1.jpg' });
  assert.equal(r.ref, 'Oud_002'); assert.equal(r.price, 300); assert.equal(r.salePrice, 250); assert.equal(r.qty, 0); assert.equal(r.status, 'out');
  assert.deepEqual(r.images, ['https://i/1.jpg']);
  assert.equal(P.fromChannel.noon({ partner_sku: 'X', price: '10', is_live: 'false' }).status, 'hidden');
  assert.deepEqual(noonCatalogParams({ country_code: { type: 'string' } }, 'SA'), { country_code: 'sa' });
  assert.deepEqual(noonCatalogParams(null), { country_code: 'sa' });
});

test('أمازون: صف التقرير ← المنتج الموحّد، FBA مابيتقارنش كميته، والتحديث سعر واحد + كمية', async () => {
  const P = await import('../src/products.js');
  const { parseTsv, amazonOfferPatches } = await import('../src/marketplaces.js');
  const rows = parseTsv('item-name\tseller-sku\tprice\tquantity\tasin1\tfulfillment-channel\tstatus\n'
    + 'عود ملكي\tOud_001\t150.00\t7\tB0AAA\tDEFAULT\tActive\n'
    + 'دهن\tDhn_001\t90\t\tB0BBB\tAMAZON_EU\tActive\n');
  rows[1]._fba = 0;
  const a = P.fromChannel.amazon(rows[0], { country: 'SA' }), b = P.fromChannel.amazon(rows[1]);
  assert.equal(a.ref, 'Oud_001'); assert.equal(a.price, 150); assert.equal(a.qty, 7); assert.equal(a.status, 'live'); assert.equal(a.url, 'https://www.amazon.sa/dp/B0AAA');
  assert.equal(b.fba, true); assert.equal(b.qty, 0); assert.equal(b.status, 'out');
  // FBA: الكمية مش فرق
  assert.deepEqual(P.diff({ sku: 'Dhn_001', qty: 50 }, b).map(d => d.field), []);
  // سعر واحد: الكتالوج 200 قبل الخصم و150 بعده = نفس سعر أمازون
  const it = { sku: 'Oud_001', name: 'عود ملكي', price: 200, salePrice: 150, qty: 9, cost: 50 };
  const m = P.match([it], [a], 'amazon', {});
  assert.deepEqual(m.rows[0].diffs.map(d => d.field).filter(f => f !== 'cost'), ['qty']);
  const plan = P.planPush('amazon', it, a, {});
  assert.equal(plan.action, 'update'); assert.deepEqual(plan.payload, { quantity: 9 });
  // منتج مش على أمازون: مايتعملش من هنا
  assert.equal(P.planPush('amazon', it, null, {}).action, 'blocked');
  const patches = amazonOfferPatches({ price: 150, quantity: 9 }, 'A17E79C6D8DWNP', 'SAR');
  assert.equal(patches[0].path, '/attributes/purchasable_offer'); assert.equal(patches[0].value[0].our_price[0].schedule[0].value_with_tax, 150);
  assert.deepEqual(patches[1].value, [{ fulfillment_channel_code: 'DEFAULT', quantity: 9 }]);
  assert.ok(P.PUSH_CHANNELS.includes('amazon') && P.PUSH_CHANNELS.includes('noon'));
});

test('قاعدة سعر المنصة والتعديل الخاص بالمنتج عليها', async () => {
  const P = await import('../src/products.js');
  const it = { sku: 'X1', name: 'x', price: 100, salePrice: 80, qty: 40, cost: 10 };
  const r = P.forChannel(it, 'trendyol', { markupPct: 10, roundTo: 5, qtyMax: 25 });
  assert.equal(r.price, 110); assert.equal(r.salePrice, 90); assert.equal(r.qty, 25);
  const o = P.forChannel({ ...it, perChannel: { trendyol: { price: 130, qty: 3 } } }, 'trendyol', { markupPct: 10 });
  assert.equal(o.price, 130); assert.equal(o.salePrice, 88); assert.equal(o.qty, 3);
  assert.equal(P.forChannel(it, 'salla', {}).price, 100);
  const remote = { ref: 'BC1', channel: 'trendyol', sku: 'X1', price: 110, salePrice: 90, qty: 25, status: 'live' };
  assert.equal(P.planPush('trendyol', it, remote, { markupPct: 10, roundTo: 5, qtyMax: 25 }).action, 'same');
  assert.ok(P.priceAdjusted(it, 'trendyol', { markupPct: 10 })); assert.ok(!P.priceAdjusted(it, 'salla', {}));
});

test('ربع الرحلة: قالب العنوان والصور والصياغة للمنصة غير الأساسية بس', async () => {
  const P = await import('../src/products.js');
  const it = { sku: 'A', name: 'عود ملكي', price: 100, images: ['a', 'b', 'c'], description: '<p>x</p>', custom: { size: '50 جرام' } };
  const o = { titleTpl: '{name} {size} - {brand} | {weight}', brandName: 'أرض الأجداد', maxImages: 2, minImages: 3, rewrite: true, maxTitle: 20 };
  assert.equal(P.channelDraft(it, 'amazon', o).name, 'عود ملكي 50 جرام - أرض الأجداد');
  assert.deepEqual(P.channelDraft(it, 'amazon', o).images, ['a', 'b']);
  assert.equal(P.prepProblems(it, 'amazon', o).length, 4); // + الصور لسه ماتجهزتش لمقاس المنصة
  assert.equal(P.forChannel(it, 'salla', o).name, 'عود ملكي'); // المتجر الأساسي زي الكتالوج
  assert.equal(P.forChannel(it, 'amazon', o).name, 'عود ملكي 50 جرام - أرض الأجداد');
  const done = { ...it, perChannel: { amazon: { name: 'Royal Oud', description: '<p>y</p>', images: ['c', 'a', 'b'], prep: { done: true } } } };
  assert.deepEqual(P.prepProblems(done, 'amazon', { ...o, maxTitle: 0 }), ['الصور 2 (محتاج 3 على الأقل)', 'الصور لسه ماتجهزتش لمقاس المنصة (2000×2000)']);
  assert.ok(P.prepDone(done, 'amazon') && !P.prepDone(it, 'amazon'));
  assert.ok(P.isPrimary('salla') && !P.isPrimary('amazon') && P.isPrimary('amazon', { primary: true }));
});

test('إضافة منتج جديد على ترينديول وأمازون ونون: التجهيز + التصنيف والماركة والخصائص', async () => {
  const P = await import('../src/products.js');
  const base = { sku: 'Oud_009', name: 'عود كمبودي', price: 230, salePrice: 200, qty: 5, cost: 50, description: '<p>عود طبيعي</p>', images: ['https://i/1.jpg', 'https://i/2.jpg'] };
  // من غير تجهيز ولا تصنيف: ناقص، وبيقول إيه الناقص
  const b = P.planPush('trendyol', base, null, {});
  assert.equal(b.action, 'blocked');
  assert.ok(b.problems.some(x => x.includes('تجهيز')) && b.problems.includes('التصنيف على المنصة') && b.problems.includes('الماركة'));
  // خاصية إجبارية ناقصة
  const fields = [{ id: '47', name: 'اللون', required: true }, { id: '12', name: 'الحجم', required: false }];
  const it = { ...base, perChannel: { trendyol: { prep: { done: true }, listing: { category: '555', brand: '77', fields, attrs: {} } } } };
  assert.deepEqual(P.planPush('trendyol', it, null, {}).problems, ['خاصية «اللون»']);
  // كامل ← إنشاء (السعر من غير ضريبة لو المنصة عليها ضريبة)
  it.perChannel.trendyol.listing.attrs = { 47: { id: '9', name: 'بني' }, 12: '3 تولة' };
  const p = P.planPush('trendyol', it, null, { taxPct: 15, deliveryDuration: 2 });
  assert.equal(p.action, 'create');
  assert.equal(p.payload.barcode, 'Oud_009'); assert.equal(p.payload.categoryId, 555); assert.equal(p.payload.brandId, 77); assert.equal(p.payload.vatRate, 15);
  assert.equal(p.payload.listPrice, 200); assert.equal(p.payload.salePrice, 173.91);
  assert.deepEqual(p.payload.attributes, [{ attributeId: 12, customAttributeValue: '3 تولة' }, { attributeId: 47, attributeValueId: 9 }]);
  assert.deepEqual(p.payload.deliveryOption, { deliveryDuration: 2 });
  // الإعداد الافتراضي للمنصة بيكمّل الناقص في المنتج
  const it2 = { ...base, perChannel: { trendyol: { prep: { done: true } } } };
  assert.equal(P.planPush('trendyol', it2, null, { listing: { category: '555', brand: '77' } }).action, 'create');

  // أمازون: ASIN موجود ← عرض بس
  const az = { ...base, perChannel: { amazon: { prep: { done: true }, listing: { asin: 'B0TEST1234' } } } };
  const pa = P.planPush('amazon', az, null, { marketplaceId: 'M1', currency: 'SAR' });
  assert.equal(pa.action, 'create'); assert.equal(pa.payload.requirements, 'LISTING_OFFER_ONLY'); assert.equal(pa.payload._sku, 'Oud_009');
  assert.equal(pa.payload.attributes.merchant_suggested_asin[0].value, 'B0TEST1234');
  assert.equal(pa.payload.attributes.purchasable_offer[0].our_price[0].schedule[0].value_with_tax, 200);
  // أمازون منتج جديد: نوع المنتج + الماركة + الخصائص
  const az2 = { ...base, perChannel: { amazon: { prep: { done: true }, listing: { category: 'PERFUME', brandName: 'أرض الأجداد', fields: [{ id: 'item_name', required: true }, { id: 'item_form', name: 'الشكل', required: true, lang: true }], attrs: { item_form: 'oil' } } } } };
  const pb = P.planPush('amazon', az2, null, { marketplaceId: 'M1' });
  assert.equal(pb.action, 'create'); assert.equal(pb.payload.productType, 'PERFUME');
  assert.equal(pb.payload.attributes.item_name[0].value, 'عود كمبودي');
  assert.deepEqual(pb.payload.attributes.item_form, [{ value: 'oil', language_tag: 'ar_AE', marketplace_id: 'M1' }]);
  assert.equal(pb.payload.attributes.main_product_image_locator[0].media_location, 'https://i/1.jpg');
  assert.ok(pb.payload.attributes.supplier_declared_has_product_identifier_exemption);

  // نون: المحتوى + السعر (price بعد الخصم وmsrp قبله)
  const nn = { ...base, perChannel: { noon: { prep: { done: true }, listing: { category: 'beauty-fragrance-oud', brandName: 'Ajdad', fields: [{ id: 'long_description', lang: true }] } } } };
  const pn = P.planPush('noon', nn, null, {});
  assert.equal(pn.action, 'create');
  assert.equal(pn.payload.product.skus[0].partner_sku, 'Oud_009'); assert.equal(pn.payload.product.category, 'beauty-fragrance-oud');
  assert.equal(pn.payload.product.attributes.long_description.values[0].value, 'عود طبيعي');
  assert.deepEqual(pn.payload.price, { price: 200, msrp: 230, quantity: 5 });
});

test('نون: تحديث السعر للموجود، والمخزون بس لو فيه كود مستودع (غير كده FBN)', async () => {
  const P = await import('../src/products.js');
  const fbn = P.fromChannel.noon({ partner_sku: 'Oud_002', msrp: '300', price: '250', stock: '3', is_live: 'true' }, {});
  assert.equal(fbn.managedStock, true);
  const it = { sku: 'Oud_002', name: 'x', price: 320, salePrice: 250, qty: 9 };
  const p = P.planPush('noon', it, fbn, {});
  assert.equal(p.action, 'update'); assert.deepEqual(p.payload, { price: 250, msrp: 320 });
  const own = P.fromChannel.noon({ partner_sku: 'Oud_002', msrp: '300', price: '250', stock: '3' }, { warehouseCode: 'W1' });
  assert.deepEqual(P.planPush('noon', it, own, {}).payload, { price: 250, msrp: 320, quantity: 9 });
});

test('ربط بالجملة: قراية اقتراحات المساعد', async () => {
  const P = await import('../src/products.js');
  const remotes = [{ ref: '0D-XJSI-4SUT', name: 'Natural Tiger Oud 3 Tola', price: 350 }, { ref: 'AA-1', name: 'Bakhoor' }, { ref: 'BB-2', name: 'x' }];
  const items = [{ id: 'oud_009', sku: 'Oud_009', name: 'عود تايقر 3 تولة', price: 350 }];
  assert.ok(P.matchPrompt(remotes, items).includes('0D-XJSI-4SUT | Natural Tiger Oud 3 Tola | 350'));
  const out = '- 0D-XJSI-4SUT | oud_009 | 92 | نفس الاسم والحجم\nAA-1 | - | 0 | مش موجود\nكلام زيادة\nZZ | Oud_009 | 99 | رقم مش موجود';
  const m = P.parseMatches(out, remotes, items);
  assert.deepEqual(m[0], { ref: '0D-XJSI-4SUT', sku: 'Oud_009', id: 'oud_009', confidence: 92, why: 'نفس الاسم والحجم' });
  assert.equal(m[1].id, null); assert.equal(m[2].id, null); assert.equal(m.length, 3);
});
