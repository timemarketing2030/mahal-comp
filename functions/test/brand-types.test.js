import test from 'node:test';
import assert from 'node:assert/strict';
import { BRAND_TYPES, idFrom, idProblem, newBrand, brandSlots, setOwner } from '../src/brand-types.js';
import { SECTIONS, sectionShown } from '../src/brand-traits.js';
import { MODULES } from '../../src/modules/index.js';

test('كل نوع براند أقسامه موجودة وبتظهر لوحدها', () => {
  const ids = new Set(MODULES.filter(m => m.scope === 'brand').map(m => m.id));
  for (const t of BRAND_TYPES) {
    const b = newBrand({ id: 'nb', name: ' براند   جديد ', type: t.id });
    assert.equal(b.type, t.id); assert.equal(b.name, 'براند جديد');
    for (const m of t.modules) { assert.ok(ids.has(m), m); assert.ok(sectionShown(b, m), m); }
    const on = SECTIONS.filter(s => s !== 'suppliers' && sectionShown(b, s));
    assert.deepEqual(new Set(on), new Set([...t.modules.filter(m => m !== 'orders'), ...(t.modules.includes('orders') ? ['channels'] : [])]));
  }
});
test('براند جديد: المعرّف والاسم والنوع بيتراجعوا', () => {
  assert.equal(idFrom('My Brand!'), 'my-brand'); assert.equal(idFrom('عطور'), '');
  assert.ok(idProblem('')); assert.ok(idProblem('all')); assert.ok(idProblem('nb', ['nb'])); assert.equal(idProblem('nb'), null);
  assert.throws(() => newBrand({ id: 'nb', name: ' ', type: 'store' })); assert.throws(() => newBrand({ id: 'nb', name: 'x', type: 'toString' }));
});
test('اشتراك مالك البراند: العدد بيتحسب من البراندات الشغالة بس', () => {
  const m = { email: 'a@x.test', brandLimit: 2 }, live = ['a', 'b', 'c'];
  assert.equal(brandSlots(m, live).left, 2);
  setOwner(m, 'a'); assert.deepEqual(m.brands.a, { modules: {}, brandOwner: true, manager: true }); assert.equal(m.outside, true);
  setOwner(m, 'b'); assert.equal(brandSlots(m, live).left, 0); assert.equal(brandSlots(m, ['a', 'c']).left, 1); // b اتأرشف
  delete m.brandLimit; assert.equal(brandSlots(m, live).left, Infinity);
});
