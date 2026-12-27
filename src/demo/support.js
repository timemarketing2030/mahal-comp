// ملاحظات الدعم الفني في الوضع التجريبي: نفس منطق السيرفر (functions/src/support.js)
import { applySupport, isSupport } from '../../functions/src/support.js';
export function demoSupport(db, user, data, save) {
  const me = db.members.find(m => m.email === user.email), all = (db.support ||= []);
  if (data.action === 'list') return { notes: structuredClone(all.filter(n => isSupport(me) || n.by === me.email)) };
  if (data.action === 'upload') return { url: `data:${data.type};base64,${data.data}`, name: data.name, type: data.type, size: Math.round(data.data.length * .75) };
  const i = all.findIndex(n => n.id === data.id), r = applySupport(all[i], me, data, { prefix: 'data:' });
  const id = data.id || 's' + Date.now();
  if (i < 0) all.unshift({ ...r.doc, id }); else all[i] = { ...r.doc, id };
  save(); return { id };
}
