// ملفات التجميعة في المتصفح (مشتركة بين «تجهيز الطلبات» و«تجهيز المحل»)
import { curSign } from '../core/currency.js';
import { optsText } from './order-items.js';
export const toFile = (b64, name, type) => { const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new File([u8], name, { type }); };
export const saveFiles = fs => fs.forEach(f => { const url = URL.createObjectURL(f), l = document.createElement('a'); l.href = url; l.download = f.name; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); });
// ملف الإهداءات: صورة لكل طلب إهداء باسم رقمه
export const loadImg = src => new Promise(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
export function wrap(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split(/\n+/)) { let line = '';
    for (const w of para.split(/\s+/)) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
    if (line) out.push(line); }
  return out;
}
// كارت الاستلام من الفرع: بيتبعت مع التجميعة بدل البوليصة
export const pickupPay = o => (o.paid ? '✅ مدفوع' : `💵 غير مدفوع — حصّل ${o.due} ${curSign()}`);
export const pickupCard = o => giftCard({ ref: o.ref, title: '🏬 استلام من الفرع — ', file: `استلام ${o.ref}`, from: o.customer, city: o.city, images: [],
  texts: [pickupPay(o), ...(Array.isArray(o.items) ? o.items.map(i => (typeof i === 'string' ? i : `${i.name} × ${i.qty || 1}${i.opts?.length ? ` (${optsText(i)})` : ''}`)) : [])] });
export async function giftCard(g) {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.direction = 'rtl'; x.textAlign = 'right'; x.fillStyle = '#222';
  let y = 90; const R0 = W - 70;
  x.font = 'bold 52px Tahoma, sans-serif'; x.fillText((g.title || '🎁 إهداء — طلب ') + g.ref, R0, y); y += 70;
  x.font = '36px Tahoma, sans-serif'; x.fillStyle = '#555';
  if (g.to?.name || g.to?.phone) { x.fillText('إلى: ' + [g.to.name, g.to.phone].filter(Boolean).join(' · '), R0, y); y += 52; }
  if (g.from) { x.fillText('من: ' + g.from + (g.city ? ' · ' + g.city : ''), R0, y); y += 52; }
  x.fillStyle = '#ddd'; x.fillRect(70, y, W - 140, 3); y += 60; x.fillStyle = '#222';
  x.font = '44px Tahoma, sans-serif';
  const lines = g.texts.length ? g.texts.flatMap(t => wrap(x, t, W - 140)) : ['(مالقيتش نص الإهداء في الطلب — راجع صفحة الطلب)'];
  for (const l of lines.slice(0, 14)) { x.fillText(l, R0, y); y += 62; }
  for (const src of g.images) { const im = await loadImg(src); if (!im) continue;
    const room = H - y - 40; if (room < 150) break; const sc = Math.min((W - 140) / im.width, room / im.height, 1);
    const w = im.width * sc, h = im.height * sc; x.drawImage(im, (W - w) / 2, y + 10, w, h); y += h + 30; }
  const blob = await new Promise(ok => c.toBlob(ok, 'image/png'));
  return new File([blob], (g.file || g.ref) + '.png', { type: 'image/png' });
}
