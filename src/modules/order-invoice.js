// فاتورة طلب متجر البراند نفسه (ووكومرس): المتجر مابيطلعش PDF، فبنرسمها هنا من بيانات الطلب في المتجر بشكل فاتورة سلة،
// وبتتحفظ على الطلب في التجميعة زي أي فاتورة مرفوعة، فبتوصل للمجهز والواتساب من غير حاجة خاصة.
// رقمها رقم الطلب. دي مش فاتورة الزكاة الإلكترونية: لو البراند بيطلعها من نظام تاني، بترتفع مكانها من «بدّل الفاتورة».
import { h } from '../core/ui.js';
import { loadImg, wrap } from './fulfillment-files.js';

const money = v => Number(v || 0).toFixed(2);
// كل فاتورة بتترسم على صفحة A4 (الكانفاس بيكتب العربي صح) وبتتحط JPEG في ملف PDF
// باركود Code128-B لرقم الطلب (زي فاتورة المتجر)
const C128 = [1740, 1644, 1638, 1176, 1164, 1100, 1224, 1220, 1124, 1608, 1604, 1572, 1436, 1244, 1230, 1484, 1260, 1254, 1650, 1628, 1614, 1764, 1652, 1902, 1868, 1836, 1830, 1892, 1844, 1842, 1752, 1734, 1590, 1304, 1112, 1094, 1416, 1128, 1122, 1672, 1576, 1570, 1464, 1422, 1134, 1496, 1478, 1142, 1910, 1678, 1582, 1768, 1762, 1774, 1880, 1862, 1814, 1896, 1890, 1818, 1914, 1602, 1930, 1328, 1292, 1200, 1158, 1068, 1062, 1424, 1412, 1232, 1218, 1076, 1074, 1554, 1616, 1978, 1556, 1146, 1340, 1212, 1182, 1508, 1268, 1266, 1956, 1940, 1938, 1758, 1782, 1974, 1400, 1310, 1118, 1512, 1506, 1960, 1954, 1502, 1518, 1886, 1966, 1668, 1680, 1692];
function code128(text) {
  const v = [...String(text)].map(ch => ch.charCodeAt(0) - 32).filter(n => n >= 0 && n < 95);
  const sum = v.reduce((a, n, k) => a + n * (k + 1), 104) % 103;
  return [104, ...v, sum].map(n => C128[n].toString(2)).join('') + '1100011101011';
}
// خط شبه خط فواتير المتجر (بيتحمّل مرة واحدة من خطوط جوجل، ولو ماتحمّلش بنكمّل بخط الجهاز)
let fontReady = null;
const FONT = '"IBM Plex Sans Arabic", Tahoma, sans-serif';
function loadFont() {
  if (!fontReady) fontReady = (async () => {
    if (!document.querySelector('link[data-inv-font]')) document.head.append(h('link', { rel: 'stylesheet', 'data-inv-font': '1', href: 'https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;700&display=swap' }));
    await Promise.race([Promise.all(['400 20px', '700 20px'].map(w => document.fonts.load(`${w} "IBM Plex Sans Arabic"`, 'فاتورة'))), new Promise(r => setTimeout(r, 4000))]).catch(() => {});
  })();
  return fontReady;
}
const enDate = d => { if (!d) return ''; const t = new Date(String(d).replace(' ', 'T') + (/[zZ+]/.test(String(d).slice(10)) ? '' : '+03:00'));
  if (isNaN(t)) return String(d);
  const o = { timeZone: 'Asia/Riyadh' };
  return `${t.toLocaleDateString('en-GB', { ...o, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(',', '')} | ${t.toLocaleTimeString('en-US', { ...o, hour: '2-digit', minute: '2-digit' })}`; };
// صفحة الفاتورة بنفس ترتيب فاتورة المتجر الأصلية (A4): اللوجو و«فاتورة»، الراس، مصدرة من/إلى، الدفع/الشحن، المنتجات، المجاميع، التواصل
async function invoicePage(i, seller, items, page, pages) {
  await loadFont();
  const W = 1240, H = 1754, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.direction = 'rtl';
  const F = (sz, b) => `${b ? '700 ' : '400 '}${sz}px ${FONT}`;
  const T = (t, xx, yy, sz, o = {}) => { x.font = F(sz, o.b); x.fillStyle = o.c || '#222'; x.textAlign = o.a || 'right'; x.direction = o.ltr ? 'ltr' : 'rtl'; x.fillText(String(t ?? ''), xx, yy); return x.measureText(String(t ?? '')).width; };
  const line = (y, x1 = 89, x2 = 1152, col = '#e6e6e6', hh = 1) => { x.fillStyle = col; x.fillRect(x1, y, x2 - x1, hh); };
  const RR = 1136, { name, vat } = seller, compact = i.items.length > 6, last = page === pages, SAR = v => `${i.currency || 'SAR'} ` + money(v);
  x.fillStyle = '#efefef'; x.fillRect(0, 0, W, 22);
  // اللوجو و«فاتورة»
  if (seller.logo) { const im = await loadImg(seller.logo); if (im) { const s2 = Math.min(48 / im.width, 48 / im.height); x.drawImage(im, W / 2 - im.width * s2 / 2, 62, im.width * s2, im.height * s2); } }
  T('فاتورة', W / 2, 165, 34, { a: 'center' });
  line(200);
  // الراس: يمين نوع الفاتورة ورقمها، شمال التواريخ والباركود
  T(`فاتورة  #${i.number}${pages > 1 ? `  (${page} من ${pages})` : ''}`, RR, 252, 29, { b: 1 });
  T(`رقم الطلب : ${i.ref}`, RR, 290, 21, { b: 1 });
  if (vat) T(`الرقم الضريبي : ${vat}`, RR, 322, 21, { b: 1 });
  const dl = (lab, d, y) => { const w = T(lab, 430, y, 17, { c: '#555' }); T(enDate(d), 430 - w - 6, y, 17, { c: '#333', ltr: 1, a: 'right' }); };
  dl('تاريخ الطلب: |', i.orderDate || i.issuedAt, 244);
  dl('تاريخ الفاتورة :', i.issuedAt, 278);
  const bars = code128(i.ref), bw = 2.2; x.fillStyle = '#000';
  for (let k = 0; k < bars.length; k++) if (bars[k] === '1') x.fillRect(123 + k * bw, 300, bw, 40);
  T(i.ref, 123 + bars.length * bw / 2, 358, 13, { a: 'center', ltr: 1, c: '#000' });
  line(389);
  // مصدرة من / مصدرة إلى
  const head = (t, xr, y) => { const w = T(t, xr, y, 21, { b: 1 }); x.fillStyle = '#222'; x.fillRect(xr - w, y + 5, w, 2); };
  head('مصدرة من :', RR, 422); head('مصدرة إلى :', 604, 422);
  const from = [name, seller.country, seller.city, seller.address, seller.email, seller.phone].filter(Boolean);
  const isL = t => /^[+\d\sA-Za-z@._/-]+$/.test(t);
  from.forEach((t, k) => T(t, RR, 458 + k * 34, 19, { b: 1, c: '#333', ltr: isL(t) }));
  const cu = i.customer || {}, to = [cu.name, cu.country, cu.city, ...(cu.address ? (x.font = F(19, 1), wrap(x, cu.address, 480).slice(0, 3)) : []), cu.phone, cu.email].filter(Boolean);
  to.forEach((t, k) => T(t, 604, 458 + k * 34, 19, { b: 1, c: '#333', ltr: isL(t) }));
  let y = 458 + Math.max(from.length, to.length) * 34 + 8;
  line(y, 105, RR); y += 36;
  // تفاصيل الدفع / الشحن
  head('تفاصيل الدفع :', RR, y); head('تفاصيل الشحن :', 604, y); y += 36;
  const row = (lab, val, xr, xv, yy) => { T(lab, xr, yy, 19, { b: 1, c: '#333' }); T(val, xv, yy, 19, { b: 1, c: '#333' }); };
  row('المبلغ:', SAR(i.paid ?? i.total), RR, 887, y); row('بواسطة:', i.ship?.courier || '', 604, 355, y); y += 34;
  row('طريقة الدفع:', i.payment || '', RR, 887, y); row('رقم الشحنة:', i.ship?.tracking || '', 604, 355, y); y += 30;
  line(y, 105, RR); y += 34;
  // المنتجات
  x.fillStyle = '#f5f5f5'; x.fillRect(89, y, 1063, 48);
  T('المنتج', 1135, y + 32, 20, { b: 1 }); T('الكمية', 701, y + 32, 20, { b: 1 }); T('السعر', 587, y + 32, 20, { b: 1 }); T('المجموع', 105, y + 32, 20, { b: 1, a: 'left' });
  y += 62;
  for (const it of items) {
    if (compact) { // طلب فيه أصناف كتير: سطر لكل صنف من غير صورة، والباقي في صفحة تانية
      x.font = F(18, 1); const nl = wrap(x, it.name || '', 400).slice(0, 2);
      nl.forEach((l, k) => T(l, 1135, y + 20 + k * 24, 18, { b: 1 }));
      T(it.qty, 701, y + 20, 18, { b: 1 }); T(SAR(it.price), 587, y + 20, 18, { b: 1 }); T(SAR(it.total), 105, y + 20, 18, { b: 1, a: 'left', ltr: 1 });
      y += 58; line(y - 12); continue;
    }
    x.strokeStyle = '#e3e3e3'; x.lineWidth = 2; x.beginPath(); x.roundRect?.(1011, y, 108, 108, 8); x.stroke();
    if (it.img) { const im = await loadImg(it.img); if (im) { const s2 = Math.min(96 / im.width, 96 / im.height); x.drawImage(im, 1065 - im.width * s2 / 2, y + 54 - im.height * s2 / 2, im.width * s2, im.height * s2); } }
    x.font = F(21, 1); const nl = wrap(x, it.name || '', 270).slice(0, 3);
    nl.forEach((l, k) => T(l, 978, y + 22 + k * 28, 21, { b: 1 }));
    T(it.qty, 701, y + 22, 21, { b: 1 });
    T(SAR(it.price), 587, y + 22, 21, { b: 1 });
    if (it.tax != null) T(`الضريبة (${it.taxPct ?? 15}%) : ${SAR(it.tax)}`, 587, y + 54, 18, { c: '#555' });
    if (it.withTax != null) T(`السعر شامل الضريبة : SAR ${Number(it.withTax).toString()}`, 587, y + 85, 18, { c: '#555' });
    T(SAR(it.total ?? it.price), 105, y + 22, 21, { b: 1, a: 'left', ltr: 1 });
    y += Math.max(126, nl.length * 28 + 30);
  }
  x.fillStyle = '#e8e8e8'; x.fillRect(89, y, 1063, 7); y += 7;
  if (last) {
  // المجاميع (صفوف بالتبادل أبيض/رمادي)
  const tot = [['الإجمالي الفرعي (غير شامل الضريبة)', SAR(i.subTotal)], ['تكلفة الشحن', SAR(i.shipping) + ' +'], ...(Number(i.fees) ? [['رسوم إضافية', SAR(i.fees)]] : []), ...(Number(i.discount) ? [['الخصم', SAR(i.discount) + ' -']] : []), ...(Number(i.tax) ? [[`الضريبة (${i.taxPct}%)`, SAR(i.tax) + ' +']] : []), ['إجمالي الطلب', SAR(i.total)]];
  tot.forEach(([k, v], n) => { if (n % 2) { x.fillStyle = '#f5f5f5'; x.fillRect(89, y, 1063, 53); } T(k, 1135, y + 34, 19, { b: 1 }); T(v, 105, y + 36, 24, { b: 1, a: 'left', ltr: 1 }); y += 53; });
  y += 40;
  // بيانات التواصل
  T('بيانات التواصل', 406, y, 21, { b: 1 }); y += 36;
  [name, seller.phone, seller.email].filter(Boolean).forEach(t => { T(t, 406, y, 19, { b: 1, c: '#333', ltr: isL(t) }); y += 34; });
  }
  // الشريط اللي تحت
  const fy = Math.max(y + 40, 1500); x.fillStyle = '#efefef'; x.fillRect(0, fy, W, 32);
  T('شكراً لشرائك من المتجر . نتمنى لك يوماً رائعاً !', W / 2, fy + 23, 18, { a: 'center', c: '#444' });
  return new Promise(ok => c.toBlob(b => b.arrayBuffer().then(a => ok({ jpg: new Uint8Array(a), w: W, h: H })), 'image/jpeg', 0.9));
}
function jpegsToPdf(pages) {
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const push = d => { const u = typeof d === 'string' ? enc.encode(d) : d; parts.push(u); len += u.length; };
  const obj = (n, body) => { offs[n] = len; push(`${n} 0 obj\n`); body.forEach(push); push('\nendobj\n'); };
  push('%PDF-1.4\n');
  const n = pages.length, kids = pages.map((_, k) => `${3 + k * 3} 0 R`).join(' ');
  obj(1, ['<< /Type /Catalog /Pages 2 0 R >>']);
  obj(2, [`<< /Type /Pages /Count ${n} /Kids [${kids}] >>`]);
  pages.forEach((p, k) => {
    const pg = 3 + k * 3, im = pg + 1, ct = pg + 2, cs = `q 595 0 0 842 0 0 cm /Im0 Do Q`;
    obj(pg, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`]);
    obj(im, [`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpg.length} >>\nstream\n`, p.jpg, '\nendstream']);
    obj(ct, [`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`]);
  });
  const xref = len, total = 3 + n * 3;
  push(`xref\n0 ${total}\n0000000000 65535 f \n` + Array.from({ length: total - 1 }, (_, k) => String(offs[k + 1]).padStart(10, '0') + ' 00000 n \n').join(''));
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}

// صفحات الفاتورة: 6 أصناف بالصور، والأكتر سطور من غير صور
export const invoiceParts = items => { const n = items.length > 6 ? 12 : 6, out = []; for (let k = 0; k < items.length; k += n) out.push(items.slice(k, k + n)); return out.length ? out : [[]]; };
export async function orderInvoicePdf(i, seller) {
  const parts = invoiceParts(i.items), pages = [];
  for (const [k, items] of parts.entries()) pages.push(await invoicePage(i, seller, items, k + 1, parts.length));
  const u = new Uint8Array(await jpegsToPdf(pages).arrayBuffer()); let bin = '';
  for (let k = 0; k < u.length; k += 32768) bin += String.fromCharCode(...u.subarray(k, k + 32768));
  return btoa(bin);
}
