// العنوان التاني للمنصة (Firebase Hosting ← الدالة دي): بيجيب ملفات الواجهة من GitHub Pages ويبعتها زي ما هي.
// كده العنوانين دايمًا نفس النسخة، وأي تحديث بيوصل هنا لوحده من غير نشر تاني.
// ملفات الواجهة العامة بس: مفيش أي بيانات أو مفتاح دخول بيعدي من هنا.
import { onRequest } from 'firebase-functions/v2/https';
import { gzipSync } from 'node:zlib';
import { MAIN_ORIGIN } from './origins.js';

const BASE = `${MAIN_ORIGIN}/mahal-comp`;
const TEXT = /^(text\/|application\/(javascript|json|manifest\+json)|image\/svg)/;

// مسار الملف على العنوان الأساسي، أو null لو مش ملف واجهة
export function upstreamPath(path) {
  let p;
  try { p = decodeURIComponent(path || '/'); } catch { return null; }
  if (p === '/' || p === '/index.html') return '/';
  if (p.includes('..') || p.includes('//')) return null;
  return /^\/(sw\.js|manifest\.webmanifest|privacy\.html|(src|assets)\/[\w./-]+\.\w+)$/.test(p) ? p : null;
}

export function siteHandler(fetcher = fetch) {
  return async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.status(405).send('');
    const p = upstreamPath(req.path);
    if (!p) return res.status(404).send('الصفحة مش موجودة.');
    let r, body;
    try {
      r = await fetcher(BASE + p, { signal: AbortSignal.timeout(20e3) });
      body = Buffer.from(await r.arrayBuffer());
    } catch (e) {
      console.error('site', p, e.message);
      r = null;
    }
    if (!r?.ok) { // العطل مايتخزنش، عشان المحاولة اللي بعدها تنجح
      res.set('Cache-Control', 'no-store');
      return res.status(r?.status === 404 ? 404 : 502).send('الملف ماوصلش، جرّب تاني.');
    }
    const type = r.headers.get('content-type') || 'application/octet-stream';
    // المتصفح يسأل كل مرة (زي العنوان الأساسي)، والنسخة المشتركة على سيرفرات جوجل دقيقة بس
    res.set({ 'Content-Type': type, 'Cache-Control': 'public, max-age=0, s-maxage=60', 'X-Content-Type-Options': 'nosniff', Vary: 'Accept-Encoding' });
    if (TEXT.test(type) && /\bgzip\b/.test(req.get('accept-encoding') || '')) {
      res.set('Content-Encoding', 'gzip');
      body = gzipSync(body);
    }
    return res.status(200).send(body);
  };
}

export const site = onRequest({ region: 'europe-west1', timeoutSeconds: 30, maxInstances: 10, invoker: 'public' }, siteHandler());
