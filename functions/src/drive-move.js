// نسخ ملفات البراند من درايف لدرايف (من درايف المنصة أو حساب قديم للحساب المربوط) في الخلفية، حتة كل 5 دقايق لحد ما يخلص.
// نسخ بس: مفيش أي مسح من المكان القديم. وبعد ما الملفات كلها تتنسخ، اللينكات جوه المنصة بتتحوّل للنسخ الجديدة.
//   driveMoves/<b>              { state: run | link | done | wait | stopped, from, to, n, of, bytes, failed, skipped, error, lease }
//   driveMoves/<b>/items/<id>   كل ملف أو فولدر برقمه القديم { type, name, size, parent (الفولدر الجديد), to, state: todo | done | fail | skip }
//   secrets/_drivemove_<b>      { id, url }   لينك رفع الملف اللي واقف في النص
import { randomUUID } from 'node:crypto';
import { ACTIONS, DIR, GDOC, GSHEET, driveOf, streamTo } from './gdrive.js';
import { relayCall } from './salla-http.js';
import * as P from './products.js';

const LEASE = 11 * 6e4, TRIES = 3;
const OFFICE = 'application/vnd.openxmlformats-officedocument.';
const EXPORT = { [GDOC]: OFFICE + 'wordprocessingml.document', [GSHEET]: OFFICE + 'spreadsheetml.sheet', 'application/vnd.google-apps.presentation': OFFICE + 'presentationml.presentation' };
const STOP = new Set(['full', 'auth', 'off', 'root']); // مشكلة في الحساب كله مش في ملف: النسخ بيقف ويستنى

// كل رقم ملف قديم جوه أي نص بيتبدل بالجديد. بيرجّع نفس الحاجة لو مفيش تغيير
const TOKEN = /[-\w]{25,}/g;
export function swapIds(v, map) {
  if (typeof v === 'string') return v.length < 25 ? v : v.replace(TOKEN, t => map.get(t) || t);
  if (Array.isArray(v)) { let hit = false; const out = v.map(x => { const y = swapIds(x, map); if (y !== x) hit = true; return y; }); return hit ? out : v; }
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) { let hit = false; const out = {}; for (const [k, x] of Object.entries(v)) { const y = swapIds(x, map); if (y !== x) hit = true; out[k] = y; } return hit ? out : v; }
  return v;
}
// الحقول اللي اتغيرت بس (أول مستوى)
export const changed = (d, map) => { const out = {}; for (const [k, v] of Object.entries(d)) { const y = swapIds(v, map); if (y !== v) out[k] = y; } return Object.keys(out).length ? out : null; };

export function mover({ db, WS, relay = relayCall, drive = driveOf, fetchFn = fetch, now = () => Date.now() }) {
  const ref = b => db.doc(`${WS}/driveMoves/${b}`), items = b => ref(b).collection('items'), keep = b => db.doc(`${WS}/secrets/_drivemove_${b}`);
  const dr = k => drive(k, { store: db, fetchFn });
  const bad = r => Object.assign(new Error(r?.error || 'الدرايف القديم ماردّش'), { code: r?.code });
  // المصدر: الوسيط (central) أو حساب مربوط
  const source = from => async (payload, opts) => { const r = from === 'central' ? await relay(payload, opts) : await ACTIONS[payload.action](dr(from), payload); if (!r?.ok) throw bad(r); return r; };

  // roots = [{ id القديم, to الجديد }]، skip = أرقام مابتتنسخش (شيت الباك أب)
  async function start(b, { from, to, roots, skip = [], by }) {
    const at = new Date(now()).toISOString(), way = `${from}>${to}`, old = (await items(b).get()).docs.filter(d => d.data().way !== way); // خريطة نقل أقدم بين حسابات تانية
    for (let i = 0; i < old.length; i += 400) { const w = db.batch(); old.slice(i, i + 400).forEach(d => w.delete(d.ref)); await w.commit(); }
    const batch = db.batch();
    for (const r of roots) batch.set(items(b).doc(r.id), { type: DIR, root: true, to: r.to, state: 'todo', way, at });
    for (const id of skip) batch.set(items(b).doc(id), { state: 'skip', way, at });
    batch.set(ref(b), { state: 'run', from, to, n: 0, of: 0, bytes: 0, failed: 0, skipped: 0, linked: 0, error: null, by, at, lease: 0 });
    await batch.commit();
  }
  const retry = async (b, all) => {
    if (all) { const l = (await items(b).where('state', '==', 'fail').get()).docs; for (let i = 0; i < l.length; i += 400) { const w = db.batch(); l.slice(i, i + 400).forEach(d => w.update(d.ref, { state: 'todo', tries: 0 })); await w.commit(); } }
    await ref(b).update({ state: 'run', error: null, failed: 0, lease: 0 });
  };

  const byOld = async (d, parent, old) => (await d.list(d.kids(parent, ` and appProperties has { key='mahalSrc' and value='${old}' }`), { pageSize: 1 })).files?.[0];
  async function folder(b, m, d, src, id, it) {
    let to = it.to;
    if (!to) { const f = await byOld(d, it.parent, id) || await d.create({ name: it.name, mimeType: DIR, parents: [it.parent], appProperties: { mahalSrc: id } }); to = f.id; await items(b).doc(id).update({ to }); }
    let next = it.next || null;
    do {
      const r = await src({ action: 'driveTree', id, next }, { timeoutMs: 120000 }), rows = r.items || [];
      const had = rows.length ? await db.getAll(...rows.map(x => items(b).doc(x.id))) : [], w = db.batch(); let fresh = 0;
      rows.forEach((x, i) => { if (had[i].exists) return; if (x.type !== DIR) fresh++;
        w.set(items(b).doc(x.id), { type: x.type, name: x.name, size: x.size || 0, parent: to, state: 'todo', way: `${m.from}>${m.to}`, ...(x.pub ? { pub: true } : {}), ...(x.type === GSHEET && x.editors?.length ? { editors: x.editors.slice(0, 30) } : {}) }); });
      next = r.next || null; w.update(items(b).doc(id), next ? { next } : { next: null, state: 'done' }); w.update(ref(b), { of: m.of += fresh }); await w.commit();
    } while (next);
  }
  // بيرجّع رقم النسخة، أو null لو الوقت خلص في النص، أو false لو النوع ده مابيتنسخش (اختصار، فورم)
  async function file(b, d, src, id, it, until) {
    const old = await byOld(d, it.parent, id); if (old) return old.id;
    const meta = { name: it.name, parents: [it.parent], appProperties: { mahalSrc: id } };
    if (/^application\/vnd\.google-apps\./.test(it.type)) {
      const mime = EXPORT[it.type]; if (!mime) return false;
      const r = await src({ action: 'driveExport', id, mime }, { timeoutMs: 120000 });
      return (await d.multipart({ meta: { ...meta, mimeType: it.type }, mime, buf: Buffer.from(r.data, 'base64') })).id;
    }
    if (!it.size) return (await d.create({ ...meta, mimeType: it.type })).id;
    const saved = (await keep(b).get()).data(), read = async (start, end) => Buffer.from((await src({ action: 'driveBytes', id, start, end }, { timeoutMs: 120000 })).data, 'base64');
    const f = await streamTo(d, { meta: { ...meta, mimeType: it.type }, mime: it.type, size: it.size, read, saved: saved?.id === id ? saved : null, save: url => keep(b).set({ id, url }), until });
    if (f) await keep(b).delete();
    return f?.id || null;
  }

  // تحويل اللينكات جوه المنصة: كل مستندات أقسام البراند، ومهامه
  async function relink(b, map, until) {
    let n = 0; const B = db.doc(`${WS}/brands/${b}`), brand = (await B.get()).data() || {}, media = `${B.path}/m/studio/media/`;
    async function one(d) {
      const path = d.ref.path, moved = path.startsWith(media) && map.get(d.id);
      if (moved) { const to = db.doc(media + moved); if (!(await to.get()).exists) { await to.set({ ...swapIds(d.data(), map), id: moved }); n++; } return; } // المعاينات متسجلة برقم الملف
      if (!changed(d.data(), map)) return;
      await db.runTransaction(async tx => { const x = (await tx.get(d.ref)).data(), up = x && changed(x, map); if (!up) return;
        if (up.images && path.startsWith(`${B.path}/m/products/items/`)) { const pc = P.keepSrc({ ...x, ...up }, P.srcSig(x), P.liveChannels(brand)); if (pc) up.perChannel = swapIds(pc, map); } // تغيير مكان الصورة مش تعديل في المنتج
        tx.update(d.ref, up); }); n++;
    }
    async function col(c) {
      let last = null;
      for (;;) {
        if (now() > until) throw Object.assign(new Error('late'), { late: true });
        const q = c.orderBy('__name__').limit(200), s = await (last ? q.startAfter(last) : q).get();
        for (const d of s.docs) await one(d);
        if (s.size < 200) break; last = s.docs.at(-1);
      }
    }
    async function deep(doc, level) { for (const c of await doc.listCollections()) { await col(c); if (level < 3) { const l = await c.listDocuments(); if (l.length <= 300) for (const x of l) await deep(x, level + 1); } } }
    for (const mod of await B.collection('m').listDocuments()) { const s = await mod.get(); if (s.exists) await one(s); await deep(mod, 0); }
    for (const d of (await db.collection(`${WS}/tasks`).where('brandId', '==', b).get()).docs) await one(d);
    return n;
  }

  // دورة شغل واحدة على براند. بيرجّع حالة النقل لو خلص أو وقف دلوقتي، غير كده null
  async function step(b, budget = 420e3) {
    const until = now() + budget, id = randomUUID();
    const m = await db.runTransaction(async tx => { const x = (await tx.get(ref(b))).data(); if (!x || !['run', 'link'].includes(x.state) || x.lease > now()) return null; tx.update(ref(b), { lease: now() + LEASE, run: id }); return x; });
    if (!m) return null;
    const alive = async () => { const x = (await ref(b).get()).data(); return x?.run === id && ['run', 'link'].includes(x.state); };
    const end = async up => { await db.runTransaction(async tx => { const x = (await tx.get(ref(b))).data(); if (x?.run === id) tx.update(ref(b), x.state === 'stopped' ? { lease: 0 } : { ...up, lease: 0 }); }); return up.state && up.state !== 'link' ? (await ref(b).get()).data() : null; };
    const d = dr(m.to), src = source(m.from);
    try {
      while (m.state === 'run') {
        const l = (await items(b).where('state', '==', 'todo').limit(40).get()).docs;
        if (!l.length) { await ref(b).update({ state: m.state = 'link' }); break; }
        for (const x of l) {
          if (now() > until || !await alive()) return end({});
          const it = x.data();
          try {
            if (it.type === DIR) { await folder(b, m, d, src, x.id, it); continue; }
            const to = await file(b, d, src, x.id, it, until); if (to === null) return end({});
            if (to && it.pub) await d.share(to, { role: 'reader', type: 'anyone' });
            if (to) for (const emailAddress of it.editors || []) await d.share(to, { role: 'writer', type: 'user', emailAddress }).catch(() => {});
            await x.ref.update(to ? { to, state: 'done' } : { state: 'skip' });
            await ref(b).update(to ? { n: ++m.n, bytes: m.bytes += it.size || 0 } : { skipped: ++m.skipped });
          } catch (e) {
            if (STOP.has(e.code)) throw e;
            const tries = (it.tries || 0) + 1, fail = tries >= TRIES; console.warn('drive move', b, x.id, e.message);
            await x.ref.update({ tries, ...(fail ? { state: 'fail', error: String(e.message).slice(0, 200) } : {}) });
            if (fail) await ref(b).update({ failed: ++m.failed });
          }
        }
      }
      const map = new Map((await items(b).get()).docs.filter(x => x.data().to && x.data().to !== x.id).map(x => [x.id, x.data().to]));
      const linked = await relink(b, map, until);
      return end({ state: 'done', linked: (m.linked || 0) + linked, error: null, doneAt: new Date(now()).toISOString() });
    } catch (e) {
      if (e.late) return end({});
      console.warn('drive move stop', b, e.message);
      return end({ state: 'wait', error: String(e.message || e).slice(0, 300), code: e.code || null });
    }
  }
  const stop = b => ref(b).update({ state: 'stopped' });
  const fails = async b => (await items(b).where('state', '==', 'fail').limit(20).get()).docs.map(x => ({ name: x.data().name || '', error: x.data().error || '' }));
  return { ref, start, step, stop, retry, fails, relink };
}
