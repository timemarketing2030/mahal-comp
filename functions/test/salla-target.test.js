import test from 'node:test';
import assert from 'node:assert/strict';
import { isTarget } from '../src/salla-issue.js';
import { matcher } from '../src/rules.js';

const rules = { convertMatch: 'لوجست|أرامكس|ارامكس|فاستلو|fastlo|aramex', convertToId: '2135451995', convertToName: 'سحاب' };
test('الشركة البديلة نفسها مابتتحولش حتى لو اسمها بيطابق القاعدة', () => {
  const name = 'سحاب للحلول اللوجستية (مبرد)';
  assert.ok(matcher(rules.convertMatch).test(name));
  assert.equal(isTarget(name, rules), true);
  assert.equal(isTarget('أرامكس - شحن عادي', rules), false);
  assert.equal(isTarget('', rules), false);
});
