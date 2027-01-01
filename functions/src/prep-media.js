// «ربع الرحلة»: صور ومحتوى المنتج لمنصة غير المتجر الأساسي.
// الصور: مقاس المنصة (P.imageSpec) على خلفية بيضا، وشيل الخلفية بالذكاء الاصطناعي (Gemini) للصورة الرئيسية أو للكل.
// الناتج بيترفع في فولدر المنتج على الدرايف (اسم الملف فيه المنصة) ومابيلمسش صور الكتالوج.
import sharp from 'sharp';
import * as P from './products.js';
import { driveCall } from './gdrive.js';
import { imagesRoot, loadSettings, chOpts } from './products-sync.js';

export const DEFAULT_IMAGE_MODEL = 'gemini-3.1-flash-image';
const MAX_BYTES = 15 * 1024 * 1024;

// الخلفية بيضا؟ بنبص على إطار الصورة (بعد تصغيرها لـ 64×64): لو 90% من بكسلات الحافة فاتحة جداً تبقى بيضا
export async function whiteBorder(buf) {
  const { data, info } = await sharp(buf).flatten({ background: '#ffffff' }).resize(64, 64, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const W = info.width, H = info.height, C = info.channels;
  let all = 0, white = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (x > 1 && x < W - 2 && y > 1 && y < H - 2) continue;
    const i = (y * W + x) * C; all++;
    if (data[i] >= 243 && data[i + 1] >= 243 && data[i + 2] >= 243) white++;
  }
  return white / all >= 0.9;
}

// الصورة على مقاس المنصة: تدوير حسب EXIF، الشفاف يبقى أبيض، شيل الهوامش البيضا، المنتج ياخد fill من المساحة، والباقي أبيض. JPG.
export async function fitImage(buf, sp) {
  let src = await sharp(buf).rotate().flatten({ background: '#ffffff' }).toBuffer();
  try {
    const t = await sharp(src).trim({ background: '#ffffff', threshold: 12 }).toBuffer({ resolveWithObject: true });
    if (t.info.width > 20 && t.info.height > 20) src = t.data;
  } catch { /* الصورة كلها لون واحد: نسيبها */ }
  const bw = Math.round(sp.w * sp.fill), bh = Math.round(sp.h * sp.fill);
  const inner = await sharp(src).resize(bw, bh, { fit: 'inside', kernel: 'lanczos3' }).toBuffer({ resolveWithObject: true });
  const left = Math.floor((sp.w - inner.info.width) / 2), top = Math.floor((sp.h - inner.info.height) / 2);
  const out = await sharp(inner.data).extend({ left, right: sp.w - inner.info.width - left, top, bottom: sp.h - inner.info.height - top, background: '#ffffff' })
    .flatten({ background: '#ffffff' }).jpeg({ quality: 90, mozjpeg: true, chromaSubsampling: '4:4:4' }).toBuffer();
  return { buf: out, white: await whiteBorder(out) };
}

export const BG_PROMPT = 'Replace the background of this product photo with a pure, solid, flat white background (#FFFFFF) with no gradient, shadow, floor, props or text. '
  + 'Keep the product itself exactly as it is: same shape, proportions, colours, materials, label text, logos and reflections. Do not redraw, add or remove anything on the product. '
  + 'Keep the whole product in frame. Return only the edited image.';

// شيل الخلفية بـ Gemini (موديل الصور). بيرجّع Buffer أو بيرمي خطأ فيه status لو المفتاح/الحد هو السبب
export async function geminiWhiteBg(buf, { apiKey, model = DEFAULT_IMAGE_MODEL, fetchImpl = fetch }) {
  if (!apiKey) throw Object.assign(new Error('مفيش مفتاح Gemini (مدير النظام يحطه من إعدادات المساعد).'), { status: 401 });
  const png = await sharp(buf).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const r = await fetchImpl(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey }, signal: AbortSignal.timeout(120000),
    body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: BG_PROMPT }, { inlineData: { mimeType: 'image/png', data: png.toString('base64') } }] }],
      generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error?.message || `Gemini رد ${r.status}`), { status: r.status });
  const img = pickImage(j);
  if (!img) throw new Error('Gemini مارجّعش صورة' + (j.candidates?.[0]?.finishReason ? ` (${j.candidates[0].finishReason})` : ''));
  return Buffer.from(img, 'base64');
}
// آخر صورة نهائية في الرد (مش صور «التفكير»)
export function pickImage(j) {
  const parts = j?.candidates?.[0]?.content?.parts || [];
  const imgs = parts.filter(p => !p.thought && (p.inlineData?.data || p.inline_data?.data));
  const last = imgs[imgs.length - 1];
  return last ? (last.inlineData?.data || last.inline_data?.data) : null;
}

// الصور الأصلية اللي هنشتغل عليها: المختارة للمنصة، والمعالجة منها بترجع لأصلها
export function sourcesFor(it, channel, opts = {}) {
  const ov = it.perChannel?.[channel] || {};
  const fixed = ov.imagesFixed || [], from = ov.imagesFrom || [];
  const sel = ov.images?.length ? ov.images : P.channelDraft(it, channel, opts).images;
  const max = P.toNum(opts.maxImages) || 10;
  return [...new Set(sel.map(u => { const i = fixed.indexOf(u); return i >= 0 && from[i] ? from[i] : u; }))].slice(0, max);
}
export const aiFor = (mode, i) => mode === 'all' || (mode === 'main' && i === 0);

async function download(url, fetchImpl = fetch) {
  const r = await fetchImpl(url, { signal: AbortSignal.timeout(30000), redirect: 'follow' });
  if (!r.ok) throw new Error(`الصورة مانزلتش (${r.status})`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > MAX_BYTES) throw new Error('الصورة أكبر من 15 ميجا');
  return b;
}

// المعالجة كاملة لمنتج واحد على منصة واحدة. ai: 'main' | 'all' | 'off' (فاضي = من إعداد المنصة)
export async function prepImages(db, WS, brandId, id, channel, { ai = null, gemini = {}, save = true } = {}) {
  const B = `${WS}/brands/${brandId}`;
  const [brandSnap, itSnap, settings] = await Promise.all([db.doc(B).get(), db.doc(`${B}/m/products/items/${id}`).get(), loadSettings(db, B)]);
  if (!itSnap.exists) throw new Error('المنتج مش موجود.');
  const it = { id, ...itSnap.data() }, opts = chOpts(settings, channel);
  const sp = P.imageSpec(channel, opts);
  if (!sp) throw new Error('المنصة دي مالهاش مقاس صور.');
  const mode = ['main', 'all', 'off'].includes(ai) ? ai : sp.ai;
  let aiOn = mode !== 'off';
  const srcs = sourcesFor(it, channel, opts);
  if (!srcs.length) throw new Error('المنتج مالوش صور.');
  const root = await imagesRoot(db, B, brandSnap.data());
  if (!root) throw new Error('مفيش فولدر صور للبراند على الدرايف.');
  const out = [];
  for (const [i, src] of srcs.entries()) {
    const row = { src, url: null, white: false, ai: false, error: null };
    try {
      let buf = await download(src);
      if (aiOn && aiFor(mode, i)) {
        try { buf = await geminiWhiteBg(buf, gemini); row.ai = true; }
        catch (e) { row.error = 'شيل الخلفية ماتمّش: ' + String(e.message || e).slice(0, 160); if (e.status === 401 || e.status === 403 || e.status === 429) row.stop = e.status; }
      }
      const f = await fitImage(buf, sp);
      row.white = f.white;
      const fileName = `${P.stripHtml(it.sku || id).replace(/[^\w.-]+/g, '_')}_${channel}_${i + 1}.jpg`;
      const r = await driveCall(brandId, { action: 'driveUpload', root, sku: it.sku, name: it.name || '', fileName, data: f.buf.toString('base64') }, { timeoutMs: 90000 });
      if (!r?.ok) throw new Error(r?.error || 'الوسيط ماردّش');
      row.url = P.driveImageUrl(r.file.id);
    } catch (e) { row.error = String(e.message || e).slice(0, 200); }
    out.push(row);
    // المفتاح أو الحد: باقي الصور بتكمل تظبيط مقاس بس
    if (row.stop) { aiOn = false; delete row.stop; }
  }
  const ok = out.filter(r => r.url);
  if (save && ok.length) {
    const images = out.map(r => r.url || r.src);
    await db.doc(`${B}/m/products/items/${id}`).set({ perChannel: { [channel]: {
      images, imagesFixed: ok.map(r => r.url), imagesFrom: ok.map(r => r.src), imagesFor: P.specSig(sp), imagesAt: new Date().toISOString() } } }, { merge: true });
  }
  return { spec: sp, mode, images: out };
}
