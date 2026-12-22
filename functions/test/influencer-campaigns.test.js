import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/influencers-model.js';

const camp = { id: 'k1', name: 'إطلاق', brandId: 'b2', date: '2027-01-05', time: '18:00', delivery: 'visit', products: [{ name: 'عود', sku: 'O1', qty: 1, cost: 50 }], script: { mode: 'script', text: 'قول كذا' }, pay: { kind: 'both', amount: 300 }, deliverables: 'ريل' };
const person = { id: 'p1', name: 'لولو' };

test('collabFromCampaign: كل بيانات الكامبين بتنزل على التعاون', () => {
  const c = M.collabFromCampaign(camp, person);
  assert.equal(c.campaignId, 'k1'); assert.equal(c.brandId, 'b2'); assert.equal(c.personId, 'p1');
  assert.equal(c.fee, 300); assert.equal(c.products.length, 1); assert.equal(c.delivery, 'visit');
  assert.equal(c.visitAt, '2027-01-05T18:00'); assert.equal(c.script.mode, 'script'); assert.equal(c.stage, 'agreed');
});
test('collabFromCampaign: منتج بس = من غير مبلغ، ومبلغ بس = من غير منتجات، والمرحلة القديمة بتفضل', () => {
  const a = M.collabFromCampaign({ ...camp, pay: { kind: 'product', amount: 999 } }, person);
  assert.ok(!a.fee); assert.equal(a.type, 'gift');
  const b = M.collabFromCampaign({ ...camp, pay: { kind: 'cash', amount: 200 } }, person, { stage: 'published' });
  assert.equal(b.products.length, 0); assert.equal(b.fee, 200); assert.equal(b.stage, 'published');
});
test('campaignSummary بيعد البلوجرز واللي نزّلوا', () => {
  const cs = [M.collabFromCampaign(camp, person, { stage: 'published' }), M.collabFromCampaign(camp, { id: 'p2', name: 'x' }), { campaignId: 'k1', deleted: true, personId: 'p3' }];
  const s = M.campaignSummary(camp, cs, {});
  assert.equal(s.count, 2); assert.equal(s.published, 1);
});
test('brandOf: براند التعاون ولا البيت', () => {
  assert.equal(M.brandOf({ brandId: 'b2' }, 'b1'), 'b2'); assert.equal(M.brandOf({}, 'b1'), 'b1');
});
