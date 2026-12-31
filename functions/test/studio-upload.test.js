// تسليم التصوير والتصميم من المنصة نفسها + استكمال الرفع لما النت يقطع (بيانات تجربة)
import test from 'node:test';
import assert from 'node:assert/strict';
import { run, apply, COLS } from '../src/studio/engine.js';
import { send } from '../../src/modules/content/upload.js';

const FOLD = 'https://drive.google.com/drive/folders/';
const team = [['s@x.test', 'shooter'], ['d@x.test', 'designer'], ['a@x.test', 'approver']];
const base = (o = {}) => [{ id: 'team__#head', s: 'الفريق', o: 1, v: ['email', 'name', 'roles', 'active', 'dept', 'title'] },
  ...team.map(([e, r], i) => ({ id: 'team__' + e, s: 'الفريق', o: i + 2, v: [e, r, r, '', '', ''] })),
  { id: 'ideas__#head', s: 'الأفكار', o: 1, v: COLS },
  { id: 'ideas__M1', s: 'الأفكار', o: 2, v: COLS.map(c => ({ id: 'M1', stage: 'shoot', final_idea: 'ريل', content_type: 'ريل', log: '[]', ...o })[c] ?? '') }];
const piece = docs => Object.fromEntries(COLS.map((c, i) => [c, docs.find(d => d.id === 'ideas__M1').v[i]]));
const go = (docs, action, payload, email) => { const r = run(docs, action, { id: 'M1', ...payload }, email); assert.equal(r.ok, true, r.error); return apply(docs, r.changes); };
const add = (docs, sub, email) => go(docs, 'libAdd', { file_id: sub + '1', name: sub + '.mov', mime: 'video/quicktime', size: 9, sub, folder: FOLD + sub }, email);

test('تسليم التصوير: من غير ملف رسالة واضحة، وبملف مرفوع أو لينك بيعدّي لاعتماد التصوير', () => {
  assert.match(run(base(), 'advance', { id: 'M1', fields: { files_link: '' } }, 's@x.test').error, /ارفع ملفات التصوير/);
  const d = go(add(base(), 'raw', 's@x.test'), 'advance', { fields: { files_link: '' } }, 's@x.test');
  assert.equal(piece(d).stage, 'raw_ok'); assert.equal(piece(d).files_link, FOLD + 'raw');
  assert.equal(piece(go(base(), 'advance', { fields: { files_link: 'https://drive.google.com/x' } }, 's@x.test')).stage, 'raw_ok');
});

test('تسليم التصميم: لينك الخام مش تسليم، والنهائي المرفوع أو لينك المصمم بيعدّي', () => {
  const d = go(go(add(base(), 'raw', 's@x.test'), 'advance', { fields: {} }, 's@x.test'), 'advance', { fields: {} }, 'a@x.test');
  assert.match(run(d, 'advance', { id: 'M1', fields: { files_link: FOLD + 'raw' } }, 'd@x.test').error, /النهائي/);
  const f = go(add(d, 'final', 'd@x.test'), 'advance', { fields: { files_link: FOLD + 'raw' } }, 'd@x.test');
  assert.equal(piece(f).stage, 'final_ok'); assert.equal(piece(f).files_link, FOLD + 'final');
  const l = go(d, 'advance', { fields: { files_link: 'https://drive.google.com/mine' } }, 'd@x.test');
  assert.equal(piece(l).stage, 'final_ok'); assert.equal(piece(l).files_link, 'https://drive.google.com/mine');
});

// درايف وهمي بيستقبل أجزاء. cut = أرقام محاولات الـ PUT اللي النت بيقطع فيها
const MB = 1048576;
const drive = ({ cut = () => false, chunkFail = () => false }) => {
  const st = { got: 0, puts: 0, server: 0 };
  const take = (off, n, total) => { assert.equal(off, st.got, 'جزء مش في مكانه'); st.got += n; return st.got >= total ? { done: true, file: { id: 'F', size: total } } : { done: false, next: st.got }; };
  const opts = { wait: async () => {}, encode: async b => ({ length: b.size }), put: async (u, o) => {
    if (cut(++st.puts)) throw new TypeError('Load failed');
    const [, off, , total] = o.headers['Content-Range'].match(/(\d+)-(\d+)\/(\d+)/), r = take(+off, o.body.size, +total);
    return r.done ? { status: 200, json: async () => r.file } : { status: 308, headers: { get: () => null } }; } };
  const api = async (a, p) => {
    if (a === 'libUploadStart') return { url: 'u', name: 'n', folder: { url: FOLD + 'raw' } };
    if (p.query) return { done: false, next: st.got };
    if (chunkFail(++st.server)) throw new Error('قطع');
    return take(p.offset, p.data.length, p.total); };
  return { st, api, opts };
};
const file = { name: 'a.mov', type: 'video/quicktime', size: 30 * MB, slice: (a, b) => ({ size: b - a }) };

test('الرفع: قطع النت في النص بيكمّل من مكانه مباشر، والمنع من الأول بيمشي عن طريق السيرفر', async () => {
  const a = drive({ cut: n => n === 2 || n === 3 }), r = await send(a.api, file, { id: 'M1', sub: 'raw' }, () => {}, a.opts);
  assert.equal(r.file_id, 'F'); assert.equal(r.folder, FOLD + 'raw'); assert.equal(a.st.server, 0);
  const b = drive({ cut: () => true, chunkFail: n => n === 2 });
  assert.equal((await send(b.api, file, {}, () => {}, b.opts)).file_id, 'F'); assert.equal(b.st.puts, 1);
  const c = drive({ cut: () => true, chunkFail: () => true });
  await assert.rejects(send(c.api, file, {}, () => {}, c.opts), /قطع/);
});
