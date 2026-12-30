// تجهيز الطلبات في الوضع التجريبي: طلبات وهمية بكل الحالات، والملاحظات وقفل اللوحة بتتحفظ محليًا.
import { demoFactory, facInfo, withFactory } from './factory.js';
const ago = m => new Date(Date.now() - m * 60e3).toISOString();
const PLAN = [
  { ref: '900101', origin: { source: 'إعلان جوجل (حملة تجريبية باسم طويل شوية عشان نشوف السطر)', cs: null }, id: 1, customer: 'عميل تجريبي ١', city: 'الرياض', courier: 'سحاب', total: 260, pay: 'mada', statusName: 'بإنتظار المراجعة', at: ago(50), items: [{ name: 'منتج تجريبي باسم طويل شوية عشان نشوف السطر بيلف إزاي', qty: 2 }, { name: 'بوكس تجريبي', qty: 1, opts: [{ name: 'اختر 5 مخمريات مستوحاه من عطور عالمية', values: ['مخمرية تجريبية أ', 'مخمرية تجريبية ب باسم طويل شوية', 'مخمرية تجريبية ج'] }] }], flags: '' },
  { ref: '900102', origin: { source: 'لوحة المتجر', cs: { by: 'رحاب', via: 'made' } }, id: 2, customer: 'عميل تجريبي ٢', city: 'جدة', courier: 'أرامكس', convert: true, convertTo: 'سحاب', total: 96, pay: 'apple_pay', statusName: 'قيد التنفيذ', at: ago(300), items: [{ name: 'منتج تجريبي ب', qty: 1 }], flags: '' },
  { ref: '900103', origin: { source: 'بحث جوجل', cs: null }, id: 3, customer: 'عميل تجريبي ٣', city: 'الدمام', courier: 'سحاب', total: 540, pay: 'bank', statusName: 'بإنتظار المراجعة', at: ago(1700), skip: true, ok: false, msg: 'تحويل بنكي — مستني تأكيد المالك إن الفلوس وصلت', items: [{ name: 'منتج تجريبي ج', qty: 1 }], flags: '' },
  { ref: '900104', origin: { source: 'مباشر', cs: null }, id: 4, customer: 'عميل تجريبي ٤', city: 'الرياض', courier: '', total: 120, pay: 'mada', statusName: 'بإنتظار المراجعة', at: ago(90), pickup: true, paid: true, due: 0, items: [{ name: 'منتج تجريبي أ', qty: 1 }], flags: 'استلام من الفرع' },
  { ref: '900105', id: 5, customer: 'عميل تجريبي ٧', city: 'الرياض', courier: '', total: 310, pay: 'cod', statusName: 'بإنتظار المراجعة', at: ago(40), pickup: true, paid: false, due: 310, items: [{ name: 'منتج تجريبي ب', qty: 1 }], flags: 'استلام من الفرع' },
  { ref: '900106', origin: { source: 'لوحة المتجر', cs: { by: 'رحاب', via: 'made' } }, id: 6, customer: 'عميل تجريبي ١٠', city: 'القريات', courier: 'سحاب', total: 126, pay: 'bank', statusName: 'بإنتظار المراجعة', at: ago(60), skip: true, ok: false, msg: 'تحويل بنكي — الطلب معمول من الفريق، مستني تأكيدهم', teamMade: true, teamBy: 'رحاب', items: [{ name: 'منتج تجريبي أ', qty: 1 }], flags: '' },
  { ref: '900107', origin: { source: 'سناب', cs: { by: 'رحاب', via: 'sold' } }, id: 7, customer: 'عميل تجريبي ١١', city: 'الرياض', courier: 'أرامكس', convert: true, convertTo: 'سحاب', total: 96.6, pay: 'mada', statusName: 'بإنتظار المراجعة', at: ago(60), skip: true, ok: false, msg: 'عليه «تنبيه احتيال» — مستني قرار مدير النظام', items: [{ name: 'منتج تجريبي ب', qty: 1 }], flags: 'تنبيه احتيال' },
];
const PDF = btoa('%PDF-1.1\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>');
const packs = F => (F.bundles ||= Object.fromEntries(['demo1', 'salla-20261222-1412'].map((id, k) => [id, { id, channel: 'salla', orders: [
  { ref: `90020${k * 2 + 1}`, id: 1, customer: 'عميل تجريبي ٥', city: 'الرياض', courier: 'سحاب', tracking: '100000001', items: [{ name: 'منتج تجريبي باسم طويل شوية عشان نشوف السطر بيلف إزاي', qty: 2 }, { name: 'بوكس تجريبي', qty: 1, opts: [{ name: 'اختر 5 مخمريات مستوحاه من عطور عالمية', values: ['مخمرية تجريبية أ', 'مخمرية تجريبية ب باسم طويل شوية', 'مخمرية تجريبية ج'] }] }] },
  { ref: `90020${k * 2 + 2}`, id: 2, customer: 'عميل تجريبي ٦', city: 'جدة', courier: 'سحاب', tracking: '100000002', gift: true, items: [{ name: 'منتج تجريبي ج', qty: 1 }] },
  ...(k ? [] : [{ ref: '900220', id: 4, customer: 'عميل تجريبي ١٢', city: 'صامطة', courier: 'سمسا', tracking: '100000003', noLabel: true, admin: 'https://s.salla.sa/orders/order/demo4', items: [{ name: 'منتج تجريبي أ', qty: 1 }] }])],
  ...(k ? { pack: { status: 'new', at: ago(12), byName: 'إسلام', note: 'ابدأ بالرياض الأول', ticks: {} } } : {}) }])));
// استلام من الفرع: بيظهر في المحل لوحده، إلا الموقوف
const picksOf = F => { const L = (F.picks ||= []); for (const p of PLAN) if (p.pickup && !F.notes[p.ref]?.hold && !L.some(o => o.ref === p.ref)) L.push({ ref: p.ref, id: p.id, customer: p.customer, city: p.city, paid: p.paid, due: p.due, items: p.items, state: 'wait', open: true, at: p.at }); return L; };
const pickAct = (F, user, data, save) => {
  const L = picksOf(F), o = L.find(x => x.ref === data.ref), name = user?.name || '';
  if (data.act === 'done') Object.assign(o, { state: 'done', open: false, doneAt: ago(0), doneBy: name, collected: o.paid ? 0 : o.due, closedAt: ago(0) });
  else if (data.act === 'missed') Object.assign(o, { state: 'missed', missedAt: ago(0), missedBy: name });
  else if (data.act === 'back') Object.assign(o, { state: 'wait', open: true, doneAt: null, closedAt: null, missedAt: null });
  else { const prev = F.notes[o.ref]?.text || ''; F.picks = L.filter(x => x !== o); F.notes[o.ref] = { text: 'اتشال من تجهيز المحل', hold: true, dropped: true, prev, byName: name, at: ago(0) }; save(); return { ok: true, prev }; }
  save(); return { ok: true, closed: true };
};
// منصة تانية (أمازون أو متجر): معاينة وإصدار وهميين. رقم جوال آخره 000 = الشركة رفضت، عشان نشوف شكل الخطأ.
// المتجر بيملا بيانات العميل: 2804 مدينته مش معروفة عند الشركة، و2805 ليه بوليصة من لوحة المتجر
const CITIES = ['Riyadh', 'Jeddah', 'Dammam', 'Khobar', 'Makkah', 'Unayzah', 'Buraydah'];
const demoChannel = async (db, F, brandId, user, data, save) => {
  const woo = data.channel === 'woocommerce', who = woo ? 'سحاب' : 'أرامكس';
  const { matchCity } = await import('../../functions/src/channel-issue-model.js'), P = packs(F);
  const bundle = c => Object.values(P).find(x => x.channel === c && !x.pack) || (P[`${c}-20261226-0900`] = { id: `${c}-20261226-0900`, channel: c, orders: [] });
  const os = db.orders.filter(o => o.brandId === brandId && o.channel === data.channel && ['new', 'preparing', 'on_hold'].includes(o.status));
  const rowOf = o => ({ ref: o.number, id: null, customer: '', city: o.customer.city, courier: '', items: o.items, admin: 'https://sellercentral.amazon.sa/orders-v3/order/' + o.number });
  if (data.action === 'channelPlan') return { cities: woo ? [] : CITIES, cityFree: woo, auto: woo ? { ok: true } : { ok: false, why: 'role' }, from: { name: 'المحل', city: 'Unayzah', missing: [] },
    orders: os.filter(o => o.payment?.status === 'paid' || !woo).filter(o => !Object.values(P).some(x => x.orders.some(r => r.ref === o.number && r.tracking))).map(o => ({ number: o.number, at: o.createdAt, city: o.customer.city, total: o.total, currency: 'SAR', cod: o.checks.cod ? o.total : 0, items: o.items.map(i => ({ name: i.name, qty: i.qty, image: 'assets/icon-192.png' })),
      to: woo ? { name: o.customer.name, phone: '0501112222', city: o.number === '2804' ? '' : o.customer.city, line: 'شارع تجريبي، حي تجريبي', postCode: '', country: 'SA' } : { name: '', phone: '', city: matchCity(o.customer.city, CITIES), line: '', postCode: '', country: 'SA' }, filled: woo,
      ...(woo && o.number === '2804' ? { warn: 'سحاب مش لاقية مدينة «قرية تجريبية». أقرب أسماء عندها: الرياض، الدرعية' } : {}), ...(woo && o.number === '2805' ? { had: '100200300400' } : {}), hold: null, url: 'https://sellercentral.amazon.sa/orders-v3/order/' + o.number, sent: false })) };
  const x = bundle(data.channel);
  if (data.action === 'addChannel') { const add = os.filter(o => data.numbers.includes(o.number) && !x.orders.some(r => r.ref === o.number)); x.orders.push(...add.map(rowOf)); save(); return { added: add.length, id: x.id }; }
  if (/000$/.test(data.to.phone)) throw new Error(who + ' رفضت: رقم الجوال مش صحيح');
  const o = os.find(y => y.number === data.number), awb = woo && data.number === '2805' ? '100200300400' : '3' + String(Date.now()).slice(-10);
  x.orders = x.orders.filter(r => r.ref !== o.number); x.orders.push({ ...rowOf(o), customer: data.to.name, city: data.to.city, courier: who, tracking: awb, confirmed: ago(0) }); save();
  return { ok: true, awb, labelUrl: null, bundle: x.id, confirm: woo ? null : { ok: true } };
};
// طلب عمله الفريق: مهمة لصاحبه، وقراره بيغيّر حالة الطلب (زي salla-issue.js)
const teamState = (db, p) => {
  if (!p.teamMade) return p;
  const t = (db.tasks || []).filter(x => x.ref?.kind === 'handoff' && x.ref.order === p.ref).at(-1), handoff = t && { kind: 'teamTransfer', label: t.handoff.reason, assigneeName: t.assigneeName, at: t.at, doneAt: t.doneAt, note: '', decision: t.handoff.decision, status: t.done ? 'done' : 'open' };
  if (!t) return p;
  if (!t.done) return { ...p, handoff, msg: `عند خدمة العملاء (${t.assigneeName}) — ${t.handoff.reason}` };
  const { teamMade, teamBy, skip, ok, msg, ...rest } = p;
  return t.handoff.decision === 'owner' ? { ...rest, handoff, skip, ok, askedBy: t.assigneeName, msg: 'تحويل بنكي — مستني تأكيد المالك إن الفلوس وصلت' } : { ...rest, handoff };
};
const pickViews = async F => { const { pickupView } = await import('../../functions/src/pickup-view.js'); return picksOf(F).map(p => ({ ...pickupView(p), id: p.id })).sort((a, b) => (a.state === 'done') - (b.state === 'done')); };
export async function demoFulfillment(db, user, name, data, save) {
  const F = ((db.ff ||= {})[data.brandId] ||= { notes: {}, saved: {} }), b = db.brands.find(x => x.id === data.brandId);
  const mod = ((b.modules ||= {}).fulfillment ||= {}), on = mod.legacyBoard !== false, linked = !!mod.legacyUrl;
  if (name === 'sallaIssue') {
    if (data.dryRun === false) throw new Error('الإصدار مش متاح في الوضع التجريبي.');
    const picks = picksOf(F), inB = r => Object.values(packs(F)).some(x => x.orders.some(o => o.ref === r)) || picks.some(o => o.ref === r);
    const want = Array.isArray(data.refs) ? new Set(data.refs.map(String)) : null;
    return { dryRun: true, board: { linked, on }, health: { okAt: ago(3), hookAt: null, failSince: null, error: null, expires: new Date(Date.now() + 3.5 * 864e5).toISOString() },
      plan: PLAN.map(p => ({ ...p, admin: `https://s.salla.sa/orders/order/demo${p.id}` })).filter(p => (!want || want.has(p.ref)) && !inB(p.ref)).map(p => { const note = F.notes[p.ref] || null; return { ...teamState(db, p), ...((data.fraudAccepted || []).includes(p.ref) ? { skip: false, ok: true, msg: '' } : {}), note, ...(note?.hold ? { skip: true, ok: false, msg: `موقوف من المنصة: ${note.text} — ${note.byName}` } : {}) }; }) };
  }
  if (name === 'bundles') {
    if (data.action === 'list') return { pickups: await pickViews(F), bundles: Object.values(packs(F)).map(x => ({ id: x.id, channel: x.channel, status: x.pack ? 'sent' : 'open', n: x.orders.length, orders: x.orders, sentAt: x.pack?.at || null, sentBy: x.pack?.byName || null,
      pack: x.pack ? { ...x.pack, ready: Object.keys(x.pack.ticks).length, ticks: Object.keys(x.pack.ticks) } : null })), packers: mod.enabled !== false && b.modules.packing?.enabled ? db.members.filter(m => m.brands?.[b.id]?.modules?.packing === 'packer').map(m => m.name) : [] };
    if (data.action === 'labels' || data.action === 'originalInvoices') return { name: data.action === 'labels' ? 'بوليصات.pdf' : 'فواتير.pdf', pages: 1, missing: [], pdf: PDF };
    if (data.action === 'gifts') return { gifts: [{ ref: '900203', from: 'عميل', to: { name: 'هدية' }, texts: ['مبروك'], images: [] }], missing: [] };
    if (data.action === 'repack') return demoFulfillment(db, user, 'packing', { ...data, action: 'tick' }, save);
    if (data.action === 'handoff' && data.channel) {
      const m = db.members.find(x => x.name === 'رحاب') || db.members[0]; (db.tasks ||= []).push({ id: 'h' + Date.now(), brandId: b.id, module: 'sales', assignee: m.email, assigneeName: m.name, title: `🔴 عاجل: متابعة طلب — طلب #${data.ref}`, details: data.text, priority: 'high',
        ref: { kind: 'handoff', order: data.ref, what: 'support', channel: data.channel, label: `طلب #${data.ref}` }, handoff: { reason: 'متابعة طلب', text: data.text, phone: '', salla: null }, by: user?.email, byName: user?.name, done: false, at: ago(0) });
      save(); return { ok: true, assigneeName: m.name };
    }
    if (data.action === 'handoffBack') { for (const t of db.tasks || []) if (t.ref?.kind === 'handoff' && t.ref.order === data.ref && !t.done) Object.assign(t, { done: true, cancelled: true, doneAt: ago(0) }); save(); return { ok: true, n: 1 }; }
    if (data.action === 'handoff' && data.kind === 'teamTransfer') {
      const { HANDOFFS } = await import('../../functions/src/handoff.js'), m = db.members.find(x => x.name === data.teamBy), { label, todo } = HANDOFFS.teamTransfer;
      db.tasks.push({ id: 'h' + Date.now(), brandId: b.id, module: 'sales', assignee: m.email, assigneeName: m.name, title: `🔴 عاجل: ${label} — طلب #${data.ref} (${data.customer})`, details: data.text + '\n\n' + todo, priority: 'high',
        ref: { kind: 'handoff', order: data.ref, what: 'teamTransfer', label: `طلب #${data.ref}` }, handoff: { reason: label, text: data.text, phone: '', salla: 'https://salla.sa/' }, by: user?.email, byName: user?.name, done: false, at: ago(0) });
      save(); return { ok: true, assigneeName: m.name };
    }
    if (data.action === 'lines') return { lines: Object.fromEntries(PLAN.filter(p => (data.ids || []).includes(String(p.id))).map(p => [p.id, p.items.map((i, k) => ({ ...i, total: +(p.total / p.items.length).toFixed(2), image: k ? null : 'assets/icon-192.png' }))])) };
    if (['channelPlan', 'channelShip', 'aramexShip', 'addChannel'].includes(data.action)) return demoChannel(db, F, b.id, user, data, save);
    if (data.action === 'invoices') { // تجميعة المتجر: الفواتير من بيانات الطلب، والأول أصنافه كتير عشان نشوف الصفحتين
      const { wooInvoice } = await import('../../functions/src/woo-invoice.js');
      const { draftInvoice, stampInvoice, cleanInvoice, taxReady } = await import('../shared/invoice-model.js'), inv = cleanInvoice(b.invoice || {}), at = ago(0);
      const issue = x => { const d = draftInvoice(x, { ...inv, name: inv.name || b.name }); return d.kind === 'tax' ? stampInvoice(d, F.invoiceNo = (F.invoiceNo || 0) + 1, at, inv.prefix) : d; };
      return { missing: [], invoices: packs(F)[data.id].orders.filter(o => !o.invoice || (taxReady(inv) && o.invoiceKind === 'plain')).map((o, k) => issue(wooInvoice({ number: o.ref, date_created_gmt: '2026-12-29T10:00:00', date_paid_gmt: '2026-12-29T10:05:00', payment_method_title: 'بطاقة', total: '207.00', total_tax: '27.00', discount_total: '20.00', shipping_total: '25.00', tax_lines: [{ rate_percent: 15 }],
        shipping: { first_name: o.customer, city: o.city, address_1: 'شارع تجريبي', country: 'SA', phone: '0501112222' }, line_items: Array.from({ length: k ? 2 : 14 }, (_, n) => ({ name: 'منتج تجريبي ' + (n + 1), quantity: 1, subtotal: '87.50', subtotal_tax: '13.13' })) }, o))) };
    }
    if (data.action === 'setInvoice') { const o = packs(F)[data.id].orders.find(x => x.ref === data.ref), { taxReady } = await import('../shared/invoice-model.js'); o.invoice = ago(0); o.invoiceKind = data.made ? (taxReady(b.invoice) ? 'tax' : 'plain') : null; save(); return { ok: true, pages: 1, kind: o.invoiceKind }; }
    if (data.action === 'orderInvoice') return { pdf: Object.values(packs(F)).some(x => x.orders.some(o => String(o.ref) === data.ref && o.invoice)) ? PDF : null, name: `فاتورة ${data.ref}.pdf` };
    if (data.action === 'setLabel') { const o = packs(F)[data.id].orders.find(x => x.ref === data.ref); o.labelUrl = data.url; o.noLabel = false; save(); return { ok: true }; }
    if (data.action === 'collect') return { added: 0 };
    if (data.action === 'outside') return { orders: F.added ? [] : [{ ref: '900301', customer: 'عميل تجريبي ٨', city: 'الخبر', at: ago(200), origin: { source: 'لوحة المتجر', cs: { by: '', via: 'made' } } }] };
    if (data.action === 'addOutside') { F.added = true; packs(F).demo1.orders.push({ ref: '900301', customer: 'عميل تجريبي ٨', city: 'الخبر', items: [{ name: 'منتج تجريبي أ', qty: 1 }] }); save(); return { added: 1, id: 'demo1' }; }
    if (data.action === 'toPack') { packs(F)[data.id].pack = { status: 'new', at: ago(0), byName: user?.name, note: data.note || '', ticks: {} }; save(); return { ok: true, to: db.members.filter(m => m.brands?.[b.id]?.modules?.packing === 'packer').map(m => m.name) }; }
    if (data.action === 'receipt') { const c = document.createElement('canvas'); c.width = 600; c.height = 900; const x = c.getContext('2d'); x.fillStyle = '#eef3f8'; x.fillRect(0, 0, 600, 900); x.fillStyle = '#234'; x.font = '36px sans-serif'; x.textAlign = 'center'; x.fillText('إيصال تجريبي', 300, 440); return { data: c.toDataURL('image/webp').split(',')[1], type: 'image/webp' }; }
    if (data.action === 'pickup') return pickAct(F, user, data, save);
    if (data.action === 'payOk') { const k = `${data.channel}_${data.ref}`, o = db.orders.find(x => x.brandId === b.id && x.channel === data.channel && x.number === data.ref); F.payOk ||= {}; if (data.ok) F.payOk[k] = { kind: o?.checks?.cod ? 'cod' : 'bank', byName: user?.name || '' }; else delete F.payOk[k]; save(); return { ok: true }; }
    if (data.action === 'channelBoard') return { payOk: Object.fromEntries(Object.entries(F.payOk || {}).filter(([k]) => k.startsWith(data.channel + '_')).map(([k, v]) => [k.slice(data.channel.length + 1), v])), images: { DEMO: 'assets/icon-192.png' }, handoffs: Object.fromEntries((db.tasks || []).filter(t => t.ref?.kind === 'handoff' && t.ref.channel === data.channel && !t.cancelled).map(t => [t.ref.order, { status: t.done ? 'done' : 'open', kind: 'support', label: 'متابعة طلب', assigneeName: t.assigneeName, at: t.at, doneAt: t.doneAt || null, note: t.note || '' }])), notes: Object.fromEntries(Object.entries(F.notes).filter(([k]) => k.startsWith(data.channel + '_')).map(([k, v]) => [k.slice(data.channel.length + 1), v])) };
    if (data.action === 'ourName') { for (const o of db.orders) if (o.channel === data.channel) for (const i of Array.isArray(o.items) ? o.items : []) for (const r of data.rows) if ([i.productRef, i.sku, i.nameOrig, i.name].includes(r.key)) { if (r.our) i.our = r.our; else delete i.our; } save(); return { ok: true }; }
    if (data.action === 'itemName') { for (const o of db.orders) for (const i of Array.isArray(o.items) ? o.items : []) if (i.nameOrig === data.orig) i.name = data.name || i.nameOrig; save(); return { ok: true }; }
    if (data.action === 'note') { if (data.channel) data = { ...data, ref: `${data.channel}_${data.ref}` }; if (data.text) F.notes[data.ref] = { text: data.text, hold: !!data.hold, byName: user?.name || '', at: new Date().toISOString() }; else delete F.notes[data.ref]; save(); return { ok: true }; }
    throw new Error('مش متاح في الوضع التجريبي.');
  }
  if (name === 'factory') { const [{ packView }, S] = await Promise.all([import('../../functions/src/pack-view.js'), import('../../functions/src/stock-model.js')]), PR = db.m?.[data.brandId]?.products || {}; return demoFactory(F, user, data, save, (bid, ref) => (bid ? { ...packView(bid, packs(F)[bid]).orders.find(o => o.ref === ref), channel: packs(F)[bid].channel } : picksOf(F).find(o => o.ref === ref)), () => S.deskRows({ brand: b, settings: PR.config?.settings || {}, items: Object.entries(PR.items || {}).map(([id, x]) => ({ id, ...x })), remotes: Object.values(PR.remote || {}), tree: PR.config?.cats_salla?.list || [] })); }
  if (name === 'packing') {
    const P = packs(F), x = P[data.id];
    if (data.action === 'pickup') return pickAct(F, user, data, save);
    if (data.action === 'pickupImages') return { images: Object.fromEntries(picksOf(F).map(o => [o.ref, [['assets/icon-192.png']]])) };
    if (data.action === 'pickupInvoice') return { name: 'فاتورة.pdf', pdf: PDF, missing: [] };
    if (data.action === 'count') return { pickups: picksOf(F).filter(o => o.open).length, open: 0, orders: 0, fresh: 0 };
    if (data.action === 'list') { const { packView } = await import('../../functions/src/pack-view.js'); return { factory: facInfo(db, b, F), pickups: withFactory(await pickViews(F), F), bundles: Object.values(P).filter(y => y.pack).map(y => packView(y.id, y)).map(y => ({ ...y, orders: withFactory(y.orders, F, y.id) })) }; }
    if (data.action === 'shipped') { const { packView } = await import('../../functions/src/pack-view.js'); return { days: 90, bundles: Object.values(P).filter(y => y.pack && (y.pack.status === 'done' || Object.keys(y.pack.ticks).length)).map(y => packView(y.id, y)) }; }
    if (data.action === 'images') return { images: Object.fromEntries(x.orders.map(o => [o.ref, o.items.map((_, k) => k ? [] : ['assets/icon-192.png'])])) };
    if (data.action === 'tick') { if (data.on) x.pack.ticks[data.ref] = ago(0); else { if (x.pack.status === 'done') x.orders.forEach(o => { x.pack.ticks[o.ref] ||= x.pack.doneAt; }); delete x.pack.ticks[data.ref]; x.pack.status = 'new'; }
      const all = !!data.on && x.orders.every(o => x.pack.ticks[o.ref]); if (all) Object.assign(x.pack, { status: 'done', doneAt: ago(0), doneBy: user?.name }); save(); return { ok: true, done: all }; }
    else if (data.action === 'done') Object.assign(x.pack, { status: 'done', doneAt: ago(0), doneBy: user?.name });
    else return data.action === 'gifts' ? { gifts: [{ ref: '900203', texts: ['مبروك'], images: [] }] } : { name: 'ملف.pdf', pdf: PDF, missing: [] };
    save(); return { ok: true };
  }
  if (name === 'fulfillmentConnect') {
    if (data.action === 'save') { for (const k of Object.keys(data.fields || {})) F.saved[k] = true; }
    else if (data.action === 'forwardOff') F.saved.forwardUrl = false;
    else if (data.action === 'legacy') mod.legacyBoard = !!data.on;
    save();
    return { hookUrl: `https://example.com/hooks/salla/${data.brandId}`, salla: true, token: { owner: 'shared', auto: false, expires: new Date(Date.now() + 11 * 864e5).toISOString() }, app: !!F.saved.clientId, webhookSecret: !!F.saved.webhookSecret,
      forward: !!F.saved.forwardUrl, okAt: ago(3), hookAt: null, failSince: null, error: null, board: { linked, on: mod.legacyBoard !== false, openBundles: linked ? ['تجميعة-12'] : [] }, moved: 0 };
  }
  throw new Error('اللوحة القديمة مش متاحة في الوضع التجريبي.');
}
