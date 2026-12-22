// تجهيز الطلبات في الوضع التجريبي: طلبات وهمية بكل الحالات، والملاحظات وقفل اللوحة بتتحفظ محليًا.
const ago = m => new Date(Date.now() - m * 60e3).toISOString();
const PLAN = [
  { ref: '900101', id: 1, customer: 'عميل تجريبي ١', city: 'الرياض', courier: 'سحاب', total: 260, pay: 'mada', statusName: 'بإنتظار المراجعة', at: ago(50), items: [{ name: 'منتج تجريبي أ', qty: 2 }], flags: '' },
  { ref: '900102', id: 2, customer: 'عميل تجريبي ٢', city: 'جدة', courier: 'أرامكس', convert: true, convertTo: 'سحاب', total: 96, pay: 'apple_pay', statusName: 'قيد التنفيذ', at: ago(300), items: [{ name: 'منتج تجريبي ب', qty: 1 }], flags: '' },
  { ref: '900103', id: 3, customer: 'عميل تجريبي ٣', city: 'الدمام', courier: 'سحاب', total: 540, pay: 'bank', statusName: 'بإنتظار المراجعة', at: ago(1700), skip: true, ok: false, msg: 'تحويل بنكي — مستني تأكيد المالك إن الفلوس وصلت', items: [{ name: 'منتج تجريبي ج', qty: 1 }], flags: '' },
  { ref: '900104', id: 4, customer: 'عميل تجريبي ٤', city: 'الرياض', courier: '', total: 120, pay: 'mada', statusName: 'بإنتظار المراجعة', at: ago(90), skip: true, ok: false, msg: 'استلام من الفرع — مالوش بوليصة', items: [{ name: 'منتج تجريبي أ', qty: 1 }], flags: 'استلام من الفرع' },
];
export async function demoFulfillment(db, user, name, data, save) {
  const F = ((db.ff ||= {})[data.brandId] ||= { notes: {}, saved: {} }), b = db.brands.find(x => x.id === data.brandId);
  const mod = ((b.modules ||= {}).fulfillment ||= {}), on = mod.legacyBoard !== false, linked = !!mod.legacyUrl;
  if (name === 'sallaIssue') {
    if (data.dryRun === false) throw new Error('الإصدار مش متاح في الوضع التجريبي.');
    const want = Array.isArray(data.refs) ? new Set(data.refs.map(String)) : null;
    return { dryRun: true, board: { linked, on }, health: { okAt: ago(3), hookAt: null, failSince: null, error: null, expires: new Date(Date.now() + 3.5 * 864e5).toISOString() },
      plan: PLAN.filter(p => !want || want.has(p.ref)).map(p => { const note = F.notes[p.ref] || null; return { ...p, note, ...(note?.hold ? { skip: true, ok: false, msg: `موقوف من المنصة: ${note.text} — ${note.byName}` } : {}) }; }) };
  }
  if (name === 'bundles') {
    if (data.action === 'list') return { bundles: [] };
    if (data.action === 'note') { if (data.text) F.notes[data.ref] = { text: data.text, hold: !!data.hold, byName: user?.name || '', at: new Date().toISOString() }; else delete F.notes[data.ref]; save(); return { ok: true }; }
    throw new Error('مش متاح في الوضع التجريبي.');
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
