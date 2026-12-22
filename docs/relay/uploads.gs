/**
 * Mahal Comp — إضافة «رفع ملفات كبيرة على الدرايف» لوسيط سلة (Apps Script «Mahal Comp - وسيط سلة» على حساب time.marketing2030).
 * أول استخدام: مكتبة البلوجرز (الفيديو الخام). الملف بيترفع أجزاء: المتصفح بيبعت الأجزاء على لينك الرفع مباشرة،
 * ولو المتصفح اتمنع بيبعتها عن طريق السيرفر ← الوسيط (relayUploadChunk_).
 *
 *   { action: 'uploadStart', folderId, path: ['البلوجرز', 'لولو'], name, mime, size, origin }
 *      ← { ok, url (لينك جلسة الرفع), folder: { id, url } }
 *   { action: 'uploadChunk', url, offset, total, data (base64) }   أو   { action: 'uploadChunk', url, total, query: true }
 *      ← { ok, done, next, file: { id, name, mimeType, size, webViewLink } }
 *
 * التركيب: الصق الدوال دي في آخر ملف الوسيط، وفي doPost جنب سطر backupTabs ضيف:
 *      if (b.action === 'uploadStart') return out_({ status: 200, body: relayUploadStart_(b) });
 *      if (b.action === 'uploadChunk') return out_({ status: 200, body: relayUploadChunk_(b) });
 * (اتركّب في الوسيط الإصدار 14، 2026-12-22)
 * بعدها: Deploy ← Manage deployments ← ✏️ ← New version ← Deploy (نفس اللينك).
 */
var UP_FIELDS_ = 'id,name,mimeType,size,webViewLink';

function relayUploadFolder_(rootId, path) {
  var f = DriveApp.getFolderById(rootId);
  (path || []).forEach(function (p) {
    var name = String(p || '').replace(/[\/\\]/g, '-').trim().slice(0, 100);
    if (!name) return;
    var it = f.getFoldersByName(name);
    f = it.hasNext() ? it.next() : f.createFolder(name);
  });
  return f;
}

function relayUploadStart_(req) {
  try {
    if (!req.folderId || !req.name || !req.size) return { ok: false, error: 'ناقص folderId أو name أو size' };
    var folder = relayUploadFolder_(req.folderId, req.path);
    var headers = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'X-Upload-Content-Type': String(req.mime || 'application/octet-stream'), 'X-Upload-Content-Length': String(req.size) };
    if (req.origin) headers.Origin = String(req.origin); // عشان المتصفح يقدر يبعت الأجزاء مباشرة (CORS)
    var r = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=' + UP_FIELDS_, {
      method: 'post', contentType: 'application/json; charset=UTF-8', headers: headers, muteHttpExceptions: true,
      payload: JSON.stringify({ name: String(req.name).slice(0, 200), mimeType: String(req.mime || 'application/octet-stream'), parents: [folder.getId()] }),
    });
    var h = r.getHeaders(), url = h.Location || h.location;
    if (!url) return { ok: false, error: 'الدرايف ماادّاش لينك رفع (' + r.getResponseCode() + ')' };
    return { ok: true, url: url, folder: { id: folder.getId(), url: folder.getUrl() } };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}

function relayUploadChunk_(req) {
  try {
    if (!/^https:\/\/www\.googleapis\.com\/upload\/drive\//.test(String(req.url || ''))) return { ok: false, error: 'لينك رفع غلط' };
    var opt = { method: 'put', muteHttpExceptions: true, headers: {} };
    if (req.query) { opt.headers['Content-Range'] = 'bytes */' + req.total; opt.payload = ''; }
    else {
      var bytes = Utilities.base64Decode(req.data || '');
      opt.headers['Content-Range'] = 'bytes ' + req.offset + '-' + (req.offset + bytes.length - 1) + '/' + req.total;
      opt.payload = bytes; opt.contentType = 'application/octet-stream';
    }
    var r = UrlFetchApp.fetch(req.url, opt), code = r.getResponseCode();
    if (code === 200 || code === 201) return { ok: true, done: true, file: JSON.parse(r.getContentText()) };
    if (code === 308) { var rg = r.getHeaders().Range || r.getHeaders().range; return { ok: true, done: false, next: rg ? Number(String(rg).split('-').pop()) + 1 : 0 }; }
    return { ok: false, error: 'الدرايف ردّ ' + code };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}
