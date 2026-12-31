// سحب سلة لتطبيق المبيعات من السيرفر، بدل ما يستنى مدير يفتح التطبيق القديم (autoSync هناك).
// نفس قواعد __syncCarts و __upsertOrders في تطبيق المبيعات بالظبط: توزيع السلات والعملاء، تأكيد البيعات، ومتابعات الرضا.
// S: مخزن صغير (one / where / set / update / commit) عشان المنطق يتختبر من غير Firebase، والتجربة من غير كتابة (dry).
import { numOf } from './order-no.js';

const DAY = 864e5, GRACE = 15 * 6e4, ALL = ['cust', 'carts', 'sat', 'leads'];
const riyadh = t => new Date(+new Date(t) + 3 * 36e5).toISOString().slice(0, 10);
const plus = (n, day) => new Date(Date.parse(day + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);

// المخزن الحقيقي. dry: بيعدّ الكتابات من غير ما يبعتها.
export function salesStore(fs, { dry = false } = {}) {
  let batch = fs.batch(), n = 0; const writes = {};
  const count = col => { n++; writes[col] = (writes[col] || 0) + 1; };
  return { dry, writes,
    async one(col, id) { const s = await fs.collection(col).doc(String(id)).get(); return s.exists ? { ...s.data(), id: s.id } : null; },
    async where(col, ...w) { let q = fs.collection(col); for (const x of w) q = q.where(...x); return (await q.get()).docs.map(d => ({ ...d.data(), id: d.id })); },
    set(col, id, data, merge = false) { count(col); if (!dry) batch.set(fs.collection(col).doc(String(id)), data, { merge }); },
    update(col, id, data) { count(col); if (!dry) batch.update(fs.collection(col).doc(String(id)), data); },
    async commit() { const b = batch; batch = fs.batch(); const k = n; n = 0; if (k && !dry) await b.commit(); },
    drop() { batch = fs.batch(); n = 0; },
  };
}

const repsWith = (team, k) => { const all = Object.keys(team.reps || {}), r = all.filter(e => { const s = (team.scope || {})[e]; return (Array.isArray(s) && s.length ? s : ALL).includes(k); }); return r.length ? r : all; };
const least = (list, load) => { const r = list.slice().sort((a, b) => load[a] - load[b])[0]; load[r]++; return r; };
// اللي اترجّع (st: 'undo' وreplaces) مابقاش «اتصال فقط»
const noWhatsapp = async (S, p) => { const L = await S.where('contacts', ['p', '==', p]), back = new Set(L.filter(c => c.st === 'undo').map(c => c.replaces)); return L.some(c => c.st === 'nowa' && !back.has(c.id)); };

export async function applyCarts(S, team, { carts = [], won = {} }, now = Date.now()) {
  const reps = repsWith(team, 'carts'); if (!reps.length) throw new Error('مفيش موظفين في فريق المبيعات.');
  const min = +(team.cartMin ?? 100), iso = new Date(now).toISOString(), today = riyadh(now), out = { added: 0, won: 0, lost: 0, small: 0 };
  const open = await S.where('carts', ['outcome', '==', 'open']), load = Object.fromEntries(reps.map(r => [r, 0]));
  for (const k of open) if (k.rep in load) load[k.rep]++;
  for (const k of carts) {
    const ex = await S.one('carts', k.id);
    if (!ex && (+k.total || 0) < min) { out.small++; continue; } // السلات الصغيرة مابتوصلش للفريق
    const base = { cid: k.cid || null, n: k.n || '', p: k.p || '', c: k.c || '', total: +k.total || 0, items: (k.items || []).slice(0, 20).map(x => ({ n: x.n ?? '', q: x.q ?? 1, img: x.img ?? '' })), created: k.created, ...(k.url ? { url: k.url } : {}), syncedAt: iso, ...(k.coupon !== undefined ? { coupon: k.coupon || null } : {}) };
    if (ex) S.set('carts', k.id, base, true);
    else {
      let rep = null, recent = null;
      const c = k.p ? await S.one('customers', k.p) : null;
      if (c) { if (reps.includes(c.rep)) rep = c.rep; if (c.lc && c.lc >= plus(-7, today)) recent = { lc: c.lc, st: c.st || '', ln: c.ln || '' }; S.set('customers', k.p, { cartAt: today }, true); }
      if (rep) load[rep]++; else rep = least(reps, load);
      if (k.p) S.set('owners', k.p, { rep, src: 'cart', n: k.n || '', at: iso }, true);
      const call = k.p ? await noWhatsapp(S, k.p) : false;
      S.set('carts', k.id, { ...base, rep, st: call ? 'nowa' : 'new', outcome: 'open', lc: '', ln: call ? 'رقم اتصال فقط — عند الإدارة' : '', ...(recent ? { recent } : {}) });
      out.added++;
    }
    await S.commit();
  }
  for (const [id, order] of Object.entries(won)) { S.set('carts', id, { outcome: 'won', wonOrder: String(order), wonAt: iso }, true); out.won++; }
  const cut7 = new Date(now - 7 * DAY).toISOString(), cut3 = new Date(now - (+(team.cartUntouchedDays || 3)) * DAY).toISOString();
  for (const k of open) {
    if (k.id in won) continue;
    const untouched = !k.st || k.st === 'new';
    if (untouched && (+k.total || 0) < min) { S.set('carts', k.id, { outcome: 'lost', lostWhy: 'small' }, true); out.lost++; }
    else if (k.created < cut7 || (untouched && k.created < cut3)) { S.set('carts', k.id, { outcome: 'lost', lostWhy: untouched ? 'expired' : 'no-buy' }, true); out.lost++; }
  }
  S.set('config', 'sync', { carts: iso }, true);
  await S.commit();
  return out;
}

// ناس عندهم رقم في المتجر من غير طلب مكتمل (مسجّل، أو بدأ طلب وماكملش): بيدخلوا قايمة «عملاء اليوم» كعميل جديد. الموجود مابيتلمسش.
export async function applyProspects(S, team, list = [], now = Date.now()) {
  const reps = repsWith(team, 'cust'), load = Object.fromEntries(reps.map(r => [r, 0])); let n = 0;
  if (!reps.length) return 0;
  for (const x of new Map(list.filter(x => x.p).map(x => [x.p, x])).values()) {
    if (await S.one('customers', x.p)) continue;
    const own = await S.one('owners', x.p), rep = own && reps.includes(own.rep) ? own.rep : least(reps, load);
    S.set('customers', x.p, { n: x.n || '—', c: x.c || '', e: x.e || '', o: 0, s: 0, x: 0, ls: '', pr: x.pr || '', cat: '', vip: false, seg: x.seg || 'عميل جديد', prio: 8e6 + n, rep, st: 'new', lc: '', ln: '', src: 'store', addedAt: new Date(now).toISOString() });
    if (++n % 200 === 0) await S.commit();
  }
  await S.commit();
  return n;
}

// معاد مكالمة الرضا: تاني يوم التسليم، ولو سلة ماسجّلتش «تم التوصيل» بعد 10 أيام من «تم التنفيذ»
export function satDue(o, today) { const d = o.deliveredAt ? plus(1, riyadh(o.deliveredAt)) : o.completedAt ? plus(10, riyadh(o.completedAt)) : today; return d > today ? d : today; }
const timeOf = x => Date.parse(x.when || '') || (x.at?.toMillis ? x.at.toMillis() : 0) || Date.parse((x.day || '') + 'T12:00:00+03:00') || 0;

// الطلب ده بيعة مين؟ بيأكد أرقام الطلبات اللي الموظفين كتبوها، وبيحسب المتابعات والسلات اللي اشترت
async function creditOrder(S, o, windowMs, iso, out) {
  let seller = null, via = '';
  const take = (e, v) => { if (!seller) { seller = e; via = v; } }, srcOf = x => x.cart ? 'cart' : x.fromSat ? 'sat' : 'cust';
  const ref = String(o.ref), value = Math.round(+o.total || 0), items = (o.items || []).slice(0, 4), at = Date.parse(o.at || o.date + 'T23:59:59+03:00');
  const [talks, typed, leads, leadsOrd] = await Promise.all([S.where('contacts', ['p', '==', o.p]), S.where('contacts', ['order', '==', ref]), S.where('leads', ['p', '==', o.p]), S.where('leads', ['order', '==', ref])]);
  const judge = (rep, p) => {
    if (p !== o.p) return 'other_customer';
    const mine = talks.filter(x => x.rep === rep).map(timeOf).filter(Boolean).sort((a, b) => a - b);
    if (!mine.length) return 'no_contact';
    if (mine[0] > at + GRACE) return 'before_contact';
    return at - mine.filter(t => t <= at + GRACE).pop() > windowMs ? 'too_late' : 'ok';
  };
  const claimed = new Set(), byOther = rep => [...claimed].some(e => e !== rep);
  const verdict = (rep, p) => { let r = judge(rep, p); if (r === 'ok' && byOther(rep)) r = 'claimed'; if (r === 'ok') claimed.add(rep); return r; };
  const settled = x => x.check && x.check !== 'pending' && x.value;
  for (const x of typed) {
    if (settled(x)) { if (x.verified) take(x.rep, srcOf(x)); continue; }
    const r = verdict(x.rep, x.p);
    S.update('contacts', x.id, { verified: r === 'ok', check: r, checkedAt: iso, value, items, orderAt: o.at || o.date });
    if (r === 'ok') { out.ordersVerified++; take(x.rep, srcOf(x)); }
  }
  for (const l of leadsOrd) {
    if (l.src === 'admin' && l.status === 'pending') { // الإدارة سجّلت الطلب لموظف
      S.update('leads', l.id, { status: 'won', verified: true, check: 'ok', p: o.p, n: o.n || '', c: o.c || '', value, items, orderDate: o.date, wonAt: o.at || o.date, from: o.date, until: o.date, lastSt: 'sold', lastNote: 'البيعة اتحسبت لـ' + (l.repName || '') + ' (قرار الإدارة)', lastAt: iso });
      seller = l.rep; via = 'cust'; claimed.add(l.rep);
      for (const id of ['o' + ref, 'r' + ref]) { const f = await S.one('followups', id); if (f && ['open', 'wait'].includes(f.status)) S.update('followups', id, { rep: l.rep, soldBy: l.rep, via: f.via || 'cust' }); }
      continue;
    }
    if (l.status === 'moved') continue;
    if (settled(l)) { if (l.verified) take(l.rep, 'cust'); continue; }
    const r = verdict(l.rep, l.p);
    S.update('leads', l.id, { verified: r === 'ok', check: r, verifiedAt: iso, value, items, orderDate: o.date });
    if (r === 'ok') take(l.rep, 'cust');
  }
  // محدش كتب رقم الطلب: البيعة للي متابعته مفتوحة وقت الطلب وكلّم العميل قبله
  if (!leadsOrd.length && !typed.length) for (const l of leads) {
    if (!['open', 'needproof', 'lost', 'noreply'].includes(l.status)) continue;
    const start = Date.parse(l.firstAt || '') || Date.parse(l.from + 'T00:00:00+03:00'), end = Date.parse(l.until + 'T23:59:59+03:00');
    if (l.status !== 'needproof' && judge(l.rep, l.p) !== 'ok') continue;
    if (at >= start - GRACE && at <= end) {
      S.update('leads', l.id, { status: 'won', order: ref, value, items, src: 'salla', verified: true, check: 'ok', wonAt: iso, orderDate: o.date });
      out.leadsWon++; seller = l.rep; via = 'cust'; break;
    }
  }
  for (const k of await S.where('carts', ['p', '==', o.p])) {
    const made = Date.parse(k.created || '');
    if ((k.wonOrder && k.wonOrder !== ref) || k.wonCheck || made > at + GRACE || made < at - 14 * DAY) continue;
    const ok = !!k.rep && !!k.st && k.st !== 'new' && judge(k.rep, o.p) === 'ok' && !byOther(k.rep);
    S.set('carts', k.id, { outcome: 'won', wonOrder: ref, wonAt: k.wonAt || iso, wonValue: value, wonCheck: ok ? 'rep' : 'self', ...(ok ? { wonBy: k.rep } : {}) }, true);
    if (ok) take(k.rep, 'cart');
  }
  const f = await S.one('followups', 'r' + ref);
  if (f && !f.value) S.update('followups', 'r' + ref, { value, prod: items[0] || '' });
  return { seller, via };
}

// الطلب اتحسب على العميل قبل كده؟ الطلبات بتتحسب بالترتيب، فأي طلب قبل آخر طلب محسوب أو هو نفسه = محسوب.
// (التطبيق القديم كان بيقارن بآخر طلب بس، فعميل ليه طلبين قريبين كان عدد طلباته بيزيد مع كل سحب.)
const byTime = (a, b) => String(a.at || a.date).localeCompare(String(b.at || b.date)) || numOf(a.ref) - numOf(b.ref);
const counted = (c, o) => (c.ls || '') > o.date || c.lastOrder === String(o.ref) || (c.ls === o.date && (!c.lastOrder || numOf(c.lastOrder) > numOf(o.ref)));
// معاد مكالمة الرضا فات من أكتر من أسبوع، أو مش معروف
const satLate = (o, today) => { const d = o.deliveredAt ? plus(1, riyadh(o.deliveredAt)) : o.completedAt ? plus(10, riyadh(o.completedAt)) : ''; return d < plus(-7, today); };

export async function applyOrders(S, team, list, now = Date.now()) {
  const reps = Object.keys(team.reps || {}); if (!reps.length) throw new Error('مفيش موظفين في فريق المبيعات.');
  const custReps = repsWith(team, 'cust'), satReps = repsWith(team, 'sat'), load = Object.fromEntries(reps.map(r => [r, 0])), satLoad = Object.fromEntries(satReps.map(r => [r, 0]));
  for (const f of await S.where('followups', ['status', 'in', ['open', 'wait']])) if (f.rep in satLoad) satLoad[f.rep]++;
  const iso = new Date(now).toISOString(), today = riyadh(now), windowMs = Math.max(1, +(team.leadDays || 3)) * DAY;
  const out = { updated: 0, created: 0, followups: 0, leadsWon: 0, ordersVerified: 0, failed: 0 };
  for (const o of list.slice().sort(byTime)) {
    if (!o.p) continue;
    try {
      const { seller, via } = await creditOrder(S, o, windowMs, iso, out);
      const ref = String(o.ref), c = await S.one('customers', o.p), again = plus(45, o.date), known = !!c && counted(c, o);
      let rep;
      if (c) {
        rep = c.rep;
        if (known) { if (!c.lastOrder) S.update('customers', o.p, { lastOrder: ref }); }
        else {
          const pr = [...new Set([...(o.items || []), ...String(c.pr || '').split('،').map(x => x.trim())].filter(Boolean))].slice(0, 4).join('، ');
          S.update('customers', o.p, { o: (+c.o || 0) + 1, s: Math.round((+c.s || 0) + (+o.total || 0)), ls: o.date, pr, lastOrder: ref, ...(['sold', 'dnc', 'wrong', 'nowa'].includes(c.st) ? {} : { st: 'recent', next: again }) });
          out.updated++;
        }
      } else {
        rep = least(custReps, load);
        S.set('customers', o.p, { n: o.n || '—', c: o.c || '', e: o.e || '', o: 1, s: Math.round(+o.total || 0), x: 0, ls: o.date, pr: (o.items || []).slice(0, 4).join('، '), cat: '', vip: false, seg: 'عميل جديد', prio: 9e6 + out.created, rep, st: 'recent', next: again, lc: '', ln: '', lastOrder: ref });
        out.created++;
      }
      await satFollowup(S, o, { seller, via, known, rep, reps, satReps, satLoad, today, out });
      await S.commit();
    } catch (e) { S.drop(); out.failed++; console.warn('applyOrders', o.ref, e.message); }
  }
  S.set('config', 'sync', { orders: iso }, true);
  await S.commit();
  return out;
}

async function satFollowup(S, o, { seller, via, known, rep, reps, satReps, satLoad, today, out }) {
  const want = seller && reps.includes(seller) ? seller : rep, who = satReps.includes(want) ? want : least(satReps, satLoad);
  if (o.delivered === false) return;
  const late = known && satLate(o, today); // طلب اتحسب قبل كده واتسلّم من زمان: مايتفتحلوش مكالمة رضا متأخرة
  const id = 'o' + o.ref, old = await S.one('followups', id), first = (o.items || [])[0] || '';
  if (await noWhatsapp(S, o.p)) { // رقم من غير واتساب: قايمة الاتصال عند الإدارة
    if (!old && !late) S.set('followups', id, { p: o.p, n: o.n || '', c: o.c || '', rep: '', order: String(o.ref), value: +o.total || 0, orderAt: o.date, prod: first, due: satDue(o, today), type: 'sat', status: 'call', tries: 0, src: 'order' });
    return;
  }
  const typed = await S.one('followups', 'r' + o.ref), at = o.deliveredAt ? { deliveredAt: o.deliveredAt } : {};
  if (typed?.status === 'wait') { S.update('followups', 'r' + o.ref, { status: 'open', due: satDue(o, today), ...(typed.via ? {} : { via: via || 'cust', soldBy: typed.rep }), deliveredSeen: today, ...at }); out.followups++; }
  else if (!old && !typed && !late) {
    S.set('followups', id, { p: o.p, n: o.n || '', c: o.c || '', rep: who, ...(seller ? { via, soldBy: seller } : {}), order: String(o.ref), value: +o.total || 0, orderAt: o.date, prod: first, due: satDue(o, today), deliveredSeen: today, ...at,
      ...(o.completedAt ? { completedAt: o.completedAt } : {}), type: 'sat', status: 'open', tries: 0, src: 'store', ...(o.assumed ? { assumed: true, sallaStatus: o.status || '' } : {}) });
    out.followups++;
  }
}

// المواعيد زي التطبيق: السلات وطلبات النهارده كل ساعتين (قبل ما الشاشة تعلّم «متأخرة»)، والتحديث الكامل مرة في اليوم بعد 8 الصبح
export function syncDue(s = {}, now = Date.now()) {
  if ((s.fullDay || '') < riyadh(now) && new Date(now + 3 * 36e5).getUTCHours() >= 8) return 'full';
  if (s.src?.more) return 'carts'; // أول سحب لمتجر كبير بيتقسّم على لفّات ورا بعض
  return now - (Date.parse(s.carts || '') || 0) > 115 * 6e4 ? 'carts' : null;
}
// قفل مشترك مع التطبيق القديم (config/sync.autoLock، 12 دقيقة) عشان الاتنين مايسحبوش مع بعض
export async function runSync(fs, pull, { dry = false, now = Date.now() } = {}) {
  const ref = fs.collection('config').doc('sync');
  const take = s => (now - (Date.parse(s.autoLock || '') || 0) < 12 * 6e4 ? null : syncDue(s, now));
  const mode = dry ? syncDue((await ref.get()).data() || {}, now) : await fs.runTransaction(async t => {
    const m = take((await t.get(ref)).data() || {}); if (m) t.set(ref, { autoLock: new Date(now).toISOString(), autoBy: 'server' }, { merge: true }); return m; });
  if (!mode) return null;
  const S = salesStore(fs, { dry });
  try {
    const team = (await S.one('config', 'team')) || {}, state = (await S.one('config', 'sync'))?.src || {}, open = await S.where('carts', ['outcome', '==', 'open']);
    const d = await pull({ mode, openCarts: open.map(k => ({ id: k.id, cid: k.cid, p: k.p || '', created: k.created })), state });
    const log = { at: new Date().toISOString(), by: 'server', mode, carts: await applyCarts(S, team, d, now), orders: await applyOrders(S, team, d.orders || [], now), ...(d.prospects ? { prospects: await applyProspects(S, team, d.prospects, now) } : {}), stats: d.stats || {} };
    if (!dry) await ref.set({ autoLock: '', lastAuto: log, ...(d.state && !(log.orders.failed && log.orders.failed === d.orders.length) ? { src: d.state } : {}), ...(mode === 'full' ? { fullDay: riyadh(now) } : {}) }, { merge: true });
    return { ...log, writes: S.writes, dry };
  } catch (e) {
    if (!dry) await ref.set({ autoLock: '', lastAutoErr: { at: new Date().toISOString(), msg: String(e.message || e).slice(0, 200) } }, { merge: true }).catch(() => {});
    throw e;
  }
}

// آراء العملاء الجديدة لمكتبة الدرايف: نفس اختيار التطبيق (مميز، فويس، 4 نجوم أو أكتر، ومااترفعش قبل كده)
export const libPick = c => c.st === 'sat' && !c.libHide && !c.driveAt && !!(c.star || c.hasAudio || (c.rating || 0) >= 4 || c.inLib);
export async function libraryItems(R, max = 10) {
  const out = [];
  for (const c of (await R.list('contacts', ['st', '==', 'sat'])).filter(libPick).slice(0, max)) {
    const files = [], pf = String((await R.one('proofs', c.id))?.proof || ''), au = c.hasAudio ? String((await R.one('proofs', c.id + '_a'))?.proof || '') : '';
    if (pf.startsWith('data:image/')) files.push({ kind: 'screenshot', ext: 'jpg', data: pf });
    if (au) files.push({ kind: 'voice', ext: ((au.match(/^data:[^/]+\/([a-z0-9]+)/) || [])[1] || 'ogg').replace('mpeg', 'mp3'), data: au });
    out.push({ id: c.id, name: (c.n || '').trim(), city: c.c || '', rating: c.rating || 0, star: !!(c.star || c.inLib), rep: c.repName || '', day: c.at?.toDate ? riyadh(c.at.toDate()) : c.day || '', order: c.satOrder || '', note: c.note || '', files });
  }
  return out;
}

// ترتيب رسايل الواتساب حسب نسبة البيع في تواصل الشهر (رسالة اتبعتت 10 مرات أو أكتر). شاشة الموظف بتقترح الأولى أكتر من غيرها.
export function rankTemplates(contacts) {
  const T = {};
  for (const c of contacts) if (c.tpl) { const t = (T[c.tpl] ??= { n: 0, sold: 0 }); t.n++; if (c.st === 'sold') t.sold++; }
  return Object.entries(T).filter(([, t]) => t.n >= 10).sort((a, b) => b[1].sold / b[1].n - a[1].sold / a[1].n).map(([name]) => name);
}
// أول الشهر الأرقام قليلة: لو أقل من رسالتين يتقارنوا، الترتيب القديم بيفضل زي ما هو
export async function updateTplRank(fs, R, today) {
  const rank = rankTemplates(await R.list('contacts', ['day', '>=', today.slice(0, 8) + '01'])), team = (await R.one('config', 'team')) || {};
  if (rank.length < 2 || rank.join('|') === (team.tplRank || []).join('|')) return null;
  await fs.collection('config').doc('team').update({ tplRank: rank });
  return rank;
}
