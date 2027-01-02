// «طلبات المصنع» في الوضع التجريبي: نفس منطق السيرفر (functions/src/factory-model.js) على بيانات محلية
import { attach, attachMade, isFor, isMade, jobView, madeSet, notMadeNames, pickItems } from '../shared/factory-model.js';
const ago = m => new Date(Date.now() - m * 60e3).toISOString();
const seed = () => [
  { id: 'f1', bid: '', ref: '900401', channel: 'salla', status: 'making', open: true, at: ago(3200), byName: 'مسؤول المخزون', due: ago(1500).slice(0, 10), startAt: ago(3000), note: 'العميل مستعجل', items: [{ k: 0, name: 'منتج تجريبي أ', qty: 2, of: 3, done: true }, { k: 1, name: 'مخمرية تجريبية باسم طويل شوية عشان نشوف السطر بيلف إزاي', qty: 1, of: 1, done: false, opts: [{ name: 'الحجم', values: ['50 مل'] }] }] },
  { id: 'f2', bid: '', ref: '402-5550002-0000002', channel: 'amazon', status: 'new', open: true, at: ago(90), byName: 'مسؤول المخزون', due: '', note: '', items: [{ k: 0, name: 'منتج تجريبي أ', our: 'منتج تجريبي باسمه الأصلي في المحل', qty: 4, of: 4, done: false }] },
  { id: 'f3', stock: true, pid: '', vid: null, bid: '', ref: '', channel: '', status: 'ready', open: true, at: ago(4000), readyAt: ago(40), readyBy: 'مستلم المصنع', byName: 'مسؤول المخزون', due: '', note: '', items: [{ k: 0, name: '', qty: 20, of: 20, done: true }] },
];
const mats = F => (F.fcMats ||= [{ id: 'm1', name: 'زجاجات 50 مل', qty: '200 زجاجة', note: 'الشغل واقف على المخمريات', urgent: true, status: 'new', open: true, at: ago(300), byName: 'مستلم المصنع' }, { id: 'm2', name: 'علب كرتون للهدايا', qty: '100', note: '', urgent: false, status: 'ordered', open: true, at: ago(5000), byName: 'مستلم المصنع', orderedAt: ago(1500), orderedBy: 'مدير النظام' }]);
const made = F => (F.fcMade ||= { cats: [], on: {}, off: {} });
export const jobsOf = F => (F.factory ||= seed());
export const facInfo = (db, b, F) => ({ on: b.modules.factory?.enabled === true, to: db.members.filter(m => m.brands?.[b.id]?.modules?.factory === 'receiver').map(m => m.name), jobs: b.modules.factory?.enabled ? jobsOf(F).filter(j => j.open).map(jobView) : [], not: made(F).not || [], set: madeSet(made(F)) });
export const withFactory = (orders, F, bid = '') => attachMade(attach(orders, jobsOf(F), bid), jobsOf(F), bid);
export function demoFactory(F, user, data, save, find, desk) {
  const { rows, cats } = desk(), blank = jobsOf(F).find(x => x.stock && !x.pid); if (blank && rows[0]) { const r = rows.find(x => !x.variants.length && x.pool != null) || rows[0]; blank.pid = r.ref; Object.assign(blank.items[0], { name: r.name, ourImg: r.image }); }
  const L = jobsOf(F), j = L.find(x => x.id === data.id), on = data.on !== false, a = data.action, done = () => { save(); return { ok: true }; };
  if (a === 'count') { const n = s => L.filter(x => x.open && x.status === s).length; return { fresh: n('new'), making: n('making'), stockReady: L.filter(x => x.stock && x.open && x.status === 'ready').length, mats: mats(F).filter(m => m.status === 'new').length }; }
  if (a === 'stock') return { on: true, to: ['مستلم المصنع'], jobs: L.filter(x => x.stock && x.open).map(jobView), cfg: made(F) };
  if (a === 'made') return { cfg: made(F), cats: cats.map(c => ({ ...c, n: rows.filter(r => r.in.flat().includes(c.id)).length })) };
  if (a === 'madeSet') { const c = made(F); if (data.cats) c.cats = data.cats; else { delete c.on[data.ref]; delete c.off[data.ref]; if (data.made != null) c[data.made ? 'on' : 'off'][data.ref] = true; } c.not = notMadeNames(rows, c); return done(); }
  if (a === 'make') { const r = rows.find(x => x.ref === data.ref), v = r.variants.find(x => x.id === data.vid), id = 'f' + Date.now(); L.push({ id, stock: true, pid: r.ref, vid: data.vid || null, bid: '', ref: '', channel: '', status: 'new', open: true, at: ago(0), byName: user?.name || '', due: '', note: data.note || '', items: [{ k: 0, name: r.name, qty: data.qty, of: data.qty, done: false, ...(v ? { opts: [{ name: 'المقاس', values: [v.name] }] } : {}), ...(r.image ? { ourImg: r.image } : {}) }] }); save(); return { ok: true, id, to: ['مستلم المصنع'] }; }
  if (a === 'products') return { to: ['مستلم المصنع'], open: L.filter(x => x.stock && x.open).map(x => ({ pid: x.pid, vid: x.vid || null, qty: x.items[0].qty })), rows: rows.map(r => ({ ref: r.ref, name: r.name, cat: r.cat || '', image: r.image, qty: r.pool ?? r.qty ?? null, made: isMade(r, made(F)), variants: r.variants.map(v => ({ id: v.id, name: v.name, qty: v.pool ?? v.qty ?? null })) })) };
  if (a === 'makeAll') { const batch = 'b' + Date.now(); data.items.forEach((w, k) => { const r = rows.find(x => x.ref === w.ref), v = r.variants.find(x => x.id === w.vid);
      L.push({ id: `f${Date.now()}_${k}`, batch, stock: true, pid: r.ref, vid: w.vid || null, bid: '', ref: '', channel: '', status: 'new', open: true, at: ago(0), byName: user?.name || '', due: '', note: data.note || '', items: [{ k: 0, name: r.name, qty: w.qty, of: w.qty, done: false, ...(v ? { opts: [{ name: 'المقاس', values: [v.name] }] } : {}), ...(r.image ? { ourImg: r.image } : {}) }] }); }); save();
    return { ok: true, batch, kinds: data.items.length, pieces: data.items.reduce((n, x) => n + x.qty, 0), to: ['مستلم المصنع'] }; }
  if (a === 'matNew') { const id = 'm' + Date.now(); mats(F).unshift({ id, name: data.name, qty: data.qty, note: data.note, urgent: data.urgent, status: 'new', open: true, at: ago(0), byName: user?.name || '' }); save(); return { ok: true, id }; }
  if (a === 'matSet') { const m = mats(F).find(x => x.id === data.id); Object.assign(m, { status: data.status, open: ['new', 'ordered'].includes(data.status), ...(data.status === 'ordered' ? { orderedAt: ago(0), orderedBy: user?.name } : {}), cameAt: data.status === 'came' ? ago(0) : null }); return done(); }
  if (a === 'list') return { days: 30, jobs: L.filter(x => x.open || ['ready', 'got'].includes(x.status)).map(jobView), mats: mats(F).filter(m => m.status !== 'gone') };
  if (a === 'images') return { images: Object.fromEntries(L.map(x => [x.id, x.items.map(() => ['assets/icon-192.png'])])) };
  if (a === 'send') { const bid = data.id || '', o = find(bid, data.ref), id = 'f' + Date.now();
    L.push({ id, bid, ref: data.ref, channel: o.channel || 'salla', status: 'new', open: true, at: ago(0), byName: user?.name || '', due: '', note: data.note || '', items: pickItems(o.items, data.items, L.filter(x => x.open && isFor(x, bid, data.ref))) }); save(); return { ok: true, id, to: ['مستلم المصنع'] }; }
  if (a === 'sendAll') { const batch = 'b' + Date.now(); let n = 0;
    data.orders.forEach((w, k) => { const o = find(data.id, w.ref), items = pickItems(o.items, w.items, L.filter(x => x.open && isFor(x, data.id, w.ref))); n += items.reduce((s, i) => s + i.qty, 0);
      L.push({ id: `f${Date.now()}_${k}`, batch, bid: data.id, ref: w.ref, channel: o.channel || 'salla', status: 'new', open: true, at: ago(0), byName: user?.name || '', due: '', note: data.note || '', items }); }); save(); return { ok: true, batch, orders: data.orders.length, pieces: n, to: ['مستلم المصنع'] }; }
  if (a === 'backAll') { const l = L.filter(x => x.batch === data.batch && x.open), f = l.filter(x => x.status === 'new'); f.forEach(x => Object.assign(x, { status: 'back', open: false, was: 'new' })); save(); return { ok: true, back: f.length, kept: l.length - f.length }; }
  if (a === 'got' || a === 'back') Object.assign(j, on ? { was: j.status, status: a, open: false, gotAt: ago(0), gotBy: user?.name } : { status: j.was, open: true });
  else if (a === 'start') Object.assign(j, on ? { status: 'making', startAt: ago(0), due: data.due || '' } : { status: 'new', due: '' });
  else if (a === 'due') j.due = data.due;
  else if (a === 'item') { j.items.find(i => i.k === data.k).done = on; if (on && j.status === 'new') j.status = 'making'; }
  else if (a === 'ready') Object.assign(j, { status: on ? 'ready' : 'making', open: !on || !!j.stock, readyAt: on ? ago(0) : null, readyBy: user?.name }), on && j.items.forEach(i => { i.done = true; });
  return done();
}
