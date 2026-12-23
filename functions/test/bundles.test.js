import test from 'node:test';
import assert from 'node:assert/strict';
import { labelUrlFor, trackingFromHistory, findLabelUrl, isSallaLabel, sallaLabel, setLabel } from '../src/bundles.js';

test('رقم البوليصة من سجل الطلب في سلة', () => {
  const t = trackingFromHistory([{ note: 'تم ارسال الطلب الى شركة (سحاب)' }, { note: 'تم اصدار بوليصة شحن من شركة الشحن (سحاب للحلول اللوجستية (مبرد)) برقم شحنة (100576156528) ', created_by: { name: 'سحاب للحلول اللوجستية (مبرد)' } }]);
  assert.deepEqual(t, { tracking: '100576156528', courier: 'سحاب للحلول اللوجستية (مبرد)' });
  assert.equal(trackingFromHistory([{ note: 'قام العميل بإنشاء طلب 966508529976' }]), null);
});
test('رابط البوليصة حسب الشركة', () => {
  assert.equal(labelUrlFor('سحاب للحلول اللوجستية (مبرد)', '100576156528'), 'https://media.logestechs.com/359/100576156528_report.pdf');
  assert.equal(labelUrlFor('سمسا', '29'), null);
  assert.equal(labelUrlFor('سمسا - شحن عادي', '29', 'سمسا => https://x.test/{tracking}.pdf'), 'https://x.test/29.pdf');
  assert.equal(labelUrlFor('سحاب', ''), null);
});

import { diagnose, giftOf } from '../src/bundles.js';
test('diagnose: الكود الجغرافي والشركة الغلط', () => {
  const R = { convertMatch: 'أرامكس|لوجست', convertToName: 'سحاب', convertToId: '2135451995' };
  assert.equal(diagnose([{ note: 'فشل إصدار بوليصة الشحن: حقل الكود الجغرافي للشحن مطلوب' }], null, R).kind, 'geo');
  assert.equal(diagnose([], 'أرامكس', R).kind, 'wrong');
  assert.equal(diagnose([], 'سحاب للحلول اللوجستية (مبرد)', R), null);
  assert.equal(diagnose([{ note: 'تم تغيير الحالة' }], null, R), null);
});
test('giftOf: نص الإهداء والمستلم من أماكن مختلفة', () => {
  const g = giftOf({ receiver: { name: 'سارة', mobile: '500000000', mobile_code: '966' }, gift: { text: 'كل عام وانتي بخير', image: 'https://cdn.x/a.png' },
    items: [{ options: [{ name: 'عبارة الإهداء', value: 'مبروك' }] }] });
  assert.equal(g.receiver.name, 'سارة');
  assert.ok(g.texts.includes('كل عام وانتي بخير'));
  assert.ok(g.texts.includes('مبروك'));
  assert.ok(!g.texts.includes('عبارة الإهداء'));
  assert.deepEqual(g.images, ['https://cdn.x/a.png']);
});

import { selfShipped, prepOrderUrl } from '../src/bundles.js';
test('channel prep: platform-shipped orders are excluded, order link per platform', () => {
  assert.equal(selfShipped({ channel: 'amazon', ext: { amazon: { fulfillment: 'AFN' } } }), true);
  assert.equal(selfShipped({ channel: 'amazon', ext: { amazon: { fulfillment: 'MFN' } } }), false);
  assert.equal(selfShipped({ channel: 'noon', ext: { noon: { fulfillment: 'FBN' } } }), true);
  assert.equal(selfShipped({ channel: 'trendyol', ext: {} }), false);
  assert.equal(prepOrderUrl({ channel: 'amazon', number: '405-1' }), 'https://sellercentral.amazon.sa/orders-v3/order/405-1');
  assert.equal(prepOrderUrl({ channel: 'noon', number: 'N1' }), null);
});

import { shipmentBody, notes } from '../src/aramex.js';
test('aramex: domestic vs international product, COD, notifications', () => {
  const s = { username: 'u', password: 'p', accountNumber: '1', accountPin: '2', accountEntity: 'ruh', domType: 'CDS', intlType: 'EPX' };
  const d = shipmentBody(s, { ref: 'A1', shipper: { city: 'Unayzah', country: 'SA' }, consignee: { city: 'Riyadh', country: 'SA' }, cod: 50 });
  assert.equal(d.ClientInfo.AccountEntity, 'RUH');
  assert.equal(d.Shipments[0].Details.ProductGroup, 'DOM');
  assert.equal(d.Shipments[0].Details.Services, 'CODS');
  const i = shipmentBody(s, { ref: 'A2', shipper: { country: 'SA' }, consignee: { country: 'AE' }, value: 100 });
  assert.equal(i.Shipments[0].Details.ProductGroup, 'EXP');
  assert.equal(i.Shipments[0].Details.ProductType, 'EPX');
  assert.equal(d.Shipments[0].Details.ProductType, 'CDS');
  assert.equal(i.Shipments[0].Details.CustomsValueAmount.Value, 100);
  assert.equal(notes({ Notifications: [{ Code: 'ERR01', Message: 'bad' }] }), 'ERR01: bad');
});

test('aramex notes: ERR75 explained in Arabic with code', () => {
  const t = notes({ Notifications: [{ Code: 'ERR75', Message: 'ClientInfo - Failed to login using Portal Service' }] });
  assert.match(t, /aramex\.com/); assert.match(t, /\(ERR75\)$/);
});

const PDF_URL = 'https://cdn.salla.sa/shipping-policy/307-4TdGb7ua.pdf';
test('السجل مكتوب باسم المتجر: الشركة من النص مش من اسم المتجر', () => {
  assert.deepEqual(trackingFromHistory([{ note: 'تم ارسال الطلب لشركة الشحن سمسا رقم الشحنة 291767985343 والخصم من المحفظة و رقم العملية 1723115928', created_by: { name: 'متجر تجريبي' } }]), { tracking: '291767985343', courier: 'سمسا' });
});
test('ملف البوليصة من سلة: من الشحنة، وإلا أمر الطباعة مرة واحدة، وإلا يفضل ناقص', async () => {
  const run = async (ship, print, o = {}) => { const calls = []; const r = await sallaLabel(async (m, p) => { calls.push(m); return { status: 200, body: { data: m === 'get' ? [{ type: 'shipment', courier_name: 'سمسا', ...ship }] : print } }; }, { id: 9, ...o }); return [r.url, r.courier, calls.length]; };
  assert.deepEqual(await run({ label: { url: PDF_URL } }), [PDF_URL, 'سمسا', 1]);
  assert.deepEqual(await run({ label: null }, [{ message: PDF_URL }]), [PDF_URL, 'سمسا', 2]);
  assert.deepEqual(await run({ label: null }, []), [null, 'سمسا', 2]);
  assert.deepEqual(await run({ label: null }, [], { noLabel: true }), [null, 'سمسا', 1]);
  assert.equal(findLabelUrl([{ type: 'return', label: { url: 'https://x.test/r.pdf' } }]), null);
});
test('الرابط بالإيد: ملفات بوليصات سلة بس', async () => {
  assert.ok(isSallaLabel(PDF_URL)); for (const u of ['', 'http://127.0.0.1/a.pdf', 'https://evil.test/?u=' + PDF_URL, PDF_URL + '@evil.test/']) assert.equal(isSallaLabel(u), false);
  let doc = { orders: [{ ref: '1', noLabel: true }, { ref: '2', pickup: true }] };
  const db = { doc: () => ({}), runTransaction: fn => fn({ get: async () => ({ data: () => doc }), update: (_r, x) => { doc = { ...doc, ...x }; } }) };
  await setLabel(db, 'w', 'b', 'x', '1', PDF_URL); assert.deepEqual(doc.orders[0], { ref: '1', noLabel: false, labelUrl: PDF_URL });
  await assert.rejects(setLabel(db, 'w', 'b', 'x', '2', PDF_URL)); await assert.rejects(setLabel(db, 'w', 'b', 'x', '1', 'https://evil.test/a.pdf'));
});
