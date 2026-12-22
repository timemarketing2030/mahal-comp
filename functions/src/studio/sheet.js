// دالة «planSheet»: خطة الشهر على جوجل شيت. make = يتولد شيت للشهر في فولدر محتوى البراند (مرة واحدة، ولو موجود بيرجّع لينكه)،
// read = سحب الشيت ده للمنصة. السيرفر بيقرا الشيت المتسجل للشهر بس (مش أي لينك)، فمحدش يقرا بيه شيت تاني على حساب الوسيط.
// التسجيل: brands/<b>/m/studio/planSheets/<YYYY-MM> { id, url, by, at } (الكتابة من هنا بس).
import { HttpsError } from 'firebase-functions/v2/https';
import { modRole } from '../roles.js';
import { relayCall } from '../salla-http.js';

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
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
      if (saved?.id) return { id: saved.id, url: saved.url, created: false };
      const { header, rows, lists, hide } = req.data;
      if (!Array.isArray(header) || header.length > 20 || !Array.isArray(rows) || rows.length > 400) throw new HttpsError('invalid-argument', 'سطور الشيت مش مظبوطة.');
      const brand = (await db.doc(`${WS}/brands/${brandId}`).get()).data() || {};
      const root = brand.storage?.content?.id || brand.storage?.folder?.id;
      if (!root) throw new HttpsError('failed-precondition', 'فولدر الدرايف للبراند ده لسه مااتعملش (الإدارة ← البراند ← الملفات والباك أب).');
      const members = (await db.collection(`${WS}/members`).get()).docs.map(d => ({ email: d.id, ...d.data() }));
      const name = `خطة ${MONTHS[+month.slice(5, 7) - 1]} ${month.slice(0, 4)}`;
      const r = await relayCall({ action: 'sheetMake', folderId: root, path: ['الاستوديو', 'خطط الشهور'], name, header, rows, lists: lists || {}, hide: hide || [], editors: editorsOf(members, brandId) }, { timeoutMs: 120000 })
        .catch(e => ({ ok: false, error: e.message }));
      if (!r?.ok || !r.id) throw new HttpsError('failed-precondition', r?.error || 'مقدرتش أعمل الشيت. (اتأكد إن إضافة sheetMake اتحطت في الوسيط)');
      await ref.set({ id: r.id, url: r.url, by: email, at: new Date().toISOString() });
      return { id: r.id, url: r.url, created: !!r.created };
    }
    if (action === 'read') {
      if (!saved?.id) throw new HttpsError('failed-precondition', 'لسه مفيش شيت للشهر ده. اضغط «شيت الخطة» الأول.');
      const r = await relayCall({ action: 'sheetRead', id: saved.id, fillCol: Number.isInteger(req.data.fillCol) ? req.data.fillCol : null }, { timeoutMs: 120000 }).catch(e => ({ ok: false, error: e.message }));
      if (!r?.ok) throw new HttpsError('failed-precondition', r?.error || 'مقدرتش أقرا الشيت.');
      return { values: r.values || [], url: saved.url };
    }
    throw new HttpsError('invalid-argument', 'إجراء غير معروف');
  };
}
