// التجريبي: «حسابي» بنفس حدود السيرفر باختصار (functions/src/account.js)
import { cleanName, nameKey, cleanNotify } from '../shared/account-model.js';
import { normalizePhone, PHONE_HINT } from '../core/phone-model.js';

export function demoAccount(db, user, d, save) {
  const m = db.members.find(x => x.email === user?.email); if (!m) throw new Error('حسابك مش في الفريق.');
  const others = db.members.filter(x => x !== m), done = r => { save(); return r; };
  if (d.action === 'name') {
    const name = cleanName(d.name);
    if (others.some(x => nameKey(x.name) === nameKey(name))) throw new Error('الاسم ده لعضو تاني في الفريق. زوّد اسم العيلة مثلًا.');
    m.name = name; return done({ name });
  }
  if (d.action === 'photo') { m.photo = d.data ? `data:${d.type || 'image/jpeg'};base64,${d.data}` : null; return done({ photo: m.photo }); }
  if (d.action === 'notify') { m.notify = cleanNotify(d.notify); return done({ notify: m.notify }); }
  const phone = normalizePhone(d.phone);
  if (!phone) throw new Error(PHONE_HINT);
  if (others.some(x => x.phone === phone)) throw new Error('الرقم ده متسجل لعضو تاني. كلّم مدير النظام.');
  if (d.action === 'phoneSave') { m.phone = phone; save(); } else if (phone === m.phone) throw new Error('ده رقمك المتسجل فعلًا.');
  return { phone };
}
