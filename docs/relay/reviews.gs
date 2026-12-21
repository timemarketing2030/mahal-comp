/**
 * Mahal Comp — إضافة «مكتبة آراء العملاء» لوسيط سلة (Apps Script «Mahal Comp - وسيط سلة» على حساب time.marketing2030).
 * السيرفر بيبعت: { action: 'libUpload', folderId, fileName, mime, data (base64) } والملف بيتعمل في الفولدر ده.
 * مابيغيّرش مشاركة الفولدر ولا بيمسح حاجة. لو فيه ملف بنفس الاسم بيرجّع لينكه من غير ما يكرره.
 *
 * التركيب: الصق الملف ده في مشروع الوسيط، وفي doPost بعد التأكد من المفتاح (req.key) ضيف السطر ده جنب backupTabs:
 *      if (req.action === 'libUpload') return json_({ body: relayLibUpload_(req) });
 * بعدها: Deploy ← Manage deployments ← ✏️ ← New version ← Deploy (نفس اللينك).
 */
function relayLibUpload_(req) {
  try {
    if (!req.folderId || !req.fileName || !req.data) return { ok: false, error: 'ناقص folderId أو fileName أو data' };
    var folder = DriveApp.getFolderById(req.folderId), name = String(req.fileName).slice(0, 200);
    var same = folder.getFilesByName(name);
    if (same.hasNext()) { var old = same.next(); return { ok: true, id: old.getId(), url: old.getUrl(), existed: true }; }
    var f = folder.createFile(Utilities.newBlob(Utilities.base64Decode(req.data), String(req.mime || 'application/octet-stream'), name));
    return { ok: true, id: f.getId(), url: f.getUrl() };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
}
