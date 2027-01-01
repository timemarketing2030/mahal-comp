// «طلب شراء خارجي»: بيعة الموظف عملها بره المنصة (العميل اشترى من غير ما التواصل يتسجل هنا)، بيطلب تتحسب له والمدير يوافق.
// الطلب مستند في leads باسم الموظف (src = request). رقم الطلب في reqOrder مش order، عشان مزامنة المتجر ماتحسبوش بيعة قبل الموافقة.
// الموافقة بتعمل نفس مستند «سجّل طلب لموظف» (adm_<رقم>)، والمزامنة بتكمّله وتأكده. الفحص في functions/test/sales-ext.test.js.
export const HOW = ['واتساب', 'مكالمة', 'سوشيال', 'من المحل', 'عن طريق حد تاني', 'غير كده'];
export const reqId = (order, em) => `req_${String(order).replace(/\W/g, '_')}_${String(em).replace(/[^a-z0-9]/gi, '_')}`;
export const isReq = l => l?.src === 'request';
export const admId = order => 'adm_' + order;

export function newRequest({ order, em, name, how, note = '', found = null, now = new Date().toISOString() }) {
  const o = found?.order || {};
  return { rep: em, repName: name, src: 'request', status: 'asked', reqOrder: String(order), how: String(how).slice(0, 40), note: String(note).trim().slice(0, 300),
    n: String(found?.customerName || '').slice(0, 80), value: Math.round(+o.total || 0), orderDate: String(o.date || '').slice(0, 10), checked: !!found?.found, askedAt: now, lastAt: now };
}

// الطلب ده متسجل لمين دلوقتي؟ (تواصل اتأكد، سلة، أو متابعة) — by: إيميلات اللي متحسب لهم
export function ownersOf(order, { leads = [], contacts = [], carts = [] }) {
  const o = String(order), out = [];
  for (const l of leads) if (String(l.order) === o && ((l.status === 'won' && l.verified) || (l.src === 'admin' && l.status === 'pending'))) out.push({ col: 'leads', id: l.id, rep: l.rep });
  for (const c of contacts) if (String(c.order) === o && c.st === 'sold' && c.verified) out.push({ col: 'contacts', id: c.id, rep: c.rep });
  for (const k of carts) if (String(k.wonOrder) === o && k.wonCheck === 'rep') out.push({ col: 'carts', id: k.id, rep: k.wonBy || k.rep });
  return out;
}

// اللي بيتشال من صاحبه القديم لما الطلب يتنقل
export const dropPatch = (own, toName) => own.col === 'leads' ? { status: 'moved', verified: false, check: 'moved', lastNote: 'اتنقل لـ' + toName + ' (قرار الإدارة)' }
  : own.col === 'contacts' ? { verified: false, check: 'moved' } : { wonCheck: 'self' };

// حالة الطلب عند الموظف: [لون، كلام]. leads: كل متابعاته، عشان بعد الموافقة نعرف البيعة اتأكدت من المتجر ولا لسه
export function reqState(r, leads = []) {
  if (r.status === 'asked') return ['warn', 'مستني موافقة المدير'];
  if (r.status === 'declined') return ['', 'اترفض'];
  if (r.status === 'withdrawn') return ['', 'سحبته'];
  const l = leads.find(x => x.id === admId(r.reqOrder));
  return r.same || (l?.status === 'won' && l.verified) ? ['ok', 'اتحسب لك ✓'] : l?.status === 'pending' ? ['warn', 'اتوافق عليه، والبيعة هتظهر بعد سحب المتجر'] : ['', 'اتشال من عندك'];
}
export const myRequests = L => L.filter(isReq).sort((a, b) => String(b.askedAt).localeCompare(String(a.askedAt)));
export const waiting = L => L.filter(l => isReq(l) && l.status === 'asked').sort((a, b) => String(a.askedAt).localeCompare(String(b.askedAt)));

// ينفع الموظف يطلب الرقم ده؟ null = ينفع، وإلا السبب
export function askBlock(order, em, D) {
  const r = (D.leads || []).find(l => l.id === reqId(order, em));
  if (r?.status === 'asked') return 'إنت طلبت إضافة الطلب ده قبل كده، ومستني موافقة المدير.';
  if (ownersOf(order, D).some(x => x.rep === em)) return 'الطلب ده متسجل باسمك أصلًا.';
  return null;
}
