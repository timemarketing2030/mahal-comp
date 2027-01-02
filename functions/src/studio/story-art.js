// رسم صورة الستوري 1080×1920 من القالب. نفس الرسم للمعاينة وللنشر، فاللي الفريق شافه هو اللي بينزل.
// الكلام بيترسم بخط عربي متسجّل معانا (fonts/، رخصة OFL) عشان السيرفر مافيهوش خطوط عربي. المسافة فوق وتحت فاضية لأزرار التطبيق.
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';

export const W = 1080, H = 1920;
const TOP = 250, BOTTOM = 1560, PAD = 90, font = w => fileURLToPath(new URL(`./fonts/IBMPlexSansArabic-${w}.ttf`, import.meta.url));
const FONTS = { Bold: font('Bold'), Medium: font('Medium') };
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const rgb = h => { const n = parseInt(/^#[0-9a-f]{6}$/i.test(h || '') ? h.slice(1) : '2b2f36', 16); return [n >> 16, n >> 8 & 255, n & 255]; };
const hex = v => '#' + v.map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, k) => hex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * k));
const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
// لون البراند بيتغمّق أو يتفتّح لحد ما الكلام يتقري عليه
const until = (c, to, bg, min) => { for (let k = 0; k <= 1; k += .1) if (contrast(mix(c, to, k), bg) >= min) return mix(c, to, k); return to; };

export function palette(primary, accent, look) {
  if (look === 'light') { const bg = mix(primary, '#ffffff', .93), ink = until(primary, '#000000', bg, 7); return { bg, bg2: mix(accent, '#ffffff', .78), ink, soft: mix(ink, bg, .25), card: '#ffffff', cardInk: ink, badge: ink, badgeInk: '#ffffff', line: mix(accent, '#ffffff', .35) }; }
  const bg = until(mix(primary, '#000000', .25), '#000000', '#ffffff', 9), hi = until(accent, '#ffffff', bg, 5);
  return { bg, bg2: mix(bg, '#000000', .45), ink: '#ffffff', soft: hi, card: '#ffffff', cardInk: until(primary, '#000000', '#ffffff', 7), badge: hi, badgeInk: contrast(hi, '#16130f') > 4.5 ? '#16130f' : '#ffffff', line: hi };
}
// كلام بيتقاس لوحده: أكبر حجم يدخل في المساحة. بيرجّع { input, width, height }
async function text(s, { w, h, size, min = 30, color, weight = 'Bold', align = 'center' }) {
  let r;
  for (let px = size; ; px -= 4) {
    r = await sharp({ text: { text: `<span foreground="${color}">${esc(s)}</span>`, font: `IBM Plex Sans Arabic ${weight} ${px}`, fontfile: FONTS[weight], width: w, align, rgba: true, dpi: 72, wrap: 'word' } }).png().toBuffer({ resolveWithObject: true });
    if (r.info.height <= h && r.info.width <= w || px <= min) break;
  }
  // كلمة أطول من العرض أو كلام زيادة: بيتصغّر بدل ما يتقص
  if (r.info.width > w || r.info.height > h) r = await sharp(r.data).resize({ width: w, height: h, fit: 'inside' }).png().toBuffer({ resolveWithObject: true });
  return { input: r.data, width: r.info.width, height: r.info.height };
}
const box = (x, y, w, h, r, fill, more = '') => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}" ${more}/>`;
const svg = (body, defs = '') => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>${defs}</defs>${body}</svg>`);
const rounded = async (buf, w, h, r, fit = 'cover') => sharp(buf).rotate().resize({ width: w, height: h, fit, background: '#ffffff' }).flatten({ background: '#ffffff' }).composite([{ input: Buffer.from(`<svg width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="${r}"/></svg>`), blend: 'dest-in' }]).png().toBuffer();

// اللوجو الشفاف اللي لونه قريب من الخلفية بيتلوّن أبيض (أو غامق)، واللي ليه خلفية بتاعته بيتحط بأطراف مدوّرة
async function logoOn(buf, bg) {
  const r = await sharp(buf).ensureAlpha().trim().resize({ width: 320, height: 150, fit: 'inside' }).raw().toBuffer({ resolveWithObject: true }), { width, height } = r.info, d = r.data;
  let n = 0, clear = 0; const sum = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 40) clear++; else { n++; for (let k = 0; k < 3; k++) sum[k] += d[i + k]; } }
  const raw = { raw: { width, height, channels: 4 } };
  if (clear < width * height * .08) return { input: await rounded(await sharp(d, raw).png().toBuffer(), width, height, 24), width, height };
  if (contrast(hex(sum.map(x => x / Math.max(1, n))), bg) < 3) { const c = lum(bg) > .4 ? 20 : 255; for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = c; }
  return { input: await sharp(d, raw).png().toBuffer(), width, height };
}

// spec من storySpec. art = { name, primary, accent, logo: Buffer, pic: Buffer صورة المنتج, bg: Buffer خلفية البراند }
export async function drawStory(spec, { name = '', primary, accent, logo, pic, bg } = {}) {
  const photo = spec.look === 'photo' && pic && !bg, C = palette(primary, accent, bg || photo ? 'dark' : spec.look), layers = [], put = (t, x, y) => layers.push({ input: t.input, left: Math.round(x), top: Math.round(y) });
  const mid = (t, y) => put(t, (W - t.width) / 2, y);
  // الخلفية: صورة البراند، أو صورة المنتج مغبّشة، أو لون البراند
  let base;
  if (bg || photo) base = await sharp(bg || pic).rotate().resize(W, H, { fit: 'cover' }).flatten({ background: '#ffffff' }).blur(bg ? 0.4 : 38).composite([{ input: svg(box(0, 0, W, H, 0, 'url(#s)'), `<linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.bg}" stop-opacity=".86"/><stop offset=".5" stop-color="${C.bg}" stop-opacity=".74"/><stop offset="1" stop-color="${C.bg2}" stop-opacity=".94"/></linearGradient>`) }]).png().toBuffer();
  else base = await sharp(svg(box(0, 0, W, H, 0, 'url(#g)') + box(44, 44, W - 88, H - 88, 46, 'none', `stroke="${C.line}" stroke-opacity=".45" stroke-width="3"`), `<linearGradient id="g" x1="0" y1="0" x2=".35" y2="1"><stop offset="0" stop-color="${C.bg}"/><stop offset="1" stop-color="${C.bg2}"/></linearGradient>`)).png().toBuffer();
  // اللوجو فوق، وإلا اسم البراند
  let y = TOP;
  const mark = logo ? await logoOn(logo, bg || photo || spec.look !== 'light' ? C.bg : C.bg2).catch(() => null) : null;
  const head = mark || (name ? await text(name, { w: 700, h: 80, size: 48, color: C.soft }) : null);
  if (head) { mid(head, y); y += head.height + 50; }
  // الزرار اللي تحت
  let end = BOTTOM;
  if (spec.call) { const t = await text(spec.call, { w: 760, h: 60, size: 42, color: C.soft, weight: 'Medium' }); mid(t, end - t.height); end -= t.height + 50; }
  const room = end - y, shapes = [];
  const product = async size => { const input = await rounded(pic, size, size, 44); return { input, width: size, height: size }; };
  if (spec.tpl === 'poll') {
    const n = spec.options.length, two = n === 2, rowH = two ? 190 : 150, gap = 28, listH = n * rowH + (n - 1) * gap, side = W - PAD * 2;
    const withPic = pic && room - listH > 590 ? await product(300) : null;
    const q = await text(spec.question, { w: side, h: Math.max(160, room - listH - 90 - (withPic ? 350 : 0)), size: 78, color: C.ink });
    let at = y + Math.max(0, (room - (q.height + 80 + listH + (withPic ? withPic.height + 50 : 0))) / 2);
    if (withPic) { mid(withPic, at); at += withPic.height + 50; }
    mid(q, at); at += q.height + 80;
    for (const [i, o] of spec.options.entries()) {
      const d = 84, cx = W - PAD - 36 - d / 2, cy = at + rowH / 2;
      shapes.push(box(PAD, at, side, rowH, 40, C.card, photo || bg ? 'fill-opacity=".96"' : C.card === '#ffffff' && spec.look === 'light' ? `stroke="${C.line}" stroke-width="3"` : ''), `<circle cx="${cx}" cy="${cy}" r="${d / 2}" fill="${C.badge}"/>`);
      const num = await text(String(i + 1), { w: d, h: d - 20, size: 46, color: C.badgeInk }); put(num, cx - num.width / 2, cy - num.height / 2);
      const t = await text(o, { w: side - d - 120, h: rowH - 36, size: 54, color: C.cardInk, align: 'right' }); put(t, cx - d / 2 - 36 - t.width, cy - t.height / 2);
      at += rowH + gap;
    }
  } else {
    const ask = spec.tpl === 'ask', size = spec.tpl === 'product' ? 720 : 440, show = pic && spec.tpl !== 'text' ? await product(Math.min(size, room - 360)) : null, boxH = ask ? 190 : 0;
    const label = show && spec.tpl === 'product' && spec.product && spec.product !== spec.question ? await text(spec.product, { w: W - PAD * 2, h: 110, size: 44, color: C.soft, weight: 'Medium' }) : null;
    const rest = (show ? show.height + 64 : 0) + (label ? label.height + 36 : 0) + (ask ? boxH + 80 : 0), q = await text(spec.question, { w: W - PAD * 2, h: Math.max(140, room - rest), size: spec.tpl === 'product' ? 70 : 92, color: C.ink });
    let at = y + Math.max(0, (room - rest - q.height) / 2);
    if (show) { mid(show, at); at += show.height + 64; }
    if (label) { mid(label, at); at += label.height + 36; }
    mid(q, at); at += q.height;
    if (ask) { at += 80; shapes.push(box(PAD, at, W - PAD * 2, boxH, 44, 'none', `stroke="${C.line}" stroke-width="4" stroke-dasharray="18 14"`)); const t = await text('رأيك يهمنا', { w: 700, h: 70, size: 46, color: C.soft, weight: 'Medium' }); mid(t, at + (boxH - t.height) / 2); }
  }
  return sharp(base).composite([{ input: svg(shapes.join('')) }, ...layers]).flatten({ background: C.bg }).jpeg({ quality: 90 }).toBuffer();
}
