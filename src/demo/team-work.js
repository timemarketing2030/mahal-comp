// التجريبي: سجلات شغل وهمية بنفس شكل الحقيقية، والعدّ بنفس كود السيرفر (shared/team-work.js)
import { counter } from '../shared/team-work.js';

export function demoWork(db, { brandIds = [], from, to }) {
  const C = counter({ members: db.members, from, to }), ago = d => new Date(Date.now() - d * 864e5).toISOString(), name = e => db.members.find(m => m.email === e)?.name;
  const times = (n, f) => Array.from({ length: n }, (_, i) => f(i)), on = i => (i * 7) % 55;
  brandIds.forEach((id, k) => {
    const size = k ? 12 : 40, L = (e, text, i) => ({ by: name(e), text, at: ago(on(i)) });
    C.brand({ id,
      pieces: times(size, i => ({ plan: 'x', log: [L('rehab@demo', 'البريف والسيناريو ← مراجعة واعتماد السيناريو', i), L('manager@demo', 'مراجعة واعتماد السيناريو ← التصوير', i), L('mona@demo', 'التصوير ← اعتماد التصوير الخام', i),
        L('follow@demo', 'التصميم والمونتاج ← اعتماد التنفيذ', i), ...(i % 4 ? [] : [L('manager@demo', 'رجّعها لـ التصميم والمونتاج — كبّر الاسم', i), L('follow@demo', 'التصميم والمونتاج ← اعتماد التنفيذ', i)]), ...(i % 3 ? [] : [L('follow@demo', 'بدّل الملف نهائي', i)])] })),
      camps: times(k ? 1 : 5, i => ({ by_email: 'abdullah@demo', created_at: ago(on(i)) })),
      bundles: times(k ? 3 : 14, i => ({ orders: times(9, x => x), pack: { doneAt: ago(on(i)), doneBy: name('packer@demo') } })),
      sales: k ? {} : { 'rehab@demo': { talk: 1240, sale: 31 } } });
    C.events(times(size, i => ({ type: ['seo', 'stock', 'products'][i % 3], by: ['secretary@demo', 'stock@demo', 'bmgr@demo'][i % 3], brandId: id, at: ago(on(i)), text: i % 3 === 2 ? `DEMO${i}: خلّص «الوصف»` : i % 2 ? 'كتب مسودة مقال: تجربة' : 'عدّل سيو منتج' })));
  });
  C.tasks(db.tasks || []);
  return { from, to, people: C.people };
}
