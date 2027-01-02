// رحلة المنتج (السيرفر): كل خطوة في الرحلة بتعدّي من هنا عشان نتأكد إن ده دور الشخص ومرحلته، وبعدين نكتب.
// القواعد (firestore.rules) مانعة الكتابة في requests من المتصفح، والفريق دوره «مشاهد» في القسم + اسمه على مراحله.
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { makeNotifier } from './notify.js';
import * as J from './journey.js';
import { modRole } from './roles.js';
import { itemId, pinSrc } from './products.js';
import { writeDriveDoc } from './products-sync.js';
import { prefixesFrom, templatesFrom, mapRequest, mapProduct } from './journey-legacy.js';

const WS = 'workspaces/mahal';
const db = () => getFirestore('mahal');
const ORDER = ['viewer', 'writer', 'approver', 'manager'];
const B = b => `${WS}/brands/${b}`;
const P = b => `${B(b)}/m/products`;

export async function whoIn(auth, brandId) {
  const email = auth?.token?.email?.toLowerCase();
  if (!email || !auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
  if (!brandId || /[/]/.test(brandId)) throw new HttpsError('invalid-argument', 'البراند مش معروف.');
  const m = (await db().doc(`${WS}/members/${email}`).get()).data();
  const boss = !!(m?.isAdmin || m?.isOwner);
  const role = modRole(m, brandId, 'products');
  if (!role) throw new HttpsError('permission-denied', 'مالكش صلاحية على منتجات البراند ده.');
  return { email, name: m?.name || email, role, isMgr: role === 'manager', costAccess: role === 'manager' || !!m?.brands?.[brandId]?.modules?.accounting, admin: !!m?.isAdmin };
}
export async function loadCfg(brandId) {
  return J.normalize((await db().doc(`${P(brandId)}/config/journey`).get()).data() || {});
}
// الصور: الكاتب فأعلى، أو اللي على مرحلة فيها حقل صور
export async function canImages(auth, brandId) {
  const who = await whoIn(auth, brandId);
  if (ORDER.indexOf(who.role) >= ORDER.indexOf('writer')) return who;
  const cfg = await loadCfg(brandId);
  if (cfg.steps.some(s => s.fields.some(f => f.type === 'images') && J.canStep(cfg, who, s.id))) return who;
  throw new HttpsError('permission-denied', 'الصور لصاحب مرحلة الصور أو الكاتب فأعلى.');
}
const fail = e => { if (e instanceof HttpsError) throw e; throw new HttpsError('failed-precondition', e.message); };
const event = (brandId, who, text) => db().collection(`${WS}/events`).add({ type: 'products', text, brandId, by: who.email, byName: who.name, at: new Date() }).catch(() => {});
const nowIso = () => new Date().toISOString();
// إشعار «جالك شغل» من نظام إشعارات المنصة (الجرس + الموبايل). مابيوقفش الخطوة لو فشل.
async function tell(brandId, who, plan) {
  if (!plan.length) return;
  const notifyUsers = makeNotifier(db(), WS);
  for (const n of plan) await notifyUsers(n.to, { type: 'products', title: n.title, body: n.body, link: `#/${brandId}/products`, brandId }, who ? { email: who.email, name: who.name || '' } : null).catch(e => console.warn('journey notify', e.message));
}
const str = (v, n = 500) => String(v ?? '').trim().slice(0, n);
const numOrNull = v => v === '' || v == null ? null : (isFinite(+v) ? +v : null);

// طلب جديد في الرحلة. نفس الكتابة لأي مدخل (فورم الطلبات، أو اقتراح اتعتمد من شاشة المخزون): extra = حقول زيادة على الطلب.
export async function newRequest(D, brandId, cfg, who, a, extra = {}) {
  const base = P(brandId);
  const code = await D.runTransaction(async tx => {
    const all = await tx.get(D.collection(`${base}/requests`).select());
    const c = J.nextReqCode(all.docs.map(d => d.id));
    tx.set(D.doc(`${base}/requests/${c}`), { code: c, name: str(a.name, 300), category: str(a.category, 200) || null, notes: str(a.notes, 3000) || null, ...extra,
      createdAt: nowIso(), createdBy: who.email, createdByName: who.name, steps: {}, data: {}, lines: [], closed: false, at: nowIso(), by: who.email });
    return c;
  });
  await event(brandId, who, `طلب منتج جديد ${code}: ${str(a.name, 80)}`);
  const q = (await D.doc(`${base}/requests/${code}`).get()).data();
  await tell(brandId, who, J.notifyPlan(cfg, J.newlyOpen(cfg, null, q, 'request'), q, who.email));
  return code;
}

// مصدر النوتات: المنتجات اللي نوتاتها مكتوبة (برا الترانزاكشن، قراية بس)
async function loadNotes(D, base) {
  try {
    const [its, rqs] = await Promise.all([D.collection(`${base}/items`).select('sku', 'name', 'deleted', 'journey.req', 'journey.data.fragNotes').get(), D.collection(`${base}/requests`).select('name').get()]);
    return { items: its.docs.map(d => d.data()), reqs: Object.fromEntries(rqs.docs.map(d => [d.id, d.data()])) };
  } catch (e) { console.warn('notes', e.message); return null; }
}
function fillNotes(cfg, item, reqName, src) {
  const d = item.journey.data;
  // ➕ وزن تاني: النوتات بتتاخد من المنتج الأصلي على طول
  if (!d.fragNotes && d.sizeOf && src) {
    const o = src.items.find(x => !x.deleted && x.sku === d.sizeOf)?.journey?.data?.fragNotes;
    if (o) { d.fragNotes = o; d.notesFrom = d.sizeOf; }
  }
  // 🌸 النوتات تلقائي من منتج مستوحى من نفس العطر (لو القسم قالبه فيه نوتات)
  if (!d.fragNotes && src) {
    const m = J.notesMatch(cfg, { name: item.name, category: item.category, reqName }, src.items, src.reqs);
    if (m) { d.fragNotes = { top: m.top, heart: m.heart, base: m.base }; d.notesFrom = m.from; }
  }
}
const lineRow = (cfg, L, id, category) => ({ id, name: str(L.name, 300), category: str(L.category, 200) || null, size: str(L.size, 100) || null,
  weight: numOrNull(L.weight), price: numOrNull(L.price), salePrice: numOrNull(L.salePrice), ship: str(L.ship, 100) || null, notes: str(L.notes, 3000) || null, skuWanted: str(L.skuWanted, 60) || null,
  props: J.lineProps(cfg, str(L.category, 200) || category, L.props), sizeOf: str(L.sizeOf, 60) || null, ownKw: L.ownKw === true });

export const journeyAct = onCall({ region: 'europe-west1', timeoutSeconds: 120 }, async req => {
  const a = req.data || {};
  const who = await whoIn(req.auth, a.brandId);
  const cfg = await loadCfg(a.brandId);
  const D = db(), base = P(a.brandId);
  try {
    switch (a.act) {
      // خطوة على مرحلة: حفظ / خلصت / رجّع
      case 'step': {
        const ref = D.doc(`${base}/${a.kind === 'item' ? 'items' : 'requests'}/${str(a.id, 150)}`);
        const res = await D.runTransaction(async tx => {
          const snap = await tx.get(ref);
          const cur = snap.exists ? snap.data() : null;
          // الطلب (فيه الكلمات المفتاحية) للقواعد
          const reqCode = a.kind === 'item' && cur?.journey?.req;
          const req = reqCode ? (await tx.get(D.doc(`${base}/requests/${String(reqCode).slice(0, 150)}`))).data() || null : null;
          // طلب مقفول: لسه منه منتج في الرحلة؟ (يبقى الكلمات المفتاحية تتعدّل)
          const inUse = a.kind !== 'item' && cur?.closed ? J.reqInUse(ref.id, (await tx.get(D.collection(`${base}/items`).where('journey.req', '==', ref.id))).docs.map(d => d.data())) : false;
          const r = J.act(cfg, who, { kind: a.kind, step: a.step, op: a.op, values: a.values || {}, to: a.to, note: a.note, target: a.target }, cur, { req, inUse });
          // سجل المنتج/الطلب (مين عمل إيه) على المستند نفسه، غير سجل نشاط المنصة
          const logKey = a.kind === 'item' ? 'journey.log' : 'log';
          tx.update(ref, { ...r.patch, at: nowIso(), by: who.email, ...(a.op !== 'save' ? { [logKey]: FieldValue.arrayUnion({ at: nowIso(), by: who.email, byName: who.name, text: r.log }) } : {}) });
          return { ...r, before: cur };
        });
        const doc = (await ref.get()).data();
        if (a.op !== 'save') await event(a.brandId, who, `${doc?.sku || doc?.code || a.id}: ${res.log}`);
        if (a.op !== 'save') { const on = a.kind === 'item' ? 'product' : 'request'; await tell(a.brandId, who, J.notifyPlan(cfg, J.newlyOpen(cfg, res.before, doc, on), doc, who.email)); }
        if (a.op === 'done') await tell(a.brandId, who, J.fixedPlan(cfg, res.before, doc, a.step, who.email));
        // تعديل مباشر من المراجع/المعتمد ← إشعار لمدير النظام
        if (a.op === 'fix') {
          const admins = (await D.collection(`${WS}/members`).where('isAdmin', '==', true).get().catch(() => ({ docs: [] }))).docs.map(d => d.id);
          await tell(a.brandId, who, J.fixNotice(cfg, doc, a.target, who, a.values, admins));
        }
        // ملفات الدرايف (best-effort): الوصف / السيو / «📋 جاهز للرفع»
        if (a.kind === 'item' && (a.op === 'done' || a.op === 'fix')) {
          for (const f of J.driveFiles(a.op === 'fix' ? a.target : a.step, { ...doc, id: a.id })) {
            try {
              const w = await writeDriveDoc(D, WS, a.brandId, { ...doc, id: a.id }, f.title, f.html);
              await ref.update({ [`journey.files.${f.key}`]: w.url, ...(w.folder ? { imagesFolder: doc.imagesFolder || w.folder } : {}) });
            } catch (e) { await ref.update({ 'journey.filesError': String(e.message || e).slice(0, 300) }).catch(() => {}); }
          }
        }
        return { ok: true, where: J.whereIs(cfg, doc).label, status: doc?.status || null };
      }
      // طلب جديد
      case 'reqNew': {
        if (!J.canStep(cfg, who, 'request') && !J.canStep(cfg, who, 'pricing')) throw new HttpsError('permission-denied', 'عمل الطلبات لصاحب دور «يعمل طلبات» أو التسعير.');
        if (!str(a.name)) throw new HttpsError('invalid-argument', 'اكتب الطلب (بتدوّر على إيه).');
        const code = await newRequest(D, a.brandId, cfg, who, a);
        return { ok: true, code };
      }
      case 'reqEdit': case 'reqClose': {
        if (!J.canStep(cfg, who, 'request') && !J.canStep(cfg, who, 'pricing')) throw new HttpsError('permission-denied', 'مش دورك.');
        const ref = D.doc(`${base}/requests/${str(a.id, 60)}`);
        const q = (await ref.get()).data(); if (!q) throw new HttpsError('not-found', 'الطلب مش موجود.');
        const patch = a.act === 'reqClose' ? { closed: a.open ? false : true, closedAt: nowIso() } : { name: str(a.name, 300) || q.name, category: str(a.category, 200) || null, notes: str(a.notes, 3000) || null };
        await ref.update({ ...patch, at: nowIso(), by: who.email });
        return { ok: true };
      }
      // سطر تسعير (التكلفة في costs/req__code)
      case 'line': case 'lineDel': {
        if (!J.canStep(cfg, who, 'pricing')) throw new HttpsError('permission-denied', 'التسعير مش دورك.');
        const code = str(a.id, 60), ref = D.doc(`${base}/requests/${code}`), cref = D.doc(`${base}/costs/req__${code}`);
        return await D.runTransaction(async tx => {
          const q = (await tx.get(ref)).data(); if (!q) throw new HttpsError('not-found', 'الطلب مش موجود.');
          if (q.closed) throw new HttpsError('failed-precondition', 'الطلب اتقفل.');
          const st = J.stepState(cfg, q, J.stepById(cfg, 'pricing') || { id: 'pricing', after: [] });
          if (st === 'waiting' && !who.isMgr) throw new HttpsError('failed-precondition', 'التسعير مستني الاقتراحات والكلمات المفتاحية.');
          const lines = [...(q.lines || [])];
          const L = a.line || {};
          const i = lines.findIndex(x => x.id === (a.act === 'lineDel' ? a.lineId : L.id));
          if (a.act === 'lineDel') {
            if (i < 0) return { ok: true };
            if (lines[i].sku) throw new HttpsError('failed-precondition', 'السطر ده اتعمله منتج.');
            lines.splice(i, 1);
            tx.update(ref, { lines, at: nowIso(), by: who.email });
            return { ok: true };
          }
          if (i >= 0 && lines[i].sku) throw new HttpsError('failed-precondition', `السطر ده اتعمله منتج (${lines[i].sku})، عدّله من الكتالوج.`);
          const row = lineRow(cfg, L, i >= 0 ? lines[i].id : 'L' + Date.now().toString(36), q.category);
          if (i >= 0) lines[i] = { ...lines[i], ...row }; else lines.push(row);
          tx.update(ref, { lines, at: nowIso(), by: who.email });
          if ('cost' in L) tx.set(cref, { lines: { [row.id]: numOrNull(L.cost) }, code }, { merge: true });
          return { ok: true, line: row };
        });
      }
      // التكلفة لسطور طلب (للتسعير ومن له صلاحية التكلفة)
      case 'costs': {
        if (!J.canStep(cfg, who, 'pricing') && !who.costAccess) throw new HttpsError('permission-denied', 'التكلفة مش ليك.');
        return { lines: (await D.doc(`${base}/costs/req__${str(a.id, 60)}`).get()).data()?.lines || {} };
      }
      // سطر ← منتج في الكتالوج (بكود جديد) ويبدأ رحلته
      case 'start': {
        if (!J.canStep(cfg, who, 'pricing')) throw new HttpsError('permission-denied', 'التسعير مش دورك.');
        const code = str(a.id, 60), ref = D.doc(`${base}/requests/${code}`), cref = D.doc(`${base}/costs/req__${code}`);
        const noteSrc = await loadNotes(D, base);
        const out = await D.runTransaction(async tx => {
          const [qs, cs, all] = await Promise.all([tx.get(ref), tx.get(cref), tx.get(D.collection(`${base}/items`).select('sku', 'deleted'))]);
          const q = qs.data(); if (!q) throw new HttpsError('not-found', 'الطلب مش موجود.');
          const lines = [...(q.lines || [])], i = lines.findIndex(x => x.id === a.lineId);
          if (i < 0) throw new HttpsError('not-found', 'السطر مش موجود.');
          const skus = all.docs.map(d => d.data().sku).filter(Boolean);
          const cost = cs.data()?.lines?.[lines[i].id] ?? null;
          const { sku, item } = J.startProduct(cfg, q, lines[i], { skus, cost, by: who.email });
          const id = itemId(sku);
          fillNotes(cfg, item, q.name, noteSrc);
          item.journey.log = [{ at: nowIso(), by: who.email, byName: who.name, text: `بدأ المنتج من ${code}` }];
          if (all.docs.some(d => d.id === id && !d.data().deleted)) throw new HttpsError('already-exists', `الكود ${sku} موجود.`);
          tx.set(D.doc(`${base}/items/${id}`), { ...item, at: nowIso(), by: who.email });
          if (cost != null) tx.set(D.doc(`${base}/costs/${id}`), { cost, sku });
          lines[i] = { ...lines[i], sku, itemId: id, startedAt: nowIso() };
          tx.update(ref, { lines, at: nowIso(), by: who.email });
          return { sku, id };
        });
        await event(a.brandId, who, `بدأ منتج ${out.sku} من ${code}`);
        { const it = (await D.doc(`${base}/items/${out.id}`).get()).data(); await tell(a.brandId, who, J.notifyPlan(cfg, J.newlyOpen(cfg, null, it, 'product'), it, who.email)); }
        return { ok: true, ...out };
      }
      // ⚡ إضافة منتج مباشر: طلب وسطر ومنتج في خطوة واحدة من غير بحث (الكلمات المفتاحية بتروح لصاحبها بالتوازي)
      case 'direct': {
        if (!J.canStep(cfg, who, 'pricing')) throw new HttpsError('permission-denied', 'الإضافة المباشرة لصاحب دور التسعير.');
        const L = a.line || {}, category = str(L.category, 200), noteSrc = await loadNotes(D, base);
        const out = await D.runTransaction(async tx => {
          const [rq, all] = await Promise.all([tx.get(D.collection(`${base}/requests`).select()), tx.get(D.collection(`${base}/items`).select('sku', 'deleted'))]);
          const code = J.nextReqCode(rq.docs.map(d => d.id)), line = lineRow(cfg, { ...L, sizeOf: null }, 'L' + Date.now().toString(36), category), cost = numOrNull(L.cost);
          const { sku, item } = J.startProduct(cfg, { code, category }, line, { skus: all.docs.map(d => d.data().sku).filter(Boolean), cost, by: who.email });
          const id = itemId(sku);
          if (all.docs.some(d => d.id === id && !d.data().deleted)) throw new HttpsError('already-exists', `الكود ${sku} موجود.`);
          fillNotes(cfg, item, line.name, noteSrc);
          item.journey.log = [{ at: nowIso(), by: who.email, byName: who.name, text: `ضاف المنتج مباشر (${code})` }];
          const req = J.directRequest(cfg, { code, name: line.name, category, notes: line.notes, line: { ...line, sku, itemId: id, startedAt: nowIso() } }, who);
          tx.set(D.doc(`${base}/requests/${code}`), req);
          tx.set(D.doc(`${base}/items/${id}`), { ...item, at: nowIso(), by: who.email });
          if (cost != null) { tx.set(D.doc(`${base}/costs/${id}`), { cost, sku }); tx.set(D.doc(`${base}/costs/req__${code}`), { lines: { [line.id]: cost }, code }); }
          return { sku, id, code, item, req };
        });
        await event(a.brandId, who, `ضاف منتج مباشر ${out.sku}: ${str(L.name, 80)}`);
        await tell(a.brandId, who, [...J.notifyPlan(cfg, J.newlyOpen(cfg, null, out.item, 'product'), out.item, who.email), ...J.notifyPlan(cfg, J.newlyOpen(cfg, null, out.req, 'request'), out.req, who.email)]);
        return { ok: true, sku: out.sku, id: out.id, code: out.code };
      }
      // 🔄 تحديث منتج حالي: المراحل المختارة بس بتروح لأصحابها بملاحظة وبعدها الاعتماد. السعر لوحده بيتكتب على طول ويستنى الرفع
      case 'update': {
        if (!J.canStep(cfg, who, 'pricing')) throw new HttpsError('permission-denied', 'تحديث المنتجات لصاحب دور التسعير.');
        const id = str(a.id, 150), ref = D.doc(`${base}/items/${id}`);
        const out = await D.runTransaction(async tx => {
          const [snap, rq] = await Promise.all([tx.get(ref), tx.get(D.collection(`${base}/requests`).select())]);
          const cur = snap.data(), r = J.startUpdate(cfg, cur, a, who), patch = { ...r.patch };
          const pc = pinSrc(cur); if (pc) patch.perChannel = pc;
          let q = null;
          if (r.needReq) {
            const code = J.nextReqCode(rq.docs.map(d => d.id));
            q = J.directRequest(cfg, { code, name: cur.name, category: cur.category, kind: 'update', line: { id: 'L' + Date.now().toString(36), name: str(cur.name, 300), category: cur.category || null, price: cur.price ?? null, salePrice: cur.salePrice ?? null, sku: cur.sku, itemId: id } }, who);
            patch.journey = { ...patch.journey, req: code };
            tx.set(D.doc(`${base}/requests/${code}`), q);
          }
          const log = { at: nowIso(), by: who.email, byName: who.name, text: r.log };
          if (patch.journey) patch.journey = { ...patch.journey, log: [...(cur.journey?.log || []), log] };
          else if (cur.journey) patch['journey.log'] = FieldValue.arrayUnion(log);
          tx.update(ref, { ...patch, at: nowIso(), by: who.email });
          if ('cost' in a) tx.set(D.doc(`${base}/costs/${id}`), { cost: numOrNull(a.cost), sku: cur.sku }, { merge: true });
          return { cur, q, log: r.log, steps: r.steps, doc: J.applyPatch(cur, r.patch) };
        });
        await event(a.brandId, who, `${out.cur.sku}: ${out.log}`);
        if (out.steps.length) await tell(a.brandId, who, [...J.notifyPlan(cfg, J.newlyOpen(cfg, null, out.doc, 'product'), out.doc, who.email), ...(out.q ? J.notifyPlan(cfg, J.newlyOpen(cfg, null, out.q, 'request'), out.q, who.email) : [])]);
        return { ok: true, steps: out.steps, sku: out.cur.sku };
      }
      // 🔑 منتجات كلماتها غير كلمات الطلب: بترجع لأصحاب الكلمات بخانة الكلمات بس (cancel = يلغي وهي لسه مستنية)
      case 'kwAsk': {
        if (!J.canStep(cfg, who, 'pricing')) throw new HttpsError('permission-denied', 'إرجاع المنتج للكلمات المفتاحية لصاحب دور التسعير.');
        const ids = [...new Set((Array.isArray(a.ids) ? a.ids : []).map(x => str(x, 150)).filter(x => x && !x.includes('/')))].slice(0, 50);
        if (!ids.length) throw new HttpsError('invalid-argument', 'علّم على المنتجات الأول.');
        const done = await D.runTransaction(async tx => {
          const refs = ids.map(id => D.doc(`${base}/items/${id}`)), snaps = await Promise.all(refs.map(r => tx.get(r)));
          return snaps.map((s, i) => {
            const cur = s.data();
            let r; try { r = a.cancel ? J.cancelKeywords(cfg, cur, who) : J.askKeywords(cfg, cur, who, a.note); } catch (e) { throw new Error(`${cur?.sku || ids[i]}: ${e.message}`); }
            tx.update(refs[i], { ...r.patch, 'journey.log': FieldValue.arrayUnion({ at: nowIso(), by: who.email, byName: who.name, text: r.log }), at: nowIso(), by: who.email });
            return { cur, log: r.log, doc: J.applyPatch(cur, r.patch) };
          });
        });
        for (const x of done) await event(a.brandId, who, `${x.cur.sku}: ${x.log}`);
        if (!a.cancel) for (const x of done) await tell(a.brandId, who, J.notifyPlan(cfg, J.newlyOpen(cfg, x.cur, x.doc, 'product'), x.doc, who.email));
        return { ok: true, n: done.length };
      }
      // منتج متسجّل بس لسه مابدأش (جاي من النظام القديم من غير 🚀)
      case 'launch': {
        if (!J.canStep(cfg, who, 'pricing')) throw new HttpsError('permission-denied', 'التسعير مش دورك.');
        const ref = D.doc(`${base}/items/${str(a.id, 150)}`);
        await ref.update({ 'journey.pending': false, 'journey.startedAt': nowIso(), 'journey.startedBy': who.email, at: nowIso(), by: who.email });
        { const it = (await ref.get()).data(); await tell(a.brandId, who, J.notifyPlan(cfg, J.newlyOpen(cfg, null, it, 'product'), it, who.email)); }
        return { ok: true };
      }
      // 👥 الفريق: آخر مرة كل واحد على مراحل الرحلة فتح المنصة (للمتابعة: مدير القسم أو المشاهد اللي مالوش مرحلة)
      case 'team': {
        if (!who.isMgr && !(who.role === 'viewer' && !J.dutiesOf(cfg, who.email).length)) throw new HttpsError('permission-denied', 'متابعة الفريق للإدارة والمتابعين.');
        const emails = [...new Set([J.REQUEST_DUTY, ...cfg.steps].flatMap(s => J.peopleOf(cfg, s.id)))].slice(0, 60);
        // استعلام واحد على آخر 30 يوم (من غير فهرس مركّب)
        const want = new Set(emails), seen = Object.fromEntries(emails.map(e => [e, null]));
        const ss = await D.collection(`${WS}/sessions`).where('start', '>=', new Date(Date.now() - 30 * 864e5)).select('email', 'lastSeen', 'start').get();
        for (const d of ss.docs) { const x = d.data(); if (!want.has(x.email)) continue; const t = (x.lastSeen || x.start)?.toDate?.().toISOString(); if (t && (!seen[x.email] || t > seen[x.email])) seen[x.email] = t; }
        return { seen };
      }
      // ملفات الدرايف لمنتج خلص مراحله قبل كده (مدير القسم)
      case 'files': {
        if (!who.isMgr) throw new HttpsError('permission-denied', 'ملفات الدرايف لمدير القسم.');
        const ref = D.doc(`${base}/items/${str(a.id, 150)}`);
        const doc = (await ref.get()).data();
        if (!doc?.journey) throw new HttpsError('not-found', 'المنتج مش في الرحلة.');
        const files = {}; let error = null;
        for (const f of J.driveFilesDue({ ...doc, id: a.id })) {
          try { files[f.key] = (await writeDriveDoc(D, WS, a.brandId, { ...doc, id: a.id }, f.title, f.html)).url; }
          catch (e) { error = String(e.message || e).slice(0, 300); break; }
        }
        const patch = Object.fromEntries(Object.entries(files).map(([k, u]) => [`journey.files.${k}`, u]));
        patch['journey.filesError'] = error;
        await ref.update(patch);
        if (error) throw new HttpsError('failed-precondition', error);
        return { ok: true, files };
      }
      default: throw new HttpsError('invalid-argument', 'الخطوة دي مش مفهومة.');
    }
  } catch (e) { fail(e); }
});

// ─────────── النقل من النظام القديم ───────────
// القاعدة الافتراضية في نفس المشروع (اللي التطبيق القديم شغال عليها). قراية بس.
const legacyDb = () => getFirestore();
async function readLegacy() {
  const L = legacyDb();
  const [ps, qs, cats] = await Promise.all([L.collection('v2_products').get(), L.collection('v2_requests').get(), L.doc('v2_config/cats').get()]);
  return { products: ps.docs.map(d => ({ sku: d.id, ...d.data() })).filter(p => !p.test && !/^🧪/.test(String(p.pname || p.name || ''))),
    requests: qs.docs.map(d => ({ code: d.id, ...d.data() })).filter(q => !q.test), cats: cats.data()?.rows || [] };
}

// dryRun: ملخص بس. غير كده: يكتب الطلبات والمنتجات (اللي اتبدأت في المنصة مابتتلمسش) + بادئات الأكواد وقوالب الوصف لو مش متحددة
export async function importLegacy(brandId, { dryRun = true, by = 'sync' } = {}) {
  const D = db(), base = P(brandId);
  const [{ products, requests, cats }, itemsSnap, reqSnap, cfgSnap] = await Promise.all([readLegacy(), D.collection(`${base}/items`).get(), D.collection(`${base}/requests`).get(), D.doc(`${base}/config/journey`).get()]);
  const items = new Map(itemsSnap.docs.map(d => [d.id, d.data()]));
  const reqs = new Map(reqSnap.docs.map(d => [d.id, d.data()]));
  const cfg = cfgSnap.data() || {};
  const templates = { ...templatesFrom(products), ...(cfg.templates || {}) };
  const stats = { requests: 0, products: 0, inJourney: 0, ready: 0, pending: 0, skippedMahal: 0, newInCatalog: 0 };
  const writes = [];
  for (const q of requests) {
    const ex = reqs.get(q.code);
    if (ex && ex.source !== 'legacy') { stats.skippedMahal++; continue; }
    const { doc, cost } = mapRequest(q);
    if (ex?.lines) doc.lines = doc.lines.map(l => ({ ...l, ...(ex.lines.find(x => x.id === l.id && x.sku) ? { sku: ex.lines.find(x => x.id === l.id).sku } : {}) }));
    stats.requests++;
    writes.push([`${base}/requests/${q.code}`, doc, false]);
    if (Object.keys(cost).length) writes.push([`${base}/costs/req__${q.code}`, { lines: cost, code: q.code }, true]);
  }
  for (const p of products) {
    if (!p.sku) continue;
    const id = itemId(p.sku), ex = items.get(id);
    if (ex?.journey && ex.journey.source !== 'legacy') { stats.skippedMahal++; continue; }
    const { item, cost } = mapProduct(p, { templates, design: cfg.design, existing: ex && !ex.deleted ? ex : null });
    stats.products++; if (!ex || ex.deleted) stats.newInCatalog++;
    if (item.status === 'journey') { stats.inJourney++; if (item.journey.pending) stats.pending++; } else stats.ready++;
    writes.push([`${base}/items/${id}`, { ...item, at: nowIso(), by }, 'fields']); // الحقول دي بتتبدّل كاملة (journey كله)، والباقي (روابط المنصات) بيفضل
    if (cost != null) writes.push([`${base}/costs/${id}`, { cost, sku: item.sku }, true]);
  }
  const cfgPatch = {};
  if (!cfg.prefixes || !Object.keys(cfg.prefixes).length) cfgPatch.prefixes = prefixesFrom(cats);
  if (!cfg.templates || !Object.keys(cfg.templates).length) cfgPatch.templates = templatesFrom(products);
  if (!cfg.categories || !cfg.categories.length) cfgPatch.categories = cats.filter(c => c.active !== false).map(c => String(c.path || '').trim()).filter(Boolean);
  if (dryRun) return { dryRun: true, stats, config: { prefixes: Object.keys(cfgPatch.prefixes || cfg.prefixes || {}).length, templates: Object.keys(cfgPatch.templates || cfg.templates || {}).length } };
  for (let i = 0; i < writes.length; i += 400) {
    const batch = D.batch();
    // الطلبات بتتكتب كاملة (سطر اتمسح في القديم يتمسح هنا)، والمنتجات حقولها بس، والتكلفة merge
    for (const [path, data, merge] of writes.slice(i, i + 400)) batch.set(D.doc(path), data, merge === 'fields' ? { mergeFields: Object.keys(data) } : merge ? { merge: true } : {});
    await batch.commit();
  }
  if (Object.keys(cfgPatch).length) await D.doc(`${base}/config/journey`).set(cfgPatch, { merge: true });
  await D.doc(`${base}/config/legacy_sync`).set({ at: nowIso(), by, stats }, { merge: true });
  return { dryRun: false, stats };
}

export const journeyLegacy = onCall({ region: 'europe-west1', timeoutSeconds: 540, memory: '1GiB' }, async req => {
  const { brandId, dryRun = true, sync } = req.data || {};
  const who = await whoIn(req.auth, brandId);
  if (!who.isMgr) throw new HttpsError('permission-denied', 'النقل من النظام القديم لمدير القسم.');
  try {
    if (typeof sync === 'boolean') {
      await db().doc(B(brandId)).set({ modules: { products: { legacyV2: { sync, at: nowIso(), by: who.email } } } }, { merge: true });
      return { ok: true, sync };
    }
    const r = await importLegacy(brandId, { dryRun: dryRun !== false, by: who.email });
    if (!r.dryRun) await event(brandId, who, `نقل رحلة المنتج من النظام القديم: ${r.stats.products} منتج و${r.stats.requests} طلب`);
    return r;
  } catch (e) { fail(e); }
});

// مزامنة كل 15 دقيقة للبراندات اللي مفعّلة legacyV2.sync (لحد يوم التحويل)
export const journeyLegacySync = onSchedule({ region: 'europe-west1', schedule: 'every 15 minutes', timeoutSeconds: 540, memory: '1GiB' }, async () => {
  const brands = await db().collection(`${WS}/brands`).get();
  for (const b of brands.docs) {
    if (b.data()?.modules?.products?.legacyV2?.sync !== true) continue;
    try { await importLegacy(b.id, { dryRun: false, by: 'sync' }); }
    catch (e) { console.error('journeyLegacySync', b.id, e.message); await db().doc(`${P(b.id)}/config/legacy_sync`).set({ error: e.message, errorAt: nowIso() }, { merge: true }); }
  }
});

// ⏰ تذكير الواقف: كل يوم الصبح، لكل شخص الحاجات اللي دوره فيها بقالها أكتر من rules.staleDays (0 = مقفول)
export const journeyRemind = onSchedule({ region: 'europe-west1', schedule: 'every day 09:00', timeZone: 'Asia/Riyadh', timeoutSeconds: 300 }, async () => {
  const brands = await db().collection(`${WS}/brands`).get();
  for (const b of brands.docs) {
    if (!b.data().modules?.products) continue;
    try {
      const cfg = await loadCfg(b.id);
      const [its, rqs] = await Promise.all([db().collection(`${P(b.id)}/items`).where('status', '==', 'journey').get(), db().collection(`${P(b.id)}/requests`).get()]);
      const items = its.docs.map(d => ({ id: d.id, ...d.data() })), reqs = rqs.docs.map(d => ({ id: d.id, ...d.data() }));
      await tell(b.id, null, J.remindPlan(cfg, reqs, items));
      // 🩺 ملخص الصبح للإدارة: نفس الفحص، رسالة واحدة (بيحتاج الجاهز للرفع كمان)
      const ready = (await db().collection(`${P(b.id)}/items`).where('status', '==', 'ready').get()).docs.map(d => ({ id: d.id, ...d.data() }));
      const dg = J.digestPlan(cfg, reqs, [...items, ...ready]);
      if (dg) { const ms = (await db().collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() })); await tell(b.id, null, [{ to: J.digestTo(ms, b.id), ...dg }]); }
    } catch (e) { console.warn('journeyRemind', b.id, e.message); }
  }
});
