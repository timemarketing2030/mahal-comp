// رفع ملف واحد على درايف البراند من الاستوديو: جلسة رفع، وأجزاء مباشرة من المتصفح، ولو المتصفح اتمنع بيكمّل عن طريق السيرفر.
// لو النت قطع في النص (عادي على الموبايل) بيسأل الدرايف وصل لفين ويكمّل من هناك، مابيبدأش من الأول.
const CH = 8 * 1048576, TRIES = 5;
const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); });
const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function send(api, file, meta, onp = () => {}, { put = (url, o) => fetch(url, o), wait = sleep, encode = b64 } = {}) {
  const s = await api('libUploadStart', { ...meta, origin: globalThis.location?.origin, name: file.name, mime: file.type || 'application/octet-stream', size: file.size });
  let off = 0, direct = true, worked = false, fails = 0, res = null;
  // الدرايف وصله لحد فين؟
  const ask = async () => {
    for (let i = 1; ; i++) {
      try { const q = await api('libUploadChunk', { url: s.url, total: file.size, query: true }); if (q.done) res = q.file; else off = q.next || 0; return; }
      catch (e) { if (i >= TRIES) throw e; await wait(1500 * i); }
    }
  };
  const moved = n => { off = n; fails = 0; onp(off / file.size); };
  while (!res) {
    const end = Math.min(off + CH, file.size), blob = file.slice(off, end);
    if (direct) {
      let r = null;
      try { r = await put(s.url, { method: 'PUT', headers: { 'Content-Range': `bytes ${off}-${end - 1}/${file.size}` }, body: blob }); } catch { /* النت قطع أو المتصفح منع */ }
      if (r?.status === 200 || r?.status === 201) { res = await r.json(); break; }
      if (r?.status === 308) { worked = true; const rg = r.headers.get('Range'); moved(rg ? +rg.split('-').pop() + 1 : end); continue; }
      // المباشر مااشتغلش ولا مرة = ممنوع، فعن طريق السيرفر. اشتغل وقطع = يستنى ويكمّل مباشر.
      if (!worked || ++fails > 3) { direct = false; fails = 0; } else await wait(1500 * fails);
      await ask(); continue;
    }
    let q;
    try { q = await api('libUploadChunk', { url: s.url, offset: off, total: file.size, data: await encode(blob) }); }
    catch (e) { if (++fails >= TRIES) throw e; await wait(1500 * fails); await ask(); continue; }
    if (q.done) { res = q.file; break; }
    moved(q.next || end);
  }
  onp(1);
  return { file_id: res.id, name: res.name || s.name, mime: res.mimeType || file.type, size: +res.size || file.size, url: res.webViewLink || `https://drive.google.com/file/d/${res.id}/view`, folder: s.folder?.url || '' };
}
