// «طلبات المصنع» في الوضع التجريبي: نفس منطق السيرفر (functions/src/factory-model.js) على بيانات محلية
import { attach, isFor, jobView, pickItems } from '../shared/factory-model.js';
const ago = m => new Date(Date.now() - m * 60e3).toISOString();
const seed = () => [
  { id: 'f1', bid: '', ref: '900401', channel: 'salla', status: 'making', open: true, at: ago(3200), byName: 'مسؤول المخزون', due: ago(1500).slice(0, 10), startAt: ago(3000), note: 'العميل مستعجل', items: [{ k: 0, name: 'منتج تجريبي أ', qty: 2, of: 3, done: true }, { k: 1, name: 'مخمرية تجريبية باسم طويل شوية عشان نشوف السطر بيلف إزاي', qty: 1, of: 1, done: false, opts: [{ name: 'الحجم', values: ['50 مل'] }] }] },
  { id: 'f2', bid: '', ref: '402-5550002-0000002', channel: 'amazon', status: 'new', open: true, at: ago(90), byName: 'مسؤول المخزون', due: '', note: '', items: [{ k: 0, name: 'منتج تجريبي أ', our: 'منتج تجريبي باسمه الأصلي في المحل', qty: 4, of: 4, done: false }] },
];
export const jobsOf = F => (F.factory ||= seed());
export const facInfo = (db, b, F) => ({ on: b.modules.factory?.enabled === true, to: db.members.filter(m => m.brands?.[b.id]?.modules?.factory === 'receiver').map(m => m.name), jobs: b.modules.factory?.enabled ? jobsOf(F).filter(j => j.open).map(jobView) : [] });
export const withFactory = (orders, F, bid = '') => attach(orders, jobsOf(F), bid);
export function demoFactory(F, user, data, save, find) {
  const L = jobsOf(F), j = L.find(x => x.id === data.id), on = data.on !== false, a = data.action, done = () => { save(); return { ok: true }; };
  if (a === 'count') { const n = s => L.filter(x => x.open && x.status === s).length; return { fresh: n('new'), making: n('making'), ready: n('ready') }; }
  if (a === 'list') return { days: 30, jobs: L.filter(x => x.open || x.status === 'got').map(jobView) };
  if (a === 'images') return { images: Object.fromEntries(L.map(x => [x.id, x.items.map(() => ['assets/icon-192.png'])])) };
  if (a === 'send') { const bid = data.id || '', o = find(bid, data.ref), id = 'f' + Date.now();
    L.push({ id, bid, ref: data.ref, channel: o.channel || 'salla', status: 'new', open: true, at: ago(0), byName: user?.name || '', due: '', note: data.note || '', items: pickItems(o.items, data.items, L.filter(x => x.open && isFor(x, bid, data.ref))) }); save(); return { ok: true, id, to: ['مستلم المصنع'] }; }
  if (a === 'got' || a === 'back') Object.assign(j, on ? { was: j.status, status: a, open: false, gotAt: ago(0), gotBy: user?.name } : { status: j.was, open: true });
  else if (a === 'start') Object.assign(j, on ? { status: 'making', startAt: ago(0), due: data.due || '' } : { status: 'new', due: '' });
  else if (a === 'due') j.due = data.due;
  else if (a === 'item') { j.items.find(i => i.k === data.k).done = on; if (on && j.status === 'new') j.status = 'making'; }
  else if (a === 'ready') Object.assign(j, { status: on ? 'ready' : 'making', readyAt: on ? ago(0) : null, readyBy: user?.name }), on && j.items.forEach(i => { i.done = true; });
  return done();
}
