/**
 * Mahal Comp — إضافة «سحب الشغل من لينك درايف» لوسيط سلة (Apps Script «Mahal Comp - وسيط سلة» على حساب time.marketing2030).
 * الموظف بيسلّم مهمته بلينك ملف أو فولدر، والمنصة بتسحب الملفات على المهمة نفسها (functions/src/drive-pull.js).
 *
 *   { action: 'driveList', id, for: إيميل صاحب اللينك }
 *      ← { ok, files: [{ id, name, type, size, w, h, path }], more }   أو   { ok: false, code: 'closed' | 'private' | 'fail', error }
 *   { action: 'driveBytes', id, start, end, thumb }   ← { ok, data (base64), thumb (base64) }
 *   { action: 'driveCopy', id, folderId, path, name } ← { ok, id, url, folder }      (الملف الكبير: نسخة من الدرايف للدرايف)
 *
 * التركيب: الصق الدوال دي في آخر ملف الوسيط، وفي doPost جنب سطر uploadChunk ضيف:
 *      if (b.action === 'driveList') return out_({ status: 200, body: relayDriveList_(b) });
 *      if (b.action === 'driveBytes') return out_({ status: 200, body: relayDriveBytes_(b) });
 *      if (b.action === 'driveCopy') return out_({ status: 200, body: relayDriveCopy_(b) });
 * بعدها: Deploy ← Manage deployments ← ✏️ ← New version ← Deploy (نفس اللينك). بيعتمد على relayUploadFolder_ من uploads.gs.
 */
var LK_API_ = 'https://www.googleapis.com/drive/v3/files';
var LK_FIELDS_ = 'id,name,mimeType,size,trashed,thumbnailLink,imageMediaMetadata(width,height,rotation),videoMediaMetadata(width,height)';
var LK_DIR_ = 'application/vnd.google-apps.folder';
var LK_MAX_ = 60;

function relayLkGet_(url, headers) {
  var h = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  for (var k in headers || {}) h[k] = headers[k];
  return UrlFetchApp.fetch(url, { headers: h, muteHttpExceptions: true });
}
// حساب المنصة صاحب الملف؟ يبقى لازم يكون مفتوح باللينك أو متشارك مع اللي بعت اللينك، عشان ماحدش يسحب ملف خاص بالحساب
function relayLkOpen_(m, who) {
  if (!m.ownedByMe) return true;
  return (m.permissions || []).some(function (p) { return p.type === 'anyone' || (p.emailAddress && String(p.emailAddress).toLowerCase() === String(who || '').toLowerCase()); });
}
function relayLkRow_(f, path) {
  var x = f.imageMediaMetadata || f.videoMediaMetadata || {}, turn = (x.rotation || 0) % 2 === 1;
  return { id: f.id, name: f.name, type: f.mimeType, size: Number(f.size) || 0, w: (turn ? x.height : x.width) || 0, h: (turn ? x.width : x.height) || 0, path: path };
}
function relayDriveList_(req) {
  try {
    var r = relayLkGet_(LK_API_ + '/' + encodeURIComponent(req.id) + '?supportsAllDrives=true&fields=' + encodeURIComponent(LK_FIELDS_ + ',ownedByMe,permissions(type,emailAddress)'));
    if (r.getResponseCode() === 404 || r.getResponseCode() === 403) return { ok: false, code: 'closed', error: 'اللينك مقفول أو مش موجود' };
    if (r.getResponseCode() !== 200) return { ok: false, code: 'fail', error: 'الدرايف ردّ ' + r.getResponseCode() };
    var m = JSON.parse(r.getContentText());
    if (m.trashed) return { ok: false, code: 'closed', error: 'الملف في سلة المهملات' };
    if (!relayLkOpen_(m, req.for)) return { ok: false, code: 'private', error: 'الملف خاص بحساب المنصة' };
    if (m.mimeType !== LK_DIR_) return { ok: true, files: [relayLkRow_(m, '')] };
    var out = [], more = false, queue = [[m.id, '', 0]];
    while (queue.length && !more) {
      var cur = queue.shift(), token = '';
      do {
        var q = LK_API_ + '?supportsAllDrives=true&includeItemsFromAllDrives=true&pageSize=100&orderBy=name_natural&q=' + encodeURIComponent("'" + cur[0] + "' in parents and trashed = false")
          + '&fields=' + encodeURIComponent('nextPageToken,files(' + LK_FIELDS_ + ')') + (token ? '&pageToken=' + encodeURIComponent(token) : '');
        var x = relayLkGet_(q); if (x.getResponseCode() !== 200) return { ok: false, code: 'fail', error: 'الدرايف ردّ ' + x.getResponseCode() };
        var d = JSON.parse(x.getContentText()); token = d.nextPageToken || '';
        (d.files || []).forEach(function (f) {
          if (f.mimeType === LK_DIR_) { if (cur[2] < 2) queue.push([f.id, (cur[1] ? cur[1] + '/' : '') + f.name, cur[2] + 1]); return; }
          if (/^application\/vnd\.google-apps\./.test(f.mimeType)) return; // شيت أو دوك أو اختصار: مش ملف يتسحب
          if (out.length >= LK_MAX_) more = true; else out.push(relayLkRow_(f, cur[1]));
        });
      } while (token && !more);
    }
    return { ok: true, files: out, more: more };
  } catch (e) { return { ok: false, code: 'fail', error: String(e && e.message || e) }; }
}
function relayDriveBytes_(req) {
  try {
    var id = encodeURIComponent(req.id), r = relayLkGet_(LK_API_ + '/' + id + '?alt=media&supportsAllDrives=true', { Range: 'bytes=' + Number(req.start) + '-' + Number(req.end) });
    var code = r.getResponseCode(); if (code !== 206 && code !== 200) return { ok: false, error: 'الدرايف ردّ ' + code };
    var out = { ok: true, data: Utilities.base64Encode(r.getContent()) };
    if (req.thumb) try {
      var m = JSON.parse(relayLkGet_(LK_API_ + '/' + id + '?supportsAllDrives=true&fields=thumbnailLink').getContentText());
      if (m.thumbnailLink) { var t = relayLkGet_(m.thumbnailLink.replace(/=s\d+$/, '=s480')); if (t.getResponseCode() === 200) out.thumb = Utilities.base64Encode(t.getContent()); }
    } catch (e) {} // من غير مصغّرة عادي
    return out;
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}
function relayDriveCopy_(req) {
  try {
    var folder = relayUploadFolder_(req.folderId, req.path);
    var r = UrlFetchApp.fetch(LK_API_ + '/' + encodeURIComponent(req.id) + '/copy?supportsAllDrives=true&fields=id,webViewLink', { method: 'post', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, payload: JSON.stringify({ name: String(req.name || 'ملف').slice(0, 200), parents: [folder.getId()] }) });
    if (r.getResponseCode() !== 200) return { ok: false, error: 'الدرايف مانسخش الملف (' + r.getResponseCode() + ')' };
    var f = JSON.parse(r.getContentText());
    return { ok: true, id: f.id, url: f.webViewLink, folder: folder.getUrl() };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}
