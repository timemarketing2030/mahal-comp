// الموردين: للمالك ومدير النظام بس في الواجهة والسيرفر والقواعد والباك أب، وتنضيف البيانات.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { modulesFor, roleIn } from '../../src/core/permissions.js';
import { modRole, PRIVATE_MODULES } from '../src/roles.js';
import { canRead } from '../src/assistant.js';
import { assignable } from '../src/brand-team.js';
import { SKIP_PATHS } from '../src/backup-model.js';
import { cleanPhone, cleanLink, cleanSupplier, search, waLink } from '../../src/modules/suppliers/model.js';

const brand = { id: 'a', modules: { suppliers: { enabled: true } } };
const outsiders = [
  { email: 'm@x', brands: { a: { manager: true, modules: { suppliers: 'manager' } } } },
  { email: 'v@x', brands: { a: { modules: { suppliers: 'viewer', accounting: 'manager' } } } },
  { email: 'f@x', brands: { a: { follower: true, modules: { sales: 'manager' } } } },
];

test('الموردين للمالك ومدير النظام بس، في أي براند من غير تفعيل', () => {
  for (const boss of [{ isOwner: true }, { isAdmin: true }]) {
    assert.ok(modulesFor(boss, { id: 'new', modules: {} }).some(m => m.id === 'suppliers'));
    assert.equal(roleIn(boss, 'a', 'suppliers'), 'manager'); assert.equal(modRole(boss, 'a', 'suppliers'), 'manager'); assert.ok(canRead(boss, 'a', 'suppliers'));
  }
  for (const m of outsiders) {
    assert.ok(!modulesFor(m, brand).some(x => x.id === 'suppliers'), m.email);
    assert.equal(roleIn(m, 'a', 'suppliers'), null); assert.equal(modRole(m, 'a', 'suppliers'), null); assert.equal(canRead(m, 'a', 'suppliers'), false);
  }
  assert.ok(PRIVATE_MODULES.includes('suppliers')); assert.equal(assignable(brand, 'suppliers'), false);
});

test('القواعد قافلة m/suppliers على boss، والعامة مستثنياه، وشيت البراند مابياخدوش', () => {
  const r = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  assert.match(r, /match \/m\/suppliers\/\{rest=\*\*\} \{ allow read, create, update: if boss\(\); allow delete: if false; \}/);
  const generic = r.split('match /m/{moduleId}/{rest=**} {')[1].split('}')[0];
  assert.equal(generic.match(/'suppliers'/g).length, 2);
  assert.ok(SKIP_PATHS.has('m/suppliers/list'));
});

test('تنضيف بيانات المورد', () => {
  assert.equal(cleanPhone('٠٥٥ ١٢٣ ٤٥٦٧'), '+966551234567'); assert.equal(cleanPhone('+86 138 0013 8000'), '+8613800138000');
  assert.equal(cleanPhone('0112345678'), '0112345678'); assert.equal(cleanPhone('abc'), null); assert.equal(cleanPhone(''), '');
  assert.equal(waLink('0112345678'), null); assert.equal(waLink('+966551234567'), 'https://wa.me/966551234567');
  assert.equal(cleanLink('example.com/a'), 'https://example.com/a'); assert.equal(cleanLink('javascript:alert(1)'), null); assert.equal(cleanLink(''), '');
  const old = [{ id: '1', name: 'شركة الأمل', phone: '+966551234567' }];
  assert.match(cleanSupplier({ name: ' ' }).error, /اسم/); assert.match(cleanSupplier({ name: 'شركه الامل' }, old).error, /الاسم/);
  assert.match(cleanSupplier({ name: 'غيرها', phone: '0551234567' }, old).error, /الرقم/);
  assert.equal(cleanSupplier({ name: ' جديد ' }, old).value.name, 'جديد');
});

test('البحث بالاسم والصنف والرقم', () => {
  const l = [{ name: 'ب', supplies: 'زجاجات عطور', phone: '+966551234567' }, { name: 'أمل', supplies: 'كراتين' }];
  assert.deepEqual(search(l, '').map(x => x.name), ['أمل', 'ب']); assert.equal(search(l, 'امل').length, 1);
  assert.equal(search(l, 'عطور زجاجات')[0].name, 'ب'); assert.equal(search(l, '0551234')[0].name, 'ب'); assert.equal(search(l, 'مفيش').length, 0);
});
