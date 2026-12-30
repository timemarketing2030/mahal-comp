// حفظ فواتير متجر البراند: الرقم المسلسل ونسخة ثابتة من الفاتورة الضريبية (مابتتغيرش بعد ما تطلع)، وشكل الفاتورة اللي البراند رافعه.
// كله للسيرفر بس (القواعد مافيهاش سماح للمجموعتين دول).
import { PDFDocument } from 'pdf-lib';
import { cleanInvoice, invoiceErrors, taxReady, draftInvoice, stampInvoice } from './invoice-model.js';

const PART = 900 * 1024, A4 = [595, 842], MAX = 3 * 1024 * 1024;
const key = (ch, ref) => `${ch}_${String(ref).replace(/\//g, '_')}`;
const kindOf = b => b.subarray(0, 5).toString() === '%PDF-' ? 'pdf' : b.subarray(0, 4).toString('hex') === '89504e47' ? 'png' : b.subarray(0, 3).toString('hex') === 'ffd8ff' ? 'jpg' : null;

export async function saveParts(d, buf, meta) {
  const v = String(Date.now()), n = Math.ceil(buf.length / PART);
  for (let k = 0; k < n; k++) await d.collection('parts').doc(`${v}_${k}`).set({ data: buf.subarray(k * PART, (k + 1) * PART) });
  await d.set({ v, n, ...meta });
}
export async function loadParts(d, m) {
  const ps = await Promise.all(Array.from({ length: m.n }, (_, k) => d.collection('parts').doc(`${m.v}_${k}`).get()));
  return Buffer.concat(ps.map(p => Buffer.from(p.data().data)));
}

// رقم الفاتورة بيتحجز مرة واحدة للطلب، والإعادة بترجّع نفس النسخة
export async function issueInvoice(db, WS, brandId, inv, i, by, now = new Date()) {
  const draft = draftInvoice(i, inv);
  if (draft.kind !== 'tax') return draft;
  const base = `${WS}/brands/${brandId}/taxInvoices`, ref = db.doc(`${base}/${key('woocommerce', i.ref)}`), cnt = db.doc(`${base}/_counter`);
  return db.runTransaction(async tx => {
    const [old, c] = [await tx.get(ref), await tx.get(cnt)];
    if (old.exists) return { ...old.data().invoice, ship: i.ship };
    const n = (c.data()?.n || 0) + 1, clean = { ...draft, items: draft.items.map(({ img, ...x }) => x) }, invoice = stampInvoice(clean, n, now.toISOString(), inv.prefix);
    tx.set(cnt, { n }); tx.set(ref, { n, invoice, by: by || null, at: now.toISOString() });
    return invoice;
  });
}
export const issuedInvoice = async (db, WS, brandId, channel, ref) => (await db.doc(`${WS}/brands/${brandId}/taxInvoices/${key(channel, ref)}`).get()).data()?.invoice || null;

// ===== شكل البراند (ورقته الرسمية) =====
const tplDoc = (db, WS, brandId) => db.doc(`${WS}/brands/${brandId}/taxInvoices/_template`);
export async function loadTemplate(db, WS, brandId) {
  const d = tplDoc(db, WS, brandId), m = (await d.get()).data();
  return m ? { type: m.type, buf: await loadParts(d, m) } : null;
}
// الكلام (صور PNG شفافة من الشاشة) على ورقة البراند، جوه المساحة اللي حددها
export async function composeInvoice(pages, tpl, { top = 18, bottom = 8 } = {}) {
  if (!Array.isArray(pages) || !pages.length || pages.length > 30) throw new Error('صفحات الفاتورة ناقصة');
  const out = await PDFDocument.create();
  const src = tpl.type === 'pdf' ? await PDFDocument.load(tpl.buf, { ignoreEncryption: true }) : null;
  const bg = src ? await out.embedPage(src.getPage(0)) : await (tpl.type === 'png' ? out.embedPng(tpl.buf) : out.embedJpg(tpl.buf));
  for (const p of pages) {
    const page = out.addPage(A4), im = await out.embedPng(Buffer.from(String(p), 'base64'));
    if (src) page.drawPage(bg, { x: 0, y: 0, width: A4[0], height: A4[1] }); else page.drawImage(bg, { x: 0, y: 0, width: A4[0], height: A4[1] });
    const room = A4[1] * (100 - top - bottom) / 100, s = Math.min(A4[0] / im.width, room / im.height), w = im.width * s, h = im.height * s;
    page.drawImage(im, { x: (A4[0] - w) / 2, y: A4[1] * (100 - top) / 100 - h, width: w, height: h });
  }
  return Buffer.from(await out.save());
}

// أفعال «إدارة البراند ← الفاتورة» (جوه brandSetup: مالك البراند أو مدير النظام)
export function invoiceSetup({ db, WS, HttpsError, log }) {
  const bad = m => { throw new HttpsError('invalid-argument', m); };
  return {
    invoiceSave: async (brandId, d, by) => {
      const ref = db.doc(`${WS}/brands/${brandId}`), old = (await ref.get()).data()?.invoice || {}, inv = cleanInvoice(d.invoice || {}), err = invoiceErrors(inv);
      if (err.length) bad(err.join('، '));
      const invoice = { ...inv, ...(old.template ? { template: old.template } : {}) };
      await ref.update({ invoice }); await log(`بيانات الفاتورة: ${inv.name || 'من غير اسم'}${taxReady(inv) ? ` (${inv.vat})` : ''}`, brandId, by);
      return { ok: true, invoice };
    },
    invoiceTemplate: async (brandId, d, by) => {
      const ref = db.doc(`${WS}/brands/${brandId}`), t = tplDoc(db, WS, brandId);
      if (d.remove === true) { await ref.update({ 'invoice.template': null }); await log('شال شكل الفاتورة المرفوع', brandId, by); return { ok: true, template: null }; }
      if (d.restore === true) { const m = (await t.get()).data(); if (!m) bad('مفيش شكل محفوظ'); const template = { name: m.name, type: m.type, at: m.at }; await ref.update({ 'invoice.template': template }); return { ok: true, template }; }
      const buf = Buffer.from(String(d.file || ''), 'base64'), type = kindOf(buf);
      if (!type) bad('ارفع ملف PDF أو صورة PNG أو JPG');
      if (buf.length > MAX) bad('الملف كبير (الحد 3 ميجا)');
      const template = { name: String(d.name || 'شكل الفاتورة').slice(0, 80), type, at: new Date().toISOString() };
      const px = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64').toString('base64');
      try { await composeInvoice([px], { type, buf }); } catch { bad('الملف ماتقراش. جرّب تحفظه PDF أو صورة من جديد.'); }
      await saveParts(t, buf, template); await ref.update({ 'invoice.template': template });
      await log(`رفع شكل الفاتورة: ${template.name}`, brandId, by);
      return { ok: true, template };
    },
    invoicePreview: async (brandId, d) => {
      const tpl = await loadTemplate(db, WS, brandId); if (!tpl) bad('مفيش شكل مرفوع');
      return { pdf: (await composeInvoice(d.pages, tpl, cleanInvoice(d.invoice || {}))).toString('base64') };
    },
  };
}
