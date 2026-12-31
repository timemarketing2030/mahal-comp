// لغة المنصة: لهجة كل شخص (اختياره أو لغة البراند)، وتحويل الكلام من غير ما يبوظ كلمات أو أسماء شبهها.
import test from 'node:test';
import assert from 'node:assert/strict';
import { saudize, toDialect } from '../../src/core/dialect.js';
import { VERBS } from '../../src/core/dialect-words.js';
import { collect } from '../dialect-words.mjs';
import { memberLang, cleanLang, LANGS } from '../src/lang.js';
import { lookPatch } from '../src/brand-traits.js';
import { newBrand } from '../src/brand-types.js';
import { brandTeamHandlers } from '../src/brand-team.js';
import * as ai from '../src/assistant.js';

test('مصري ← سعودي بكلمات كاملة', () => {
  assert.equal(saudize('مفيش مهام مفتوحة عليك دلوقتي'), 'ما فيه مهام مفتوحة عليك الحين');
  assert.equal(saudize('طلبات النهارده'), 'طلبات اليوم');
  assert.equal(saudize('إيه أخبار المبيعات النهارده مقارنة بامبارح؟'), 'وش أخبار المبيعات اليوم مقارنة بأمس؟');
  assert.equal(saudize('والنهارده كده'), 'واليوم كذا');
  assert.equal(saudize('القسم ده للمديرين'), 'القسم هذا للمديرين');
});
test('الأفعال بتتصرّف: حاضر ومستقبل ونفي ومبني للمجهول', () => {
  assert.equal(saudize('البوليصة ماوصلتش وهتتبعت النهارده'), 'البوليصة ما وصلت وبتنرسل اليوم');
  assert.equal(saudize('بيتحفظ لوحده، ومش هيظهر لحد'), 'ينحفظ لوحده، ومو بيظهر لأحد');
  assert.equal(saudize('ماتقدرش تبعتله اللينك'), 'ما تقدر ترسل له الرابط');
  assert.equal(toDialect('ماتقدرش تبعتله اللينك دلوقتي', 'ye'), 'ما تقدرش ترسل له الرابط ذلحين');
  assert.equal(toDialect('الطلب هيوصل النهارده', 'ye'), 'الطلب با يوصل اليوم');
  assert.equal(toDialect('الطلب هيوصل', 'eg'), 'الطلب هيوصل');
});
test('معنى الكلمة من اللي جنبها', () => {
  assert.equal(saudize('ليه بيحصل كده؟'), 'ليش يحصل كذا؟');
  assert.equal(saudize('أي حد ليه دور'), 'أي أحد له دور');
  assert.equal(saudize('حد أقصى'), 'حد أقصى');
});
test('مابيلمسش كلمات جواها نفس الحروف ولا أسماء شبه الأفعال', () => {
  for (const w of ['مشروع', 'دليل', 'ديسمبر', 'فيديو', 'دولار', 'بيده', 'عشان', 'مشترك', 'واتساب', 'اتصال', 'هيثم', 'بندر', 'هنادي', 'بيومي', 'بيانات', 'بتجديد', 'هدية', 'لدي'])
    for (const d of ['sa', 'ye']) assert.equal(toDialect(w, d), w);
  assert.equal(saudize(''), '');
});
test('قايمة الأفعال مش قديمة أوي (لو وقع: node functions/dialect-words.mjs)', () => {
  const have = new Set(VERBS.split(/\s+/)), miss = collect().filter(w => !have.has(w));
  assert.ok(miss.length < 80, `${miss.length} فعل جديد مش في القايمة`);
});
test('لغة الشخص: اختياره، وإلا لغة براندُه، والمالك ومدير النظام مابيتأثروش', () => {
  const B = [{ id: 'a', lang: 'ye' }, { id: 'b', lang: 'sa' }, { id: 'c' }], on = (...ids) => Object.fromEntries(ids.map(i => [i, {}]));
  assert.equal(memberLang({ brands: on('a') }, B), 'ye');
  assert.equal(memberLang({ brands: on('a'), dialect: 'eg' }, B), 'eg');
  assert.equal(memberLang({ brands: on('a', 'b') }, B), 'eg');
  assert.equal(memberLang({ brands: on('c') }, B), 'eg');
  assert.equal(memberLang({ isAdmin: true, brands: on('a') }, B), 'eg');
  assert.equal(memberLang({ isOwner: true, dialect: 'sa' }, B), 'sa');
  assert.equal(cleanLang(''), null);
  assert.throws(() => cleanLang('fr'));
});
test('لغة البراند بتتحفظ من الإنشاء ومن الخصائص', () => {
  assert.equal(newBrand({ id: 'xx', name: 'س', type: 'store', lang: 'sa' }).lang, 'sa');
  assert.equal(newBrand({ id: 'xx', name: 'س', type: 'store' }).lang, 'eg');
  assert.deepEqual(lookPatch({ lang: 'ye' }).patch, { lang: 'ye' });
  assert.throws(() => lookPatch({ lang: 'xx' }));
});
test('السيرفر: كل واحد يغيّر لغته هو، ومدير البراند يغيّر لغة فريقه بس', async () => {
  const docs = { 'w/brands/a': { name: 'أ', lang: 'sa' }, 'w/members/mgr@x.co': { name: 'م', brands: { a: { manager: true } } }, 'w/members/emp@x.co': { name: 'ع', brands: { a: { modules: {} } } }, 'w/members/own@x.co': { isOwner: true, brands: { a: {} } } };
  const doc = p => ({ get: async () => ({ exists: !!docs[p], data: () => docs[p] }), update: async x => Object.assign(docs[p], x), set: async x => { docs[p] = x; } });
  const added = [], HttpsError = class extends Error { constructor(c, m) { super(m); this.code = c; } };
  const { handle } = brandTeamHandlers({ db: { doc }, WS: 'w', HttpsError, log: async () => {}, addPhoneMember: async x => { added.push(x); return { email: 'p' }; } });
  const as = (email, data) => handle({ auth: { token: { email, email_verified: true } }, data });
  await as('emp@x.co', { action: 'myLang', lang: 'ye' }); assert.equal(docs['w/members/emp@x.co'].dialect, 'ye');
  await assert.rejects(as('ghost@x.co', { action: 'myLang', lang: 'ye' }));
  await assert.rejects(as('emp@x.co', { action: 'myLang', lang: 'zz' }));
  await as('mgr@x.co', { action: 'lang', brandId: 'a', email: 'emp@x.co', lang: '' }); assert.equal(docs['w/members/emp@x.co'].dialect, null);
  await assert.rejects(as('emp@x.co', { action: 'lang', brandId: 'a', email: 'mgr@x.co', lang: 'sa' }));
  await assert.rejects(as('mgr@x.co', { action: 'lang', brandId: 'a', email: 'own@x.co', lang: 'sa' }));
  await as('mgr@x.co', { action: 'add', brandId: 'a', name: 'ج', email: 'new@x.co', lang: 'ye' }); assert.equal(docs['w/members/new@x.co'].dialect, 'ye');
  await as('mgr@x.co', { action: 'add', brandId: 'a', name: 'ج', phone: '+967700000000' }); assert.equal(added[0].lang, null); // البراند ليه لغة، فالرقم مايغلبهاش
});
test('المساعد بيتكلم بلغة الشخص', () => {
  const base = { brands: [{ id: 'a', lang: 'ye' }], today: '2026-12-20', modules: '' };
  assert.match(ai.systemPrompt({ ...base, me: { email: 'a@x', isOwner: true, dialect: 'sa' } }), /اللهجة السعودية/);
  assert.match(ai.systemPrompt({ ...base, me: { email: 'b@x', isAdmin: true } }), /العامية المصرية/);
  assert.match(ai.systemPrompt({ ...base, me: { email: 'c@x', brands: { a: {} } } }), /اللهجة اليمنية/);
  assert.deepEqual(LANGS.map(l => l.id), ['eg', 'sa', 'ye']);
});
