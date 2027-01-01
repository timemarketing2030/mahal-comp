// دالة «planSheet»: خطة الشهر على جوجل شيت. make = يتولد شيت للشهر في فولدر محتوى البراند (مرة واحدة، ولو موجود بيرجّع لينكه)،
// read = سحب الشيت ده للمنصة. السيرفر بيقرا الشيت المتسجل للشهر بس (مش أي لينك)، فمحدش يقرا بيه شيت تاني على حساب الوسيط.
// التسجيل: brands/<b>/m/studio/planSheets/<YYYY-MM> { id, url, by, at, state, locked } (الكتابة من هنا بس).
import { HttpsError } from 'firebase-functions/v2/https';
import { modRole } from '../roles.js';
import { driveCall } from '../gdrive.js';

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
// عناوين أعمدة الشيت اللي السيرفر بيدوّر بيها (نفس SHEET_HEADS في plan-model.js، وفيه اختبار بيتأكد)
export const HEADS = { rid: 'رقم السطر', state: 'الحالة', ensure: ['الحالة (من المنصة)'] };
// بعد إرسال/إرجاع/اعتماد الخطة: الحالة تتكتب في شيت الشهر، وبعد الاعتماد النهائي الشيت يتقفل للقراية بس. مابتوقفش الإجراء لو فشلت.
export function planSheetState(action, payload, stageAfter) {
  if (action === 'planUpload') return { state: 'اتبعتت للمراجعة', lock: false };
  if (action !== 'planDecide') return null;
  if (payload?.decision === 'return') return { state: 'رجعت بملاحظة: ' + String(payload.note || '').slice(0, 250), lock: false };
  if (stageAfter === 'plan_ok') return { state: 'اتراجعت ومستنية الاعتماد', lock: false };
  return { state: 'اتعتمدت ✓', lock: true };
}
export async function syncPlanSheet(db, WS, brandId, month, st) {
  if (!st || !/^\d{4}-\d{2}$/.test(String(month || ''))) return null;
  const saved = (await db.doc(`${WS}/brands/${brandId}/m/studio/planSheets/${month}`).get()).data();
  if (!saved?.id) return null;
  const r = await driveCall(brandId, { action: 'sheetState', id: saved.id, ensure: HEADS.ensure, beforeHead: HEADS.rid, stateHead: HEADS.state, state: st.state, lock: !!st.lock }, { timeoutMs: 60000 }).catch(e => ({ ok: false, error: e.message }));
  if (r?.ok) await db.doc(`${WS}/brands/${brandId}/m/studio/planSheets/${month}`).set({ state: st.state, locked: !!st.lock, stateAt: new Date().toISOString() }, { merge: true });
  return r;
}
// مين يتشارك معاه الشيت: كل اللي ليه دور غير المشاهدة في محتوى البراند ده
export function editorsOf(members, brandId) {
  return members.filter(m => m && m.email && !m.disabled && ['member', 'approver', 'manager'].includes(modRole(m, brandId, 'content'))).map(m => String(m.email).toLowerCase());
}

export function planSheetHandler(db, WS) {
  return async req => {
    const email = req.auth?.token?.email?.toLowerCase();
    if (!email || !req.auth.token.email_verified) throw new HttpsError('unauthenticated', 'لازم تسجّل دخول.');
    const { brandId, month, action } = req.data || {};
    if (!brandId || !/^\d{4}-\d{2}$/.test(String(month || ''))) throw new HttpsError('invalid-argument', 'ناقص البراند أو الشهر.');
    const m = (await db.doc(`${WS}/members/${email}`).get()).data();
    const role = modRole(m, brandId, 'content');
    if (!role || role === 'viewer') throw new HttpsError('permission-denied', 'شيت الخطة لفريق المحتوى.');
    const ref = db.doc(`${WS}/brands/${brandId}/m/studio/planSheets/${month}`), saved = (await ref.get()).data();

    if (action === 'make') {
      // remake: شيت جديد بالشكل الحالي، والقديم بيتسمّى «(قديم)» ويفضل في الدرايف (لمدير القسم بس)
      const remake = !!req.data.remake && !!saved?.id;
      if (remake && role !== 'manager') throw new HttpsError('permission-denied', 'إعادة عمل الشيت لمدير القسم.');
      if (saved?.id && !remake) return { id: saved.id, url: saved.url, created: false };
      const { header, rows, lists, hide, layout, products } = req.data;
      const okRow = r => Array.isArray(r) && r.length <= 25 && r.every(c => typeof c === 'string' && c.length <= 5000);
      if (layout) {
        if (!okRow(layout.header) || !Array.isArray(layout.sections) || layout.sections.length > 8 || layout.sections.some(x => !Array.isArray(x?.rows) || x.rows.length > 300 || !x.rows.every(okRow))) throw new HttpsError('invalid-argument', 'شكل الشيت مش مظبوط.');
        if (products && (!Array.isArray(products) || products.length > 800 || !products.every(okRow))) throw new HttpsError('invalid-argument', 'قايمة المنتجات مش مظبوطة.');
      } else if (!Array.isArray(header) || header.length > 20 || !Array.isArray(rows) || rows.length > 400) throw new HttpsError('invalid-argument', 'سطور الشيت مش مظبوطة.');
      const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data() || {};
      const root = brand.storage?.content?.id || brand.storage?.folder?.id;
      if (!root) throw new HttpsError('failed-precondition', 'فولدر الدرايف للبراند ده لسه مااتعملش (الإدارة ← البراند ← الملفات والباك أب).');
      const members = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }));
      const name = `خطة ${MONTHS[+month.slice(5, 7) - 1]} ${month.slice(0, 4)}`;
      const r = await driveCall(brandId, { action: 'sheetMake', folderId: root, path: ['الاستوديو', 'خطط الشهور'], name, header: layout ? layout.header : header, rows: layout ? [] : rows, layout: layout || null, products: layout ? (products || []) : null,
        replaceId: remake ? saved.id : null, lists: lists || {}, hide: hide || [], editors: editorsOf(members, brandId) }, { timeoutMs: 170000 })
        .catch(e => ({ ok: false, error: e.message }));
      if (!r?.ok || !r.id) throw new HttpsError('failed-precondition', r?.error || 'مقدرتش أعمل الشيت. (اتأكد إن إضافة sheetMake اتحطت في الوسيط)');
      if (remake && r.id === saved.id) throw new HttpsError('failed-precondition', 'الشيت القديم مااتغيّرش اسمه، فمااتعملش جديد.');
      await ref.set({ id: r.id, url: r.url, by: email, at: new Date().toISOString(), ...(remake ? { old: [...(saved.old || []), saved.id].slice(-5) } : {}) });
      return { id: r.id, url: r.url, created: !!r.created };
    }
    if (action === 'read') {
      if (!saved?.id) throw new HttpsError('failed-precondition', 'لسه مفيش شيت للشهر ده. اضغط «شيت الخطة» الأول.');
      const r = await driveCall(brandId, { action: 'sheetRead', id: saved.id, fillHead: HEADS.rid, ensure: saved.locked ? null : HEADS.ensure }, { timeoutMs: 120000 }).catch(e => ({ ok: false, error: e.message }));
      if (!r?.ok) throw new HttpsError('failed-precondition', r?.error || 'مقدرتش أقرا الشيت.');
      return { values: r.values || [], url: saved.url };
    }
    throw new HttpsError('invalid-argument', 'إجراء غير معروف');
  };
}
