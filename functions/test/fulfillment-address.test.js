import test from 'node:test';
import assert from 'node:assert/strict';
import { addressIncomplete } from '../src/normalize/salla.js';
import { holdReason } from '../src/salla-issue.js';
import { RULE_DEFAULTS } from '../src/rules.js';

test('العنوان الناقص: سلة قالت أو مفيش حي ولا شارع ولا عنوان وطني', () => {
  assert.equal(addressIncomplete({ address_incomplete: true }, {}), true);
  assert.equal(addressIncomplete({}, { country_code: 'SA', city: 'الرياض' }), true);
  assert.equal(addressIncomplete({}, { country_code: 'SA', city: 'الرياض', short_address: 'RRRD2929' }), false);
  assert.equal(addressIncomplete({}, { country_code: 'AE', city: 'دبي' }), false);
  assert.equal(addressIncomplete({}, {}), false);
  // إهداء المستلم لسه ماكتبش عنوانه: المدينة والرموز بس
  const line = address_line => addressIncomplete({}, { country_code: 'SA', city: 'Jeddah', district: null, short_address: '', address_line });
  assert.equal(line('جدة, MQ, SA'), true); assert.equal(line('SA'), true);
  assert.equal(line('6809, وسط المدينة, Unayzah, QA, SA'), false); assert.equal(line('حي النزهة شارع 5'), false); assert.equal(line('حي النزهة'), false); assert.equal(line('حي النزهة, جدة, MQ, SA'), false);
});

test('العنوان الناقص بيستنى حسب القاعدة', () => {
  const found = { payment_method: 'mada', total: { amount: 300 } };
  assert.match(holdReason(found, { flags: 'عنوان ناقص' }, RULE_DEFAULTS), /عنوان ناقص/);
  assert.equal(holdReason(found, { flags: 'عنوان ناقص' }, { ...RULE_DEFAULTS, address: 'issue' }), null);
  assert.equal(holdReason(found, { flags: '' }, RULE_DEFAULTS), null);
});

test('الطلب المش نضيف بيطلع أسبابه، والنضيف مفيش', async () => {
  const { uncleanReasons } = await import('../src/sync.js');
  assert.deepEqual(uncleanReasons({ gift: true, addressIncomplete: true }), ['إهداء', 'عنوان ناقص']);
  assert.deepEqual(uncleanReasons({ paymentMethod: 'mada' }), []);
});
