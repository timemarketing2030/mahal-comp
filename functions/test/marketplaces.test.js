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

import { amazonShipmentBody } from '../src/marketplaces.js';
test('amazon: confirmShipment body — remaining qty only, Other + Aramex, fails without items/tracking', () => {
  const b = amazonShipmentBody({ marketplaceId: 'A17E79C6D8DWNP', tracking: 47123456789, shipDate: '2026-12-21T10:00:00Z', items: [
    { OrderItemId: '111', QuantityOrdered: 2, QuantityShipped: 0 }, { OrderItemId: '222', QuantityOrdered: 1, QuantityShipped: 1 }, { QuantityOrdered: 1 }] });
  assert.equal(b.marketplaceId, 'A17E79C6D8DWNP');
  assert.deepEqual(b.packageDetail.orderItems, [{ orderItemId: '111', quantity: 2 }]);
  assert.equal(b.packageDetail.carrierCode, 'Other');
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
  assert.equal(P.planPush('noon', it, null).action, 'skip');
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
