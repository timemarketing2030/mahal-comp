/**
 * Mahal Comp — إضافة قسم المنتجات لوسيط سلة (Apps Script «Mahal Comp - وسيط سلة» على حساب time.marketing2030).
 * الوسيط نفسه مش في الريبو؛ ده الجزء اللي لازم يتضاف له. بعد اللصق: Deploy ← Manage deployments ← تعديل النسخة الحالية (نفس اللينك).
 *
 * 1) في فحص مسارات سلة المسموح بيها للكتابة (جنب orders/actions و coupons) ضيف:
 *      POST   products                 (منتج جديد)
 *      PUT    products/{id}            (تحديث الحقول اللي اتغيرت)
 *      POST   products/{id}/status     (إظهار/إخفاء)
 *      DELETE products/images/{id}     (مسح صورة قديمة بعد ما الجديدة اترفعت)
 *      POST   products/tags            (وسم جديد بالاسم لو مش موجود على سلة)
 *      POST   products/{id}/options    (خيار «الحجم» للوزن التاني جوه المنتج الأساسي)
 *      POST   products/options/{id}    (قيمة جديدة في خيار موجود)
 *      PUT    products/variants/{id}   (كود وسعر كل حجم)
 *    مثال لو الفحص بـ regex:
 *      /^(POST products|PUT products\/\d+|POST products\/\d+\/status|DELETE products\/images\/\d+|POST products\/tags|POST products\/\d+\/options|POST products\/options\/\d+|PUT products\/variants\/\d+)$/
 *
 * 2) في doPost بعد التأكد من المفتاح (req.key) ضيف التوزيع ده قبل سطر طلب سلة العادي:
 *      if (req.action === 'driveImages') return json_(relayDriveImages_(req));
 *      if (req.action === 'driveUpload') return json_(relayDriveUpload_(req));
 *      if (req.action === 'sallaImage')  return json_({ body: relaySallaImage_(req) });
 *      if (req.action === 'driveDoc')    return json_(relayDriveDoc_(req));   // ملفات الوصف والسيو و«جاهز للرفع» (Google Docs)
 *    (json_ = الدالة اللي الوسيط بيرجّع بيها JSON. relayCall في السيرفر بياخد out.body،
 *     فلو الوسيط بيلف الرد في {body: ...} يبقى driveImages/driveUpload كمان يتلفوا زي sallaImage.)
 */

var IMG_RE_ = /\.(jpe?g|png|webp|gif)$/i;

// فولدر المنتج: جوه root (لحد 3 مستويات) فولدر اسمه بيبدأ بالكود. لو مش موجود و create=true بيتعمل «SKU — الاسم».
function relayProductFolder_(root, sku, name, create) {
  var base = DriveApp.getFolderById(root), want = String(sku).trim().toLowerCase();
  var queue = [[base, 0]];
  while (queue.length) {
    var cur = queue.shift(), it = cur[0].getFolders();
    while (it.hasNext()) {
      var f = it.next(), n = f.getName().trim().toLowerCase();
      if (n === want || n.indexOf(want + ' ') === 0 || n.indexOf(want + '—') === 0 || n.indexOf(want + '-') === 0) return f;
      if (cur[1] < 2) queue.push([f, cur[1] + 1]);
    }
  }
  return create ? base.createFolder(sku + (name ? ' — ' + name : '')) : null;
}
// الصور جوه فولدر المنتج، أو جوه فولدر فرعي اسمه pic / صور / images لو موجود
function relayImagesIn_(folder) {
  var sub = folder.getFolders();
  while (sub.hasNext()) { var s = sub.next(); if (/^(pic|pics|صور|الصور|images?)$/i.test(s.getName().trim())) { folder = s; break; } }
  var out = [], it = folder.getFiles();
  while (it.hasNext()) { var f = it.next(); if (/^image\//.test(f.getMimeType()) || IMG_RE_.test(f.getName())) out.push(f); }
  out.sort(function (a, b) { return a.getName().localeCompare(b.getName(), 'en', { numeric: true }); });
  return { folder: folder, files: out };
}
function relayShare_(f) {
  try { if (f.getSharingAccess() !== DriveApp.Access.ANYONE_WITH_LINK) f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) {}
}
function relayDriveImages_(req) {
  try {
    var pf = relayProductFolder_(req.root, req.sku, req.name, false);
    if (!pf) return { ok: true, files: [], folder: null };
    var x = relayImagesIn_(pf);
    var files = x.files.slice(0, 10).map(function (f) { relayShare_(f); return { id: f.getId(), name: f.getName() }; });
    return { ok: true, files: files, folder: pf.getUrl() };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
}
function relayDriveUpload_(req) {
  try {
    var pf = relayProductFolder_(req.root, req.sku, req.name, true);
    var target = relayImagesIn_(pf).folder;
    var mime = /png$/i.test(req.fileName) ? 'image/png' : /webp$/i.test(req.fileName) ? 'image/webp' : 'image/jpeg';
    var f = target.createFile(Utilities.newBlob(Utilities.base64Decode(req.data), mime, req.fileName));
    relayShare_(f);
    return { ok: true, file: { id: f.getId(), name: f.getName() }, folder: pf.getUrl() };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
}
// صورة لمنتج على سلة (multipart، زي محرك المنتجات القديم): من الدرايف بالـ fileId، أو من الرابط
function relaySallaImage_(req) {
  try {
    var blob = req.fileId ? DriveApp.getFileById(req.fileId).getBlob() : UrlFetchApp.fetch(req.url).getBlob();
    if (blob.getBytes().length > 8 * 1024 * 1024) return { ok: false, error: 'الصورة أكبر من 8 ميجا' };
    var r = UrlFetchApp.fetch('https://api.salla.dev/admin/v2/products/' + encodeURIComponent(req.productId) + '/images', {
      method: 'post', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + req.token, Accept: 'application/json' },
      payload: { photo: blob, default: req.isDefault ? '1' : '0', alt: String(req.alt || ''), sort: String(req.sort || 1) } });
    var c = r.getResponseCode(), j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) {}
    return { ok: c < 300, status: c, error: c < 300 ? '' : ((j.error && j.error.message) || r.getContentText().slice(0, 200)) };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
}

// ملف Google Doc جوه فولدر المنتج من HTML (الوصف / السيو / جاهز للرفع). لو فيه ملف بنفس الاسم بيتحدّث مكانه (نفس اللينك).
function relayDriveDoc_(req) {
  try {
    var pf = relayProductFolder_(req.root, req.sku, req.name, true);
    var title = String(req.title || (req.sku + ' — ملف')).slice(0, 200);
    var old = pf.getFilesByName(title), id = old.hasNext() ? old.next().getId() : null;
    var html = '<html><head><meta charset="utf-8"></head><body dir="rtl">' + String(req.html || '') + '</body></html>';
    var boundary = 'mahal' + Date.now();
    var meta = id ? {} : { name: title, mimeType: 'application/vnd.google-apps.document', parents: [pf.getId()] };
    var body = '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(meta) +
      '\r\n--' + boundary + '\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n' + html + '\r\n--' + boundary + '--';
    var url = 'https://www.googleapis.com/upload/drive/v3/files' + (id ? '/' + id : '') + '?uploadType=multipart&fields=id,webViewLink';
    var r = UrlFetchApp.fetch(url, { method: id ? 'patch' : 'post', contentType: 'multipart/related; boundary=' + boundary, payload: Utilities.newBlob(body).getBytes(),
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    var j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) {}
    if (r.getResponseCode() >= 300) return { ok: false, error: (j.error && j.error.message) || r.getContentText().slice(0, 200) };
    return { ok: true, id: j.id, url: j.webViewLink || ('https://docs.google.com/document/d/' + j.id + '/edit'), folder: pf.getUrl() };
  } catch (e) { return { ok: false, error: String(e.message || e) }; }
}
