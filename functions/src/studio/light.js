// النسخ الخفيفة لشغل الاستوديو: الأصل بيفضل على الدرايف، والمنصة بتعمل منه مرة واحدة صورة صغيرة للكارت وصورة عرض وفيديو مضغوط،
// فبيبان ويشتغل على طول من غير ما كل كارت يفتح صفحة درايف. دالة studioMedia (الشاشة بتطلبها أول ما تلاقي ملف مالوش نسخة).
// مكانها: brands/<b>/m/studio/media/<رقم الملف على الدرايف> { thumb, view, play, full, mime, size } (full = الجودة الأصلية، بتتفتح مع التكبير بس) والفولدر المتسلّم بلينك { files: [ملفاته] }.
import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { open, mkdtemp, rm, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PART, driveRef } from '../task-files.js';
import { refFind, refHost, refKey, refLinks } from '../ref-link.js';

export const MAX_IMG = 80 * 1024 * 1024, MAX_VID = 600 * 1024 * 1024, MAX_DIR = 24;
const LOCK = 15 * 6e4, AGAIN = 6 * 36e5; // حد شغال عليه / فشل قبل كده
const ID = /^[\w-]{6,120}$/;
const list = v => { try { const a = Array.isArray(v) ? v : JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };
export const kindOf = (mime, name = '') => /^video\//.test(mime) || /\.(mp4|mov|m4v|webm)$/i.test(name) ? 'video' : /^image\//.test(mime) || /\.(jpe?g|png|webp|gif|heic|heif)$/i.test(name) ? 'image' : 'file';

// ملفات القطعة اللي ممكن يتعملها نسخ: المرفوع من المنصة، واللينك المتسلّم (ملف أو فولدر)
export function pieceRefs(p) {
  const up = list(p.assets).filter(a => a && !a.old && ID.test(a.id || '')).map(a => ({ id: String(a.id), name: String(a.name || ''), mime: String(a.mime || ''), size: Number(a.size) || 0 }));
  const url = String(p.files_link || '').match(/https:\/\/[^\s,]+/)?.[0] || '', id = driveRef(url);
  return { files: up, link: id && url !== String(p.folder || '').trim() && !up.some(f => f.id === id) ? id : '', links: refLinks(p) };
}
// محتاج إيه؟ المستند القديم بيتعاد لو حجم الملف اتغير (اتبدّل بنفس الرقم)
export function wants(f, d, now = Date.now()) {
  const k = kindOf(f.mime, f.name), same = d && (!f.size || !d.size || d.size === f.size), wait = d?.errAt && now - Date.parse(d.errAt) < AGAIN;
  if (k === 'file' || !f.size) return { pic: false, play: false, full: false };
  const free = !(d?.busy && now - Date.parse(d.busy) < LOCK), tried = d?.full || d?.fullErr && now - Date.parse(d.fullErr) < AGAIN;
  return { pic: !(same && d.thumb && (k === 'video' || d.view && tried)) && !(same && wait), play: k === 'video' && f.size <= MAX_VID && !(same && d.play) && !(same && wait) && free, full: k === 'video' && !!(same && d.play) && !tried && free };
}

const require = createRequire(import.meta.url);
let bin; const ffmpeg = () => { if (!bin) try { bin = require.resolve('@ffmpeg-installer/linux-x64/ffmpeg'); } catch { bin = 'ffmpeg'; } return bin; };
const run = (args, ms = 780000) => new Promise(ok => execFile(ffmpeg(), ['-hide_banner', '-nostdin', ...args], { timeout: ms, maxBuffer: 32e6 }, (e, _, err) => ok({ e, err: String(err || '') })));
// نسخة H.264 تشتغل على أي جهاز (فيديو الآيفون HEVC مابيشتغلش على ويندوز)، بحد 1280 بكسل، وبدايتها في أول الملف فبتشتغل قبل ما تنزل كلها
// full = الجودة الأصلية: نفس الفيديو من غير ضغط لو المتصفح بيشغّله، وإلا (HEVC، HDR) نسخة H.264 بنفس المقاس وعدد اللقطات وجودة عالية
export async function lightVideo(src, out, { full = false } = {}) {
  const { err } = await run(['-i', src], 60000), v = err.split('\n').find(l => /Stream #.*Video:/.test(l) && !/attached pic/.test(l)) || '';
  if (!v) throw new Error('مش فيديو نعرف نقراه');
  if (full && /Video: h264/.test(v) && /yuvj?420p[(,]/.test(v) && !/arib-std-b67|smpte2084/.test(v)) {
    const c = await run(['-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn', '-c:v', 'copy', ...(/Audio: aac/.test(err) ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k']), '-map_metadata', '-1', '-movflags', '+faststart', out]); if (!c.e) return { sec: 0 };
  }
  const fit = n => "scale=w='if(gte(iw,ih),trunc(min(" + n + ",iw)/2)*2,-2)':h='if(gte(iw,ih),-2,trunc(min(" + n + ",ih)/2)*2)'", size = fit(full ? 3840 : 1280);
  const hdr = /arib-std-b67|smpte2084/.test(v) ? ',zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv' : '';
  const go = (vf, ms) => run(['-y', '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-sn', '-dn', '-vf', vf + ',format=yuv420p', ...(!full && Number(/([\d.]+) fps/.exec(v)?.[1]) > 31 ? ['-r', '30'] : []),
    '-c:v', 'libx264', '-preset', 'veryfast', ...(full ? ['-crf', '17'] : ['-crf', '25', '-maxrate', '3M', '-bufsize', '6M']), '-g', '60', '-c:a', 'aac', '-b:a', full ? '192k' : '96k', '-ac', '2', '-map_metadata', '-1', '-movflags', '+faststart', out], ms);
  let r = await go(size + hdr, full ? 480000 : undefined); if (r.e && full) r = await go(fit(1920) + hdr, 300000); else if (r.e && hdr) r = await go(size); // ألوان HDR مانفعتش تتظبط: من غيرها
  if (r.e) throw new Error('الفيديو مااتحوّلش: ' + r.err.trim().split('\n').at(-1).slice(0, 150));
  const s = Number(/Duration: (\d+):(\d+):([\d.]+)/.exec(err)?.slice(1).reduce((t, x) => t * 60 + Number(x), 0)) || 0;
  return { sec: Math.round(s * 10) / 10 };
}
export async function frameOf(src, sec, out) { const r = await run(['-y', '-ss', String(Math.min(1, sec / 2)), '-i', src, '-frames:v', '1', '-q:v', '4', out], 60000); return r.e ? null : readFile(out); }

const each = async (l, n, fn) => { const q = l.slice(), out = []; await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) out.push(await fn(q.shift())); })); return out; };

// صورة فيديو المرجع ولينكه الكامل (المختصر زي vt.tiktok.com بيتفك). الطلبات للمواقع دي وسيرفرات صورها بس
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; MahalComp-LinkPreview)', 'accept-language': 'ar,en' }, CDN = /(^|\.)(tiktokcdn(-\w+)?\.com|ttwstatic\.com|snapchat\.com|sc-cdn\.net|pinimg\.com)$/;
const grab = (fetchFn, u, more = {}) => fetchFn(u, { headers: UA, redirect: 'manual', signal: AbortSignal.timeout(15000), ...more });
export async function refInfo(link, fetchFn = fetch) {
  let to = link, r = null;
  if (!(refHost(to) === 'tiktok' && /\/(video|photo)\/\d+/.test(to))) for (let i = 0; ; i++) {
    r = await grab(fetchFn, to); const next = r.status >= 300 && r.status < 400 && r.headers.get('location'); if (!next) break;
    const u = new URL(next, to).href; if (i > 4 || !refHost(u)) throw new Error('اللينك مافتحش'); to = u; if (refHost(to) === 'tiktok' && /\/(video|photo)\/\d+/.test(to)) break;
  }
  to = to.split(/[?#]/)[0]; let img = '';
  if (refHost(to) === 'tiktok') { const o = await grab(fetchFn, 'https://www.tiktok.com/oembed?url=' + encodeURIComponent(to)); img = o.ok ? (await o.json()).thumbnail_url || '' : ''; }
  else { const page = r?.ok ? (await r.text()).slice(0, 2e6) : '', tag = page.match(/<meta[^>]+(?:property|name)=["'](?:og|twitter):image["'][^>]*>/i)?.[0] || ''; img = (/content=["']([^"']+)/i.exec(tag)?.[1] || '').replace(/&amp;/g, '&'); }
  if (!img) return { to, buf: null };
  const x = new URL(img); if (x.protocol !== 'https:' || !CDN.test(x.hostname)) return { to, buf: null };
  const p = await grab(fetchFn, img), buf = p.ok && Number(p.headers.get('content-length') || 0) < 1e7 ? Buffer.from(await p.arrayBuffer()) : null;
  return { to, buf };
}

// مرجع مكتوب كلينك بحث: أول نتايجه (صور من بنترست، أو أول فيديو يوتيوب)
export async function findInfo({ net, q }, find, fetchFn = fetch) {
  const { results = [], images = [] } = await find(q, net === 'yt' ? 'youtube.com' : 'pinterest.com'), get = async u => { const x = new URL(u); if (x.protocol !== 'https:' || !CDN.test(x.hostname)) return null; const p = await grab(fetchFn, u); return p.ok && Number(p.headers.get('content-length') || 0) < 1e7 ? Buffer.from(await p.arrayBuffer()) : null; };
  if (net === 'yt') { const v = results.map(r => String(r.url || '').match(/(?:watch\?(?:.*&)?v=|shorts\/)([\w-]{11})/)?.[1]).find(Boolean); return { to: v ? 'https://www.youtube.com/watch?v=' + v : '', bufs: [] }; }
  const bufs = []; for (const i of images) { if (bufs.length > 3) break; const b = await get(String(i?.url || i)).catch(() => null); if (b) bufs.push(b); }
  for (const r of results) { if (bufs.length > 3) break; if (refHost(r.url) !== 'pinterest') continue; const b = (await refInfo(r.url, fetchFn).catch(() => null))?.buf; if (b) bufs.push(b); }
  return { to: '', bufs };
}

// io: { get(id), set(id, patch), lock(id) → بوليان, save(path, buf أو مسار, type) → لينك, relay(payload, opts), sharp }
export function lightMaker(io, brandId) {
  const dir = `studio/${brandId}/media/`, now = () => new Date().toISOString();
  const bytes = async (id, start, end, thumb) => { let why = '';
    for (let k = 0; k < 3; k++) { const r = await io.relay({ action: 'driveBytes', id, start, end, thumb }, { timeoutMs: 120000 }).catch(e => ({ error: e.message })), b = r?.ok ? Buffer.from(String(r.data || ''), 'base64') : null;
      if (b?.length === end - start + 1) return { b, t: r.thumb ? Buffer.from(r.thumb, 'base64') : null }; why = r?.error || 'الملف ماكملش'; }
    throw new Error('الملف مااتسحبش من الدرايف: ' + why); };
  const pull = async (f, put, thumb) => { const starts = Array.from({ length: Math.ceil(f.size / PART) }, (_, i) => i * PART); let t = null;
    await each(starts, 4, async s => { const r = await bytes(f.id, s, Math.min(s + PART, f.size) - 1, thumb && !s); if (r.t) t = r.t; await put(s, r.b); }); return t; };
  const jpg = (b, side, quality) => io.sharp(b, { failOn: 'none' }).rotate().resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality, mozjpeg: true }).toBuffer();
  const done = async (f, patch) => { const was = await io.get(f.id) || {}, d = { ...(was.size && f.size && was.size !== f.size ? { busy: was.busy || null } : was), id: f.id, name: f.name, mime: f.mime, size: f.size, ...patch, at: now() }; await io.set(f.id, d); return d; };
  // صورة الكارت وصورة العرض
  async function pic(f) {
    try {
      if (kindOf(f.mime, f.name) === 'video') { const { t } = await bytes(f.id, 0, 0, true); return t ? done(f, { thumb: await io.save(dir + f.id + '.thumb.jpg', await jpg(t, 480, 78), 'image/jpeg'), errAt: null }) : null; } // مفيش لسه: بتتاخد من الفيديو نفسه
      if (f.size > MAX_IMG) throw new Error('الصورة أكبر من الحد');
      const buf = Buffer.alloc(f.size), t = await pull(f, (s, b) => { b.copy(buf, s); }, true), web = (/^image\/(png|jpeg|webp|gif)$/.exec(f.mime) || [])[1]; let thumb, view, full;
      try { [thumb, view, full] = await Promise.all([jpg(buf, 480, 78), jpg(buf, 1600, 84), web ? buf : io.sharp(buf, { failOn: 'none' }).rotate().flatten({ background: '#fff' }).jpeg({ quality: 95 }).toBuffer()]); } catch (e) { if (!t) throw e; thumb = await jpg(t, 480, 78); view = thumb; } // نوع المتصفح مابيعرضهوش (هيك، فوتوشوب): مصغّرة الدرايف
      const [a, b] = await Promise.all([io.save(dir + f.id + '.thumb.jpg', thumb, 'image/jpeg'), io.save(dir + f.id + '.view.jpg', view, 'image/jpeg')]);
      const c = full && await io.save(dir + f.id + '.full.' + (web && web !== 'jpeg' ? web : 'jpg'), full, web ? f.mime : 'image/jpeg'); // الأصل زي ما هو
      return done(f, { thumb: a, view: b, full: c || null, fullErr: c ? null : now(), errAt: null, err: null });
    } catch (e) { console.warn('studioMedia pic', f.id, e.message); return done(f, { err: e.message.slice(0, 200), errAt: now() }); }
  }
  async function play(f, best) {
    if (!await io.lock(f.id)) return null;
    const tmp = await mkdtemp(join(tmpdir(), 'light-')), src = join(tmp, 'in'), out = join(tmp, 'out.mp4');
    try {
      const fh = await open(src, 'w'); try { await pull(f, (s, b) => fh.write(b, 0, b.length, s)); } finally { await fh.close(); }
      if (best) { await lightVideo(src, out, { full: true }); return await done(f, { full: await io.save(dir + f.id + '.full.mp4', out, 'video/mp4'), fullSize: (await stat(out)).size, fullErr: null, busy: null }); }
      const { sec } = await lightVideo(src, out), has = (await io.get(f.id))?.thumb, shot = has ? null : await frameOf(src, sec, join(tmp, 'f.jpg'));
      const thumb = shot ? await io.save(dir + f.id + '.thumb.jpg', await jpg(shot, 480, 78), 'image/jpeg') : '';
      return await done(f, { play: await io.save(dir + f.id + '.mp4', out, 'video/mp4'), playSize: (await stat(out)).size, sec, ...(thumb ? { thumb } : {}), busy: null, err: null, errAt: null });
    } catch (e) { console.warn('studioMedia play', f.id, e.message); if (best) return done(f, { busy: null, fullErr: now() }); return done(f, { busy: null, err: e.message.slice(0, 200), errAt: now() }); }
    finally { await rm(tmp, { recursive: true, force: true }); }
  }
  async function ref(link) {
    const id = refKey(link), d = await io.get(id), search = refFind(link); if (d?.thumb || search && d?.to || d?.errAt && Date.now() - Date.parse(d.errAt) < AGAIN) return d;
    if (search) { let out; try { const { to, bufs } = await findInfo(search, io.find, io.fetch), pics = []; for (const [i, b] of bufs.entries()) try { pics.push(await io.save(`${dir}${id}-${i + 1}.jpg`, await jpg(b, 900, 82), 'image/jpeg')); } catch {} // صورة تالفة
      out = { id, at: now(), ...(to ? { to } : {}), ...(pics.length ? { thumb: pics[0], pics } : {}), ...(to || pics.length ? {} : { errAt: now() }) }; }
      catch (e) { console.warn('studioMedia find', id, e.message); out = { id, err: e.message.slice(0, 200), errAt: new Date(Date.now() - (/لحده|حصة/.test(e.message) ? AGAIN - 10 * 6e4 : 0)).toISOString(), at: now() }; } // البحث مزحوم: بيتجرّب بعد 10 دقايق
      await io.set(id, out); return out; }
    let out; try { const { to, buf } = await refInfo(link, io.fetch); out = { id, to, at: now(), ...(buf ? { thumb: await io.save(dir + id + '.jpg', await jpg(buf, 720, 80), 'image/jpeg') } : { errAt: now() }) }; }
    catch (e) { console.warn('studioMedia ref', id, e.message); out = { id, err: e.message.slice(0, 200), errAt: now(), at: now() }; }
    await io.set(id, out); return out;
  }
  // refs = pieceRefs. video = دور الفيديو المضغوط (بياخد وقت)، و'full' = دور جودته الأصلية بعده، من غيره الصور بس. بيرجّع كل مستندات القطعة
  return async function make(refs, { who = '', video = false } = {}) {
    const docs = {}; let files = refs.files.slice();
    if (!video) for (const d of await each(refs.links || [], 2, ref)) docs[d.id] = d;
    if (refs.link) {
      let d = await io.get(refs.link); const single = d && !d.files;
      if (!video || !d) { // الفولدر بيتقري كل مرة عشان اللي اتبدّل فيه يبان
        const r = await io.relay({ action: 'driveList', id: refs.link, for: who }, { timeoutMs: 90000 }).catch(e => ({ error: e.message }));
        if (r?.ok) { const l = (r.files || []).map(f => ({ id: f.id, name: String(f.name || ''), mime: String(f.type || ''), size: Number(f.size) || 0 })).filter(f => ID.test(f.id || '') && f.size);
          if (l.length === 1 && l[0].id === refs.link) { files.push(l[0]); if (!d) await io.set(refs.link, d = { ...l[0], at: now() }); }
          else { d = { id: refs.link, files: l.filter(f => kindOf(f.mime, f.name) !== 'file').slice(0, MAX_DIR), at: now(), err: null, errAt: null }; await io.set(refs.link, d); } }
        else if (!d) { d = { id: refs.link, err: String(r?.error || 'اللينك مافتحش').slice(0, 200), errAt: now(), at: now() }; await io.set(refs.link, d); }
      } else if (single && d.size) files.push({ id: d.id, name: d.name, mime: d.mime, size: d.size });
      if (d) docs[refs.link] = d;
      files.push(...(d?.files || []));
    }
    files = [...new Map(files.map(f => [f.id, f])).values()];
    await each(files, video ? 1 : 3, async f => { let d = await io.get(f.id); const w = wants(f, d); if (video === 'full' ? w.full : video ? w.play : w.pic) d = await (video ? play(f, video === 'full') : pic(f)) || await io.get(f.id); if (d) docs[f.id] = d; });
    return docs;
  };
}
