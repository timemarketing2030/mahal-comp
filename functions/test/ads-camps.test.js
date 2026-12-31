import { test } from 'node:test';
import assert from 'node:assert/strict';
import { linkedAds, adTotals, campSteps, showFirst } from '../../src/modules/ads/camps-model.js';
import { MODULES } from '../../src/modules/index.js';
import { modulesFor } from '../../src/core/permissions.js';
import { shot } from '../../src/modules/content/work-model.js';

const ads = [{ platform: 'meta', campaignId: '1', name: 'دهن العود - ريلز', spend: 100, revenue: 300, orders: 3, value: 250 }, { platform: 'snap', campaignId: '2', name: 'المتجر', spend: 50 }];
test('الكامبينز في الإعلانات: بالاسم لوحده، والاختيار اليدوي بيغلب، و«-» = مش مربوطة', () => {
  assert.deepEqual(linkedAds({ name: 'دهن العود' }, ads).list.map(c => c.campaignId), ['1']);
  assert.deepEqual(linkedAds({ name: 'دهن العود', ads: 'snap:2' }, ads).list.map(c => c.campaignId), ['2']);
  assert.equal(linkedAds({ name: 'دهن العود', ads: '-' }, ads).list.length, 0);
  assert.equal(linkedAds({ name: 'عود' }, ads).list.length, 0);
  assert.deepEqual(adTotals([ads[0]]), { spend: 100, purchases: 0, value: 250, orders: 3, revenue: 300, roas: 3, platRoas: 2.5 });
  assert.equal(adTotals([ads[1]]).roas, null);
});
test('الكامبينز في الإعلانات: القطع وصلت لفين، والجاهزة للرفع الأول', () => {
  const ps = [{ id: 'a', stage: 'edit' }, { id: 'b', stage: 'camp_done' }, { id: 'c', stage: 'camp_ready' }, { id: 'd', stage: 'rejected' }, { id: 'e', stage: 'camp_hold' }];
  assert.deepEqual(campSteps(ps), { up: 1, ready: 1, wait: 0, held: 1, work: 1, total: 4 });
  assert.equal(showFirst(ps)[0].id, 'c'); assert.equal(showFirst(ps).length, 4);
});
test('مكتبة الإبداع: لأي حد ليه دور في المحتوى، وبتستخبى مع القسم وبتمشي مع تركيز الشخص', () => {
  const b = { id: 'b', modules: { content: { enabled: true }, seo: { enabled: true } } }, has = (m, x = b) => modulesFor(m, x).some(y => y.id === 'library'), who = (mods, o = {}) => ({ email: 'a@x', brands: { b: { modules: mods, ...o } } });
  assert.ok(MODULES.some(m => m.id === 'library'));
  assert.equal(has(who({ content: 'viewer' })), true); assert.equal(has(who({ seo: 'manager' })), false);
  assert.equal(has(who({ content: 'manager' }), { ...b, modules: { content: { enabled: true, hidden: true } } }), false);
  assert.equal(has(who({}, { manager: true, focus: ['seo'] })), false); assert.equal(has(who({}, { manager: true, focus: ['content'] })), true);
});
test('عمود التصوير: اللي خامه اترفع بس هو اللي اتصوّر', () => {
  const raw = JSON.stringify([{ id: 'abcdefgh', name: 'r.mp4', mime: 'video/mp4', sub: 'raw', at: '2026-12-30T10:00:00Z' }]);
  assert.equal(shot({ stage: 'shoot', assets: raw }), true); assert.equal(shot({ stage: 'shoot', assets: '[]' }), false); assert.equal(shot({ stage: 'raw_ok', assets: raw }), false);
});
