// تنزيل شغل المهمة المعتمد في مكانه، والرجوع فيه (السيرفر). القواعد في task-land.js
import { HttpsError } from 'firebase-functions/v2/https';
import { modRole } from './roles.js';
import { itemId } from './products.js';
import * as J from './journey.js';
import { newRequest, loadCfg } from './journey-fn.js';
import { landProductImages, setProductImages } from './products-sync.js';
import { COLS } from './studio/engine.js';
import { BUSY_MS, assetRow, canLand, cleanPlace, codesIn, guessPlace, labelOf, landFiles, mediaRow, placeBlock, placesFor, unlandImages } from './task-land.js';

const bad = m => { throw new HttpsError('failed-precondition', m); };
const SHUT = ['published', 'rejected', 'cancelled', 'archived'];
export function lander({ db, WS, isBoss, readFile }) {
  const base = b => `${WS}/brands/${b}/m`, one = async p => (await db.doc(p).get()).data() || null, cell = (v, k) => String(v?.[COLS.indexOf(k)] || '').trim();
  // الأقسام اللي الشغل ينفع ينزل فيها: القسم شغال، وحد من أصحاب المهمة (المعتمد/اللي نزّلها/المتابع/المنفّذ) ليه شغل فيه مش مشاهدة بس
  async function modsOf(t, me) {
    const brand = await one(`${WS}/brands/${t.brandId}`), emails = [...new Set([t.by, t.follow, t.assignee, t.approvedBy].filter(e => String(e || '').includes('@') && e !== me?.email))];
    const people = [...(me ? [me] : []), ...(await Promise.all(emails.map(async e => ({ ...await one(`${WS}/members/${e}`), email: e }))))];
    const out = [];
    for (const m of ['content', 'products']) {
      if (!brand?.modules?.[m]?.enabled) continue;
      if (people.some(p => !['viewer', null, undefined].includes(modRole(p, t.brandId, m)))) { out.push(m); continue; }
      if (m === 'products') { const cfg = await loadCfg(t.brandId); if (people.some(p => modRole(p, t.brandId, m) && cfg.steps.some(s => s.fields.some(f => f.type === 'images') && J.canStep(cfg, { email: p.email }, s.id)))) out.push(m); }
    }
    return out;
  }
  const itemRow = (id, x) => ({ id, sku: x.sku || '', name: x.name || '', n: (x.images || []).length });
  const pieceRow = (id, v) => ({ id, name: (cell(v, 'final_idea') || cell(v, 'summary') || id).slice(0, 120), stage: cell(v, 'stage') });
  async function found(t, kinds) {
    const codes = codesIn(t); if (!codes.length) return {};
    const items = [], pieces = [];
    if (kinds.includes('product')) for (const c of codes) {
      const x = await one(`${base(t.brandId)}/products/items/${itemId(c)}`);
      if (x && !x.deleted) items.push(itemRow(itemId(c), x));
      else for (const L of (await one(`${base(t.brandId)}/products/requests/${c}`))?.lines || []) if (L.itemId) { const y = await one(`${base(t.brandId)}/products/items/${L.itemId}`); if (y && !y.deleted) items.push(itemRow(L.itemId, y)); }
    }
    if (kinds.includes('piece')) for (const c of codes) { const r = await one(`${base(t.brandId)}/studio/rows/ideas__${c}`); if (r?.v) pieces.push(pieceRow(c, r.v)); }
    return { items: items.filter((x, i) => items.findIndex(y => y.id === x.id) === i), pieces };
  }
  async function plan(t, me) {
    if (!canLand(t)) return { kinds: [], place: null };
    const kinds = placesFor(t, await modsOf(t, me));
    return { kinds, ...guessPlace(t, kinds, t.land ? {} : await found(t, kinds)) };
  }
  // المنتجات أو القطع المفتوحة للاختيار
  async function list(t, me, kind) {
    if (!placesFor(t, await modsOf(t, me)).includes(kind)) bad('القسم ده مش متاح للمهمة دي.');
    if (kind === 'product') return (await db.collection(`${base(t.brandId)}/products/items`).select('sku', 'name', 'images', 'deleted', 'variantOf').get()).docs.map(d => [d.id, d.data()]).filter(([, x]) => !x.deleted && !x.variantOf).map(([id, x]) => itemRow(id, x)).sort((a, b) => a.sku.localeCompare(b.sku));
    return (await db.collection(`${base(t.brandId)}/studio/rows`).where('s', '==', 'الأفكار').get()).docs.filter(d => /^ideas__[^#]/.test(d.id)).map(d => pieceRow(d.id.slice(7), d.data().v)).filter(p => !SHUT.includes(p.stage)).reverse();
  }
  // المكان موجود فعلًا؟ بيرجّعه باسمه
  async function check(t, kinds, d) {
    const p = cleanPlace(d, kinds); if (!p) bad('اختار مكان من المتاح للمهمة دي.');
    if (p.kind === 'product') { const x = await one(`${base(t.brandId)}/products/items/${p.id}`); if (!x || x.deleted) bad('المنتج ده مش موجود.'); p.label = labelOf(x); }
    if (p.kind === 'piece') { const r = await one(`${base(t.brandId)}/studio/rows/ideas__${p.id}`); if (!r?.v) bad('القطعة دي مش موجودة في الاستوديو.'); p.label = pieceRow(p.id, r.v).name; }
    return p;
  }
  const event = (t, me, type, text) => db.collection(`${WS}/events`).add({ type, text, brandId: t.brandId, by: me.email, byName: me.name || me.email, at: new Date() }).catch(() => {});
  const editPiece = (t, pid, change) => db.runTransaction(async tx => {
    const ref = db.doc(`${base(t.brandId)}/studio/rows/ideas__${pid}`), r = (await tx.get(ref)).data(); if (!r?.v) return false;
    const i = COLS.indexOf('assets'), v = [...r.v]; let a = []; try { a = JSON.parse(v[i] || '[]'); } catch { /* فاضي */ }
    v[i] = JSON.stringify(change(a, cell(v, 'stage'))); tx.update(ref, { v, u: (r.u || 0) + 1, t: new Date().toISOString() }); return true;
  });

  async function put(id, t, me, p) {
    const at = new Date().toISOString(), files = landFiles(t, p.kind), B = base(t.brandId), n = files.length;
    if (!n) bad('مفيش ملفات تنفع تنزل في المكان ده.');
    if (p.kind === 'library') {
      const b = db.batch(), ids = files.map(f => `task_${id}_${f.id}`);
      files.forEach((f, i) => b.set(db.doc(`${B}/content/media/${ids[i]}`), mediaRow(t, id, f, at))); await b.commit();
      await event(t, me, 'content', `نزّل ${n} ملف في مكتبة الميديا من مهمة «${t.title}»`);
      return { n, undo: { ids } };
    }
    if (p.kind === 'piece') {
      const urls = files.map(f => f.url), ok = await editPiece(t, p.id, (a, stage) => [...a.filter(x => !urls.includes(x.url)), ...files.map(f => assetRow(t, f, at, ['shoot', 'raw_ok'].includes(stage) ? 'raw' : 'final'))]);
      if (!ok) bad('القطعة دي مش موجودة في الاستوديو.');
      await event(t, me, 'content', `نزّل ${n} ملف على «${p.label}» من مهمة «${t.title}»`);
      return { n, undo: { urls } };
    }
    if (p.kind === 'newProduct') {
      const cfg = await loadCfg(t.brandId), code = await newRequest(db, t.brandId, cfg, { email: me.email, name: me.name || me.email }, { name: t.title, notes: t.details || '' }, { task: id, taskFiles: files.map(f => ({ url: f.url, name: f.name || '', type: f.type || '', ...(f.thumb ? { thumb: f.thumb } : {}) })) });
      return { n, id: code, label: code, undo: {} };
    }
    const r = await landProductImages(db, WS, t.brandId, p.id, files, p.mode, f => readFile(id, f));
    await event(t, me, 'products', `${r.sku}: ${p.mode === 'swap' ? 'بدّل الصور بـ' : 'ضاف'} ${n} صورة من مهمة «${t.title}»`);
    return { n, undo: { added: r.added, prev: r.prev } };
  }
  // الرجوع: بيشيل اللي المهمة نزّلته بس، وأي حاجة اتضافت بعدها بتفضل
  async function takeOut(t) {
    const l = t.landed, u = l?.undo; if (l?.state !== 'done' || !u) return;
    const B = base(t.brandId);
    if (l.kind === 'library') { const b = db.batch(); (u.ids || []).forEach(i => b.delete(db.doc(`${B}/content/media/${i}`))); await b.commit(); }
    if (l.kind === 'piece') await editPiece(t, l.id, a => a.filter(x => !(u.urls || []).includes(x.url)));
    if (l.kind === 'product') await setProductImages(db, WS, t.brandId, l.id, x => unlandImages(x, u));
    if (l.kind === 'newProduct') { const ref = db.doc(`${B}/products/requests/${l.id}`), q = (await ref.get()).data(); if (q && !(q.lines || []).some(x => x.sku)) await ref.update({ closed: true, closedAt: new Date().toISOString() }); }
  }
  // الاعتماد اتلغى أو رجعت للتعديل
  async function undo(ref, t) {
    if (!t.landed) return;
    try { await takeOut(t); } catch (e) { console.warn('unland', ref.id, e.message); bad('الشغل نزل في مكانه ومقدرناش نشيله منه دلوقتي. جرّب تاني.'); }
    await ref.update({ landed: null });
  }
  // بيحجز المهمة الأول عشان ماتنزلش مرتين، وبعد ما يخلص بيتأكد إن الاعتماد لسه موجود
  async function go(ref, t, me, p) {
    const at = new Date().toISOString();
    await db.runTransaction(async tx => {
      const x = (await tx.get(ref)).data(), no = !x?.approvedAt ? 'الشغل ده لسه مااتعتمدش.' : x.landed?.state === 'busy' && Date.now() - Date.parse(x.landed.at) < BUSY_MS ? 'الشغل بينزل في مكانه دلوقتي. استنى شوية.' : null;
      if (no) bad(no);
      tx.update(ref, { land: p, landed: { state: 'busy', at } }); t = x;
    });
    if (t.landed?.state === 'done') await takeOut(t);
    let landed;
    if (p.kind === 'none') landed = { state: 'none', at };
    else try { landed = { state: 'done', at, by: me.email, ...p, ...await put(ref.id, t, me, p) }; } catch (e) { console.warn('land', ref.id, e.message); landed = { state: 'fail', at, ...p, error: String(e.message || e).slice(0, 300) }; }
    const kept = await db.runTransaction(async tx => { const x = (await tx.get(ref)).data(); if (!x?.approvedAt || x.landed?.at !== at) return false; tx.update(ref, { landed }); return true; });
    if (!kept) { await takeOut({ ...t, landed }); bad('الاعتماد اتلغى والشغل بينزل، فاترجع فيه.'); }
    return landed;
  }
  // {place?}: قبل الاعتماد بيحفظ المكان، وبعده بينزّل. من غير place بعد الاعتماد = بيخمّن، ولو مش واضح بيرجّع ask
  async function run(me, ref, t, d) {
    const no = placeBlock(t, me.email, isBoss(me)); if (no) throw new HttpsError('permission-denied', no);
    if (d.list) return { list: await list(t, me, String(d.list)) };
    const pl = await plan(t, me);
    if (d.look) return pl;
    if (d.place) {
      const p = await check(t, pl.kinds, d.place);
      if (!t.approvedAt) { await ref.update({ land: p }); return { land: p }; }
      return { landed: view(await go(ref, t, me, p)) };
    }
    if (!t.approvedAt) bad('الشغل ده لسه مااتعتمدش.');
    if (t.landed?.state === 'done') return { landed: view(t.landed) };
    if (pl.sure) return { landed: view(await go(ref, t, me, pl.place)) };
    await ref.update({ landed: pl.ask ? { state: 'ask', at: new Date().toISOString() } : null });
    return { ...pl, landed: null };
  }
  const view = ({ undo: _, ...l }) => l;
  // اللي اتعتمد من مكان ماكمّلش النزول (الصفحة اتقفلت مثلًا)
  async function sweep(ask) {
    for (const d of (await db.collection(`${WS}/tasks`).where('landed.state', 'in', ['todo', 'busy']).limit(20).get()).docs) {
      const t = d.data(), me = await one(`${WS}/members/${t.approvedBy}`); if (!t.approvedAt || !me || Date.now() - Date.parse(t.landed.at) < BUSY_MS) continue;
      try { const r = await run({ ...me, email: t.approvedBy }, d.ref, t, {}); if (r.ask) await ask({ id: d.id, ...t }); } catch (e) { console.warn('land sweep', d.id, e.message); }
    }
  }
  return { run, undo, sweep, start: t => (canLand(t) ? { state: 'todo', at: new Date().toISOString() } : null) };
}
