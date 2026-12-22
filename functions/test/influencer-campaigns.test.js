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

test('scriptFor: سطر البلوجر بيغلب الفكرة العامة، والارتجال من غير نص', () => {
  const c = { ...camp, scripts: { status: 'approved', ref: 'https://x.co/r', rows: { p1: { text: 'سكريبت لولو' } } } };
  assert.deepEqual(M.scriptFor(c, 'p1'), { mode: 'script', text: 'سكريبت لولو', ref: 'https://x.co/r', approved: true });
  assert.equal(M.scriptFor(c, 'p9').text, 'قول كذا');
  assert.deepEqual(M.scriptFor({ ...c, script: { mode: 'free' } }, 'p1'), { mode: 'free', text: '' });
  assert.equal(M.collabFromCampaign(c, person).script.text, 'سكريبت لولو');
});
test('cleanRows: بلوجرز الكامبين بس، ولينك https بس، والكاتب من غير ريفرنس', () => {
  const r = M.cleanRows({ p1: { text: 'x', ref: 'javascript:alert(1)' }, p2: { text: 'y' }, zz: { text: 'z' } }, ['p1', 'p2']);
  assert.deepEqual(Object.keys(r), ['p1', 'p2']); assert.equal(r.p1.ref, '');
  assert.equal('ref' in M.cleanRows({ p1: { text: 'x', ref: 'https://a.b/c' } }, ['p1'], { refs: false }).p1, false);
});

test('termsFor: شروط كل بلوجر بتغلب قيم الكامبين', () => {
  const c = { ...camp, terms: { p1: { delivery: 'ship', mode: 'free', kind: 'cash', amount: 500 } } };
  assert.deepEqual(M.termsFor(c, 'p1'), { delivery: 'ship', mode: 'free', kind: 'cash', amount: 500, time: '18:00', place: '', deliverables: 'ريل' });
  assert.deepEqual(M.termsFor(c, 'p2'), { delivery: 'visit', mode: 'script', kind: 'both', amount: 300, time: '18:00', place: '', deliverables: 'ريل' });
  const x = M.collabFromCampaign(c, person);
  assert.equal(x.fee, 500); assert.equal(x.products.length, 0); assert.equal(x.delivery, 'ship'); assert.equal(x.script.mode, 'free');
  assert.equal(M.collabFromCampaign(c, { id: 'p2', name: 'y' }).script.mode, 'script');
});

test('termsFor: الساعة والمكان والمطلوب لكل بلوجر', () => {
  const c = { ...camp, terms: { p1: { time: '20:30', place: 'فرع عنيزة', deliverables: 'ستوري' } } };
  const x = M.collabFromCampaign(c, person);
  assert.equal(x.visitAt, '2027-01-05T20:30'); assert.equal(x.place, 'فرع عنيزة'); assert.equal(x.deliverables, 'ستوري');
  assert.equal(M.collabFromCampaign(c, { id: 'p2', name: 'y' }).visitAt, '2027-01-05T18:00');
});
