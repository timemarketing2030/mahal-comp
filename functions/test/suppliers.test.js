// الموردين: للمالك ومدير النظام ومدير البراند بس في الواجهة والسيرفر والقواعد والباك أب، وتنضيف البيانات.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { modulesFor, roleIn } from '../../src/core/permissions.js';
import { modRole } from '../src/roles.js';
import { canRead } from '../src/assistant.js';
import { assignable } from '../src/brand-team.js';
import { SKIP_PATHS } from '../src/backup-model.js';
import { cleanPhone, cleanLink, cleanSupplier, search, waLink, parseVcard, uniqTel } from '../../src/modules/suppliers/model.js';

const brand = { id: 'a', modules: { suppliers: { enabled: true } } };
const outsiders = [
  { email: 'other@x', brands: { b: { manager: true }, a: { modules: { suppliers: 'manager', orders: 'viewer' } } } },
  { email: 'v@x', brands: { a: { modules: { suppliers: 'viewer', accounting: 'manager' } } } },
  { email: 'f@x', brands: { a: { follower: true, modules: { sales: 'manager' } } } },
];

test('الموردين للمالك ومدير النظام ومدير البراند بس، في أي براند من غير تفعيل', () => {
  for (const boss of [{ isOwner: true }, { isAdmin: true }, { brands: { a: { manager: true, focus: ['products'] } } }]) {
    assert.ok(modulesFor(boss, { id: 'a', modules: {} }).some(m => m.id === 'suppliers'));
    assert.equal(roleIn(boss, 'a', 'suppliers'), 'manager'); assert.equal(modRole(boss, 'a', 'suppliers'), 'manager'); assert.ok(canRead(boss, 'a', 'suppliers'));
  }
  for (const m of outsiders) {
    assert.ok(!modulesFor(m, brand).some(x => x.id === 'suppliers'), m.email);
    assert.equal(roleIn(m, 'a', 'suppliers'), null); assert.equal(modRole(m, 'a', 'suppliers'), null); assert.equal(canRead(m, 'a', 'suppliers'), false);
  }
  assert.equal(assignable(brand, 'suppliers'), false);
});

test('اللوحة المجمّعة للمالك ومدير النظام بس', () => {
  const sees = m => modulesFor(m, brand).some(x => x.id === 'suppliersHub');
  assert.ok(sees({ isOwner: true }) && sees({ isAdmin: true })); assert.ok(!sees({ brands: { a: { manager: true } } })); assert.ok(!outsiders.some(sees));
});

test('القواعد قافلة m/suppliers على الإدارة، والعامة مستثنياه، وشيت البراند مابياخدوش', () => {
  const r = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  assert.match(r, /match \/m\/suppliers\/\{rest=\*\*\} \{ allow read, create, update: if boss\(\) \|\| \(member\(\) && brandMgr\(b\)\); allow delete: if false; \}/);
  const generic = r.split('match /m/{moduleId}/{rest=**} {')[1].split('}')[0];
  assert.equal(generic.match(/'suppliers'/g).length, 2);
  assert.ok(SKIP_PATHS.has('m/suppliers/list') && SKIP_PATHS.has('m/suppliers/photos'));
});

test('تنضيف بيانات المورد', () => {
  assert.equal(cleanPhone('٠٥٥ ١٢٣ ٤٥٦٧'), '+966551234567'); assert.equal(cleanPhone('+86 138 0013 8000'), '+8613800138000');
  assert.equal(cleanPhone('0112345678'), '0112345678'); assert.equal(cleanPhone('abc'), null); assert.equal(cleanPhone(''), '');
  assert.equal(waLink('0112345678'), null); assert.equal(waLink('+966551234567'), 'https://wa.me/966551234567');
  assert.equal(cleanLink('example.com/a'), 'https://example.com/a'); assert.equal(cleanLink('javascript:alert(1)'), null); assert.equal(cleanLink(''), '');
  const old = [{ id: '1', name: 'شركة الأمل', phone: '+966551234567' }];
  assert.match(cleanSupplier({ name: ' ' }).error, /اسم/); assert.match(cleanSupplier({ name: 'شركه الامل' }, old).error, /الاسم/);
  assert.match(cleanSupplier({ name: 'غيرها', phone: '0551234567' }, old).error, /الرقم/);
  assert.match(cleanSupplier({ name: 'س', email: 'x@' }).error, /الإيميل/);
  assert.equal(cleanSupplier({ name: ' جديد ' }, old).value.name, 'جديد');
});

test('البحث بالاسم والصنف والرقم', () => {
  const l = [{ name: 'ب', supplies: 'زجاجات عطور', phone: '+966551234567' }, { name: 'أمل', supplies: 'كراتين' }];
  assert.deepEqual(search(l, '').map(x => x.name), ['أمل', 'ب']); assert.equal(search(l, 'امل').length, 1);
  assert.equal(search(l, 'عطور زجاجات')[0].name, 'ب'); assert.equal(search(l, '0551234')[0].name, 'ب'); assert.equal(search(l, 'مفيش').length, 0);
});

test('جهة اتصال من ملف vcf (آيفون وأندرويد القديم)، والأرقام من غير تكرار', () => {
  assert.deepEqual(parseVcard('BEGIN:VCARD\r\nVERSION:3.0\r\nN:;خالد;;;\r\nFN:خالد الزجاج\r\nitem1.TEL;type=pref:+966 55 123 4567\r\nTEL;type=CELL:0551234567\r\nEND:VCARD\r\nBEGIN:VCARD\r\nFN:تاني\r\nEND:VCARD'), { name: 'خالد الزجاج', tel: ['+966 55 123 4567', '0551234567'] });
  assert.equal(parseVcard('BEGIN:VCARD\nFN;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:=D8=A3=\n=D8=A8\nEND:VCARD').name, 'أب');
  assert.equal(parseVcard('hello'), null);
  assert.deepEqual(uniqTel(['+966 55 123 4567', '0551234567', ' ', '011 234 5678']), ['+966551234567', '0112345678']);
});
