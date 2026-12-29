// إصدار طلبات منصة (أمازون) بأرامكس المباشر: العنوان، قواعد كل منصة، البوليصة مرة واحدة، والفواتير المرفوعة
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { matchCity, parseAddress, amazonRecipientOf, missingOf, channelRules, channelHold, payNeed, bundleGaps, cleanPhone } from '../src/channel-issue-model.js';
import { aramexShip, channelPlan, channelBoard, addChannelOrders, setPayOk, setInvoice, bundleOriginalInvoices } from '../src/bundles.js';
import { packView } from '../src/packing.js';
import { SKIP_COLLECTIONS } from '../src/backup-model.js';

const LIST = ['Riyadh', 'Jeddah', 'Makkah', 'Unayzah', 'Al Bukayriyah'];

test('المدينة بالعربي بتبقى زي قايمة شركة الشحن، والمش معروف مابيتخمنش', () => {
  assert.equal(matchCity('جدة', LIST), 'Jeddah');
  assert.equal(matchCity('مدينة الرياض', LIST), 'Riyadh');
  assert.equal(matchCity('مكة المكرمة', LIST), 'Makkah');
  assert.equal(matchCity('jeddah ', LIST), 'Jeddah');
  assert.equal(matchCity('قرية مش موجودة', LIST), '');
  assert.equal(cleanPhone('+٩٦٦ ٥٠ ١١١ ٢٢٢٢'), '0501112222');
});

test('العنوان الملصوق بيتوزع، والمدينة من الطلب، وعنوان طلب تاني بيتنبّه عليه', () => {
  const a = parseAddress('الشحن إلى:\nعميل تجريبي\nشارع التحلية 12\nحي السلامة\nجدة، مكة المكرمة 23456\nالمملكة العربية السعودية\nالهاتف: 0501112222', { list: LIST, hint: 'جدة' });
  assert.deepEqual([a.name, a.phone, a.city, a.postCode, a.clash], ['عميل تجريبي', '0501112222', 'Jeddah', '23456', '']);
  assert.match(a.line, /شارع التحلية 12، حي السلامة/);
  const b = parseAddress('Demo Buyer\nKing Rd 5\nRiyadh 12345\nPhone: +966501112222', { list: LIST, hint: 'جدة' });
  assert.equal(b.city, 'Jeddah'); assert.equal(b.clash, 'Riyadh');
  assert.equal(parseAddress('Demo Buyer\nKing Rd 5\nRiyadh 12345', { list: LIST }).city, 'Riyadh');
  assert.match(parseAddress('عميل تجريبي\nشارع التحلية 12\nحي السلامة, جدة, مكة المكرمة ABCD1234', { list: LIST, hint: 'جدة' }).line, /حي السلامة، ABCD1234/);
});

test('رد أمازون بالعنوان بيملى الخانات، ومن غير الصلاحية بيرجع فاضي', () => {
  const r = amazonRecipientOf({ order: { recipient: { deliveryAddress: { name: 'Demo', addressLine1: 'St 1', districtOrCounty: 'Salamah', city: 'Jeddah', phone: '+966501112222', countryCode: 'SA' } } } });
  assert.deepEqual([r.name, r.phone, r.line], ['Demo', '0501112222', 'St 1، Salamah']);
  assert.equal(amazonRecipientOf({ order: {} }), null);
  assert.deepEqual(missingOf({ name: 'x', phone: '12', city: 'جدة' }, LIST), ['الجوال مش مظبوط', 'العنوان']);
});

test('قواعد كل منصة لوحدها: بتبدأ من البراند وماتأثرش على سلة ولا على منصة تانية', () => {
  const base = { issueWho: 'manager', cod: 'hold', international: 'hold', channels: { amazon: { issueWho: 'admin', cod: 'hold', steps: '' } } };
  assert.equal(channelRules(base, 'salla'), base);
  const am = channelRules(base, 'amazon'), nn = channelRules(base, 'noon');
  assert.deepEqual([am.issueWho, am.cod, am.shipBy, am.platformInvoice], ['admin', 'hold', 'aramex', 'need']);
  assert.deepEqual([nn.issueWho, nn.cod, nn.shipBy, nn.platformInvoice], ['manager', 'issue', 'platform', 'off']);
  assert.ok(channelHold({ payment: { method: 'COD' } }, am)); assert.equal(channelHold({ payment: { method: 'COD' } }, nn), null);
  assert.ok(channelHold({ customer: { country: 'AE' } }, nn));
  assert.equal(bundleGaps({ channel: 'amazon', orders: [{ ref: '1' }] }, am).length, 2);
  assert.equal(bundleGaps({ channel: 'amazon', orders: [{ ref: '1', tracking: 'x', confirmed: 'y', invoice: 'z' }] }, am).length, 0);
  assert.equal(bundleGaps({ channel: 'noon', orders: [{ ref: '1' }] }, nn).length, 0);
});

// Firestore في الذاكرة على قد اللي الملف ده محتاجه
function memDb(D) {
  const ref = path => ({ path, id: path.split('/').pop(), get: async () => ({ exists: path in D, id: path.split('/').pop(), ref: ref(path), data: () => D[path] && structuredClone(D[path]) }),
    set: async (v, o) => { D[path] = o?.merge ? { ...D[path], ...v } : v; }, update: async v => { D[path] = { ...D[path], ...v }; }, delete: async () => { delete D[path]; }, collection: c => col(`${path}/${c}`) });
  const col = (path, fs = [], n = 1e9) => ({ doc: id => ref(`${path}/${id}`), where: (f, op, v) => col(path, [...fs, x => op === 'in' ? v.includes(x[f]) : x[f] === v], n), orderBy: () => col(path, fs, n), limit: k => col(path, fs, k),
    get: async () => ({ docs: await Promise.all(Object.keys(D).filter(k => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/') && fs.every(f => f(D[k]))).slice(0, n).map(k => ref(k).get())) }) });
  return { doc: ref, collection: p => col(p), runTransaction: fn => fn({ get: r => r.get(), set: (r, v) => r.set(v), update: (r, v) => r.update(v), delete: r => r.delete() }) };
}
const B = 'w/brands/b', RULES = { shipFromName: 'المحل', shipFromPhone: '920000000', shipFromCity: 'Unayzah', shipFromLine: 'شارع 1', amazonConfirm: 'off', cod: 'issue', international: 'hold' };
const seed = () => ({ [B]: { channels: [{ type: 'aramex', status: 'live', secretKey: 'ax' }, { type: 'amazon', status: 'live' }] }, 'w/secrets/ax': { username: 'u', password: 'p', accountNumber: String(Math.random()), accountPin: '1', accountEntity: 'RUH' },
  [`${B}/orders/a1`]: { channel: 'amazon', number: '402-1', status: 'new', total: 100, currency: 'SAR', createdAt: '2026-12-26', items: [{ name: 'منتج', qty: 1 }], customer: { city: 'جدة', country: 'SA' }, ext: { amazon: { fulfillment: 'MFN' } } } });
const TO = { name: 'عميل', phone: '0501112222', city: 'جدة', line: 'شارع 2' };
async function withAramex(create, fn) {
  const real = globalThis.fetch, sent = [];
  globalThis.fetch = async (u, o) => { const b = JSON.parse(o?.body || '{}');
    if (/FetchCities/.test(u)) return new Response(JSON.stringify({ HasErrors: false, Cities: LIST }));
    if (/CreateShipments/.test(u)) { sent.push(b); return create(); }
    throw new Error('طلب مش متوقع ' + u); };
  try { await fn(sent); } finally { globalThis.fetch = real; }
}
const okShip = () => new Response(JSON.stringify({ HasErrors: false, Shipments: [{ ID: '777', HasErrors: false, ShipmentLabel: { LabelURL: 'https://x/l.pdf' } }] }));

test('البوليصة بتطلع مرة واحدة وتدخل تجميعة المنصة، والمعاينة مابتعرضهاش تاني', async () => {
  const D = seed(), db = memDb(D);
  await withAramex(okShip, async sent => {
    const plan = await channelPlan(db, 'w', 'b', 'amazon', RULES);
    assert.deepEqual([plan.orders.length, plan.orders[0].to.city, plan.orders[0].filled, plan.auto.ok], [1, 'Jeddah', false, false]);
    const r = await aramexShip(db, 'w', 'b', { channel: 'amazon', number: '402-1', to: TO }, RULES, 'me');
    assert.equal(r.awb, '777');
    const row = D[`${B}/bundles/${r.bundle}`].orders[0];
    assert.deepEqual([row.ref, row.tracking, row.labelUrl], ['402-1', '777', 'https://x/l.pdf']);
    await assert.rejects(aramexShip(db, 'w', 'b', { channel: 'amazon', number: '402-1', to: TO }, RULES, 'me'), /قبل كده/);
    assert.equal(sent.length, 1);
    assert.equal((await channelPlan(db, 'w', 'b', 'amazon', RULES)).orders.length, 0);
  });
});

test('النت قطع وسط الإصدار: مايتصدرش تاني على طول. وأرامكس رفضت: يتجرب تاني عادي', async () => {
  let D = seed(), db = memDb(D); const ship = () => aramexShip(db, 'w', 'b', { channel: 'amazon', number: '402-1', to: TO }, RULES, 'me');
  await withAramex(() => { throw new Error('timeout'); }, async sent => { await assert.rejects(ship(), /أوصل/); await assert.rejects(ship(), /راجع حسابك/); assert.equal(sent.length, 1); });
  D = seed(); db = memDb(D);
  await withAramex(() => new Response(JSON.stringify({ HasErrors: true, Notifications: [{ Code: 'X', Message: 'bad' }], Shipments: [] })), async () => assert.rejects(ship()));
  await withAramex(okShip, async () => assert.equal((await ship()).awb, '777'));
});

test('قاعدة المنصة بتوقف الطلب من السيرفر، والبيانات الناقصة مابتوصلش لأرامكس', async () => {
  const D = seed(), db = memDb(D); D[`${B}/orders/a1`].payment = { method: 'COD' };
  await withAramex(okShip, async sent => {
    await assert.rejects(aramexShip(db, 'w', 'b', { channel: 'amazon', number: '402-1', to: TO }, { ...RULES, cod: 'hold' }, 'me'), /موقوف/);
    await assert.rejects(aramexShip(db, 'w', 'b', { channel: 'amazon', number: '402-1', to: { ...TO, phone: '' } }, RULES, 'me'), /الجوال/);
    assert.equal(sent.length, 0);
  });
});

test('ملاحظة على طلب المنصة: «وقّف» بيمنع إصداره وإضافته من السيرفر، ومابيتلخبطش مع رقم زيه في سلة', async () => {
  const D = seed(), db = memDb(D), N = `${B}/m/fulfillment/notes`;
  D[`${N}/402-1`] = { text: 'بتاع سلة', hold: true };
  assert.deepEqual((await channelBoard(db, 'w', 'b', 'amazon')).notes, {});
  D[`${N}/amazon_402-1`] = { text: 'مستنيين رد', hold: true, byName: 'رحاب' };
  assert.equal((await channelBoard(db, 'w', 'b', 'amazon')).notes['402-1'].text, 'مستنيين رد');
  await withAramex(okShip, async sent => {
    assert.match((await channelPlan(db, 'w', 'b', 'amazon', RULES)).orders[0].hold, /مستنيين رد — رحاب/);
    await assert.rejects(aramexShip(db, 'w', 'b', { channel: 'amazon', number: '402-1', to: TO }, RULES, 'me'), /موقوف/);
    assert.equal(sent.length, 0);
  });
  await assert.rejects(addChannelOrders(db, 'w', 'b', 'amazon', ['402-1'], 'me'), /موقوف/);
});

test('فاتورة المنصة بتترفع على الطلب، بتنزل مع التجميعة، ومابتدخلش النسخة الاحتياطية', async () => {
  const D = { [`${B}/bundles/x`]: { channel: 'amazon', status: 'open', orders: [{ ref: '1', tracking: 't' }, { ref: '2', tracking: 't' }] } }, db = memDb(D);
  const pdf = await PDFDocument.create(); pdf.addPage(); const b64 = Buffer.from(await pdf.save()).toString('base64');
  await assert.rejects(setInvoice(db, 'w', 'b', 'x', '1', Buffer.from('<html>').toString('base64')), /PDF/);
  await assert.rejects(setInvoice(db, 'w', 'b', 'x', '9', b64), /مش في التجميعة/);
  await setInvoice(db, 'w', 'b', 'x', '1', b64);
  const r = await bundleOriginalInvoices(db, 'w', 'b', 'x');
  assert.equal(r.pages, 1); assert.deepEqual(r.missing.length, 1); assert.match(r.missing[0], /^2:/);
  assert.deepEqual(packView('x', { ...D[`${B}/bundles/x`], pack: { status: 'new', ticks: {} } }).orders.map(o => !!o.invoice), [true, false]);
  assert.ok([...SKIP_COLLECTIONS].includes('channelInvoices') && [...SKIP_COLLECTIONS].includes('shipLocks'));
});

test('طلب منصة عند خدمة العملاء: واقف عن الإصدار والإضافة، وبيرجع لوحده لما المهمة تخلص، وطلب سلة بنفس الرقم مالوش دعوة', async () => {
  const D = seed(), db = memDb(D), task = (id, x = {}) => { D[`w/tasks/${id}`] = { brandId: 'b', 'ref.kind': 'handoff', ref: { kind: 'handoff', order: '402-1', what: 'support', ...x }, assigneeName: 'رحاب', done: false, at: '2026-12-28' }; };
  task('salla'); const plan = async () => (await channelPlan(db, 'w', 'b', 'amazon', RULES)).orders[0].hold;
  await withAramex(okShip, async sent => {
    assert.equal(await plan(), null);
    task('t', { channel: 'amazon' });
    assert.match(await plan(), /خدمة العملاء \(رحاب\)/);
    await assert.rejects(aramexShip(db, 'w', 'b', { channel: 'amazon', number: '402-1', to: TO }, RULES, 'me'), /خدمة العملاء/);
    await assert.rejects(addChannelOrders(db, 'w', 'b', 'amazon', ['402-1'], 'me'), /خدمة العملاء/);
    assert.equal(sent.length, 0);
    D['w/tasks/t'].done = true; assert.equal(await plan(), null);
  });
});

test('تحويل بنكي على متجر ووكومرس: واقف لحد ما يتأكد، والتأكيد بيترجّع، والسيرفر بيمنع مش الشاشة بس', async () => {
  const R = channelRules({ bank: 'hold', cod: 'hold', international: 'hold', channels: { woocommerce: { cod: 'review' } } }, 'woocommerce');
  const bank = { checks: { bankTransfer: true } }, cod = { checks: { cod: true } };
  assert.equal(payNeed(bank, R), 'bank'); assert.equal(payNeed(cod, R), 'cod'); assert.equal(payNeed({ checks: {} }, R), null);
  assert.equal(payNeed({ checks: { bankTransfer: true }, payment: { status: 'paid' } }, R), null, 'اتأكد على المتجر نفسه');
  assert.match(channelHold(bank, R), /الفلوس وصلت/); assert.equal(channelHold(bank, R, { kind: 'bank' }), null);
  assert.match(channelHold(cod, R, { kind: 'bank' }), /مراجعة/, 'تأكيد التحويل مايفكّش الدفع عند الاستلام');
  assert.equal(channelHold(bank, channelRules({ bank: 'issue' }, 'woocommerce')), null);
  const D = { [B]: { channels: [{ type: 'woocommerce', status: 'live' }] }, [`${B}/orders/w1`]: { channel: 'woocommerce', number: '55', status: 'on_hold', items: [], ...bank } }, db = memDb(D), me = { email: 'a@b.c', name: 'مجهز' };
  const add = () => addChannelOrders(db, 'w', 'b', 'woocommerce', ['55'], 'me', R);
  await assert.rejects(add(), /الفلوس وصلت/);
  await setPayOk(db, 'w', 'b', 'woocommerce', '55', true, R, me);
  assert.equal((await channelBoard(db, 'w', 'b', 'woocommerce')).payOk['55'].byName, 'مجهز');
  await setPayOk(db, 'w', 'b', 'woocommerce', '55', false, R, me); await assert.rejects(add(), /الفلوس وصلت/);
  await setPayOk(db, 'w', 'b', 'woocommerce', '55', true, R, me); assert.equal((await add()).added, 1);
  await assert.rejects(setPayOk(db, 'w', 'b', 'woocommerce', '99', true, R, me), /مفتوح/);
});
