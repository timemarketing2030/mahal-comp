// ملف فاتورة المنصة بيبقى فيه نفس الفاتورة مرتين (إنجليزي وعربي)، وكل نسخة كذا صفحة. قاعدة invoicePages بتحدد اللي يتطبع:
// one = النسخة العربي وكل صفحتين على ورقة A4 واحدة، ar = النسخة العربي بحجمها الكامل، all = الملف زي ما هو.
// لو علامة النسخة مالقيناهاش في الملف، صفحاته كلها بتفضل: مابنحذفش صفحة مش متأكدين منها.
import { PDFName, PDFRawStream, PDFDict, PDFArray, decodePDFRawStream } from 'pdf-lib';

const MARK = /\((English|Arabic) version of/;
const A4 = [841.89, 595.28];

function pageText(page) {
  const cx = page.node.context, out = [];
  const add = s => { if (s instanceof PDFRawStream) try { out.push(Buffer.from(decodePDFRawStream(s).decode()).toString('latin1')); } catch { /* ضغط مش مدعوم */ } };
  const c = page.node.Contents();
  if (c instanceof PDFArray) c.asArray().forEach(r => add(cx.lookup(r))); else add(c);
  const xo = page.node.Resources()?.lookup(PDFName.of('XObject'));
  if (xo instanceof PDFDict) for (const [, ref] of xo.entries()) { const s = cx.lookup(ref); if (s?.dict?.lookup(PDFName.of('Subtype')) === PDFName.of('Form')) add(s); }
  return out.join('\n');
}

// أرقام الصفحات اللي تتطبع: العربي لو موجود، وإلا النسخة الوحيدة اللي في الملف
export function keepPages(src) {
  let lang = '';
  const langs = src.getPages().map(p => (lang = MARK.exec(pageText(p))?.[1] || lang)), all = langs.map((_, i) => i);
  return langs[0] && langs.includes('Arabic') ? all.filter(i => langs[i] === 'Arabic') : all;
}

export async function addInvoice(out, src, mode = 'all') {
  const idx = mode === 'all' ? src.getPageIndices() : keepPages(src);
  if (mode !== 'one' || idx.length < 2) { for (const p of await out.copyPages(src, idx)) out.addPage(p); return; }
  const pages = await out.embedPages(idx.map(i => src.getPage(i))), half = A4[0] / 2;
  for (let i = 0; i < pages.length; i += 2) {
    const sheet = out.addPage(A4);
    // عربي: أول صفحة على اليمين
    pages.slice(i, i + 2).forEach((p, k) => {
      const s = Math.min(half / p.width, A4[1] / p.height);
      sheet.drawPage(p, { x: (k ? 0 : half) + (half - p.width * s) / 2, y: (A4[1] - p.height * s) / 2, xScale: s, yScale: s });
    });
  }
}
