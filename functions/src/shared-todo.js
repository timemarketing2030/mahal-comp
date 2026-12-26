// التودو المشترك: قايمة باسم حاجة معيّنة بين اتنين أو أكتر، وكلهم يعلّموا ويضيفوا. من غير firebase عشان الوضع التجريبي يستخدم نفس المنطق.
// المستند: { title, by, byName, members: [إيميلات], names: { إيميل: اسم }, items: [{ id, text, due?, done, doneBy, by, steps?: [{ id, text, done }] }], updatedAt, seen: { إيميل: امتى فتحها } }
// القراية لأعضائها بس (firestore.rules)، والكتابة من teamTask action 'share' بس.
export const SHARE_MAX = { items: 50, steps: 20, people: 20, text: 140 };
const clean = v => String(v ?? '').trim().slice(0, SHARE_MAX.text);
const day = v => (/^\d{4}-\d\d-\d\d$/.test(v || '') ? v : null);
const iso = v => (typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v.slice(0, 30) : null);
const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const fail = m => { throw new Error(m); };
const nameOf = m => m?.name || m?.email || '';

// مين ينفع تشارك معاه: زمايلك في أي براند ومدير النظام. المالك مراقب، والموقوف بره
export function shareable(me, members) {
  const boss = !!(me?.isOwner || me?.isAdmin), mine = Object.keys(me?.brands || {});
  return members.filter(m => m.email && m.email !== me.email && !m.disabled && !(m.isOwner && !m.isAdmin)
    && (boss || m.isAdmin || mine.some(b => m.brands?.[b])));
}
const cleanItem = (x, by) => {
  const steps = (Array.isArray(x?.steps) ? x.steps : []).map(s => ({ text: clean(s?.text ?? s), done: iso(s?.done) })).filter(s => s.text).slice(0, SHARE_MAX.steps).map(s => ({ id: newId('s'), ...s }));
  return { id: newId('i'), text: clean(x?.text ?? x?.title), due: day(x?.due), done: iso(x?.done), doneBy: null, by, ...(steps.length ? { steps } : {}) };
};
export const sharedLeft = d => (d?.items || []).filter(i => !i.done).length;

// بيرجّع { doc, tell? }: doc = المستند الجديد (null = يتمسح)، tell = { to: [إيميلات], kind: 'new' | 'add' | 'done' } للإشعار. الغلط بيترمي بكلام مفهوم.
// people: اللي ينفع me يشارك معاهم (shareable)
export function applyShare(doc, me, a = {}, people = [], now = new Date().toISOString()) {
  const others = d => d.members.filter(e => e !== me.email);
  const pick = l => { const want = [...new Set((Array.isArray(l) ? l : []).map(e => String(e).toLowerCase()))].filter(e => e !== me.email), ok = people.filter(p => want.includes(p.email));
    if (ok.length < want.length) fail('فيه حد من اللي اخترتهم ماينفعش تشارك معاه.'); return ok; };
  if (a.op === 'create') {
    const w = pick(a.with), items = (Array.isArray(a.items) ? a.items : []).map(x => cleanItem(x, me.email)).filter(i => i.text), title = clean(a.title) || items[0]?.text;
    if (!title) fail('اكتب القايمة عن إيه.');
    if (!w.length) fail('اختار حد واحد على الأقل.');
    if (w.length >= SHARE_MAX.people) fail(`أقصى حاجة ${SHARE_MAX.people} شخص في القايمة.`);
    if (items.length > SHARE_MAX.items) fail(`أقصى حاجة ${SHARE_MAX.items} بند في القايمة.`);
    return { doc: { title, by: me.email, byName: nameOf(me), members: [me.email, ...w.map(p => p.email)], names: Object.fromEntries([me, ...w].map(p => [p.email, nameOf(p)])), items, seen: { [me.email]: now }, updatedAt: now }, tell: { to: w.map(p => p.email), kind: 'new' } };
  }
  if (!doc || !doc.members?.includes(me.email)) fail('القايمة مش موجودة أو مابقتش متشاركة معاك.');
  const own = doc.by === me.email, d = { ...doc, updatedAt: now }, item = () => doc.items.find(i => i.id === a.item) || fail('البند ده اتشال.');
  const put = (id, f) => ({ ...d, items: doc.items.map(i => (i.id === id ? f(i) : i)) });
  // تعليم آخر بند بيبلّغ الباقي إن القايمة خلصت
  const closed = n => (sharedLeft(doc) && !sharedLeft(n) ? { doc: n, tell: { to: others(n), kind: 'done' } } : { doc: n });
  switch (a.op) {
    case 'seen': return { doc: doc.seen?.[me.email] ? doc : { ...doc, seen: { ...doc.seen, [me.email]: now } } };
    case 'add': {
      const i = cleanItem(a, me.email); if (!i.text) fail('اكتب البند.');
      if (doc.items.length >= SHARE_MAX.items) fail(`أقصى حاجة ${SHARE_MAX.items} بند في القايمة.`);
      return { doc: { ...d, items: [...doc.items, i] }, tell: { to: others(doc), kind: 'add', text: i.text } };
    }
    case 'tick': { const i = item(); return closed(put(i.id, x => (a.done ? { ...x, done: x.done || now, doneBy: x.done ? x.doneBy : me.email } : { ...x, done: null, doneBy: null }))); }
    case 'due': { const i = item(); return { doc: put(i.id, x => ({ ...x, due: day(a.due) })) }; }
    case 'drop': { const i = item(); if (!own && i.by !== me.email) fail('تقدر تشيل اللي إنت ضفته بس.'); return { doc: { ...d, items: doc.items.filter(x => x.id !== i.id) } }; }
    case 'step': {
      const i = item(), l = i.steps || []; if (i.done) fail('البند خلص. رجّعه مفتوح الأول.');
      if (a.add != null) { const text = clean(a.add); if (!text) fail('اكتب المهمة الفرعية.'); if (l.length >= SHARE_MAX.steps) fail(`أقصى حاجة ${SHARE_MAX.steps} مهمة فرعية.`); return { doc: put(i.id, x => ({ ...x, steps: [...l, { id: newId('s'), text, done: null }] })) }; }
      if (!l.some(s => s.id === a.step)) fail('المهمة الفرعية دي اتشالت.');
      const steps = a.drop ? l.filter(s => s.id !== a.step) : l.map(s => (s.id === a.step ? { ...s, done: a.done ? s.done || now : null } : s));
      // آخر مهمة فرعية بتقفل البند نفسه
      return closed(put(i.id, x => ({ ...x, steps, ...(!a.drop && a.done && steps.every(s => s.done) ? { done: now, doneBy: me.email } : {}) })));
    }
    case 'people': { // اللي عمل القايمة بس. الموجودين بيفضلوا حتى لو مابقاش ينفع يضافوا من جديد
      if (!own) fail('اللي عمل القايمة بس يغيّر الناس.');
      const want = [...new Set((Array.isArray(a.with) ? a.with : []).map(e => String(e).toLowerCase()))].filter(e => e !== me.email), keep = want.filter(e => doc.members.includes(e)), w = pick(want.filter(e => !doc.members.includes(e)));
      if (!keep.length && !w.length) fail('اختار حد واحد على الأقل، أو امسح القايمة.');
      if (keep.length + w.length >= SHARE_MAX.people) fail(`أقصى حاجة ${SHARE_MAX.people} شخص في القايمة.`);
      return { doc: { ...d, members: [me.email, ...keep, ...w.map(p => p.email)], seen: Object.fromEntries(Object.entries(doc.seen || {}).filter(([e]) => e === me.email || keep.includes(e))), names: { ...doc.names, ...Object.fromEntries(w.map(p => [p.email, nameOf(p)])) } }, ...(w.length ? { tell: { to: w.map(p => p.email), kind: 'new' } } : {}) };
    }
    case 'leave': { const members = others(doc); if (!members.length) return { doc: null }; // اللي عملها لو خرج، أول واحد بعده بياخد مكانه
      return { doc: { ...d, members, ...(own ? { by: members[0], byName: doc.names?.[members[0]] || members[0] } : {}) } }; }
    case 'delete': if (!own) fail('اللي عمل القايمة بس يمسحها.'); return { doc: null };
    default: return fail('طلب مش معروف.');
  }
}
export const shareNotice = (d, tell, me) => {
  const who = nameOf(me);
  if (tell.kind === 'new') return { title: `👥 ${who} شارك معاك تودو: ${d.title}`, body: d.items.slice(0, 8).map(i => '☐ ' + i.text).join('\n') || 'افتحها من التودو وضيف عليها.' };
  if (tell.kind === 'done') return { title: `✅ خلصت كل بنود «${d.title}»`, body: `آخر بند علّمه ${who}.` };
  return { title: `👥 ${who} ضاف على «${d.title}»`, body: '☐ ' + tell.text };
};
