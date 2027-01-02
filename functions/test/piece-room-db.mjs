// قاعدة وهمية في الذاكرة لدالة studio (بيانات تجربة)، مشتركة بين اختبارات شات القطعة
import assert from 'node:assert/strict';
import { studioHandler } from '../src/studio/fn.js';
import { COLS, fsKey } from '../src/studio/engine.js';

function memDb(seed) {
  const D = new Map(Object.entries(seed)), at = (o, k) => k.split('.').reduce((x, y) => x?.[y], o);
  const snap = p => ({ id: p.split('/').at(-1), exists: D.has(p), data: () => structuredClone(D.get(p)), ref: doc(p) });
  const doc = p => ({ path: p, id: p.split('/').at(-1), get: async () => snap(p), set: async (v, o) => { D.set(p, o?.merge ? { ...D.get(p), ...v } : v); }, update: async v => { assert.ok(D.has(p), p); D.set(p, { ...D.get(p), ...v }); }, delete: async () => D.delete(p), collection: c => col(p + '/' + c) });
  let n = 0;
  const col = (c, f = []) => ({ add: async v => { const r = doc(`${c}/msg${n++}`); await r.set(v); return r; }, doc: id => doc(`${c}/${id || 'auto' + n++}`), where: (k, op, v) => col(c, [...f, d => (op === 'in' ? v.includes(at(d, k)) : at(d, k) === v)]),
    get: async () => ({ docs: [...D.keys()].filter(p => p.startsWith(c + '/') && !p.slice(c.length + 1).includes('/') && f.every(t => t(D.get(p)))).map(snap) }) });
  const tx = { get: r => r.get(), set: (r, v, o) => r.set(v, o), update: (r, v) => r.update(v), delete: r => r.delete() };
  return { D, doc, collection: c => col(c), runTransaction: f => f(tx), batch: () => { const l = []; return { set: (r, v, o) => l.push(() => r.set(v, o)), update: (r, v) => l.push(() => r.update(v)), commit: async () => { for (const f of l) await f(); } }; } };
}
const roles = { 'ok@t': 'approver', 'des@t': 'designer', 'sho@t': 'shooter', 'wri@t': 'writer', 'rev@t': 'reviewer' };
export const setup = (o = {}) => {
  const seed = { 'w': {}, 'w/brands/b': { name: 'براند', modules: { content: { enabled: true, native: true } } } }, piece = { id: 'F1', stage: 'final_ok', stage_since: '2026-12-30T10:00:00Z', final_idea: 'بوست تجربة', needs_shoot: 'لا', kind: 'ثابت', deadlines: '{}', log: '[]', assets: '[]', files_link: 'https://drive.google.com/file/d/abcdefgh/view', product: 'منتج', publish_date: '2027-01-20', ...o };
  const put = (id, s, n, v) => { seed[`w/brands/b/m/studio/rows/${id}`] = { s, o: n, v, u: 1 }; };
  put('team__#head', 'الفريق', 1, ['email', 'name', 'roles', 'active', 'dept', 'title']);
  Object.entries(roles).forEach(([e, r], i) => { seed['w/members/' + e] = { name: r, brands: { b: { modules: { content: r === 'approver' ? 'approver' : 'editor' } } } }; put('team__' + e, 'الفريق', i + 2, [e, r, r, '', '', '']); });
  put('ideas__#head', 'الأفكار', 1, COLS); const key = 'ideas__' + fsKey(piece.id); put(key, 'الأفكار', 2, COLS.map(c => piece[c] ?? ''));
  const db = memDb(seed), told = [], fn = studioHandler(db, 'w', async (to, n) => { told.push([to, n]); }, undefined, undefined, undefined, undefined, o.drive);
  const call = (email, action, payload) => fn({ auth: { token: { email, email_verified: true } }, data: { brandId: 'b', action, payload: { id: 'F1', ...payload } } }).then(r => r.data);
  const row = k => db.D.get('w/brands/b/m/studio/rows/' + key).v[COLS.indexOf(k)], tasks = () => [...db.D].filter(([k]) => k.startsWith('w/tasks/edit~')).map(([, v]) => v), chat = () => [...db.D].find(([k]) => k.startsWith('w/chats/g~p-'))?.[1];
  return { db, told, call, row, tasks, chat };
};

