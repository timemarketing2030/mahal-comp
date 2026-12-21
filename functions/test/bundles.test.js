import test from 'node:test';
import assert from 'node:assert/strict';
import { labelUrlFor, trackingFromHistory } from '../src/bundles.js';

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
