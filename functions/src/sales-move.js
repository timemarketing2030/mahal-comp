// نقل بيانات المبيعات من قاعدة التطبيق القديم (Firebase تاني) لقاعدة المنصة brands/<b>/m/sales/… بنفس المعرّفات والحقول.
// القديم بيتقري بس. الإعادة آمنة: المستند بيتنسخ لو مش موجود هنا أو القديم اتعدّل بعده، فشغل اتعمل على المنصة مابيتمسحش.
// كل نداء بيشتغل ~40 ثانية ويرجّع المكان اللي وقف عنده (after)، والشاشة بتكمّل.
import { HttpsError } from 'firebase-functions/v2/https';
import { FieldPath } from 'firebase-admin/firestore';
import { salesFs, readError } from './sales-db.js';

export const COLS = ['config', 'customers', 'owners', 'contacts', 'proofs', 'carts', 'followups', 'leads', 'plans', 'sends', 'replies', 'stats', 'dayreports', 'pace'];
const PAGE = c => (c === 'proofs' ? 10 : 300); // صورة الإثبات لحد 900 ك، والكتابة الواحدة أقصاها 10 ميجا
const ms = t => (t?.toMillis ? t.toMillis() : 0);

// src/dst: [{ id, at }] بوقت آخر تعديل. native: الفريق بقى شغال على المنصة، فاللي مش موجود هنا بيتنسخ بس لو اتكتب في القديم
// بعد آخر نقل (from)، والزيادة هنا مابتتمسحش (keep: وكمان لو المنصة اشتغلت مرة ورجعت للقديم). قبلها: المنصة نسخة من القديم، فاللي اتمسح هناك بيتمسح هنا.
export function pagePlan(src, dst, { native = false, from = 0, keep = native } = {}) {
  const have = new Map(dst.map(d => [d.id, d.at])), ids = new Set(src.map(d => d.id));
  return { copy: src.filter(d => (have.has(d.id) ? d.at > have.get(d.id) : !native || d.at > from)).map(d => d.id), drop: keep ? [] : dst.filter(d => !ids.has(d.id)).map(d => d.id) };
}

export async function copyCol(src, dst, batchOf, col, { after = null, native = false, from = 0, keep = native, budgetMs = 40e3 } = {}) {
  const t0 = Date.now(), out = { read: 0, copied: 0, dropped: 0, after, done: false }, id = FieldPath.documentId(), size = PAGE(col);
  while (Date.now() - t0 < budgetMs) {
    let q = src.collection(col).orderBy(id), d = dst.collection(col).orderBy(id);
    if (out.after) { q = q.startAfter(out.after); d = d.startAfter(out.after); }
    const s = await q.limit(size).get(), last = s.docs.length === size ? s.docs[size - 1].id : null;
    if (last) d = d.endAt(last);
    const have = await d.select().get(), by = new Map(s.docs.map(x => [x.id, x]));
    const p = pagePlan(s.docs.map(x => ({ id: x.id, at: ms(x.updateTime) })), have.docs.map(x => ({ id: x.id, at: ms(x.updateTime) })), { native, from, keep });
    const ops = [...p.copy.map(i => b => b.set(dst.collection(col).doc(i), by.get(i).data())), ...p.drop.map(i => b => b.delete(dst.collection(col).doc(i)))];
    for (let i = 0; i < ops.length; i += 400) { const b = batchOf(); ops.slice(i, i + 400).forEach(f => f(b)); await b.commit(); }
    out.read += s.docs.length; out.copied += p.copy.length; out.dropped += p.drop.length;
    if (!last) { out.done = true; out.after = null; break; }
    out.after = last;
  }
  return out;
}

export function salesMoveHandler(db, WS, source = salesFs) {
  return async req => {
    const email = req.auth?.token?.email?.toLowerCase();
    if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
    if (!(await db.doc(`${WS}/members/${email}`).get()).data()?.isAdmin) throw new HttpsError('permission-denied', 'النقل لمدير النظام بس.');
    const { brandId, action, col, after = null } = req.data || {};
    if (!/^[\w-]{1,40}$/.test(brandId || '')) throw new HttpsError('invalid-argument', 'البراند غلط.');
    const S = (await db.doc(`${WS}/brands/${brandId}`).get()).data()?.modules?.sales;
    // القاعدة القديمة بتاعة البراند المربوط بالتطبيق القديم بس، فبيانات براند ماتروحش لبراند تاني
    if (!S?.legacyUrl) throw new HttpsError('failed-precondition', 'البراند ده مش مربوط بتطبيق مبيعات قديم.');
    const base = db.doc(`${WS}/brands/${brandId}/m/sales`), src = source(), ref = base.collection('status').doc('move');
    try {
      // العدد بس (count = قراية واحدة لكل 1000)، عشان خطة القاعدة القديمة المجانية ليها حد قراية يومي
      if (action === 'count') return { state: (await ref.get()).data() || null, rows: await Promise.all(COLS.map(async c => {
        const [a, b] = await Promise.all([src.collection(c).count().get(), base.collection(c).count().get()]); return { col: c, old: a.data().count, now: b.data().count }; })) };
      if (action === 'start') { const at = new Date().toISOString(); if (!S.native) await ref.set({ startedAt: at, by: email, doneAt: null }, { merge: true }); return { at }; }
      if (action === 'copy') {
        if (!COLS.includes(col) || (after !== null && (typeof after !== 'string' || !after || after.includes('/')))) throw new HttpsError('invalid-argument', 'طلب نقل غلط.');
        const st = (await ref.get()).data() || {};
        if (S.native && !st.startedAt) throw new HttpsError('failed-precondition', 'المبيعات شغالة من المنصة ومفيش نقل اتسجل قبلها، فالنسخ ممكن يكتب فوق شغل جديد.');
        const lived = !!(await base.collection('status').doc('server').get()).data()?.native; // الفريق اشتغل على المنصة قبل كده
        return await copyCol(src, base, () => db.batch(), col, { after, native: !!S.native, keep: !!S.native || lived, from: Date.parse(st.startedAt || '') || 0 });
      }
      if (action === 'finish') { await ref.set({ doneAt: new Date().toISOString() }, { merge: true });
        await db.collection(`${WS}/events`).add({ type: 'sales', text: 'نقل بيانات المبيعات من التطبيق القديم لقاعدة المنصة', brandId, by: email, at: new Date() }); return { ok: true }; }
    } catch (e) { if (e instanceof HttpsError) throw e; console.error('salesMove', action, col, e.message); throw new HttpsError('unavailable', e.code === 8 ? 'القاعدة القديمة وصلت لحد القراية اليومي المجاني. كمّل بعد 11 الصبح بتوقيت الرياض، والنقل هيكمّل من مكانه.' : readError(e)); }
    throw new HttpsError('invalid-argument', 'أمر مش معروف.');
  };
}
