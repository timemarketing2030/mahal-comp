// بوليصات أو فواتير كذا تجميعة في ملف PDF واحد: كل تجميعة بتتسحب لوحدها من السيرفر (عشان مهلة الدالة وزحمة المتجر)، والدمج هنا في المتصفح بنفس ترتيب القايمة.
// get(b) بيرجّع { pdf: base64 أو null, pages, missing: [] } لتجميعة واحدة. اللي يقع مابيوقفش الباقي، وبيتقال في الناقص.
export async function mergeBundles(list, get, onStep = () => {}) {
  const got = [], missing = [], tag = (b, m) => (list.length > 1 ? `${b.id} · ${m}` : m);
  for (const [k, b] of list.entries()) {
    onStep(k + 1, list.length);
    try {
      const r = await get(b);
      if (r.pdf) got.push({ b, ...r });
      missing.push(...(r.missing || []).map(m => tag(b, m)));
    } catch (e) { missing.push(tag(b, e.message)); }
  }
  if (got.length < 2) return { pdf: got[0]?.pdf || null, name: got[0]?.name || '', pages: got[0]?.pages || 0, bundles: got.length, missing };
  const { PDFDocument } = await import('../vendor/pdf-lib.js'), out = await PDFDocument.create();
  let bundles = 0;
  for (const g of got) {
    try {
      const src = await PDFDocument.load(g.pdf, { ignoreEncryption: true });
      for (const p of await out.copyPages(src, src.getPageIndices())) out.addPage(p);
      bundles++;
    } catch (e) { missing.push(tag(g.b, `الملف ماتقراش (${String(e.message || e).slice(0, 60)})`)); }
  }
  return { pdf: bundles ? await out.saveAsBase64() : null, name: '', pages: bundles ? out.getPageCount() : 0, bundles, missing };
}
